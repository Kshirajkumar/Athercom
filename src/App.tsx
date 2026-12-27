import { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  Bell,
  Calendar,
  Lock,
  MessageSquarePlus,
  Moon,
  Plus,
  Radio,
  Settings,
  Sun,
  UserPlus,
} from 'lucide-react';
import { auth, testConnection } from './firebase/config';
import {
  claimAndSetUsername,
  createEventDb,
  createGroupChatDb,
  createMultiplayerGameDb,
  createRoomDb,
  deleteUserAccountData,
  ensureUserDocs,
  getOrCreateDirectChat,
  getPublicUser,
  getUserEventRsvps,
  listPublicDirectory,
  lookupUserByUsername,
  markAlertReadDb,
  markAllAlertsReadDb,
  resendVerificationEmail,
  saveContact,
  seedStarterRoomsAndEvents,
  sendChatMessageDb,
  signInEmailPass,
  signInWithGooglePopup,
  signOutFirebase,
  signUpEmailPass,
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
  type DbAlert,
  type DbChat,
  type DbContact,
  type DbEvent,
  type DbGameSession,
  type DbRoom,
  type DbUserPublic,
} from './firebase/service';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LiveSignInScreen } from './components/LiveAuthScreens';
import { UsernameScreen } from './components/AuthScreens';
import { BottomNav, DesktopSidebar } from './components/BottomNav';
import { LiveConversation } from './components/LiveConversation';
import { LiveGroupInfo } from './components/LiveGroupInfo';
import { LiveMultiplayerGame } from './components/LiveMultiplayerGame';
import { LiveRoomStage } from './components/LiveRoomStage';
import { GamesScreen } from './components/GamesScreen';
import { SearchScreen } from './components/SearchScreen';
import { ProfileScreen, SettingsScreen } from './components/UtilityScreens';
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

type FilterMode = 'all' | 'groups' | 'unread';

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
  const [authReady, setAuthReady] = useState(false);
  const [fbUser, setFbUser] = useState<User | null>(null);
  const [me, setMe] = useState<DbUserPublic | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');
  const [verifySent, setVerifySent] = useState(false);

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

  // Navigation & local UI state
  const [activeScreen, setActiveScreen] = useState<ScreenId>('chats');
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [activeRoomId, setActiveRoomId] = useState<string | null>(null);
  const [activeGameId, setActiveGameId] = useState<GameId | null>(null);
  const [liveGameSessionId, setLiveGameSessionId] = useState<string | null>(null);
  const [chatFilter, setChatFilter] = useState<FilterMode>('all');
  const [chatQuery, setChatQuery] = useState('');
  const [contactQuery, setContactQuery] = useState('');
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));

  // Modals
  const [newChatOpen, setNewChatOpen] = useState(false);
  const [groupNameInput, setGroupNameInput] = useState('');
  const [addFriendOpen, setAddFriendOpen] = useState(false);
  const [friendHandleInput, setFriendHandleInput] = useState('');
  const [modalError, setModalError] = useState('');
  const [newRoomOpen, setNewRoomOpen] = useState(false);
  const [roomTitleInput, setRoomTitleInput] = useState('');
  const [roomKindInput, setRoomKindInput] = useState<DbRoom['kind']>('lounge');
  const [newEventOpen, setNewEventOpen] = useState(false);
  const [evTitle, setEvTitle] = useState('');
  const [evSchedule, setEvSchedule] = useState('');
  const [evLocation, setEvLocation] = useState('');
  const [seeding, setSeeding] = useState(false);

  // Startup Firestore connection validation + network listeners
  useEffect(() => {
    testConnection();
    const goOn = () => setOnline(true);
    const goOff = () => setOnline(false);
    window.addEventListener('online', goOn);
    window.addEventListener('offline', goOff);
    return () => {
      window.removeEventListener('online', goOn);
      window.removeEventListener('offline', goOff);
    };
  }, []);

  // Auth Readiness Gate
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFbUser(user);
      if (!user) {
        setMe(null);
        setChats([]);
        setContacts([]);
        setAlerts([]);
        setAuthReady(true);
        return;
      }
      try {
        const { publicProfile, settings: loadedSettings } = await ensureUserDocs(user);
        setMe(publicProfile);
        setSettings(loadedSettings);
        writeStoredThemeMode(loadedSettings.theme);
        const dir = await listPublicDirectory(user.uid);
        setDirectory(dir);
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'Profile setup error.');
      } finally {
        setAuthReady(true);
      }
    });
    return unsub;
  }, []);

  // Subscribe to live Firestore collections once authenticated
  const uid = me?.uid;
  useEffect(() => {
    if (!authReady || !uid) return;
    const unsubChats = subscribeToChats(uid, setChats);
    const unsubContacts = subscribeToContacts(uid, setContacts);
    const unsubAlerts = subscribeToAlerts(uid, setAlerts);
    const unsubRooms = subscribeToRooms(setRooms);
    const unsubEvents = subscribeToEvents((evs) => {
      setEvents(evs);
      getUserEventRsvps(
        evs.map((e) => e.id),
        uid
      ).then(setGoingEventIds);
    });
    const unsubGames = subscribeToGames(setGames);
    return () => {
      unsubChats();
      unsubContacts();
      unsubAlerts();
      unsubRooms();
      unsubEvents();
      unsubGames();
    };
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
      await updatePrivateSettingsDb(me.uid, { theme: nextTheme }).catch(() => {});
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
          c.username.toLowerCase().includes(q)
      );
  }, [contacts, contactQuery]);

  // Auth loading state
  if (!authReady) {
    return (
      <div className="ambient-canvas flex h-full w-full items-center justify-center p-6">
        <div className="content-grouped-card flex flex-col items-center gap-3 px-8 py-6">
          <Avatar glyph="C" size="lg" variant="solid" shape="rounded" />
          <p className="m-0 text-[14px] font-medium text-[var(--label-secondary)]">
            Loading Campus Chat...
          </p>
        </div>
      </div>
    );
  }

  // Signed-out Sign-In screen
  if (!fbUser || !me) {
    return (
      <main className="h-full w-full overflow-y-auto">
        <LiveSignInScreen
          busy={authBusy}
          error={authError}
          isDark={isDarkNow}
          mood={mood}
          onChangeMood={handleChangeMood}
          onToggleTheme={toggleThemeQuick}
          onGoogleSignIn={async () => {
            setAuthBusy(true);
            setAuthError('');
            try {
              await signInWithGooglePopup();
              playUiSound('tap', settings.soundsAndMotion);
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
              await signInEmailPass(email, password);
            } catch (err) {
              setAuthError(
                err instanceof Error
                  ? err.message
                  : 'Sign-in failed. Make sure Email/Password is enabled in Firebase Auth.'
              );
            } finally {
              setAuthBusy(false);
            }
          }}
          onEmailSignUp={async (email, password, displayName) => {
            setAuthBusy(true);
            setAuthError('');
            try {
              await signUpEmailPass(email, password, displayName);
            } catch (err) {
              setAuthError(
                err instanceof Error
                  ? err.message
                  : 'Sign-up failed. Make sure Email/Password is enabled in Firebase Auth.'
              );
            } finally {
              setAuthBusy(false);
            }
          }}
        />
      </main>
    );
  }

  // Username picker screen
  if (activeScreen === 'username') {
    return (
      <main className="content-canvas h-full w-full overflow-y-auto">
        <UsernameScreen
          initialUsername={me.username}
          onBack={() => setActiveScreen('chats')}
          onContinue={async (clean) => {
            const saved = await claimAndSetUsername(me.uid, clean);
            setMe((prev) =>
              prev ? { ...prev, username: saved, usernameLower: saved.toLowerCase() } : prev
            );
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
  };

  const contactViews: Contact[] = contacts.map((c) => ({
    id: c.contactUid,
    name: c.name,
    initial: c.initial,
    username: c.username,
    status: c.status,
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

  const handleSelectTab = (tab: MainTab) => {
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

  const handleStartDirectChat = async (peer: DbUserPublic) => {
    const id = await getOrCreateDirectChat(me, peer);
    setActiveChatId(id);
    setActiveScreen('chat');
    playUiSound('tap', settings.soundsAndMotion);
  };

  const handleStartGameInvite = async (chat: DbChat, gameType: 'tictactoe' | 'connect4') => {
    const initialBoard =
      gameType === 'tictactoe'
        ? '-,-,-,-,-,-,-,-,-'
        : Array.from({ length: 6 }, () => '-------').join('|');
    const gameId = await createMultiplayerGameDb(me, gameType, initialBoard, chat.id);
    await sendChatMessageDb({
      chat,
      sender: me,
      text: `Invited to play ${gameType}`,
      kind: 'game',
      inviteGameId: gameId,
      inviteGameType: gameType,
    });
    setLiveGameSessionId(gameId);
    setActiveScreen('games');
  };

  const handleAddFriendSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError('');
    try {
      const found = await lookupUserByUsername(friendHandleInput);
      if (!found) {
        setModalError('No user found with that @username.');
        return;
      }
      if (found.uid === me.uid) {
        setModalError('You cannot add yourself.');
        return;
      }
      await saveContact(me.uid, found);
      setFriendHandleInput('');
      setAddFriendOpen(false);
      playUiSound('tap', settings.soundsAndMotion);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Could not add contact.');
    }
  };

  const handleCreateGroupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (groupNameInput.trim().length < 2) {
      setModalError('Enter a group name (2+ characters).');
      return;
    }
    setModalError('');
    const id = await createGroupChatDb(me, groupNameInput.trim(), []);
    setGroupNameInput('');
    setNewChatOpen(false);
    setActiveChatId(id);
    setActiveScreen('chat');
    playUiSound('send', settings.soundsAndMotion);
  };

  const isMobileSubView = ['chat', 'group', 'search', 'watch', 'live', 'events', 'alerts', 'settings'].includes(
    activeScreen
  );
  const showBanner =
    !online ||
    (fbUser.providerData.some((p) => p.providerId === 'password') && !fbUser.emailVerified);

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
              className="lg:hidden"
            >
              <Calendar className="h-4 w-4" strokeWidth={1.85} aria-hidden="true" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setActiveScreen('alerts')}
              aria-label="Alerts"
              className="relative lg:hidden"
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
              className="lg:hidden"
            >
              {isDarkNow ? <Sun className="h-4 w-4" strokeWidth={1.85} /> : <Moon className="h-4 w-4" strokeWidth={1.85} />}
            </Button>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setActiveScreen('settings')}
              aria-label="Settings"
              className="lg:hidden"
            >
              <Settings className="h-4 w-4" strokeWidth={1.85} aria-hidden="true" />
            </Button>
            <Button
              variant="primary"
              size="icon"
              onClick={() => {
                setModalError('');
                setNewChatOpen(true);
              }}
              aria-label="New chat or group"
              className="!rounded-full"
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
        {filteredChats.length === 0 ? (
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

  const renderContactsPanel = () => (
    <div className="flex h-full flex-col">
      <PageHeader
        title="Contacts"
        actions={
          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              setModalError('');
              setAddFriendOpen(true);
            }}
            aria-label="Add friend"
            leadingIcon={<UserPlus className="h-3.5 w-3.5" aria-hidden="true" />}
          >
            Add
          </Button>
        }
      />

      <div className="shrink-0 border-b border-[var(--separator)] p-3 sm:px-4">
        <SearchField
          compact
          ariaLabel="Find by username"
          placeholder="Search contacts or @handle..."
          value={contactQuery}
          onChange={setContactQuery}
        />
      </div>

      <div className="soft-scroll flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-3 sm:p-4">
        {filteredContacts.length > 0 ? (
          <ListSection title="Saved contacts">
            {filteredContacts.map((c) => (
              <button
                key={c.contactUid}
                type="button"
                onClick={async () => {
                  const peer = await getPublicUser(c.contactUid);
                  if (peer) await handleStartDirectChat(peer);
                }}
                className="flex w-full shrink-0 items-center gap-3 px-3.5 py-2.5 text-start transition-colors hover:bg-[var(--fill-hover)] cursor-pointer"
              >
                <Avatar glyph={c.initial} />
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-[14px] font-semibold text-[var(--label)]">
                    {c.name}
                  </span>
                  <span className="truncate font-mono-tabular text-[12px] text-[var(--label-secondary)]">
                    @{c.username}
                  </span>
                </div>
                <span className="shrink-0 text-[12px] text-[var(--label-tertiary)]">{c.status}</span>
              </button>
            ))}
          </ListSection>
        ) : (
          <div className="px-2 py-4 text-center text-[13.5px] text-[var(--label-secondary)]">
            No contacts saved yet. Add someone by @username or browse the directory below.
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
                  onClick={async () => {
                    await saveContact(me.uid, u);
                    await handleStartDirectChat(u);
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
                    Message
                  </span>
                </button>
              ))}
          </ListSection>
        )}
      </div>
    </div>
  );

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
        {rooms.length === 0 ? (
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
                    await seedStarterRoomsAndEvents(me);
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
                  setActiveRoomId(room.id);
                  setActiveScreen(room.kind === 'watch' ? 'watch' : 'live');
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
          onBack={() => setActiveScreen('chats')}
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
      {events.length === 0 ? (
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
                    await toggleEventRsvpDb(ev.id, me, isGoing);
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
          onBack={() => setActiveScreen('chats')}
          backLabel="Back"
          hideBackOnDesktop
          actions={
            unreadAlerts > 0 ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={() =>
                  markAllAlertsReadDb(
                    me.uid,
                    alerts.filter((a) => !a.read).map((a) => a.id)
                  )
                }
              >
                Mark all read
              </Button>
            ) : undefined
          }
        />
      }
    >
      {alerts.length === 0 ? (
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
                await markAlertReadDb(me.uid, a.id);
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
          me={me}
          peerPublicKeyJwk={activePeerKey}
          soundEnabled={settings.soundsAndMotion}
          readReceiptsEnabled={settings.readReceipts}
          onBack={() => setActiveScreen('chats')}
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
          onBack={() => setActiveScreen('chat')}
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
          onBack={() => setActiveScreen('chats')}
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
          onBack={() => setActiveScreen('rooms')}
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
            onBack={() => setLiveGameSessionId(null)}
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
          onUpdateUser={async (patch) => {
            setMe((prev) =>
              prev
                ? {
                    ...prev,
                    ...patch,
                    ...(patch.username ? { usernameLower: patch.username.toLowerCase() } : {}),
                  }
                : prev
            );
            await updatePublicProfileDb(me.uid, patch);
          }}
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
          onBack={() => setActiveScreen('chats')}
          onUpdateSettings={async (patch) => {
            setSettings((prev) => ({ ...prev, ...patch }));
            await updatePrivateSettingsDb(me.uid, patch);
          }}
          onToggleBlock={async (contactId) => {
            const target = contacts.find((c) => c.contactUid === contactId);
            if (!target) return;
            await toggleBlockContactDb(me.uid, contactId, !target.blocked);
          }}
          onLogout={async () => {
            await signOutFirebase();
            setActiveScreen('chats');
          }}
          onDeleteAccount={async () => {
            await deleteUserAccountData(me.uid);
            setActiveScreen('chats');
          }}
        />
      );
    }
    return renderChatsPanel();
  };

  return (
    <div className="ambient-canvas flex h-full w-full flex-col overflow-hidden">
      {/* Subtle offline / email verification top strip */}
      {showBanner && (
        <div
          role="status"
          className="flex shrink-0 items-center justify-center gap-3 border-b border-[var(--separator)] bg-[var(--warning-soft)] px-4 py-1.5 text-[12.5px] font-medium text-[var(--warning)]"
        >
          {!online ? (
            <span>Offline — viewing cached conversations</span>
          ) : (
            <>
              <span>Verify your email address to secure your account.</span>
              <button
                type="button"
                onClick={async () => {
                  await resendVerificationEmail();
                  setVerifySent(true);
                }}
                className="font-semibold underline underline-offset-2 cursor-pointer"
              >
                {verifySent ? 'Verification sent' : 'Resend link'}
              </button>
            </>
          )}
        </div>
      )}

      {/* Mobile Layout with safe-area space for floating dock */}
      <main
        className={`relative flex min-h-0 flex-1 flex-col lg:hidden ${
          isMobileSubView ? 'pb-0' : 'pb-[max(84px,calc(72px+env(safe-area-inset-bottom)))]'
        }`}
      >
        <div className="min-h-0 flex-1">{renderDetailContent(false)}</div>
        {!isMobileSubView && <BottomNav activeTab={activeTab} onSelectTab={handleSelectTab} />}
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
                onUpdateUser={async (patch) => {
                  setMe((prev) => (prev ? { ...prev, ...patch } : prev));
                  await updatePublicProfileDb(me.uid, patch);
                }}
              />
            )
            : renderChatsPanel()}
        </section>

        <main aria-label="Workspace detail" className="flex h-full min-w-0 flex-1 flex-col overflow-hidden">
          {['chats', 'contacts'].includes(activeScreen) && activeChat ? (
            <LiveConversation
              chat={activeChat}
              me={me}
              peerPublicKeyJwk={activePeerKey}
              soundEnabled={settings.soundsAndMotion}
              readReceiptsEnabled={settings.readReceipts}
              onBack={() => setActiveScreen('chats')}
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
              onBack={() => setActiveScreen('chats')}
              onUpdateSettings={async (patch) => {
                setSettings((prev) => ({ ...prev, ...patch }));
                await updatePrivateSettingsDb(me.uid, patch);
              }}
              onToggleBlock={async (contactId) => {
                const target = contacts.find((c) => c.contactUid === contactId);
                if (!target) return;
                await toggleBlockContactDb(me.uid, contactId, !target.blocked);
              }}
              onLogout={() => signOutFirebase()}
              onDeleteAccount={() => deleteUserAccountData(me.uid)}
            />
          ) : activeScreen === 'rooms' && activeRoom ? (
            <LiveRoomStage
              room={activeRoom}
              me={me}
              soundEnabled={settings.soundsAndMotion}
              onBack={() => setActiveScreen('rooms')}
            />
          ) : (
            renderDetailContent(true)
          )}
        </main>
      </div>

      {/* Accessible Focus-Managed Dialogs */}
      <Dialog
        open={newChatOpen}
        title="New conversation"
        description="Start a new group chat or message someone from the directory."
        onClose={() => setNewChatOpen(false)}
      >
        <form onSubmit={handleCreateGroupSubmit} className="flex items-end gap-2">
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
        </form>
        {modalError && <Alert tone="danger">{modalError}</Alert>}
        <div className="h-px bg-[var(--separator)]" />
        <div className="soft-scroll flex max-h-[260px] flex-col gap-1 overflow-y-auto">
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
              No other registered users yet. Create a group above to get started.
            </div>
          )}
        </div>
      </Dialog>

      <Dialog
        open={addFriendOpen}
        title="Add contact"
        description="Find a friend by their unique username handle."
        onClose={() => setAddFriendOpen(false)}
      >
        <form onSubmit={handleAddFriendSubmit} className="flex flex-col gap-4">
          <TextField
            id="friend-handle"
            label="Username"
            mono
            required
            placeholder="@username"
            value={friendHandleInput}
            onChange={(e) => setFriendHandleInput(e.target.value)}
          />
          {modalError && <Alert tone="danger">{modalError}</Alert>}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setAddFriendOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary">
              Add contact
            </Button>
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
            const id = await createRoomDb(me, roomTitleInput.trim(), roomKindInput);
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
            await createEventDb(me, evTitle.trim(), evSchedule.trim(), evLocation.trim());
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
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <CampusChatApp />
    </ErrorBoundary>
  );
}
