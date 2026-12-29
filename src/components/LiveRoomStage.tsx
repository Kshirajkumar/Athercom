import { useEffect, useState, type FormEvent } from 'react';
import { Check, ChevronLeft, Copy, Pause, Play, Radio, Send } from 'lucide-react';
import {
  sendRoomMessageDb,
  heartbeatRoomDb,
  subscribeToRoomMessages,
  updateRoomPlaybackDb,
  type DbRoom,
  type DbRoomMessage,
  type DbUserPublic,
} from '../services/api';
import { formatClockTime } from '../utils/logic';
import { playUiSound } from '../utils/feedback';

interface LiveRoomStageProps {
  room: DbRoom;
  me: DbUserPublic;
  soundEnabled: boolean;
  onBack: () => void;
}

export function LiveRoomStage({ room, me, soundEnabled, onBack }: LiveRoomStageProps) {
  const [messages, setMessages] = useState<DbRoomMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [elapsed, setElapsed] = useState(room.positionSec || 0);
  const [copied, setCopied] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    setElapsed(room.positionSec || 0);
  }, [room.positionSec, room.id]);

  useEffect(() => {
    return subscribeToRoomMessages(room.id, setMessages);
  }, [room.id]);

  useEffect(() => {
    let active = true;
    const heartbeat = () => { if (active) void heartbeatRoomDb(room.id).catch(() => {}); };
    heartbeat();
    const timer = window.setInterval(heartbeat, 5 * 60 * 1000);
    return () => { active = false; window.clearInterval(timer); };
  }, [room.id]);

  useEffect(() => {
    if (!room.isPlaying) return;
    const id = window.setInterval(() => setElapsed((prev) => prev + 1), 1000);
    return () => window.clearInterval(id);
  }, [room.isPlaying]);

  const handleTogglePlay = async () => {
    setActionError(null);
    try {
      await updateRoomPlaybackDb(room.id, !room.isPlaying, elapsed);
      playUiSound('toggle', soundEnabled);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Playback update failed.');
    }
  };

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    const message = draft.trim();
    if (!message || sending) return;
    setActionError(null);
    setSending(true);
    try {
      await sendRoomMessageDb(room.id, message);
      setDraft('');
      playUiSound('send', soundEnabled);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Message could not be sent.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="flex h-full flex-col bg-[#08090c] text-[#f5f5f7]">
      {/* Dark theater header with clear glass controls */}
      <header className="flex h-16 shrink-0 items-center justify-between gap-3 border-b border-white/10 px-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to rooms"
            className="glass-clear-media -ms-2 grid h-10 w-10 shrink-0 place-items-center rounded-full cursor-pointer hover:bg-white/20"
          >
            <ChevronLeft className="h-5 w-5 rtl:rotate-180" aria-hidden="true" />
          </button>
          <div className="min-w-0">
            <h2 className="m-0 truncate text-[16px] font-bold tracking-[-0.015em] text-white">
              {room.title}
            </h2>
            <p className="m-0 truncate text-[12px] text-white/70">
              Hosted by {room.hostName} · Synced session
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(`${window.location.origin}/?room=${room.id}`);
            } catch {
              // Ignore clipboard restrictions
            }
            setCopied(true);
            window.setTimeout(() => setCopied(false), 2000);
          }}
          className="glass-clear-media inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-medium hover:bg-white/20 whitespace-nowrap cursor-pointer"
        >
          {copied ? <Check className="h-3.5 w-3.5 text-[var(--success)]" /> : <Copy className="h-3.5 w-3.5" />}
          <span>{copied ? 'Copied' : 'Invite'}</span>
        </button>
      </header>

      {/* Responsive split: Rich Media Stage left, Live Chat rail right on xl */}
      <div className="flex min-h-0 flex-1 flex-col xl:flex-row">
        <div className="flex shrink-0 flex-col gap-4 border-b border-white/10 p-4 sm:p-6 xl:min-w-0 xl:flex-1 xl:border-e xl:border-b-0">
          <div className="media-stage relative flex aspect-video w-full flex-col items-center justify-center overflow-hidden rounded-[18px] p-6 text-center xl:flex-1 xl:aspect-auto">
            <div className="media-scrim pointer-events-none absolute inset-0" />
            <div className="relative z-10 flex flex-col items-center">
              <div className="mb-3 grid h-14 w-14 place-items-center rounded-full border border-white/20 bg-white/10">
                <Radio className="h-6 w-6 text-[var(--info)]" aria-hidden="true" />
              </div>
              <div className="text-[18px] font-semibold tracking-[-0.015em] text-white">
                {room.kind === 'live'
                  ? 'Live broadcast stage'
                  : room.kind === 'watch'
                  ? 'Shared viewing room'
                  : 'Study lounge'}
              </div>
              <div className="mt-1.5 font-mono-tabular text-[13px] text-white/75">
                {room.isPlaying ? 'Playing' : 'Paused'} · {formatClockTime(elapsed)}
              </div>
            </div>

            {/* Clear glass media controls overlaid on dark rich stage */}
            <div className="absolute right-4 bottom-4 left-4 z-10 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={handleTogglePlay}
                className="glass-clear-media inline-flex h-10 items-center gap-2 rounded-full px-5 text-[13.5px] font-semibold hover:bg-white/25 cursor-pointer"
              >
                {room.isPlaying ? (
                  <>
                    <Pause className="h-4 w-4" aria-hidden="true" />
                    <span>Pause</span>
                  </>
                ) : (
                  <>
                    <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                    <span>Play</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={onBack}
                className="glass-clear-media h-10 rounded-full px-4 text-[13px] font-medium hover:bg-white/25 cursor-pointer"
              >
                Leave room
              </button>
            </div>
          </div>
        </div>

        {/* Live room chat rail */}
        <div className="flex min-h-0 flex-1 flex-col xl:w-[328px] xl:flex-none">
          <div className="flex h-11 shrink-0 items-center border-b border-white/10 px-4 text-[12px] font-semibold tracking-[0.04em] uppercase text-white/60">
            Room chat
          </div>
          {actionError && <div role="alert" className="mx-3 mt-3 rounded-xl border border-red-400/30 bg-red-500/10 px-3 py-2 text-[12px] text-red-200">{actionError}</div>}
          <div className="soft-scroll flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto p-4">
            {messages.length === 0 ? (
              <div className="m-auto text-center text-[13.5px] text-white/60">
                No messages yet. Say hello to the room.
              </div>
            ) : (
              messages.map((msg) => {
                const isMe = msg.senderId === me.uid;
                return (
                  <div
                    key={msg.id}
                    className={`max-w-[85%] rounded-[14px] px-3.5 py-2 text-[13.5px] leading-snug ${
                      isMe
                        ? 'self-end bg-[var(--accent-fill)] text-white rounded-ee-[4px]'
                        : 'self-start border border-white/12 bg-white/[0.08] text-white rounded-es-[4px]'
                    }`}
                  >
                    {!isMe && (
                      <div className="mb-0.5 text-[11px] font-semibold text-white/65">
                        {msg.senderName}
                      </div>
                    )}
                    <div>{msg.text}</div>
                  </div>
                );
              })
            )}
          </div>

          <form
            onSubmit={handleSend}
            className="flex shrink-0 items-center gap-2 border-t border-white/10 p-3 pb-[max(12px,env(safe-area-inset-bottom))]"
          >
            <input
              className="h-10 min-w-0 flex-1 rounded-full border border-white/18 bg-white/[0.08] px-4 text-[13.5px] text-white outline-none placeholder:text-white/45 focus:border-[var(--info)]"
              type="text"
              aria-label="Room message"
              placeholder="Send a message..."
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
            />
            <button
              type="submit"
              disabled={!draft.trim() || sending}
              aria-label="Send room message"
              className="btn-prominent grid h-10 w-10 shrink-0 place-items-center rounded-full cursor-pointer"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
