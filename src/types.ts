export type ScreenId =
  | 'signin'
  | 'username'
  | 'chats'
  | 'chat'
  | 'group'
  | 'contacts'
  | 'search'
  | 'games'
  | 'rooms'
  | 'watch'
  | 'live'
  | 'events'
  | 'alerts'
  | 'profile'
  | 'settings';

export type MainTab = 'chats' | 'contacts' | 'games' | 'rooms' | 'profile';

export type ThemeMode = 'system' | 'light' | 'dark';

export type ThemeColorId = 'indigo' | 'violet' | 'teal' | 'rose' | 'ocean';

export interface ThemeColorPreset {
  id: ThemeColorId;
  label: string;
  fill: string;
  fillHover: string;
  lightText: string;
  darkText: string;
  soft: string;
  darkSoft: string;
}

export interface ChatMessage {
  id: string;
  sender: string;
  initial: string;
  text: string;
  time: string;
  me: boolean;
  inviteGame?: {
    id: GameId;
    title: string;
    subtitle: string;
  };
}

export interface GroupMember {
  name: string;
  initial: string;
  role: 'Owner' | 'Admin' | 'Moderator' | 'Member';
}

export interface ChatThread {
  id: string;
  name: string;
  initial: string;
  preview: string;
  time: string;
  unread: boolean;
  isGroup: boolean;
  status?: string;
  announcement?: {
    title: string;
    summary: string;
    details: string;
  };
  members?: GroupMember[];
  messages: ChatMessage[];
}

export interface Contact {
  id: string;
  name: string;
  initial: string;
  username: string;
  status: string;
  phone?: string;
  blocked?: boolean;
}

export type GameId = 'tictactoe' | 'chess' | 'checkers' | 'connect4' | 'trivia' | 'wordrush' | 'highcard' | 'truthdare' | 'ludo' | 'snakes';

export interface GameTile {
  id: GameId;
  letter: string;
  name: string;
  tagline: string;
}

export interface RoomItem {
  id: string;
  title: string;
  subtitle: string;
  actionLabel: string;
  kind: 'live' | 'watch' | 'lounge';
  peopleCount: number;
  reminded?: boolean;
  host?: string;
}

export interface CampusEvent {
  id: string;
  title: string;
  schedule: string;
  location: string;
  going: boolean;
  attendees: number;
}

export interface AlertItem {
  id: string;
  name: string;
  initial: string;
  text: string;
  time: string;
  read: boolean;
  targetScreen: ScreenId;
  targetChatId?: string;
  targetGameId?: GameId;
}

export interface SearchMediaItem {
  id: string;
  source: string;
  initial: string;
  title: string;
  detail: string;
  time: string;
  category: 'media' | 'files' | 'links';
}

export interface UserProfile {
  name: string;
  username: string;
  mode: string;
  status: string;
  avatarGlyph: string;
  themeColor: ThemeColorId;
  phone?: string;
}

export interface AppSettings {
  theme: ThemeMode;
  showLastSeen: boolean;
  readReceipts: boolean;
  showPreviews: boolean;
  pushEnabled: boolean;
  soundsAndMotion: boolean;
}

export interface AppState {
  authenticated: boolean;
  user: UserProfile;
  settings: AppSettings;
  chats: ChatThread[];
  contacts: Contact[];
  rooms: RoomItem[];
  events: CampusEvent[];
  alerts: AlertItem[];
  watchMessages: ChatMessage[];
  liveMessages: ChatMessage[];
  searchItems: SearchMediaItem[];
  watchPaused: boolean;
}
