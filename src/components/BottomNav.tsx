import {
  Bell,
  Calendar,
  Gamepad2,
  MessageSquare,
  Moon,
  Radio,
  Search,
  Settings,
  Sun,
  User,
  Users,
  type LucideIcon,
} from 'lucide-react';
import type { MainTab, ScreenId, UserProfile } from '../types';
import { computeSlidingThumbOffset } from '../utils/liquid';
import { PWAInstallButton } from './PWAInstallButton';
import { Avatar } from './ui';

interface BottomNavProps {
  activeTab: MainTab;
  onSelectTab: (tab: MainTab) => void;
}

const NAV_ITEMS: Array<{ id: MainTab; label: string; Icon: LucideIcon }> = [
  { id: 'chats', label: 'Chats', Icon: MessageSquare },
  { id: 'contacts', label: 'Contacts', Icon: Users },
  { id: 'games', label: 'Games', Icon: Gamepad2 },
  { id: 'rooms', label: 'Rooms', Icon: Radio },
  { id: 'profile', label: 'Profile', Icon: User },
];

/**
 * Mobile floating Liquid Glass capsule dock with spring-animated sliding active pill.
 */
export function BottomNav({ activeTab, onSelectTab }: BottomNavProps) {
  const activeIdx = Math.max(
    0,
    NAV_ITEMS.findIndex((item) => item.id === activeTab)
  );
  const offsetPct = computeSlidingThumbOffset(activeIdx, NAV_ITEMS.length);

  return (
    <>
      <div className="fixed bottom-[max(82px,calc(env(safe-area-inset-bottom)+78px))] end-4 z-30 lg:hidden">
        <PWAInstallButton compact />
      </div>
      <nav
        aria-label="Main navigation"
        className="glass-floating fixed start-[max(10px,env(safe-area-inset-left))] end-[max(10px,env(safe-area-inset-right))] bottom-[max(10px,env(safe-area-inset-bottom))] z-30 mx-auto h-[62px] max-w-[440px] rounded-full p-1 lg:hidden"
      >
        <div className="relative grid h-full w-full grid-cols-5">
        {/* Sliding Liquid Glass active lens */}
        <span
          aria-hidden="true"
          className="nav-sliding-pill pointer-events-none absolute top-0 bottom-0 left-0 rounded-full"
          style={{
            width: `${100 / NAV_ITEMS.length}%`,
            transform: `translate3d(${offsetPct}%, 0, 0)`,
          }}
        />
        {NAV_ITEMS.map(({ id, label, Icon }) => {
          const isActive = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelectTab(id)}
              aria-current={isActive ? 'page' : undefined}
              className={`relative z-10 flex min-h-[48px] min-w-0 flex-col items-center justify-center gap-0.5 rounded-full px-0.5 text-[clamp(9.5px,2.8vw,11px)] font-medium transition-all duration-200 cursor-pointer active:scale-95 ${
                isActive
                  ? 'nav-item-active'
                  : 'text-[var(--label-secondary)] hover:text-[var(--label)]'
              }`}
            >
              <Icon
                className={`h-[18px] w-[18px] shrink-0 transition-transform duration-300 ease-[var(--ease-spring)] sm:h-[19px] sm:w-[19px] ${
                  isActive ? '-translate-y-[1px] scale-110' : ''
                }`}
                strokeWidth={isActive ? 2.25 : 1.75}
                aria-hidden="true"
              />
              <span className="max-w-full truncate px-0.5 leading-none">{label}</span>
            </button>
          );
        })}
        </div>
      </nav>
    </>
  );
}

interface DesktopSidebarProps {
  activeTab: MainTab;
  activeScreen: ScreenId;
  unreadAlerts: number;
  isDark: boolean;
  user: UserProfile;
  onSelectTab: (tab: MainTab) => void;
  onNavigate: (screen: ScreenId) => void;
  onToggleTheme: () => void;
}

const SECONDARY_ITEMS: Array<{ id: ScreenId; label: string; Icon: LucideIcon }> = [
  { id: 'search', label: 'Search', Icon: Search },
  { id: 'events', label: 'Events', Icon: Calendar },
  { id: 'alerts', label: 'Alerts', Icon: Bell },
  { id: 'settings', label: 'Settings', Icon: Settings },
];

/**
 * Desktop Liquid Glass navigation rail with spring-animated sliding indicators.
 */
export function DesktopSidebar({
  activeTab,
  activeScreen,
  unreadAlerts,
  isDark,
  user,
  onSelectTab,
  onNavigate,
  onToggleTheme,
}: DesktopSidebarProps) {
  const inSecondary = ['events', 'alerts', 'settings', 'search'].includes(activeScreen);
  const primaryActiveIdx = NAV_ITEMS.findIndex((i) => i.id === activeTab);
  const secondaryActiveIdx = SECONDARY_ITEMS.findIndex((i) => i.id === activeScreen);

  return (
    <aside className="glass-bar hidden w-[238px] shrink-0 flex-col border-e p-3 lg:flex">
      {/* Brand identity */}
      <button
        type="button"
        onClick={() => onSelectTab('chats')}
        className="mb-4 flex items-center gap-2.5 rounded-[var(--radius-sm)] px-2 py-1.5 text-start transition-all duration-200 hover:bg-[var(--fill-hover)] active:scale-[0.98] cursor-pointer"
      >
        <Avatar glyph="C" size="sm" variant="solid" shape="rounded" />
        <div className="min-w-0">
          <div className="truncate text-[14.5px] font-bold tracking-[-0.02em] text-[var(--label)]">
            Campus Chat
          </div>
          <div className="truncate font-mono-tabular text-[11.5px] text-[var(--label-secondary)]">
            @{user.username}
          </div>
        </div>
      </button>

      {/* Primary navigation with sliding vertical pill */}
      <div className="px-2.5 pb-1.5 text-[11px] font-semibold tracking-[0.04em] uppercase text-[var(--label-tertiary)]">
        Workspace
      </div>
      <nav aria-label="Main navigation" className="relative flex flex-col gap-0.5">
        {!inSecondary && primaryActiveIdx >= 0 && (
          <span
            aria-hidden="true"
            className="nav-sliding-pill pointer-events-none absolute left-0 right-0 h-9 rounded-[var(--radius-sm)]"
            style={{
              transform: `translate3d(0, ${primaryActiveIdx * 38}px, 0)`,
            }}
          />
        )}
        {NAV_ITEMS.map(({ id, label, Icon }) => {
          const isActive = activeTab === id && !inSecondary;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelectTab(id)}
              aria-current={isActive ? 'page' : undefined}
              className={`relative z-10 flex h-9 w-full items-center gap-2.5 rounded-[var(--radius-sm)] px-2.5 text-[13.5px] font-medium transition-all duration-200 whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.98] ${
                isActive
                  ? 'nav-item-active'
                  : 'text-[var(--label-secondary)] hover:bg-[var(--fill-hover)] hover:text-[var(--label)]'
              }`}
            >
              <Icon
                className={`h-4 w-4 shrink-0 transition-transform duration-300 ${
                  isActive ? 'scale-110' : ''
                }`}
                strokeWidth={isActive ? 2.2 : 1.75}
                aria-hidden="true"
              />
              <span>{label}</span>
            </button>
          );
        })}
      </nav>

      {/* Secondary navigation with sliding vertical pill */}
      <div className="mt-5 px-2.5 pb-1.5 text-[11px] font-semibold tracking-[0.04em] uppercase text-[var(--label-tertiary)]">
        Directory
      </div>
      <nav aria-label="Secondary navigation" className="relative flex flex-col gap-0.5">
        {inSecondary && secondaryActiveIdx >= 0 && (
          <span
            aria-hidden="true"
            className="nav-sliding-pill pointer-events-none absolute left-0 right-0 h-9 rounded-[var(--radius-sm)]"
            style={{
              transform: `translate3d(0, ${secondaryActiveIdx * 38}px, 0)`,
            }}
          />
        )}
        {SECONDARY_ITEMS.map(({ id, label, Icon }) => {
          const isActive = activeScreen === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onNavigate(id)}
              aria-current={isActive ? 'page' : undefined}
              className={`relative z-10 flex h-9 w-full items-center gap-2.5 rounded-[var(--radius-sm)] px-2.5 text-[13.5px] font-medium transition-all duration-200 whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.98] ${
                isActive
                  ? 'nav-item-active'
                  : 'text-[var(--label-secondary)] hover:bg-[var(--fill-hover)] hover:text-[var(--label)]'
              }`}
            >
              <Icon
                className={`h-4 w-4 shrink-0 transition-transform duration-300 ${
                  isActive ? 'scale-110' : ''
                }`}
                strokeWidth={isActive ? 2.2 : 1.75}
                aria-hidden="true"
              />
              <span className="flex-1 text-start">{label}</span>
              {id === 'alerts' && unreadAlerts > 0 && (
                <span className="font-mono-tabular text-[12px] font-semibold text-[var(--accent-text)]">
                  {unreadAlerts}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Footer appearance & user */}
      <div className="mt-auto flex flex-col gap-1 border-t border-[var(--separator)] pt-3">
        <div className="px-0.5 empty:hidden">
          <PWAInstallButton compact fullWidth />
        </div>
        <button
          type="button"
          onClick={onToggleTheme}
          className="flex h-9 w-full items-center gap-2.5 rounded-[var(--radius-sm)] px-2.5 text-[13px] font-medium text-[var(--label-secondary)] transition-all duration-200 hover:bg-[var(--fill-hover)] hover:text-[var(--label)] active:scale-[0.98] cursor-pointer"
        >
          {isDark ? (
            <Sun className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          ) : (
            <Moon className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          )}
          <span>{isDark ? 'Light appearance' : 'Dark appearance'}</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectTab('profile')}
          className="flex w-full items-center gap-2.5 rounded-[var(--radius-sm)] px-2 py-2 text-start transition-all duration-200 hover:bg-[var(--fill-hover)] active:scale-[0.98] cursor-pointer"
        >
          <Avatar glyph={user.avatarGlyph} size="sm" />
          <div className="min-w-0 flex-1">
            <div className="truncate text-[13px] font-semibold text-[var(--label)]">{user.name}</div>
            <div className="truncate text-[11.5px] text-[var(--label-secondary)]">{user.status}</div>
          </div>
        </button>
      </div>
    </aside>
  );
}
