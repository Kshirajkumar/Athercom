export const LUDO_TRACK_LENGTH = 52;
export const LUDO_FINISH_PROGRESS = 57;
export const LUDO_SAFE_TRACK_CELLS = new Set([0, 8, 13, 21, 26, 34, 39, 47]);

export interface LudoState {
  playerCount: 2 | 3 | 4;
  positions: number[][];
  currentPlayer: number;
  lastRoll: number | null;
  winner: number | null;
  consecutiveSixes: number;
}

export interface LudoMoveResult {
  state: LudoState;
  captured: Array<{ player: number; token: number }>;
  message: string;
}

const START_OFFSETS = [0, 13, 26, 39];

export function createLudoState(playerCount: 2 | 3 | 4 = 2): LudoState {
  return {
    playerCount,
    positions: Array.from({ length: playerCount }, () => [-1, -1, -1, -1]),
    currentPlayer: 0,
    lastRoll: null,
    winner: null,
    consecutiveSixes: 0,
  };
}

export function ludoTrackCell(player: number, progress: number): number | null {
  if (!Number.isInteger(player) || player < 0 || player > 3) return null;
  if (!Number.isInteger(progress) || progress < 1 || progress > 51) return null;
  return (START_OFFSETS[player] + progress - 1) % LUDO_TRACK_LENGTH;
}

export function ludoLegalTokens(state: LudoState, roll: number): number[] {
  if (!Number.isInteger(roll) || roll < 1 || roll > 6 || state.winner !== null) return [];
  const tokens = state.positions[state.currentPlayer] ?? [];
  return tokens.flatMap((progress, token) => {
    if (progress === -1) return roll === 6 ? [token] : [];
    return progress + roll <= LUDO_FINISH_PROGRESS ? [token] : [];
  });
}

export function ludoApplyRoll(state: LudoState, roll: number): LudoState {
  if (!Number.isInteger(roll) || roll < 1 || roll > 6) throw new Error('Dice roll must be an integer from 1 to 6.');
  if (state.winner !== null) throw new Error('The game has already finished.');
  const sixes = roll === 6 ? state.consecutiveSixes + 1 : 0;
  if (sixes >= 3) {
    return { ...state, currentPlayer: (state.currentPlayer + 1) % state.playerCount, lastRoll: null, consecutiveSixes: 0 };
  }
  const next = { ...state, lastRoll: roll, consecutiveSixes: sixes };
  if (ludoLegalTokens(next, roll).length === 0) {
    return { ...next, currentPlayer: (state.currentPlayer + 1) % state.playerCount, lastRoll: null, consecutiveSixes: 0 };
  }
  return next;
}

export function ludoApplyMove(state: LudoState, token: number): LudoMoveResult {
  const roll = state.lastRoll;
  if (roll === null) throw new Error('Roll the dice before moving a token.');
  if (!ludoLegalTokens(state, roll).includes(token)) throw new Error('That token cannot make this move.');
  const player = state.currentPlayer;
  const positions = state.positions.map((row) => row.slice());
  const previous = positions[player][token];
  const nextProgress = previous === -1 ? 1 : previous + roll;
  positions[player][token] = nextProgress;
  const captured: Array<{ player: number; token: number }> = [];
  const target = ludoTrackCell(player, nextProgress);
  if (target !== null && !LUDO_SAFE_TRACK_CELLS.has(target)) {
    for (let other = 0; other < state.playerCount; other += 1) {
      if (other === player) continue;
      positions[other].forEach((progress, otherToken) => {
        if (ludoTrackCell(other, progress) === target) {
          positions[other][otherToken] = -1;
          captured.push({ player: other, token: otherToken });
        }
      });
    }
  }
  const won = positions[player].every((progress) => progress === LUDO_FINISH_PROGRESS);
  const keepTurn = roll === 6 || captured.length > 0;
  const nextState: LudoState = {
    ...state,
    positions,
    currentPlayer: won || keepTurn ? player : (player + 1) % state.playerCount,
    lastRoll: null,
    winner: won ? player : null,
    consecutiveSixes: roll === 6 ? state.consecutiveSixes : 0,
  };
  return {
    state: nextState,
    captured,
    message: won ? 'Player wins.' : captured.length ? 'Token captured.' : 'Token moved.',
  };
}
