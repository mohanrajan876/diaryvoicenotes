import { useState } from 'react';
import { BookOpen, Film, Mic, ShieldCheck, ArrowRight } from 'lucide-react';
import { signInWithGoogle } from '../lib/firebase.ts';
import type { PublicSharedCollection } from '../types.ts';

interface AuthGateProps {
  authError: string | null;
  onClearError: () => void;
}

export function AuthGate({ authError, onClearError }: AuthGateProps) {
  const [signingIn, setSigningIn] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const handleSignIn = async () => {
    setSigningIn(true);
    setLocalError(null);
    onClearError();
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to complete sign-in.';
      setLocalError(msg);
    } finally {
      setSigningIn(false);
    }
  };

  const displayError = localError || authError;

  return (
    <div className="min-h-screen bg-[#FBF9F5] text-[#1C1917]">
      {/* Clean 3-zone editorial header */}
      <header className="border-b border-[#E5DDD0] bg-[#FBF9F5]">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-8 px-4 py-4 sm:px-6 lg:px-8">
          <span className="font-serif-display whitespace-nowrap shrink-0 text-xl font-semibold tracking-tight text-[#1C1917]">
            Diary Voice Notes
          </span>

          <nav className="hidden items-center gap-7 text-sm font-medium text-[#57534E] md:flex">
            <a href="#workflow" className="whitespace-nowrap shrink-0 hover:text-[#1C1917]">
              How It Works
            </a>
            <a href="#chapters" className="whitespace-nowrap shrink-0 hover:text-[#1C1917]">
              Life Chapters
            </a>
            <a href="#privacy" className="whitespace-nowrap shrink-0 hover:text-[#1C1917]">
              Privacy
            </a>
          </nav>

          <button
            type="button"
            onClick={handleSignIn}
            disabled={signingIn}
            className="whitespace-nowrap shrink-0 rounded-lg bg-[#9A4D21] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#7C3A16] disabled:opacity-60"
          >
            {signingIn ? 'Opening Sign-In...' : 'Sign In with Google'}
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
        {/* Hero Split */}
        <section className="grid items-stretch gap-10 lg:grid-cols-12">
          <div className="flex flex-col justify-between lg:col-span-6">
            <div>
              <p className="text-xs font-medium tracking-widest uppercase text-[#78716C]">
                Personal &amp; Family Memory Archive
              </p>
              <h1 className="font-serif-display mt-4 text-4xl font-semibold leading-tight tracking-tight text-[#1C1917] sm:text-5xl">
                Your Voice. Your Story. Your Lifetime Memories.
              </h1>
              <p className="mt-5 max-w-xl text-base leading-relaxed text-[#57534E]">
                Speak naturally about your day instead of struggling to keep a written journal. Diary Voice Notes preserves your voice recordings, turns them into truthful written diary entries, crafts personal stories, and renders keepsake memory videos for your children and future generations.
              </p>

              {displayError && (
                <div
                  role="alert"
                  className="mt-5 rounded-lg border border-[#B91C1C]/30 bg-[#FEF2F2] px-4 py-3 text-sm text-[#991B1B]"
                >
                  {displayError}
                </div>
              )}

              <div className="mt-7 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={handleSignIn}
                  disabled={signingIn}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#9A4D21] px-6 py-3 text-sm font-medium text-white transition-colors hover:bg-[#7C3A16] disabled:opacity-60"
                >
                  <span>{signingIn ? 'Signing in...' : 'Continue with Google'}</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
                <a
                  href="https://accounts.google.com/signin/recovery"
                  target="_blank"
                  rel="noreferrer"
                  className="text-sm font-medium text-[#57534E] underline decoration-[#D6CEBE] underline-offset-4 hover:text-[#1C1917]"
                >
                  Forgot password or account recovery?
                </a>
              </div>
            </div>

            <div className="mt-10 grid grid-cols-3 gap-6 border-t border-[#E5DDD0] pt-6 text-sm">
              <div>
                <p className="font-serif-display text-xl font-semibold text-[#1C1917]">
                  Voice to Diary
                </p>
                <p className="mt-1 text-xs text-[#78716C]">
                  Speak freely; keep your real words and feelings intact.
                </p>
              </div>
              <div>
                <p className="font-serif-display text-xl font-semibold text-[#1C1917]">
                  7 Story Styles
                </p>
                <p className="mt-1 text-xs text-[#78716C]">
                  From family storytelling to childhood memories.
                </p>
              </div>
              <div>
                <p className="font-serif-display text-xl font-semibold text-[#1C1917]">
                  MP4 Keepsakes
                </p>
                <p className="mt-1 text-xs text-[#78716C]">
                  Photos, captions, narration, and music rendered in FFmpeg.
                </p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="h-full min-h-[320px] overflow-hidden rounded-xl border border-[#E5DDD0] bg-[#F2EDE4]">
              <img
                src="/src/assets/images/hero_memory_journal_1797244708283.jpg"
                alt="Heirloom diary journal, brass fountain pen, voice recorder, and printed family photographs on a walnut desk"
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
            </div>
          </div>
        </section>

        {/* Workflow Section */}
        <section id="workflow" className="mt-16 border-t border-[#E5DDD0] pt-12">
          <h2 className="font-serif-display text-2xl font-semibold text-[#1C1917]">
            From a two-minute voice note to a family heirloom
          </h2>
          <div className="mt-8 grid gap-8 md:grid-cols-3">
            <div className="border-t border-[#D6CEBE] pt-5">
              <Mic className="h-5 w-5 text-[#9A4D21]" aria-hidden="true" />
              <h3 className="font-serif-display mt-3 text-lg font-semibold text-[#1C1917]">
                01. Speak or upload audio
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#57534E]">
                Record directly in your browser with live waveform feedback, pause and resume anytime, or upload existing voice memos.
              </p>
            </div>
            <div className="border-t border-[#D6CEBE] pt-5">
              <BookOpen className="h-5 w-5 text-[#9A4D21]" aria-hidden="true" />
              <h3 className="font-serif-display mt-3 text-lg font-semibold text-[#1C1917]">
                02. Truthful diary &amp; stories
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#57534E]">
                AI transcribes your words, corrects grammar without inventing events, highlights key moments, and lets you edit every word.
              </p>
            </div>
            <div className="border-t border-[#D6CEBE] pt-5">
              <Film className="h-5 w-5 text-[#9A4D21]" aria-hidden="true" />
              <h3 className="font-serif-display mt-3 text-lg font-semibold text-[#1C1917]">
                03. Memory Video Studio
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#57534E]">
                Combine personal photographs, AI scripts, natural voice narration, captions, and background harmony into downloadable MP4 videos.
              </p>
            </div>
          </div>
        </section>

        {/* Life Chapters Preview */}
        <section id="chapters" className="mt-16 border-t border-[#E5DDD0] pt-12">
          <h2 className="font-serif-display text-2xl font-semibold text-[#1C1917]">
            Chapters preserved for the next generation
          </h2>
          <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                img: '/src/assets/images/chapter_childhood_1797244708092.jpg',
                title: 'Childhood Memories',
                caption: 'Early homes, summer afternoons, and first lessons.',
              },
              {
                img: '/src/assets/images/chapter_college_friends_1797244708894.jpg',
                title: 'Student Life & Friends',
                caption: 'Shared lunches, discoveries, and friendships.',
              },
              {
                img: '/src/assets/images/chapter_family_gathering_1797244709591.jpg',
                title: 'Family Gatherings',
                caption: 'Stories told around the evening dinner table.',
              },
              {
                img: '/src/assets/images/chapter_travel_horizon_1797244708991.jpg',
                title: 'Travel & Milestones',
                caption: 'Journeys, achievements, and quiet horizons.',
              },
            ].map((card) => (
              <div
                key={card.title}
                className="overflow-hidden rounded-xl border border-[#E5DDD0] bg-white"
              >
                <div className="aspect-[4/3] bg-[#F2EDE4]">
                  <img
                    src={card.img}
                    alt={card.title}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                </div>
                <div className="p-4">
                  <h3 className="font-serif-display text-base font-semibold text-[#1C1917]">
                    {card.title}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-[#57534E]">
                    {card.caption}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Privacy Promise */}
        <section
          id="privacy"
          className="mt-16 flex flex-col items-start justify-between gap-6 rounded-xl border border-[#E5DDD0] bg-white p-6 sm:flex-row sm:items-center sm:p-8"
        >
          <div className="flex items-start gap-4">
            <ShieldCheck className="mt-0.5 h-6 w-6 shrink-0 text-[#3F6248]" aria-hidden="true" />
            <div>
              <h2 className="font-serif-display text-lg font-semibold text-[#1C1917]">
                Private by default, owned completely by you
              </h2>
              <p className="mt-1 max-w-2xl text-sm text-[#57534E]">
                Every voice note, photograph, and story is stored privately under your authenticated account in PostgreSQL. Nothing is shared unless you explicitly confirm and generate a family link, and you can delete individual memories or your entire account anytime.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleSignIn}
            disabled={signingIn}
            className="whitespace-nowrap shrink-0 rounded-lg border border-[#D6CEBE] bg-[#FBF9F5] px-4 py-2.5 text-sm font-medium text-[#1C1917] hover:bg-[#F2EDE4]"
          >
            Enter Your Archive
          </button>
        </section>
      </main>
    </div>
  );
}

interface SharedCollectionViewProps {
  collection: PublicSharedCollection | null;
  loading: boolean;
  error: string | null;
  onExitShare: () => void;
}

export function SharedCollectionView({
  collection,
  loading,
  error,
  onExitShare,
}: SharedCollectionViewProps) {
  return (
    <div className="min-h-screen bg-[#FBF9F5] text-[#1C1917]">
      <header className="border-b border-[#E5DDD0] bg-[#FBF9F5]">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-6 px-4 py-4 sm:px-6">
          <span className="font-serif-display text-xl font-semibold text-[#1C1917]">
            Diary Voice Notes
          </span>
          <button
            type="button"
            onClick={onExitShare}
            className="whitespace-nowrap rounded-lg border border-[#D6CEBE] bg-white px-4 py-2 text-sm font-medium text-[#1C1917] hover:bg-[#F2EDE4]"
          >
            Open Personal App
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-12 sm:px-6">
        {loading && (
          <div className="rounded-xl border border-[#E5DDD0] bg-white p-8 text-center text-sm text-[#57534E]">
            Loading shared family memories...
          </div>
        )}

        {error && !loading && (
          <div className="rounded-xl border border-[#B91C1C]/30 bg-[#FEF2F2] p-8 text-center">
            <h1 className="font-serif-display text-2xl font-semibold text-[#991B1B]">
              Collection Unavailable
            </h1>
            <p className="mt-2 text-sm text-[#7F1D1D]">{error}</p>
          </div>
        )}

        {collection && !loading && (
          <article>
            <p className="text-xs font-medium tracking-widest uppercase text-[#78716C]">
              Shared Family Keepsake · {collection.lifeChapter} · Curated by{' '}
              {collection.authorName}
            </p>
            <h1 className="font-serif-display mt-3 text-4xl font-semibold text-[#1C1917]">
              {collection.collectionTitle}
            </h1>
            {collection.recipientNote && (
              <p className="mt-4 max-w-2xl border-y border-[#E5DDD0] py-4 font-serif-display text-lg italic leading-relaxed text-[#44403C]">
                “{collection.recipientNote}”
              </p>
            )}

            <div className="mt-10 space-y-10">
              {collection.entries.map((entry) => (
                <section
                  key={entry.id}
                  className="rounded-xl border border-[#E5DDD0] bg-white p-6 sm:p-8"
                >
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#78716C]">
                    <span className="font-mono-tabular">{entry.memoryDate}</span>
                    <span aria-hidden="true">·</span>
                    <span>{entry.lifeChapter}</span>
                    {entry.emotions.length > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{entry.emotions.join(', ')}</span>
                      </>
                    )}
                  </div>
                  <h2 className="font-serif-display mt-2 text-2xl font-semibold text-[#1C1917]">
                    {entry.title}
                  </h2>
                  <p className="mt-4 max-w-prose text-base leading-relaxed text-[#292524]">
                    {entry.diaryContent}
                  </p>
                  {entry.photos.length > 0 && (
                    <div className="mt-6 grid gap-4 sm:grid-cols-2">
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
                            <figcaption className="mt-2 text-xs italic text-[#78716C]">
                              {photo.caption}
                            </figcaption>
                          )}
                        </figure>
                      ))}
                    </div>
                  )}
                </section>
              ))}
            </div>
          </article>
        )}
      </main>
    </div>
  );
}
