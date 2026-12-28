import { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowUp, Check, CircleHelp, Dices, EyeOff, Flag, LoaderCircle, RotateCw, ShieldCheck, Sparkles, Users } from 'lucide-react';
import {
  chooseTruthDare,
  sendChatMessageDb,
  endTruthDare,
  skipTruthDareTurn,
  startTruthDare,
  submitTruthDareAnswer,
  submitTruthDarePrompt,
  subscribeToTruthDare,
  type TruthDareState,
} from '../services/api';
import type { DbChat, DbChatMember, DbUserPublic } from '../services/api';
import { Avatar, Button } from './ui';

interface TruthOrDareGameProps {
  chat: DbChat;
  me: DbUserPublic;
  peerPublicKeyJwk: string | null;
  members: DbChatMember[];
  onClose: () => void;
}

export function TruthOrDareGame({ chat, me, members, peerPublicKeyJwk, onClose }: TruthOrDareGameProps) {
  const [state, setState] = useState<TruthDareState>({ session: null, history: [], currentPrompt: null, currentAnswer: null });
  const [loaded, setLoaded] = useState(false);
  const [selectedPlayers, setSelectedPlayers] = useState<string[]>([]);
  const [order, setOrder] = useState<'clockwise' | 'random'>('clockwise');
  const [prompt, setPrompt] = useState('');
  const [answer, setAnswer] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [showHistory, setShowHistory] = useState(false);

  const orderedMembers = useMemo(() => {
    const byId = new Map(members.map((member) => [member.uid, member]));
    return chat.memberIds.map((id) => byId.get(id)).filter((member): member is DbChatMember => Boolean(member));
  }, [members, chat.memberIds]);

  useEffect(() => {
    setSelectedPlayers((current) => current.length ? current.filter((id) => orderedMembers.some((member) => member.uid === id)) : orderedMembers.map((member) => member.uid));
  }, [orderedMembers]);

  useEffect(() => {
    setLoaded(false);
    const unsubscribe = subscribeToTruthDare(chat.id, (next) => {
      setState(next);
      setLoaded(true);
    });
    return unsubscribe;
  }, [chat.id]);

  const session = state.session;
  const playerOrder = session?.playerOrder ?? [];
  const currentPlayer = orderedMembers.find((member) => member.uid === session?.currentUid);
  const asker = orderedMembers.find((member) => member.uid === session?.askerUid);
  const isCurrentPlayer = session?.currentUid === me.uid;
  const isAsker = session?.askerUid === me.uid;
  const isHost = session?.hostUid === me.uid;
  const playerName = (uid: string) => orderedMembers.find((member) => member.uid === uid)?.name ?? 'Player';

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError('');
    try {
      await action();
      setPrompt('');
      setAnswer('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The game action failed. Please retry.');
    } finally {
      setBusy(false);
    }
  };

  const movePlayer = (uid: string, delta: number) => {
    setSelectedPlayers((current) => {
      const index = current.indexOf(uid);
      const nextIndex = index + delta;
      if (index < 0 || nextIndex < 0 || nextIndex >= current.length) return current;
      const next = [...current];
      [next[index], next[nextIndex]] = [next[nextIndex], next[index]];
      return next;
    });
  };

  const togglePlayer = (uid: string) => {
    setSelectedPlayers((current) => current.includes(uid)
      ? current.length > 2 ? current.filter((id) => id !== uid) : current
      : [...current, uid]);
  };

  return (
    <div className="content-canvas flex h-full min-h-0 flex-col overflow-hidden">
      <header className="flex shrink-0 items-center gap-3 border-b border-[var(--separator)] px-4 py-3 sm:px-5">
        <Button variant="ghost" size="icon" onClick={onClose} aria-label="Back to conversation"><ArrowLeft className="h-5 w-5" /></Button>
        <div className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-violet-500/20 to-fuchsia-500/20 text-violet-600">
          <Sparkles className="h-5 w-5" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[15px] font-bold text-[var(--label)]">Truth or Dare</div>
          <div className="truncate text-[11.5px] text-[var(--label-secondary)]">{chat.name} · Live party game</div>
        </div>
        {session && <span className="rounded-full bg-[var(--accent-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--accent-text)]">Round {session.roundNumber}</span>}
      </header>

      <div className="soft-scroll min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-6">
        {!loaded ? (
          <div className="mx-auto mt-12 flex max-w-sm flex-col items-center gap-3 text-center text-sm text-[var(--label-secondary)]"><LoaderCircle className="h-6 w-6 animate-spin" />Loading game room…</div>
        ) : !session ? (
          <div className="mx-auto flex w-full max-w-xl flex-col gap-5">
            <div className="relative overflow-hidden rounded-[26px] border border-violet-400/20 bg-gradient-to-br from-violet-600/15 via-fuchsia-500/10 to-cyan-500/10 p-5 sm:p-7">
              <div className="absolute -right-10 -top-12 h-40 w-40 rounded-full bg-fuchsia-400/15 blur-3xl" />
              <div className="relative">
                <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-violet-400/20 bg-white/40 px-3 py-1 text-[11px] font-semibold text-violet-700 dark:text-violet-300"><Sparkles className="h-3.5 w-3.5" /> THE GROUP GAME</div>
                <h1 className="text-2xl font-bold tracking-tight text-[var(--label)] sm:text-3xl">One circle. Your turn.</h1>
                <p className="mt-2 max-w-md text-sm leading-relaxed text-[var(--label-secondary)]">Take turns choosing Truth or Dare. The next person in the circle asks the question or sets the challenge.</p>
                <div className="mt-4 flex flex-wrap gap-2 text-[11px] font-medium text-[var(--label-secondary)]"><span className="rounded-full bg-white/50 px-2.5 py-1 dark:bg-black/15">↻ Clockwise turns</span><span className="rounded-full bg-white/50 px-2.5 py-1 dark:bg-black/15">🔒 Private truth answers</span><span className="rounded-full bg-white/50 px-2.5 py-1 dark:bg-black/15">✓ Skip anytime</span></div>
              </div>
            </div>
            <section className="rounded-2xl border border-[var(--separator)] bg-[var(--background-elevated)] p-4">
              <div className="mb-3 flex items-center justify-between"><div className="text-sm font-semibold text-[var(--label)]">Players in this round</div><span className="text-xs text-[var(--label-secondary)]">{selectedPlayers.length} selected</span></div>
              <div className="flex flex-col gap-2">
                {orderedMembers.map((member) => {
                  const selected = selectedPlayers.includes(member.uid);
                  const index = selectedPlayers.indexOf(member.uid);
                  return <div key={member.uid} className="flex items-center gap-2 rounded-xl border border-[var(--separator)] px-2.5 py-2">
                    <input aria-label={`Include ${member.name}`} type="checkbox" checked={selected} onChange={() => togglePlayer(member.uid)} className="h-4 w-4 accent-[var(--accent-text)]" />
                    <Avatar glyph={member.initial} size="sm" />
                    <span className="min-w-0 flex-1 truncate text-sm font-medium text-[var(--label)]">{member.name}{member.uid === me.uid ? ' (you)' : ''}</span>
                    {selected && <span className="text-[10px] text-[var(--label-secondary)]">Seat {index + 1}</span>}
                    <button type="button" disabled={!selected || index === 0} onClick={() => movePlayer(member.uid, -1)} aria-label={`Move ${member.name} up`} className="rounded-lg p-1.5 text-[var(--label-secondary)] disabled:opacity-25"><ArrowUp className="h-4 w-4" /></button>
                    <button type="button" disabled={!selected || index === selectedPlayers.length - 1} onClick={() => movePlayer(member.uid, 1)} aria-label={`Move ${member.name} down`} className="rounded-lg p-1.5 text-[var(--label-secondary)] disabled:opacity-25"><ArrowDown className="h-4 w-4" /></button>
                  </div>;
                })}
              </div>
              <div className="mt-4 text-xs font-semibold text-[var(--label-secondary)]">TURN ORDER</div>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <button type="button" onClick={() => setOrder('clockwise')} className={`rounded-xl border p-3 text-left ${order === 'clockwise' ? 'border-[var(--accent-text)] bg-[var(--accent-soft)]' : 'border-[var(--separator)]'}`}><RotateCw className="mb-1 h-4 w-4 text-[var(--accent-text)]" /><span className="block text-xs font-semibold text-[var(--label)]">Clockwise</span><span className="text-[10px] text-[var(--label-secondary)]">Follow seat order</span></button>
                <button type="button" onClick={() => setOrder('random')} className={`rounded-xl border p-3 text-left ${order === 'random' ? 'border-[var(--accent-text)] bg-[var(--accent-soft)]' : 'border-[var(--separator)]'}`}><Dices className="mb-1 h-4 w-4 text-[var(--accent-text)]" /><span className="block text-xs font-semibold text-[var(--label)]">Shuffle seats</span><span className="text-[10px] text-[var(--label-secondary)]">Random starting order</span></button>
              </div>
              <Button fullWidth size="lg" className="mt-4" disabled={busy || selectedPlayers.length < 2 || !selectedPlayers.includes(me.uid)} loading={busy} onClick={() => void run(async () => { await startTruthDare(chat.id, selectedPlayers, order); try { await sendChatMessageDb({ chat, sender: me, peerPublicKeyJwk, text: '🎲 Truth or Dare is live! Open + → Play game → Truth or Dare to join the circle.' }); } catch { setError('The game started, but the chat announcement could not be sent.'); } })}>Start Truth or Dare <Sparkles className="ms-1 h-4 w-4" /></Button>
            </section>
            <p className="text-center text-[11px] leading-relaxed text-[var(--label-secondary)]">Keep it friendly. Everyone can pass or skip. No dangerous, sexual, humiliating, or non-consensual challenges.</p>
          </div>
        ) : (
          <div className="mx-auto flex w-full max-w-xl flex-col gap-4">
            <div className="rounded-[24px] border border-[var(--separator)] bg-[var(--background-elevated)] p-4 sm:p-5">
              <div className="mb-4 flex items-center justify-between gap-2"><div className="text-xs font-semibold uppercase tracking-[.14em] text-[var(--label-secondary)]">The circle</div><div className="flex items-center gap-1.5 text-[11px] text-[var(--label-secondary)]"><Users className="h-3.5 w-3.5" />{playerOrder.length} players</div></div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {playerOrder.map((uid, index) => {
                  const member = orderedMembers.find((item) => item.uid === uid);
                  const current = uid === session.currentUid;
                  const asking = uid === session.askerUid;
                  return <div key={uid} className={`flex items-center gap-2 rounded-xl border p-2.5 ${current ? 'border-[var(--accent-text)] bg-[var(--accent-soft)]' : 'border-[var(--separator)]'}`}>
                    <div className="relative"><Avatar glyph={member?.initial ?? '?'} size="sm" /><span className="absolute -bottom-1 -right-1 grid h-4 w-4 place-items-center rounded-full bg-[var(--background-elevated)] text-[9px] font-bold text-[var(--label-secondary)]">{index + 1}</span></div>
                    <div className="min-w-0"><div className="truncate text-xs font-semibold text-[var(--label)]">{member?.name ?? 'Player'}</div><div className="text-[10px] text-[var(--label-secondary)]">{current ? 'Selected' : asking ? 'Asking next' : 'In the circle'}</div></div>
                    {current && <span className="ms-auto h-2 w-2 rounded-full bg-emerald-500" />}
                  </div>;
                })}
              </div>
              <div className="mt-4 rounded-2xl bg-gradient-to-r from-violet-500/10 to-fuchsia-500/10 p-4 text-center">
                <div className="text-[10px] font-bold uppercase tracking-[.18em] text-[var(--label-secondary)]">Up now</div>
                <div className="mt-1 text-xl font-bold text-[var(--label)]">{currentPlayer?.name ?? 'Next player'}</div>
                <div className="mt-1 text-xs text-[var(--label-secondary)]">{asker?.name ?? 'Next player'} asks the question or sets the dare</div>
              </div>
            </div>

            {session.phase === 'choose' && isCurrentPlayer && <section className="rounded-2xl border border-[var(--separator)] bg-[var(--background-elevated)] p-4">
              <div className="mb-3 text-center text-sm font-semibold text-[var(--label)]">Choose your move</div>
              <div className="grid grid-cols-2 gap-3">
                <button type="button" disabled={busy} onClick={() => void run(() => chooseTruthDare(session.id, 'truth'))} className="group rounded-2xl border border-sky-400/30 bg-gradient-to-br from-sky-500/15 to-cyan-500/5 p-4 text-left transition-transform hover:-translate-y-0.5 disabled:opacity-50"><CircleHelp className="mb-3 h-7 w-7 text-sky-500" /><span className="block text-lg font-bold text-[var(--label)]">Truth</span><span className="mt-1 block text-[11px] text-[var(--label-secondary)]">Answer one question honestly</span></button>
                <button type="button" disabled={busy} onClick={() => void run(() => chooseTruthDare(session.id, 'dare'))} className="group rounded-2xl border border-fuchsia-400/30 bg-gradient-to-br from-fuchsia-500/15 to-violet-500/5 p-4 text-left transition-transform hover:-translate-y-0.5 disabled:opacity-50"><Sparkles className="mb-3 h-7 w-7 text-fuchsia-500" /><span className="block text-lg font-bold text-[var(--label)]">Dare</span><span className="mt-1 block text-[11px] text-[var(--label-secondary)]">Try a friendly challenge</span></button>
              </div>
            </section>}

            {session.phase === 'choose' && !isCurrentPlayer && <div className="rounded-2xl border border-[var(--separator)] bg-[var(--background-elevated)] p-5 text-center"><LoaderCircle className="mx-auto mb-2 h-5 w-5 animate-spin text-[var(--accent-text)]" /><div className="text-sm font-semibold text-[var(--label)]">Waiting for {currentPlayer?.name ?? 'the next player'}</div><p className="mt-1 text-xs text-[var(--label-secondary)]">Their choice will appear here automatically.</p></div>}

            {session.phase === 'prompt' && isAsker && <section className="rounded-2xl border border-[var(--separator)] bg-[var(--background-elevated)] p-4"><div className="mb-2 text-sm font-semibold text-[var(--label)]">{session.currentKind === 'truth' ? 'Ask one question' : 'Set a dare'} for {currentPlayer?.name}</div><p className="mb-3 text-xs text-[var(--label-secondary)]">{session.currentKind === 'truth' ? 'Only you and the selected player can see the question and answer.' : 'Dares are visible to everyone in the chat.'}</p><textarea value={prompt} onChange={(event) => setPrompt(event.target.value)} maxLength={300} rows={3} placeholder={session.currentKind === 'truth' ? 'Ask a respectful question…' : 'Give a fun, safe challenge…'} className="hig-input min-h-24 w-full resize-y rounded-xl p-3 text-sm" /><div className="mt-3 flex items-center justify-between"><span className="text-[10px] text-[var(--label-secondary)]">{prompt.length}/300</span><Button disabled={busy || prompt.trim().length < 2} loading={busy} onClick={() => void run(() => submitTruthDarePrompt(session.id, prompt))}>Send {session.currentKind === 'truth' ? 'question' : 'dare'}</Button></div></section>}

            {session.phase === 'prompt' && !isAsker && <div className="rounded-2xl border border-[var(--separator)] bg-[var(--background-elevated)] p-5 text-center"><LoaderCircle className="mx-auto mb-2 h-5 w-5 animate-spin text-[var(--accent-text)]" /><div className="text-sm font-semibold text-[var(--label)]">The question is being prepared</div><p className="mt-1 text-xs text-[var(--label-secondary)]">Waiting for {asker?.name ?? 'the asker'}.</p></div>}

            {session.phase === 'answer' && (session.currentKind === 'dare' || isAsker || isCurrentPlayer) && <section className="rounded-2xl border border-[var(--separator)] bg-[var(--background-elevated)] p-4"><div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--label-secondary)]">{session.currentKind === 'truth' ? <><EyeOff className="h-4 w-4" /> Private truth</> : <><Sparkles className="h-4 w-4" /> Group dare</>}</div><div className="rounded-xl bg-[var(--fill-tertiary)] p-3 text-sm font-medium leading-relaxed text-[var(--label)]">{state.currentPrompt ?? (session.currentKind === 'truth' ? 'A private question has been sent.' : 'A dare has been sent.')}</div>{isCurrentPlayer ? <><label className="mb-1 mt-4 block text-xs font-semibold text-[var(--label-secondary)]">{session.currentKind === 'truth' ? 'Your answer (private)' : 'Your response'}</label><textarea value={answer} onChange={(event) => setAnswer(event.target.value)} rows={3} maxLength={500} placeholder="Type your response…" className="hig-input min-h-24 w-full resize-y rounded-xl p-3 text-sm" /><div className="mt-3 flex justify-end"><Button disabled={busy || !answer.trim()} loading={busy} onClick={() => void run(() => submitTruthDareAnswer(session.id, answer))}>Submit & next turn <Check className="ms-1 h-4 w-4" /></Button></div></> : <p className="mt-3 text-xs text-[var(--label-secondary)]">{session.currentKind === 'truth' ? 'Only the selected player and asker can see this private round.' : `Waiting for ${currentPlayer?.name ?? 'the player'} to complete the dare.`}</p>}</section>}

            {session.phase === 'answer' && session.currentKind === 'truth' && !isAsker && !isCurrentPlayer && <div className="rounded-2xl border border-[var(--separator)] bg-[var(--background-elevated)] p-5 text-center"><EyeOff className="mx-auto mb-2 h-5 w-5 text-[var(--label-secondary)]" /><div className="text-sm font-semibold text-[var(--label)]">Private truth round</div><p className="mt-1 text-xs text-[var(--label-secondary)]">The question and answer are visible only to {asker?.name} and {currentPlayer?.name}.</p></div>}

            <div className="flex flex-wrap items-center justify-between gap-2"><Button variant="secondary" size="sm" onClick={() => setShowHistory((value) => !value)}>{showHistory ? 'Hide' : 'Show'} round history</Button><div className="flex gap-2">{isCurrentPlayer && <Button size="sm" variant="secondary" disabled={busy} onClick={() => void run(() => skipTruthDareTurn(session.id))}>Pass turn</Button>}{isHost && <Button size="sm" variant="ghost" disabled={busy} onClick={() => void run(() => endTruthDare(session.id))}><Flag className="me-1 h-3.5 w-3.5" /> End game</Button>}</div></div>
            {showHistory && <section className="rounded-2xl border border-[var(--separator)] bg-[var(--background-elevated)] p-3"><div className="mb-2 text-xs font-semibold text-[var(--label)]">Recent rounds</div>{state.history.length ? <div className="flex flex-col gap-2">{state.history.map((turn) => <div key={turn.id} className="rounded-xl bg-[var(--fill-tertiary)] p-3"><div className="text-[11px] font-semibold text-[var(--label)]">Round {turn.roundNumber} · {turn.kind === 'truth' ? 'Truth' : 'Dare'}</div><div className="mt-1 text-xs text-[var(--label-secondary)]">{turn.kind === 'truth' && turn.private && turn.prompt === 'Private truth completed' ? 'Private truth completed' : turn.prompt}</div>{turn.answer && <div className="mt-1 text-xs text-[var(--label)]">{turn.answer}</div>}</div>)}</div> : <p className="text-xs text-[var(--label-secondary)]">No completed rounds yet.</p>}</section>}
            <div className="flex items-start gap-2 rounded-xl bg-[var(--fill-tertiary)] p-3 text-[11px] leading-relaxed text-[var(--label-secondary)]"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" /><span>Consent first. Anyone can pass. Keep prompts respectful and safe. Never pressure someone to share personal information or do anything risky.</span></div>
          </div>
        )}
        {error && <div role="alert" className="mx-auto mt-3 max-w-xl rounded-xl border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-600">{error}</div>}
      </div>
    </div>
  );
}
