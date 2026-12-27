import type { AlertItem, CampusEvent, ChatThread, Contact } from '../types';

export type ChatFilter = 'all' | 'groups' | 'unread';

export function validateUsername(raw: string): { valid: boolean; clean: string; error?: string } {
  const clean = raw.trim().replace(/^@+/, '');
  if (clean.length < 3 || clean.length > 20) {
    return { valid: false, clean, error: 'Use 3 to 20 characters.' };
  }
  if (!/^[a-zA-Z0-9_]+$/.test(clean)) {
    return { valid: false, clean, error: 'Only letters, numbers, or underscores.' };
  }
  return { valid: true, clean };
}

export function validateEmail(raw: string): boolean {
  const trimmed = raw.trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
}

export function filterChats(chats: ChatThread[], filter: ChatFilter, query: string): ChatThread[] {
  const q = query.trim().toLowerCase();
  return chats.filter((chat) => {
    if (filter === 'groups' && !chat.isGroup) return false;
    if (filter === 'unread' && !chat.unread) return false;
    if (!q) return true;
    return (
      chat.name.toLowerCase().includes(q) ||
      chat.preview.toLowerCase().includes(q)
    );
  });
}

export function filterContacts(contacts: Contact[], query: string): Contact[] {
  const q = query.trim().replace(/^@+/, '').toLowerCase();
  if (!q) return contacts;
  return contacts.filter(
    (c) =>
      c.name.toLowerCase().includes(q) ||
      c.username.toLowerCase().includes(q) ||
      c.status.toLowerCase().includes(q)
  );
}

export function toggleEventRsvp(events: CampusEvent[], eventId: string): CampusEvent[] {
  return events.map((ev) => {
    if (ev.id !== eventId) return ev;
    const nextGoing = !ev.going;
    return {
      ...ev,
      going: nextGoing,
      attendees: nextGoing ? ev.attendees + 1 : Math.max(0, ev.attendees - 1),
    };
  });
}

export function countUnreadAlerts(alerts: AlertItem[]): number {
  return alerts.filter((a) => !a.read).length;
}

export function markAllAlertsRead(alerts: AlertItem[]): AlertItem[] {
  return alerts.map((a) => ({ ...a, read: true }));
}

export function splitHighlightParts(text: string, query: string): Array<{ text: string; match: boolean }> {
  const q = query.trim();
  if (!q) return [{ text, match: false }];
  const lower = text.toLowerCase();
  const qLower = q.toLowerCase();
  const parts: Array<{ text: string; match: boolean }> = [];
  let cursor = 0;

  while (cursor < text.length) {
    const idx = lower.indexOf(qLower, cursor);
    if (idx === -1) {
      parts.push({ text: text.slice(cursor), match: false });
      break;
    }
    if (idx > cursor) {
      parts.push({ text: text.slice(cursor, idx), match: false });
    }
    parts.push({ text: text.slice(idx, idx + q.length), match: true });
    cursor = idx + q.length;
  }

  return parts;
}

// Tic-tac-toe pure game logic
export type TttCell = 'X' | 'O' | null;

const TTT_LINES: number[][] = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

export function checkTttWinner(board: TttCell[]): { winner: 'X' | 'O' | 'draw' | null; line: number[] } {
  for (const line of TTT_LINES) {
    const [a, b, c] = line;
    if (board[a] && board[a] === board[b] && board[a] === board[c]) {
      return { winner: board[a], line };
    }
  }
  if (board.every((cell) => cell !== null)) {
    return { winner: 'draw', line: [] };
  }
  return { winner: null, line: [] };
}

export function pickTttBotMove(board: TttCell[], bot: 'O' | 'X' = 'O'): number {
  const player: 'O' | 'X' = bot === 'O' ? 'X' : 'O';
  const empty = board.map((v, i) => (v === null ? i : -1)).filter((i) => i >= 0);
  if (empty.length === 0) return -1;

  // Win if possible
  for (const i of empty) {
    const copy = [...board];
    copy[i] = bot;
    if (checkTttWinner(copy).winner === bot) return i;
  }
  // Block player win
  for (const i of empty) {
    const copy = [...board];
    copy[i] = player;
    if (checkTttWinner(copy).winner === player) return i;
  }
  if (empty.includes(4)) return 4;
  const corners = [0, 2, 6, 8].filter((c) => empty.includes(c));
  if (corners.length > 0) return corners[0];
  return empty[0];
}

// Connect Four pure game logic (6 rows x 7 cols)
export const C4_ROWS = 6;
export const C4_COLS = 7;
export type C4Cell = 'R' | 'Y' | null;

export function createC4Board(): C4Cell[][] {
  return Array.from({ length: C4_ROWS }, () => Array<C4Cell>(C4_COLS).fill(null));
}

export function dropC4Disc(board: C4Cell[][], col: number, player: 'R' | 'Y'): { board: C4Cell[][]; row: number } | null {
  if (col < 0 || col >= C4_COLS) return null;
  for (let r = C4_ROWS - 1; r >= 0; r--) {
    if (board[r][col] === null) {
      const next = board.map((rowArr) => [...rowArr]);
      next[r][col] = player;
      return { board: next, row: r };
    }
  }
  return null;
}

export function checkC4Winner(board: C4Cell[][]): 'R' | 'Y' | 'draw' | null {
  const dirs = [
    [0, 1],
    [1, 0],
    [1, 1],
    [1, -1],
  ];
  for (let r = 0; r < C4_ROWS; r++) {
    for (let c = 0; c < C4_COLS; c++) {
      const cell = board[r][c];
      if (!cell) continue;
      for (const [dr, dc] of dirs) {
        let count = 1;
        for (let step = 1; step < 4; step++) {
          const nr = r + dr * step;
          const nc = c + dc * step;
          if (nr < 0 || nr >= C4_ROWS || nc < 0 || nc >= C4_COLS || board[nr][nc] !== cell) break;
          count++;
        }
        if (count === 4) return cell;
      }
    }
  }
  const full = board[0].every((cell) => cell !== null);
  return full ? 'draw' : null;
}

export function formatClockTime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem.toString().padStart(2, '0')}`;
}
