import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  ArrowRight,
  BookOpen,
  Film,
  Mic,
  Sparkles,
} from 'lucide-react';
import { AuthGate, SharedCollectionView } from './components/AuthGate.tsx';
import { LifeJourneyView } from './components/LifeJourneyView.tsx';
import { ProfileView } from './components/ProfileView.tsx';
import { TimelineView } from './components/TimelineView.tsx';
import { TopNav } from './components/TopNav.tsx';
import { VideoStudioView } from './components/VideoStudioView.tsx';
import { VoiceRecorderStudio } from './components/VoiceRecorderStudio.tsx';
import { auth, authFetch } from './lib/firebase.ts';
import type {
  AppView,
  DashboardStats,
  DiaryEntryFull,
  GeneratedVideoRecord,
  MemoryCategory,
  PhotoRecord,
  PublicSharedCollection,
  SharedMemoryRecord,
  UserProfileRecord,
  UserRecord,
} from './types.ts';

export default function App() {
  // Public share token support (?share=<token>)
  const [shareToken, setShareToken] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('share');
  });
  const [sharedCollection, setSharedCollection] =
    useState<PublicSharedCollection | null>(null);
  const [shareLoading, setShareLoading] = useState(false);
  const [shareError, setShareError] = useState<string | null>(null);

  // Firebase Auth state
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // App workspace state
  const [activeView, setActiveView] = useState<AppView>('dashboard');
  const [videoSeedEntryId, setVideoSeedEntryId] = useState<number | null>(null);

  const [userRecord, setUserRecord] = useState<UserRecord | null>(null);
  const [profile, setProfile] = useState<UserProfileRecord | null>(null);
  const [stats, setStats] = useState<DashboardStats>({
    totalMemories: 0,
    totalRecordingSeconds: 0,
    totalGeneratedStories: 0,
    totalGeneratedVideos: 0,
  });
  const [categories, setCategories] = useState<MemoryCategory[]>([]);
  const [entries, setEntries] = useState<DiaryEntryFull[]>([]);
  const [photos, setPhotos] = useState<PhotoRecord[]>([]);
  const [videos, setVideos] = useState<GeneratedVideoRecord[]>([]);
  const [shares, setShares] = useState<SharedMemoryRecord[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [seedingSample, setSeedingSample] = useState(false);
  const [appError, setAppError] = useState<string | null>(null);

  // Fetch public shared collection if ?share= token present
  useEffect(() => {
    if (!shareToken) return;
    setShareLoading(true);
    setShareError(null);
    fetch(`/api/shared/${encodeURIComponent(shareToken)}`)
      .then(async (res) => {
        const data = (await res.json()) as PublicSharedCollection & {
          error?: string;
        };
        if (!res.ok) throw new Error(data.error || 'Shared collection unavailable.');
        setSharedCollection(data);
      })
      .catch((err) => {
        setShareError(
          err instanceof Error ? err.message : 'Unable to open shared link.',
        );
      })
      .finally(() => setShareLoading(false));
  }, [shareToken]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setFirebaseUser(u);
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  const loadWorkspaceData = useCallback(async () => {
    if (!auth.currentUser) return;
    setLoadingData(true);
    setAppError(null);
    try {
      const [meRes, entriesRes, photosRes, videosRes, sharesRes] =
        await Promise.all([
          authFetch('/api/me'),
          authFetch('/api/diary-entries'),
          authFetch('/api/photos'),
          authFetch('/api/videos'),
          authFetch('/api/shares'),
        ]);

      if (!meRes.ok) {
        const errBody = (await meRes.json()) as { error?: string };
        throw new Error(errBody.error || 'Failed to load your memory archive.');
      }

      const meData = (await meRes.json()) as {
        user: UserRecord;
        profile: UserProfileRecord;
        stats: DashboardStats;
        categories: MemoryCategory[];
      };
      const entriesData = (await entriesRes.json()) as {
        entries: DiaryEntryFull[];
      };
      const photosData = (await photosRes.json()) as {
        photos: PhotoRecord[];
      };
      const videosData = (await videosRes.json()) as {
        videos: GeneratedVideoRecord[];
      };
      const sharesData = (await sharesRes.json()) as {
        shares: SharedMemoryRecord[];
      };

      setUserRecord(meData.user);
      setProfile(meData.profile);
      setStats(meData.stats);
      setCategories(meData.categories);
      setEntries(entriesData.entries || []);
      setPhotos(photosData.photos || []);
      setVideos(videosData.videos || []);
      setShares(sharesData.shares || []);
    } catch (err) {
      setAppError(
        err instanceof Error
          ? err.message
          : 'Unable to sync with your PostgreSQL archive.',
      );
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    if (firebaseUser && !shareToken) {
      loadWorkspaceData();
    }
  }, [firebaseUser, shareToken, loadWorkspaceData]);

  const handleLoadSampleMemories = async () => {
    setSeedingSample(true);
    setAppError(null);
    try {
      const res = await authFetch('/api/demo/seed', { method: 'POST' });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Could not load sample memories.');
      await loadWorkspaceData();
    } catch (err) {
      setAppError(
        err instanceof Error ? err.message : 'Sample seeding failed.',
      );
    } finally {
      setSeedingSample(false);
    }
  };

  if (shareToken) {
    return (
      <SharedCollectionView
        collection={sharedCollection}
        loading={shareLoading}
        error={shareError}
        onExitShare={() => {
          window.history.replaceState({}, '', '/');
          setShareToken(null);
        }}
      />
    );
  }

  if (!authReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#FBF9F5] text-sm text-[#57534E]">
        Opening your memory archive...
      </div>
    );
  }

  if (!firebaseUser) {
    return (
      <AuthGate
        authError={authError}
        onClearError={() => setAuthError(null)}
      />
    );
  }

  const todayFormatted = new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date());

  const formatRecordingHours = (totalSec: number) => {
    if (totalSec < 60) return `${totalSec}s`;
    if (totalSec < 3600) return `${(totalSec / 60).toFixed(1)} min`;
    return `${(totalSec / 3600).toFixed(2)} hrs`;
  };

  return (
    <div className="min-h-screen bg-[#FBF9F5] text-[#1C1917]">
      <TopNav activeView={activeView} onNavigate={setActiveView} />

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
        {appError && (
          <div
            role="alert"
            className="mb-6 rounded-lg border border-[#B91C1C]/30 bg-[#FEF2F2] px-4 py-3 text-sm text-[#991B1B]"
          >
            {appError}
          </div>
        )}

        {activeView === 'dashboard' && (
          <div className="space-y-10">
            {/* Hero Welcome Split */}
            <section className="grid items-stretch gap-8 lg:grid-cols-12">
              <div className="flex flex-col justify-between rounded-xl border border-[#E5DDD0] bg-white p-6 sm:p-8 lg:col-span-7">
                <div>
                  <p className="font-mono-tabular text-xs font-medium text-[#78716C]">
                    {todayFormatted}
                  </p>
                  <h1 className="font-serif-display mt-3 text-3xl font-semibold leading-tight text-[#1C1917] sm:text-4xl">
                    Welcome back,{' '}
                    {userRecord?.displayName ||
                      firebaseUser.displayName ||
                      'Storyteller'}
                  </h1>
                  <p className="mt-3 max-w-xl text-sm leading-relaxed text-[#57534E]">
                    Take two quiet minutes to speak today’s story. Every voice note becomes a written diary entry, a family narrative, and a lasting keepsake film.
                  </p>
                </div>

                <div className="mt-7 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setActiveView('record')}
                    className="inline-flex items-center gap-2 rounded-lg bg-[#9A4D21] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#7C3A16]"
                  >
                    <Mic className="h-4 w-4" aria-hidden="true" />
                    <span>Record Today’s Voice Note</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setVideoSeedEntryId(entries[0]?.id ?? null);
                      setActiveView('video');
                    }}
                    className="inline-flex items-center gap-2 rounded-lg border border-[#D6CEBE] bg-[#FBF9F5] px-4 py-2.5 text-sm font-medium text-[#1C1917] hover:bg-[#F2EDE4]"
                  >
                    <Film className="h-4 w-4 text-[#9A4D21]" aria-hidden="true" />
                    <span>Generate Memory Video</span>
                  </button>
                </div>
              </div>

              <div className="lg:col-span-5">
                <div className="h-full min-h-[240px] overflow-hidden rounded-xl border border-[#E5DDD0] bg-[#F2EDE4]">
                  <img
                    src="/src/assets/images/hero_memory_journal_1797244708283.jpg"
                    alt="Heirloom diary journal and voice recorder"
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                </div>
              </div>
            </section>

            {/* Unified 4-KPI Strip */}
            <section className="grid grid-cols-2 divide-y divide-[#E5DDD0] rounded-xl border border-[#E5DDD0] bg-white sm:grid-cols-4 sm:divide-x sm:divide-y-0">
              <div className="p-5 sm:p-6">
                <p className="text-xs font-medium text-[#78716C]">
                  Total Memories
                </p>
                <p className="font-mono-tabular mt-2 text-3xl font-medium text-[#1C1917]">
                  {stats.totalMemories}
                </p>
              </div>
              <div className="p-5 sm:p-6">
                <p className="text-xs font-medium text-[#78716C]">
                  Recording Time
                </p>
                <p className="font-mono-tabular mt-2 text-3xl font-medium text-[#1C1917]">
                  {formatRecordingHours(stats.totalRecordingSeconds)}
                </p>
              </div>
              <div className="p-5 sm:p-6">
                <p className="text-xs font-medium text-[#78716C]">
                  Generated Stories
                </p>
                <p className="font-mono-tabular mt-2 text-3xl font-medium text-[#1C1917]">
                  {stats.totalGeneratedStories}
                </p>
              </div>
              <div className="p-5 sm:p-6">
                <p className="text-xs font-medium text-[#78716C]">
                  Memory Videos
                </p>
                <p className="font-mono-tabular mt-2 text-3xl font-medium text-[#1C1917]">
                  {stats.totalGeneratedVideos}
                </p>
              </div>
            </section>

            {/* Sample Data Onboarding when archive is empty */}
            {!loadingData && entries.length === 0 && (
              <section className="flex flex-col items-start justify-between gap-4 rounded-xl border border-[#E5DDD0] bg-white p-6 sm:flex-row sm:items-center sm:p-8">
                <div>
                  <h2 className="font-serif-display text-xl font-semibold text-[#1C1917]">
                    Start your archive in seconds
                  </h2>
                  <p className="mt-1 max-w-xl text-sm text-[#57534E]">
                    Record your first real voice note right now, or load 4 sample family &amp; college memories with photos and stories to test the timeline and FFmpeg video studio immediately.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={seedingSample}
                  onClick={handleLoadSampleMemories}
                  className="inline-flex shrink-0 items-center gap-2 rounded-lg border border-[#9A4D21] bg-[#FBF9F5] px-4 py-2.5 text-sm font-medium text-[#9A4D21] hover:bg-[#9A4D21] hover:text-white disabled:opacity-60"
                >
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {seedingSample
                      ? 'Loading Sample Archive...'
                      : 'Load 4 Sample Memories'}
                  </span>
                </button>
              </section>
            )}

            {/* Recent Memories + Quick Timeline */}
            {entries.length > 0 && (
              <section className="space-y-5">
                <div className="flex items-center justify-between border-b border-[#E5DDD0] pb-3">
                  <h2 className="font-serif-display text-2xl font-semibold text-[#1C1917]">
                    Recent Memories
                  </h2>
                  <button
                    type="button"
                    onClick={() => setActiveView('timeline')}
                    className="inline-flex items-center gap-1.5 text-sm font-medium text-[#9A4D21] hover:underline"
                  >
                    <span>Open Full Timeline</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>

                <div className="grid gap-6 md:grid-cols-2">
                  {entries.slice(0, 4).map((entry) => (
                    <article
                      key={entry.id}
                      className="flex flex-col justify-between rounded-xl border border-[#E5DDD0] bg-white p-6"
                    >
                      <div>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-[#78716C]">
                          <span className="font-mono-tabular">
                            {entry.memoryDate}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{entry.lifeChapter}</span>
                          {entry.emotions.length > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{entry.emotions.slice(0, 2).join(', ')}</span>
                            </>
                          )}
                        </div>
                        <h3 className="font-serif-display mt-2 text-xl font-semibold text-[#1C1917]">
                          {entry.title}
                        </h3>
                        <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-[#57534E]">
                          {entry.shortSummary || entry.diaryContent}
                        </p>
                      </div>

                      {entry.photos[0] && (
                        <div className="mt-4 aspect-[16/9] overflow-hidden rounded-lg border border-[#E5DDD0] bg-[#F2EDE4]">
                          <img
                            src={entry.photos[0].fileUrl}
                            alt={entry.photos[0].caption || entry.title}
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-cover"
                          />
                        </div>
                      )}

                      <div className="mt-5 flex items-center justify-between border-t border-[#E5DDD0] pt-4 text-xs">
                        <button
                          type="button"
                          onClick={() => setActiveView('timeline')}
                          className="inline-flex items-center gap-1.5 font-medium text-[#57534E] hover:text-[#1C1917]"
                        >
                          <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Read &amp; Edit Story</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setVideoSeedEntryId(entry.id);
                            setActiveView('video');
                          }}
                          className="inline-flex items-center gap-1.5 font-medium text-[#9A4D21] hover:underline"
                        >
                          <Film className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Create Memory Video</span>
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}

        {activeView === 'record' && (
          <VoiceRecorderStudio
            categories={categories}
            onMemorySaved={loadWorkspaceData}
            onGoToTimeline={() => setActiveView('timeline')}
            onGoToVideo={() => {
              setVideoSeedEntryId(entries[0]?.id ?? null);
              setActiveView('video');
            }}
          />
        )}

        {activeView === 'timeline' && (
          <TimelineView
            entries={entries}
            categories={categories}
            videos={videos}
            onRefresh={loadWorkspaceData}
            onCreateVideoFromEntry={(entryId) => {
              setVideoSeedEntryId(entryId);
              setActiveView('video');
            }}
          />
        )}

        {activeView === 'video' && (
          <VideoStudioView
            entries={entries}
            photos={photos}
            initialSelectedEntryId={videoSeedEntryId}
            preferredVoice={profile?.preferredVoice || 'Kore'}
            onRefresh={loadWorkspaceData}
          />
        )}

        {activeView === 'journey' && (
          <LifeJourneyView
            entries={entries}
            shares={shares}
            onRefresh={loadWorkspaceData}
            onRecordForChapter={() => setActiveView('record')}
            onOpenSharedToken={(token) => {
              window.history.replaceState({}, '', `/?share=${token}`);
              setShareToken(token);
            }}
          />
        )}

        {activeView === 'profile' && userRecord && (
          <ProfileView
            user={userRecord}
            profile={profile}
            onRefresh={loadWorkspaceData}
          />
        )}
      </main>
    </div>
  );
}
