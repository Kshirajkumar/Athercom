import {
  createRealtimeClient,
  type RealtimeClient,
  type SealedLiveQuery,
} from '@neon/realtime/client';

let configuredRealtimeUrl = (
  (import.meta.env.VITE_NEON_REALTIME_URL as string | undefined) || ''
)
  .trim()
  .replace(/\/+$/, '');

let cachedRealtimeClient: RealtimeClient | null = null;
let cachedRealtimeClientUrl = '';

export function configureNeonRealtime(url?: string | null): void {
  const next = (url || configuredRealtimeUrl || '').trim().replace(/\/+$/, '');
  if (next !== configuredRealtimeUrl) {
    configuredRealtimeUrl = next;
    if (cachedRealtimeClient && cachedRealtimeClientUrl !== next) {
      try {
        cachedRealtimeClient.close();
      } catch {
        // Ignore close errors
      }
      cachedRealtimeClient = null;
    }
  }
}

export function isNeonRealtimeAvailable(): boolean {
  return Boolean(configuredRealtimeUrl);
}

function getRealtimeClient(): RealtimeClient | null {
  if (!configuredRealtimeUrl || typeof WebSocket === 'undefined') return null;
  if (!cachedRealtimeClient || cachedRealtimeClientUrl !== configuredRealtimeUrl) {
    cachedRealtimeClientUrl = configuredRealtimeUrl;
    cachedRealtimeClient = createRealtimeClient({
      url: configuredRealtimeUrl,
      logLevel: 'error',
    });
  }
  return cachedRealtimeClient;
}

export async function subscribeNeonSealedTopic(opts: {
  topic: 'chats' | 'messages' | 'alerts' | 'games' | 'rooms' | 'room_messages';
  targetId?: string;
  sealQuery: () => Promise<{ sealed: SealedLiveQuery<unknown> | null }>;
  onUpdate: () => void;
}): Promise<(() => void) | null> {
  const client = getRealtimeClient();
  if (!client) return null;

  try {
    const { sealed } = await opts.sealQuery();
    if (!sealed) return null;

    const sub = client.subscribe(sealed, {
      sealer: {
        seal: async () => {
          const refreshed = await opts.sealQuery();
          if (!refreshed.sealed) {
            throw new Error('Could not renew sealed query.');
          }
          return refreshed.sealed;
        },
      },
    });
    const stopRenew = sub.autoRenew();
    let initialized = false;
    const stopListen = sub.onChange((snapshot) => {
      if (snapshot.status === 'live') {
        if (!initialized) {
          initialized = true;
          return;
        }
        opts.onUpdate();
      }
    });

    return () => {
      stopListen();
      stopRenew();
      sub.unsubscribe();
    };
  } catch {
    return null;
  }
}

// ---------- Same-origin /ws WebSocket listener (works in Node / AI Studio immediately) ----------
type WsTopicListener = (topic: string) => void;
const wsListeners = new Set<WsTopicListener>();
let wsSocket: WebSocket | null = null;
let wsReconnectTimer: number | null = null;
let wsTokenProvider: (() => string | null) | null = null;

export function setWsTokenProvider(provider: () => string | null): void {
  wsTokenProvider = provider;
}

export function ensureTopicWebSocketConnected(): void {
  if (typeof window === 'undefined' || typeof WebSocket === 'undefined') return;
  if (wsSocket && (wsSocket.readyState === WebSocket.OPEN || wsSocket.readyState === WebSocket.CONNECTING)) {
    return;
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const token = wsTokenProvider ? wsTokenProvider() : null;
  const query = token ? `?token=${encodeURIComponent(token)}` : '';
  const url = `${proto}//${window.location.host}/ws${query}`;

  try {
    const sock = new WebSocket(url);
    wsSocket = sock;

    sock.addEventListener('message', (event) => {
      try {
        const msg = JSON.parse(String(event.data)) as { type?: string; topic?: string };
        if (msg.type === 'topic:invalidate' && typeof msg.topic === 'string') {
          for (const listener of wsListeners) {
            listener(msg.topic);
          }
        }
      } catch {
        // Ignore malformed frames
      }
    });

    sock.addEventListener('close', () => {
      if (wsSocket === sock) wsSocket = null;
      if (wsListeners.size > 0 && wsReconnectTimer === null) {
        wsReconnectTimer = window.setTimeout(() => {
          wsReconnectTimer = null;
          ensureTopicWebSocketConnected();
        }, 4000);
      }
    });

    sock.addEventListener('error', () => {
      // Quietly handle serverless platforms where WebSocket upgrade is disabled
    });
  } catch {
    // WebSocket unavailable
  }
}

export function closeTopicWebSocket(): void {
  if (wsReconnectTimer !== null) {
    window.clearTimeout(wsReconnectTimer);
    wsReconnectTimer = null;
  }
  if (wsSocket) {
    try {
      wsSocket.close();
    } catch {
      // Ignore close error
    }
    wsSocket = null;
  }
}

export function addWsTopicListener(listener: WsTopicListener): () => void {
  wsListeners.add(listener);
  ensureTopicWebSocketConnected();
  return () => {
    wsListeners.delete(listener);
    if (wsListeners.size === 0) {
      closeTopicWebSocket();
    }
  };
}
