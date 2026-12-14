import { useMemo, useState } from 'react';
import {
  BookOpen,
  Edit3,
  Film,
  ImagePlus,
  Search,
  Trash2,
  Volume2,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import {
  LIFE_CHAPTERS,
  STORY_STYLES,
  type DiaryEntryFull,
  type GeneratedVideoRecord,
  type MemoryCategory,
} from '../types.ts';

interface TimelineViewProps {
  entries: DiaryEntryFull[];
  categories: MemoryCategory[];
  videos: GeneratedVideoRecord[];
  onRefresh: () => Promise<void>;
  onCreateVideoFromEntry: (entryId: number) => void;
}

export function TimelineView({
  entries,
  categories,
  videos,
  onRefresh,
  onCreateVideoFromEntry,
}: TimelineViewProps) {
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [dateGranularity, setDateGranularity] = useState<
    'all' | 'day' | 'month' | 'year'
  >('all');
  const [dateFilterValue, setDateFilterValue] = useState('');

  // Editing & Story generation states
  const [editingEntryId, setEditingEntryId] = useState<number | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editContent, setEditContent] = useState('');
  const [editChapter, setEditChapter] = useState('');
  const [editTags, setEditTags] = useState('');
  const [savingId, setSavingId] = useState<number | null>(null);

  const [storyStyleByEntry, setStoryStyleByEntry] = useState<
    Record<number, string>
  >({});
  const [generatingStoryId, setGeneratingStoryId] = useState<number | null>(
    null,
  );
  const [uploadingPhotoId, setUploadingPhotoId] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const availableYears = useMemo(() => {
    const yrs = new Set(entries.map((e) => e.memoryDate.slice(0, 4)));
    return Array.from(yrs).sort((a, b) => b.localeCompare(a));
  }, [entries]);

  const filteredEntries = useMemo(() => {
    return entries.filter((entry) => {
      if (selectedCategory !== 'all') {
        const catMatch =
          entry.category?.slug === selectedCategory ||
          entry.category?.name.toLowerCase() === selectedCategory.toLowerCase();
        const tagMatch = entry.tags.some(
          (t) => t.toLowerCase() === selectedCategory.toLowerCase(),
        );
        if (!catMatch && !tagMatch) return false;
      }

      if (dateGranularity === 'day' && dateFilterValue) {
        if (entry.memoryDate !== dateFilterValue) return false;
      } else if (dateGranularity === 'month' && dateFilterValue) {
        if (!entry.memoryDate.startsWith(dateFilterValue)) return false;
      } else if (dateGranularity === 'year' && dateFilterValue) {
        if (!entry.memoryDate.startsWith(dateFilterValue)) return false;
      }

      if (search.trim()) {
        const q = search.toLowerCase();
        const haystack = [
          entry.title,
          entry.diaryContent,
          entry.shortSummary,
          entry.lifeChapter,
          ...entry.tags,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }

      return true;
    });
  }, [entries, selectedCategory, dateGranularity, dateFilterValue, search]);

  const startEdit = (entry: DiaryEntryFull) => {
    setEditingEntryId(entry.id);
    setEditTitle(entry.title);
    setEditContent(entry.diaryContent);
    setEditChapter(entry.lifeChapter);
    setEditTags(entry.tags.join(', '));
  };

  const saveEdit = async (entryId: number) => {
    setSavingId(entryId);
    setErrorMsg(null);
    try {
      const res = await authFetch(`/api/diary-entries/${entryId}`, {
        method: 'PUT',
        body: JSON.stringify({
          title: editTitle,
          diaryContent: editContent,
          lifeChapter: editChapter,
          tags: editTags
            .split(',')
            .map((t) => t.trim())
            .filter(Boolean),
        }),
      });
      if (!res.ok) {
        const d = (await res.json()) as { error?: string };
        throw new Error(d.error || 'Failed to update memory.');
      }
      setEditingEntryId(null);
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not update entry.');
    } finally {
      setSavingId(null);
    }
  };

  const handleDeleteEntry = async (entryId: number) => {
    setErrorMsg(null);
    try {
      const res = await authFetch(`/api/diary-entries/${entryId}`, {
        method: 'DELETE',
      });
      if (!res.ok) throw new Error('Could not delete diary entry.');
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete entry.');
    }
  };

  const handleGenerateStory = async (entryId: number) => {
    setGeneratingStoryId(entryId);
    setErrorMsg(null);
    const style = storyStyleByEntry[entryId] || STORY_STYLES[1];
    try {
      const res = await authFetch(`/api/diary-entries/${entryId}/stories`, {
        method: 'POST',
        body: JSON.stringify({ style }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Failed to generate story.');
      await onRefresh();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to generate story.',
      );
    } finally {
      setGeneratingStoryId(null);
    }
  };

  const handlePhotoUpload = async (
    entry: DiaryEntryFull,
    ev: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = ev.target.files?.[0];
    if (!file) return;
    setUploadingPhotoId(entry.id);
    setErrorMsg(null);
    try {
      const form = new FormData();
      form.append('photo', file);
      form.append('diaryEntryId', String(entry.id));
      form.append('caption', entry.title);
      form.append('takenDate', entry.memoryDate);

      const res = await authFetch('/api/photos', {
        method: 'POST',
        body: form,
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Photo upload failed.');
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to upload photo.');
    } finally {
      setUploadingPhotoId(null);
    }
  };

  const categoryButtons = [
    { slug: 'all', name: 'All Memories' },
    ...(categories.length > 0
      ? categories
      : [
          { slug: 'family', name: 'Family' },
          { slug: 'college', name: 'College' },
          { slug: 'friends', name: 'Friends' },
          { slug: 'travel', name: 'Travel' },
          { slug: 'achievements', name: 'Achievements' },
          { slug: 'special-occasions', name: 'Special Occasions' },
        ]),
  ];

  return (
    <div className="space-y-8">
      <div className="border-b border-[#E5DDD0] pb-6">
        <p className="text-xs font-medium tracking-widest uppercase text-[#78716C]">
          Chronological Archive
        </p>
        <h1 className="font-serif-display mt-2 text-3xl font-semibold text-[#1C1917]">
          Lifetime Memory Timeline
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-[#57534E]">
          Every voice recording, photograph, written entry, AI story, and memory film arranged across time.
        </p>
      </div>

      {/* Filters Toolbar */}
      <div className="space-y-4 rounded-xl border border-[#E5DDD0] bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="relative min-w-[220px] flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#78716C]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search titles, stories, or tags..."
              className="w-full rounded-lg border border-[#D6CEBE] bg-[#FBF9F5] py-2 pr-3 pl-9 text-sm text-[#1C1917] focus:border-[#9A4D21] focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-[#E5DDD0] bg-[#F2EDE4] p-1">
              {(['all', 'day', 'month', 'year'] as const).map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => {
                    setDateGranularity(g);
                    setDateFilterValue('');
                  }}
                  className={`whitespace-nowrap rounded-md px-3 py-1 text-xs font-medium capitalize transition-colors ${
                    dateGranularity === g
                      ? 'bg-white text-[#1C1917] shadow-xs'
                      : 'text-[#57534E] hover:text-[#1C1917]'
                  }`}
                >
                  {g === 'all' ? 'All Dates' : g}
                </button>
              ))}
            </div>

            {dateGranularity === 'day' && (
              <input
                type="date"
                value={dateFilterValue}
                onChange={(e) => setDateFilterValue(e.target.value)}
                className="font-mono-tabular rounded-lg border border-[#D6CEBE] bg-[#FBF9F5] px-3 py-1.5 text-xs text-[#1C1917]"
              />
            )}
            {dateGranularity === 'month' && (
              <input
                type="month"
                value={dateFilterValue}
                onChange={(e) => setDateFilterValue(e.target.value)}
                className="font-mono-tabular rounded-lg border border-[#D6CEBE] bg-[#FBF9F5] px-3 py-1.5 text-xs text-[#1C1917]"
              />
            )}
            {dateGranularity === 'year' && (
              <select
                value={dateFilterValue}
                onChange={(e) => setDateFilterValue(e.target.value)}
                className="font-mono-tabular rounded-lg border border-[#D6CEBE] bg-[#FBF9F5] px-3 py-1.5 text-xs text-[#1C1917]"
              >
                <option value="">All Years</option>
                {availableYears.map((yr) => (
                  <option key={yr} value={yr}>
                    {yr}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        {/* Category Filter Buttons */}
        <div className="flex flex-wrap items-center gap-1.5 border-t border-[#E5DDD0] pt-3">
          {categoryButtons.map((cat) => {
            const active = selectedCategory === cat.slug;
            return (
              <button
                key={cat.slug}
                type="button"
                onClick={() => setSelectedCategory(cat.slug)}
                className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-[#9A4D21] text-white'
                    : 'bg-[#F2EDE4] text-[#57534E] hover:text-[#1C1917]'
                }`}
              >
                {cat.name}
              </button>
            );
          })}
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-lg border border-[#B91C1C]/30 bg-[#FEF2F2] px-4 py-3 text-sm text-[#991B1B]"
        >
          {errorMsg}
        </div>
      )}

      {filteredEntries.length === 0 ? (
        <div className="rounded-xl border border-[#E5DDD0] bg-white p-10 text-center">
          <p className="font-serif-display text-xl font-semibold text-[#1C1917]">
            No memories match these filters
          </p>
          <p className="mt-2 text-sm text-[#57534E]">
            Try clearing your date or category filter, or record a new voice note to begin this chapter.
          </p>
        </div>
      ) : (
        <div className="space-y-8">
          {filteredEntries.map((entry) => {
            const isEditing = editingEntryId === entry.id;
            const currentStoryStyle =
              storyStyleByEntry[entry.id] || STORY_STYLES[1];

            return (
              <article
                key={entry.id}
                className="rounded-xl border border-[#E5DDD0] bg-white p-6 sm:p-8"
              >
                {/* Unboxed metadata header (zero-pill discipline) */}
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#78716C]">
                    <span className="font-mono-tabular font-medium text-[#1C1917]">
                      {entry.memoryDate}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{entry.category?.name || 'Personal'}</span>
                    <span aria-hidden="true">·</span>
                    <span>{entry.lifeChapter}</span>
                    {entry.emotions.length > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{entry.emotions.join(', ')}</span>
                      </>
                    )}
                    {entry.tags.length > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{entry.tags.map((t) => `#${t}`).join(' ')}</span>
                      </>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#E5DDD0] px-3 py-1.5 text-xs font-medium text-[#57534E] hover:bg-[#F2EDE4] hover:text-[#1C1917]">
                      <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        {uploadingPhotoId === entry.id
                          ? 'Uploading...'
                          : 'Add Photo'}
                      </span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={(e) => handlePhotoUpload(entry, e)}
                        className="sr-only"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => onCreateVideoFromEntry(entry.id)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5DDD0] px-3 py-1.5 text-xs font-medium text-[#57534E] hover:bg-[#F2EDE4] hover:text-[#1C1917]"
                    >
                      <Film className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Make Video</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        isEditing ? setEditingEntryId(null) : startEdit(entry)
                      }
                      aria-label="Edit memory"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5DDD0] px-3 py-1.5 text-xs font-medium text-[#57534E] hover:bg-[#F2EDE4] hover:text-[#1C1917]"
                    >
                      <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{isEditing ? 'Cancel' : 'Edit'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteEntry(entry.id)}
                      aria-label="Delete memory"
                      className="inline-flex items-center rounded-lg border border-[#E5DDD0] p-1.5 text-[#78716C] hover:border-[#B91C1C]/40 hover:text-[#B91C1C]"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                {isEditing ? (
                  <div className="mt-5 space-y-4 border-t border-[#E5DDD0] pt-5">
                    <input
                      type="text"
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      className="font-serif-display w-full rounded-lg border border-[#D6CEBE] bg-[#FBF9F5] px-3 py-2 text-xl font-semibold text-[#1C1917]"
                    />
                    <textarea
                      rows={5}
                      value={editContent}
                      onChange={(e) => setEditContent(e.target.value)}
                      className="w-full rounded-lg border border-[#D6CEBE] bg-[#FBF9F5] p-3 text-sm leading-relaxed text-[#1C1917]"
                    />
                    <div className="grid gap-3 sm:grid-cols-2">
                      <select
                        value={editChapter}
                        onChange={(e) => setEditChapter(e.target.value)}
                        className="rounded-lg border border-[#D6CEBE] bg-[#FBF9F5] px-3 py-2 text-sm text-[#1C1917]"
                      >
                        <option value="Daily Life">Daily Life</option>
                        {LIFE_CHAPTERS.map((ch) => (
                          <option key={ch} value={ch}>
                            {ch}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={editTags}
                        onChange={(e) => setEditTags(e.target.value)}
                        placeholder="comma, separated, tags"
                        className="rounded-lg border border-[#D6CEBE] bg-[#FBF9F5] px-3 py-2 text-sm text-[#1C1917]"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={savingId === entry.id}
                      onClick={() => saveEdit(entry.id)}
                      className="rounded-lg bg-[#9A4D21] px-4 py-2 text-sm font-medium text-white hover:bg-[#7C3A16]"
                    >
                      {savingId === entry.id ? 'Saving...' : 'Save Changes'}
                    </button>
                  </div>
                ) : (
                  <div className="mt-3">
                    <h2 className="font-serif-display text-2xl font-semibold text-[#1C1917]">
                      {entry.title}
                    </h2>
                    <p className="mt-3 max-w-prose text-base leading-relaxed text-[#292524]">
                      {entry.diaryContent}
                    </p>

                    {entry.highlights.length > 0 && (
                      <ul className="mt-4 list-disc space-y-1 pl-5 text-sm text-[#57534E]">
                        {entry.highlights.map((h, i) => (
                          <li key={i}>{h}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}

                {/* Original Audio Player */}
                {entry.voiceRecording && (
                  <div className="mt-5 flex flex-wrap items-center gap-4 border-t border-[#E5DDD0] pt-4">
                    <div className="flex items-center gap-2 text-xs font-medium text-[#57534E]">
                      <Volume2 className="h-4 w-4 text-[#9A4D21]" aria-hidden="true" />
                      <span>Original Voice Recording</span>
                      <span className="font-mono-tabular text-[#78716C]">
                        ({entry.voiceRecording.durationSeconds}s)
                      </span>
                    </div>
                    <audio
                      controls
                      src={entry.voiceRecording.audioUrl}
                      className="h-9 max-w-full flex-1 sm:max-w-sm"
                    />
                  </div>
                )}

                {/* Attached Photographs */}
                {entry.photos.length > 0 && (
                  <div className="mt-6 grid gap-4 border-t border-[#E5DDD0] pt-5 sm:grid-cols-2 lg:grid-cols-3">
                    {entry.photos.map((photo) => (
                      <figure key={photo.id}>
                        <div className="aspect-[4/3] overflow-hidden rounded-lg border border-[#E5DDD0] bg-[#F2EDE4]">
                          <img
                            src={photo.fileUrl}
                            alt={photo.caption || entry.title}
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-cover"
                          />
                        </div>
                        {photo.caption && (
                          <figcaption className="mt-1.5 text-xs italic text-[#78716C]">
                            {photo.caption}
                          </figcaption>
                        )}
                      </figure>
                    ))}
                  </div>
                )}

                {/* AI Story Generation Module */}
                <div className="mt-6 border-t border-[#E5DDD0] pt-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <BookOpen className="h-4 w-4 text-[#9A4D21]" aria-hidden="true" />
                      <span className="text-xs font-semibold tracking-wider uppercase text-[#78716C]">
                        Personal Storytelling
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={currentStoryStyle}
                        onChange={(e) =>
                          setStoryStyleByEntry({
                            ...storyStyleByEntry,
                            [entry.id]: e.target.value,
                          })
                        }
                        aria-label="Select storytelling style"
                        className="rounded-lg border border-[#D6CEBE] bg-[#FBF9F5] px-3 py-1.5 text-xs text-[#1C1917]"
                      >
                        {STORY_STYLES.map((style) => (
                          <option key={style} value={style}>
                            {style}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={generatingStoryId === entry.id}
                        onClick={() => handleGenerateStory(entry.id)}
                        className="whitespace-nowrap rounded-lg bg-[#9A4D21] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#7C3A16] disabled:opacity-60"
                      >
                        {generatingStoryId === entry.id
                          ? 'Crafting Story...'
                          : 'Generate AI Story'}
                      </button>
                    </div>
                  </div>

                  {entry.stories.length > 0 && (
                    <div className="mt-4 space-y-4">
                      {entry.stories.map((story) => (
                        <div
                          key={story.id}
                          className="rounded-lg border border-[#E5DDD0] bg-[#FBF9F5] p-4"
                        >
                          <div className="flex flex-wrap items-center gap-2 text-xs text-[#78716C]">
                            <span>{story.style}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono-tabular">
                              {new Date(story.createdAt).toLocaleDateString()}
                            </span>
                          </div>
                          <h3 className="font-serif-display mt-1 text-lg font-semibold text-[#1C1917]">
                            {story.title}
                          </h3>
                          <p className="mt-2 max-w-prose whitespace-pre-line text-sm leading-relaxed text-[#292524]">
                            {story.storyText}
                          </p>
                          {story.videoScript && (
                            <details className="mt-3 text-xs text-[#57534E]">
                              <summary className="cursor-pointer font-medium text-[#9A4D21]">
                                View Generated Video Script
                              </summary>
                              <pre className="mt-2 whitespace-pre-wrap font-sans leading-relaxed text-[#44403C]">
                                {story.videoScript}
                              </pre>
                            </details>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Quick archive of rendered videos in Timeline */}
      {videos.length > 0 && (
        <section className="border-t border-[#E5DDD0] pt-8">
          <h2 className="font-serif-display text-2xl font-semibold text-[#1C1917]">
            Rendered Memory Videos
          </h2>
          <div className="mt-5 grid gap-6 md:grid-cols-2">
            {videos.map((v) => (
              <div
                key={v.id}
                className="overflow-hidden rounded-xl border border-[#E5DDD0] bg-white"
              >
                <video
                  controls
                  poster={v.thumbnailUrl || undefined}
                  src={v.videoUrl}
                  className="aspect-video w-full bg-[#1C1917]"
                />
                <div className="flex items-center justify-between gap-4 p-4">
                  <div>
                    <h3 className="font-serif-display text-base font-semibold text-[#1C1917]">
                      {v.title}
                    </h3>
                    <p className="font-mono-tabular mt-0.5 text-xs text-[#78716C]">
                      {v.durationSec}s · {v.resolution}
                    </p>
                  </div>
                  <a
                    href={v.videoUrl}
                    download
                    className="whitespace-nowrap rounded-lg border border-[#D6CEBE] px-3 py-1.5 text-xs font-medium text-[#1C1917] hover:bg-[#F2EDE4]"
                  >
                    Download MP4
                  </a>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
