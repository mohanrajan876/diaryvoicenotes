import { useEffect, useState } from 'react';
import {
  Check,
  Download,
  Film,
  ImagePlus,
  Sparkles,
  Trash2,
  Volume2,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import {
  ARCHIVAL_GALLERY,
  NARRATOR_VOICES,
  VIDEO_STYLES,
  type DiaryEntryFull,
  type GeneratedVideoRecord,
  type PhotoRecord,
  type VideoProjectFull,
  type VideoSceneRecord,
} from '../types.ts';

interface VideoStudioViewProps {
  entries: DiaryEntryFull[];
  photos: PhotoRecord[];
  initialSelectedEntryId: number | null;
  preferredVoice: string;
  onRefresh: () => Promise<void>;
}

const DURATION_OPTIONS = [
  { seconds: 30, label: '30 seconds' },
  { seconds: 60, label: '1 minute' },
  { seconds: 180, label: '3 minutes' },
  { seconds: 300, label: '5 minutes' },
];

export function VideoStudioView({
  entries,
  photos,
  initialSelectedEntryId,
  preferredVoice,
  onRefresh,
}: VideoStudioViewProps) {
  const [selectedEntryIds, setSelectedEntryIds] = useState<number[]>(() =>
    initialSelectedEntryId
      ? [initialSelectedEntryId]
      : entries[0]
        ? [entries[0].id]
        : [],
  );
  const [durationSec, setDurationSec] = useState<number>(30);
  const [videoStyle, setVideoStyle] = useState<string>(VIDEO_STYLES[0]);
  const [voiceName, setVoiceName] = useState<string>(preferredVoice || 'Kore');

  const [projects, setProjects] = useState<VideoProjectFull[]>([]);
  const [videos, setVideos] = useState<GeneratedVideoRecord[]>([]);
  const [activeProject, setActiveProject] = useState<VideoProjectFull | null>(
    null,
  );
  const [editableScenes, setEditableScenes] = useState<VideoSceneRecord[]>([]);
  const [narrationAudioUrl, setNarrationAudioUrl] = useState<string>('');
  const [latestVideo, setLatestVideo] = useState<GeneratedVideoRecord | null>(
    null,
  );

  const [loadingStep, setLoadingStep] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadVideoWorkspace = async () => {
    try {
      const res = await authFetch('/api/videos');
      if (!res.ok) return;
      const data = (await res.json()) as {
        projects: VideoProjectFull[];
        videos: GeneratedVideoRecord[];
      };
      setProjects(data.projects);
      setVideos(data.videos);
      if (data.videos.length > 0 && !latestVideo) {
        setLatestVideo(data.videos[0]);
      }
    } catch {
      // handled silently on init
    }
  };

  useEffect(() => {
    loadVideoWorkspace();
  }, []);

  useEffect(() => {
    if (initialSelectedEntryId) {
      setSelectedEntryIds([initialSelectedEntryId]);
    }
  }, [initialSelectedEntryId]);

  const toggleEntry = (id: number) => {
    setSelectedEntryIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const handleGenerateBlueprint = async () => {
    if (selectedEntryIds.length === 0) {
      setErrorMsg('Select at least one diary memory first.');
      return;
    }
    setLoadingStep('Generating script, scene captions, and visual prompts...');
    setErrorMsg(null);
    setLatestVideo(null);
    try {
      const res = await authFetch('/api/videos/blueprint', {
        method: 'POST',
        body: JSON.stringify({
          entryIds: selectedEntryIds,
          durationSec,
          videoStyle,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        project?: VideoProjectFull;
      };
      if (!res.ok || !data.project) {
        throw new Error(data.error || 'Could not generate video blueprint.');
      }
      setActiveProject(data.project);
      setEditableScenes(data.project.scenes || []);
      setNarrationAudioUrl(data.project.narrationAudioUrl || '');
      await loadVideoWorkspace();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Script generation failed.');
    } finally {
      setLoadingStep(null);
    }
  };

  const handleSaveScenes = async () => {
    if (!activeProject) return;
    setLoadingStep('Saving storyboard edits...');
    setErrorMsg(null);
    try {
      const res = await authFetch(
        `/api/videos/projects/${activeProject.id}/scenes`,
        {
          method: 'PUT',
          body: JSON.stringify({
            title: activeProject.title,
            narrationText: activeProject.narrationText,
            musicMood: activeProject.musicMood,
            scenes: editableScenes.map((s, idx) => ({
              sceneOrder: idx + 1,
              captionText: s.captionText,
              narrationSegment: s.narrationSegment,
              visualPrompt: s.visualPrompt,
              imageUrl: s.imageUrl,
              durationSec: s.durationSec,
            })),
          }),
        },
      );
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Failed to save storyboard.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save scenes.');
    } finally {
      setLoadingStep(null);
    }
  };

  const handleScenePhotoUpload = async (
    sceneIdx: number,
    ev: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = ev.target.files?.[0];
    if (!file) return;
    setLoadingStep('Uploading photograph for scene...');
    setErrorMsg(null);
    try {
      const form = new FormData();
      form.append('photo', file);
      form.append('caption', editableScenes[sceneIdx]?.captionText || 'Video scene');
      const res = await authFetch('/api/photos', {
        method: 'POST',
        body: form,
      });
      const data = (await res.json()) as {
        error?: string;
        photo?: PhotoRecord;
      };
      if (!res.ok || !data.photo) {
        throw new Error(data.error || 'Photo upload failed.');
      }
      setEditableScenes((prev) =>
        prev.map((s, idx) =>
          idx === sceneIdx ? { ...s, imageUrl: data.photo!.fileUrl } : s,
        ),
      );
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Photo upload failed.');
    } finally {
      setLoadingStep(null);
    }
  };

  const handleGenerateNarration = async () => {
    if (!activeProject) return;
    setLoadingStep('Synthesizing natural voice narration...');
    setErrorMsg(null);
    try {
      // Save any narration text edits first
      await handleSaveScenes();
      const res = await authFetch(
        `/api/videos/projects/${activeProject.id}/narrate`,
        {
          method: 'POST',
          body: JSON.stringify({
            voiceName,
            narrationText: activeProject.narrationText,
          }),
        },
      );
      const data = (await res.json()) as {
        error?: string;
        audioUrl?: string;
      };
      if (!res.ok || !data.audioUrl) {
        throw new Error(data.error || 'Failed to generate narration audio.');
      }
      setNarrationAudioUrl(data.audioUrl);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'TTS narration failed.');
    } finally {
      setLoadingStep(null);
    }
  };

  const handleRenderVideo = async () => {
    if (!activeProject) return;
    setLoadingStep(
      'Rendering MP4 with FFmpeg (Ken Burns motion, captions, voiceover & music)...',
    );
    setErrorMsg(null);
    try {
      // Persist latest scene selections before rendering
      await authFetch(`/api/videos/projects/${activeProject.id}/scenes`, {
        method: 'PUT',
        body: JSON.stringify({
          title: activeProject.title,
          narrationText: activeProject.narrationText,
          musicMood: activeProject.musicMood,
          scenes: editableScenes.map((s, idx) => ({
            sceneOrder: idx + 1,
            captionText: s.captionText,
            narrationSegment: s.narrationSegment,
            visualPrompt: s.visualPrompt,
            imageUrl: s.imageUrl,
            durationSec: s.durationSec,
          })),
        }),
      });

      const res = await authFetch(
        `/api/videos/projects/${activeProject.id}/render`,
        {
          method: 'POST',
        },
      );
      const data = (await res.json()) as {
        error?: string;
        video?: GeneratedVideoRecord;
      };
      if (!res.ok || !data.video) {
        throw new Error(data.error || 'Video rendering failed.');
      }
      setLatestVideo(data.video);
      await loadVideoWorkspace();
      await onRefresh();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'FFmpeg video rendering failed.',
      );
    } finally {
      setLoadingStep(null);
    }
  };

  const handleDeleteVideo = async (videoId: number) => {
    try {
      await authFetch(`/api/videos/${videoId}`, { method: 'DELETE' });
      if (latestVideo?.id === videoId) setLatestVideo(null);
      await loadVideoWorkspace();
      await onRefresh();
    } catch {
      setErrorMsg('Failed to delete video.');
    }
  };

  const photoPool = [
    ...photos.map((p) => ({ url: p.fileUrl, label: p.caption || 'Uploaded Photo' })),
    ...ARCHIVAL_GALLERY,
  ];

  return (
    <div className="space-y-8">
      <div className="border-b border-[#E5DDD0] pb-6">
        <p className="text-xs font-medium tracking-widest uppercase text-[#78716C]">
          FFmpeg + Gemini Narration Studio
        </p>
        <h1 className="font-serif-display mt-2 text-3xl font-semibold text-[#1C1917]">
          Generate My Memory Video
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-[#57534E]">
          Select memories, generate a tailored film script and storyboard, pair your personal photographs, synthesize spoken narration, and render a real downloadable MP4 film.
        </p>
      </div>

      {/* Step 1-3 Configuration */}
      <section className="rounded-xl border border-[#E5DDD0] bg-white p-6 sm:p-8">
        <h2 className="font-serif-display text-xl font-semibold text-[#1C1917]">
          01. Choose Memories, Duration &amp; Style
        </h2>

        {entries.length === 0 ? (
          <p className="mt-4 text-sm text-[#57534E]">
            Record or add at least one diary memory first so we can compose your video script.
          </p>
        ) : (
          <div className="mt-5 grid gap-6 lg:grid-cols-12">
            <div className="space-y-2 lg:col-span-7">
              <p className="text-xs font-medium text-[#57534E]">
                Select diary entries to weave into this video ({selectedEntryIds.length} selected)
              </p>
              <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
                {entries.map((entry) => {
                  const checked = selectedEntryIds.includes(entry.id);
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      onClick={() => toggleEntry(entry.id)}
                      className={`flex w-full items-start justify-between gap-3 rounded-lg border p-3 text-left transition-colors ${
                        checked
                          ? 'border-[#9A4D21] bg-[#9A4D21]/5'
                          : 'border-[#E5DDD0] bg-[#FBF9F5] hover:bg-[#F2EDE4]'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-[#1C1917]">
                          {entry.title}
                        </p>
                        <p className="font-mono-tabular mt-0.5 text-xs text-[#78716C]">
                          {entry.memoryDate} · {entry.lifeChapter}
                        </p>
                      </div>
                      <span
                        className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border ${
                          checked
                            ? 'border-[#9A4D21] bg-[#9A4D21] text-white'
                            : 'border-[#D6CEBE] bg-white'
                        }`}
                      >
                        {checked && <Check className="h-3.5 w-3.5" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-4 lg:col-span-5">
              <div>
                <label className="block text-xs font-medium text-[#57534E]">
                  Video Duration
                </label>
                <div className="mt-1.5 grid grid-cols-2 gap-2">
                  {DURATION_OPTIONS.map((opt) => (
                    <button
                      key={opt.seconds}
                      type="button"
                      onClick={() => setDurationSec(opt.seconds)}
                      className={`rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                        durationSec === opt.seconds
                          ? 'border-[#9A4D21] bg-[#9A4D21] text-white'
                          : 'border-[#D6CEBE] bg-[#FBF9F5] text-[#1C1917] hover:bg-[#F2EDE4]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label
                  htmlFor="video-style-select"
                  className="block text-xs font-medium text-[#57534E]"
                >
                  Video Style
                </label>
                <select
                  id="video-style-select"
                  value={videoStyle}
                  onChange={(e) => setVideoStyle(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-[#D6CEBE] bg-[#FBF9F5] px-3 py-2 text-sm text-[#1C1917]"
                >
                  {VIDEO_STYLES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                disabled={!!loadingStep || selectedEntryIds.length === 0}
                onClick={handleGenerateBlueprint}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#9A4D21] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#7C3A16] disabled:opacity-60"
              >
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                <span>Generate Script &amp; Scenes</span>
              </button>
            </div>
          </div>
        )}
      </section>

      {loadingStep && (
        <div className="rounded-lg border border-[#9A4D21]/30 bg-[#F2EDE4] px-4 py-3 text-sm font-medium text-[#1C1917]">
          {loadingStep}
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="rounded-lg border border-[#B91C1C]/30 bg-[#FEF2F2] px-4 py-3 text-sm text-[#991B1B]"
        >
          {errorMsg}
        </div>
      )}

      {/* Active Storyboard & Narration Studio */}
      {activeProject && (
        <section className="space-y-6 rounded-xl border border-[#E5DDD0] bg-white p-6 sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E5DDD0] pb-4">
            <div>
              <p className="text-xs font-medium tracking-widest uppercase text-[#78716C]">
                02. Script, Visual Scenes &amp; Voiceover
              </p>
              <input
                type="text"
                value={activeProject.title}
                onChange={(e) =>
                  setActiveProject({ ...activeProject, title: e.target.value })
                }
                className="font-serif-display mt-1 w-full rounded border border-transparent bg-transparent text-2xl font-semibold text-[#1C1917] hover:border-[#D6CEBE] focus:border-[#9A4D21] focus:bg-[#FBF9F5] focus:px-2 focus:outline-none"
              />
            </div>
            <p className="font-mono-tabular text-xs text-[#78716C]">
              {activeProject.videoStyle} · {activeProject.targetDurationSec}s
            </p>
          </div>

          {/* Narration Script & Voice Selection */}
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <label className="block text-xs font-medium text-[#57534E]">
                Spoken Narration Script (Editable before voice synthesis)
              </label>
              <textarea
                rows={4}
                value={activeProject.narrationText}
                onChange={(e) =>
                  setActiveProject({
                    ...activeProject,
                    narrationText: e.target.value,
                  })
                }
                className="mt-1.5 w-full rounded-lg border border-[#D6CEBE] bg-[#FBF9F5] p-3 text-sm leading-relaxed text-[#1C1917]"
              />
            </div>

            <div className="space-y-3 lg:col-span-5">
              <div>
                <label className="block text-xs font-medium text-[#57534E]">
                  Narrator Voice
                </label>
                <select
                  value={voiceName}
                  onChange={(e) => setVoiceName(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-[#D6CEBE] bg-[#FBF9F5] px-3 py-2 text-sm text-[#1C1917]"
                >
                  {NARRATOR_VOICES.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                disabled={!!loadingStep}
                onClick={handleGenerateNarration}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-[#9A4D21] bg-white px-4 py-2 text-sm font-medium text-[#9A4D21] hover:bg-[#9A4D21]/5 disabled:opacity-60"
              >
                <Volume2 className="h-4 w-4" aria-hidden="true" />
                <span>
                  {narrationAudioUrl
                    ? 'Regenerate Voice Narration'
                    : 'Generate Voice Narration'}
                </span>
              </button>

              {narrationAudioUrl && (
                <audio controls src={narrationAudioUrl} className="h-9 w-full" />
              )}
            </div>
          </div>

          {/* Storyboard Scenes with Photo Selection & Upload */}
          <div className="border-t border-[#E5DDD0] pt-6">
            <div className="flex items-center justify-between">
              <h3 className="font-serif-display text-lg font-semibold text-[#1C1917]">
                Storyboard Scenes ({editableScenes.length})
              </h3>
              <button
                type="button"
                onClick={handleSaveScenes}
                className="text-xs font-medium text-[#9A4D21] underline underline-offset-4"
              >
                Save Scene Changes
              </button>
            </div>

            <div className="mt-4 grid gap-5 md:grid-cols-2">
              {editableScenes.map((scene, idx) => (
                <div
                  key={scene.id || idx}
                  className="rounded-lg border border-[#E5DDD0] bg-[#FBF9F5] p-4"
                >
                  <div className="flex items-center justify-between text-xs text-[#78716C]">
                    <span className="font-mono-tabular font-medium text-[#1C1917]">
                      Scene {idx + 1} · {scene.durationSec}s
                    </span>
                    <label className="inline-flex cursor-pointer items-center gap-1 font-medium text-[#9A4D21] hover:underline">
                      <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Upload Photo</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={(e) => handleScenePhotoUpload(idx, e)}
                        className="sr-only"
                      />
                    </label>
                  </div>

                  <div className="mt-3 aspect-[16/9] overflow-hidden rounded-md border border-[#E5DDD0] bg-[#F2EDE4]">
                    <img
                      src={scene.imageUrl || ARCHIVAL_GALLERY[0].url}
                      alt={scene.captionText}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  </div>

                  <select
                    value={scene.imageUrl}
                    onChange={(e) =>
                      setEditableScenes((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, imageUrl: e.target.value } : item,
                        ),
                      )
                    }
                    className="mt-2.5 w-full rounded border border-[#D6CEBE] bg-white px-2.5 py-1.5 text-xs text-[#1C1917]"
                  >
                    {photoPool.map((p, pIdx) => (
                      <option key={`${p.url}-${pIdx}`} value={p.url}>
                        {p.label}
                      </option>
                    ))}
                  </select>

                  <input
                    type="text"
                    value={scene.captionText}
                    onChange={(e) =>
                      setEditableScenes((prev) =>
                        prev.map((item, i) =>
                          i === idx
                            ? { ...item, captionText: e.target.value }
                            : item,
                        ),
                      )
                    }
                    placeholder="On-screen caption..."
                    className="mt-2.5 w-full rounded border border-[#D6CEBE] bg-white px-2.5 py-1.5 text-xs font-medium text-[#1C1917]"
                  />

                  <p className="mt-2 text-xs leading-relaxed text-[#78716C]">
                    Visual cue: {scene.visualPrompt}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#E5DDD0] pt-5">
            <p className="text-xs text-[#57534E]">
              Combines your photos with Ken Burns motion, burned-in captions, Gemini voiceover, and warm ambient harmony in FFmpeg.
            </p>
            <button
              type="button"
              disabled={!!loadingStep}
              onClick={handleRenderVideo}
              className="inline-flex items-center gap-2 rounded-lg bg-[#9A4D21] px-6 py-3 text-sm font-medium text-white hover:bg-[#7C3A16] disabled:opacity-60"
            >
              <Film className="h-4 w-4" aria-hidden="true" />
              <span>Render Final Memory Video</span>
            </button>
          </div>
        </section>
      )}

      {/* Video Preview & Library */}
      {(latestVideo || videos.length > 0) && (
        <section className="space-y-6 rounded-xl border border-[#E5DDD0] bg-white p-6 sm:p-8">
          <h2 className="font-serif-display text-2xl font-semibold text-[#1C1917]">
            {latestVideo ? 'Video Preview & Download' : 'Your Memory Videos'}
          </h2>

          {latestVideo && (
            <div className="space-y-4">
              <video
                key={latestVideo.videoUrl}
                controls
                poster={latestVideo.thumbnailUrl || undefined}
                src={latestVideo.videoUrl}
                className="aspect-video w-full rounded-lg border border-[#E5DDD0] bg-[#1C1917]"
              />
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h3 className="font-serif-display text-xl font-semibold text-[#1C1917]">
                    {latestVideo.title}
                  </h3>
                  <p className="font-mono-tabular mt-1 text-xs text-[#78716C]">
                    {latestVideo.durationSec}s · {latestVideo.resolution} ·{' '}
                    {(latestVideo.fileSizeBytes / (1024 * 1024)).toFixed(2)} MB
                  </p>
                </div>
                <a
                  href={latestVideo.videoUrl}
                  download
                  className="inline-flex items-center gap-2 rounded-lg bg-[#9A4D21] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#7C3A16]"
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  <span>Download MP4 Video</span>
                </a>
              </div>
            </div>
          )}

          {videos.length > 1 && (
            <div className="border-t border-[#E5DDD0] pt-6">
              <h3 className="text-xs font-semibold tracking-wider uppercase text-[#78716C]">
                All Rendered Videos
              </h3>
              <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {videos.map((v) => (
                  <div
                    key={v.id}
                    className="overflow-hidden rounded-lg border border-[#E5DDD0] bg-[#FBF9F5]"
                  >
                    <button
                      type="button"
                      onClick={() => setLatestVideo(v)}
                      className="block aspect-video w-full bg-[#1C1917]"
                    >
                      {v.thumbnailUrl ? (
                        <img
                          src={v.thumbnailUrl}
                          alt={v.title}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <span className="text-xs text-white">Preview</span>
                      )}
                    </button>
                    <div className="flex items-center justify-between gap-2 p-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-[#1C1917]">
                          {v.title}
                        </p>
                        <p className="font-mono-tabular text-xs text-[#78716C]">
                          {v.durationSec}s
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteVideo(v.id)}
                        aria-label="Delete video"
                        className="rounded p-1.5 text-[#78716C] hover:text-[#B91C1C]"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {projects.length > 0 && !activeProject && (
            <div className="border-t border-[#E5DDD0] pt-5">
              <h3 className="text-xs font-semibold tracking-wider uppercase text-[#78716C]">
                Reopen Draft Video Projects
              </h3>
              <div className="mt-3 flex flex-wrap gap-2">
                {projects.slice(0, 5).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setActiveProject(p);
                      setEditableScenes(p.scenes || []);
                      setNarrationAudioUrl(p.narrationAudioUrl || '');
                    }}
                    className="rounded-lg border border-[#D6CEBE] bg-[#FBF9F5] px-3 py-1.5 text-xs font-medium text-[#1C1917] hover:bg-[#F2EDE4]"
                  >
                    {p.title}
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
