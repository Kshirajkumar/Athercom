import { useEffect, useState } from 'react';
import {
  joinMultiplayerGameDb,
  submitGameMoveDb,
  type DbGameSession,
  type DbUserPublic,
} from '../firebase/service';
import {
  checkC4Winner,
  checkTttWinner,
  dropC4Disc,
  type C4Cell,
  type TttCell,
} from '../utils/logic';
import { playUiSound } from '../utils/feedback';
import { Button, PageHeader } from './ui';

interface LiveMultiplayerGameProps {
  game: DbGameSession;
  me: DbUserPublic;
  soundEnabled: boolean;
  onBack: () => void;
}

export function LiveMultiplayerGame({
  game,
  me,
  soundEnabled,
  onBack,
}: LiveMultiplayerGameProps) {
  const [busy, setBusy] = useState(false);

  const isCreator = game.creatorId === me.uid;
  const isOpponent = game.opponentId === me.uid;
  const isPlayer = isCreator || isOpponent;
  const isMyTurn = game.status === 'active' && game.turnUid === me.uid;

  useEffect(() => {
    if (game.status === 'finished' && game.winnerUid === me.uid) {
      playUiSound('win', soundEnabled);
    }
  }, [game.status, game.winnerUid, me.uid, soundEnabled]);

  const handleJoin = async () => {
    setBusy(true);
    try {
      await joinMultiplayerGameDb(game.id, me);
      playUiSound('tap', soundEnabled);
    } finally {
      setBusy(false);
    }
  };

  if (game.type === 'tictactoe') {
    const board: TttCell[] = game.boardState
      .split(',')
      .slice(0, 9)
      .map((c) => (c === 'X' || c === 'O' ? c : null));
    while (board.length < 9) board.push(null);
    const result = checkTttWinner(board);

    const handleMove = async (idx: number) => {
      if (!isMyTurn || board[idx] || result.winner || busy) return;
      setBusy(true);
      try {
        const mark: 'X' | 'O' = isCreator ? 'X' : 'O';
        const next = [...board];
        next[idx] = mark;
        const outcome = checkTttWinner(next);
        const nextTurn = isCreator ? game.opponentId || game.creatorId : game.creatorId;
        const nextStatus = outcome.winner ? 'finished' : 'active';
        const winnerUid =
          outcome.winner === 'X'
            ? game.creatorId
            : outcome.winner === 'O'
            ? game.opponentId
            : outcome.winner === 'draw'
            ? 'draw'
            : undefined;
        await submitGameMoveDb(game.id, next.map((c) => c || '-').join(','), nextTurn, nextStatus, winnerUid);
        playUiSound('tap', soundEnabled);
      } finally {
        setBusy(false);
      }
    };

    const statusText =
      game.status === 'waiting'
        ? `Waiting for opponent · ${game.creatorName} is X`
        : game.status === 'finished'
        ? game.winnerUid === 'draw'
          ? 'Match ended in a draw'
          : game.winnerUid === me.uid
          ? 'You won this round'
          : 'Opponent won this round'
        : isMyTurn
        ? `Your turn (${isCreator ? 'X' : 'O'})`
        : `Waiting for ${isCreator ? game.opponentName || 'opponent' : game.creatorName}...`;

    return (
      <div className="content-canvas flex h-full flex-col">
        <PageHeader
          title="Live Tic-tac-toe"
          subtitle={statusText}
          onBack={onBack}
          backLabel="Back to games"
        />

        <div className="flex flex-1 flex-col items-center justify-center gap-5 p-6">
          {game.status === 'waiting' && !isCreator && (
            <Button variant="primary" loading={busy} onClick={handleJoin}>
              Join as O
            </Button>
          )}

          <div className="content-inset-group grid w-full max-w-[300px] grid-cols-3 gap-2 !rounded-[18px] p-3">
            {board.map((cell, idx) => (
              <button
                key={idx}
                type="button"
                aria-label={`Square ${idx + 1} ${cell ?? 'empty'}`}
                disabled={!isPlayer || !isMyTurn || Boolean(cell) || game.status !== 'active'}
                onClick={() => handleMove(idx)}
                className={`grid aspect-square place-items-center rounded-[12px] border text-[32px] font-bold transition-colors cursor-pointer disabled:cursor-default ${
                  result.line.includes(idx)
                    ? 'border-transparent bg-[var(--accent-fill)] text-[var(--accent-ink)]'
                    : 'border-[var(--separator)] bg-[var(--background-secondary)] text-[var(--label)] hover:bg-[var(--fill-hover)]'
                }`}
              >
                {cell}
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  const rows = game.boardState.split('|');
  const board: C4Cell[][] = Array.from({ length: 6 }, (_, r) => {
    const rowStr = rows[r] || '-------';
    return Array.from({ length: 7 }, (_, c) => {
      const ch = rowStr[c];
      return ch === 'R' || ch === 'Y' ? ch : null;
    });
  });

  const handleDrop = async (col: number) => {
    if (!isMyTurn || game.status !== 'active' || busy) return;
    const mark: 'R' | 'Y' = isCreator ? 'R' : 'Y';
    const res = dropC4Disc(board, col, mark);
    if (!res) return;
    setBusy(true);
    try {
      const outcome = checkC4Winner(res.board);
      const encoded = res.board.map((r) => r.map((c) => c || '-').join('')).join('|');
      const nextTurn = isCreator ? game.opponentId || game.creatorId : game.creatorId;
      const nextStatus = outcome ? 'finished' : 'active';
      const winnerUid =
        outcome === 'R'
          ? game.creatorId
          : outcome === 'Y'
          ? game.opponentId
          : outcome === 'draw'
          ? 'draw'
          : undefined;
      await submitGameMoveDb(game.id, encoded, nextTurn, nextStatus, winnerUid);
      playUiSound('tap', soundEnabled);
    } finally {
      setBusy(false);
    }
  };

  const c4Status =
    game.status === 'waiting'
      ? `Waiting for opponent · Hosted by ${game.creatorName}`
      : game.status === 'finished'
      ? game.winnerUid === 'draw'
        ? 'Board full — draw'
        : game.winnerUid === me.uid
        ? 'You won this match'
        : 'Opponent won this match'
      : isMyTurn
      ? 'Your turn — choose a column'
      : 'Waiting for opponent move...';

  return (
    <div className="content-canvas flex h-full flex-col">
      <PageHeader
        title="Live Connect Four"
        subtitle={c4Status}
        onBack={onBack}
        backLabel="Back to games"
      />

      <div className="flex flex-1 flex-col items-center justify-center gap-5 p-6">
        {game.status === 'waiting' && !isCreator && (
          <Button variant="primary" loading={busy} onClick={handleJoin}>
            Join match
          </Button>
        )}

        <div className="content-inset-group grid w-full max-w-[356px] grid-cols-7 gap-1.5 !rounded-[18px] p-3">
          {Array.from({ length: 7 }).map((_, c) => (
            <button
              key={c}
              type="button"
              aria-label={`Drop column ${c + 1}`}
              disabled={!isMyTurn || game.status !== 'active'}
              onClick={() => handleDrop(c)}
              className="btn-plain grid h-8 place-items-center rounded-[8px] text-[13px] font-semibold cursor-pointer disabled:opacity-35"
            >
              ↓
            </button>
          ))}
          {board.flatMap((row, r) =>
            row.map((cell, c) => (
              <button
                key={`${r}-${c}`}
                type="button"
                aria-label={`Row ${r + 1} column ${c + 1} ${cell ?? 'empty'}`}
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
