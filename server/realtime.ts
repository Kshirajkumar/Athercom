import type http from 'node:http';
import { createRealtime, type SealedLiveQuery } from '@neon/realtime/server';
import { drizzleAdapter } from '@neon/realtime-drizzle';
import { and, asc, desc, eq, inArray, or, sql } from 'drizzle-orm';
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
          chatId: sql`${chatMembers.chatId} as "chatId"`,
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
          chatId: sql`${messages.chatId} as "chatId"`,
          senderId: sql`${messages.senderId} as "senderId"`,
          senderName: sql`${messages.senderName} as "senderName"`,
          senderInitial: sql`${messages.senderInitial} as "senderInitial"`,
          kind: messages.kind,
          text: messages.text,
          deleted: messages.deleted,
          pinned: messages.pinned,
          createdAt: sql`${messages.createdAt} as "createdAt"`,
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
          recipientUid: sql`${alerts.recipientUid} as "recipientUid"`,
          fromUid: sql`${alerts.fromUid} as "fromUid"`,
          fromName: sql`${alerts.fromName} as "fromName"`,
          fromInitial: sql`${alerts.fromInitial} as "fromInitial"`,
          text: alerts.text,
          read: alerts.read,
          targetScreen: sql`${alerts.targetScreen} as "targetScreen"`,
          targetId: sql`${alerts.targetId} as "targetId"`,
          createdAt: sql`${alerts.createdAt} as "createdAt"`,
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
          turnUid: sql`${games.turnUid} as "turnUid"`,
          boardState: sql`${games.boardState} as "boardState"`,
          winnerUid: sql`${games.winnerUid} as "winnerUid"`,
          updatedAt: sql`${games.updatedAt} as "updatedAt"`,
        })
        .from(games)
        .where(or(
          eq(games.creatorId, opts.uid),
          eq(games.opponentId, opts.uid),
          inArray(games.chatId, db.select({ chatId: chatMembers.chatId }).from(chatMembers).where(eq(chatMembers.uid, opts.uid)))
        ))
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
          isPlaying: sql`${rooms.isPlaying} as "isPlaying"`,
          positionSec: sql`${rooms.positionSec} as "positionSec"`,
          updatedAt: sql`${rooms.updatedAt} as "updatedAt"`,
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
          roomId: sql`${roomMessages.roomId} as "roomId"`,
          senderId: sql`${roomMessages.senderId} as "senderId"`,
          senderName: sql`${roomMessages.senderName} as "senderName"`,
          text: roomMessages.text,
          createdAt: sql`${roomMessages.createdAt} as "createdAt"`,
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
