import crypto from 'node:crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import { and, asc, desc, eq, gt, inArray, isNull, lt, ne, or, sql } from 'drizzle-orm';
import { ensureNeonSchema, getDb, getPool, isDatabaseConfigured } from '../src/db/index.ts';
import {
  alerts,
  attachments,
  chatMembers,
  chats,
  contacts,
  eventRsvps,
  events,
  games,
  gameActions,
  gameInvitations,
  messages,
  roomMembers,
  roomMessages,
  rooms,
  userPrivate,
  users,
} from '../src/db/schema.ts';
import {
  clearSessionCookie,
  extractTokenFromRequest,
  getGoogleClientId,
  getNeonAuthUrl,
  getNeonDataApiUrl,
  getNeonRealtimeUrl,
  hashPassword,
  setSessionCookie,
  signSessionToken,
  verifyGoogleIdToken,
  verifyNeonAuthJwt,
  verifyPassword,
  verifySameOriginMutation,
  verifySessionToken,
  type VerifiedNeonAuthUser,
} from './auth.ts';
import {
  deleteAttachmentFromObjectStorage,
  getAttachmentSignedReadUrl,
  isObjectStorageConfigured,
  uploadAttachmentToNeonStorage,
} from './storage.ts';
import {
  broadcastTopicUpdate,
  isNeonRealtimeConfigured,
  sealRealtimeTopicQuery,
  type SealableTopic,
} from './realtime.ts';
import { buildSharePreviewMeta } from '../src/utils/qrInvite.ts';

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const CRAWLER_UA_RE = /(WhatsApp|TelegramBot|Twitterbot|facebookexternalhit|Facebot|LinkedInBot|Discordbot|Slackbot|Applebot)/i;

export function isSocialCrawlerUserAgent(ua: string | undefined): boolean {
  return Boolean(ua && CRAWLER_UA_RE.test(ua));
}

function resolveRequestOrigin(req: Request): string {
  const configured = process.env.APP_URL?.trim().replace(/\/+$/, '');
  const fwdHost = req.headers['x-forwarded-host'];
  const host = (Array.isArray(fwdHost) ? fwdHost[0] : fwdHost || req.headers.host || '').split(',')[0].trim();
  const fwdProto = req.headers['x-forwarded-proto'];
  const rawProto = Array.isArray(fwdProto) ? fwdProto[0] : fwdProto || req.protocol || (req.secure ? 'https' : 'http');
  const proto = rawProto.split(',')[0].trim();
  if (host) return `${proto}://${host}`;
  return configured || 'https://athercom.vercel.app';
}

export async function renderCrawlerPreviewHtml(req: Request): Promise<string> {
  const origin = resolveRequestOrigin(req);
  const addUid = typeof req.query.add === 'string' ? req.query.add.trim().slice(0, 128) : undefined;
  const refHandle = typeof req.query.ref === 'string' ? req.query.ref.trim().slice(0, 32) : undefined;
  const joinId = typeof req.query.join === 'string' ? req.query.join.trim().slice(0, 128) : undefined;
  const groupNameParam = typeof req.query.group === 'string' ? req.query.group.trim().slice(0, 64) : undefined;

  let senderName: string | undefined;
  let resolvedRef = refHandle;
  let resolvedGroupName = groupNameParam;

  if (isDatabaseConfigured() && (addUid || joinId)) {
    try {
      await ensureNeonSchema();
      const db = getDb();
      if (addUid) {
        const rows = await db
          .select({ name: users.name, username: users.username })
          .from(users)
          .where(eq(users.uid, addUid))
          .limit(1);
        if (rows[0]) {
          senderName = rows[0].name;
          resolvedRef = resolvedRef || rows[0].username;
        }
      } else if (joinId && !resolvedGroupName) {
        const rows = await db
          .select({ name: chats.name })
          .from(chats)
          .where(eq(chats.id, joinId))
          .limit(1);
        if (rows[0]) {
          resolvedGroupName = rows[0].name;
        }
      }
    } catch {
      // Fall back gracefully to query parameters
    }
  }

  const meta = buildSharePreviewMeta({
    origin,
    addUid,
    refHandle: resolvedRef,
    senderName,
    joinId,
    groupName: resolvedGroupName,
  });

  const titleEsc = escapeHtml(meta.title);
  const descEsc = escapeHtml(meta.description);
  const urlEsc = escapeHtml(meta.url);
  const imgEsc = escapeHtml(meta.imageUrl);
  const siteEsc = escapeHtml(meta.siteName);

  const jsonLd = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: meta.siteName,
    url: meta.url,
    image: meta.imageUrl,
    applicationCategory: 'CommunicationApplication',
    operatingSystem: 'All',
    description: meta.description,
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
  }).replace(/</g, '\\u003c');

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${titleEsc}</title>
    <meta name="description" content="${descEsc}" />
    <link rel="canonical" href="${urlEsc}" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="${siteEsc}" />
    <meta property="og:url" content="${urlEsc}" />
    <meta property="og:title" content="${titleEsc}" />
    <meta property="og:description" content="${descEsc}" />
    <meta property="og:image" content="${imgEsc}" />
    <meta property="og:image:secure_url" content="${imgEsc}" />
    <meta property="og:image:type" content="image/jpeg" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:image:alt" content="${titleEsc}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${titleEsc}" />
    <meta name="twitter:description" content="${descEsc}" />
    <meta name="twitter:image" content="${imgEsc}" />
    <script type="application/ld+json">${jsonLd}</script>
  </head>
  <body>
    <main>
      <h1>${titleEsc}</h1>
      <p>${descEsc}</p>
      <a href="${urlEsc}">${siteEsc}</a>
    </main>
  </body>
</html>`;
}

type UserRow = typeof users.$inferSelect;
type PrivateRow = typeof userPrivate.$inferSelect;

interface AuthedRequest extends Request {
  authUser?: UserRow;
}

const VALID_USERNAME_RE = /^[a-zA-Z0-9_]{3,20}$/;
const VALID_THEME_COLORS = new Set(['indigo', 'violet', 'teal', 'rose', 'ocean']);
const VALID_THEMES = new Set(['system', 'light', 'dark']);
const VALID_ROOM_KINDS = new Set(['lounge', 'watch', 'live']);
const VALID_GAME_TYPES = new Set(['tictactoe', 'connect4', 'chess', 'highcard']);

function toPublicUser(u: UserRow) {
  return {
    uid: u.uid,
    name: u.name,
    username: u.username,
    usernameLower: u.usernameLower,
    mode: u.mode,
    status: u.status,
    avatarGlyph: u.avatarGlyph,
    themeColor: u.themeColor,
    publicKeyJwk: u.publicKeyJwk ?? undefined,
    online: u.online,
  };
}

function toSettings(p: PrivateRow | undefined) {
  return {
    theme: (p?.theme && VALID_THEMES.has(p.theme) ? p.theme : 'system') as
      | 'system'
      | 'light'
      | 'dark',
    showLastSeen: Boolean(p?.showLastSeen ?? true),
    readReceipts: Boolean(p?.readReceipts ?? true),
    showPreviews: Boolean(p?.showPreviews ?? false),
    pushEnabled: Boolean(p?.pushEnabled ?? true),
    soundsAndMotion: Boolean(p?.soundsAndMotion ?? true),
  };
}

function newId(prefix = ''): string {
  const id = crypto.randomUUID().replace(/-/g, '');
  return prefix ? `${prefix}_${id}` : id;
}

function sanitizePhone(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().slice(0, 24);
}

function getPgErrorCode(err: unknown): string | undefined {
  if (!err || typeof err !== 'object') return undefined;
  const e = err as { code?: string; cause?: { code?: string } };
  return e.code ?? e.cause?.code;
}

async function generateUniqueUsername(
  db: ReturnType<typeof getDb>,
  seedBase: string,
  uidHint: string
): Promise<string> {
  const base = seedBase.toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 14) || 'student';
  const candidates = [
    `${base}${uidHint.slice(0, 4).toLowerCase()}`.slice(0, 20),
    `${base}_${crypto.randomBytes(2).toString('hex')}`.slice(0, 20),
    `user_${crypto.randomBytes(4).toString('hex')}`.slice(0, 20),
  ];
  for (const cand of candidates) {
    const clean = cand.length >= 3 ? cand : `${cand}123`.slice(0, 20);
    const existing = await db
      .select({ uid: users.uid })
      .from(users)
      .where(eq(users.usernameLower, clean.toLowerCase()))
      .limit(1);
    if (existing.length === 0) return clean;
  }
  return `u_${crypto.randomBytes(5).toString('hex')}`;
}

async function resolveOrProvisionNeonUser(
  verified: VerifiedNeonAuthUser,
  publicKeyJwk?: string
): Promise<UserRow> {
  const db = getDb();
  const byUid = await db.select().from(users).where(eq(users.uid, verified.uid)).limit(1);
  if (byUid[0]) {
    const needsEmailSync =
      verified.email &&
      !verified.email.endsWith('@neon-auth.local') &&
      byUid[0].email.endsWith('@neon-auth.local');
    const needsKey = Boolean(publicKeyJwk && !byUid[0].publicKeyJwk);
    if (needsEmailSync || needsKey || !byUid[0].online) {
      const [updated] = await db
        .update(users)
        .set({
          online: true,
          ...(needsEmailSync ? { email: verified.email } : {}),
          ...(needsKey ? { publicKeyJwk } : {}),
          updatedAt: new Date(),
        })
        .where(eq(users.uid, byUid[0].uid))
        .returning();
      return updated ?? byUid[0];
    }
    return byUid[0];
  }

  if (verified.email && !verified.email.endsWith('@neon-auth.local')) {
    const byEmail = await db
      .select()
      .from(users)
      .where(eq(users.email, verified.email))
      .limit(1);
    if (byEmail[0]) {
      const [updated] = await db
        .update(users)
        .set({
          online: true,
          ...(publicKeyJwk && !byEmail[0].publicKeyJwk ? { publicKeyJwk } : {}),
          updatedAt: new Date(),
        })
        .where(eq(users.uid, byEmail[0].uid))
        .returning();
      return updated ?? byEmail[0];
    }
  }

  const fallbackHandle = await generateUniqueUsername(db, verified.name, verified.uid);
  try {
    const [created] = await db.transaction(async (tx) => {
      const [u] = await tx
        .insert(users)
        .values({
          uid: verified.uid,
          email: verified.email,
          passwordHash: null,
          name: verified.name,
          username: fallbackHandle,
          usernameLower: fallbackHandle.toLowerCase(),
          avatarGlyph: verified.name.charAt(0).toUpperCase() || 'C',
          publicKeyJwk: typeof publicKeyJwk === 'string' ? publicKeyJwk : null,
          online: true,
          emailVerified: verified.emailVerified,
        })
        .returning();
      await tx
        .insert(userPrivate)
        .values({
          uid: verified.uid,
          phone: '',
          usernameChosen: false,
        })
        .onConflictDoNothing();
      return [u];
    });
    return created;
  } catch (err) {
    if (getPgErrorCode(err) === '23505') {
      const retry = await db.select().from(users).where(eq(users.uid, verified.uid)).limit(1);
      if (retry[0]) return retry[0];
      const retryEmail = await db
        .select()
        .from(users)
        .where(eq(users.email, verified.email))
        .limit(1);
      if (retryEmail[0]) return retryEmail[0];
    }
    throw err;
  }
}

async function resolveAuthenticatedUser(req: Request): Promise<UserRow | null> {
  const { token } = extractTokenFromRequest(req);
  if (!token) return null;
  const db = getDb();

  const localPayload = verifySessionToken(token);
  if (localPayload) {
    const rows = await db.select().from(users).where(eq(users.uid, localPayload.uid)).limit(1);
    const user = rows[0];
    if (user && user.tokenVersion === localPayload.tv) {
      return user;
    }
    return null;
  }

  const neonVerified = await verifyNeonAuthJwt(token);
  if (neonVerified) {
    return resolveOrProvisionNeonUser(neonVerified);
  }

  return null;
}

async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): Promise<void> {
  if (!isDatabaseConfigured()) {
    res.status(503).json({
      error:
        'Database is not configured yet. Add DATABASE_URL from your Neon project to server environment variables.',
    });
    return;
  }
  try {
    await ensureNeonSchema();
    const user = await resolveAuthenticatedUser(req);
    if (!user) {
      res.status(401).json({ error: 'Unauthorized: Sign in required.' });
      return;
    }
    req.authUser = user;
    next();
  } catch (error) {
    console.error('Auth middleware error:', error);
    res.status(500).json({ error: 'Authentication service failed. Please try again.' });
  }
}

export function createApiApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));
  app.use('/api', verifySameOriginMutation);

  // Dynamic OpenGraph link-preview HTML for social crawlers & invite links
  app.get('/api/og', async (req, res) => {
    try {
      const html = await renderCrawlerPreviewHtml(req);
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=300');
      res.send(html);
    } catch (err) {
      console.error('OG preview render failed:', err);
      res.status(500).send('<!doctype html><title>Campus Chat</title>');
    }
  });

  // Health check
  app.get('/api/health', async (_req, res) => {
    const configured = isDatabaseConfigured();
    const capabilities = {
      neonAuthConfigured: Boolean(getNeonAuthUrl()),
      neonDataApiConfigured: Boolean(getNeonDataApiUrl()),
      neonRealtimeConfigured: isNeonRealtimeConfigured(),
      objectStorageConfigured: isObjectStorageConfigured(),
    };
    if (!configured) {
      res.json({ ok: false, configured: false, provider: 'neon-postgresql', ...capabilities });
      return;
    }
    try {
      await ensureNeonSchema();
      await getPool().query('SELECT 1');
      res.json({ ok: true, configured: true, provider: 'neon-postgresql', ...capabilities });
    } catch (err) {
      console.error('Neon healthcheck failed:', err);
      res
        .status(503)
        .json({ ok: false, configured: true, ...capabilities, error: 'Database unavailable.' });
    }
  });

  // Session inspection (returns 200 even when signed out to avoid noisy browser console errors)
  app.get('/api/auth/session', async (req, res) => {
    const dbConfigured = isDatabaseConfigured();
    const googleClientId = getGoogleClientId() || null;
    const neonAuthUrl = getNeonAuthUrl() || null;
    const neonDataApiUrl = getNeonDataApiUrl() || null;
    const neonRealtimeUrl = getNeonRealtimeUrl() || null;
    const objectStorageConfigured = isObjectStorageConfigured();
    const realtimeConfigured = isNeonRealtimeConfigured();

    const publicMeta = {
      dbConfigured,
      googleClientId,
      neonAuthUrl,
      neonDataApiUrl,
      neonRealtimeUrl,
      objectStorageConfigured,
      realtimeConfigured,
    };

    if (!dbConfigured) {
      res.json({ authenticated: false, ...publicMeta });
      return;
    }
    try {
      await ensureNeonSchema();
      const user = await resolveAuthenticatedUser(req);
      if (!user) {
        res.json({ authenticated: false, ...publicMeta });
        return;
      }
      const db = getDb();
      const privRows = await db
        .select()
        .from(userPrivate)
        .where(eq(userPrivate.uid, user.uid))
        .limit(1);
      let priv = privRows[0];
      if (!priv) {
        const inserted = await db
          .insert(userPrivate)
          .values({ uid: user.uid, usernameChosen: true })
          .onConflictDoNothing()
          .returning();
        priv = inserted[0];
      }
      res.json({
        authenticated: true,
        ...publicMeta,
        user: toPublicUser(user),
        settings: toSettings(priv),
        phone: priv?.phone ?? '',
        needsUsernameSetup: priv ? !priv.usernameChosen : false,
      });
    } catch (error) {
      console.error('Session read failed:', error);
      res.status(500).json({ error: 'Could not inspect session.' });
    }
  });

  // Exchange a verified Neon Better Auth JWT for an HttpOnly app session cookie & synced user profile
  app.post('/api/auth/neon-session', async (req, res) => {
    if (!isDatabaseConfigured()) {
      res.status(503).json({
        error:
          'Database is not configured yet. Add DATABASE_URL from your Neon project to server environment variables.',
      });
      return;
    }
    try {
      await ensureNeonSchema();
      const { token: extracted } = extractTokenFromRequest(req);
      const body = req.body as { token?: string; publicKeyJwk?: string };
      const jwt = (typeof body.token === 'string' && body.token.trim()) || extracted;
      if (!jwt) {
        res.status(401).json({ error: 'Missing Neon Auth token.' });
        return;
      }
      const verified = await verifyNeonAuthJwt(jwt);
      if (!verified) {
        res.status(401).json({ error: 'Invalid or expired Neon Auth token.' });
        return;
      }
      const db = getDb();
      const user = await resolveOrProvisionNeonUser(verified, body.publicKeyJwk);
      const privRows = await db
        .select()
        .from(userPrivate)
        .where(eq(userPrivate.uid, user.uid))
        .limit(1);
      const priv = privRows[0];
      const sessionToken = signSessionToken(user.uid, user.tokenVersion);
      setSessionCookie(res, req, sessionToken);
      res.json({
        token: sessionToken,
        user: toPublicUser(user),
        settings: toSettings(priv),
        phone: priv?.phone ?? '',
        needsUsernameSetup: priv ? !priv.usernameChosen : true,
      });
    } catch (error) {
      console.error('Neon Auth exchange failed:', error);
      res.status(500).json({ error: 'Could not complete Neon Auth sign-in.' });
    }
  });

  // Email + password signup
  // Legacy password signup is intentionally disabled. New accounts must be
  // created through Neon Auth so email verification cannot be bypassed.
  app.post('/api/auth/signup', (_req, res) => {
    res.status(410).json({
      error: 'Password signup has been retired. Create your account through the verified Neon Auth flow.',
    });
  });

  // Email + password login
  app.post('/api/auth/login', async (req, res) => {
    if (!isDatabaseConfigured()) {
      res.status(503).json({
        error:
          'Database is not configured yet. Add DATABASE_URL from your Neon project to server environment variables.',
      });
      return;
    }
    try {
      await ensureNeonSchema();
      const body = req.body as { email?: string; password?: string; publicKeyJwk?: string };
      const email = (body.email ?? '').trim().toLowerCase();
      const password = body.password ?? '';
      if (!email || !password) {
        res.status(400).json({ error: 'Email and password are required.' });
        return;
      }

      const db = getDb();
      const rows = await db.select().from(users).where(eq(users.email, email)).limit(1);
      const user = rows[0];
      if (!user || !user.passwordHash) {
        res.status(401).json({ error: 'Incorrect email or password. Please try again.' });
        return;
      }
      const valid = await verifyPassword(password, user.passwordHash);
      if (!valid) {
        res.status(401).json({ error: 'Incorrect email or password. Please try again.' });
        return;
      }

      const updateValues: Partial<typeof users.$inferInsert> = {
        online: true,
        updatedAt: new Date(),
      };
      if (typeof body.publicKeyJwk === 'string' && body.publicKeyJwk && !user.publicKeyJwk) {
        updateValues.publicKeyJwk = body.publicKeyJwk;
      }
      const [updatedUser] = await db
        .update(users)
        .set(updateValues)
        .where(eq(users.uid, user.uid))
        .returning();

      const privRows = await db
        .select()
        .from(userPrivate)
        .where(eq(userPrivate.uid, user.uid))
        .limit(1);
      const priv = privRows[0];

      const token = signSessionToken(updatedUser.uid, updatedUser.tokenVersion);
      setSessionCookie(res, req, token);
      res.json({
        token,
        user: toPublicUser(updatedUser),
        settings: toSettings(priv),
        phone: priv?.phone ?? '',
        needsUsernameSetup: priv ? !priv.usernameChosen : false,
      });
    } catch (error) {
      console.error('Login failed:', error);
      res.status(500).json({ error: 'Sign-in failed. Please try again.' });
    }
  });

  // Optional Google Sign-In (verified against Google's tokeninfo endpoint when GOOGLE_CLIENT_ID is configured)
  app.post('/api/auth/google', async (req, res) => {
    if (!isDatabaseConfigured()) {
      res.status(503).json({
        error:
          'Database is not configured yet. Add DATABASE_URL from your Neon project to server environment variables.',
      });
      return;
    }
    try {
      await ensureNeonSchema();
      const body = req.body as { credential?: string; publicKeyJwk?: string };
      if (!body.credential) {
        res.status(400).json({ error: 'Missing Google credential.' });
        return;
      }
      const verified = await verifyGoogleIdToken(body.credential);
      if (!verified) {
        res.status(401).json({ error: 'Google sign-in could not be verified.' });
        return;
      }

      const db = getDb();
      const existingRows = await db
        .select()
        .from(users)
        .where(eq(users.email, verified.email))
        .limit(1);
      let user = existingRows[0];
      let needsUsernameSetup = false;

      if (!user) {
        const uid = newId('usr');
        const fallbackHandle = await generateUniqueUsername(db, verified.name, uid);
        const [created] = await db.transaction(async (tx) => {
          const [u] = await tx
            .insert(users)
            .values({
              uid,
              email: verified.email,
              passwordHash: null,
              name: verified.name,
              username: fallbackHandle,
              usernameLower: fallbackHandle.toLowerCase(),
              avatarGlyph: verified.name.charAt(0).toUpperCase() || 'C',
              publicKeyJwk: typeof body.publicKeyJwk === 'string' ? body.publicKeyJwk : null,
              online: true,
              emailVerified: true,
            })
            .returning();
          await tx.insert(userPrivate).values({
            uid,
            phone: '',
            usernameChosen: false,
          });
          return [u];
        });
        user = created;
        needsUsernameSetup = true;
      } else {
        const [updated] = await db
          .update(users)
          .set({ online: true, updatedAt: new Date() })
          .where(eq(users.uid, user.uid))
          .returning();
        user = updated;
      }

      const privRows = await db
        .select()
        .from(userPrivate)
        .where(eq(userPrivate.uid, user.uid))
        .limit(1);
      const priv = privRows[0];
      if (priv) needsUsernameSetup = !priv.usernameChosen;

      const token = signSessionToken(user.uid, user.tokenVersion);
      setSessionCookie(res, req, token);
      res.json({
        token,
        user: toPublicUser(user),
        settings: toSettings(priv),
        phone: priv?.phone ?? '',
        needsUsernameSetup,
      });
    } catch (error) {
      console.error('Google sign-in failed:', error);
      res.status(500).json({ error: 'Google sign-in failed.' });
    }
  });

  // Logout
  app.post('/api/auth/logout', async (req, res) => {
    try {
      const { token } = extractTokenFromRequest(req);
      if (token && isDatabaseConfigured()) {
        const payload = verifySessionToken(token);
        if (payload) {
          await ensureNeonSchema();
          await getDb()
            .update(users)
            .set({
              online: false,
              tokenVersion: sql`${users.tokenVersion} + 1`,
              updatedAt: new Date(),
            })
            .where(eq(users.uid, payload.uid));
        }
      }
    } catch {
      // Clear cookie even if DB fails
    }
    clearSessionCookie(res, req);
    res.json({ ok: true });
  });

  // ---------- Protected User Routes ----------
  app.post('/api/users/me/keys', requireAuth, async (req: AuthedRequest, res) => {
    const me = req.authUser!;
    const { publicKeyJwk } = req.body as { publicKeyJwk?: string };
    if (typeof publicKeyJwk !== 'string' || publicKeyJwk.length < 20 || publicKeyJwk.length > 2000) {
      res.status(400).json({ error: 'Invalid public key.' });
      return;
    }
    try {
      const [updated] = await getDb()
        .update(users)
        .set({ publicKeyJwk, online: true, updatedAt: new Date() })
        .where(eq(users.uid, me.uid))
        .returning();
      res.json({ user: toPublicUser(updated) });
    } catch (err) {
      console.error('Key update failed:', err);
      res.status(500).json({ error: 'Could not sync encryption key.' });
    }
  });

  app.get('/api/users/username-available', requireAuth, async (req: AuthedRequest, res) => {
    const me = req.authUser!;
    const raw = typeof req.query.handle === 'string' ? req.query.handle : '';
    const clean = raw.trim().replace(/^@+/, '');
    const lower = clean.toLowerCase();
    if (!VALID_USERNAME_RE.test(clean)) {
      res.json({ available: false, clean, lower });
      return;
    }
    try {
      const rows = await getDb()
        .select({ uid: users.uid })
        .from(users)
        .where(eq(users.usernameLower, lower))
        .limit(1);
      const available = rows.length === 0 || rows[0].uid === me.uid;
      res.json({ available, clean, lower });
    } catch (err) {
      console.error('Username availability check failed:', err);
      res.status(500).json({ error: 'Could not check username availability.' });
    }
  });

  app.post('/api/users/username', requireAuth, async (req: AuthedRequest, res) => {
    const me = req.authUser!;
    const raw = (req.body as { username?: string }).username ?? '';
    const clean = raw.trim().replace(/^@+/, '');
    const lower = clean.toLowerCase();
    if (!VALID_USERNAME_RE.test(clean)) {
      res.status(400).json({ error: 'Use 3 to 20 letters, numbers, or underscores.' });
      return;
    }
    try {
      const db = getDb();
      const taken = await db
        .select({ uid: users.uid })
        .from(users)
        .where(eq(users.usernameLower, lower))
        .limit(1);
      if (taken.length > 0 && taken[0].uid !== me.uid) {
        res.status(409).json({ error: 'That @username is already taken.' });
        return;
      }
      await db.transaction(async (tx) => {
        await tx
          .update(users)
          .set({ username: clean, usernameLower: lower, updatedAt: new Date() })
          .where(eq(users.uid, me.uid));

        // Upsert the private profile marker. Older Neon-auth users may have a
        // public users row but no user_private row; a plain UPDATE silently
        // affects zero rows and makes onboarding reappear on every login.
        await tx
          .insert(userPrivate)
          .values({ uid: me.uid, usernameChosen: true })
          .onConflictDoUpdate({
            target: userPrivate.uid,
            set: { usernameChosen: true, updatedAt: new Date() },
          });
      });
      res.json({ username: clean, usernameLower: lower });
    } catch (err) {
      if (getPgErrorCode(err) === '23505') {
        res.status(409).json({ error: 'That @username is already taken.' });
        return;
      }
      console.error('Username claim failed:', err);
      res.status(500).json({ error: 'Could not update username.' });
    }
  });

  app.patch('/api/users/me', requireAuth, async (req: AuthedRequest, res) => {
    const me = req.authUser!;
    const patch = req.body as {
      name?: string;
      username?: string;
      mode?: string;
      status?: string;
      avatarGlyph?: string;
      themeColor?: string;
    };
    try {
      const db = getDb();
      const updateObj: Partial<typeof users.$inferInsert> = { updatedAt: new Date() };
      if (typeof patch.name === 'string' && patch.name.trim().length >= 2) {
        updateObj.name = patch.name.trim().slice(0, 60);
      }
      if (typeof patch.mode === 'string') {
        updateObj.mode = patch.mode.trim().slice(0, 40) || 'Online';
      }
      if (typeof patch.status === 'string') {
        updateObj.status = patch.status.trim().slice(0, 40) || 'Online';
      }
      if (typeof patch.avatarGlyph === 'string' && patch.avatarGlyph.trim()) {
        updateObj.avatarGlyph = patch.avatarGlyph.trim().slice(0, 4);
      }
      if (typeof patch.themeColor === 'string' && VALID_THEME_COLORS.has(patch.themeColor)) {
        updateObj.themeColor = patch.themeColor;
      }
      if (typeof patch.username === 'string') {
        const clean = patch.username.trim().replace(/^@+/, '');
        const lower = clean.toLowerCase();
        if (!VALID_USERNAME_RE.test(clean)) {
          res.status(400).json({ error: 'Use 3 to 20 letters, numbers, or underscores.' });
          return;
        }
        const existing = await db
          .select({ uid: users.uid })
          .from(users)
          .where(eq(users.usernameLower, lower))
          .limit(1);
        if (existing.length > 0 && existing[0].uid !== me.uid) {
          res.status(409).json({ error: 'That @username is already taken.' });
          return;
        }
        updateObj.username = clean;
        updateObj.usernameLower = lower;
      }

      const [updated] = await db
        .update(users)
        .set(updateObj)
        .where(eq(users.uid, me.uid))
        .returning();
      res.json({ user: toPublicUser(updated) });
    } catch (err) {
      if (getPgErrorCode(err) === '23505') {
        res.status(409).json({ error: 'That @username is already taken.' });
        return;
      }
      console.error('Profile update failed:', err);
      res.status(500).json({ error: 'Could not update profile.' });
    }
  });

  app.patch('/api/users/me/settings', requireAuth, async (req: AuthedRequest, res) => {
    const me = req.authUser!;
    const patch = req.body as {
      theme?: string;
      showLastSeen?: boolean;
      readReceipts?: boolean;
      showPreviews?: boolean;
      pushEnabled?: boolean;
      soundsAndMotion?: boolean;
      ambientLighting?: boolean;
      phone?: string;
      usernameChosen?: boolean;
    };
    try {
      const updateObj: Partial<typeof userPrivate.$inferInsert> = { updatedAt: new Date() };
      if (typeof patch.theme === 'string' && VALID_THEMES.has(patch.theme)) {
        updateObj.theme = patch.theme;
      }
      if (typeof patch.showLastSeen === 'boolean') updateObj.showLastSeen = patch.showLastSeen;
      if (typeof patch.readReceipts === 'boolean') updateObj.readReceipts = patch.readReceipts;
      if (typeof patch.showPreviews === 'boolean') updateObj.showPreviews = patch.showPreviews;
      if (typeof patch.pushEnabled === 'boolean') updateObj.pushEnabled = patch.pushEnabled;
      if (typeof patch.soundsAndMotion === 'boolean') {
        updateObj.soundsAndMotion = patch.soundsAndMotion;
      }
      if (typeof patch.ambientLighting === 'boolean') {
        updateObj.ambientLighting = patch.ambientLighting;
      }
      if (typeof patch.phone === 'string') updateObj.phone = sanitizePhone(patch.phone);
      if (typeof patch.usernameChosen === 'boolean') {
        updateObj.usernameChosen = patch.usernameChosen;
      }

      const [updated] = await getDb()
        .update(userPrivate)
        .set(updateObj)
        .where(eq(userPrivate.uid, me.uid))
        .returning();
      res.json({ settings: toSettings(updated), phone: updated?.phone ?? '' });
    } catch (err) {
      console.error('Private settings update failed:', err);
      res.status(500).json({ error: 'Could not update settings.' });
    }
  });

  app.delete('/api/users/me', requireAuth, async (req: AuthedRequest, res) => {
    const me = req.authUser!;
    try {
      await getDb().delete(users).where(eq(users.uid, me.uid));
      clearSessionCookie(res, req);
      res.json({ ok: true });
    } catch (err) {
      console.error('Delete account failed:', err);
      res.status(500).json({ error: 'Could not delete account.' });
    }
  });

  app.get('/api/users/lookup', requireAuth, async (req, res) => {
    const raw = typeof req.query.username === 'string' ? req.query.username : '';
    const lower = raw.trim().replace(/^@+/, '').toLowerCase();
    if (lower.length < 3) {
      res.json({ user: null });
      return;
    }
    try {
      const rows = await getDb()
        .select()
        .from(users)
        .where(eq(users.usernameLower, lower))
        .limit(1);
      res.json({ user: rows[0] ? toPublicUser(rows[0]) : null });
    } catch (err) {
      console.error('User lookup failed:', err);
      res.status(500).json({ error: 'Could not search user.' });
    }
  });

  app.get('/api/users/directory', requireAuth, async (req: AuthedRequest, res) => {
    const me = req.authUser!;
    try {
      const rows = await getDb()
        .select()
        .from(users)
        .where(ne(users.uid, me.uid))
        .orderBy(desc(users.updatedAt))
        .limit(30);
      res.json({ users: rows.map(toPublicUser) });
    } catch (err) {
      console.error('Directory list failed:', err);
      res.status(500).json({ error: 'Could not load directory.' });
    }
  });

  app.get('/api/users/:uid', requireAuth, async (req, res) => {
    const targetUid = String(req.params.uid || '').trim();
    if (!targetUid) {
      res.json({ user: null });
      return;
    }
    try {
      const rows = await getDb().select().from(users).where(eq(users.uid, targetUid)).limit(1);
      res.json({ user: rows[0] ? toPublicUser(rows[0]) : null });
    } catch (err) {
      console.error('User fetch failed:', err);
      res.status(500).json({ error: 'Could not load user.' });
    }
  });

  // ---------- Contacts Routes ----------
  app.get('/api/contacts', requireAuth, async (req: AuthedRequest, res) => {
    const me = req.authUser!;
    try {
      const rows = await getDb()
        .select()
        .from(contacts)
        .where(eq(contacts.ownerUid, me.uid))
        .orderBy(asc(contacts.name))
        .limit(100);
      res.json({
        contacts: rows.map((c) => ({
          contactUid: c.contactUid,
          name: c.name,
          username: c.username,
          initial: c.initial,
          status: c.status,
          phone: c.phone ?? undefined,
          blocked: c.blocked,
        })),
      });
    } catch (err) {
      console.error('Contacts list failed:', err);
      res.status(500).json({ error: 'Could not load contacts.' });
    }
  });

  app.post('/api/contacts', requireAuth, async (req: AuthedRequest, res) => {
    const me = req.authUser!;
    const { contactUid, phone } = req.body as { contactUid?: string; phone?: string };
    if (!contactUid || contactUid === me.uid) {
      res.status(400).json({ error: 'Select another valid user to add.' });
      return;
    }
    try {
      const db = getDb();
      const peerRows = await db.select().from(users).where(eq(users.uid, contactUid)).limit(1);
      const peer = peerRows[0];
      if (!peer) {
        res.status(404).json({ error: 'User not found.' });
        return;
      }
      const cleanPhone = sanitizePhone(phone) || null;
      await db
        .insert(contacts)
        .values({
          ownerUid: me.uid,
          contactUid: peer.uid,
          name: peer.name,
          username: peer.username,
          initial: peer.avatarGlyph.slice(0, 1).toUpperCase() || 'C',
          status: peer.status || 'Online',
          phone: cleanPhone,
          blocked: false,
        })
        .onConflictDoUpdate({
          target: [contacts.ownerUid, contacts.contactUid],
          set: {
            name: peer.name,
            username: peer.username,
            initial: peer.avatarGlyph.slice(0, 1).toUpperCase() || 'C',
            status: peer.status || 'Online',
            ...(cleanPhone !== null ? { phone: cleanPhone } : {}),
            blocked: false,
          },
        });
      res.status(201).json({ ok: true });
    } catch (err) {
      console.error('Save contact failed:', err);
      res.status(500).json({ error: 'Could not save contact.' });
    }
  });

  app.patch('/api/contacts/:contactUid', requireAuth, async (req: AuthedRequest, res) => {
    const me = req.authUser!;
    const contactUid = String(req.params.contactUid || '');
    const { blocked } = req.body as { blocked?: boolean };
    if (typeof blocked !== 'boolean') {
      res.status(400).json({ error: 'Invalid contact update.' });
      return;
    }
    try {
      await getDb()
        .update(contacts)
        .set({ blocked })
        .where(and(eq(contacts.ownerUid, me.uid), eq(contacts.contactUid, contactUid)));
      res.json({ ok: true });
    } catch (err) {
      console.error('Block contact failed:', err);
      res.status(500).json({ error: 'Could not update contact.' });
    }
  });

  app.delete('/api/contacts/:contactUid', requireAuth, async (req: AuthedRequest, res) => {
    const me = req.authUser!;
    const contactUid = String(req.params.contactUid || '');
    try {
      await getDb()
        .delete(contacts)
        .where(and(eq(contacts.ownerUid, me.uid), eq(contacts.contactUid, contactUid)));
      res.json({ ok: true });
    } catch (err) {
      console.error('Delete contact failed:', err);
      res.status(500).json({ error: 'Could not remove contact.' });
    }
  });

  // ---------- Chats & Members Routes ----------
  app.get('/api/chats', requireAuth, async (req: AuthedRequest, res) => {
    const me = req.authUser!;
    try {
      const db = getDb();
      const myMemberRows = await db
        .select({ chatId: chatMembers.chatId })
        .from(chatMembers)
        .where(eq(chatMembers.uid, me.uid));
      const ids = myMemberRows.map((m) => m.chatId);
      if (ids.length === 0) {
        res.json({ chats: [] });
        return;
      }
      const chatRows = await db
        .select()
        .from(chats)
        .where(inArray(chats.id, ids))
        .orderBy(desc(chats.lastMessageAt))
        .limit(40);

      // Direct-chat names are viewer-relative. The chats row stores the peer's
      // name from the creator's perspective, so returning c.name unchanged
      // makes the other participant see the creator's name in every DM.
      const memberRows = await db
        .select({
          chatId: chatMembers.chatId,
          uid: chatMembers.uid,
          name: chatMembers.name,
          initial: chatMembers.initial,
        })
        .from(chatMembers)
        .where(inArray(chatMembers.chatId, chatRows.map((chat) => chat.id)));

      const membersByChat = new Map<string, typeof memberRows>();
      for (const member of memberRows) {
        const existing = membersByChat.get(member.chatId) ?? [];
        existing.push(member);
        membersByChat.set(member.chatId, existing);
      }

      const visibleChats = chatRows.map((c) => {
        const members = membersByChat.get(c.id) ?? [];
        const peer = c.type === 'direct' ? members.find((member) => member.uid !== me.uid) : undefined;
        return {
          id: c.id,
          type: c.type,
          name: peer?.name || c.name,
          initial: peer?.initial || c.initial,
          ownerId: c.ownerId,
          memberIds: c.memberIds,
          lastMessageText: c.lastMessageText,
          lastMessageSenderId: c.lastMessageSenderId,
          lastMessageAt: c.lastMessageAt.getTime(),
          announcementTitle: c.announcementTitle ?? undefined,
          announcementSummary: c.announcementSummary ?? undefined,
          announcementDetails: c.announcementDetails ?? undefined,
          e2eeEnabled: c.e2eeEnabled,
        };
      });

      // Defensive de-duplication: a user should never see the same direct
      // participant twice if legacy rows were created with different IDs.
      const seenDirectPeers = new Set<string>();
      const dedupedChats = visibleChats.filter((chat) => {
        if (chat.type !== 'direct') return true;
        const peerId = chat.memberIds.find((uid) => uid !== me.uid);
        if (!peerId) return true;
        if (seenDirectPeers.has(peerId)) return false;
        seenDirectPeers.add(peerId);
        return true;
      });

      res.json({ chats: dedupedChats });
    } catch (err) {
      console.error('Chats list failed:', err);
      res.status(500).json({ error: 'Could not load chats.' });
    }
  });

  app.post('/api/chats/direct', requireAuth, async (req: AuthedRequest, res) => {
    const me = req.authUser!;
    const { peerUid } = req.body as { peerUid?: string };
    if (!peerUid || peerUid === me.uid) {
      res.status(400).json({ error: 'Select another user to message.' });
      return;
    }
    try {
      const db = getDb();
      const peerRows = await db.select().from(users).where(eq(users.uid, peerUid)).limit(1);
      const peer = peerRows[0];
      if (!peer) {
        res.status(404).json({ error: 'Peer user not found.' });
        return;
      }
      const sorted = [me.uid, peer.uid].sort();
      const chatId = `dm_${sorted[0]}_${sorted[1]}`.slice(0, 120);
      const existing = await db.select({ id: chats.id }).from(chats).where(eq(chats.id, chatId)).limit(1);
      if (existing.length > 0) {
        res.json({ chatId });
        return;
      }
      await db.transaction(async (tx) => {
        await tx
          .insert(chats)
          .values({
            id: chatId,
            type: 'direct',
            name: peer.name,
            initial: peer.avatarGlyph.slice(0, 1).toUpperCase() || 'C',
            ownerId: me.uid,
            memberIds: [me.uid, peer.uid],
            lastMessageText: 'Encrypted chat ready',
            lastMessageSenderId: me.uid,
            e2eeEnabled: Boolean(peer.publicKeyJwk),
          })
          .onConflictDoNothing();
        await tx
          .insert(chatMembers)
          .values([
            {
              chatId,
              uid: me.uid,
              name: me.name,
              initial: me.avatarGlyph.slice(0, 1).toUpperCase() || 'C',
              role: 'owner',
              muted: false,
            },
            {
              chatId,
              uid: peer.uid,
              name: peer.name,
              initial: peer.avatarGlyph.slice(0, 1).toUpperCase() || 'C',
              role: 'member',
              muted: false,
            },
          ])
          .onConflictDoNothing();
      });
      broadcastTopicUpdate('chats', [me.uid, peer.uid]);
      res.status(201).json({ chatId });
    } catch (err) {
      console.error('Create direct chat failed:', err);
      res.status(500).json({ error: 'Could not start chat.' });
    }
  });

  app.post('/api/chats/group', requireAuth, async (req: AuthedRequest, res) => {
    const me = req.authUser!;
    const { name, memberUids } = req.body as { name?: string; memberUids?: string[] };
    const cleanName = (name ?? '').trim().slice(0, 80);
    if (cleanName.length < 2) {
      res.status(400).json({ error: 'Group name must be at least 2 characters.' });
      return;
    }
    try {
      const db = getDb();
      const requestedIds = Array.isArray(memberUids)
        ? memberUids.filter((id) => typeof id === 'string' && id !== me.uid).slice(0, 24)
        : [];
      const extraUsers =
        requestedIds.length > 0
          ? await db.select().from(users).where(inArray(users.uid, requestedIds))
          : [];
      const allMemberIds = Array.from(new Set([me.uid, ...extraUsers.map((u) => u.uid)]));
      const chatId = newId('grp');

      await db.transaction(async (tx) => {
        await tx.insert(chats).values({
          id: chatId,
          type: 'group',
          name: cleanName,
          initial: cleanName.charAt(0).toUpperCase() || 'G',
          ownerId: me.uid,
          memberIds: allMemberIds,
          lastMessageText: 'Group created',
          lastMessageSenderId: me.uid,
          announcementTitle: 'Announcement',
          announcementSummary: `Welcome to ${cleanName.slice(0, 60)}`,
          announcementDetails:
            'Admins and moderators can pin updates, manage member roles, and moderate messages.',
          e2eeEnabled: false,
        });
        await tx.insert(chatMembers).values([
          {
            chatId,
            uid: me.uid,
            name: me.name,
            initial: me.avatarGlyph.slice(0, 1).toUpperCase() || 'C',
            role: 'owner',
            muted: false,
          },
          ...extraUsers.map((u) => ({
            chatId,
            uid: u.uid,
            name: u.name,
            initial: u.avatarGlyph.slice(0, 1).toUpperCase() || 'C',
            role: 'member',
            muted: false,
          })),
        ]);
      });

      broadcastTopicUpdate('chats', allMemberIds);
      res.status(201).json({ chatId });
    } catch (err) {
      console.error('Create group failed:', err);
      res.status(500).json({ error: 'Could not create group.' });
    }
  });

  app.get('/api/chats/:chatId/members', requireAuth, async (req: AuthedRequest, res) => {
    const me = req.authUser!;
    const chatId = String(req.params.chatId || '');
    try {
      const db = getDb();
      const myMem = await db
        .select()
        .from(chatMembers)
        .where(and(eq(chatMembers.chatId, chatId), eq(chatMembers.uid, me.uid)))
        .limit(1);
      if (myMem.length === 0) {
        res.status(403).json({ error: 'Forbidden.' });
        return;
      }
      const rows = await db.select().from(chatMembers).where(eq(chatMembers.chatId, chatId));
      res.json({
        members: rows.map((m) => ({
          uid: m.uid,
          name: m.name,
          initial: m.initial,
          role: m.role,
          muted: m.muted,
        })),
      });
    } catch (err) {
      console.error('Chat members failed:', err);
      res.status(500).json({ error: 'Could not load members.' });
    }
  });

  app.post('/api/chats/:chatId/members', requireAuth, async (req: AuthedRequest, res) => {
    const me = req.authUser!;
    const chatId = String(req.params.chatId || '');
    const { memberUids } = req.body as { memberUids?: string[] };
    const cleanUids = Array.isArray(memberUids)
      ? memberUids.filter((u) => typeof u === 'string').slice(0, 20)
      : [];
    if (cleanUids.length === 0) {
      res.json({ ok: true });
      return;
    }
    try {
      const db = getDb();
      const myMem = await db
        .select()
        .from(chatMembers)
        .where(and(eq(chatMembers.chatId, chatId), eq(chatMembers.uid, me.uid)))
        .limit(1);
      if (myMem.length === 0) {
        res.status(403).json({ error: 'Forbidden.' });
        return;
      }
      if (!['owner', 'admin'].includes(myMem[0].role)) {
        res.status(403).json({ error: 'Only group owners and admins can add members.' });
        return;
      }
      const chatRows = await db.select({ type: chats.type }).from(chats).where(eq(chats.id, chatId)).limit(1);
      if (chatRows.length === 0 || chatRows[0].type !== 'group') {
        res.status(400).json({ error: 'Members can only be added to group chats.' });
        return;
      }
      const peers = await db.select().from(users).where(inArray(users.uid, cleanUids));
      if (peers.length === 0) {
        res.json({ ok: true });
        return;
      }
      await db.transaction(async (tx) => {
        for (const p of peers) {
          await tx
            .insert(chatMembers)
            .values({
              chatId,
              uid: p.uid,
              name: p.name.slice(0, 60),
              initial: p.avatarGlyph.slice(0, 1).toUpperCase() || 'C',
              role: 'member',
              muted: false,
            })
            .onConflictDoNothing();
        }
        const allRows = await tx
          .select({ uid: chatMembers.uid })
          .from(chatMembers)
          .where(eq(chatMembers.chatId, chatId));
        await tx
          .update(chats)
          .set({ memberIds: allRows.map((r) => r.uid), updatedAt: new Date() })
          .where(eq(chats.id, chatId));
      });
      broadcastTopicUpdate('chats');
      res.json({ ok: true });
    } catch (err) {
      console.error('Add group members failed:', err);
      res.status(500).json({ error: 'Could not add members.' });
    }
  });

  app.patch('/api/chats/:chatId/members/:memberUid', requireAuth, async (req: AuthedRequest, res) => {
    const me = req.authUser!;
    const chatId = String(req.params.chatId || '');
    const memberUid = String(req.params.memberUid || '');
    const { role, muted } = req.body as { role?: string; muted?: boolean };
    if (!role || !['admin', 'moderator', 'member'].includes(role) || typeof muted !== 'boolean') {
      res.status(400).json({ error: 'Invalid role or mute update.' });
      return;
    }
    try {
      const db = getDb();
      const myMem = await db
        .select()
        .from(chatMembers)
        .where(and(eq(chatMembers.chatId, chatId), eq(chatMembers.uid, me.uid)))
        .limit(1);
      if (myMem.length === 0 || !['owner', 'admin'].includes(myMem[0].role)) {
        res.status(403).json({ error: 'Only owners or admins can update roles.' });
        return;
      }
      const targetMem = await db
        .select()
        .from(chatMembers)
        .where(and(eq(chatMembers.chatId, chatId), eq(chatMembers.uid, memberUid)))
        .limit(1);
      if (targetMem.length === 0 || targetMem[0].role === 'owner') {
        res.status(400).json({ error: 'Cannot modify group owner.' });
        return;
      }
      await db
        .update(chatMembers)
        .set({ role, muted })
        .where(and(eq(chatMembers.chatId, chatId), eq(chatMembers.uid, memberUid)));
      broadcastTopicUpdate('chats');
      res.json({ ok: true });
    } catch (err) {
      console.error('Member role update failed:', err);
      res.status(500).json({ error: 'Could not update member role.' });
    }
  });

  app.delete('/api/chats/:chatId/members/me', requireAuth, async (req: AuthedRequest, res) => {
    const me = req.authUser!;
    const chatId = String(req.params.chatId || '');
    try {
      const db = getDb();
      await db.transaction(async (tx) => {
        await tx
          .delete(chatMembers)
          .where(and(eq(chatMembers.chatId, chatId), eq(chatMembers.uid, me.uid)));
        const remaining = await tx
          .select({ uid: chatMembers.uid })
          .from(chatMembers)
          .where(eq(chatMembers.chatId, chatId));
        await tx
          .update(chats)
          .set({ memberIds: remaining.map((r) => r.uid), updatedAt: new Date() })
          .where(eq(chats.id, chatId));
      });
      res.json({ ok: true });
    } catch (err) {
      console.error('Leave group failed:', err);
      res.status(500).json({ error: 'Could not leave group.' });
    }
  });

  app.patch('/api/chats/:chatId/announcement', requireAuth, async (req: AuthedRequest, res) => {
    const me = req.authUser!;
    const chatId = String(req.params.chatId || '');
    const { summary, details } = req.body as { summary?: string; details?: string };
    try {
      const db = getDb();
      const myMem = await db
        .select()
        .from(chatMembers)
        .where(and(eq(chatMembers.chatId, chatId), eq(chatMembers.uid, me.uid)))
        .limit(1);
      if (myMem.length === 0 || !['owner', 'admin', 'moderator'].includes(myMem[0].role)) {
        res.status(403).json({ error: 'Only admins or moderators can update announcements.' });
        return;
      }
      await db
        .update(chats)
        .set({
          announcementSummary: (summary ?? '').slice(0, 200),
          announcementDetails: (details ?? '').slice(0, 600),
          updatedAt: new Date(),
        })
        .where(eq(chats.id, chatId));
      broadcastTopicUpdate('chats');
      res.json({ ok: true });
    } catch (err) {
      console.error('Update announcement failed:', err);
      res.status(500).json({ error: 'Could not update announcement.' });
    }
  });

  // ---------- Messages & Attachments Routes ----------
  app.get('/api/chats/:chatId/messages', requireAuth, async (req: AuthedRequest, res) => {
    const me = req.authUser!;
    const chatId = String(req.params.chatId || '');
    try {
      const db = getDb();
      const myMem = await db
        .select()
        .from(chatMembers)
        .where(and(eq(chatMembers.chatId, chatId), eq(chatMembers.uid, me.uid)))
        .limit(1);
      if (myMem.length === 0) {
        res.status(403).json({ error: 'Forbidden.' });
        return;
      }
      const rows = await db
        .select()
        .from(messages)
        .where(eq(messages.chatId, chatId))
        .orderBy(asc(messages.createdAt))
        .limit(120);
      res.json({
        messages: rows.map((m) => ({
          id: m.id,
          senderId: m.senderId,
          senderName: m.senderName,
          senderInitial: m.senderInitial,
          kind: m.kind,
          text: m.text,
          ciphertext: m.ciphertext ?? undefined,
          iv: m.iv ?? undefined,
          attachmentId: m.attachmentId ?? undefined,
          fileName: m.fileName ?? undefined,
          mimeType: m.mimeType ?? undefined,
          sizeBytes: m.sizeBytes ?? undefined,
          durationSec: m.durationSec ?? undefined,
          voiceEffect: m.voiceEffect ?? undefined,
          inviteGameId: m.inviteGameId ?? undefined,
          inviteGameType: m.inviteGameType ?? undefined,
          deleted: m.deleted,
          pinned: m.pinned,
          readBy: m.readBy,
          createdAt: m.createdAt.getTime(),
        })),
      });
    } catch (err) {
      console.error('Messages fetch failed:', err);
      res.status(500).json({ error: 'Could not load messages.' });
    }
  });

  app.post('/api/chats/:chatId/messages', requireAuth, async (req: AuthedRequest, res) => {
    const me = req.authUser!;
    let uploadedStorage: { bucket: string; key: string; sizeBytes: number } | null = null;
    let attachmentPersisted = false;
    const chatId = String(req.params.chatId || '');
    const body = req.body as {
      kind?: string;
      text?: string;
      ciphertext?: string;
      iv?: string;
      preview?: string;
      attachment?: { dataUrl: string; mimeType: string; fileName: string; sizeBytes: number };
      durationSec?: number;
      voiceEffect?: string;
      inviteGameId?: string;
      inviteGameType?: string;
    };
    try {
      const db = getDb();
      const myMem = await db
        .select()
        .from(chatMembers)
        .where(and(eq(chatMembers.chatId, chatId), eq(chatMembers.uid, me.uid)))
        .limit(1);
      if (myMem.length === 0) {
        res.status(403).json({ error: 'Forbidden.' });
        return;
      }
      if (myMem[0].muted) {
        res.status(403).json({ error: 'You are muted in this group.' });
        return;
      }
      const chatRows = await db.select().from(chats).where(eq(chats.id, chatId)).limit(1);
      const chat = chatRows[0];
      if (!chat) {
        res.status(404).json({ error: 'Chat not found.' });
        return;
      }

      const kind = body.kind ?? 'text';
      const msgId = newId('msg');
      let attachmentId: string | null = null;
      const preview = (body.preview || body.text || 'New message').slice(0, 160);


      if (body.attachment?.dataUrl) {
        attachmentId = newId('att');
        if (isObjectStorageConfigured()) {
          try {
            uploadedStorage = await uploadAttachmentToNeonStorage({
              chatId,
              attachmentId,
              fileName: body.attachment.fileName || 'file',
              mimeType: body.attachment.mimeType || 'application/octet-stream',
              dataUrl: body.attachment.dataUrl,
            });
          } catch (storageErr) {
            console.warn('Neon Object Storage upload failed, falling back to inline data:', storageErr);
            uploadedStorage = null;
          }
        }
      }

      await db.transaction(async (tx) => {
        if (body.attachment?.dataUrl && attachmentId) {
          await tx.insert(attachments).values({
            id: attachmentId,
            chatId,
            ownerId: me.uid,
            dataUrl: uploadedStorage ? null : body.attachment.dataUrl,
            storageBucket: uploadedStorage?.bucket ?? null,
            storageKey: uploadedStorage?.key ?? null,
            processed: !uploadedStorage,
            mimeType: (body.attachment.mimeType || 'application/octet-stream').slice(0, 80),
            fileName: (body.attachment.fileName || 'file').slice(0, 140),
            sizeBytes: uploadedStorage
              ? uploadedStorage.sizeBytes
              : Math.min(Math.max(0, Number(body.attachment.sizeBytes || 0)), 400000),
          });
        }
        await tx.insert(messages).values({
          id: msgId,
          chatId,
          senderId: me.uid,
          senderName: me.name.slice(0, 60),
          senderInitial: me.avatarGlyph.slice(0, 1).toUpperCase() || 'C',
          kind,
          text: (body.text ?? '').slice(0, 2000),
          ciphertext: body.ciphertext ?? null,
          iv: body.iv ?? null,
          attachmentId,
          fileName: body.attachment?.fileName?.slice(0, 140) ?? null,
          mimeType: body.attachment?.mimeType?.slice(0, 80) ?? null,
          sizeBytes: body.attachment ? Math.min(body.attachment.sizeBytes, 400000) : null,
          durationSec:
            body.durationSec !== undefined
              ? Math.min(120, Math.max(0, Math.round(body.durationSec)))
              : null,
          voiceEffect: body.voiceEffect ?? null,
          inviteGameId: body.inviteGameId ?? null,
          inviteGameType: body.inviteGameType ?? null,
          deleted: false,
          pinned: false,
          readBy: [me.uid],
        });
        await tx
          .update(chats)
          .set({
            lastMessageText: preview,
            lastMessageSenderId: me.uid,
            lastMessageAt: new Date(),
            updatedAt: new Date(),
          })
          .where(eq(chats.id, chatId));

        const recipients = chat.memberIds.filter((id) => id !== me.uid).slice(0, 10);
        if (recipients.length > 0) {
          await tx.insert(alerts).values(
            recipients.map((rUid) => ({
              id: newId('alrt'),
              recipientUid: rUid,
              fromUid: me.uid,
              fromName: me.name.slice(0, 60),
              fromInitial: me.avatarGlyph.slice(0, 1).toUpperCase() || 'C',
              text: preview.slice(0, 120),
              read: false,
              targetScreen: 'chat',
              targetId: chatId,
            }))
          );
        }
      });
      attachmentPersisted = true;

      broadcastTopicUpdate(`messages:${chatId}`, chat.memberIds);
      broadcastTopicUpdate('chats', chat.memberIds);
      broadcastTopicUpdate(
        'alerts',
        chat.memberIds.filter((id) => id !== me.uid)
      );

      res.status(201).json({ id: msgId });
    } catch (err) {
      // If the object upload succeeded but the message/attachment transaction
      // failed, remove the unreferenced object immediately. The scheduled
      // orphan sweep remains the fallback for cleanup failures.
      const orphanedStorage = uploadedStorage as { bucket: string; key: string; sizeBytes: number } | null;
      if (orphanedStorage && !attachmentPersisted) {
        try {
          await deleteAttachmentFromObjectStorage(orphanedStorage.bucket, orphanedStorage.key);
        } catch (cleanupError) {
          console.warn('Failed to roll back orphaned attachment upload:', cleanupError);
        }
      }
      console.error('Send message failed:', err);
      res.status(500).json({ error: 'Could not send message.' });
    }
  });

  app.get('/api/chats/:chatId/attachments/:attachmentId', requireAuth, async (req: AuthedRequest, res) => {
    const me = req.authUser!;
    const chatId = String(req.params.chatId || '');
    const attachmentId = String(req.params.attachmentId || '');
    try {
      const db = getDb();
      const myMem = await db
        .select()
        .from(chatMembers)
        .where(and(eq(chatMembers.chatId, chatId), eq(chatMembers.uid, me.uid)))
        .limit(1);
      if (myMem.length === 0) {
        res.status(403).json({ error: 'Forbidden.' });
        return;
      }
      const rows = await db
        .select()
        .from(attachments)
        .where(and(eq(attachments.id, attachmentId), eq(attachments.chatId, chatId)))
        .limit(1);
      const row = rows[0];
      if (!row) {
        res.json({ dataUrl: null, signedUrl: null });
        return;
      }
      if (row.storageBucket && row.storageKey && !row.dataUrl) {
        const signedUrl = await getAttachmentSignedReadUrl(row.storageBucket, row.storageKey, 300);
        res.json({ dataUrl: null, signedUrl });
        return;
      }
      res.json({ dataUrl: row.dataUrl ?? null, signedUrl: null });
    } catch (err) {
      console.error('Attachment fetch failed:', err);
      res.status(500).json({ error: 'Could not load attachment.' });
    }
  });

  app.post('/api/chats/:chatId/messages/:messageId/read', requireAuth, async (req: AuthedRequest, res) => {
    const me = req.authUser!;
    const chatId = String(req.params.chatId || '');
    const messageId = String(req.params.messageId || '');
    try {
      const db = getDb();
      const myMem = await db
        .select()
        .from(chatMembers)
        .where(and(eq(chatMembers.chatId, chatId), eq(chatMembers.uid, me.uid)))
        .limit(1);
      if (myMem.length === 0) {
        res.status(403).json({ error: 'Forbidden.' });
        return;
      }
      const rows = await db
        .select()
        .from(messages)
        .where(and(eq(messages.id, messageId), eq(messages.chatId, chatId)))
        .limit(1);
      const msg = rows[0];
      if (msg && !msg.readBy.includes(me.uid)) {
        await db
          .update(messages)
          .set({ readBy: [...msg.readBy, me.uid] })
          .where(eq(messages.id, messageId));
      }
      broadcastTopicUpdate(`messages:${chatId}`);
      res.json({ ok: true });
    } catch {
      res.json({ ok: false });
    }
  });

  app.patch('/api/chats/:chatId/messages/:messageId/pin', requireAuth, async (req: AuthedRequest, res) => {
    const me = req.authUser!;
    const chatId = String(req.params.chatId || '');
    const messageId = String(req.params.messageId || '');
    const { pinned } = req.body as { pinned?: boolean };
    if (typeof pinned !== 'boolean') {
      res.status(400).json({ error: 'Invalid pin value.' });
      return;
    }
    try {
      const db = getDb();
      const myMem = await db
        .select()
        .from(chatMembers)
        .where(and(eq(chatMembers.chatId, chatId), eq(chatMembers.uid, me.uid)))
        .limit(1);
      if (myMem.length === 0 || !['owner', 'admin', 'moderator'].includes(myMem[0].role)) {
        res.status(403).json({ error: 'Moderators only.' });
        return;
      }
      await db
        .update(messages)
        .set({ pinned })
        .where(and(eq(messages.id, messageId), eq(messages.chatId, chatId)));
      broadcastTopicUpdate(`messages:${chatId}`);
      res.json({ ok: true });
    } catch (err) {
      console.error('Pin message failed:', err);
      res.status(500).json({ error: 'Could not update pin.' });
    }
  });

  app.delete('/api/chats/:chatId/messages/:messageId', requireAuth, async (req: AuthedRequest, res) => {
    const me = req.authUser!;
    const chatId = String(req.params.chatId || '');
    const messageId = String(req.params.messageId || '');
    try {
      const db = getDb();
      const myMem = await db
        .select()
        .from(chatMembers)
        .where(and(eq(chatMembers.chatId, chatId), eq(chatMembers.uid, me.uid)))
        .limit(1);
      if (myMem.length === 0) {
        res.status(403).json({ error: 'Forbidden.' });
        return;
      }
      const msgRows = await db
        .select()
        .from(messages)
        .where(and(eq(messages.id, messageId), eq(messages.chatId, chatId)))
        .limit(1);
      const msg = msgRows[0];
      if (!msg) {
        res.status(404).json({ error: 'Message not found.' });
        return;
      }
      const isMod = ['owner', 'admin', 'moderator'].includes(myMem[0].role);
      if (msg.senderId !== me.uid && !isMod) {
        res.status(403).json({ error: 'Forbidden.' });
        return;
      }
      await db
        .update(messages)
        .set({ deleted: true, text: 'Message removed' })
        .where(eq(messages.id, messageId));
      broadcastTopicUpdate(`messages:${chatId}`);
      res.json({ ok: true });
    } catch (err) {
      console.error('Delete message failed:', err);
      res.status(500).json({ error: 'Could not delete message.' });
    }
  });

  // ---------- Rooms Routes ----------
  app.get('/api/rooms', requireAuth, async (_req, res) => {
    try {
      const db = getDb();
      const now = new Date();
      await db.update(rooms).set({ status: 'expired', deletedAt: now, updatedAt: now })
        .where(and(eq(rooms.status, 'active'), isNull(rooms.deletedAt), lt(rooms.lastActivityAt, new Date(now.getTime() - 86400000))));
      const rows = await db.select().from(rooms).where(isNull(rooms.deletedAt)).orderBy(desc(rooms.createdAt)).limit(30);
      res.json({ rooms: rows });
    } catch (err) {
      console.error('Rooms fetch failed:', err);
      res.status(500).json({ error: 'Could not load rooms.' });
    }
  });

  app.post('/api/rooms', requireAuth, async (req: AuthedRequest, res) => {
    const me = req.authUser!;
    const { title, kind, videoUrl } = req.body as { title?: string; kind?: string; videoUrl?: string };
    const cleanTitle = (title ?? '').trim().slice(0, 80);
    if (cleanTitle.length < 2 || !kind || !VALID_ROOM_KINDS.has(kind)) {
      res.status(400).json({ error: 'Enter a valid room title and type.' });
      return;
    }
    try {
      const id = newId('room');
      await getDb().transaction(async (tx) => {
        await tx.insert(rooms).values({
          id,
          title: cleanTitle,
          subtitle: kind === 'watch' ? `Hosted by ${me.name}` : '1 person inside',
          kind,
          hostId: me.uid,
          hostName: me.name.slice(0, 60),
          peopleCount: 1,
          status: 'active',
          visibility: 'public',
          maxMembers: 20,
          lastActivityAt: new Date(),
          expiresAt: new Date(Date.now() + 86400000),
          isPlaying: kind === 'watch',
          positionSec: 0,
          videoUrl: typeof videoUrl === 'string' && videoUrl.trim() ? videoUrl.trim().slice(0, 300) : null,
        });
        await tx.insert(roomMembers).values({
          roomId: id,
          uid: me.uid,
          displayName: me.name.slice(0, 60),
          role: 'host',
        });
      });
      broadcastTopicUpdate('rooms');
      res.status(201).json({ id });
    } catch (err) {
      console.error('Create room failed:', err);
      res.status(500).json({ error: 'Could not create room.' });
    }
  });

  app.patch('/api/rooms/:roomId/playback', requireAuth, async (req: AuthedRequest, res) => {
    const me = req.authUser!;
    const roomId = String(req.params.roomId || '');
    const { isPlaying, positionSec } = req.body as { isPlaying?: boolean; positionSec?: number };
    if (typeof isPlaying !== 'boolean' || (positionSec !== undefined && (!Number.isFinite(positionSec) || positionSec < 0))) {
      res.status(400).json({ error: 'Invalid playback payload.' });
      return;
    }
    try {
      const updated = await getDb()
        .update(rooms)
        .set({
          isPlaying,
          positionSec: Math.max(0, Math.round(Number(positionSec ?? 0))),
          updatedAt: new Date(),
        })
        .where(and(eq(rooms.id, roomId), eq(rooms.hostId, me.uid)))
        .returning({ id: rooms.id });
      if (updated.length === 0) {
        res.status(403).json({ error: 'Only the room host can control playback, or the room no longer exists.' });
        return;
      }
      broadcastTopicUpdate('rooms');
      res.json({ ok: true });
    } catch (err) {
      console.error('Playback update failed:', err);
      res.status(500).json({ error: 'Could not update playback.' });
    }
  });


  app.post('/api/rooms/:roomId/join', requireAuth, async (req: AuthedRequest, res) => {
    const me = req.authUser!;
    const roomId = String(req.params.roomId || '').trim();
    if (!roomId || roomId.length > 128) {
      res.status(400).json({ error: 'Invalid room.' });
      return;
    }
    try {
      const db = getDb();
      const room = await db.select().from(rooms).where(and(eq(rooms.id, roomId), isNull(rooms.deletedAt))).limit(1);
      if (!room[0] || room[0].status !== 'active' || (room[0].expiresAt && room[0].expiresAt <= new Date())) {
        res.status(410).json({ error: 'This room has expired or is no longer available.' });
        return;
      }
      let joined = false;
      await db.transaction(async (tx) => {
        const lockSql = 'SELECT id FROM rooms WHERE id = ' + "'" + roomId.replace(/'/g, "''") + "'" + " AND status = 'active' AND deleted_at IS NULL FOR UPDATE";
        await tx.execute(sql.raw(lockSql));
        const inserted = await tx.insert(roomMembers).values({
          roomId,
          uid: me.uid,
          displayName: me.name.slice(0, 60),
          role: 'member',
        }).onConflictDoNothing().returning({ uid: roomMembers.uid });
        joined = inserted.length > 0;
        if (joined) {
          const membersNow = await tx.select({ uid: roomMembers.uid }).from(roomMembers).where(eq(roomMembers.roomId, roomId));
          const memberCount = membersNow.length;
          if (memberCount > room[0].maxMembers) throw new Error('ROOM_FULL');
          await tx.update(rooms)
            .set({ peopleCount: memberCount, lastActivityAt: new Date(), expiresAt: new Date(Date.now() + 86400000), updatedAt: new Date() })
            .where(eq(rooms.id, roomId));
        }
      });
      broadcastTopicUpdate('rooms');
      res.json({ ok: true, joined });
    } catch (err) {
      if (err instanceof Error && err.message === 'ROOM_FULL') { res.status(409).json({ error: 'This room has reached its player limit.' }); return; }
      console.error('Join room failed:', err);
      res.status(500).json({ error: 'Could not join room.' });
    }
  });

  app.post('/api/rooms/:roomId/heartbeat', requireAuth, async (req: AuthedRequest, res) => {
    const me = req.authUser!;
    const roomId = String(req.params.roomId || '');
    try {
      const db = getDb();
      const member = await db.update(roomMembers).set({ lastSeenAt: new Date() })
        .where(and(eq(roomMembers.roomId, roomId), eq(roomMembers.uid, me.uid)))
        .returning({ uid: roomMembers.uid });
      if (!member[0]) { res.status(403).json({ error: 'You are not a member of this room.' }); return; }
      await db.update(rooms).set({ lastActivityAt: new Date(), expiresAt: new Date(Date.now() + 86400000), updatedAt: new Date() })
        .where(and(eq(rooms.id, roomId), isNull(rooms.deletedAt), eq(rooms.status, 'active')));
      res.json({ ok: true });
    } catch (err) { console.error('Room heartbeat failed:', err); res.status(500).json({ error: 'Could not refresh room presence.' }); }
  });

  app.post('/api/rooms/:roomId/leave', requireAuth, async (req: AuthedRequest, res) => {
    const me = req.authUser!;
    const roomId = String(req.params.roomId || '');
    try {
      const db = getDb();
      await db.transaction(async (tx) => {
        const room = (await tx.select().from(rooms).where(eq(rooms.id, roomId)).limit(1))[0];
        if (!room) return;
        await tx.delete(roomMembers).where(and(eq(roomMembers.roomId, roomId), eq(roomMembers.uid, me.uid)));
        const remaining = await tx.select().from(roomMembers).where(eq(roomMembers.roomId, roomId)).orderBy(asc(roomMembers.joinedAt));
        if (remaining.length === 0) {
          await tx.update(rooms).set({ status: 'expired', deletedAt: new Date(), peopleCount: 0, updatedAt: new Date() }).where(eq(rooms.id, roomId));
        } else {
          const nextHost = remaining.find((m) => m.role === 'host') ?? remaining[0];
          if (room.hostId === me.uid) {
            await tx.update(rooms).set({ hostId: nextHost.uid, hostName: nextHost.displayName, peopleCount: remaining.length, lastActivityAt: new Date(), updatedAt: new Date() }).where(eq(rooms.id, roomId));
            await tx.update(roomMembers).set({ role: 'member' }).where(eq(roomMembers.roomId, roomId));
            await tx.update(roomMembers).set({ role: 'host' }).where(and(eq(roomMembers.roomId, roomId), eq(roomMembers.uid, nextHost.uid)));
          } else {
            await tx.update(rooms).set({ peopleCount: remaining.length, lastActivityAt: new Date(), updatedAt: new Date() }).where(eq(rooms.id, roomId));
          }
        }
      });
      broadcastTopicUpdate('rooms');
      res.json({ ok: true });
    } catch (err) { console.error('Leave room failed:', err); res.status(500).json({ error: 'Could not leave room.' }); }
  });

  app.delete('/api/rooms/:roomId', requireAuth, async (req: AuthedRequest, res) => {
    const me = req.authUser!;
    const roomId = String(req.params.roomId || '');
    try {
      const rows = await getDb().update(rooms)
        .set({ status: 'deleted', deletedAt: new Date(), updatedAt: new Date() })
        .where(and(eq(rooms.id, roomId), eq(rooms.hostId, me.uid), isNull(rooms.deletedAt)))
        .returning({ id: rooms.id });
      if (!rows[0]) { res.status(403).json({ error: 'Only the current room host can delete this room.' }); return; }
      broadcastTopicUpdate('rooms');
      res.json({ ok: true });
    } catch (err) { console.error('Delete room failed:', err); res.status(500).json({ error: 'Could not delete room.' }); }
  });

  app.get('/api/rooms/:roomId/messages', requireAuth, async (req: AuthedRequest, res) => {
    const me = req.authUser!;
    const roomId = String(req.params.roomId || '');
    try {
      const db = getDb();
      const activeRoom = await db.select({ id: rooms.id }).from(rooms)
        .where(and(eq(rooms.id, roomId), eq(rooms.status, 'active'), isNull(rooms.deletedAt))).limit(1);
      const membership = await db.select({ uid: roomMembers.uid }).from(roomMembers)
        .where(and(eq(roomMembers.roomId, roomId), eq(roomMembers.uid, me.uid))).limit(1);
      if (!activeRoom[0]) { res.status(410).json({ error: 'This room is no longer available.' }); return; }
      if (!membership[0]) {
        res.status(403).json({ error: 'Join this room to view its chat.' });
        return;
      }
      const rows = await db
        .select()
        .from(roomMessages)
        .where(eq(roomMessages.roomId, roomId))
        .orderBy(asc(roomMessages.createdAt))
        .limit(80);
      res.json({ messages: rows });
    } catch (err) {
      console.error('Room messages failed:', err);
      res.status(500).json({ error: 'Could not load room chat.' });
    }
  });

  app.post('/api/rooms/:roomId/messages', requireAuth, async (req: AuthedRequest, res) => {
    const me = req.authUser!;
    const roomId = String(req.params.roomId || '');
    const { text } = req.body as { text?: string };
    const clean = (text ?? '').trim().slice(0, 400);
    if (!clean) {
      res.status(400).json({ error: 'Message cannot be empty.' });
      return;
    }
    try {
      const db = getDb();
      const activeRoom = await db.select({ id: rooms.id }).from(rooms)
        .where(and(eq(rooms.id, roomId), eq(rooms.status, 'active'), isNull(rooms.deletedAt))).limit(1);
      const membership = await db.select({ uid: roomMembers.uid }).from(roomMembers)
        .where(and(eq(roomMembers.roomId, roomId), eq(roomMembers.uid, me.uid))).limit(1);
      if (!activeRoom[0]) { res.status(410).json({ error: 'This room is no longer available.' }); return; }
      if (!membership[0]) {
        res.status(403).json({ error: 'Join this room before sending messages.' });
        return;
      }
      await db.transaction(async (tx) => {
        await tx.insert(roomMessages).values({ id: newId('rmsg'), roomId, senderId: me.uid, senderName: me.name.slice(0, 60), text: clean });
        await tx.update(roomMembers).set({ lastSeenAt: new Date() }).where(and(eq(roomMembers.roomId, roomId), eq(roomMembers.uid, me.uid)));
        await tx.update(rooms).set({ lastActivityAt: new Date(), expiresAt: new Date(Date.now() + 86400000), updatedAt: new Date() }).where(eq(rooms.id, roomId));
      });
      broadcastTopicUpdate(`room_messages:${roomId}`);
      res.status(201).json({ ok: true });
    } catch (err) {
      console.error('Room message failed:', err);
      res.status(500).json({ error: 'Could not send room message.' });
    }
  });

  // ---------- Events Routes ----------
  app.get('/api/events', requireAuth, async (req: AuthedRequest, res) => {
    const me = req.authUser!;
    try {
      const db = getDb();
      const evRows = await db.select().from(events).orderBy(desc(events.createdAt)).limit(40);
      const rsvpRows = await db
        .select({ eventId: eventRsvps.eventId })
        .from(eventRsvps)
        .where(eq(eventRsvps.uid, me.uid));
      res.json({
        events: evRows,
        goingIds: rsvpRows.map((r) => r.eventId),
      });
    } catch (err) {
      console.error('Events list failed:', err);
      res.status(500).json({ error: 'Could not load events.' });
    }
  });

  app.post('/api/events', requireAuth, async (req: AuthedRequest, res) => {
    const me = req.authUser!;
    const { title, schedule, location } = req.body as {
      title?: string;
      schedule?: string;
      location?: string;
    };
    const t = (title ?? '').trim().slice(0, 80);
    const s = (schedule ?? '').trim().slice(0, 80);
    const l = (location ?? '').trim().slice(0, 80);
    if (!t || !s || !l) {
      res.status(400).json({ error: 'Fill in title, date/time, and location.' });
      return;
    }
    try {
      const id = newId('evt');
      await getDb().transaction(async (tx) => {
        await tx.insert(events).values({
          id,
          title: t,
          schedule: s,
          location: l,
          creatorId: me.uid,
          attendeeCount: 1,
        });
        await tx.insert(eventRsvps).values({
          eventId: id,
          uid: me.uid,
          displayName: me.name.slice(0, 60),
          status: 'going',
        });
      });
      broadcastTopicUpdate('events');
      res.status(201).json({ id });
    } catch (err) {
      console.error('Create event failed:', err);
      res.status(500).json({ error: 'Could not create event.' });
    }
  });

  app.post('/api/events/:eventId/rsvp', requireAuth, async (req: AuthedRequest, res) => {
    const me = req.authUser!;
    const eventId = String(req.params.eventId || '');
    const { currentlyGoing } = req.body as { currentlyGoing?: boolean };
    try {
      const db = getDb();
      await db.transaction(async (tx) => {
        if (currentlyGoing) {
          const deleted = await tx
            .delete(eventRsvps)
            .where(and(eq(eventRsvps.eventId, eventId), eq(eventRsvps.uid, me.uid)))
            .returning();
          if (deleted.length > 0) {
            await tx
              .update(events)
              .set({ attendeeCount: sql`GREATEST(0, ${events.attendeeCount} - 1)` })
              .where(eq(events.id, eventId));
          }
        } else {
          const inserted = await tx
            .insert(eventRsvps)
            .values({
              eventId,
              uid: me.uid,
              displayName: me.name.slice(0, 60),
              status: 'going',
            })
            .onConflictDoNothing()
            .returning();
          if (inserted.length > 0) {
            await tx
              .update(events)
              .set({ attendeeCount: sql`${events.attendeeCount} + 1` })
              .where(eq(events.id, eventId));
          }
        }
      });
      broadcastTopicUpdate('events');
      res.json({ ok: true });
    } catch (err) {
      console.error('Toggle RSVP failed:', err);
      res.status(500).json({ error: 'Could not update RSVP.' });
    }
  });

  // ---------- Alerts Routes ----------
  app.get('/api/alerts', requireAuth, async (req: AuthedRequest, res) => {
    const me = req.authUser!;
    try {
      const db = getDb();
      const now = new Date();
      await db.delete(alerts).where(lt(alerts.expiresAt, now));
      const rows = await db.select().from(alerts)
        .where(and(eq(alerts.recipientUid, me.uid), or(isNull(alerts.expiresAt), gt(alerts.expiresAt, now))))
        .orderBy(desc(alerts.createdAt))
        .limit(40);
      res.json({ alerts: rows });
    } catch (err) {
      console.error('Alerts fetch failed:', err);
      res.status(500).json({ error: 'Could not load alerts.' });
    }
  });

  app.post('/api/alerts/read-all', requireAuth, async (req: AuthedRequest, res) => {
    const me = req.authUser!;
    try {
      await getDb()
        .update(alerts)
        .set({ read: true })
        .where(eq(alerts.recipientUid, me.uid));
      res.json({ ok: true });
    } catch (err) {
      console.error('Mark all alerts read failed:', err);
      res.status(500).json({ error: 'Could not update alerts.' });
    }
  });

  app.post('/api/alerts/:alertId/read', requireAuth, async (req: AuthedRequest, res) => {
    const me = req.authUser!;
    const alertId = String(req.params.alertId || '');
    try {
      await getDb()
        .update(alerts)
        .set({ read: true })
        .where(and(eq(alerts.id, alertId), eq(alerts.recipientUid, me.uid)));
      res.json({ ok: true });
    } catch (err) {
      console.error('Mark alert read failed:', err);
      res.status(500).json({ error: 'Could not update alert.' });
    }
  });

  // ---------- Multiplayer Games Routes ----------
  app.get('/api/games', requireAuth, async (req: AuthedRequest, res) => {
    const me = req.authUser!;
    try {
      const db = getDb();
      const now = new Date();
      await db.update(games).set({ status: 'expired', expiresAt: null, updatedAt: now })
        .where(and(eq(games.status, 'waiting'), lt(games.expiresAt, now)));
      await db.update(games).set({ status: 'expired', expiresAt: null, updatedAt: now })
        .where(and(eq(games.status, 'active'), lt(games.lastActivityAt, new Date(now.getTime() - 7 * 86400000))));
      await db.update(games).set({ status: 'expired', expiresAt: null, updatedAt: now })
        .where(and(eq(games.status, 'paused'), lt(games.expiresAt, now)));
      const rows = await db
        .select()
        .from(games)
        .where(and(isNull(games.deletedAt), or(
          eq(games.creatorId, me.uid),
          eq(games.opponentId, me.uid),
          inArray(games.chatId, db.select({ chatId: chatMembers.chatId }).from(chatMembers).where(eq(chatMembers.uid, me.uid)))
        )))
        .orderBy(desc(games.updatedAt))
        .limit(25);
      res.json({ games: rows });
    } catch (err) {
      console.error('Games fetch failed:', err);
      res.status(500).json({ error: 'Could not load games.' });
    }
  });

  app.post('/api/games', requireAuth, async (req: AuthedRequest, res) => {
    const me = req.authUser!;
    const { type, initialBoard, chatId } = req.body as {
      type?: string;
      initialBoard?: string;
      chatId?: string;
      clientRequestId?: string;
    };
    if (!type || !VALID_GAME_TYPES.has(type) || typeof initialBoard !== 'string') {
      res.status(400).json({ error: 'Invalid game parameters.' });
      return;
    }
    try {
      const db = getDb();
      if (chatId) {
        const membership = await db.select({ uid: chatMembers.uid }).from(chatMembers)
          .where(and(eq(chatMembers.chatId, chatId), eq(chatMembers.uid, me.uid))).limit(1);
        if (membership.length === 0) {
          res.status(403).json({ error: 'You are not a member of this conversation.' });
          return;
        }
      }
      const requestId = typeof req.body?.clientRequestId === 'string' ? req.body.clientRequestId.trim().slice(0, 100) : '';
      if (requestId) {
        const existing = await db.select({ id: games.id }).from(games)
          .where(and(eq(games.creatorId, me.uid), eq(games.clientRequestId, requestId))).limit(1);
        if (existing[0]) { res.status(200).json({ id: existing[0].id, reused: true }); return; }
      }
      const id = newId('game');
      const now = new Date();
      await db.insert(games).values({
        id,
        type,
        chatId: chatId ?? null,
        creatorId: me.uid,
        creatorName: me.name.slice(0, 60),
        status: 'waiting',
        turnUid: me.uid,
        hostUid: me.uid,
        lastActivityAt: now,
        expiresAt: new Date(now.getTime() + 86400000),
        clientRequestId: requestId || null,
        // Card-game state is initialized by the server; never accept a client-supplied
        // deck, score, or pre-drawn cards as authoritative state.
        boardState: type === 'highcard'
          ? JSON.stringify({ round: 1, draws: {}, scores: {} })
          : type === 'tictactoe'
            ? '---------'
            : type === 'connect4'
              ? Array(6).fill('-------').join('|')
              : initialBoard.slice(0, 400),
      });
      if (chatId) {
        const recipients = await db.select({ uid: chatMembers.uid }).from(chatMembers)
          .where(and(eq(chatMembers.chatId, chatId), ne(chatMembers.uid, me.uid)));
        if (recipients.length) {
          await db.insert(gameInvitations).values(recipients.map((recipient) => ({
            id: newId('ginv'), gameId: id, chatId, inviterUid: me.uid, inviteeUid: recipient.uid,
            status: 'pending', expiresAt: new Date(now.getTime() + 86400000),
          }))).onConflictDoNothing();
        }
      }
      broadcastTopicUpdate('games');
      res.status(201).json({ id });
    } catch (err) {
      console.error('Create game failed:', err);
      res.status(500).json({ error: 'Could not create game.' });
    }
  });

  app.post('/api/games/:gameId/join', requireAuth, async (req: AuthedRequest, res) => {
    const me = req.authUser!;
    const gameId = String(req.params.gameId || '');
    try {
      const db = getDb();
      const rows = await db.select().from(games).where(eq(games.id, gameId)).limit(1);
      const game = rows[0];
      if (!game || game.deletedAt || game.status !== 'waiting' || game.creatorId === me.uid || (game.expiresAt && game.expiresAt <= new Date())) {
        res.status(400).json({ error: 'Game cannot be joined.' });
        return;
      }
      if (game.chatId) {
        const membership = await db.select({ uid: chatMembers.uid }).from(chatMembers)
          .where(and(eq(chatMembers.chatId, game.chatId), eq(chatMembers.uid, me.uid))).limit(1);
        if (membership.length === 0) {
          res.status(403).json({ error: 'You are not a member of this conversation.' });
          return;
        }
      }
      const joined = await db
        .update(games)
        .set({
          opponentId: me.uid,
          opponentName: me.name.slice(0, 60),
          status: 'active',
          turnUid: me.uid,
          lastActivityAt: new Date(),
          expiresAt: new Date(Date.now() + 7 * 86400000),
          updatedAt: new Date(),
        })
        .where(and(eq(games.id, gameId), eq(games.status, 'waiting'), gt(games.expiresAt, new Date()), isNull(games.deletedAt)))
        .returning({ id: games.id });
      if (joined.length === 0) {
        res.status(409).json({ error: 'This match has already been joined.' });
        return;
      }
      await db.update(gameInvitations).set({ status: 'accepted', respondedAt: new Date() })
        .where(and(eq(gameInvitations.gameId, gameId), eq(gameInvitations.inviteeUid, me.uid), eq(gameInvitations.status, 'pending')));
      broadcastTopicUpdate('games', [game.creatorId, me.uid]);
      res.json({ ok: true });
    } catch (err) {
      console.error('Join game failed:', err);
      res.status(500).json({ error: 'Could not join game.' });
    }
  });

  app.post('/api/games/:gameId/decline', requireAuth, async (req: AuthedRequest, res) => {
    const me = req.authUser!;
    const gameId = String(req.params.gameId || '');
    try {
      const declined = await getDb().update(gameInvitations)
        .set({ status: 'declined', respondedAt: new Date() })
        .where(and(eq(gameInvitations.gameId, gameId), eq(gameInvitations.inviteeUid, me.uid), eq(gameInvitations.status, 'pending'), gt(gameInvitations.expiresAt, new Date())))
        .returning({ id: gameInvitations.id });
      if (!declined[0]) { res.status(404).json({ error: 'Invitation not found or expired.' }); return; }
      broadcastTopicUpdate('games');
      res.json({ ok: true });
    } catch (err) { console.error('Decline game invite failed:', err); res.status(500).json({ error: 'Could not decline this invitation.' }); }
  });

  // Server-authoritative card draw for the in-chat High Card Duel.
  app.post('/api/games/:gameId/draw-card', requireAuth, async (req: AuthedRequest, res) => {
    const me = req.authUser!;
    const gameId = String(req.params.gameId || '');
    const idempotencyKey = typeof req.body?.idempotencyKey === 'string' ? req.body.idempotencyKey.trim().slice(0, 120) : '';
    if (idempotencyKey.length < 8) { res.status(400).json({ error: 'A unique idempotency key is required for this draw.' }); return; }
    try {
      const db = getDb();
      const priorAction = await db.select({ id: gameActions.id }).from(gameActions)
        .where(and(eq(gameActions.gameId, gameId), eq(gameActions.actorUid, me.uid), eq(gameActions.idempotencyKey, idempotencyKey))).limit(1);
      if (priorAction[0]) { res.json({ ok: true, duplicate: true }); return; }
      const rows = await db.select().from(games).where(eq(games.id, gameId)).limit(1);
      const game = rows[0];
      if (!game || game.deletedAt || game.type !== 'highcard' || game.status !== 'active' || (game.expiresAt && game.expiresAt <= new Date())) {
        res.status(404).json({ error: 'Card match is not active.' });
        return;
      }
      if (!game.opponentId || (game.creatorId !== me.uid && game.opponentId !== me.uid)) {
        res.status(403).json({ error: 'You are not a player in this match.' });
        return;
      }
      if (game.turnUid !== me.uid) {
        res.status(409).json({ error: 'It is not your turn yet.' });
        return;
      }

      let board: {
        round: number;
        draws: Record<string, { rank: number; suit: string }>;
        scores: Record<string, number>;
        lastRound?: { round: number; cards: Record<string, { rank: number; suit: string }>; winnerUid: string | null };
      };
      try {
        const parsed = JSON.parse(game.boardState);
        board = {
          round: Number.isInteger(parsed.round) && parsed.round > 0 ? parsed.round : 1,
          draws: parsed.draws && typeof parsed.draws === 'object' ? parsed.draws : {},
          scores: parsed.scores && typeof parsed.scores === 'object' ? parsed.scores : {},
          lastRound: parsed.lastRound,
        };
      } catch {
        board = { round: 1, draws: {}, scores: {} };
      }
      if (board.draws[me.uid]) {
        res.status(409).json({ error: 'You have already drawn this round.' });
        return;
      }

      const suits = ['♠', '♥', '♦', '♣'];
      const card = { rank: crypto.randomInt(2, 15), suit: suits[crypto.randomInt(0, suits.length)] };
      const draws = { ...board.draws, [me.uid]: card };
      const scores = { ...board.scores };
      const otherUid = me.uid === game.creatorId ? game.opponentId : game.creatorId;
      let nextTurnUid = otherUid;
      let nextStatus: 'active' | 'finished' = 'active';
      let winnerUid: string | null = null;
      let nextBoard: typeof board = { ...board, draws, scores };

      if (draws[game.creatorId] && draws[game.opponentId]) {
        const creatorCard = draws[game.creatorId];
        const opponentCard = draws[game.opponentId];
        let roundWinner: string | null = null;
        if (creatorCard.rank > opponentCard.rank) {
          roundWinner = game.creatorId;
          scores[game.creatorId] = (scores[game.creatorId] ?? 0) + 1;
        } else if (opponentCard.rank > creatorCard.rank) {
          roundWinner = game.opponentId;
          scores[game.opponentId] = (scores[game.opponentId] ?? 0) + 1;
        }
        const creatorScore = scores[game.creatorId] ?? 0;
        const opponentScore = scores[game.opponentId] ?? 0;
        const reachedTarget = creatorScore >= 2 || opponentScore >= 2;
        const reachedLimit = board.round >= 5;
        if (reachedTarget || reachedLimit) {
          nextStatus = 'finished';
          winnerUid = creatorScore === opponentScore ? 'draw' : creatorScore > opponentScore ? game.creatorId : game.opponentId;
          nextBoard = { ...board, round: board.round, draws, scores, lastRound: { round: board.round, cards: draws, winnerUid: roundWinner } };
        } else {
          nextBoard = { ...board, round: board.round + 1, draws: {}, scores, lastRound: { round: board.round, cards: draws, winnerUid: roundWinner } };
          nextTurnUid = game.creatorId;
        }
      }

      const saved = await db.transaction(async (tx) => {
        const updated = await tx.update(games)
          .set({ boardState: JSON.stringify(nextBoard).slice(0, 400), turnUid: nextTurnUid, status: nextStatus, winnerUid,
            lastActivityAt: new Date(), expiresAt: nextStatus === 'finished' ? null : new Date(Date.now() + 7 * 86400000),
            completedAt: nextStatus === 'finished' ? new Date() : null, version: game.version + 1,
            moveSequence: game.moveSequence + 1, updatedAt: new Date() })
          .where(and(eq(games.id, gameId), eq(games.turnUid, me.uid), eq(games.status, 'active'), eq(games.boardState, game.boardState)))
          .returning({ id: games.id });
        if (!updated[0]) return false;
        await tx.insert(gameActions).values({ id: newId('gact'), gameId, actorUid: me.uid, idempotencyKey, action: { draw: 1 }, resultingVersion: game.version + 1 });
        return true;
      });
      if (!saved) {
        res.status(409).json({ error: 'The match changed before your card was saved. Refresh and try again.' });
        return;
      }
      broadcastTopicUpdate('games', [game.creatorId, game.opponentId]);
      res.json({ ok: true });
    } catch (err) {
      console.error('High Card draw failed:', err);
      res.status(500).json({ error: 'Could not draw a card. Please try again.' });
    }
  });

  app.post('/api/games/:gameId/move', requireAuth, async (req: AuthedRequest, res) => {
    const me = req.authUser!;
    const gameId = String(req.params.gameId || '');
    const body = req.body as { action?: { index?: number; column?: number }; idempotencyKey?: string };
    const action = body?.action;
    const idempotencyKey = typeof body?.idempotencyKey === 'string' ? body.idempotencyKey.trim().slice(0, 120) : '';
    if (idempotencyKey.length < 8) { res.status(400).json({ error: 'A unique idempotency key is required for every move.' }); return; }
    if (!action || (action.index === undefined && action.column === undefined)) {
      res.status(400).json({ error: 'A valid move action is required.' });
      return;
    }
    try {
      const db = getDb();
      const priorAction = await db.select({ id: gameActions.id }).from(gameActions)
        .where(and(eq(gameActions.gameId, gameId), eq(gameActions.actorUid, me.uid), eq(gameActions.idempotencyKey, idempotencyKey))).limit(1);
      if (priorAction[0]) { res.json({ ok: true, duplicate: true }); return; }
      const rows = await db.select().from(games).where(eq(games.id, gameId)).limit(1);
      const game = rows[0];
      if (!game || game.deletedAt || game.status !== 'active' || (game.expiresAt && game.expiresAt <= new Date())) {
        res.status(410).json({ error: 'This game is no longer active. Start a new match to continue.' });
        return;
      }
      if (!game.opponentId || (game.creatorId !== me.uid && game.opponentId !== me.uid)) {
        res.status(403).json({ error: 'You are not a player in this match.' });
        return;
      }
      if (game.turnUid !== me.uid) {
        res.status(409).json({ error: 'It is not your turn.' });
        return;
      }
      if (game.type !== 'tictactoe' && game.type !== 'connect4') {
        res.status(400).json({ error: 'This game does not support this move endpoint.' });
        return;
      }

      let nextBoard = '';
      let winner: 'creator' | 'opponent' | 'draw' | null = null;
      let valid = false;
      if (game.type === 'tictactoe') {
        if (!Number.isInteger(action.index) || action.index! < 0 || action.index! > 8 || action.column !== undefined) {
          res.status(400).json({ error: 'Choose a valid board square.' });
          return;
        }
        const cells = game.boardState.split(',').slice(0, 9);
        if (cells.length !== 9 || cells.some((cell) => !['-', 'X', 'O'].includes(cell))) {
          res.status(409).json({ error: 'The saved board is invalid. This match cannot continue.' });
          return;
        }
        const expectedCreator = cells.filter((cell) => cell === 'X').length;
        const expectedOpponent = cells.filter((cell) => cell === 'O').length;
        if (expectedCreator < expectedOpponent || expectedCreator > expectedOpponent + 1) {
          res.status(409).json({ error: 'The saved board is inconsistent. This match cannot continue.' });
          return;
        }
        const mark = me.uid === game.creatorId ? 'X' : 'O';
        if ((mark === 'X' && expectedCreator !== expectedOpponent) || (mark === 'O' && expectedCreator !== expectedOpponent + 1) || cells[action.index!] !== '-') {
          res.status(409).json({ error: 'That move is not legal for the current board.' });
          return;
        }
        cells[action.index!] = mark;
        const lines = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
        const line = lines.find(([a,b,c]) => cells[a] !== '-' && cells[a] === cells[b] && cells[b] === cells[c]);
        if (line) winner = cells[line[0]] === 'X' ? 'creator' : 'opponent';
        else if (cells.every((cell) => cell !== '-')) winner = 'draw';
        nextBoard = cells.join(',');
        valid = true;
      } else {
        if (!Number.isInteger(action.column) || action.column! < 0 || action.column! > 6 || action.index !== undefined) {
          res.status(400).json({ error: 'Choose a valid column.' });
          return;
        }
        const rows = game.boardState.split('|');
        if (rows.length !== 6 || rows.some((row) => row.length !== 7 || /[^RY-]/.test(row))) {
          res.status(409).json({ error: 'The saved board is invalid. This match cannot continue.' });
          return;
        }
        const grid = rows.map((row) => row.split(''));
        const mark = me.uid === game.creatorId ? 'R' : 'Y';
        let targetRow = -1;
        for (let r = 5; r >= 0; r--) {
          if (grid[r][action.column!] === '-') { targetRow = r; break; }
        }
        if (targetRow < 0) {
          res.status(409).json({ error: 'That column is full.' });
          return;
        }
        grid[targetRow][action.column!] = mark;
        const directions = [[0,1],[1,0],[1,1],[1,-1]];
        const hasFour = directions.some(([dr,dc]) => {
          let count = 1;
          for (const sign of [-1,1]) {
            let r = targetRow + dr * sign, c = action.column! + dc * sign;
            while (r >= 0 && r < 6 && c >= 0 && c < 7 && grid[r][c] === mark) {
              count++; r += dr * sign; c += dc * sign;
            }
          }
          return count >= 4;
        });
        if (hasFour) winner = mark === 'R' ? 'creator' : 'opponent';
        else if (grid.every((row) => row.every((cell) => cell !== '-'))) winner = 'draw';
        nextBoard = grid.map((row) => row.join('')).join('|');
        valid = true;
      }
      if (!valid) {
        res.status(400).json({ error: 'Move rejected.' });
        return;
      }
      const finished = winner !== null;
      const winnerUid = winner === 'creator' ? game.creatorId : winner === 'opponent' ? game.opponentId : winner === 'draw' ? 'draw' : null;
      const nextTurnUid = finished ? me.uid : (me.uid === game.creatorId ? game.opponentId : game.creatorId);
      const moved = await db.transaction(async (tx) => {
        const updated = await tx.update(games)
          .set({ boardState: nextBoard, turnUid: nextTurnUid, status: finished ? 'finished' : 'active', winnerUid,
            lastActivityAt: new Date(), expiresAt: finished ? null : new Date(Date.now() + 7 * 86400000),
            completedAt: finished ? new Date() : null, version: game.version + 1,
            moveSequence: game.moveSequence + 1, updatedAt: new Date() })
          .where(and(eq(games.id, gameId), eq(games.turnUid, me.uid), eq(games.status, 'active'), eq(games.boardState, game.boardState)))
          .returning({ id: games.id });
        if (!updated[0]) return false;
        await tx.insert(gameActions).values({ id: newId('gact'), gameId, actorUid: me.uid, idempotencyKey, action: action as Record<string, number>, resultingVersion: game.version + 1 });
        return true;
      });
      if (!moved) {
        res.status(409).json({ error: 'The game changed before your move was saved. Refresh and try again.' });
        return;
      }
      broadcastTopicUpdate('games', [game.creatorId, game.opponentId]);
      res.json({ ok: true });
    } catch (err) {
      console.error('Submit game move failed:', err);
      res.status(500).json({ error: 'Could not submit move.' });
    }
  });

  app.post('/api/games/:gameId/disconnect', requireAuth, async (req: AuthedRequest, res) => {
    const me = req.authUser!;
    const gameId = String(req.params.gameId || '');
    try {
      const rows = await getDb().update(games)
        .set({ status: 'paused', expiresAt: new Date(Date.now() + 86400000), lastActivityAt: new Date(), updatedAt: new Date() })
        .where(and(eq(games.id, gameId), or(eq(games.creatorId, me.uid), eq(games.opponentId, me.uid)), eq(games.status, 'active')))
        .returning({ creatorId: games.creatorId, opponentId: games.opponentId });
      if (!rows[0]) { res.status(404).json({ error: 'Active match not found.' }); return; }
      broadcastTopicUpdate('games', [rows[0].creatorId, rows[0].opponentId].filter((uid): uid is string => Boolean(uid)));
      res.json({ ok: true, status: 'paused' });
    } catch (err) { console.error('Pause game failed:', err); res.status(500).json({ error: 'Could not pause this match.' }); }
  });

  app.post('/api/games/:gameId/resume', requireAuth, async (req: AuthedRequest, res) => {
    const me = req.authUser!;
    const gameId = String(req.params.gameId || '');
    try {
      const rows = await getDb().update(games)
        .set({ status: 'active', expiresAt: new Date(Date.now() + 7 * 86400000), lastActivityAt: new Date(), updatedAt: new Date() })
        .where(and(eq(games.id, gameId), or(eq(games.creatorId, me.uid), eq(games.opponentId, me.uid)), eq(games.status, 'paused'), gt(games.expiresAt, new Date())))
        .returning({ creatorId: games.creatorId, opponentId: games.opponentId });
      if (!rows[0]) { res.status(410).json({ error: 'This match expired or cannot be resumed.' }); return; }
      broadcastTopicUpdate('games', [rows[0].creatorId, rows[0].opponentId].filter((uid): uid is string => Boolean(uid)));
      res.json({ ok: true, status: 'active' });
    } catch (err) { console.error('Resume game failed:', err); res.status(500).json({ error: 'Could not resume this match.' }); }
  });

  app.post('/api/games/:gameId/rematch', requireAuth, async (req: AuthedRequest, res) => {
    const me = req.authUser!;
    const gameId = String(req.params.gameId || '');
    try {
      const db = getDb();
      const previous = (await db.select().from(games).where(eq(games.id, gameId)).limit(1))[0];
      if (!previous || previous.deletedAt || !['finished','expired','cancelled'].includes(previous.status) ||
          (previous.creatorId !== me.uid && previous.opponentId !== me.uid)) {
        res.status(403).json({ error: 'Only a participant can rematch a completed match.' }); return;
      }
      if (previous.chatId) {
        const member = await db.select({ uid: chatMembers.uid }).from(chatMembers)
          .where(and(eq(chatMembers.chatId, previous.chatId), eq(chatMembers.uid, me.uid))).limit(1);
        if (!member[0]) { res.status(403).json({ error: 'You no longer belong to this conversation.' }); return; }
      }
      const id = newId('game');
      const now = new Date();
      const boardState = previous.type === 'highcard' ? JSON.stringify({ round: 1, draws: {}, scores: {} })
        : previous.type === 'tictactoe' ? '---------' : previous.type === 'connect4' ? Array(6).fill('-------').join('|') : previous.boardState;
      await db.insert(games).values({
        id, type: previous.type, chatId: previous.chatId, creatorId: me.uid, creatorName: me.name.slice(0, 60),
        status: 'waiting', turnUid: me.uid, boardState, hostUid: me.uid, lastActivityAt: now,
        expiresAt: new Date(now.getTime() + 86400000), rematchOf: previous.id,
      });
      if (previous.chatId) {
        await db.insert(messages).values({
          id: newId('msg'), chatId: previous.chatId, senderId: me.uid, senderName: me.name.slice(0, 60),
          senderInitial: me.name.charAt(0).toUpperCase(), kind: 'game', text: 'New rematch invitation',
          inviteGameId: id, inviteGameType: previous.type,
        });
        broadcastTopicUpdate('messages:' + previous.chatId);
      }
      broadcastTopicUpdate('games');
      res.status(201).json({ id });
    } catch (err) { console.error('Create rematch failed:', err); res.status(500).json({ error: 'Could not create a rematch.' }); }
  });

  app.post('/api/games/:gameId/cancel', requireAuth, async (req: AuthedRequest, res) => {
    const me = req.authUser!;
    const gameId = String(req.params.gameId || '');
    try {
      const cancelled = await getDb().update(games)
        .set({ status: 'cancelled', cancelledAt: new Date(), expiresAt: null, updatedAt: new Date() })
        .where(and(eq(games.id, gameId), eq(games.creatorId, me.uid), eq(games.status, 'waiting'), isNull(games.deletedAt)))
        .returning({ creatorId: games.creatorId, opponentId: games.opponentId });
      if (!cancelled[0]) { res.status(409).json({ error: 'Only the creator can cancel a waiting match.' }); return; }
      broadcastTopicUpdate('games', [cancelled[0].creatorId, cancelled[0].opponentId].filter((uid): uid is string => Boolean(uid)));
      res.json({ ok: true });
    } catch (err) { console.error('Cancel game failed:', err); res.status(500).json({ error: 'Could not cancel this match.' }); }
  });

  app.delete('/api/games/:gameId', requireAuth, async (req: AuthedRequest, res) => {
    const me = req.authUser!;
    const gameId = String(req.params.gameId || '');
    try {
      const deleted = await getDb().update(games)
        .set({ deletedAt: new Date(), updatedAt: new Date() })
        .where(and(eq(games.id, gameId), or(eq(games.creatorId, me.uid), eq(games.opponentId, me.uid)),
          inArray(games.status, ['finished','expired','cancelled'])))
        .returning({ creatorId: games.creatorId, opponentId: games.opponentId });
      if (!deleted[0]) { res.status(409).json({ error: 'Only completed, expired or cancelled matches can be removed from history.' }); return; }
      broadcastTopicUpdate('games', [deleted[0].creatorId, deleted[0].opponentId].filter((uid): uid is string => Boolean(uid)));
      res.json({ ok: true });
    } catch (err) { console.error('Delete game failed:', err); res.status(500).json({ error: 'Could not remove this game.' }); }
  });

  // Vercel Cron invokes this once daily. Chat conversations and messages
  // are intentionally excluded from transient-session cleanup.
  app.get('/api/maintenance/cleanup', async (req, res) => {
    const secret = process.env.CRON_SECRET;
    if (!secret) { res.status(503).json({ error: 'Cleanup secret is not configured.' }); return; }
    const authHeader = req.header('authorization') ?? '';
    const supplied = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : '';
    const expectedBytes = Buffer.from(secret);
    const suppliedBytes = Buffer.from(supplied);
    if (expectedBytes.length !== suppliedBytes.length || !crypto.timingSafeEqual(expectedBytes, suppliedBytes)) {
      res.status(401).json({ error: 'Unauthorized.' });
      return;
    }
    try {
      const pool = getPool();
      const result = await pool.query('SELECT * FROM public.athercom_cleanup_transient_sessions()');
      // An attachment row is eligible only when it is older than one hour and
      // no message references it. Chat messages and their referenced files are
      // never removed by this job.
      const orphaned = await pool.query(
        `SELECT a.id, a.storage_bucket, a.storage_key
           FROM attachments a
          WHERE a.created_at < NOW() - INTERVAL '1 hour'
            AND NOT EXISTS (SELECT 1 FROM messages m WHERE m.attachment_id = a.id)
          ORDER BY a.created_at ASC
          LIMIT 100`
      );
      const removedIds: string[] = [];
      for (const row of orphaned.rows as Array<{ id: string; storage_bucket: string | null; storage_key: string | null }>) {
        try {
          if (row.storage_bucket && row.storage_key) {
            await deleteAttachmentFromObjectStorage(row.storage_bucket, row.storage_key);
          }
          removedIds.push(row.id);
        } catch (storageError) {
          // Leave the database row for a later retry if object deletion fails.
          console.warn('Orphan attachment storage cleanup deferred:', row.id, storageError);
        }
      }
      let deletedAttachments = 0;
      if (removedIds.length) {
        const deleted = await pool.query(
          `DELETE FROM attachments a
            WHERE a.id = ANY($1::text[])
              AND NOT EXISTS (SELECT 1 FROM messages m WHERE m.attachment_id = a.id)`,
          [removedIds]
        );
        deletedAttachments = deleted.rowCount ?? 0;
      }
      res.json({ ok: true, cleanup: result.rows[0] ?? null, orphanAttachmentsDeleted: deletedAttachments });
    } catch (err) {
      console.error('Lifecycle cleanup failed:', err);
      res.status(500).json({ error: 'Lifecycle cleanup failed.' });
    }
  });

  // ---------- Live Truth or Dare ----------

  async function isTruthDareChatMember(chatId: string, uid: string): Promise<boolean> {
    const result = await getPool().query(
      'SELECT 1 FROM chat_members WHERE chat_id = $1 AND uid = $2 LIMIT 1',
      [chatId, uid]
    );
    return (result.rowCount ?? 0) > 0;
  }

  app.get('/api/truth-or-dare/chat/:chatId', requireAuth, async (req: AuthedRequest, res) => {
    const me = req.authUser!;
    const chatId = String(req.params.chatId || '').slice(0, 160);
    try {
      if (!(await isTruthDareChatMember(chatId, me.uid))) {
        res.status(403).json({ error: 'You are not a member of this conversation.' });
        return;
      }
      await getPool().query(
        "UPDATE truth_dare_sessions SET status = 'expired', expires_at = NULL, updated_at = NOW() WHERE chat_id = $1 AND status = 'active' AND ((expires_at IS NOT NULL AND expires_at <= NOW()) OR last_activity_at <= NOW() - INTERVAL '24 hours')",
        [chatId]
      );
      const sessionResult = await getPool().query(
        "SELECT id, chat_id AS \"chatId\", host_uid AS \"hostUid\", status, player_order AS \"playerOrder\", current_index AS \"currentIndex\", current_uid AS \"currentUid\", asker_uid AS \"askerUid\", phase, current_kind AS \"currentKind\", round_number AS \"roundNumber\", last_activity_at AS \"lastActivityAt\", expires_at AS \"expiresAt\", updated_at AS \"updatedAt\" FROM truth_dare_sessions WHERE chat_id = $1 AND status = 'active' ORDER BY updated_at DESC LIMIT 1",
        [chatId]
      );
      const session = sessionResult.rows[0] ?? null;
      if (!session) {
        res.json({ session: null, history: [] });
        return;
      }
      const historyResult = await getPool().query(
        "SELECT id, round_number AS \"roundNumber\", selected_uid AS \"selectedUid\", asker_uid AS \"askerUid\", kind, prompt, answer, completed_at AS \"completedAt\" FROM truth_dare_turns WHERE session_id = $1 AND answer <> '' ORDER BY round_number DESC LIMIT 12",
        [session.id]
      );
      const history = historyResult.rows.map((turn: Record<string, unknown>) => {
        const involved = turn.askerUid === me.uid || turn.selectedUid === me.uid;
        return {
          id: turn.id,
          roundNumber: turn.roundNumber,
          selectedUid: turn.selectedUid,
          askerUid: turn.askerUid,
          kind: turn.kind,
          prompt: involved || turn.kind === 'dare' ? turn.prompt : 'Private truth completed',
          answer: involved || turn.kind === 'dare' ? turn.answer : '',
          private: turn.kind === 'truth',
          completedAt: turn.completedAt,
        };
      });
      const currentResult = await getPool().query(
        'SELECT round_number AS \"roundNumber\", selected_uid AS \"selectedUid\", asker_uid AS \"askerUid\", kind, prompt, answer FROM truth_dare_turns WHERE session_id = $1 AND round_number = $2 LIMIT 1',
        [session.id, session.roundNumber]
      );
      const currentTurn = currentResult.rows[0];
      const canSeeCurrentPrompt = Boolean(currentTurn && (
        currentTurn.askerUid === me.uid || currentTurn.selectedUid === me.uid || currentTurn.kind === 'dare'
      ));
      res.json({
        session,
        history,
        currentPrompt: canSeeCurrentPrompt ? currentTurn?.prompt : null,
        currentAnswer: canSeeCurrentPrompt ? currentTurn?.answer : null,
      });
    } catch (err) {
      console.error('Truth or Dare state failed:', err);
      res.status(500).json({ error: 'Could not load the game.' });
    }
  });

  app.post('/api/truth-or-dare/start', requireAuth, async (req: AuthedRequest, res) => {
    const me = req.authUser!;
    const body = req.body as { chatId?: string; playerIds?: string[]; order?: string };
    const chatId = typeof body.chatId === 'string' ? body.chatId.slice(0, 160) : '';
    const playerIds = Array.isArray(body.playerIds)
      ? Array.from(new Set(body.playerIds.filter((id): id is string => typeof id === 'string').slice(0, 40)))
      : [];
    if (!chatId || playerIds.length < 2 || playerIds.length > 40 || !playerIds.includes(me.uid)) {
      res.status(400).json({ error: 'Choose at least two players, including yourself.' });
      return;
    }
    if (body.order !== 'clockwise' && body.order !== 'random') {
      res.status(400).json({ error: 'Choose a valid turn order.' });
      return;
    }
    const client = await getPool().connect();
    try {
      await client.query('BEGIN');
      const memberRows = await client.query(
        'SELECT uid FROM chat_members WHERE chat_id = $1 AND uid = ANY($2::text[])',
        [chatId, playerIds]
      );
      if (memberRows.rowCount !== playerIds.length) {
        await client.query('ROLLBACK');
        res.status(403).json({ error: 'Every player must belong to this conversation.' });
        return;
      }
      const existing = await client.query(
        "SELECT id FROM truth_dare_sessions WHERE chat_id = $1 AND status = 'active' FOR UPDATE",
        [chatId]
      );
      if (existing.rowCount) {
        await client.query('ROLLBACK');
        res.status(409).json({ error: 'A Truth or Dare game is already active in this chat.' });
        return;
      }
      const order = [...playerIds];
      if (body.order === 'random') {
        for (let i = order.length - 1; i > 0; i -= 1) {
          const j = crypto.randomInt(i + 1);
          [order[i], order[j]] = [order[j], order[i]];
        }
      }
      const id = newId('td');
      const currentUid = order[0];
      const askerUid = order[1 % order.length];
      await client.query(
        "INSERT INTO truth_dare_sessions (id, chat_id, host_uid, status, player_order, current_index, current_uid, asker_uid, phase, round_number, last_activity_at, expires_at) VALUES ($1,$2,$3,'active',$4::jsonb,0,$5,$6,'choose',1,NOW(),NOW() + INTERVAL '24 hours')",
        [id, chatId, me.uid, JSON.stringify(order), currentUid, askerUid]
      );
      await client.query(
        "INSERT INTO messages (id, chat_id, sender_id, sender_name, sender_initial, kind, text, invite_game_id, invite_game_type) VALUES ($1,$2,$3,$4,$5,'game',$6,$7,'truth_dare')",
        [newId('msg'), chatId, me.uid, me.name.slice(0, 60), me.name.charAt(0).toUpperCase(), '🎲 Truth or Dare is live. Tap to open the shared game.', id]
      );
      await client.query('COMMIT');
      broadcastTopicUpdate('truth_dare', order);
      broadcastTopicUpdate('messages:' + chatId);
      res.status(201).json({ id });
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      if (err && typeof err === 'object' && 'code' in err && err.code === '23505') {
        res.status(409).json({ error: 'A Truth or Dare game is already active in this chat.' });
        return;
      }
      console.error('Truth or Dare start failed:', err);
      res.status(500).json({ error: 'Could not start the game.' });
    } finally {
      client.release();
    }
  });

  app.post('/api/truth-or-dare/:sessionId/choice', requireAuth, async (req: AuthedRequest, res) => {
    const me = req.authUser!;
    const sessionId = String(req.params.sessionId || '').slice(0, 160);
    const kind = req.body?.kind;
    if (kind !== 'truth' && kind !== 'dare') {
      res.status(400).json({ error: 'Choose Truth or Dare.' });
      return;
    }
    try {
      const result = await getPool().query(
        "UPDATE truth_dare_sessions SET current_kind = $3, phase = 'prompt', last_activity_at = NOW(), expires_at = NOW() + INTERVAL '24 hours', updated_at = NOW() WHERE id = $1 AND status = 'active' AND phase = 'choose' AND current_uid = $2 AND (expires_at IS NULL OR expires_at > NOW()) RETURNING chat_id AS \"chatId\", player_order AS \"playerOrder\"",
        [sessionId, me.uid, kind]
      );
      if (!result.rowCount) {
        res.status(409).json({ error: 'It is not your turn, or this round has already moved on.' });
        return;
      }
      broadcastTopicUpdate('truth_dare', result.rows[0].playerOrder);
      res.json({ ok: true });
    } catch (err) {
      console.error('Truth or Dare choice failed:', err);
      res.status(500).json({ error: 'Could not save your choice.' });
    }
  });

  app.post('/api/truth-or-dare/:sessionId/prompt', requireAuth, async (req: AuthedRequest, res) => {
    const me = req.authUser!;
    const sessionId = String(req.params.sessionId || '').slice(0, 160);
    const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim().slice(0, 300) : '';
    if (prompt.length < 2) {
      res.status(400).json({ error: 'Write a question or a safe dare first.' });
      return;
    }
    try {
      const result = await getPool().query(
        "WITH updated AS (UPDATE truth_dare_sessions SET phase = 'answer', last_activity_at = NOW(), expires_at = NOW() + INTERVAL '24 hours', updated_at = NOW() WHERE id = $1 AND status = 'active' AND phase = 'prompt' AND asker_uid = $2 AND (expires_at IS NULL OR expires_at > NOW()) RETURNING current_uid, asker_uid, current_kind, round_number, player_order) INSERT INTO truth_dare_turns (id, session_id, round_number, selected_uid, asker_uid, kind, prompt, answer) SELECT $3, $1, round_number, current_uid, asker_uid, current_kind, $4, '' FROM updated RETURNING session_id",
        [sessionId, me.uid, newId('tdturn'), prompt]
      );
      if (!result.rowCount) {
        res.status(409).json({ error: 'Only the assigned asker can submit this prompt.' });
        return;
      }
      const players = await getPool().query(
        'SELECT player_order AS \"playerOrder\" FROM truth_dare_sessions WHERE id = $1',
        [sessionId]
      );
      broadcastTopicUpdate('truth_dare', players.rows[0]?.playerOrder ?? []);
      res.json({ ok: true });
    } catch (err) {
      console.error('Truth or Dare prompt failed:', err);
      res.status(500).json({ error: 'Could not send the prompt.' });
    }
  });

  app.post('/api/truth-or-dare/:sessionId/answer', requireAuth, async (req: AuthedRequest, res) => {
    const me = req.authUser!;
    const sessionId = String(req.params.sessionId || '').slice(0, 160);
    const answer = typeof req.body?.answer === 'string' ? req.body.answer.trim().slice(0, 500) : '';
    if (answer.length < 1) {
      res.status(400).json({ error: 'Add your answer before submitting.' });
      return;
    }
    const client = await getPool().connect();
    try {
      await client.query('BEGIN');
      const rows = await client.query(
        "SELECT chat_id AS \"chatId\", player_order AS \"playerOrder\", current_index AS \"currentIndex\", current_uid AS \"currentUid\", asker_uid AS \"askerUid\", round_number AS \"roundNumber\" FROM truth_dare_sessions WHERE id = $1 AND status = 'active' AND phase = 'answer' AND (expires_at IS NULL OR expires_at > NOW()) FOR UPDATE",
        [sessionId]
      );
      const s = rows.rows[0];
      if (!s || s.currentUid !== me.uid) {
        await client.query('ROLLBACK');
        res.status(403).json({ error: 'Only the selected player can submit this answer.' });
        return;
      }
      const updated = await client.query(
        "UPDATE truth_dare_turns SET answer = $3, completed_at = NOW() WHERE session_id = $1 AND round_number = $2 RETURNING id",
        [sessionId, s.roundNumber, answer]
      );
      if (!updated.rowCount) {
        await client.query('ROLLBACK');
        res.status(409).json({ error: 'The prompt is not ready yet.' });
        return;
      }
      const order = s.playerOrder as string[];
      const nextIndex = (Number(s.currentIndex) + 1) % order.length;
      const nextUid = order[nextIndex];
      const askerUid = order[(nextIndex + 1) % order.length];
      await client.query(
        "UPDATE truth_dare_sessions SET current_index = $2, current_uid = $3, asker_uid = $4, phase = 'choose', current_kind = NULL, round_number = round_number + 1, last_activity_at = NOW(), expires_at = NOW() + INTERVAL '24 hours', updated_at = NOW() WHERE id = $1",
        [sessionId, nextIndex, nextUid, askerUid]
      );
      await client.query('COMMIT');
      broadcastTopicUpdate('truth_dare', order);
      res.json({ ok: true });
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      console.error('Truth or Dare answer failed:', err);
      res.status(500).json({ error: 'Could not submit your answer.' });
    } finally {
      client.release();
    }
  });

  app.post('/api/truth-or-dare/:sessionId/skip', requireAuth, async (req: AuthedRequest, res) => {
    const me = req.authUser!;
    const sessionId = String(req.params.sessionId || '').slice(0, 160);
    try {
      const rows = await getPool().query(
        "UPDATE truth_dare_sessions SET current_index = (current_index + 1) % jsonb_array_length(player_order), current_uid = player_order ->> ((current_index + 1) % jsonb_array_length(player_order)), asker_uid = player_order ->> ((current_index + 2) % jsonb_array_length(player_order)), phase = 'choose', current_kind = NULL, round_number = round_number + 1, last_activity_at = NOW(), expires_at = NOW() + INTERVAL '24 hours', updated_at = NOW() WHERE id = $1 AND status = 'active' AND (expires_at IS NULL OR expires_at > NOW()) AND (current_uid = $2 OR host_uid = $2) RETURNING player_order AS \"playerOrder\"",
        [sessionId, me.uid]
      );
      if (!rows.rowCount) {
        res.status(403).json({ error: 'Only the selected player or host can skip this round.' });
        return;
      }
      broadcastTopicUpdate('truth_dare', rows.rows[0].playerOrder);
      res.json({ ok: true });
    } catch (err) {
      console.error('Truth or Dare skip failed:', err);
      res.status(500).json({ error: 'Could not skip this round.' });
    }
  });

  app.post('/api/truth-or-dare/:sessionId/end', requireAuth, async (req: AuthedRequest, res) => {
    const me = req.authUser!;
    const sessionId = String(req.params.sessionId || '').slice(0, 160);
    try {
      const rows = await getPool().query(
        "UPDATE truth_dare_sessions SET status = 'finished', expires_at = NULL, last_activity_at = NOW(), updated_at = NOW() WHERE id = $1 AND host_uid = $2 AND status = 'active' RETURNING player_order AS \"playerOrder\"",
        [sessionId, me.uid]
      );
      if (!rows.rowCount) {
        res.status(403).json({ error: 'Only the host can end this game.' });
        return;
      }
      broadcastTopicUpdate('truth_dare', rows.rows[0].playerOrder);
      res.json({ ok: true });
    } catch (err) {
      console.error('Truth or Dare end failed:', err);
      res.status(500).json({ error: 'Could not end the game.' });
    }
  });

  // ---------- Starter Rooms & Events Seed ----------
  app.post('/api/starter-seed', requireAuth, async (req: AuthedRequest, res) => {
    const me = req.authUser!;
    try {
      const db = getDb();
      await db.transaction(async (tx) => {
        await tx
          .insert(rooms)
          .values([
            {
              id: 'study_lounge',
              title: 'Study lounge',
              subtitle: 'Quiet focus & live chat',
              kind: 'lounge',
              hostId: me.uid,
              hostName: me.name,
              peopleCount: 1,
              isPlaying: false,
              positionSec: 0,
            },
            {
              id: 'movie_night',
              title: 'Movie night',
              subtitle: 'Synced terrace projector',
              kind: 'watch',
              hostId: me.uid,
              hostName: me.name,
              peopleCount: 1,
              isPlaying: true,
              positionSec: 0,
            },
            {
              id: 'tech_fest_live',
              title: 'Tech fest, day 1',
              subtitle: 'Auditorium main stage',
              kind: 'live',
              hostId: me.uid,
              hostName: me.name,
              peopleCount: 1,
              isPlaying: false,
              positionSec: 0,
            },
          ])
          .onConflictDoNothing();

        await tx
          .insert(events)
          .values([
            {
              id: 'hack_night',
              title: 'Hack night',
              schedule: 'Fri 8 Jan, 6 pm',
              location: 'Lab 2',
              creatorId: me.uid,
              attendeeCount: 1,
            },
            {
              id: 'open_mic',
              title: 'Open mic',
              schedule: 'Sat 16 Jan, 5 pm',
              location: 'Auditorium',
              creatorId: me.uid,
              attendeeCount: 1,
            },
            {
              id: 'football_finals',
              title: 'Football finals',
              schedule: 'Sun 24 Jan, 4 pm',
              location: 'Ground',
              creatorId: me.uid,
              attendeeCount: 1,
            },
          ])
          .onConflictDoNothing();
      });
      broadcastTopicUpdate('rooms');
      broadcastTopicUpdate('events');
      res.json({ ok: true });
    } catch (err) {
      console.error('Starter seed failed:', err);
      res.status(500).json({ error: 'Could not load starter rooms and events.' });
    }
  });

  // ---------- Neon Realtime Sealed Query Issuer ----------
  const VALID_SEAL_TOPICS = new Set<SealableTopic>([
    'chats',
    'messages',
    'alerts',
    'games',
    'rooms',
    'room_messages',
  ]);

  app.post('/api/realtime/seal', requireAuth, async (req: AuthedRequest, res) => {
    const me = req.authUser!;
    const { topic, targetId } = req.body as { topic?: string; targetId?: string };
    if (!topic || !VALID_SEAL_TOPICS.has(topic as SealableTopic)) {
      res.status(400).json({ error: 'Invalid realtime topic.' });
      return;
    }
    try {
      const sealed = await sealRealtimeTopicQuery({
        topic: topic as SealableTopic,
        uid: me.uid,
        targetId: typeof targetId === 'string' ? targetId.trim() : undefined,
      });
      res.json({ sealed });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg === 'Forbidden') {
        res.status(403).json({ error: 'Forbidden.' });
        return;
      }
      console.error('Realtime seal failed:', err);
      res.status(500).json({ error: 'Could not seal realtime query.' });
    }
  });

  return app;
}
