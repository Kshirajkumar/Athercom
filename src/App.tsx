import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Calendar,
  Lock,
  MessageCircle,
  MessageSquarePlus,
  Moon,
  Plus,
  QrCode,
  Radio,
  ScanLine,
  Search,
  Send,
  Settings,
  Sun,
  UserPlus,
} from 'lucide-react';
import {
  addMembersToGroupDb,
  claimAndSetUsername,
  createEventDb,
  createGroupChatDb,
  createMultiplayerGameDb,
  createRoomDb,
  deleteContactDb,
  deleteUserAccountData,
  fetchSessionState,
  getOrCreateDirectChat,
  getPublicUser,
  leaveGroupChatDb,
  joinRoomDb,
  listPublicDirectory,
  lookupUserByUsername,
  markAlertReadDb,
  markAllAlertsReadDb,
  saveContact,
  seedStarterRoomsAndEvents,
  sendChatMessageDb,
  signInEmailPass,
  signInWithGoogleCredential,
  signOutSession,
  signUpEmailPass,
  verifyEmailOtpPass,
  resendEmailVerification,
  startNeonGoogleSignIn,
  subscribeToAlerts,
  subscribeToChats,
  subscribeToContacts,
  subscribeToEvents,
  subscribeToGames,
  subscribeToRooms,
  toggleBlockContactDb,
  toggleEventRsvpDb,
  updatePrivateSettingsDb,
  updatePublicProfileDb,
  type AuthSuccessResponse,
  type DbAlert,
  type DbChat,
  type DbContact,
  type DbEvent,
  type DbGameSession,
  type DbRoom,
  type DbUserPublic,
} from './services/api';
import { ErrorBoundary } from './components/ErrorBoundary';
const LiveSignInScreen = lazy(() => import('./components/LiveAuthScreens').then((m) => ({ default: m.LiveSignInScreen })));
const UsernameScreen = lazy(() => import('./components/AuthScreens').then((m) => ({ default: m.UsernameScreen })));
import { BottomNav, DesktopSidebar } from './components/BottomNav';
const LiveConversation = lazy(() => import('./components/LiveConversation').then((m) => ({ default: m.LiveConversation })));
const LiveGroupInfo = lazy(() => import('./components/LiveGroupInfo').then((m) => ({ default: m.LiveGroupInfo })));
const LiveMultiplayerGame = lazy(() => import('./components/LiveMultiplayerGame').then((m) => ({ default: m.LiveMultiplayerGame })));
const LiveRoomStage = lazy(() => import('./components/LiveRoomStage').then((m) => ({ default: m.LiveRoomStage })));
const GamesScreen = lazy(() => import('./components/GamesScreen').then((m) => ({ default: m.GamesScreen })));
const SearchScreen = lazy(() => import('./components/SearchScreen').then((m) => ({ default: m.SearchScreen })));
const ProfileScreen = lazy(() => import('./components/UtilityScreens').then((m) => ({ default: m.ProfileScreen })));
const SettingsScreen = lazy(() => import('./components/UtilityScreens').then((m) => ({ default: m.SettingsScreen })));
import type { QrHubTab } from './components/QrContactsHub';
const QrContactsHub = lazy(() => import('./components/QrContactsHub').then((m) => ({ default: m.QrContactsHub })));
const ScannedProfileDialog = lazy(() => import('./components/ScannedProfileDialog').then((m) => ({ default: m.ScannedProfileDialog })));
import { DetailPageLayout } from './components/layout/PageShell';
import {
  Alert,
  Avatar,
  Badge,
  Button,
  Dialog,
  EmptyState,
  ListSection,
  PageHeader,
  SearchField,
  SegmentedControl,
  Skeleton,
  TextField,
} from './components/ui';
import { THEME_PRESETS } from './data/seed';
import type {
  AppSettings,
  ChatThread,
  Contact,
  GameId,
  MainTab,
  ScreenId,
  ThemeMode,
  UserProfile,
} from './types';
import { playUiSound } from './utils/feedback';
import { getMoodPreset, isMoodId, type MoodId } from './utils/liquid';
import {
  buildProfileInviteUrl,
  buildTelegramInviteUrl,
  buildWhatsAppInviteUrl,
  PENDING_INVITE_KEY,
  readPendingInviteFromUrl,
  validatePhoneNumber,
  type ParsedQrInvite,
} from './utils/qrInvite';
import { useAppViewport } from './hooks/useAppViewport';
import { useAppBackNavigation } from './hooks/useAppBackNavigation';

type FilterMode = 'all' | 'groups' | 'unread';

function ListLoadingSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="flex flex-col gap-1.5 p-2" role="status" aria-label="Loading content">
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="flex items-center gap-3 rounded-xl px-3 py-2.5">
          <Skeleton className="h-11 w-11 shrink-0 rounded-full" />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <Skeleton className="h-3.5 w-[46%] max-w-40" />
            <Skeleton className="h-3 w-[72%] max-w-64" />
          </div>
          <Skeleton className="h-2.5 w-9 shrink-0" />
        </div>
      ))}
      <span className="sr-only">Loading your data…</span>
    </div>
  );
}

function PageLoadingSkeleton({ screen }: { screen: ScreenId }) {
  if (screen === 'chat' || screen === 'group' || screen === 'watch' || screen === 'live') {
    return (
      <div className="flex h-full min-h-0 flex-col p-4" role="status" aria-label="Loading conversation">
        <div className="mb-5 flex items-center gap-3 border-b border-[var(--separator)] pb-4">
          <Skeleton className="h-10 w-10 rounded-full" />
          <div className="flex flex-1 flex-col gap-2"><Skeleton className="h-3.5 w-32" /><Skeleton className="h-3 w-20" /></div>
          <Skeleton className="h-8 w-8 rounded-full" /><Skeleton className="h-8 w-8 rounded-full" />
        </div>
        <div className="flex flex-1 flex-col justify-end gap-4 pb-4">
          <div className="flex justify-start"><Skeleton className="h-14 w-[62%] rounded-2xl" /></div>
          <div className="flex justify-end"><Skeleton className="h-16 w-[70%] rounded-2xl" /></div>
          <div className="flex justify-start"><Skeleton className="h-12 w-[48%] rounded-2xl" /></div>
        </div>
        <Skeleton className="h-12 w-full rounded-full" />
      </div>
    );
  }
  if (screen === 'games') {
    return (
      <div className="flex h-full flex-col gap-4 p-4" role="status" aria-label="Loading games">
        <Skeleton className="h-8 w-32" />
        <Skeleton className="h-24 w-full rounded-2xl" />
        <div className="grid grid-cols-2 gap-3">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-32 rounded-2xl" />)}</div>
      </div>
    );
  }
  if (screen === 'profile' || screen === 'settings') {
    return (
      <div className="flex h-full flex-col gap-4 p-4" role="status" aria-label={screen === 'profile' ? 'Loading profile' : 'Loading settings'}>
        <Skeleton className="h-8 w-36" />
        <div className="flex items-center gap-3 rounded-2xl border border-[var(--separator)] p-4"><Skeleton className="h-14 w-14 rounded-full" /><div className="flex flex-1 flex-col gap-2"><Skeleton className="h-4 w-36" /><Skeleton className="h-3 w-24" /></div></div>
        {Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-16 w-full rounded-xl" />)}
      </div>
    );
  }
  if (screen === 'search') {
    return (
      <div className="flex h-full flex-col gap-4 p-4" role="status" aria-label="Loading search">
        <Skeleton className="h-8 w-28" /><Skeleton className="h-12 w-full rounded-xl" />
        {Array.from({ length: 5 }, (_, i) => <div key={i} className="flex items-center gap-3"><Skeleton className="h-10 w-10 rounded-full" /><div className="flex flex-1 flex-col gap-2"><Skeleton className="h-3.5 w-2/5" /><Skeleton className="h-3 w-4/5" /></div></div>)}
      </div>
    );
  }
  return (
    <div className="flex h-full flex-col gap-3 p-4" role="status" aria-label="Loading page">
      <Skeleton className="h-8 w-36" />
      {Array.from({ length: 6 }, (_, i) => <div key={i} className="flex items-center gap-3 rounded-xl border border-[var(--separator)] p-3"><Skeleton className="h-11 w-11 rounded-xl" /><div className="flex flex-1 flex-col gap-2"><Skeleton className="h-3.5 w-1/2" /><Skeleton className="h-3 w-4/5" /></div></div>)}
    </div>
  );
}

function AppBootSkeleton() {
  return (
    <div className="ambient-canvas flex h-full min-h-0 w-full items-center justify-center overflow-hidden p-5">
      <div className="boot-surface flex w-full max-w-[360px] flex-col items-center rounded-[30px] px-7 py-9 text-center" role="status" aria-label="Loading Campus Chat">
        <div className="boot-logo-wrap mb-5 grid h-[76px] w-[76px] place-items-center rounded-[25px]">
          <img src="/icon.svg" alt="" className="h-12 w-12" />
        </div>
        <h1 className="m-0 text-[23px] font-bold tracking-[-0.04em] text-[var(--label)]">Campus Chat</h1>
        <p className="mb-0 mt-1 text-[13px] text-[var(--label-secondary)]">Your conversations, getting ready.</p>
        <div className="mt-7 h-1 w-full overflow-hidden rounded-full bg-[var(--fill-tertiary)]">
          <div className="h-full w-1/3 animate-loading-progress rounded-full bg-[var(--accent-fill)]" />
        </div>
        <p className="mb-0 mt-3 text-[11px] font-medium tracking-[0.02em] text-[var(--label-tertiary)]">SECURE · CONNECTED · READY</p>
      </div>
    </div>
  );
}

function readStoredThemeMode(): ThemeMode {
  try {
    const val = localStorage.getItem('cc_theme_mode');
    if (val === 'light' || val === 'dark' || val === 'system') return val;
  } catch {
    // Ignore storage restriction
  }
  return 'system';
}

function writeStoredThemeMode(mode: ThemeMode) {
  try {
    localStorage.setItem('cc_theme_mode', mode);
  } catch {
    // Ignore storage restriction
  }
}

function readStoredMood(): MoodId {
  try {
    const val = localStorage.getItem('cc_mood_lighting');
    if (isMoodId(val)) return val;
  } catch {
    // Ignore storage restriction
  }
  return 'aurora';
}

function writeStoredMood(mood: MoodId) {
  try {
    localStorage.setItem('cc_mood_lighting', mood);
  } catch {
    // Ignore storage restriction
  }
}

function CampusChatApp() {
  const { keyboardOpen } = useAppViewport();
  const [authReady, setAuthReady] = useState(false);
  const [bootTimedOut, setBootTimedOut] = useState(false);
  const [me, setMe] = useState<DbUserPublic | null>(null);
  const [googleClientId, setGoogleClientId] = useState<string | null>(null);
  const [neonAuthEnabled, setNeonAuthEnabled] = useState(false);
  const [myPhone, setMyPhone] = useState('');
  const [needsUsernameOnboarding, setNeedsUsernameOnboarding] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');

  const [mood, setMood] = useState<MoodId>(() => readStoredMood());
  const [settings, setSettings] = useState<AppSettings>(() => ({
    theme: readStoredThemeMode(),
    showLastSeen: true,
    readReceipts: true,
    showPreviews: false,
    pushEnabled: true,
    soundsAndMotion: true,
  }));

  // Live Firestore collections
  const [chats, setChats] = useState<DbChat[]>([]);
  const [contacts, setContacts] = useState<DbContact[]>([]);
  const [directory, setDirectory] = useState<DbUserPublic[]>([]);
  const [rooms, setRooms] = useState<DbRoom[]>([]);
  const [events, setEvents] = useState<DbEvent[]>([]);
  const [goingEventIds, setGoingEventIds] = useState<Set<string>>(new Set());
  const [alerts, setAlerts] = useState<DbAlert[]>([]);
  const [games, setGames] = useState<DbGameSession[]>([]);
  const [peerKeys, setPeerKeys] = useState<Record<string, string | null>>({});
  const [collectionsLoaded, setCollectionsLoaded] = useState({
    chats: false, contacts: false, alerts: false, rooms: false, events: false, games: false,
  });

  // Navigation & local UI state
  const [activeScreen, setActiveScreen] = useState<ScreenId>('chats');
  const [swipeDirection, setSwipeDirection] = useState<'left' | 'right' | null>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [activeRoomId, setActiveRoomId] = useState<string | null>(null);
  const [activeGameId, setActiveGameId] = useState<GameId | null>(null);
  const [liveGameSessionId, setLiveGameSessionId] = useState<string | null>(null);

  // Keep Android/Chrome system Back inside Athercom's own screen history.
  useAppBackNavigation(
    {
      screen: activeScreen,
      chatId: activeChatId,
      roomId: activeRoomId,
      gameId: activeGameId,
      gameSessionId: liveGameSessionId,
    },
    (snapshot) => {
      setActiveScreen(snapshot.screen);
      setActiveChatId(snapshot.chatId);
      setActiveRoomId(snapshot.roomId);
      setActiveGameId(snapshot.gameId);
      setLiveGameSessionId(snapshot.gameSessionId);
    }
  );

  const handleAppBack = () => {
    if (window.history.state?.__athercomNavigation) {
      window.history.back();
    } else {
      setActiveScreen('chats');
    }
  };
  const [chatFilter, setChatFilter] = useState<FilterMode>('all');
  const [chatQuery, setChatQuery] = useState('');
  const [contactQuery, setContactQuery] = useState('');
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));

  // Modals
  const [newChatOpen, setNewChatOpen] = useState(false);
  const [groupNameInput, setGroupNameInput] = useState('');
  const [selectedGroupMemberUids, setSelectedGroupMemberUids] = useState<Set<string>>(new Set());
  const [addFriendOpen, setAddFriendOpen] = useState(false);
  const [friendHandleInput, setFriendHandleInput] = useState('');
  const [friendPhoneInput, setFriendPhoneInput] = useState('');
  const [friendLookupBusy, setFriendLookupBusy] = useState(false);
  const [friendLookupDone, setFriendLookupDone] = useState(false);
  const [foundFriend, setFoundFriend] = useState<DbUserPublic | null>(null);
  const [modalError, setModalError] = useState('');
  const [newRoomOpen, setNewRoomOpen] = useState(false);
  const [roomTitleInput, setRoomTitleInput] = useState('');
  const [roomKindInput, setRoomKindInput] = useState<DbRoom['kind']>('lounge');
  const [newEventOpen, setNewEventOpen] = useState(false);
  const [evTitle, setEvTitle] = useState('');
  const [evSchedule, setEvSchedule] = useState('');
  const [evLocation, setEvLocation] = useState('');
  const [seeding, setSeeding] = useState(false);

  // QR Code, Scanner, Scanned Profile & Invite Deep-Link state
  const [qrHubOpen, setQrHubOpen] = useState(false);
  const [qrHubTab, setQrHubTab] = useState<QrHubTab>('my-qr');
  const [scannedProfile, setScannedProfile] = useState<DbUserPublic | null>(null);
  const [inviteHint, setInviteHint] = useState<string | null>(null);

  const openQrHub = (tab: QrHubTab) => {
    setQrHubTab(tab);
    setQrHubOpen(true);
    playUiSound('pop', settings.soundsAndMotion);
  };

  // Capture ?add=<uid> / ?ref=<handle> deep links from QR scans, WhatsApp & Telegram invites
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const parsed = readPendingInviteFromUrl(window.location.search);
    if (parsed) {
      try {
        localStorage.setItem(PENDING_INVITE_KEY, JSON.stringify(parsed));
      } catch {
        // Ignore storage restrictions
      }
      setInviteHint(
        parsed.ref
          ? `You were invited by @${parsed.ref}. Sign in or create an account to connect automatically.`
          : 'You opened a friend invite link. Sign in or create an account to save them and start messaging.'
      );
      window.history.replaceState(window.history.state ?? {}, document.title, window.location.pathname);
    } else {
      try {
        const stored = localStorage.getItem(PENDING_INVITE_KEY);
        if (stored) {
          const restored = JSON.parse(stored) as ParsedQrInvite;
          setInviteHint(
            restored.ref
              ? `You were invited by @${restored.ref}. Sign in or create an account to connect automatically.`
              : 'You opened a friend invite link. Sign in or create an account to save them and start messaging.'
          );
        }
      } catch {
        // Ignore malformed storage
      }
    }
  }, []);

  // Startup network listeners
  useEffect(() => {
    const goOn = () => setOnline(true);
    const goOff = () => setOnline(false);
    window.addEventListener('online', goOn);
    window.addEventListener('offline', goOff);
    return () => {
      window.removeEventListener('online', goOn);
      window.removeEventListener('offline', goOff);
    };
  }, []);

  const applyAuthenticatedSession = async (session: {
    user: DbUserPublic;
    settings: AppSettings;
    phone: string;
    needsUsernameSetup: boolean;
  }) => {
    setMe(session.user);
    setSettings(session.settings);
    setMyPhone(session.phone);
    setNeedsUsernameOnboarding(session.needsUsernameSetup);
    if (session.needsUsernameSetup) {
      setActiveScreen('username');
    }
    writeStoredThemeMode(session.settings.theme);
    try {
      const dir = await listPublicDirectory(session.user.uid);
      setDirectory(dir);
    } catch {
      // Directory loads opportunistically
    }
  };

  // Auth Readiness Gate (Neon session cookie / Bearer / Better Auth JWT)
  useEffect(() => {
    let active = true;
    fetchSessionState()
      .then(async (session) => {
        if (!active) return;
        setGoogleClientId(session.googleClientId);
        setNeonAuthEnabled(Boolean(session.neonAuthUrl));
        if (!session.authenticated || !session.user || !session.settings) {
          setMe(null);
          setMyPhone('');
          setNeedsUsernameOnboarding(false);
          setChats([]);
          setContacts([]);
          setAlerts([]);
          return;
        }
        await applyAuthenticatedSession({
          user: session.user,
          settings: session.settings,
          phone: session.phone ?? '',
          needsUsernameSetup: Boolean(session.needsUsernameSetup),
        });
      })
      .catch((err) => {
        if (active) {
          setAuthError(err instanceof Error ? err.message : 'Session check failed.');
        }
      })
      .finally(() => {
        if (active) setAuthReady(true);
      });
    return () => {
      active = false;
    };
  }, []);

  // Subscribe to live Neon-backed collections once authenticated
  const uid = me?.uid;
  useEffect(() => {
    if (!authReady || !uid) return;
    setCollectionsLoaded({ chats: false, contacts: false, alerts: false, rooms: false, events: false, games: false });
    const unsubChats = subscribeToChats((value) => {
      setChats(value);
      setCollectionsLoaded((prev) => ({ ...prev, chats: true }));
    });
    const unsubContacts = subscribeToContacts((value) => {
      setContacts(value);
      setCollectionsLoaded((prev) => ({ ...prev, contacts: true }));
    });
    const unsubAlerts = subscribeToAlerts((value) => {
      setAlerts(value);
      setCollectionsLoaded((prev) => ({ ...prev, alerts: true }));
    });
    const unsubRooms = subscribeToRooms((value) => {
      setRooms(value);
      setCollectionsLoaded((prev) => ({ ...prev, rooms: true }));
    });
    const unsubEvents = subscribeToEvents(({ events: evs, goingIds }) => {
      setEvents(evs);
      setGoingEventIds(goingIds);
      setCollectionsLoaded((prev) => ({ ...prev, events: true }));
    });
    const unsubGames = subscribeToGames((value) => {
      setGames(value);
      setCollectionsLoaded((prev) => ({ ...prev, games: true }));
    });
    return () => {
      unsubChats();
      unsubContacts();
      unsubAlerts();
      unsubRooms();
      unsubEvents();
      unsubGames();
    };
  }, [authReady, uid]);

  // Keep one branded boot screen visible through the initial session + core chat/contact
  // hydration, avoiding a second flash of collection skeletons after the auth screen.
  // A bounded fallback prevents a failed subscription from trapping the user forever.
  useEffect(() => {
    if (!authReady || !me || (collectionsLoaded.chats && collectionsLoaded.contacts)) {
      setBootTimedOut(false);
      return;
    }
    const timer = window.setTimeout(() => setBootTimedOut(true), 10000);
    return () => window.clearTimeout(timer);
  }, [authReady, me?.uid, collectionsLoaded.chats, collectionsLoaded.contacts]);

  // Resolve pending deep-link invite after authentication completes
  useEffect(() => {
    if (!authReady || !uid) return;
    let raw: string | null = null;
    try {
      raw = localStorage.getItem(PENDING_INVITE_KEY);
      if (raw) localStorage.removeItem(PENDING_INVITE_KEY);
    } catch {
      return;
    }
    if (!raw) return;
    setInviteHint(null);
    let parsed: ParsedQrInvite | null = null;
    try {
      parsed = JSON.parse(raw) as ParsedQrInvite;
    } catch {
      return;
    }
    if (!parsed || (parsed.kind === 'uid' && parsed.value === uid)) return;
    const lookup =
      parsed.kind === 'uid'
        ? getPublicUser(parsed.value)
        : lookupUserByUsername(parsed.value);
    lookup
      .then((found) => {
        if (found && found.uid !== uid) {
          setScannedProfile(found);
          playUiSound('pop', true);
        }
      })
      .catch(() => {});
  }, [authReady, uid]);

  // Persist & apply light/dark/system theme class
  useEffect(() => {
    writeStoredThemeMode(settings.theme);
    const root = document.documentElement;
    const apply = () => {
      const prefersDark =
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-color-scheme: dark)').matches;
      const shouldBeDark =
        settings.theme === 'dark' || (settings.theme === 'system' && prefersDark);
      root.classList.toggle('dark', shouldBeDark);
      const metas = document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]');
      metas.forEach((m) => {
        m.content = shouldBeDark ? '#000000' : '#f2f2f7';
      });
    };
    apply();
    if (settings.theme === 'system' && typeof window.matchMedia === 'function') {
      const mql = window.matchMedia('(prefers-color-scheme: dark)');
      mql.addEventListener('change', apply);
      return () => mql.removeEventListener('change', apply);
    }
  }, [settings.theme]);

  const isDarkNow =
    settings.theme === 'dark' ||
    (settings.theme === 'system' &&
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-color-scheme: dark)').matches);

  // Apply AA-calibrated theme accent tokens separately for light & dark contrast
  useEffect(() => {
    const preset =
      THEME_PRESETS.find((p) => p.id === (me?.themeColor ?? 'indigo')) ?? THEME_PRESETS[0];
    const rootStyle = document.documentElement.style;
    rootStyle.setProperty('--accent', preset.fill);
    rootStyle.setProperty('--accent-fill', preset.fill);
    rootStyle.setProperty('--accent-fill-hover', preset.fillHover);
    rootStyle.setProperty('--accent-text', isDarkNow ? preset.darkText : preset.lightText);
    rootStyle.setProperty('--accent-soft', isDarkNow ? preset.darkSoft : preset.soft);
  }, [me?.themeColor, isDarkNow]);

  // Apply Mood-Based Ambient Lighting CSS variables smoothly
  useEffect(() => {
    writeStoredMood(mood);
    const mp = getMoodPreset(mood);
    const s = document.documentElement.style;
    s.setProperty('--mood-bg', isDarkNow ? mp.darkBg : mp.lightBg);
    s.setProperty('--mood-orb-a', mp.orbA);
    s.setProperty('--mood-orb-b', mp.orbB);
    s.setProperty('--mood-orb-c', mp.orbC);
    s.setProperty('--mood-glow', isDarkNow ? mp.glowDark : mp.glowLight);
  }, [mood, isDarkNow]);

  const handleChangeMood = (nextMood: MoodId) => {
    setMood(nextMood);
    playUiSound('toggle', settings.soundsAndMotion);
  };

  // Active chat & peer ECDH public key
  const activeChat = useMemo(
    () => chats.find((c) => c.id === activeChatId) ?? chats[0] ?? null,
    [chats, activeChatId]
  );

  useEffect(() => {
    if (!activeChat || !me || activeChat.type !== 'direct') return;
    const peerId = activeChat.memberIds.find((id) => id !== me.uid);
    if (!peerId || peerId in peerKeys) return;
    getPublicUser(peerId).then((peer) => {
      setPeerKeys((prev) => ({
        ...prev,
        [peerId]: peer?.publicKeyJwk ?? null,
      }));
    });
  }, [activeChat, me, peerKeys]);

  const activePeerKey = useMemo(() => {
    if (!activeChat || !me || activeChat.type !== 'direct') return null;
    const peerId = activeChat.memberIds.find((id) => id !== me.uid);
    return peerId ? peerKeys[peerId] ?? null : null;
  }, [activeChat, me, peerKeys]);

  const activeRoom = useMemo(
    () => rooms.find((r) => r.id === activeRoomId) ?? rooms[0] ?? null,
    [rooms, activeRoomId]
  );

  const liveGameSession = useMemo(
    () => games.find((g) => g.id === liveGameSessionId) ?? null,
    [games, liveGameSessionId]
  );

  const unreadAlerts = alerts.filter((a) => !a.read).length;

  const toggleThemeQuick = async () => {
    const nextTheme: ThemeMode = isDarkNow ? 'light' : 'dark';
    setSettings((prev) => ({ ...prev, theme: nextTheme }));
    writeStoredThemeMode(nextTheme);
    playUiSound('toggle', settings.soundsAndMotion);
    if (me) {
      await updatePrivateSettingsDb({ theme: nextTheme }).catch(() => {});
    }
  };

  // Filtered lists
  const filteredChats = useMemo(() => {
    const q = chatQuery.trim().toLowerCase();
    return chats.filter((c) => {
      if (chatFilter === 'groups' && c.type !== 'group') return false;
      if (chatFilter === 'unread' && c.lastMessageSenderId === me?.uid) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.lastMessageText.toLowerCase().includes(q)
      );
    });
  }, [chats, chatFilter, chatQuery, me?.uid]);

  const filteredContacts = useMemo(() => {
    const q = contactQuery.trim().replace(/^@+/, '').toLowerCase();
    return contacts
      .filter((c) => !c.blocked)
      .filter(
        (c) =>
          !q ||
          c.name.toLowerCase().includes(q) ||
          c.username.toLowerCase().includes(q) ||
          (c.phone ? c.phone.toLowerCase().includes(q) : false)
      );
  }, [contacts, contactQuery]);

  // Auth loading state
  if (!authReady || (me && !(collectionsLoaded.chats && collectionsLoaded.contacts) && !bootTimedOut)) return <AppBootSkeleton />;

  // Signed-out Sign-In screen
  if (!me) {
    const handleAuthComplete = async (res: AuthSuccessResponse) => {
      await applyAuthenticatedSession(res);
      playUiSound('tap', res.settings.soundsAndMotion);
    };

    return (
      <main className="h-full w-full overflow-y-auto">
        <LiveSignInScreen
          busy={authBusy}
          error={authError}
          inviteHint={inviteHint}
          googleClientId={googleClientId}
          neonAuthEnabled={neonAuthEnabled}
          isDark={isDarkNow}
          mood={mood}
          onChangeMood={handleChangeMood}
          onToggleTheme={toggleThemeQuick}
          onNeonGoogleSignIn={async () => {
            setAuthBusy(true);
            setAuthError('');
            try {
              await startNeonGoogleSignIn();
            } catch (err) {
              setAuthError(err instanceof Error ? err.message : 'Google sign-in failed.');
              setAuthBusy(false);
            }
          }}
          onGoogleCredential={async (credential) => {
            setAuthBusy(true);
            setAuthError('');
            try {
              const res = await signInWithGoogleCredential(credential);
              await handleAuthComplete(res);
            } catch (err) {
              setAuthError(err instanceof Error ? err.message : 'Google sign-in failed.');
            } finally {
              setAuthBusy(false);
            }
          }}
          onEmailSignIn={async (email, password) => {
            setAuthBusy(true);
            setAuthError('');
            try {
              const res = await signInEmailPass(email, password);
              await handleAuthComplete(res);
            } catch (err) {
              setAuthError(err instanceof Error ? err.message : 'Sign-in failed.');
              throw err;
            } finally {
              setAuthBusy(false);
            }
          }}
          onEmailSignUp={async (email, password, displayName) => {
            setAuthBusy(true);
            setAuthError('');
            try {
              const res = await signUpEmailPass(email, password, displayName);
              if (res) await handleAuthComplete(res);
            } catch (err) {
              setAuthError(err instanceof Error ? err.message : 'Account creation failed.');
              throw err;
            } finally {
              setAuthBusy(false);
            }
          }}
          onEmailVerify={async (email, otp, password) => {
            setAuthBusy(true);
            setAuthError('');
            try {
              const res = await verifyEmailOtpPass(email, otp, password);
              await handleAuthComplete(res);
            } catch (err) {
              setAuthError(err instanceof Error ? err.message : 'Email verification failed.');
              throw err;
            } finally {
              setAuthBusy(false);
            }
          }}
          onEmailResend={async (email) => {
            setAuthBusy(true);
            setAuthError('');
            try {
              await resendEmailVerification(email);
            } catch (err) {
              setAuthError(err instanceof Error ? err.message : 'Could not resend verification code.');
              throw err;
            } finally {
              setAuthBusy(false);
            }
          }}
        />
      </main>
    );
  }

  // Username picker screen (post-signup onboarding & profile edits)
  if (activeScreen === 'username') {
    return (
      <main className="content-canvas h-full w-full overflow-y-auto">
        <UsernameScreen
          initialUsername={me.username}
          uid={me.uid}
          isOnboarding={needsUsernameOnboarding}
          onBack={handleAppBack}
          onContinue={async (clean) => {
            const saved = await claimAndSetUsername(clean);
            setMe((prev) =>
              prev ? { ...prev, username: saved, usernameLower: saved.toLowerCase() } : prev
            );
            setNeedsUsernameOnboarding(false);
            setActiveScreen('chats');
          }}
        />
      </main>
    );
  }

  const activeTab: MainTab = (() => {
    if (activeScreen === 'contacts') return 'contacts';
    if (activeScreen === 'games') return 'games';
    if (['rooms', 'watch', 'live'].includes(activeScreen)) return 'rooms';
    if (activeScreen === 'profile') return 'profile';
    return 'chats';
  })();

  const userProfileView: UserProfile = {
    name: me.name,
    username: me.username,
    mode: me.mode || 'Online',
    status: me.status,
    avatarGlyph: me.avatarGlyph,
    themeColor: me.themeColor,
    phone: myPhone || undefined,
  };

  const contactViews: Contact[] = contacts.map((c) => ({
    id: c.contactUid,
    name: c.name,
    initial: c.initial,
    username: c.username,
    status: c.status,
    phone: c.phone,
    blocked: c.blocked,
  }));

  const searchThreads: ChatThread[] = chats.map((c) => ({
    id: c.id,
    name: c.name,
    initial: c.initial,
    preview: c.lastMessageText,
    time: '',
    unread: false,
    isGroup: c.type === 'group',
    messages: c.lastMessageText
      ? [
          {
            id: `last-${c.id}`,
            sender: c.name,
            initial: c.initial,
            text: c.lastMessageText,
            time: '',
            me: c.lastMessageSenderId === me.uid,
          },
        ]
      : [],
  }));

  const handleSelectTab = (tab: MainTab, direction: 'left' | 'right' | null = null) => {
    setSwipeDirection(direction);
    playUiSound('nav', settings.soundsAndMotion);
    if (tab === 'chats') setActiveScreen('chats');
    if (tab === 'contacts') setActiveScreen('contacts');
    if (tab === 'games') {
      setLiveGameSessionId(null);
      setActiveGameId(null);
      setActiveScreen('games');
    }
    if (tab === 'rooms') setActiveScreen('rooms');
    if (tab === 'profile') setActiveScreen('profile');
  };

  const handleMobileTouchStart = (event: React.TouchEvent<HTMLDivElement>) => {
    if (isMobileSubView || keyboardOpen || event.touches.length !== 1) {
      touchStartRef.current = null;
      return;
    }
    const target = event.target;
    if (target instanceof HTMLElement && target.closest('button, a, input, textarea, select, [role="slider"]')) {
      touchStartRef.current = null;
      return;
    }
    const touch = event.touches[0];
    touchStartRef.current = { x: touch.clientX, y: touch.clientY };
  };

  const handleMobileTouchEnd = (event: React.TouchEvent<HTMLDivElement>) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start || isMobileSubView || keyboardOpen || event.changedTouches.length !== 1) return;
    const touch = event.changedTouches[0];
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dx) < 64 || Math.abs(dx) < Math.abs(dy) * 1.25) return;
    const tabs: MainTab[] = ['chats', 'contacts', 'games', 'rooms', 'profile'];
    const currentIndex = tabs.findIndex((tab) => tab === activeTab);
    const nextIndex = currentIndex + (dx < 0 ? 1 : -1);
    if (currentIndex < 0 || nextIndex < 0 || nextIndex >= tabs.length) return;
    handleSelectTab(tabs[nextIndex], dx < 0 ? 'left' : 'right');
  };

  const handleStartDirectChat = async (peer: DbUserPublic) => {
    const id = await getOrCreateDirectChat(peer);
    setActiveChatId(id);
    setActiveScreen('chat');
    playUiSound('tap', settings.soundsAndMotion);
  };

  const handleStartGameInvite = async (chat: DbChat, gameType: 'tictactoe' | 'connect4' | 'highcard') => {
    const initialBoard =
      gameType === 'highcard'
        ? JSON.stringify({ round: 1, draws: {}, scores: {} })
        : gameType === 'tictactoe'
        ? '-,-,-,-,-,-,-,-,-'
        : Array.from({ length: 6 }, () => '-------').join('|');
    const gameId = await createMultiplayerGameDb(gameType, initialBoard, chat.id);
    await sendChatMessageDb({
      chat,
      sender: me,
      text: `Invited to play ${gameType}`,
      kind: 'game',
      inviteGameId: gameId,
      inviteGameType: gameType,
    });
    if (gameType !== 'highcard') {
      setLiveGameSessionId(gameId);
      setActiveScreen('games');
    }
  };

  const handleUpdateProfile = async (patch: Partial<UserProfile>) => {
    const { phone: phonePatch, ...publicPatch } = patch;
    if (phonePatch !== undefined) {
      const trimmedPhone = phonePatch.trim();
      if (trimmedPhone) {
        const check = validatePhoneNumber(trimmedPhone);
        if (!check.valid) {
          throw new Error(check.error ?? 'Enter a valid 7 to 15 digit phone number.');
        }
        await updatePrivateSettingsDb({ phone: check.normalized });
        setMyPhone(check.normalized);
      } else {
        await updatePrivateSettingsDb({ phone: '' });
        setMyPhone('');
      }
    }
    if (Object.keys(publicPatch).length > 0) {
      const updatedUser = await updatePublicProfileDb(publicPatch);
      setMe(updatedUser);
    }
  };

  const runFriendLookup = async (rawHandle: string) => {
    const clean = rawHandle.trim().replace(/^@+/, '');
    if (clean.length < 3) {
      setModalError('Enter at least 3 characters of their @username.');
      setFoundFriend(null);
      setFriendLookupDone(false);
      return;
    }
    setModalError('');
    setFriendLookupBusy(true);
    try {
      const found = await lookupUserByUsername(clean);
      if (found && found.uid === me.uid) {
        setFoundFriend(null);
        setFriendLookupDone(false);
        setModalError('You cannot add yourself as a contact.');
        return;
      }
      setFoundFriend(found);
      setFriendLookupDone(true);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Could not search user.');
      setFoundFriend(null);
      setFriendLookupDone(false);
    } finally {
      setFriendLookupBusy(false);
    }
  };

  const openAddFriendModal = (prefillHandle = '', autoLookup = false) => {
    setModalError('');
    setFriendHandleInput(prefillHandle);
    setFriendPhoneInput('');
    setFoundFriend(null);
    setFriendLookupDone(false);
    setFriendLookupBusy(false);
    setAddFriendOpen(true);
    if (autoLookup && prefillHandle.trim().replace(/^@+/, '').length >= 3) {
      void runFriendLookup(prefillHandle);
    }
  };

  const handleSaveFoundFriend = async (andMessage = false) => {
    if (!foundFriend) return;
    setModalError('');
    let normalizedPhone = '';
    if (friendPhoneInput.trim()) {
      const phoneCheck = validatePhoneNumber(friendPhoneInput);
      if (!phoneCheck.valid) {
        setModalError(phoneCheck.error ?? 'Invalid phone number.');
        return;
      }
      normalizedPhone = phoneCheck.normalized;
    }
    try {
      const peerToSave = foundFriend;
      await saveContact(peerToSave, normalizedPhone || undefined);
      setFriendHandleInput('');
      setFriendPhoneInput('');
      setFoundFriend(null);
      setFriendLookupDone(false);
      setAddFriendOpen(false);
      playUiSound('tap', settings.soundsAndMotion);
      if (andMessage) {
        await handleStartDirectChat(peerToSave);
      }
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Could not save contact.');
    }
  };

  const handleAddFriendSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (foundFriend && foundFriend.username.toLowerCase() === friendHandleInput.trim().replace(/^@+/, '').toLowerCase()) {
      await handleSaveFoundFriend(false);
      return;
    }
    await runFriendLookup(friendHandleInput);
  };

  const handleResolveQrInvite = async (invite: ParsedQrInvite): Promise<string | null> => {
    try {
      const found =
        invite.kind === 'uid'
          ? await getPublicUser(invite.value)
          : await lookupUserByUsername(invite.value);
      if (!found) {
        return 'No Campus Chat user matched that QR code or link.';
      }
      setQrHubOpen(false);
      setScannedProfile(found);
      playUiSound('pop', settings.soundsAndMotion);
      return null;
    } catch (err) {
      return err instanceof Error ? err.message : 'Could not load that profile.';
    }
  };

  const handleCreateGroupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (groupNameInput.trim().length < 2) {
      setModalError('Enter a group name (2+ characters).');
      return;
    }
    setModalError('');
    const chosen: DbUserPublic[] = [];
    for (const selectedUid of selectedGroupMemberUids) {
      const dirMatch = directory.find((u) => u.uid === selectedUid);
      if (dirMatch) {
        chosen.push(dirMatch);
        continue;
      }
      const contactMatch = contacts.find((c) => c.contactUid === selectedUid);
      if (contactMatch) {
        chosen.push({
          uid: contactMatch.contactUid,
          name: contactMatch.name,
          username: contactMatch.username,
          usernameLower: contactMatch.username.toLowerCase(),
          mode: contactMatch.status || 'Online',
          status: contactMatch.status,
          avatarGlyph: contactMatch.initial,
          themeColor: 'indigo',
        });
      }
    }
    const id = await createGroupChatDb(groupNameInput.trim(), chosen);
    setGroupNameInput('');
    setSelectedGroupMemberUids(new Set());
    setNewChatOpen(false);
    setActiveChatId(id);
    setActiveScreen('chat');
    playUiSound('send', settings.soundsAndMotion);
  };

  const isMobileSubView = ['chat', 'group', 'search', 'watch', 'live', 'events', 'alerts', 'settings'].includes(
    activeScreen
  );
  const showBanner = !online;

  // Panel renderers
  const renderChatsPanel = () => (
    <div className="flex h-full flex-col">
      <PageHeader
        title="Chats"
        actions={
          <>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setActiveScreen('events')}
              aria-label="Events"
              className="!h-9 !w-9 lg:hidden"
            >
              <Calendar className="h-4 w-4" strokeWidth={1.85} aria-hidden="true" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setActiveScreen('alerts')}
              aria-label="Alerts"
              className="relative !h-9 !w-9 lg:hidden"
            >
              <Bell className="h-4 w-4" strokeWidth={1.85} aria-hidden="true" />
              {unreadAlerts > 0 && (
                <span className="absolute top-1.5 end-1.5 h-2 w-2 rounded-full bg-[var(--accent-fill)]" />
              )}
            </Button>
            <Button
              variant="ghost"
              size="icon"
              onClick={toggleThemeQuick}
              aria-label={isDarkNow ? 'Switch to light mode' : 'Switch to dark mode'}
              className="!h-9 !w-9 lg:hidden"
            >
              {isDarkNow ? <Sun className="h-4 w-4" strokeWidth={1.85} /> : <Moon className="h-4 w-4" strokeWidth={1.85} />}
            </Button>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setActiveScreen('settings')}
              aria-label="Settings"
              className="!h-9 !w-9 lg:hidden"
            >
              <Settings className="h-4 w-4" strokeWidth={1.85} aria-hidden="true" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => openQrHub('my-qr')}
              aria-label="QR code and scanner"
              className="!h-9 !w-9"
            >
              <QrCode className="h-4 w-4" strokeWidth={1.85} aria-hidden="true" />
            </Button>
            <Button
              variant="primary"
              size="icon"
              onClick={() => {
                setModalError('');
                setSelectedGroupMemberUids(new Set());
                setNewChatOpen(true);
              }}
              aria-label="New chat or group"
              className="!h-9 !w-9 !rounded-full"
            >
              <MessageSquarePlus className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
            </Button>
          </>
        }
      />

      {/* Search & filter controls */}
      <div className="flex shrink-0 flex-col gap-2.5 border-b border-[var(--separator)] p-3 sm:px-4">
        <SearchField
          compact
          ariaLabel="Filter chats"
          placeholder="Filter conversations..."
          value={chatQuery}
          onChange={setChatQuery}
        />
        <SegmentedControl<FilterMode>
          compact
          ariaLabel="Filter chats"
          value={chatFilter}
          onChange={setChatFilter}
          options={[
            { value: 'all', label: 'All' },
            { value: 'groups', label: 'Groups' },
            { value: 'unread', label: 'Unread' },
          ]}
        />
      </div>

      {/* Chat list */}
      <div className="soft-scroll flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto p-2">
        {!collectionsLoaded.chats ? (
          <ListLoadingSkeleton rows={6} />
        ) : filteredChats.length === 0 ? (
          <EmptyState
            title="No chats yet"
            description="Start an encrypted direct chat or create a study group to begin messaging."
            action={
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  setModalError('');
                  setNewChatOpen(true);
                }}
              >
                New chat
              </Button>
            }
          />
        ) : (
          filteredChats.map((chat) => {
            const isSelected =
              activeChat?.id === chat.id && ['chats', 'chat', 'contacts'].includes(activeScreen);
            return (
              <button
                key={chat.id}
                type="button"
                onClick={() => {
                  setActiveChatId(chat.id);
                  setActiveScreen('chat');
                  playUiSound('tap', settings.soundsAndMotion);
                }}
                className={`flex w-full shrink-0 items-center gap-3 rounded-[12px] px-3 py-2.5 text-start transition-colors cursor-pointer ${
                  isSelected ? 'bg-[var(--accent-soft)]' : 'hover:bg-[var(--fill-hover)]'
                }`}
              >
                <Avatar glyph={chat.initial} shape={chat.type === 'group' ? 'rounded' : 'circle'} />
                <div className="flex min-w-0 flex-1 flex-col">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`truncate text-[14px] font-semibold ${
                        isSelected ? 'text-[var(--accent-text)]' : 'text-[var(--label)]'
                      }`}
                    >
                      {chat.name}
                    </span>
                    {chat.type === 'direct' && chat.e2eeEnabled && (
                      <Lock
                        className="h-3 w-3 shrink-0 text-[var(--label-tertiary)]"
                        aria-label="End-to-end encrypted"
                      />
                    )}
                  </div>
                  <span className="truncate text-[12.5px] text-[var(--label-secondary)]">
                    {chat.lastMessageText || 'No messages yet'}
                  </span>
                </div>
              </button>
            );
          })
        )}
      </div>
    </div>
  );

  const renderContactsPanel = () => {
    const myInviteUrl = buildProfileInviteUrl(
      typeof window !== 'undefined' ? window.location.origin : 'https://campuschat.app',
      me.uid,
      me.username
    );
    return (
      <div className="flex h-full flex-col">
        <PageHeader
          title="Contacts"
          actions={
            <>
              <Button
                variant="secondary"
                size="icon"
                onClick={() => openQrHub('scan')}
                aria-label="Scan QR code"
                className="!h-9 !w-9"
              >
                <QrCode className="h-4 w-4" strokeWidth={1.85} aria-hidden="true" />
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={() => openAddFriendModal()}
                aria-label="Add contact by username"
                leadingIcon={<UserPlus className="h-3.5 w-3.5" aria-hidden="true" />}
              >
                Add
              </Button>
            </>
          }
        />

        <div className="shrink-0 border-b border-[var(--separator)] p-3 sm:px-4">
          <SearchField
            compact
            ariaLabel="Search saved contacts"
            placeholder="Search saved contacts..."
            value={contactQuery}
            onChange={setContactQuery}
          />
        </div>

        <div className="soft-scroll flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-3 sm:p-4">
          {/* Quick QR & WhatsApp / Telegram Invite Strip */}
          <div className="content-inset-group flex flex-col gap-2.5 p-3">
            <div className="grid grid-cols-2 gap-1.5">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => openQrHub('my-qr')}
                leadingIcon={<QrCode className="h-3.5 w-3.5" aria-hidden="true" />}
              >
                My QR
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={() => openQrHub('scan')}
                leadingIcon={<ScanLine className="h-3.5 w-3.5" aria-hidden="true" />}
              >
                Scan QR
              </Button>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <a
                href={buildWhatsAppInviteUrl(myInviteUrl, me.name, undefined, undefined, myPhone || undefined)}
                target="_blank"
                rel="noopener noreferrer"
                className="flex h-9 items-center justify-center gap-1.5 rounded-[10px] px-2.5 text-[12.5px] font-semibold text-white no-underline"
                style={{ background: '#16a34a' }}
              >
                <MessageCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">WhatsApp</span>
              </a>
              <a
                href={buildTelegramInviteUrl(myInviteUrl, me.name, undefined, myPhone || undefined)}
                target="_blank"
                rel="noopener noreferrer"
                className="flex h-9 items-center justify-center gap-1.5 rounded-[10px] px-2.5 text-[12.5px] font-semibold text-white no-underline"
                style={{ background: '#0284c7' }}
              >
                <Send className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">Telegram</span>
              </a>
            </div>
          </div>

          {!collectionsLoaded.contacts ? (
            <ListLoadingSkeleton rows={4} />
          ) : filteredContacts.length > 0 ? (
            <ListSection title="Saved contacts">
              {filteredContacts.map((c) => (
                <button
                  key={c.contactUid}
                  type="button"
                  onClick={async () => {
                    const peer = await getPublicUser(c.contactUid);
                    if (peer) {
                      setScannedProfile(peer);
                      playUiSound('pop', settings.soundsAndMotion);
                    }
                  }}
                  className="flex w-full shrink-0 items-center gap-3 px-3.5 py-2.5 text-start transition-colors hover:bg-[var(--fill-hover)] cursor-pointer"
                >
                  <Avatar glyph={c.initial} />
                  <div className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-[14px] font-semibold text-[var(--label)]">
                      {c.name}
                    </span>
                    <span className="truncate font-mono-tabular text-[12px] text-[var(--label-secondary)]">
                      @{c.username}{c.phone ? ` · ${c.phone}` : ''}
                    </span>
                  </div>
                  <span className="shrink-0 text-[12px] font-medium text-[var(--accent-text)]">
                    Open
                  </span>
                </button>
              ))}
            </ListSection>
          ) : contactQuery.trim() ? (
            <div className="content-inset-group flex flex-col items-center gap-2.5 px-3 py-4 text-center">
              <div className="text-[13px] text-[var(--label-secondary)]">
                No saved contact matches <span className="font-semibold text-[var(--label)]">&ldquo;{contactQuery.trim()}&rdquo;</span>.
              </div>
              <Button
                variant="primary"
                size="sm"
                leadingIcon={<UserPlus className="h-3.5 w-3.5" aria-hidden="true" />}
                onClick={() => openAddFriendModal(contactQuery.trim().replace(/^@+/, ''), true)}
              >
                Find @{contactQuery.trim().replace(/^@+/, '')} by username
              </Button>
            </div>
          ) : (
            <div className="px-2 py-3 text-center text-[13px] text-[var(--label-secondary)]">
              No saved contacts yet. Tap Add to save someone by @username, scan a QR code, or invite friends.
            </div>
          )}

          {directory.filter((u) => !contacts.some((c) => c.contactUid === u.uid)).length > 0 && (
            <ListSection title="Campus directory">
              {directory
                .filter((u) => !contacts.some((c) => c.contactUid === u.uid))
                .map((u) => (
                  <button
                    key={u.uid}
                    type="button"
                    onClick={() => {
                      setScannedProfile(u);
                      playUiSound('pop', settings.soundsAndMotion);
                    }}
                    className="flex w-full shrink-0 items-center gap-3 px-3.5 py-2.5 text-start transition-colors hover:bg-[var(--fill-hover)] cursor-pointer"
                  >
                    <Avatar glyph={u.avatarGlyph} />
                    <div className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-[14px] font-semibold text-[var(--label)]">
                        {u.name}
                      </span>
                      <span className="truncate font-mono-tabular text-[12px] text-[var(--label-secondary)]">
                        @{u.username}
                      </span>
                    </div>
                    <span className="shrink-0 text-[12.5px] font-semibold text-[var(--accent-text)]">
                      Add
                    </span>
                  </button>
                ))}
            </ListSection>
          )}
        </div>
      </div>
    );
  };

  const renderRoomsPanel = () => (
    <div className="flex h-full flex-col">
      <PageHeader
        title="Rooms"
        actions={
          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              setModalError('');
              setNewRoomOpen(true);
            }}
            leadingIcon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
          >
            New room
          </Button>
        }
      />

      <div className="soft-scroll flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4 sm:p-5">
        {!collectionsLoaded.rooms ? (
          <ListLoadingSkeleton rows={4} />
        ) : rooms.length === 0 ? (
          <EmptyState
            icon={<Radio className="h-5 w-5" aria-hidden="true" />}
            title="No active rooms"
            description="Launch a study lounge, watch party, or load starter campus rooms."
            action={
              <Button
                variant="secondary"
                loading={seeding}
                onClick={async () => {
                  setSeeding(true);
                  try {
                    await seedStarterRoomsAndEvents();
                  } finally {
                    setSeeding(false);
                  }
                }}
              >
                Load starter rooms & events
              </Button>
            }
          />
        ) : (
          rooms.map((room) => (
            <div key={room.id} className="content-inset-group flex flex-col gap-3 p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate text-[15px] font-semibold text-[var(--label)]">
                    {room.title}
                  </div>
                  <div className="mt-0.5 text-[13px] text-[var(--label-secondary)]">
                    {room.subtitle}
                  </div>
                </div>
                <Badge tone="accent">{room.kind}</Badge>
              </div>
              <Button
                variant="primary"
                size="sm"
                fullWidth
                onClick={() => {
                  void joinRoomDb(room.id).then(() => {
                    setActiveRoomId(room.id);
                    setActiveScreen(room.kind === 'watch' ? 'watch' : 'live');
                  }).catch((error) => {
                    window.alert(error instanceof Error ? error.message : 'Could not join room.');
                  });
                  playUiSound('tap', settings.soundsAndMotion);
                }}
              >
                {room.kind === 'watch' ? 'Join watch party' : 'Enter room'}
              </Button>
            </div>
          ))
        )}
      </div>
    </div>
  );

  const renderEventsPanel = () => (
    <DetailPageLayout
      header={
        <PageHeader
          title="Events"
          onBack={handleAppBack}
          backLabel="Back"
          hideBackOnDesktop
          actions={
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                setModalError('');
                setNewEventOpen(true);
              }}
              leadingIcon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
            >
              New event
            </Button>
          }
        />
      }
    >
      {!collectionsLoaded.events ? (
        <ListLoadingSkeleton rows={4} />
      ) : events.length === 0 ? (
        <EmptyState
          icon={<Calendar className="h-5 w-5" aria-hidden="true" />}
          title="No events scheduled"
          description="Create an upcoming event or load starter rooms and events from the Rooms tab."
        />
      ) : (
        <div className="flex flex-col gap-3">
          {events.map((ev) => {
            const isGoing = goingEventIds.has(ev.id);
            return (
              <div
                key={ev.id}
                className="content-inset-group flex flex-col justify-between gap-4 p-4 sm:flex-row sm:items-center"
              >
                <div className="min-w-0">
                  <div className="truncate text-[15.5px] font-semibold text-[var(--label)]">
                    {ev.title}
                  </div>
                  <div className="mt-1 text-[13px] text-[var(--label-secondary)]">
                    {ev.schedule} · {ev.location} ·{' '}
                    <span className="font-mono-tabular">{ev.attendeeCount}</span> going
                  </div>
                </div>
                <Button
                  size="sm"
                  variant={isGoing ? 'tinted' : 'primary'}
                  onClick={async () => {
                    await toggleEventRsvpDb(ev.id, isGoing);
                    setGoingEventIds((prev) => {
                      const next = new Set(prev);
                      if (isGoing) next.delete(ev.id);
                      else next.add(ev.id);
                      return next;
                    });
                    playUiSound('toggle', settings.soundsAndMotion);
                  }}
                >
                  {isGoing ? 'Going' : 'RSVP'}
                </Button>
              </div>
            );
          })}
        </div>
      )}
    </DetailPageLayout>
  );

  const renderAlertsPanel = () => (
    <DetailPageLayout
      header={
        <PageHeader
          title="Alerts"
          subtitle={unreadAlerts > 0 ? `${unreadAlerts} unread` : undefined}
          onBack={handleAppBack}
          backLabel="Back"
          hideBackOnDesktop
          actions={
            unreadAlerts > 0 ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => markAllAlertsReadDb()}
              >
                Mark all read
              </Button>
            ) : undefined
          }
        />
      }
    >
      {!collectionsLoaded.alerts ? (
        <ListLoadingSkeleton rows={4} />
      ) : alerts.length === 0 ? (
        <EmptyState
          icon={<Bell className="h-5 w-5" aria-hidden="true" />}
          title="All caught up"
          description="New messages, mentions, and game invites will appear here."
        />
      ) : (
        <ListSection>
          {alerts.map((a) => (
            <button
              key={a.id}
              type="button"
              onClick={async () => {
                await markAlertReadDb(a.id);
                if (a.targetScreen === 'chat' && a.targetId) {
                  setActiveChatId(a.targetId);
                }
                setActiveScreen(a.targetScreen);
              }}
              className={`flex w-full items-center gap-3 px-4 py-3 text-start transition-colors hover:bg-[var(--fill-hover)] cursor-pointer ${
                a.read ? 'opacity-65' : ''
              }`}
            >
              <Avatar glyph={a.fromInitial} />
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-[14.5px] font-semibold text-[var(--label)]">
                  {a.fromName}
                </span>
                <span className="truncate text-[13px] text-[var(--label-secondary)]">{a.text}</span>
              </div>
              {!a.read && (
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full bg-[var(--accent-fill)]"
                  aria-label="Unread"
                />
              )}
            </button>
          ))}
        </ListSection>
      )}
    </DetailPageLayout>
  );

  const renderDetailContent = (forDesktopRightPane: boolean) => {
    if (activeScreen === 'chat' && activeChat) {
      return (
        <LiveConversation
          chat={activeChat}
              games={games}
          me={me}
          peerPublicKeyJwk={activePeerKey}
          soundEnabled={settings.soundsAndMotion}
          readReceiptsEnabled={settings.readReceipts}
          onBack={handleAppBack}
          onOpenGroupInfo={() => setActiveScreen('group')}
          onOpenSearch={() => setActiveScreen('search')}
          onStartGameInvite={handleStartGameInvite}
          onOpenGameSession={(gId) => {
            setLiveGameSessionId(gId);
            setActiveScreen('games');
          }}
          showBackButton={!forDesktopRightPane}
        />
      );
    }
    if (activeScreen === 'group' && activeChat) {
      return (
        <LiveGroupInfo
          chat={activeChat}
          me={me}
          savedContacts={contacts}
          directory={directory}
          onBack={handleAppBack}
          onLeftGroup={() => {
            setActiveChatId(null);
            setActiveScreen('chats');
          }}
        />
      );
    }
    if (activeScreen === 'search') {
      return (
        <SearchScreen
          chats={searchThreads}
          searchItems={[]}
          initialQuery=""
          onBack={handleAppBack}
          onOpenChat={(id) => {
            setActiveChatId(id);
            setActiveScreen('chat');
          }}
        />
      );
    }
    if (activeScreen === 'watch' || activeScreen === 'live') {
      return activeRoom ? (
        <LiveRoomStage
          room={activeRoom}
          me={me}
          soundEnabled={settings.soundsAndMotion}
          onBack={handleAppBack}
        />
      ) : (
        renderRoomsPanel()
      );
    }
    if (activeScreen === 'games') {
      if (liveGameSession) {
        return (
          <LiveMultiplayerGame
            game={liveGameSession}
            me={me}
            soundEnabled={settings.soundsAndMotion}
            onBack={handleAppBack}
          />
        );
      }
      return (
        <GamesScreen
          activeGame={activeGameId}
          onSelectGame={setActiveGameId}
        />
      );
    }
    if (activeScreen === 'events') return renderEventsPanel();
    if (activeScreen === 'alerts') return renderAlertsPanel();
    if (activeScreen === 'contacts') return renderContactsPanel();
    if (activeScreen === 'rooms') return renderRoomsPanel();
    if (activeScreen === 'profile') {
      return (
        <ProfileScreen
          user={userProfileView}
          uid={me.uid}
          onOpenQrHub={openQrHub}
          onUpdateUser={handleUpdateProfile}
        />
      );
    }
    if (activeScreen === 'settings') {
      return (
        <SettingsScreen
          settings={settings}
          contacts={contactViews}
          mood={mood}
          onChangeMood={handleChangeMood}
          onBack={handleAppBack}
          onUpdateSettings={async (patch) => {
            setSettings((prev) => ({ ...prev, ...patch }));
            await updatePrivateSettingsDb(patch);
          }}
          onToggleBlock={async (contactId) => {
            const target = contacts.find((c) => c.contactUid === contactId);
            if (!target) return;
            await toggleBlockContactDb(contactId, !target.blocked);
          }}
          onLogout={async () => {
            await signOutSession();
            setMe(null);
            setMyPhone('');
            setNeedsUsernameOnboarding(false);
            setChats([]);
            setContacts([]);
            setAlerts([]);
            setActiveScreen('chats');
          }}
          onDeleteAccount={async () => {
            await deleteUserAccountData();
            setMe(null);
            setMyPhone('');
            setNeedsUsernameOnboarding(false);
            setChats([]);
            setContacts([]);
            setAlerts([]);
            setActiveScreen('chats');
          }}
        />
      );
    }
    return renderChatsPanel();
  };

  return (
    <div className="ambient-canvas flex h-full w-full flex-col overflow-hidden">
      {/* Subtle offline strip */}
      {showBanner && (
        <div
          role="status"
          className="flex shrink-0 items-center justify-center gap-3 border-b border-[var(--separator)] bg-[var(--warning-soft)] px-4 py-1.5 text-[12.5px] font-medium text-[var(--warning)]"
        >
          <span>Offline — viewing cached conversations</span>
        </div>
      )}

      {/* Mobile & Tablet Layout with safe-area space for floating dock (auto-hidden when keyboard opens) */}
      <main
        className={`safe-px relative flex min-h-0 flex-1 flex-col overflow-x-hidden lg:hidden ${
          isMobileSubView || keyboardOpen
            ? 'pb-0'
            : 'pb-[max(80px,calc(70px+env(safe-area-inset-bottom)))]'
        }`}
      >
        <div
          className="min-h-0 flex-1 overflow-hidden"
          onTouchStart={handleMobileTouchStart}
          onTouchEnd={handleMobileTouchEnd}
          onTouchCancel={() => { touchStartRef.current = null; }}
        >
          <div
            key={activeScreen + ':' + (activeChatId ?? '') + ':' + (activeRoomId ?? '') + ':' + (activeGameId ?? '')}
            className={'page-transition-enter h-full min-h-0 overflow-x-hidden' + (swipeDirection ? ' page-swipe-' + swipeDirection : '')}
          >
            <Suspense fallback={<PageLoadingSkeleton screen={activeScreen} />}>{renderDetailContent(false)}</Suspense>
          </div>
        </div>
        {!isMobileSubView && !keyboardOpen && (
          <BottomNav activeTab={activeTab} onSelectTab={handleSelectTab} />
        )}
      </main>

      {/* Desktop Full-Bleed Split-Pane Workspace */}
      <div className="hidden min-h-0 flex-1 lg:flex">
        <DesktopSidebar
          activeTab={activeTab}
          activeScreen={activeScreen}
          unreadAlerts={unreadAlerts}
          isDark={isDarkNow}
          user={userProfileView}
          onSelectTab={handleSelectTab}
          onNavigate={(screen) => {
            playUiSound('nav', settings.soundsAndMotion);
            setActiveScreen(screen);
          }}
          onToggleTheme={toggleThemeQuick}
        />

        <section
          aria-label="Primary panel"
          className="content-surface flex h-full w-[320px] shrink-0 flex-col overflow-hidden border-e border-[var(--separator)] xl:w-[348px]"
        >
          {activeTab === 'contacts'
            ? renderContactsPanel()
            : activeTab === 'games'
            ? (
              <GamesScreen
                activeGame={null}
                onSelectGame={(g) => {
                  setLiveGameSessionId(null);
                  setActiveGameId(g);
                  setActiveScreen('games');
                }}
              />
            )
            : activeTab === 'rooms'
            ? renderRoomsPanel()
            : activeTab === 'profile'
            ? (
              <ProfileScreen
                user={userProfileView}
                uid={me.uid}
                onOpenQrHub={openQrHub}
                onUpdateUser={handleUpdateProfile}
              />
            )
            : renderChatsPanel()}
        </section>

        <main key={activeScreen + ':' + (activeChatId ?? '') + ':' + (activeRoomId ?? '') + ':' + (activeGameId ?? '')} aria-label="Workspace detail" className="page-transition-enter flex h-full min-w-0 flex-1 flex-col overflow-hidden">
          {['chats', 'contacts'].includes(activeScreen) && activeChat ? (
            <LiveConversation
              chat={activeChat}
              games={games}
              me={me}
              peerPublicKeyJwk={activePeerKey}
              soundEnabled={settings.soundsAndMotion}
              readReceiptsEnabled={settings.readReceipts}
              onBack={handleAppBack}
              onOpenGroupInfo={() => setActiveScreen('group')}
              onOpenSearch={() => setActiveScreen('search')}
              onStartGameInvite={handleStartGameInvite}
              onOpenGameSession={(gId) => {
                setLiveGameSessionId(gId);
                setActiveScreen('games');
              }}
              showBackButton={false}
            />
          ) : ['chats', 'contacts'].includes(activeScreen) && !activeChat ? (
            <EmptyState
              icon={<Avatar glyph="C" size="lg" variant="solid" shape="rounded" />}
              title={`Welcome, ${me.name}`}
              description="Create a study group or add a friend by username to start an end-to-end encrypted conversation."
              action={
                <div className="flex items-center gap-2">
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => {
                      setModalError('');
                      setNewChatOpen(true);
                    }}
                  >
                    New chat
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setActiveScreen('username')}
                    className="font-mono-tabular"
                  >
                    @{me.username}
                  </Button>
                </div>
              }
            />
          ) : activeScreen === 'profile' ? (
            <SettingsScreen
              settings={settings}
              contacts={contactViews}
              mood={mood}
              onChangeMood={handleChangeMood}
              onBack={handleAppBack}
              onUpdateSettings={async (patch) => {
                setSettings((prev) => ({ ...prev, ...patch }));
                await updatePrivateSettingsDb(patch);
              }}
              onToggleBlock={async (contactId) => {
                const target = contacts.find((c) => c.contactUid === contactId);
                if (!target) return;
                await toggleBlockContactDb(contactId, !target.blocked);
              }}
              onLogout={async () => {
                await signOutSession();
                setMe(null);
                setMyPhone('');
                setNeedsUsernameOnboarding(false);
                setChats([]);
                setContacts([]);
                setAlerts([]);
                setActiveScreen('chats');
              }}
              onDeleteAccount={async () => {
                await deleteUserAccountData();
                setMe(null);
                setMyPhone('');
                setNeedsUsernameOnboarding(false);
                setChats([]);
                setContacts([]);
                setAlerts([]);
                setActiveScreen('chats');
              }}
            />
          ) : activeScreen === 'rooms' && activeRoom ? (
            <LiveRoomStage
              room={activeRoom}
              me={me}
              soundEnabled={settings.soundsAndMotion}
              onBack={handleAppBack}
            />
          ) : (
            <Suspense fallback={<PageLoadingSkeleton screen={activeScreen} />}>{renderDetailContent(true)}</Suspense>
          )}
        </main>
      </div>

      {/* Accessible Focus-Managed Dialogs */}
      <Dialog
        open={newChatOpen}
        title="New conversation"
        description="Create a group with saved contacts or start a direct chat."
        onClose={() => setNewChatOpen(false)}
      >
        <form onSubmit={handleCreateGroupSubmit} className="flex flex-col gap-3">
          <div className="flex items-end gap-2">
            <div className="min-w-0 flex-1">
              <TextField
                label="Group name"
                placeholder="e.g. Finals study group"
                value={groupNameInput}
                onChange={(e) => setGroupNameInput(e.target.value)}
              />
            </div>
            <Button type="submit" variant="primary" size="lg">
              Create
            </Button>
          </div>
          {contacts.filter((c) => !c.blocked).length > 0 && (
            <div className="flex flex-col gap-1.5">
              <span className="text-[12px] font-medium text-[var(--label-secondary)]">
                Add saved contacts to group ({selectedGroupMemberUids.size} selected)
              </span>
              <div className="soft-scroll flex max-h-[140px] flex-wrap gap-1.5 overflow-y-auto">
                {contacts
                  .filter((c) => !c.blocked)
                  .map((c) => {
                    const selected = selectedGroupMemberUids.has(c.contactUid);
                    return (
                      <button
                        key={c.contactUid}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => {
                          setSelectedGroupMemberUids((prev) => {
                            const next = new Set(prev);
                            if (next.has(c.contactUid)) next.delete(c.contactUid);
                            else next.add(c.contactUid);
                            return next;
                          });
                        }}
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12.5px] font-semibold transition-colors cursor-pointer ${
                          selected
                            ? 'border-[var(--accent-text)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                            : 'border-[var(--separator)] bg-[var(--glass-bg)] text-[var(--label)] hover:bg-[var(--fill-hover)]'
                        }`}
                      >
                        <Avatar glyph={c.initial} size="sm" />
                        <span className="max-w-[120px] truncate">{c.name}</span>
                      </button>
                    );
                  })}
              </div>
            </div>
          )}
        </form>
        {modalError && <Alert tone="danger">{modalError}</Alert>}
        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            className="flex-1"
            onClick={() => {
              setNewChatOpen(false);
              openQrHub('scan');
            }}
            leadingIcon={<ScanLine className="h-3.5 w-3.5" aria-hidden="true" />}
          >
            Scan QR
          </Button>
          <Button
            variant="secondary"
            size="sm"
            className="flex-1"
            onClick={() => {
              setNewChatOpen(false);
              openQrHub('invite');
            }}
            leadingIcon={<Send className="h-3.5 w-3.5" aria-hidden="true" />}
          >
            Invite friends
          </Button>
        </div>
        <div className="h-px bg-[var(--separator)]" />
        <div className="soft-scroll flex max-h-[220px] flex-col gap-1 overflow-y-auto">
          {directory.map((u) => (
            <button
              key={u.uid}
              type="button"
              onClick={async () => {
                setNewChatOpen(false);
                await handleStartDirectChat(u);
              }}
              className="flex w-full items-center gap-3 rounded-[10px] px-2.5 py-2 text-start transition-colors hover:bg-[var(--fill-hover)] cursor-pointer"
            >
              <Avatar glyph={u.avatarGlyph} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[14px] font-semibold text-[var(--label)]">
                  {u.name}
                </div>
                <div className="truncate font-mono-tabular text-[12px] text-[var(--label-secondary)]">
                  @{u.username}
                </div>
              </div>
            </button>
          ))}
          {directory.length === 0 && (
            <div className="py-5 text-center text-[13px] text-[var(--label-secondary)]">
              No other registered users yet. Invite friends or create a group above.
            </div>
          )}
        </div>
      </Dialog>

      <Dialog
        open={addFriendOpen}
        title="Add contact"
        description="Look up any person on Campus Chat by their unique @username and save them."
        onClose={() => setAddFriendOpen(false)}
      >
        <form onSubmit={handleAddFriendSubmit} className="flex flex-col gap-3.5">
          <div className="flex items-end gap-2">
            <div className="min-w-0 flex-1">
              <TextField
                id="friend-handle"
                label="Username"
                mono
                required
                placeholder="@username"
                value={friendHandleInput}
                onChange={(e) => {
                  setFriendHandleInput(e.target.value);
                  setFoundFriend(null);
                  setFriendLookupDone(false);
                  if (modalError) setModalError('');
                }}
              />
            </div>
            <Button
              type="submit"
              variant="secondary"
              size="lg"
              loading={friendLookupBusy}
              leadingIcon={<Search className="h-4 w-4" aria-hidden="true" />}
            >
              Find
            </Button>
          </div>

          {foundFriend && (
            <div className="content-inset-group flex flex-col gap-3 p-3.5">
              <div className="flex items-center gap-3">
                <Avatar glyph={foundFriend.avatarGlyph} size="md" variant="solid" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-[15px] font-semibold text-[var(--label)]">
                      {foundFriend.name}
                    </span>
                    {contacts.some((c) => c.contactUid === foundFriend.uid) && (
                      <Badge tone="accent">Saved</Badge>
                    )}
                  </div>
                  <div className="truncate font-mono-tabular text-[12.5px] text-[var(--label-secondary)]">
                    @{foundFriend.username} · {foundFriend.status || 'Online'}
                  </div>
                </div>
              </div>
              <TextField
                id="friend-phone-note"
                label="Phone number (optional)"
                type="tel"
                mono
                placeholder="+91 98765 43210"
                value={friendPhoneInput}
                onChange={(e) => setFriendPhoneInput(e.target.value)}
              />
            </div>
          )}

          {friendLookupDone && !foundFriend && !modalError && (
            <div className="content-inset-group flex flex-col gap-2.5 p-3.5 text-center">
              <p className="m-0 text-[13px] text-[var(--label-secondary)]">
                No account matched <span className="font-mono-tabular font-semibold text-[var(--label)]">@{friendHandleInput.trim().replace(/^@+/, '')}</span> yet. Invite them to join Campus Chat!
              </p>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                fullWidth
                leadingIcon={<Send className="h-3.5 w-3.5" aria-hidden="true" />}
                onClick={() => {
                  setAddFriendOpen(false);
                  openQrHub('invite');
                }}
              >
                Invite via WhatsApp / Telegram
              </Button>
            </div>
          )}

          {modalError && <Alert tone="danger">{modalError}</Alert>}

          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setAddFriendOpen(false)}>
              Cancel
            </Button>
            {foundFriend && (
              <>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => handleSaveFoundFriend(false)}
                >
                  Save contact
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  onClick={() => handleSaveFoundFriend(true)}
                >
                  Save & message
                </Button>
              </>
            )}
          </div>
        </form>
      </Dialog>

      <Dialog
        open={newRoomOpen}
        title="Create room"
        description="Open a shared study lounge, watch party, or live stage."
        onClose={() => setNewRoomOpen(false)}
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (roomTitleInput.trim().length < 2) {
              setModalError('Enter a room title.');
              return;
            }
            const id = await createRoomDb(roomTitleInput.trim(), roomKindInput);
            await joinRoomDb(id);
            setRoomTitleInput('');
            setNewRoomOpen(false);
            setActiveRoomId(id);
            setActiveScreen(roomKindInput === 'watch' ? 'watch' : 'live');
          }}
          className="flex flex-col gap-4"
        >
          <TextField
            id="room-title"
            label="Room name"
            required
            placeholder="e.g. Late-night study lounge"
            value={roomTitleInput}
            onChange={(e) => setRoomTitleInput(e.target.value)}
          />
          <SegmentedControl<DbRoom['kind']>
            ariaLabel="Room type"
            value={roomKindInput}
            onChange={setRoomKindInput}
            options={[
              { value: 'lounge', label: 'Lounge' },
              { value: 'watch', label: 'Watch' },
              { value: 'live', label: 'Live' },
            ]}
          />
          {modalError && <Alert tone="danger">{modalError}</Alert>}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setNewRoomOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary">
              Launch room
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={newEventOpen}
        title="Create event"
        description="Publish an upcoming event for everyone on Campus Chat."
        onClose={() => setNewEventOpen(false)}
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!evTitle.trim() || !evSchedule.trim() || !evLocation.trim()) {
              setModalError('Fill in title, date/time, and location.');
              return;
            }
            await createEventDb(evTitle.trim(), evSchedule.trim(), evLocation.trim());
            setEvTitle('');
            setEvSchedule('');
            setEvLocation('');
            setModalError('');
            setNewEventOpen(false);
          }}
          className="flex flex-col gap-3.5"
        >
          <TextField
            id="ev-title"
            label="Event title"
            required
            placeholder="Design review"
            value={evTitle}
            onChange={(e) => setEvTitle(e.target.value)}
          />
          <TextField
            id="ev-schedule"
            label="Date & time"
            required
            placeholder="Thu, 5:00 PM"
            value={evSchedule}
            onChange={(e) => setEvSchedule(e.target.value)}
          />
          <TextField
            id="ev-location"
            label="Location"
            required
            placeholder="Studio 204"
            value={evLocation}
            onChange={(e) => setEvLocation(e.target.value)}
          />
          {modalError && <Alert tone="danger">{modalError}</Alert>}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setNewEventOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary">
              Publish event
            </Button>
          </div>
        </form>
      </Dialog>

      <QrContactsHub
        open={qrHubOpen}
        initialTab={qrHubTab}
        me={me}
        myPhone={myPhone}
        onSaveMyPhone={async (normalizedPhone) => {
          await updatePrivateSettingsDb({ phone: normalizedPhone });
          setMyPhone(normalizedPhone);
        }}
        onClose={() => setQrHubOpen(false)}
        onResolvedInvite={handleResolveQrInvite}
      />

      <ScannedProfileDialog
        open={Boolean(scannedProfile)}
        target={scannedProfile}
        meUid={me.uid}
        isSaved={Boolean(scannedProfile && contacts.some((c) => c.contactUid === scannedProfile.uid))}
        groups={chats}
        onClose={() => setScannedProfile(null)}
        onSaveContact={async (user) => {
          await saveContact(user);
          playUiSound('tap', settings.soundsAndMotion);
        }}
        onRemoveContact={async (contactUid) => {
          await deleteContactDb(contactUid);
          playUiSound('tap', settings.soundsAndMotion);
        }}
        onMessageUser={handleStartDirectChat}
        onAddToGroup={async (chat, user) => {
          await addMembersToGroupDb(chat.id, [
            { uid: user.uid, name: user.name, initial: user.avatarGlyph },
          ]);
          playUiSound('tap', settings.soundsAndMotion);
        }}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <Suspense fallback={<AppBootSkeleton />}>
        <CampusChatApp />
      </Suspense>
    </ErrorBoundary>
  );
}
