import { lazy, Suspense, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Bell,
  FileText,
  Gamepad2,
  Info,
  Lock,
  Mic,
  MoreHorizontal,
  Paperclip,
  Pin,
  Play,
  Plus,
  Search,
  Send,
  Smile,
  Sparkles,
  Square,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import {
  fetchAttachmentDataUrl,
  markMessageReadDb,
  sendChatMessageDb,
  softDeleteMessageDb,
  subscribeToChatMembers,
  subscribeToMessages,
  subscribeToTruthDare,
  joinMultiplayerGameDb,
  drawHighCardDb,
  togglePinMessageDb,
  type DbChat,
  type DbChatMember,
  type DbMessage,
  type DbGameSession,
  type DbUserPublic,
} from '../services/api';
import {
  decryptMessage,
  deriveSharedAesKey,
  getOrCreateLocalKeyPair,
} from '../utils/crypto';
import { playUiSound, playVoicePreviewChime } from '../utils/feedback';
import {
  generateWaveformBars,
  summarizeReactions,
  toggleMessageReaction,
  type ReactionMap,
} from '../utils/liquid';
import {
  formatBytes,
  playModulatedAudio,
  prepareSmallAttachment,
  VOICE_EFFECTS,
  type VoiceEffect,
} from '../utils/media';
import type { GameId } from '../types';
import {
  MessageContextPopup,
  SecurityVerificationPopup,
} from './ChatPopupCards';
import { Alert, Avatar, Button, EmptyState, PageHeader } from './ui';
const TruthOrDareGame = lazy(() => import('./TruthOrDareGame').then((module) => ({ default: module.TruthOrDareGame })));

const CUSTOM_EMOJIS = ['🙂', '🔥', '🎉', '👏', '❤️', '✨', '🚀', '📚', '🎮', '☕', '😂', '👍'];

interface LiveConversationProps {
  chat: DbChat;
  games: DbGameSession[];
  me: DbUserPublic;
  peerPublicKeyJwk: string | null;
  soundEnabled: boolean;
  readReceiptsEnabled: boolean;
  onBack: () => void;
  onOpenGroupInfo: () => void;
  onOpenSearch: () => void;
  onStartGameInvite: (chat: DbChat, gameType: 'tictactoe' | 'connect4' | 'highcard') => Promise<void>;
  onOpenGameSession: (gameId: string, gameType: GameId) => void;
  showBackButton?: boolean;
}

type ComposerPanel = 'none' | 'actions' | 'emoji' | 'game' | 'voice';

interface PendingTextMessage {
  id: string;
  text: string;
  createdAt: number;
  status: 'sending' | 'failed' | 'sent';
  error?: string;
}

function loadReactions(chatId: string): ReactionMap {
  try {
    const raw = localStorage.getItem(`cc_reactions_${chatId}`);
    return raw ? (JSON.parse(raw) as ReactionMap) : {};
  } catch {
    return {};
  }
}

function saveReactions(chatId: string, map: ReactionMap): void {
  try {
    localStorage.setItem(`cc_reactions_${chatId}`, JSON.stringify(map));
  } catch {
    // Ignore storage limits
  }
}

type HighCardValue = { rank: number; suit: string };
interface HighCardBoardState {
  round: number;
  draws: Record<string, HighCardValue>;
  scores: Record<string, number>;
  lastRound?: { round: number; cards: Record<string, HighCardValue>; winnerUid: string | null };
}

function readHighCardState(raw: string): HighCardBoardState {
  try {
    const value = JSON.parse(raw) as Partial<HighCardBoardState>;
    return {
      round: Number.isInteger(value.round) && (value.round ?? 0) > 0 ? value.round! : 1,
      draws: value.draws && typeof value.draws === 'object' ? value.draws : {},
      scores: value.scores && typeof value.scores === 'object' ? value.scores : {},
      lastRound: value.lastRound,
    };
  } catch {
    return { round: 1, draws: {}, scores: {} };
  }
}

function cardLabel(card?: HighCardValue): string {
  if (!card) return 'Waiting';
  const rank = card.rank === 14 ? 'A' : card.rank === 13 ? 'K' : card.rank === 12 ? 'Q' : card.rank === 11 ? 'J' : String(card.rank);
  return `${rank}${card.suit}`;
}

function InlineHighCardGame({ gameId, game, me, soundEnabled }: {
  gameId: string;
  game: DbGameSession | null;
  me: DbUserPublic;
  soundEnabled: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const board = game ? readHighCardState(game.boardState) : null;
  const isCreator = game?.creatorId === me.uid;
  const isOpponent = game?.opponentId === me.uid;
  const isPlayer = Boolean(isCreator || isOpponent);
  const isMyTurn = game?.status === 'active' && game.turnUid === me.uid;
  const otherName = isCreator ? game?.opponentName : game?.creatorName;

  const join = async () => {
    setBusy(true);
    setError('');
    try {
      await joinMultiplayerGameDb(gameId);
      playUiSound('tap', soundEnabled);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not join this match.');
    } finally {
      setBusy(false);
    }
  };

  const draw = async () => {
    setBusy(true);
    setError('');
    try {
      await drawHighCardDb(gameId);
      playUiSound('tap', soundEnabled);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not draw a card.');
    } finally {
      setBusy(false);
    }
  };

  if (!game || !board) {
    return <div className="rounded-2xl border border-[var(--separator)] p-3 text-[12px] text-[var(--label-secondary)]">Loading card table…</div>;
  }

  const lastCards = board.lastRound?.cards ?? {};
  const suitColor = (card?: HighCardValue) => card?.suit === '♥' || card?.suit === '♦' ? 'text-rose-500' : 'text-slate-900';
  const rankLabel = (card?: HighCardValue) => card ? cardLabel(card) : '—';

  return (
    <div className="content-grouped-card flex w-full max-w-[360px] flex-col gap-3 rounded-2xl p-3.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="grid h-9 w-9 place-items-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-text)]"><Sparkles className="h-4 w-4" /></div>
          <div>
            <div className="text-[13px] font-bold text-[var(--label)]">High Card Duel</div>
            <div className="text-[11px] text-[var(--label-secondary)]">Best of three · in-chat match</div>
          </div>
        </div>
        <span className="rounded-full bg-[var(--fill-tertiary)] px-2 py-1 text-[10px] font-semibold text-[var(--label-secondary)]">
          {game.status === 'finished' ? 'Finished' : game.status === 'waiting' ? 'Open invite' : `Round ${board.round}`}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2">
        {[{ uid: game.creatorId, name: game.creatorName }, { uid: game.opponentId || '', name: game.opponentName || 'Waiting for player' }].map((player) => {
          const card = lastCards[player.uid];
          const currentCard = board.draws[player.uid];
          const shown = currentCard ?? card;
          return (
            <div key={player.uid || 'opponent'} className="flex flex-col items-center gap-1.5 rounded-xl border border-[var(--separator)] bg-[var(--fill-tertiary)] p-2">
              <span className="max-w-full truncate text-[11px] font-semibold text-[var(--label-secondary)]">{player.name}{player.uid === me.uid ? ' · You' : ''}</span>
              <div key={`${player.uid}:${cardLabel(shown)}:${board.round}`}
                className={`card-reveal grid h-[76px] w-[54px] place-items-center rounded-lg border border-slate-300 bg-white text-[22px] font-black shadow-sm ${suitColor(shown)}`}>
                {rankLabel(shown)}
              </div>
              <span className="font-mono-tabular text-[12px] font-bold text-[var(--label)]">{board.scores[player.uid] ?? 0} wins</span>
            </div>
          );
        })}
      </div>

      <div className="text-center text-[11.5px] text-[var(--label-secondary)]">
        {game.status === 'waiting' ? (isCreator ? 'Waiting for someone in this chat to join.' : 'A player has invited this chat to a card duel.') :
          game.status === 'finished' ? (game.winnerUid === 'draw' ? 'The duel ended in a tie.' : game.winnerUid === me.uid ? 'You won the duel.' : game.winnerUid ? `${game.winnerUid === game.creatorId ? game.creatorName : game.opponentName} won the duel.` : 'The match ended.') :
          !isPlayer ? 'You are watching this match.' :
          isMyTurn ? 'Your turn. Draw one card.' : `Waiting for ${otherName || 'the other player'}.`}
      </div>

      {game.status === 'waiting' && !isCreator && (
        <Button fullWidth size="sm" variant="primary" loading={busy} onClick={join}>Join card duel</Button>
      )}
      {game.status === 'active' && isPlayer && (
        <Button fullWidth size="sm" variant="primary" loading={busy} disabled={!isMyTurn || Boolean(board.draws[me.uid])} onClick={draw}>
          {board.draws[me.uid] ? 'Card drawn · waiting for opponent' : isMyTurn ? 'Draw a card' : 'Waiting for your turn'}
        </Button>
      )}
      {board.lastRound && (
        <div className="rounded-xl bg-[var(--fill-tertiary)] px-3 py-2 text-center text-[11px] text-[var(--label-secondary)]">
          Round {board.lastRound.round}: {cardLabel(board.lastRound.cards[game.creatorId])} vs {cardLabel(board.lastRound.cards[game.opponentId || ''])}
          {board.lastRound.winnerUid ? ' · Point awarded' : ' · Tie'}
        </div>
      )}
      {error && <Alert tone="danger">{error}</Alert>}
    </div>
  );
}

export function LiveConversation({
  chat,
  games,
  me,
  peerPublicKeyJwk,
  soundEnabled,
  readReceiptsEnabled,
  onBack,
  onOpenGroupInfo,
  onOpenSearch,
  onStartGameInvite,
  onOpenGameSession,
  showBackButton = true,
}: LiveConversationProps) {
  const [messages, setMessages] = useState<DbMessage[]>([]);
  const [messagesLoading, setMessagesLoading] = useState(true);
  const [members, setMembers] = useState<DbChatMember[]>([]);
  const [decryptedMap, setDecryptedMap] = useState<Record<string, string>>({});
  const [attachments, setAttachments] = useState<Record<string, string>>({});
  const [reactions, setReactions] = useState<ReactionMap>(() => loadReactions(chat.id));
  const [draft, setDraft] = useState('');
  const [replyTarget, setReplyTarget] = useState<{ sender: string; text: string } | null>(null);
  const [sending, setSending] = useState(false);
  const [pendingMessages, setPendingMessages] = useState<PendingTextMessage[]>([]);
  const [notificationPermission, setNotificationPermission] = useState<NotificationPermission | 'unsupported'>(
    typeof Notification === 'undefined' ? 'unsupported' : Notification.permission
  );
  const seenMessageIdsRef = useRef<Set<string> | null>(null);
  const sendLockRef = useRef(false);
  const [error, setError] = useState('');
  const [playingVoiceId, setPlayingVoiceId] = useState<string | null>(null);

  const [activePanel, setActivePanel] = useState<ComposerPanel>('none');
  const [truthOrDareOpen, setTruthOrDareOpen] = useState(false);
  const truthDareCurrentSessionRef = useRef<string | null>(null);
  const truthDareDismissedSessionRef = useRef<string | null>(null);
  const [contextMsg, setContextMsg] = useState<DbMessage | null>(null);
  const [securityOpen, setSecurityOpen] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [recording, setRecording] = useState(false);
  const [recordSec, setRecordSec] = useState(0);
  const [voiceEffect, setVoiceEffect] = useState<VoiceEffect>('natural');
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const endRef = useRef<HTMLDivElement>(null);

  const myMember = members.find((m) => m.uid === me.uid);
  const canModerate =
    myMember?.role === 'owner' ||
    myMember?.role === 'admin' ||
    myMember?.role === 'moderator' ||
    chat.ownerId === me.uid;

  useEffect(() => {
    setMessages([]);
    setMessagesLoading(true);
    setReactions(loadReactions(chat.id));
    setPendingMessages([]);
    setReplyTarget(null);
    setContextMsg(null);
    seenMessageIdsRef.current = null;
    const unsubMsgs = subscribeToMessages(chat.id, (nextMessages) => {
      const previousIds = seenMessageIdsRef.current;
      const nextIds = new Set(nextMessages.map((message) => message.id));
      if (previousIds && document.visibilityState !== 'visible' && notificationPermission === 'granted') {
        nextMessages
          .filter((message) => !previousIds.has(message.id) && message.senderId !== me.uid && !message.deleted)
          .slice(-3)
          .forEach((message) => {
            try {
              const notification = new Notification(message.senderName || chat.name, {
                body: message.kind === 'text' || message.kind === 'e2ee'
                  ? message.text.slice(0, 120)
                  : message.kind === 'image' ? 'Sent a photo'
                  : message.kind === 'voice' ? 'Sent a voice note'
                  : message.kind === 'game' ? 'Sent a game invitation'
                  : 'Sent an attachment',
                icon: '/pwa-192x192.png',
                tag: `athercom-${chat.id}-${message.id}`,
              });
              notification.onclick = () => {
                window.focus();
                notification.close();
              };
            } catch {
              // Browser notification APIs can fail when permission changes.
            }
          });
      }
      seenMessageIdsRef.current = nextIds;
      setMessages(nextMessages);
      // Remove optimistic bubbles as soon as their persisted counterpart arrives.
      // Otherwise the poller briefly renders both the local pending row and the
      // database row for the same outgoing message.
      setPendingMessages((pendingItems) =>
        pendingItems.filter((pending) => {
          const persisted = nextMessages.some((message) => {
            if (message.senderId !== me.uid || message.deleted) return false;
            const samePayload =
              message.kind === 'e2ee' ||
              message.text === pending.text;
            if (!samePayload) return false;
            if (typeof message.createdAt !== 'number' || !Number.isFinite(message.createdAt)) {
              return message.text === pending.text;
            }
            return message.createdAt >= pending.createdAt - 5000 &&
              message.createdAt <= pending.createdAt + 120000;
          });
          return !persisted;
        })
      );
      setMessagesLoading(false);
    });
    const unsubMembers = subscribeToChatMembers(chat.id, setMembers);
    return () => {
      unsubMsgs();
      unsubMembers();
    };
  }, [chat.id, chat.name, me.uid, notificationPermission]);

  useEffect(() => {
    truthDareCurrentSessionRef.current = null;
    truthDareDismissedSessionRef.current = null;
    const unsubscribe = subscribeToTruthDare(chat.id, (next) => {
      const session = next.session;
      truthDareCurrentSessionRef.current = session?.id ?? null;
      if (!session) {
        truthDareDismissedSessionRef.current = null;
        return;
      }
      const players = Array.isArray(session.playerOrder) ? session.playerOrder : [];
      if (players.includes(me.uid) && truthDareDismissedSessionRef.current !== session.id) {
        setTruthOrDareOpen(true);
      }
    });
    return unsubscribe;
  }, [chat.id, me.uid]);

  useEffect(() => {
    if (activePanel === 'none' && !contextMsg) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActivePanel('none');
        setContextMsg(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activePanel, contextMsg]);

  useEffect(() => {
    let active = true;
    const decryptAll = async () => {
      if (!peerPublicKeyJwk) return;
      const toDecrypt = messages.filter(
        (m) => m.kind === 'e2ee' && m.ciphertext && m.iv && !decryptedMap[m.id] && !m.deleted
      );
      if (toDecrypt.length === 0) return;

      try {
        const myKeys = await getOrCreateLocalKeyPair(me.uid);
        const sharedKey = await deriveSharedAesKey(myKeys.privateKeyJwk, peerPublicKeyJwk);
        const updates: Record<string, string> = {};
        for (const msg of toDecrypt) {
          try {
            updates[msg.id] = await decryptMessage(msg.ciphertext!, msg.iv!, sharedKey);
          } catch {
            updates[msg.id] = 'Encrypted message (key mismatch)';
          }
        }
        if (active && Object.keys(updates).length > 0) {
          setDecryptedMap((prev) => ({ ...prev, ...updates }));
        }
      } catch {
        // Ignore key derivation failure if peer key invalid
      }
    };
    decryptAll();
    return () => {
      active = false;
    };
  }, [messages, peerPublicKeyJwk, me.uid, decryptedMap]);

  useEffect(() => {
    if (!readReceiptsEnabled) return;
    const unread = messages
      .filter((m) => m.senderId !== me.uid && !m.readBy.includes(me.uid))
      .slice(-10);
    for (const m of unread) {
      markMessageReadDb(chat.id, m.id);
    }
  }, [messages, me.uid, chat.id, readReceiptsEnabled]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chat.id, messages.length, pendingMessages.length]);

  const handleLoadAttachment = async (msg: DbMessage) => {
    if (!msg.attachmentId || attachments[msg.attachmentId]) return;
    try {
      const dataUrl = await fetchAttachmentDataUrl(chat.id, msg.attachmentId);
      if (dataUrl) {
        setAttachments((prev) => ({ ...prev, [msg.attachmentId!]: dataUrl }));
      }
    } catch {
      setError('Could not load attachment.');
    }
  };

  const handleToggleReaction = (messageId: string, emoji: string) => {
    setReactions((prev) => {
      const next = toggleMessageReaction(prev, messageId, emoji, me.uid);
      saveReactions(chat.id, next);
      return next;
    });
    playUiSound('react', soundEnabled);
  };

  const getDisplayBody = (msg: DbMessage) =>
    msg.deleted
      ? 'Message removed'
      : msg.kind === 'e2ee'
      ? decryptedMap[msg.id] || 'Decrypting...'
      : msg.text;

  const deliverPendingText = async (pending: PendingTextMessage) => {
    setPendingMessages((items) =>
      items.map((item) => item.id === pending.id ? { ...item, status: 'sending', error: undefined } : item)
    );
    try {
      await sendChatMessageDb({
        chat,
        sender: me,
        text: pending.text,
        peerPublicKeyJwk: chat.type === 'direct' ? peerPublicKeyJwk : null,
      });
      setPendingMessages((items) =>
        items.map((item) => item.id === pending.id ? { ...item, status: 'sent' } : item)
      );
      playUiSound('send', soundEnabled);
      window.setTimeout(() => {
        setPendingMessages((items) => items.filter((item) => item.id !== pending.id));
      }, 4000);
    } catch (err) {
      setPendingMessages((items) =>
        items.map((item) => item.id === pending.id
          ? { ...item, status: 'failed', error: err instanceof Error ? err.message : 'Connection failed' }
          : item)
      );
    } finally {
      sendLockRef.current = false;
    }
  };

  const handleSend = (e: FormEvent) => {
    e.preventDefault();
    if (sendLockRef.current) return;
    const trimmed = draft.trim();
    if (!trimmed) return;
    sendLockRef.current = true;
    const outgoingText = replyTarget
      ? `↩ ${replyTarget.sender}: "${replyTarget.text.slice(0, 60)}"\n${trimmed}`
      : trimmed;
    const pending: PendingTextMessage = {
      id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      text: outgoingText,
      createdAt: Date.now(),
      status: 'sending',
    };
    setPendingMessages((items) => [...items, pending]);
    setDraft('');
    setReplyTarget(null);
    setActivePanel('none');
    setError('');
    void deliverPendingText(pending);
  };

  const enableNotifications = async () => {
    if (typeof Notification === 'undefined') {
      setNotificationPermission('unsupported');
      return;
    }
    try {
      const permission = await Notification.requestPermission();
      setNotificationPermission(permission);
    } catch {
      setNotificationPermission('denied');
    }
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setActivePanel('none');
    setSending(true);
    setError('');
    try {
      const prepared = await prepareSmallAttachment(file);
      await sendChatMessageDb({
        chat,
        sender: me,
        text: prepared.isImage ? 'Shared a photo' : `Shared ${prepared.fileName}`,
        kind: prepared.isImage ? 'image' : 'file',
        attachment: {
          dataUrl: prepared.dataUrl,
          mimeType: prepared.mimeType,
          fileName: prepared.fileName,
          sizeBytes: prepared.sizeBytes,
        },
      });
      playUiSound('send', soundEnabled);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Attachment error.');
    } finally {
      setSending(false);
    }
  };

  const startRecording = async () => {
    setError('');
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError('Voice recording is not supported in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      chunksRef.current = [];
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: rec.mimeType || 'audio/webm' });
        if (blob.size > 320_000) {
          setError('Voice note exceeded 320 KB limit. Try a shorter clip.');
          return;
        }
        const reader = new FileReader();
        reader.onload = async () => {
          const dataUrl = String(reader.result);
          if (dataUrl.length > 440_000) {
            setError('Encoded voice clip too large for inline Firestore storage.');
            return;
          }
          try {
            await sendChatMessageDb({
              chat,
              sender: me,
              text: `Voice note (${voiceEffect})`,
              kind: 'voice',
              durationSec: recordSec || 1,
              voiceEffect,
              attachment: {
                dataUrl,
                mimeType: blob.type || 'audio/webm',
                fileName: `voice_${Date.now()}.webm`,
                sizeBytes: blob.size,
              },
            });
            setActivePanel('none');
            playUiSound('send', soundEnabled);
          } catch {
            setError('Failed to send voice note.');
          }
        };
        reader.readAsDataURL(blob);
      };
      recorderRef.current = rec;
      rec.start();
      setRecording(true);
      setRecordSec(0);
      timerRef.current = window.setInterval(() => {
        setRecordSec((s) => {
          if (s >= 20) {
            stopRecording();
            return s;
          }
          return s + 1;
        });
      }, 1000);
      playUiSound('recordStart', soundEnabled);
    } catch {
      setError('Microphone permission denied.');
    }
  };

  const stopRecording = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
    setRecording(false);
    playUiSound('recordStop', soundEnabled);
  };

  const pinnedMessage = messages.find((m) => m.pinned && !m.deleted);
  const isEncryptedDirect = chat.type === 'direct' && Boolean(peerPublicKeyJwk);
  const subtitle = isEncryptedDirect
    ? 'Encrypted · E2EE'
    : chat.type === 'group'
    ? `${chat.memberIds.length} members`
    : 'Direct conversation';

  if (truthOrDareOpen) {
    return (
      <Suspense fallback={<div className="flex h-full items-center justify-center text-sm text-[var(--label-secondary)]">Opening Truth or Dare…</div>}>
        <TruthOrDareGame
          chat={chat}
          me={me}
          members={members}
          peerPublicKeyJwk={peerPublicKeyJwk}
          onClose={() => {
            truthDareDismissedSessionRef.current = truthDareCurrentSessionRef.current;
            setTruthOrDareOpen(false);
          }}
        />
      </Suspense>
    );
  }

  return (
    <div className="content-canvas relative flex h-full flex-col">
      <PageHeader
        title={chat.name}
        subtitle={subtitle}
        onBack={showBackButton ? onBack : undefined}
        backLabel="Back to chats"
        leading={<Avatar glyph={chat.initial} shape={chat.type === 'group' ? 'rounded' : 'circle'} />}
        actions={
          <>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => {
                playUiSound('pop', soundEnabled);
                setSecurityOpen(true);
              }}
              aria-label="Encryption and privacy info"
              className="!rounded-full"
            >
              <Lock
                className={`h-4 w-4 ${isEncryptedDirect ? 'text-[var(--accent-text)]' : ''}`}
                strokeWidth={1.9}
                aria-hidden="true"
              />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              onClick={enableNotifications}
              aria-label={notificationPermission === 'granted' ? 'Notifications enabled' : 'Enable message notifications'}
              className="!rounded-full"
              disabled={notificationPermission === 'granted' || notificationPermission === 'unsupported'}
            >
              <Bell
                className={`h-4 w-4 ${notificationPermission === 'granted' ? 'text-[var(--accent-text)]' : ''}`}
                strokeWidth={1.85}
                aria-hidden="true"
              />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              onClick={onOpenSearch}
              aria-label="Search messages"
              className="!rounded-full"
            >
              <Search className="h-4 w-4" strokeWidth={1.85} aria-hidden="true" />
            </Button>
            {chat.type === 'group' && (
              <Button
                variant="secondary"
                size="sm"
                onClick={onOpenGroupInfo}
                aria-label="Group info and settings"
                leadingIcon={<Info className="h-3.5 w-3.5" aria-hidden="true" />}
              >
                <span className="hidden sm:inline">Info</span>
              </Button>
            )}
          </>
        }
      />

      {/* Pinned Liquid Glass announcement banner */}
      {pinnedMessage && (
        <div className="glass-bar flex shrink-0 items-center justify-between gap-3 border-b px-4 py-2 text-[12.5px] sm:px-5">
          <div className="flex min-w-0 items-center gap-2 text-[var(--label-secondary)]">
            <Pin className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" aria-hidden="true" />
            <span className="truncate font-medium">
              {getDisplayBody(pinnedMessage)}
            </span>
          </div>
          {canModerate && (
            <Button
              variant="ghost"
              size="icon"
              onClick={() => togglePinMessageDb(chat.id, pinnedMessage.id, false)}
              className="!h-9 !w-9 rounded-full sm:!h-8 sm:!w-8"
              aria-label="Unpin message"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          )}
        </div>
      )}

      {/* Luminous message feed */}
      <div className="soft-scroll flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-4 py-5 sm:px-6">
        {messagesLoading ? (
          <div className="chat-message-skeletons w-full max-w-[720px] self-center" role="status" aria-label="Loading messages">
            <div className="mb-5 flex items-center gap-2"><span className="h-2 w-2 animate-pulse rounded-full bg-[var(--accent-fill)]"/><span className="text-[11px] font-medium text-[var(--label-tertiary)]">Syncing conversation</span></div>
            {['start','end','start','end'].map((side,i)=><div key={i} className={'mb-3 flex '+(side==='end'?'justify-end':'justify-start')}><div className={'skeleton-shimmer '+(['w-[62%] h-14','w-[70%] h-16','w-[48%] h-12','w-[55%] h-14'][i])+' rounded-[20px] '+(side==='end'?'rounded-br-md':'rounded-bl-md')+' px-4 py-3'}><div className="h-2 w-2/3 rounded-full bg-white/25"/><div className="mt-2 h-2 w-1/2 rounded-full bg-white/20"/></div></div>)}
          </div>
        ) : messages.length === 0 ? (
          <EmptyState
            icon={
              isEncryptedDirect ? (
                <Lock className="h-5 w-5 text-[var(--accent-text)]" aria-hidden="true" />
              ) : (
                <Avatar glyph={chat.initial} size="md" />
              )
            }
            title={`Start chatting with ${chat.name}`}
            description={
              isEncryptedDirect
                ? 'Messages are encrypted on your device before syncing to Firestore.'
                : 'Send a message, photo, PDF, voice note, or live game invite.'
            }
          />
        ) : (
          messages.map((msg, index) => {
            const isMe = msg.senderId === me.uid;
            const prev = messages[index - 1];
            const isGrouped = prev && prev.senderId === msg.senderId && !prev.deleted && !msg.deleted;
            const displayBody = getDisplayBody(msg);
            const isReadByPeer = isMe && msg.readBy.some((id) => id !== me.uid);
            const loadedUrl = msg.attachmentId ? attachments[msg.attachmentId] : undefined;
            const reactionSummary = summarizeReactions(reactions[msg.id], me.uid);
            const waveformBars = msg.kind === 'voice' ? generateWaveformBars(msg.id, 18) : [];

            if (msg.kind === 'game' && msg.inviteGameId && msg.inviteGameType && !msg.deleted) {
              const linkedGame = games.find((item) => item.id === msg.inviteGameId) ?? null;
              const gameName = msg.inviteGameType === 'tictactoe' ? 'Tic-tac-toe'
                : msg.inviteGameType === 'connect4' ? 'Connect Four'
                : msg.inviteGameType === 'highcard' ? 'High Card Duel'
                : msg.inviteGameType === 'chess' ? 'Chess' : 'Multiplayer game';
              const stateLabel = !linkedGame ? 'Loading match details'
                : linkedGame.status === 'waiting' ? 'Waiting for a player'
                : linkedGame.status === 'active' ? (linkedGame.turnUid === me.uid ? 'Your turn' : 'Match in progress')
                : linkedGame.status === 'paused' ? 'Paused · can be resumed'
                : linkedGame.status === 'finished' ? (linkedGame.winnerUid === 'draw' ? 'Draw · completed' : linkedGame.winnerUid === me.uid ? 'You won · completed' : 'Completed')
                : 'Invitation expired or match unavailable';
              if (msg.inviteGameType === 'truth_dare') {
                return (
                  <div key={msg.id} className={`content-grouped-card animate-msg my-1.5 flex w-full max-w-[320px] flex-col gap-3 p-4 ${isMe ? 'self-end' : 'self-start'}`}>
                    <div className="flex items-center gap-3">
                      <div className="grid h-10 w-10 shrink-0 place-items-center rounded-[12px] bg-violet-500/10 text-violet-600"><Sparkles className="h-5 w-5" aria-hidden="true" /></div>
                      <div className="min-w-0 flex-1"><div className="text-[14.5px] font-semibold text-[var(--label)]">Truth or Dare</div><div className="text-[12px] text-[var(--label-secondary)]">{isMe ? 'You started a shared game' : `${msg.senderName} started a shared game`}</div></div>
                    </div>
                    <div className="rounded-[12px] bg-[var(--fill-tertiary)] px-3 py-2 text-[12px] text-[var(--label-secondary)]">Live session · Shared across this conversation</div>
                    <Button variant="primary" size="sm" fullWidth onClick={() => setTruthOrDareOpen(true)}>Open Truth or Dare</Button>
                  </div>
                );
              }
              if (msg.inviteGameType === 'highcard') {
                return (
                  <div key={msg.id} className={`my-1.5 flex w-full ${isMe ? 'justify-end' : 'justify-start'}`}>
                    <InlineHighCardGame gameId={msg.inviteGameId} game={linkedGame} me={me} soundEnabled={soundEnabled} />
                  </div>
                );
              }
              const unavailable = !linkedGame || ['expired', 'cancelled', 'abandoned'].includes(linkedGame.status);
              return (
                <div key={msg.id} className={`content-grouped-card animate-msg my-1.5 flex w-full max-w-[320px] flex-col gap-3 p-4 ${isMe ? 'self-end' : 'self-start'}`}>
                  <div className="flex items-center gap-3">
                    <div className="grid h-10 w-10 shrink-0 place-items-center rounded-[12px] bg-[var(--accent-soft)] text-[var(--accent-text)] ring-1 ring-white/25">
                      <Gamepad2 className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-[14.5px] font-semibold text-[var(--label)]">{gameName}</div>
                      <div className="text-[12px] text-[var(--label-secondary)]">{isMe ? 'You started a match' : `${msg.senderName} invited you`}</div>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2 rounded-[12px] bg-[var(--fill-tertiary)] px-3 py-2">
                    <span className="text-[12px] font-medium text-[var(--label-secondary)]">{stateLabel}</span>
                    <span className="text-[10px] font-semibold uppercase tracking-wide text-[var(--label-tertiary)]">{linkedGame?.status ?? 'syncing'}</span>
                  </div>
                  {linkedGame?.opponentName && <div className="text-[12px] text-[var(--label-secondary)]">{linkedGame.creatorName} vs {linkedGame.opponentName}</div>}
                  <Button variant={unavailable ? 'secondary' : 'primary'} size="sm" fullWidth disabled={unavailable} onClick={() => {
                    playUiSound('pop', soundEnabled);
                    onOpenGameSession(msg.inviteGameId!, msg.inviteGameType!);
                  }}>
                    {unavailable ? 'Match unavailable' : linkedGame?.status === 'waiting' && !isMe ? 'Accept & join' : linkedGame?.status === 'finished' ? 'View result' : linkedGame?.status === 'paused' ? 'Resume match' : 'Open match'}
                  </Button>
                </div>
              );
            }

            return (
              <div
                key={msg.id}
                onContextMenu={(e) => {
                  if (msg.deleted) return;
                  e.preventDefault();
                  playUiSound('pop', soundEnabled);
                  setContextMsg(msg);
                }}
                className={`group animate-msg flex max-w-[84%] flex-col sm:max-w-[68%] ${
                  isMe ? 'self-end items-end' : 'self-start items-start'
                } ${isGrouped ? 'mt-0.5' : 'mt-2.5'}`}
              >
                {chat.type === 'group' && !isMe && !isGrouped && (
                  <span className="mb-1 px-1.5 text-[11.5px] font-semibold text-[var(--label-secondary)]">
                    {msg.senderName}
                  </span>
                )}

                <div
                  className={`safe-text min-w-0 max-w-full rounded-[18px] px-3.5 py-2.5 text-[14.5px] leading-[1.45] transition-transform duration-150 ${
                    msg.deleted
                      ? 'bg-[var(--fill-tertiary)] italic text-[var(--label-secondary)]'
                      : isMe
                      ? 'msg-bubble-outgoing rounded-ee-[6px]'
                      : 'msg-bubble-incoming rounded-es-[6px]'
                  }`}
                >
                  {msg.kind === 'image' && msg.attachmentId && !msg.deleted ? (
                    <div className="flex flex-col gap-2">
                      {loadedUrl ? (
                        <img
                          src={loadedUrl}
                          alt={msg.fileName || 'Shared photo'}
                          className="max-h-[260px] max-w-full rounded-[12px] object-cover"
                        />
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleLoadAttachment(msg)}
                          className={`h-10 rounded-[12px] px-3.5 text-[13px] font-semibold cursor-pointer ${
                            isMe
                              ? 'bg-white/20 text-white hover:bg-white/30'
                              : 'bg-[var(--fill-tertiary)] text-[var(--label)] hover:bg-[var(--fill-active)]'
                          }`}
                        >
                          View photo ({formatBytes(msg.sizeBytes ?? 0)})
                        </button>
                      )}
                      {msg.fileName && <span className="text-[12px] opacity-85">{msg.fileName}</span>}
                    </div>
                  ) : msg.kind === 'file' && msg.attachmentId && !msg.deleted ? (
                    <div className="flex flex-col gap-2">
                      <div className="flex items-center gap-2">
                        <FileText className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span className="truncate font-medium">{msg.fileName}</span>
                      </div>
                      {loadedUrl ? (
                        <a
                          href={loadedUrl}
                          download={msg.fileName || 'document'}
                          target={loadedUrl.startsWith('http') ? '_blank' : undefined}
                          rel={loadedUrl.startsWith('http') ? 'noopener noreferrer' : undefined}
                          className={`inline-flex h-8 items-center justify-center rounded-[10px] px-3 text-[12.5px] font-semibold ${
                            isMe
                              ? 'bg-white/20 text-white hover:bg-white/30'
                              : 'bg-[var(--fill-tertiary)] text-[var(--label)] hover:bg-[var(--fill-active)]'
                          }`}
                        >
                          Download ({formatBytes(msg.sizeBytes ?? 0)})
                        </a>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleLoadAttachment(msg)}
                          className={`h-8 rounded-[10px] px-3 text-[12.5px] font-semibold cursor-pointer ${
                            isMe
                              ? 'bg-white/20 text-white hover:bg-white/30'
                              : 'bg-[var(--fill-tertiary)] text-[var(--label)] hover:bg-[var(--fill-active)]'
                          }`}
                        >
                          Load file ({formatBytes(msg.sizeBytes ?? 0)})
                        </button>
                      )}
                    </div>
                  ) : msg.kind === 'voice' && msg.attachmentId && !msg.deleted ? (
                    <div className="flex items-center gap-3 pe-1">
                      <button
                        type="button"
                        onClick={async () => {
                          let url = loadedUrl;
                          if (!url && msg.attachmentId) {
                            url = (await fetchAttachmentDataUrl(chat.id, msg.attachmentId)) || undefined;
                            if (url) {
                              setAttachments((prev) => ({ ...prev, [msg.attachmentId!]: url! }));
                            }
                          }
                          if (url) {
                            setPlayingVoiceId(msg.id);
                            const audio = new Audio(url);
                            audio.onended = () => setPlayingVoiceId((cur) => (cur === msg.id ? null : cur));
                            playModulatedAudio(audio, msg.voiceEffect || 'natural');
                          }
                        }}
                        className={`grid h-10 w-10 shrink-0 place-items-center rounded-full transition-transform active:scale-95 cursor-pointer ${
                          isMe
                            ? 'bg-white/25 text-white hover:bg-white/35'
                            : 'bg-[var(--accent-soft)] text-[var(--accent-text)] hover:opacity-90'
                        }`}
                        aria-label="Play voice note"
                      >
                        <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                      </button>
                      <div className="flex flex-col gap-1.5">
                        <div className="flex h-6 items-center gap-[2.5px]" aria-hidden="true">
                          {waveformBars.map((bar, bi) => (
                            <span
                              key={bi}
                              className={`w-[2.5px] rounded-full ${
                                isMe ? 'bg-white/85' : 'bg-[var(--accent-text)]'
                              } ${playingVoiceId === msg.id ? 'wave-bar-live' : ''}`}
                              style={{
                                height: `${Math.round(bar * 22)}px`,
                                animationDelay: `${(bi % 6) * 80}ms`,
                              }}
                            />
                          ))}
                        </div>
                        <div className="flex items-center gap-1.5 text-[11px] font-medium opacity-85">
                          <span className="font-mono-tabular">{Math.round(msg.durationSec ?? 0)}s</span>
                          <span>·</span>
                          <span className="capitalize">{msg.voiceEffect || 'natural'}</span>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <span className="whitespace-pre-wrap break-words">{displayBody}</span>
                  )}
                </div>

                {/* Compact reaction capsules */}
                {reactionSummary.length > 0 && (
                  <div className="mt-1 flex flex-wrap items-center gap-1 px-1">
                    {reactionSummary.map((r) => (
                      <button
                        key={r.emoji}
                        type="button"
                        onClick={() => handleToggleReaction(msg.id, r.emoji)}
                        className={`inline-flex h-6 items-center gap-1 rounded-full border px-2 text-[11.5px] font-semibold transition-transform active:scale-95 cursor-pointer ${
                          r.reactedByMe
                            ? 'border-[var(--accent-text)]/40 bg-[var(--accent-soft)] text-[var(--accent-text)]'
                            : 'border-[var(--glass-border)] bg-[var(--glass-bg-strong)] text-[var(--label)]'
                        }`}
                      >
                        <span>{r.emoji}</span>
                        <span className="font-mono-tabular">{r.count}</span>
                      </button>
                    ))}
                  </div>
                )}

                {/* Metadata + native context popup trigger */}
                <div className="mt-1 flex items-center gap-1.5 px-1 text-[11.5px] text-[var(--label-secondary)]">
                  {isMe && <span>{isReadByPeer ? 'Read' : 'Sent'}</span>}
                  {msg.pinned && !msg.deleted && (
                    <span className="font-semibold text-[var(--accent-text)]">Pinned</span>
                  )}
                  {!msg.deleted && (
                    <span className="flex items-center gap-0.5 opacity-80 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100">
                      <button
                        type="button"
                        onClick={() => {
                          playUiSound('pop', soundEnabled);
                          setContextMsg(msg);
                        }}
                        aria-label="Open message actions"
                        className="grid min-h-[30px] min-w-[30px] place-items-center rounded-full hover:bg-[var(--fill-hover)] hover:text-[var(--label)] sm:min-h-[26px] sm:min-w-[26px] cursor-pointer"
                      >
                        <MoreHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      {canModerate && (
                        <button
                          type="button"
                          onClick={() => togglePinMessageDb(chat.id, msg.id, !msg.pinned)}
                          aria-label={msg.pinned ? 'Unpin message' : 'Pin message'}
                          className="grid min-h-[30px] min-w-[30px] place-items-center rounded-full hover:bg-[var(--fill-hover)] hover:text-[var(--label)] sm:min-h-[26px] sm:min-w-[26px] cursor-pointer"
                        >
                          <Pin className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      )}
                      {(canModerate || isMe) && (
                        <button
                          type="button"
                          onClick={() => softDeleteMessageDb(chat.id, msg.id)}
                          aria-label="Delete message"
                          className="grid min-h-[30px] min-w-[30px] place-items-center rounded-full hover:bg-[var(--danger-soft)] hover:text-[var(--danger)] sm:min-h-[26px] sm:min-w-[26px] cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </span>
                  )}
                </div>
              </div>
            );
          })
        )}
        {pendingMessages.map((pending) => (
          <div key={pending.id} className="animate-msg flex max-w-[84%] flex-col items-end self-end sm:max-w-[68%]">
            <div className="msg-bubble-outgoing safe-text rounded-[18px] rounded-ee-[6px] px-3.5 py-2.5 text-[14.5px] leading-[1.45] opacity-90">
              <span className="whitespace-pre-wrap break-words">{pending.text}</span>
            </div>
            <div className="mt-1 flex items-center gap-2 px-1 text-[11.5px] text-[var(--label-secondary)]">
              {pending.status === 'sending' && <><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[var(--accent-text)]" /> Sending…</>}
              {pending.status === 'sent' && 'Sent'}
              {pending.status === 'failed' && (
                <>
                  <span className="text-[var(--danger)]" title={pending.error}>Not sent · {pending.error || 'Connection issue'}</span>
                  <button
                    type="button"
                    onClick={() => void deliverPendingText(pending)}
                    className="font-semibold text-[var(--accent-text)] underline underline-offset-2"
                  >
                    Retry
                  </button>
                </>
              )}
            </div>
          </div>
        ))}
        <div ref={endRef} />
      </div>

      {error && (
        <div className="px-4 pb-2 sm:px-5">
          <Alert tone="danger">{error}</Alert>
        </div>
      )}

      {/* Floating Liquid Glass Composer Dock */}
      <div className="glass-bar relative shrink-0 border-t px-3 py-3 pb-[max(12px,env(safe-area-inset-bottom))] sm:px-5">
        {replyTarget && (
          <div className="glass-popover animate-sheet mb-2.5 flex items-center justify-between gap-2 rounded-[14px] px-3 py-2 text-[12.5px]">
            <div className="min-w-0">
              <span className="font-semibold text-[var(--accent-text)]">
                Replying to {replyTarget.sender}
              </span>
              <div className="truncate text-[var(--label-secondary)]">{replyTarget.text}</div>
            </div>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Cancel reply"
              onClick={() => setReplyTarget(null)}
              className="!h-7 !w-7 !rounded-full"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </div>
        )}

        {activePanel === 'actions' && (
          <div className="glass-popover animate-popup mb-3 grid grid-cols-3 gap-2 rounded-[var(--radius-md)] p-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex flex-col items-center gap-1.5 rounded-[var(--radius-sm)] px-2 py-3 text-[12.5px] font-medium text-[var(--label)] transition-all hover:bg-[var(--fill-hover)] active:scale-95 cursor-pointer"
            >
              <Paperclip className="h-4 w-4 text-[var(--accent-text)]" aria-hidden="true" />
              <span>File / Photo</span>
            </button>
            <button
              type="button"
              onClick={() => {
                playUiSound('pop', soundEnabled);
                setActivePanel('emoji');
              }}
              className="flex flex-col items-center gap-1.5 rounded-[var(--radius-sm)] px-2 py-3 text-[12.5px] font-medium text-[var(--label)] transition-all hover:bg-[var(--fill-hover)] active:scale-95 cursor-pointer"
            >
              <Smile className="h-4 w-4 text-[var(--accent-text)]" aria-hidden="true" />
              <span>Emoji</span>
            </button>
            <button
              type="button"
              onClick={() => {
                playUiSound('pop', soundEnabled);
                setActivePanel('game');
              }}
              className="flex flex-col items-center gap-1.5 rounded-[var(--radius-sm)] px-2 py-3 text-[12.5px] font-medium text-[var(--label)] transition-all hover:bg-[var(--fill-hover)] active:scale-95 cursor-pointer"
            >
              <Gamepad2 className="h-4 w-4 text-[var(--accent-text)]" aria-hidden="true" />
              <span>Play game</span>
            </button>
          </div>
        )}

        {activePanel === 'emoji' && (
          <div className="glass-popover animate-popup mb-3 flex flex-col gap-2 rounded-[var(--radius-md)] p-3">
            <div className="flex items-center justify-between px-1">
              <span className="text-[12px] font-semibold text-[var(--label-secondary)]">
                Quick reactions
              </span>
              <Button variant="ghost" size="sm" onClick={() => setActivePanel('none')} className="!px-2.5">
                Close
              </Button>
            </div>
            <div className="flex flex-wrap gap-1">
              {CUSTOM_EMOJIS.map((em) => (
                <button
                  key={em}
                  type="button"
                  onClick={() => {
                    setDraft((d) => d + em);
                    playUiSound('react', soundEnabled);
                  }}
                  className="grid h-10 w-10 place-items-center rounded-[var(--radius-sm)] text-[19px] transition-transform hover:scale-115 hover:bg-[var(--fill-hover)] active:scale-95 cursor-pointer"
                >
                  {em}
                </button>
              ))}
            </div>
          </div>
        )}

        {activePanel === 'game' && (
          <div className="glass-popover animate-popup mb-3 flex flex-col gap-2.5 rounded-[var(--radius-md)] p-3.5">
            <div className="flex items-center justify-between">
              <span className="text-[13px] font-semibold text-[var(--label)]">
                Invite to a live game
              </span>
              <Button variant="ghost" size="sm" onClick={() => setActivePanel('none')} className="!px-2.5">
                Close
              </Button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Button
                variant="primary"
                onClick={async () => {
                  setActivePanel('none');
                  await onStartGameInvite(chat, 'tictactoe');
                }}
              >
                Tic-tac-toe
              </Button>
              <Button
                variant="secondary"
                onClick={async () => {
                  setActivePanel('none');
                  await onStartGameInvite(chat, 'connect4');
                }}
              >
                Connect Four
              </Button>
            </div>
            <Button
              fullWidth
              variant="primary"
              onClick={async () => {
                setActivePanel('none');
                await onStartGameInvite(chat, 'highcard');
              }}
            >
              <Sparkles className="me-2 h-4 w-4" /> High Card Duel · Play in chat
            </Button>
            <Button
              fullWidth
              variant="secondary"
              onClick={() => {
                setActivePanel('none');
                setTruthOrDareOpen(true);
              }}
            >
              <Sparkles className="me-2 h-4 w-4" /> Truth or Dare · Play together
            </Button>
          </div>
        )}

        {activePanel === 'voice' && (
          <div className="glass-popover animate-popup mb-3 flex flex-col gap-3 rounded-[var(--radius-md)] p-4">
            <div className="flex items-center justify-between">
              <span className="text-[13px] font-semibold text-[var(--label)]">
                Voice note modulation
              </span>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  if (recording) stopRecording();
                  setActivePanel('none');
                }}
                className="!px-2.5"
              >
                Close
              </Button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {VOICE_EFFECTS.map((ef) => (
                <Button
                  key={ef.id}
                  size="sm"
                  variant={voiceEffect === ef.id ? 'primary' : 'secondary'}
                  onClick={() => {
                    setVoiceEffect(ef.id);
                    if (soundEnabled) playVoicePreviewChime(ef.id);
                  }}
                >
                  {ef.label}
                </Button>
              ))}
            </div>
            <div className="flex items-center justify-between gap-2 rounded-[12px] border border-[var(--separator)] bg-[var(--fill-tertiary)] px-3 py-2 text-[12px] text-[var(--label-secondary)]">
              <div className="flex items-center gap-2">
                {recording ? (
                  <div className="flex h-4 items-center gap-[2px]" aria-hidden="true">
                    {[0, 1, 2, 3, 4].map((bi) => (
                      <span
                        key={bi}
                        className="wave-bar-live h-3.5 w-[2.5px] rounded-full bg-[var(--danger)]"
                        style={{ animationDelay: `${bi * 100}ms` }}
                      />
                    ))}
                  </div>
                ) : (
                  <Volume2 className="h-3.5 w-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                )}
                <span>
                  {recording
                    ? `Recording · ${recordSec}s / 20s`
                    : `Preset: ${VOICE_EFFECTS.find((v) => v.id === voiceEffect)?.label ?? 'Natural'}`}
                </span>
              </div>
              {!recording && (
                <button
                  type="button"
                  onClick={() => playVoicePreviewChime(voiceEffect)}
                  className="font-semibold text-[var(--accent-text)] hover:underline cursor-pointer"
                >
                  Preview tone
                </button>
              )}
            </div>
            <Button
              size="lg"
              fullWidth
              variant={recording ? 'destructive' : 'primary'}
              onClick={recording ? stopRecording : startRecording}
              leadingIcon={
                recording ? (
                  <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                ) : (
                  <Mic className="h-4 w-4" aria-hidden="true" />
                )
              }
            >
              {recording ? (
                <span className="font-mono-tabular">Stop & send ({recordSec}s)</span>
              ) : (
                <span>Record voice note (max 20s)</span>
              )}
            </Button>
          </div>
        )}

        <form onSubmit={handleSend} className="flex items-center gap-1.5 sm:gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,application/pdf,.txt,.doc,.docx"
            className="hidden"
            onChange={handleFileChange}
          />
          <Button
            variant={activePanel !== 'none' && activePanel !== 'voice' ? 'tinted' : 'secondary'}
            size="icon"
            onClick={() => {
              playUiSound('pop', soundEnabled);
              setActivePanel((p) => (p === 'actions' ? 'none' : 'actions'));
            }}
            aria-label="More message actions"
            aria-expanded={activePanel === 'actions'}
            className="!h-10 !w-10 !rounded-full sm:!h-11 sm:!w-11"
          >
            <Plus className={`h-4 w-4 transition-transform duration-200 ${activePanel === 'actions' ? 'rotate-45' : ''}`} />
          </Button>
          <input
            className="hig-input h-10 min-w-0 flex-1 !rounded-full px-3.5 text-[14.5px] sm:h-11 sm:px-4"
            type="text"
            aria-label="Message"
            placeholder={`Message ${chat.name}...`}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
          />
          <Button
            variant={activePanel === 'voice' || recording ? 'tinted' : 'secondary'}
            size="icon"
            onClick={() => {
              playUiSound('pop', soundEnabled);
              setActivePanel((p) => (p === 'voice' ? 'none' : 'voice'));
            }}
            aria-label="Record voice note"
            aria-expanded={activePanel === 'voice'}
            className="!h-10 !w-10 !rounded-full sm:!h-11 sm:!w-11"
          >
            <Mic className="h-4 w-4" aria-hidden="true" />
          </Button>
          <Button
            type="submit"
            variant="primary"
            disabled={sending || !draft.trim()}
            loading={sending}
            aria-label="Send message"
            className="!h-10 !w-10 !rounded-full !p-0 sm:!h-11 sm:!w-auto sm:!px-5"
          >
            {!sending && <Send className="h-4 w-4 sm:hidden" aria-hidden="true" />}
            <span className="hidden sm:inline">Send</span>
          </Button>
        </form>
      </div>

      {/* Native iOS-style floating Message Context Popup UX Card */}
      <MessageContextPopup
        open={Boolean(contextMsg)}
        senderName={contextMsg?.senderName || ''}
        previewText={contextMsg ? getDisplayBody(contextMsg) : ''}
        isMe={contextMsg?.senderId === me.uid}
        isPinned={Boolean(contextMsg?.pinned)}
        canModerate={canModerate}
        canDelete={Boolean(contextMsg && (canModerate || contextMsg.senderId === me.uid))}
        isReadByPeer={Boolean(contextMsg && contextMsg.readBy.some((id) => id !== me.uid))}
        isEncrypted={Boolean(contextMsg && contextMsg.kind === 'e2ee')}
        copied={Boolean(contextMsg && copiedId === contextMsg.id)}
        myReactions={
          contextMsg
            ? Object.entries(reactions[contextMsg.id] ?? {})
                .filter(([, uids]) => uids.includes(me.uid))
                .map(([emoji]) => emoji)
            : []
        }
        onReact={(emoji) => {
          if (contextMsg) handleToggleReaction(contextMsg.id, emoji);
        }}
        onReply={() => {
          if (!contextMsg) return;
          setReplyTarget({
            sender: contextMsg.senderId === me.uid ? 'You' : contextMsg.senderName,
            text: getDisplayBody(contextMsg),
          });
        }}
        onCopy={async () => {
          if (!contextMsg) return;
          const text = getDisplayBody(contextMsg);
          try {
            await navigator.clipboard.writeText(text);
          } catch {
            // Ignore clipboard restriction
          }
          setCopiedId(contextMsg.id);
          playUiSound('tap', soundEnabled);
          window.setTimeout(() => setCopiedId((cur) => (cur === contextMsg.id ? null : cur)), 1600);
        }}
        onTogglePin={() => {
          if (contextMsg) togglePinMessageDb(chat.id, contextMsg.id, !contextMsg.pinned);
        }}
        onDelete={() => {
          if (contextMsg) softDeleteMessageDb(chat.id, contextMsg.id);
        }}
        onClose={() => setContextMsg(null)}
      />

      {/* In-chat Encryption Verification Popup UX Card */}
      <SecurityVerificationPopup
        open={securityOpen}
        chatName={chat.name}
        isEncrypted={isEncryptedDirect}
        peerPublicKeyJwk={peerPublicKeyJwk}
        onClose={() => setSecurityOpen(false)}
      />
    </div>
  );
}
