// Pure helpers for Liquid Glass mood lighting, sliding nav geometry, reactions, and username suggestions

export type MoodId = 'aurora' | 'sunset' | 'forest' | 'midnight' | 'frost';

export interface MoodPreset {
  id: MoodId;
  label: string;
  description: string;
  lightBg: string;
  darkBg: string;
  orbA: string;
  orbB: string;
  orbC: string;
  glowLight: string;
  glowDark: string;
  swatch: string;
}

export const MOOD_PRESETS: MoodPreset[] = [
  {
    id: 'aurora',
    label: 'Aurora',
    description: 'Cool sapphire & aqua shimmer',
    lightBg: '#eef4ff',
    darkBg: '#060a14',
    orbA: 'rgba(0, 122, 255, 0.34)',
    orbB: 'rgba(90, 200, 250, 0.28)',
    orbC: 'rgba(88, 86, 214, 0.24)',
    glowLight: 'rgba(0, 122, 255, 0.28)',
    glowDark: 'rgba(64, 156, 255, 0.42)',
    swatch: 'linear-gradient(135deg, #007aff, #5ac8fa)',
  },
  {
    id: 'sunset',
    label: 'Sunset',
    description: 'Warm coral & amber dusk',
    lightBg: '#fff3ee',
    darkBg: '#12080a',
    orbA: 'rgba(255, 107, 107, 0.30)',
    orbB: 'rgba(255, 179, 71, 0.26)',
    orbC: 'rgba(191, 90, 242, 0.20)',
    glowLight: 'rgba(235, 90, 70, 0.24)',
    glowDark: 'rgba(255, 120, 90, 0.40)',
    swatch: 'linear-gradient(135deg, #ff6b6b, #ffb347)',
  },
  {
    id: 'forest',
    label: 'Forest',
    description: 'Calm mint & emerald mist',
    lightBg: '#eef8f3',
    darkBg: '#06110c',
    orbA: 'rgba(48, 209, 88, 0.26)',
    orbB: 'rgba(100, 210, 255, 0.24)',
    orbC: 'rgba(0, 199, 190, 0.22)',
    glowLight: 'rgba(27, 145, 76, 0.24)',
    glowDark: 'rgba(48, 209, 88, 0.38)',
    swatch: 'linear-gradient(135deg, #30d158, #00c7be)',
  },
  {
    id: 'midnight',
    label: 'Midnight',
    description: 'Deep indigo & violet prism',
    lightBg: '#f3f1ff',
    darkBg: '#070612',
    orbA: 'rgba(94, 92, 230, 0.32)',
    orbB: 'rgba(191, 90, 242, 0.26)',
    orbC: 'rgba(10, 132, 255, 0.22)',
    glowLight: 'rgba(94, 92, 230, 0.26)',
    glowDark: 'rgba(125, 122, 255, 0.44)',
    swatch: 'linear-gradient(135deg, #5e5ce6, #bf5af2)',
  },
  {
    id: 'frost',
    label: 'Frost',
    description: 'Minimal silver-ice optics',
    lightBg: '#f2f2f7',
    darkBg: '#09090b',
    orbA: 'rgba(142, 142, 147, 0.22)',
    orbB: 'rgba(174, 174, 178, 0.20)',
    orbC: 'rgba(10, 132, 255, 0.14)',
    glowLight: 'rgba(100, 100, 110, 0.22)',
    glowDark: 'rgba(200, 200, 215, 0.28)',
    swatch: 'linear-gradient(135deg, #8e8e93, #d1d1d6)',
  },
];

export function getMoodPreset(id: string | null | undefined): MoodPreset {
  return MOOD_PRESETS.find((m) => m.id === id) ?? MOOD_PRESETS[0];
}

export function isMoodId(value: unknown): value is MoodId {
  return MOOD_PRESETS.some((m) => m.id === value);
}

/**
 * Computes percentage translateX for a sliding active thumb inside an N-slot equal-width track.
 * Handles RTL cleanly by flipping the sign.
 */
export function computeSlidingThumbOffset(
  activeIndex: number,
  totalCount: number,
  isRtl = false
): number {
  if (totalCount <= 0) return 0;
  const clamped = Math.max(0, Math.min(activeIndex, totalCount - 1));
  return isRtl ? -clamped * 100 : clamped * 100;
}

export type ReactionMap = Record<string, Record<string, string[]>>; // msgId -> emoji -> uids[]

/**
 * Toggles a user's emoji reaction on a message without mutating the input map.
 */
export function toggleMessageReaction(
  map: ReactionMap,
  messageId: string,
  emoji: string,
  uid: string
): ReactionMap {
  const existingMsg = map[messageId] ? { ...map[messageId] } : {};
  const existingUsers = existingMsg[emoji] ? [...existingMsg[emoji]] : [];
  const idx = existingUsers.indexOf(uid);
  if (idx >= 0) {
    existingUsers.splice(idx, 1);
  } else {
    existingUsers.push(uid);
  }
  if (existingUsers.length === 0) {
    delete existingMsg[emoji];
  } else {
    existingMsg[emoji] = existingUsers;
  }
  const next: ReactionMap = { ...map };
  if (Object.keys(existingMsg).length === 0) {
    delete next[messageId];
  } else {
    next[messageId] = existingMsg;
  }
  return next;
}

/**
 * Returns sorted reaction summaries for rendering compact reaction pills under a message bubble.
 */
export function summarizeReactions(
  msgReactions: Record<string, string[]> | undefined,
  currentUid: string
): Array<{ emoji: string; count: number; reactedByMe: boolean }> {
  if (!msgReactions) return [];
  return Object.entries(msgReactions)
    .filter(([, uids]) => uids.length > 0)
    .map(([emoji, uids]) => ({
      emoji,
      count: uids.length,
      reactedByMe: uids.includes(currentUid),
    }))
    .sort((a, b) => b.count - a.count);
}

/**
 * Generates deterministic, valid @username suggestions from a seed handle or display name.
 */
export function buildUsernameSuggestions(seed: string): string[] {
  const base = seed
    .trim()
    .replace(/^@+/, '')
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '')
    .slice(0, 12);
  const root = base.length >= 3 ? base : 'campus';
  return Array.from(new Set([root, `${root}_dev`, `${root}_live`, `${root}_26`]))
    .map((s) => s.slice(0, 20))
    .filter((s) => s.length >= 3);
}

/**
 * Deterministic waveform bar heights (0.2..1.0) for a voice note bubble so each clip looks distinct.
 */
export function generateWaveformBars(seedKey: string, count = 18): number[] {
  let hash = 2166136261;
  for (let i = 0; i < seedKey.length; i++) {
    hash ^= seedKey.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const bars: number[] = [];
  for (let i = 0; i < count; i++) {
    hash ^= i * 31;
    hash = Math.imul(hash, 16777619);
    const norm = ((hash >>> 0) % 100) / 100;
    bars.push(Number((0.24 + norm * 0.76).toFixed(2)));
  }
  return bars;
}
