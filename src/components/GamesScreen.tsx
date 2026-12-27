import { useState, type FormEvent } from 'react';
import {
  CircleDot,
  Crown,
  Grid3X3,
  HelpCircle,
  RotateCcw,
  Sparkles,
  Type,
  type LucideIcon,
} from 'lucide-react';
import { GAME_TILES } from '../data/seed';
import type { GameId } from '../types';
import {
  C4_COLS,
  checkC4Winner,
  checkTttWinner,
  createC4Board,
  dropC4Disc,
  pickTttBotMove,
  type C4Cell,
  type TttCell,
} from '../utils/logic';
import { Alert, Button, PageHeader, TextField } from './ui';

interface GamesScreenProps {
  activeGame: GameId | null;
  onSelectGame: (game: GameId | null) => void;
}

const GAME_ICON_MAP: Record<GameId, LucideIcon> = {
  tictactoe: Grid3X3,
  chess: Crown,
  checkers: CircleDot,
  connect4: Sparkles,
  trivia: HelpCircle,
  wordrush: Type,
};

const TRIVIA_QUESTIONS = [
  {
    q: 'Which campus room hosts Hack night on Fri 8 Jan?',
    options: ['Lab 2', 'Auditorium', 'Studio 204'],
    answer: 0,
  },
  {
    q: 'Who is hosting Saturday Movie night?',
    options: ['Ravi', 'Meera', 'Sam'],
    answer: 1,
  },
  {
    q: 'What time does Design Club review posters on Thursday?',
    options: ['3 pm', '5 pm', '7 pm'],
    answer: 1,
  },
];

const WORD_PUZZLES = [
  { scrambled: 'SUCAPM', answer: 'CAMPUS', hint: 'Where we all study together' },
  { scrambled: 'RYARLIB', answer: 'LIBRARY', hint: 'Quiet spot for finals prep' },
  { scrambled: 'RETOPS', answer: 'POSTER', hint: 'Design Club review item' },
];

const CHESS_MOVES = [
  { move: 'Nf3+', note: 'Check — strong knight fork threat.' },
  { move: 'Qh5', note: 'Direct pressure targeting f7.' },
  { move: 'Bc4', note: 'Active center development.' },
];

function TicTacToeGame({ onBack }: { onBack: () => void }) {
  const [board, setBoard] = useState<TttCell[]>(Array(9).fill(null));
  const result = checkTttWinner(board);

  const handleCell = (index: number) => {
    if (board[index] || result.winner) return;
    const next = [...board];
    next[index] = 'X';
    const afterPlayer = checkTttWinner(next);
    if (afterPlayer.winner) {
      setBoard(next);
      return;
    }
    const botIdx = pickTttBotMove(next, 'O');
    if (botIdx >= 0) next[botIdx] = 'O';
    setBoard(next);
  };

  const subtitle =
    result.winner === 'X'
      ? 'You won this round'
      : result.winner === 'O'
      ? 'Bot took this round'
      : result.winner === 'draw'
      ? 'Draw — rematch anytime'
      : 'You play X · Tap any square';

  return (
    <div className="content-canvas flex h-full flex-col">
      <PageHeader
        title="Tic-tac-toe"
        subtitle={subtitle}
        onBack={onBack}
        backLabel="Back to games"
        actions={
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setBoard(Array(9).fill(null))}
            leadingIcon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
          >
            Reset
          </Button>
        }
      />
      <div className="flex flex-1 items-center justify-center p-6">
        <div className="content-inset-group grid w-full max-w-[300px] grid-cols-3 gap-2 !rounded-[18px] p-3">
          {board.map((cell, idx) => {
            const isWin = result.line.includes(idx);
            return (
              <button
                key={idx}
                type="button"
                aria-label={`Cell ${idx + 1} ${cell ?? 'empty'}`}
                onClick={() => handleCell(idx)}
                className={`grid aspect-square place-items-center rounded-[12px] border text-[32px] font-bold transition-colors cursor-pointer ${
                  isWin
                    ? 'border-transparent bg-[var(--accent-fill)] text-[var(--accent-ink)]'
                    : 'border-[var(--separator)] bg-[var(--background-secondary)] text-[var(--label)] hover:bg-[var(--fill-hover)]'
                }`}
              >
                {cell}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function ConnectFourGame({ onBack }: { onBack: () => void }) {
  const [board, setBoard] = useState<C4Cell[][]>(() => createC4Board());
  const [turn, setTurn] = useState<'R' | 'Y'>('R');
  const winner = checkC4Winner(board);

  const handleDrop = (col: number) => {
    if (winner) return;
    const res = dropC4Disc(board, col, turn);
    if (!res) return;
    setBoard(res.board);
    setTurn(turn === 'R' ? 'Y' : 'R');
  };

  const subtitle =
    winner === 'R'
      ? 'Player 1 wins'
      : winner === 'Y'
      ? 'Player 2 wins'
      : winner === 'draw'
      ? 'Board full — draw'
      : turn === 'R'
      ? 'Player 1 (Accent) · Choose a column'
      : 'Player 2 (Amber) · Choose a column';

  return (
    <div className="content-canvas flex h-full flex-col">
      <PageHeader
        title="Connect Four"
        subtitle={subtitle}
        onBack={onBack}
        backLabel="Back to games"
        actions={
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              setBoard(createC4Board());
              setTurn('R');
            }}
            leadingIcon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
          >
            Reset
          </Button>
        }
      />
      <div className="flex flex-1 items-center justify-center p-6">
        <div className="content-inset-group grid w-full max-w-[356px] grid-cols-7 gap-1.5 !rounded-[18px] p-3">
          {Array.from({ length: C4_COLS }).map((_, c) => (
            <button
              key={`col-${c}`}
              type="button"
              aria-label={`Drop in column ${c + 1}`}
              onClick={() => handleDrop(c)}
              className="btn-plain grid h-8 place-items-center rounded-[8px] text-[13px] font-semibold cursor-pointer"
            >
              ↓
            </button>
          ))}
          {board.flatMap((row, r) =>
            row.map((cell, c) => (
              <button
                key={`${r}-${c}`}
                type="button"
                aria-label={`Row ${r + 1} Col ${c + 1} ${cell ?? 'empty'}`}
                onClick={() => handleDrop(c)}
                className={`aspect-square rounded-full border transition-colors cursor-pointer ${
                  cell === 'R'
                    ? 'border-transparent bg-[var(--accent-fill)]'
                    : cell === 'Y'
                    ? 'border-transparent bg-[var(--game-piece-alt)]'
                    : 'border-[var(--separator)] bg-[var(--background-secondary)]'
                }`}
              />
            ))
          )}
        </div>
      </div>
    </div>
  );
}

function ChessTurnGame({ onBack }: { onBack: () => void }) {
  const [played, setPlayed] = useState<string | null>(null);
  return (
    <div className="content-canvas flex h-full flex-col">
      <PageHeader
        title="Chess puzzle"
        subtitle={played ? `Selected move: ${played}` : 'Choose your next move'}
        onBack={onBack}
        backLabel="Back to games"
        actions={
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setPlayed(null)}
            leadingIcon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
          >
            Reset
          </Button>
        }
      />
      <div className="soft-scroll flex flex-1 flex-col items-center justify-center gap-5 overflow-y-auto p-6">
        <div className="content-inset-group w-full max-w-[272px] !rounded-[18px] p-4">
          <div className="mx-auto grid w-full max-w-[240px] grid-cols-4 overflow-hidden rounded-[10px] border border-[var(--separator)]">
            {['♜', '', '♛', '♚', '', '♟', '', '♟', '♙', '♘', '', '♙', '♖', '', '♕', '♔'].map((piece, idx) => {
              const row = Math.floor(idx / 4);
              const col = idx % 4;
              const dark = (row + col) % 2 === 1;
              return (
                <div
                  key={idx}
                  className={`grid aspect-square place-items-center text-[clamp(20px,6vw,26px)] ${
                    dark ? 'bg-[var(--accent-soft)]' : 'bg-[var(--background-elevated)]'
                  }`}
                >
                  {piece}
                </div>
              );
            })}
          </div>
        </div>

        <div className="flex w-full max-w-[340px] flex-col gap-2">
          {CHESS_MOVES.map((m) => (
            <Button
              key={m.move}
              fullWidth
              variant={played === m.move ? 'primary' : 'secondary'}
              onClick={() => setPlayed(m.move)}
              className="!h-11 !justify-between !overflow-hidden"
            >
              <span className="shrink-0 font-mono-tabular font-semibold">{m.move}</span>
              <span
                className={`min-w-0 flex-1 truncate ps-3 text-end text-[12.5px] font-normal ${
                  played === m.move ? 'opacity-90' : 'text-[var(--label-secondary)]'
                }`}
              >
                {m.note}
              </span>
            </Button>
          ))}
        </div>
      </div>
    </div>
  );
}

function TriviaGame({ onBack }: { onBack: () => void }) {
  const [step, setStep] = useState(0);
  const [score, setScore] = useState(0);
  const [done, setDone] = useState(false);

  const current = TRIVIA_QUESTIONS[step];

  const handleAnswer = (idx: number) => {
    const nextScore = idx === current.answer ? score + 1 : score;
    setScore(nextScore);
    if (step + 1 < TRIVIA_QUESTIONS.length) {
      setStep(step + 1);
    } else {
      setDone(true);
    }
  };

  return (
    <div className="content-canvas flex h-full flex-col">
      <PageHeader
        title="Campus trivia"
        subtitle={done ? 'Quiz complete' : `Question ${step + 1} of ${TRIVIA_QUESTIONS.length}`}
        onBack={onBack}
        backLabel="Back to games"
      />
      <div className="flex flex-1 items-center justify-center p-6">
        {done ? (
          <div className="content-grouped-card flex w-full max-w-[340px] flex-col items-center gap-4 p-6 text-center">
            <div className="font-mono-tabular text-[36px] font-bold text-[var(--label)]">
              {score} / {TRIVIA_QUESTIONS.length}
            </div>
            <p className="m-0 text-[14px] text-[var(--label-secondary)]">Nice campus knowledge.</p>
            <Button
              variant="primary"
              fullWidth
              onClick={() => {
                setStep(0);
                setScore(0);
                setDone(false);
              }}
            >
              Play again
            </Button>
          </div>
        ) : (
          <div className="content-grouped-card flex w-full max-w-[380px] flex-col gap-4 p-6">
            <h3 className="m-0 text-[17px] leading-snug font-semibold text-[var(--label)]">
              {current.q}
            </h3>
            <div className="flex flex-col gap-2">
              {current.options.map((opt, idx) => (
                <Button
                  key={opt}
                  variant="secondary"
                  size="lg"
                  fullWidth
                  onClick={() => handleAnswer(idx)}
                  className="!justify-start"
                >
                  {opt}
                </Button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function WordRushGame({ onBack }: { onBack: () => void }) {
  const [idx, setIdx] = useState(0);
  const [guess, setGuess] = useState('');
  const [status, setStatus] = useState<'idle' | 'ok' | 'bad'>('idle');
  const puzzle = WORD_PUZZLES[idx];

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (guess.trim().toUpperCase() === puzzle.answer) {
      setStatus('ok');
    } else {
      setStatus('bad');
    }
  };

  return (
    <div className="content-canvas flex h-full flex-col">
      <PageHeader
        title="Word rush"
        subtitle={puzzle.hint}
        onBack={onBack}
        backLabel="Back to games"
      />
      <div className="flex flex-1 items-center justify-center p-6">
        <form
          onSubmit={handleSubmit}
          className="content-grouped-card flex w-full max-w-[360px] flex-col gap-4 p-6 text-center"
        >
          <div className="font-mono-tabular text-[32px] font-bold tracking-[0.16em] text-[var(--label)]">
            {puzzle.scrambled}
          </div>
          <TextField
            label="Your guess"
            mono
            placeholder="Unscramble word"
            value={guess}
            onChange={(e) => {
              setGuess(e.target.value);
              if (status !== 'idle') setStatus('idle');
            }}
            className="text-center uppercase"
          />
          {status === 'ok' && (
            <Alert tone="success">Correct — {puzzle.answer}.</Alert>
          )}
          {status === 'bad' && (
            <Alert tone="warning">Not quite. Try another guess.</Alert>
          )}
          <div className="flex gap-2">
            <Button type="submit" variant="primary" className="flex-1">
              Check
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                setIdx((idx + 1) % WORD_PUZZLES.length);
                setGuess('');
                setStatus('idle');
              }}
            >
              Next
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}

function CheckersPreviewGame({ onBack }: { onBack: () => void }) {
  const [selected, setSelected] = useState<number | null>(null);
  return (
    <div className="content-canvas flex h-full flex-col">
      <PageHeader
        title="Checkers"
        subtitle="Select a piece to preview opening diagonals"
        onBack={onBack}
        backLabel="Back to games"
      />
      <div className="flex flex-1 items-center justify-center p-6">
        <div className="content-inset-group grid w-full max-w-[300px] grid-cols-4 gap-1.5 !rounded-[18px] p-3">
          {Array.from({ length: 16 }).map((_, i) => {
            const isDark = (Math.floor(i / 4) + (i % 4)) % 2 === 1;
            const hasPiece = i < 4 ? isDark : i >= 12 ? isDark : false;
            return (
              <button
                key={i}
                type="button"
                aria-label={`Square ${i + 1}`}
                onClick={() => setSelected(i)}
                className={`grid aspect-square place-items-center rounded-[10px] border cursor-pointer ${
                  selected === i
                    ? 'border-[var(--accent-text)] ring-2 ring-[var(--focus-ring)]'
                    : isDark
                    ? 'border-transparent bg-[var(--accent-soft)]'
                    : 'border-[var(--separator)] bg-[var(--background-elevated)]'
                }`}
              >
                {hasPiece && (
                  <span
                    className={`h-7 w-7 rounded-full ${
                      i < 4 ? 'bg-[var(--accent-fill)]' : 'bg-[var(--game-piece-rose)]'
                    }`}
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function GamesScreen({ activeGame, onSelectGame }: GamesScreenProps) {
  if (activeGame) {
    return (
      <div className="h-full w-full">
        {activeGame === 'tictactoe' && <TicTacToeGame onBack={() => onSelectGame(null)} />}
        {activeGame === 'connect4' && <ConnectFourGame onBack={() => onSelectGame(null)} />}
        {activeGame === 'chess' && <ChessTurnGame onBack={() => onSelectGame(null)} />}
        {activeGame === 'trivia' && <TriviaGame onBack={() => onSelectGame(null)} />}
        {activeGame === 'wordrush' && <WordRushGame onBack={() => onSelectGame(null)} />}
        {activeGame === 'checkers' && <CheckersPreviewGame onBack={() => onSelectGame(null)} />}
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title="Games"
        actions={
          <span className="font-mono-tabular text-[12px] text-[var(--label-secondary)]">
            {GAME_TILES.length} games
          </span>
        }
      />

      <div className="soft-scroll flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4 sm:p-5">
        {/* Featured quick match */}
        <div className="content-inset-group flex items-center justify-between gap-3 p-4">
          <div className="min-w-0">
            <div className="text-[14.5px] font-semibold text-[var(--label)]">Chess puzzle</div>
            <div className="mt-0.5 text-[12.5px] text-[var(--label-secondary)]">
              Continue your open round
            </div>
          </div>
          <Button variant="primary" size="sm" onClick={() => onSelectGame('chess')}>
            Play
          </Button>
        </div>

        {/* Clean responsive game grid (1-col below 340px, 2-col on standard phones+) */}
        <div className="grid grid-cols-1 gap-2.5 min-[340px]:grid-cols-2">
          {GAME_TILES.map((game) => {
            const Icon = GAME_ICON_MAP[game.id];
            return (
              <button
                key={game.id}
                type="button"
                onClick={() => onSelectGame(game.id)}
                className="content-inset-group flex min-w-0 flex-col items-start gap-2.5 p-3.5 text-start transition-colors hover:bg-[var(--fill-hover)] cursor-pointer"
              >
                <div className="grid h-9 w-9 shrink-0 place-items-center rounded-[10px] bg-[var(--accent-soft)] text-[var(--accent-text)]">
                  <Icon className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
                </div>
                <div className="min-w-0 w-full">
                  <div className="truncate text-[14px] font-semibold text-[var(--label)]">{game.name}</div>
                  <div className="safe-text mt-0.5 text-[12px] leading-snug text-[var(--label-secondary)]">
                    {game.tagline}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
