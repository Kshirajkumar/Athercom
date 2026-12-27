import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import type { ChatThread, SearchMediaItem } from '../types';
import { splitHighlightParts } from '../utils/logic';
import { DetailPageLayout } from './layout/PageShell';
import { Avatar, EmptyState, ListSection, PageHeader, SearchField, SegmentedControl } from './ui';

type SearchTab = 'messages' | 'media' | 'files' | 'links';

interface SearchScreenProps {
  chats: ChatThread[];
  searchItems: SearchMediaItem[];
  initialQuery?: string;
  onBack: () => void;
  onOpenChat: (chatId: string) => void;
}

function HighlightedText({ text, query }: { text: string; query: string }) {
  const parts = splitHighlightParts(text, query);
  return (
    <>
      {parts.map((part, idx) =>
        part.match ? (
          <mark key={idx} className="search-highlight">
            {part.text}
          </mark>
        ) : (
          <span key={idx}>{part.text}</span>
        )
      )}
    </>
  );
}

export function SearchScreen({
  chats,
  searchItems,
  initialQuery = '',
  onBack,
  onOpenChat,
}: SearchScreenProps) {
  const [query, setQuery] = useState(initialQuery);
  const [tab, setTab] = useState<SearchTab>('messages');

  const messageResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    const results: Array<{
      id: string;
      name: string;
      initial: string;
      text: string;
      time: string;
      chatId: string;
    }> = [];
    const seenKeys = new Set<string>();

    for (const chat of chats) {
      for (const msg of chat.messages) {
        if (!msg.text) continue;
        const lower = msg.text.toLowerCase();
        if (q && !lower.includes(q) && !chat.name.toLowerCase().includes(q)) continue;
        const key = `${chat.id}:${lower}`;
        if (seenKeys.has(key)) continue;
        seenKeys.add(key);
        results.push({
          id: msg.id,
          name: chat.name,
          initial: chat.initial,
          text: msg.text,
          time: msg.time,
          chatId: chat.id,
        });
      }
    }

    return results;
  }, [chats, query]);

  const secondaryResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    return searchItems.filter((item) => {
      if (item.category !== tab) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.detail.toLowerCase().includes(q) ||
        item.source.toLowerCase().includes(q)
      );
    });
  }, [searchItems, tab, query]);

  return (
    <DetailPageLayout
      maxWidthClass="max-w-[680px]"
      header={<PageHeader title="Search" onBack={onBack} backLabel="Back" />}
    >
      <div className="flex flex-col gap-3">
        <SearchField
          ariaLabel="Search conversations"
          placeholder="Search conversations and recent messages..."
          value={query}
          onChange={setQuery}
        />

        <SegmentedControl
          ariaLabel="Search category"
          value={tab}
          onChange={setTab}
          compact
          options={[
            { value: 'messages', label: 'Messages' },
            { value: 'media', label: 'Media' },
            { value: 'files', label: 'Files' },
            { value: 'links', label: 'Links' },
          ]}
        />
      </div>

      {tab === 'messages' ? (
        messageResults.length === 0 ? (
          <EmptyState
            icon={<Search className="h-5 w-5" aria-hidden="true" />}
            title={query.trim() ? 'No matching conversations' : 'No synced messages yet'}
            description={
              query.trim()
                ? `No loaded conversation matched "${query.trim()}". Try a contact name or phrase.`
                : 'Send a message in any chat and it will appear here for quick lookup.'
            }
          />
        ) : (
          <ListSection>
            {messageResults.map((res) => (
              <button
                key={res.id}
                type="button"
                onClick={() => onOpenChat(res.chatId)}
                className="flex w-full items-center gap-3 px-4 py-3 text-start transition-colors hover:bg-[var(--fill-hover)] cursor-pointer"
              >
                <Avatar glyph={res.initial} />
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-[14.5px] font-semibold text-[var(--label)]">
                    {res.name}
                  </span>
                  <span className="truncate text-[13px] text-[var(--label-secondary)]">
                    <HighlightedText text={res.text} query={query} />
                  </span>
                </div>
                {res.time && (
                  <span className="shrink-0 font-mono-tabular text-[12px] text-[var(--label-tertiary)]">
                    {res.time}
                  </span>
                )}
              </button>
            ))}
          </ListSection>
        )
      ) : secondaryResults.length === 0 ? (
        <EmptyState
          icon={<Search className="h-5 w-5" aria-hidden="true" />}
          title={`No ${tab} indexed yet`}
          description={`Shared ${tab} from your active chats will show up here.`}
        />
      ) : (
        <ListSection>
          {secondaryResults.map((item) => (
            <div key={item.id} className="flex items-center gap-3 px-4 py-3">
              <Avatar glyph={item.initial} />
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-[14.5px] font-semibold text-[var(--label)]">
                  <HighlightedText text={item.title} query={query} />
                </span>
                <span className="truncate text-[12.5px] text-[var(--label-secondary)]">
                  {item.source} · {item.detail}
                </span>
              </div>
              <span className="shrink-0 font-mono-tabular text-[12px] text-[var(--label-tertiary)]">
                {item.time}
              </span>
            </div>
          ))}
        </ListSection>
      )}
    </DetailPageLayout>
  );
}
