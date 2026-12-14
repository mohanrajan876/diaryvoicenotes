import { useMemo, useState } from 'react';
import { Check, Copy, ExternalLink, Lock, Share2, ShieldOff } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import {
  LIFE_CHAPTERS,
  type DiaryEntryFull,
  type SharedMemoryRecord,
} from '../types.ts';

interface LifeJourneyViewProps {
  entries: DiaryEntryFull[];
  shares: SharedMemoryRecord[];
  onRefresh: () => Promise<void>;
  onRecordForChapter: () => void;
  onOpenSharedToken: (token: string) => void;
}

export function LifeJourneyView({
  entries,
  shares,
  onRefresh,
  onRecordForChapter,
  onOpenSharedToken,
}: LifeJourneyViewProps) {
  const [activeChapter, setActiveChapter] = useState<string>(LIFE_CHAPTERS[0]);
  const [collectionTitle, setCollectionTitle] = useState('');
  const [recipientNote, setRecipientNote] = useState('');
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [consentConfirmed, setConsentConfirmed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [copiedToken, setCopiedToken] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const chapterCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const ch of LIFE_CHAPTERS) map.set(ch, 0);
    for (const e of entries) {
      map.set(e.lifeChapter, (map.get(e.lifeChapter) || 0) + 1);
    }
    return map;
  }, [entries]);

  const chapterEntries = useMemo(
    () => entries.filter((e) => e.lifeChapter === activeChapter),
    [entries, activeChapter],
  );

  const toggleShareEntry = (id: number) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const handleCreateShare = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!consentConfirmed) {
      setErrorMsg('Please confirm consent before generating a family share link.');
      return;
    }
    if (selectedIds.length === 0) {
      setErrorMsg('Select at least one memory to include in this collection.');
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await authFetch('/api/shares', {
        method: 'POST',
        body: JSON.stringify({
          collectionTitle:
            collectionTitle.trim() || `${activeChapter} — Family Keepsake`,
          recipientNote: recipientNote.trim(),
          lifeChapter: activeChapter,
          diaryEntryIds: selectedIds,
          consentConfirmed: true,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Could not create share link.');
      setCollectionTitle('');
      setRecipientNote('');
      setSelectedIds([]);
      setConsentConfirmed(false);
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create share link.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRevokeShare = async (id: number) => {
    try {
      await authFetch(`/api/shares/${id}`, { method: 'DELETE' });
      await onRefresh();
    } catch {
      setErrorMsg('Failed to revoke share link.');
    }
  };

  const copyShareUrl = (token: string) => {
    const url = `${window.location.origin}/?share=${token}`;
    navigator.clipboard.writeText(url).catch(() => {});
    setCopiedToken(token);
    setTimeout(() => setCopiedToken(null), 2000);
  };

  return (
    <div className="space-y-10">
      <div className="border-b border-[#E5DDD0] pb-6">
        <p className="text-xs font-medium tracking-widest uppercase text-[#78716C]">
          Family &amp; Future Generations
        </p>
        <h1 className="font-serif-display mt-2 text-3xl font-semibold text-[#1C1917]">
          My Life Journey
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-[#57534E]">
          Organize your memories across the chapters of your life so children and grandchildren can experience where you came from, what you learned, and what mattered most.
        </p>
      </div>

      {/* 8 Life Chapters Grid */}
      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {LIFE_CHAPTERS.map((chapter, idx) => {
          const isActive = activeChapter === chapter;
          const count = chapterCounts.get(chapter) || 0;
          return (
            <button
              key={chapter}
              type="button"
              onClick={() => setActiveChapter(chapter)}
              className={`flex flex-col justify-between rounded-xl border p-4 text-left transition-colors ${
                isActive
                  ? 'border-[#9A4D21] bg-white'
                  : 'border-[#E5DDD0] bg-[#FBF9F5] hover:bg-white'
              }`}
            >
              <span className="font-mono-tabular text-xs text-[#78716C]">
                {String(idx + 1).padStart(2, '0')} · {count}{' '}
                {count === 1 ? 'memory' : 'memories'}
              </span>
              <span className="font-serif-display mt-2 text-base font-semibold text-[#1C1917]">
                {chapter}
              </span>
            </button>
          );
        })}
      </section>

      {/* Selected Chapter Memories */}
      <section className="rounded-xl border border-[#E5DDD0] bg-white p-6 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E5DDD0] pb-4">
          <div>
            <h2 className="font-serif-display text-2xl font-semibold text-[#1C1917]">
              {activeChapter}
            </h2>
            <p className="mt-1 text-xs text-[#78716C]">
              {chapterEntries.length} preserved{' '}
              {chapterEntries.length === 1 ? 'entry' : 'entries'} in this chapter
            </p>
          </div>
          <button
            type="button"
            onClick={onRecordForChapter}
            className="rounded-lg bg-[#9A4D21] px-4 py-2 text-xs font-medium text-white hover:bg-[#7C3A16]"
          >
            Add Voice Memory
          </button>
        </div>

        {chapterEntries.length === 0 ? (
          <p className="mt-6 text-sm text-[#57534E]">
            No memories recorded in “{activeChapter}” yet. Record a voice note or reassign an existing memory from your Timeline.
          </p>
        ) : (
          <div className="mt-6 space-y-6">
            {chapterEntries.map((entry) => (
              <div
                key={entry.id}
                className="border-b border-[#E5DDD0] pb-6 last:border-b-0 last:pb-0"
              >
                <p className="font-mono-tabular text-xs text-[#78716C]">
                  {entry.memoryDate}
                </p>
                <h3 className="font-serif-display mt-1 text-xl font-semibold text-[#1C1917]">
                  {entry.title}
                </h3>
                <p className="mt-2 max-w-prose text-sm leading-relaxed text-[#292524]">
                  {entry.diaryContent}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Share Family Collection */}
      <section className="grid gap-8 rounded-xl border border-[#E5DDD0] bg-white p-6 sm:p-8 lg:grid-cols-12">
        <form onSubmit={handleCreateShare} className="space-y-4 lg:col-span-6">
          <div className="flex items-center gap-2 text-xs font-semibold tracking-wider uppercase text-[#78716C]">
            <Share2 className="h-4 w-4 text-[#9A4D21]" aria-hidden="true" />
            <span>Share Selected Family Collection</span>
          </div>
          <h2 className="font-serif-display text-2xl font-semibold text-[#1C1917]">
            Create a private family keepsake link
          </h2>
          <p className="text-sm text-[#57534E]">
            Your diary stays private by default. Only memories you explicitly select and consent to share are visible via the generated link.
          </p>

          <div>
            <label className="block text-xs font-medium text-[#57534E]">
              Collection Title
            </label>
            <input
              type="text"
              value={collectionTitle}
              onChange={(e) => setCollectionTitle(e.target.value)}
              placeholder="e.g., Letters & Stories for Our Children"
              className="mt-1.5 w-full rounded-lg border border-[#D6CEBE] bg-[#FBF9F5] px-3 py-2 text-sm text-[#1C1917]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#57534E]">
              Personal Note to Family / Future Generations
            </label>
            <textarea
              rows={3}
              value={recipientNote}
              onChange={(e) => setRecipientNote(e.target.value)}
              placeholder="Whenever you want to hear how our younger years felt, read these moments..."
              className="mt-1.5 w-full rounded-lg border border-[#D6CEBE] bg-[#FBF9F5] p-3 text-sm text-[#1C1917]"
            />
          </div>

          <div>
            <p className="text-xs font-medium text-[#57534E]">
              Select Memories to Include ({selectedIds.length} selected)
            </p>
            <div className="mt-1.5 max-h-44 space-y-1.5 overflow-y-auto rounded-lg border border-[#E5DDD0] bg-[#FBF9F5] p-2">
              {entries.length === 0 ? (
                <p className="p-2 text-xs text-[#78716C]">No memories available yet.</p>
              ) : (
                entries.map((entry) => {
                  const checked = selectedIds.includes(entry.id);
                  return (
                    <label
                      key={entry.id}
                      className="flex cursor-pointer items-center gap-2.5 rounded px-2 py-1.5 text-xs hover:bg-white"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleShareEntry(entry.id)}
                        className="accent-[#9A4D21]"
                      />
                      <span className="font-mono-tabular text-[#78716C]">
                        {entry.memoryDate}
                      </span>
                      <span className="truncate font-medium text-[#1C1917]">
                        {entry.title}
                      </span>
                    </label>
                  );
                })
              )}
            </div>
          </div>

          <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-[#E5DDD0] bg-[#FBF9F5] p-3 text-xs text-[#292524]">
            <input
              type="checkbox"
              checked={consentConfirmed}
              onChange={(e) => setConsentConfirmed(e.target.checked)}
              className="mt-0.5 accent-[#9A4D21]"
            />
            <span>
              I confirm my explicit consent to share these selected private memories with authorized family members who receive this link.
            </span>
          </label>

          {errorMsg && (
            <p className="text-xs font-medium text-[#991B1B]">{errorMsg}</p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="rounded-lg bg-[#9A4D21] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#7C3A16] disabled:opacity-60"
          >
            {submitting ? 'Generating Secure Link...' : 'Create Family Share Link'}
          </button>
        </form>

        {/* Active Shared Links */}
        <div className="border-t border-[#E5DDD0] pt-6 lg:col-span-6 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-8">
          <div className="flex items-center gap-2 text-xs font-semibold tracking-wider uppercase text-[#78716C]">
            <Lock className="h-4 w-4 text-[#3F6248]" aria-hidden="true" />
            <span>Your Shared Collections</span>
          </div>

          {shares.length === 0 ? (
            <p className="mt-4 text-sm text-[#57534E]">
              You haven’t shared any collections yet. All of your memories remain completely private.
            </p>
          ) : (
            <div className="mt-4 space-y-4">
              {shares.map((s) => (
                <div
                  key={s.id}
                  className="rounded-lg border border-[#E5DDD0] bg-[#FBF9F5] p-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="font-serif-display text-base font-semibold text-[#1C1917]">
                        {s.collectionTitle}
                      </h3>
                      <p className="mt-0.5 text-xs text-[#78716C]">
                        {s.lifeChapter} · {s.isActive ? 'Active link' : 'Revoked'}
                      </p>
                    </div>
                    {s.isActive && (
                      <button
                        type="button"
                        onClick={() => handleRevokeShare(s.id)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#991B1B] hover:underline"
                      >
                        <ShieldOff className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Revoke</span>
                      </button>
                    )}
                  </div>

                  {s.isActive && (
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => copyShareUrl(s.shareToken)}
                        className="inline-flex items-center gap-1.5 rounded border border-[#D6CEBE] bg-white px-3 py-1.5 text-xs font-medium text-[#1C1917] hover:bg-[#F2EDE4]"
                      >
                        {copiedToken === s.shareToken ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-[#3F6248]" />
                            <span>Copied Link</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            <span>Copy Share Link</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenSharedToken(s.shareToken)}
                        className="inline-flex items-center gap-1.5 rounded border border-[#D6CEBE] bg-white px-3 py-1.5 text-xs font-medium text-[#9A4D21] hover:bg-[#F2EDE4]"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        <span>Preview Shared View</span>
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
