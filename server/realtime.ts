import type http from 'node:http';
import { createRealtime, type SealedLiveQuery } from '@neon/realtime/server';
import { drizzleAdapter } from '@neon/realtime-drizzle';
import { and, asc, desc, eq } from 'drizzle-orm';
import { WebSocket, WebSocketServer } from 'ws';
import { getDatabaseUrl, getDb } from '../src/db/index.ts';
import { alerts, chatMembers, chats, games, messages, roomMessages, rooms } from '../src/db/schema.ts';
import { extractTokenFromRequest, verifyNeonAuthJwt, verifySessionToken } from './auth.ts';

function getNeonDbName(): string {
  const dbUrl = getDatabaseUrl();
  if (!dbUrl) return 'neondb';
  try {
    const parsed = new URL(dbUrl);
    const cleaned = parsed.pathname.replace(/^\/+/, '').split('/')[0];
    return cleaned || 'neondb';
  } catch {
    return 'neondb';
  }
}

export function getRealtimeSecret(): string {
  return (process.env.NEON_REALTIME_SECRET || '').trim();
}

export function isNeonRealtimeConfigured(): boolean {
  return Boolean(
    getRealtimeSecret() &&
      (process.env.NEON_REALTIME_URL || process.env.VITE_NEON_REALTIME_URL || '').trim()
  );
}

function buildRealtimeServer(secret: string) {
  return createRealtime({
    adapter: drizzleAdapter(),
    db: getNeonDbName(),
    secret,
    debugMode: process.env.NODE_ENV !== 'production',
  });
}

let cachedRealtimeServer: ReturnType<typeof buildRealtimeServer> | null = null;
let cachedRealtimeSecret = '';

function getRealtimeServer() {
  const secret = getRealtimeSecret();
  if (!secret) return null;
  if (!cachedRealtimeServer || cachedRealtimeSecret !== secret) {
    cachedRealtimeSecret = secret;
    cachedRealtimeServer = buildRealtimeServer(secret);
  }
  return cachedRealtimeServer;
}

export type SealableTopic = 'chats' | 'messages' | 'alerts' | 'games' | 'rooms' | 'room_messages';

export async function sealRealtimeTopicQuery(opts: {
  topic: SealableTopic;
  uid: string;
  targetId?: string;
}): Promise<SealedLiveQuery<unknown> | null> {
  const rt = getRealtimeServer();
  if (!rt) return null;
  const db = getDb();

  switch (opts.topic) {
    case 'chats': {
      // Seal the user's memberships in chats so client refreshes whenever their chat list changes
      const q = db
        .select({
          chatId: chatMembers.chatId,
          uid: chatMembers.uid,
          role: chatMembers.role,
          muted: chatMembers.muted,
        })
        .from(chatMembers)
        .where(eq(chatMembers.uid, opts.uid));
      return rt.seal({ query: q as never });
    }
    case 'messages': {
      if (!opts.targetId) return null;
      const membership = await db
        .select({ uid: chatMembers.uid })
        .from(chatMembers)
        .where(and(eq(chatMembers.chatId, opts.targetId), eq(chatMembers.uid, opts.uid)))
        .limit(1);
      if (membership.length === 0) {
        throw new Error('Forbidden');
      }
      const q = db
        .select({
          id: messages.id,
          chatId: messages.chatId,
          senderId: messages.senderId,
          senderName: messages.senderName,
          senderInitial: messages.senderInitial,
          kind: messages.kind,
          text: messages.text,
          deleted: messages.deleted,
          pinned: messages.pinned,
          createdAt: messages.createdAt,
        })
        .from(messages)
        .where(eq(messages.chatId, opts.targetId))
        .orderBy(asc(messages.createdAt))
        .limit(120);
      return rt.seal({ query: q as never });
    }
    case 'alerts': {
      const q = db
        .select({
          id: alerts.id,
          recipientUid: alerts.recipientUid,
          fromUid: alerts.fromUid,
          fromName: alerts.fromName,
          fromInitial: alerts.fromInitial,
          text: alerts.text,
          read: alerts.read,
          targetScreen: alerts.targetScreen,
          targetId: alerts.targetId,
          createdAt: alerts.createdAt,
        })
        .from(alerts)
        .where(eq(alerts.recipientUid, opts.uid))
        .orderBy(desc(alerts.createdAt))
        .limit(40);
      return rt.seal({ query: q as never });
    }
    case 'games': {
      const q = db
        .select({
          id: games.id,
          type: games.type,
          status: games.status,
          turnUid: games.turnUid,
          boardState: games.boardState,
          winnerUid: games.winnerUid,
          updatedAt: games.updatedAt,
        })
        .from(games)
        .orderBy(desc(games.updatedAt))
        .limit(25);
      return rt.seal({ query: q as never });
    }
    case 'rooms': {
      const q = db
        .select({
          id: rooms.id,
          title: rooms.title,
          kind: rooms.kind,
          isPlaying: rooms.isPlaying,
          positionSec: rooms.positionSec,
          updatedAt: rooms.updatedAt,
        })
        .from(rooms)
        .orderBy(desc(rooms.createdAt))
        .limit(30);
      return rt.seal({ query: q as never });
    }
    case 'room_messages': {
      if (!opts.targetId) return null;
      const q = db
        .select({
          id: roomMessages.id,
          roomId: roomMessages.roomId,
          senderId: roomMessages.senderId,
          senderName: roomMessages.senderName,
          text: roomMessages.text,
          createdAt: roomMessages.createdAt,
        })
        .from(roomMessages)
        .where(eq(roomMessages.roomId, opts.targetId))
        .orderBy(asc(roomMessages.createdAt))
        .limit(80);
      return rt.seal({ query: q as never });
    }
    default:
      return null;
  }
}

// ---------- Lightweight Express WebSocket Push Hub (low-latency local & long-lived Node fallback) ----------
interface WsClient {
  ws: WebSocket;
  uid: string;
}

const connectedClients = new Set<WsClient>();
let wsInitialized = false;

export function initWebSocketServer(server: http.Server): void {
  if (wsInitialized) return;
  wsInitialized = true;

  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', async (ws, req) => {
    // Authenticate handshake via cookie or ?token=
    let uid: string | null = null;
    try {
      const url = new URL(req.url || '/ws', 'http://localhost');
      const queryToken = url.searchParams.get('token')?.trim() || null;
      const { token: headerToken } = extractTokenFromRequest({
        headers: req.headers,
      } as never);
      const token = queryToken || headerToken;
      if (token) {
        const local = verifySessionToken(token);
        if (local) {
          uid = local.uid;
        } else {
          const neonJwt = await verifyNeonAuthJwt(token);
          if (neonJwt) uid = neonJwt.uid;
        }
      }
    } catch {
      uid = null;
    }

    if (!uid) {
      ws.close(4001, 'Unauthorized');
      return;
    }

    const client: WsClient = { ws, uid };
    connectedClients.add(client);

    ws.on('close', () => {
      connectedClients.delete(client);
    });
    ws.on('error', () => {
      connectedClients.delete(client);
    });

    ws.send(JSON.stringify({ type: 'ready', uid }));
  });
}

export function broadcastTopicUpdate(topic: string, recipientUids?: string[]): void {
  if (connectedClients.size === 0) return;
  const targetSet = recipientUids ? new Set(recipientUids) : null;
  const payload = JSON.stringify({ type: 'topic:invalidate', topic, ts: Date.now() });
  for (const client of connectedClients) {
    if (client.ws.readyState !== WebSocket.OPEN) continue;
    if (targetSet && !targetSet.has(client.uid)) continue;
    client.ws.send(payload);
  }
}
