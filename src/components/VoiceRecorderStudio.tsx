import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Mic,
  Pause,
  Play,
  RotateCcw,
  Square,
  Upload,
  Wand2,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { DiaryEntryFull, MemoryCategory } from '../types.ts';

interface VoiceRecorderStudioProps {
  categories: MemoryCategory[];
  onMemorySaved: () => Promise<void>;
  onGoToTimeline: () => void;
  onGoToVideo: () => void;
}

type InputMode = 'voice' | 'text';

export function VoiceRecorderStudio({
  categories,
  onMemorySaved,
  onGoToTimeline,
  onGoToVideo,
}: VoiceRecorderStudioProps) {
  const [mode, setMode] = useState<InputMode>('voice');
  const [title, setTitle] = useState('');
  const [memoryDate, setMemoryDate] = useState(
    new Date().toISOString().slice(0, 10),
  );
  const [tagsInput, setTagsInput] = useState('');

  // Recording state
  const [recState, setRecState] = useState<
    'idle' | 'recording' | 'paused' | 'stopped'
  >('idle');
  const [durationSec, setDurationSec] = useState(0);
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [audioPreviewUrl, setAudioPreviewUrl] = useState<string | null>(null);
  const [waveformSamples, setWaveformSamples] = useState<number[]>([]);

  // Text fallback mode state
  const [spokenText, setSpokenText] = useState('');

  // Processing & Review state
  const [processing, setProcessing] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [createdEntry, setCreatedEntry] = useState<{
    id: number;
    title: string;
    memoryDate: string;
    rawTranscript: string;
    diaryContent: string;
    shortSummary: string;
    detailedStory: string;
    highlights: string[];
    emotions: string[];
    lifeChapter: string;
    categoryId: number | null;
  } | null>(null);
  const [savingEdits, setSavingEdits] = useState(false);
  const [editsSaved, setEditsSaved] = useState(false);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    return () => {
      cleanupAudioResources();
      if (audioPreviewUrl) URL.revokeObjectURL(audioPreviewUrl);
    };
  }, [audioPreviewUrl]);

  const cleanupAudioResources = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
  };

  const drawWaveform = () => {
    const canvas = canvasRef.current;
    const analyser = analyserRef.current;
    if (!canvas || !analyser) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const bufferLength = analyser.frequencyBinCount;
    const dataArray = new Uint8Array(bufferLength);

    const renderFrame = () => {
      if (!analyserRef.current) return;
      analyserRef.current.getByteFrequencyData(dataArray);

      const width = canvas.width;
      const height = canvas.height;
      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = '#F2EDE4';
      ctx.fillRect(0, 0, width, height);

      const bars = 48;
      const step = Math.max(1, Math.floor(bufferLength / bars));
      const barWidth = Math.max(3, (width - 32) / bars - 3);
      let avgEnergy = 0;

      for (let i = 0; i < bars; i++) {
        const val = dataArray[i * step] || 0;
        avgEnergy += val;
        const barH = Math.max(6, (val / 255) * (height - 20));
        const x = 16 + i * (barWidth + 3);
        const y = (height - barH) / 2;
        ctx.fillStyle = '#9A4D21';
        ctx.beginPath();
        ctx.roundRect(x, y, barWidth, barH, 2);
        ctx.fill();
      }

      const norm = Math.round((avgEnergy / bars / 255) * 100);
      setWaveformSamples((prev) =>
        prev.length > 60 ? [...prev.slice(-59), norm] : [...prev, norm],
      );

      animFrameRef.current = requestAnimationFrame(renderFrame);
    };

    renderFrame();
  };

  const startRecording = async () => {
    setErrorMessage(null);
    setCreatedEntry(null);
    setEditsSaved(false);

    if (!navigator.mediaDevices?.getUserMedia) {
      setErrorMessage(
        'Microphone recording is not supported in this browser. You can upload an audio file or switch to text input.',
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const audioCtx = new AudioContext();
      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      audioCtxRef.current = audioCtx;
      analyserRef.current = analyser;

      const mimeType = MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : '';
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, {
          type: recorder.mimeType || 'audio/webm',
        });
        setAudioBlob(blob);
        if (audioPreviewUrl) URL.revokeObjectURL(audioPreviewUrl);
        setAudioPreviewUrl(URL.createObjectURL(blob));
        cleanupAudioResources();
      };

      mediaRecorderRef.current = recorder;
      recorder.start(250);
      setDurationSec(0);
      setWaveformSamples([]);
      setRecState('recording');

      timerRef.current = window.setInterval(() => {
        setDurationSec((s) => s + 1);
      }, 1000);

      drawWaveform();
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? `Microphone permission denied or unavailable: ${err.message}`
          : 'Could not access microphone.',
      );
    }
  };

  const pauseRecording = () => {
    const rec = mediaRecorderRef.current;
    if (rec && rec.state === 'recording') {
      rec.pause();
      if (timerRef.current) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      if (animFrameRef.current) {
        cancelAnimationFrame(animFrameRef.current);
        animFrameRef.current = null;
      }
      setRecState('paused');
    }
  };

  const resumeRecording = () => {
    const rec = mediaRecorderRef.current;
    if (rec && rec.state === 'paused') {
      rec.resume();
      timerRef.current = window.setInterval(() => {
        setDurationSec((s) => s + 1);
      }, 1000);
      setRecState('recording');
      drawWaveform();
    }
  };

  const stopRecording = () => {
    const rec = mediaRecorderRef.current;
    if (rec && (rec.state === 'recording' || rec.state === 'paused')) {
      rec.stop();
      setRecState('stopped');
    }
  };

  const resetRecording = () => {
    cleanupAudioResources();
    setRecState('idle');
    setDurationSec(0);
    setAudioBlob(null);
    if (audioPreviewUrl) URL.revokeObjectURL(audioPreviewUrl);
    setAudioPreviewUrl(null);
    setWaveformSamples([]);
    setErrorMessage(null);
  };

  const handleAudioUpload = (ev: React.ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    if (!file) return;
    setErrorMessage(null);
    setCreatedEntry(null);
    setAudioBlob(file);
    if (audioPreviewUrl) URL.revokeObjectURL(audioPreviewUrl);
    const url = URL.createObjectURL(file);
    setAudioPreviewUrl(url);
    setRecState('stopped');

    // Read duration from audio metadata
    const probe = new Audio(url);
    probe.onloadedmetadata = () => {
      if (Number.isFinite(probe.duration)) {
        setDurationSec(Math.max(1, Math.round(probe.duration)));
      }
    };
  };

  const handleSaveAndProcessVoice = async (autoProcess: boolean) => {
    if (!audioBlob) {
      setErrorMessage('Please record a voice note or upload an audio file first.');
      return;
    }

    setProcessing(true);
    setErrorMessage(null);
    setStatusMessage(
      autoProcess
        ? 'Uploading audio, transcribing speech, and writing your diary entry...'
        : 'Saving your audio recording...',
    );

    try {
      const form = new FormData();
      form.append('audio', audioBlob, 'voice_note.webm');
      form.append('title', title.trim() || 'Voice Memory');
      form.append('recordedDate', memoryDate);
      form.append('durationSeconds', String(Math.max(1, durationSec)));
      form.append('tags', tagsInput);
      form.append('waveformJson', JSON.stringify(waveformSamples));
      form.append('autoProcess', String(autoProcess));

      const res = await authFetch('/api/voice-notes', {
        method: 'POST',
        body: form,
      });
      const data = (await res.json()) as {
        error?: string;
        diaryEntry?: DiaryEntryFull;
        structured?: {
          highlights: string[];
          emotions: string[];
        };
      };

      if (!res.ok) {
        throw new Error(data.error || 'Failed to save voice recording.');
      }

      if (data.diaryEntry) {
        setCreatedEntry({
          id: data.diaryEntry.id,
          title: data.diaryEntry.title,
          memoryDate: data.diaryEntry.memoryDate,
          rawTranscript: data.diaryEntry.rawTranscript,
          diaryContent: data.diaryEntry.diaryContent,
          shortSummary: data.diaryEntry.shortSummary,
          detailedStory: data.diaryEntry.detailedStory,
          highlights: data.structured?.highlights || [],
          emotions: data.structured?.emotions || [],
          lifeChapter: data.diaryEntry.lifeChapter,
          categoryId: data.diaryEntry.categoryId,
        });
      }

      setStatusMessage(
        autoProcess
          ? 'Voice note transcribed and formatted into your diary. Review and edit below.'
          : 'Audio recording saved privately.',
      );
      await onMemorySaved();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to process recording.',
      );
      setStatusMessage(null);
    } finally {
      setProcessing(false);
    }
  };

  const handleProcessTextNote = async () => {
    if (!spokenText.trim()) {
      setErrorMessage('Please enter or paste your spoken memory first.');
      return;
    }
    setProcessing(true);
    setErrorMessage(null);
    setStatusMessage('Turning your note into a structured diary entry...');
    try {
      const tags = tagsInput
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);

      const res = await authFetch('/api/diary-entries', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(),
          memoryDate,
          rawTranscript: spokenText.trim(),
          tags,
          useAiPolish: true,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        diaryEntry?: {
          id: number;
          title: string;
          memoryDate: string;
          rawTranscript: string;
          diaryContent: string;
          shortSummary: string;
          detailedStory: string;
          highlightsJson: string;
          emotionsJson: string;
          lifeChapter: string;
          categoryId: number | null;
        };
      };
      if (!res.ok || !data.diaryEntry) {
        throw new Error(data.error || 'Failed to create diary entry.');
      }

      const d = data.diaryEntry;
      setCreatedEntry({
        id: d.id,
        title: d.title,
        memoryDate: d.memoryDate,
        rawTranscript: d.rawTranscript,
        diaryContent: d.diaryContent,
        shortSummary: d.shortSummary,
        detailedStory: d.detailedStory,
        highlights: JSON.parse(d.highlightsJson || '[]'),
        emotions: JSON.parse(d.emotionsJson || '[]'),
        lifeChapter: d.lifeChapter,
        categoryId: d.categoryId,
      });
      setStatusMessage('Diary entry created. You can refine any details below.');
      await onMemorySaved();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Failed to process note.',
      );
      setStatusMessage(null);
    } finally {
      setProcessing(false);
    }
  };

  const handleSaveDiaryEdits = async () => {
    if (!createdEntry) return;
    setSavingEdits(true);
    setEditsSaved(false);
    try {
      const res = await authFetch(`/api/diary-entries/${createdEntry.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          title: createdEntry.title,
          memoryDate: createdEntry.memoryDate,
          diaryContent: createdEntry.diaryContent,
          shortSummary: createdEntry.shortSummary,
          detailedStory: createdEntry.detailedStory,
          lifeChapter: createdEntry.lifeChapter,
          categoryId: createdEntry.categoryId,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Failed to save edits.');
      setEditsSaved(true);
      await onMemorySaved();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Could not save edits.',
      );
    } finally {
      setSavingEdits(false);
    }
  };

  const formatDuration = (total: number) => {
    const mins = Math.floor(total / 60);
    const secs = total % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col justify-between gap-4 border-b border-[#E5DDD0] pb-6 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-medium tracking-widest uppercase text-[#78716C]">
            Daily Voice Notes Studio
          </p>
          <h1 className="font-serif-display mt-2 text-3xl font-semibold text-[#1C1917]">
            Speak today’s memory
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-[#57534E]">
            Record your thoughts naturally or upload an existing audio clip. We preserve your original voice file and gently turn your words into an editable diary entry.
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-[#E5DDD0] bg-[#F2EDE4] p-1">
          <button
            type="button"
            onClick={() => setMode('voice')}
            className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              mode === 'voice'
                ? 'bg-white text-[#1C1917] shadow-xs'
                : 'text-[#57534E] hover:text-[#1C1917]'
            }`}
          >
            Voice Recorder &amp; Audio
          </button>
          <button
            type="button"
            onClick={() => setMode('text')}
            className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              mode === 'text'
                ? 'bg-white text-[#1C1917] shadow-xs'
                : 'text-[#57534E] hover:text-[#1C1917]'
            }`}
          >
            Quick Spoken Text
          </button>
        </div>
      </div>

      {/* Metadata fields */}
      <div className="grid gap-4 rounded-xl border border-[#E5DDD0] bg-white p-6 sm:grid-cols-3">
        <div>
          <label
            htmlFor="memory-title"
            className="block text-xs font-medium text-[#57534E]"
          >
            Memory Title (optional — AI can suggest one)
          </label>
          <input
            id="memory-title"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g., Courtyard lunch with college friends"
            className="mt-1.5 w-full rounded-lg border border-[#D6CEBE] bg-[#FBF9F5] px-3 py-2 text-sm text-[#1C1917] focus:border-[#9A4D21] focus:outline-none"
          />
        </div>
        <div>
          <label
            htmlFor="memory-date"
            className="block text-xs font-medium text-[#57534E]"
          >
            Memory Date
          </label>
          <input
            id="memory-date"
            type="date"
            value={memoryDate}
            onChange={(e) => setMemoryDate(e.target.value)}
            className="font-mono-tabular mt-1.5 w-full rounded-lg border border-[#D6CEBE] bg-[#FBF9F5] px-3 py-2 text-sm text-[#1C1917] focus:border-[#9A4D21] focus:outline-none"
          />
        </div>
        <div>
          <label
            htmlFor="memory-tags"
            className="block text-xs font-medium text-[#57534E]"
          >
            Optional Tags (comma-separated)
          </label>
          <input
            id="memory-tags"
            type="text"
            value={tagsInput}
            onChange={(e) => setTagsInput(e.target.value)}
            placeholder="college, friends, gratitude"
            className="mt-1.5 w-full rounded-lg border border-[#D6CEBE] bg-[#FBF9F5] px-3 py-2 text-sm text-[#1C1917] focus:border-[#9A4D21] focus:outline-none"
          />
        </div>
      </div>

      {mode === 'voice' ? (
        <section className="rounded-xl border border-[#E5DDD0] bg-white p-6 sm:p-8">
          <div className="flex flex-col items-center justify-between gap-4 sm:flex-row">
            <div>
              <p className="text-xs font-medium tracking-wider uppercase text-[#78716C]">
                {recState === 'recording'
                  ? 'Recording Live'
                  : recState === 'paused'
                    ? 'Recording Paused'
                    : recState === 'stopped'
                      ? 'Audio Ready'
                      : 'Microphone Ready'}
              </p>
              <p className="font-mono-tabular mt-1 text-4xl font-medium text-[#1C1917]">
                {formatDuration(durationSec)}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {recState === 'idle' && (
                <button
                  type="button"
                  onClick={startRecording}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#9A4D21] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#7C3A16]"
                >
                  <Mic className="h-4 w-4" aria-hidden="true" />
                  <span>Start Recording</span>
                </button>
              )}

              {recState === 'recording' && (
                <>
                  <button
                    type="button"
                    onClick={pauseRecording}
                    className="inline-flex items-center gap-2 rounded-lg border border-[#D6CEBE] bg-[#FBF9F5] px-4 py-2.5 text-sm font-medium text-[#1C1917] hover:bg-[#F2EDE4]"
                  >
                    <Pause className="h-4 w-4" aria-hidden="true" />
                    <span>Pause</span>
                  </button>
                  <button
                    type="button"
                    onClick={stopRecording}
                    className="inline-flex items-center gap-2 rounded-lg bg-[#1C1917] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#292524]"
                  >
                    <Square className="h-4 w-4" aria-hidden="true" />
                    <span>Stop</span>
                  </button>
                </>
              )}

              {recState === 'paused' && (
                <>
                  <button
                    type="button"
                    onClick={resumeRecording}
                    className="inline-flex items-center gap-2 rounded-lg bg-[#9A4D21] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#7C3A16]"
                  >
                    <Play className="h-4 w-4" aria-hidden="true" />
                    <span>Resume</span>
                  </button>
                  <button
                    type="button"
                    onClick={stopRecording}
                    className="inline-flex items-center gap-2 rounded-lg bg-[#1C1917] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#292524]"
                  >
                    <Square className="h-4 w-4" aria-hidden="true" />
                    <span>Stop</span>
                  </button>
                </>
              )}

              {recState === 'stopped' && (
                <button
                  type="button"
                  onClick={resetRecording}
                  className="inline-flex items-center gap-2 rounded-lg border border-[#D6CEBE] bg-[#FBF9F5] px-4 py-2.5 text-sm font-medium text-[#1C1917] hover:bg-[#F2EDE4]"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  <span>Record Again</span>
                </button>
              )}

              <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-[#D6CEBE] bg-[#FBF9F5] px-4 py-2.5 text-sm font-medium text-[#1C1917] hover:bg-[#F2EDE4]">
                <Upload className="h-4 w-4" aria-hidden="true" />
                <span>Upload Audio</span>
                <input
                  type="file"
                  accept="audio/*,.mp3,.wav,.m4a,.ogg,.webm"
                  onChange={handleAudioUpload}
                  className="sr-only"
                />
              </label>
            </div>
          </div>

          {/* Live waveform canvas */}
          <div className="mt-6 overflow-hidden rounded-lg border border-[#E5DDD0] bg-[#F2EDE4]">
            <canvas
              ref={canvasRef}
              width={900}
              height={96}
              className="h-24 w-full"
            />
          </div>

          {audioPreviewUrl && (
            <div className="mt-5 flex flex-col justify-between gap-4 border-t border-[#E5DDD0] pt-5 sm:flex-row sm:items-center">
              <audio controls src={audioPreviewUrl} className="w-full sm:max-w-md" />
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={processing}
                  onClick={() => handleSaveAndProcessVoice(false)}
                  className="rounded-lg border border-[#D6CEBE] bg-[#FBF9F5] px-4 py-2.5 text-sm font-medium text-[#1C1917] hover:bg-[#F2EDE4] disabled:opacity-60"
                >
                  Save Audio Only
                </button>
                <button
                  type="button"
                  disabled={processing}
                  onClick={() => handleSaveAndProcessVoice(true)}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#9A4D21] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#7C3A16] disabled:opacity-60"
                >
                  <Wand2 className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {processing ? 'Transcribing & Writing...' : 'Save & Convert to Diary'}
                  </span>
                </button>
              </div>
            </div>
          )}
        </section>
      ) : (
        <section className="rounded-xl border border-[#E5DDD0] bg-white p-6 sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label
              htmlFor="spoken-text-input"
              className="text-sm font-medium text-[#1C1917]"
            >
              Paste or dictate what happened today
            </label>
            <button
              type="button"
              onClick={() =>
                setSpokenText(
                  'Today I went to college. I met my friends. We enjoyed lunch together. I learned something new and came home happily.',
                )
              }
              className="text-xs font-medium text-[#9A4D21] underline underline-offset-4 hover:text-[#7C3A16]"
            >
              Try Sample Spoken Note
            </button>
          </div>
          <textarea
            id="spoken-text-input"
            rows={5}
            value={spokenText}
            onChange={(e) => setSpokenText(e.target.value)}
            placeholder="Today I went to college. I met my friends. We enjoyed lunch together..."
            className="mt-3 w-full rounded-lg border border-[#D6CEBE] bg-[#FBF9F5] p-4 text-sm leading-relaxed text-[#1C1917] focus:border-[#9A4D21] focus:outline-none"
          />
          <div className="mt-4 flex justify-end">
            <button
              type="button"
              disabled={processing}
              onClick={handleProcessTextNote}
              className="inline-flex items-center gap-2 rounded-lg bg-[#9A4D21] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#7C3A16] disabled:opacity-60"
            >
              <Wand2 className="h-4 w-4" aria-hidden="true" />
              <span>{processing ? 'Writing Diary...' : 'Convert to Diary Entry'}</span>
            </button>
          </div>
        </section>
      )}

      {statusMessage && (
        <div className="rounded-lg border border-[#3F6248]/30 bg-[#F0F5F1] px-4 py-3 text-sm text-[#2D4A35]">
          {statusMessage}
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="rounded-lg border border-[#B91C1C]/30 bg-[#FEF2F2] px-4 py-3 text-sm text-[#991B1B]"
        >
          {errorMessage}
        </div>
      )}

      {/* Editable AI Diary Review Panel */}
      {createdEntry && (
        <section className="rounded-xl border border-[#E5DDD0] bg-white p-6 sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E5DDD0] pb-4">
            <div>
              <p className="text-xs font-medium tracking-widest uppercase text-[#78716C]">
                AI Diary Draft · Ready for Your Edits
              </p>
              <h2 className="font-serif-display mt-1 text-2xl font-semibold text-[#1C1917]">
                Review &amp; Save Memory
              </h2>
            </div>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={onGoToTimeline}
                className="rounded-lg border border-[#D6CEBE] px-4 py-2 text-xs font-medium text-[#1C1917] hover:bg-[#F2EDE4]"
              >
                View in Timeline
              </button>
              <button
                type="button"
                onClick={onGoToVideo}
                className="rounded-lg border border-[#9A4D21] px-4 py-2 text-xs font-medium text-[#9A4D21] hover:bg-[#9A4D21]/5"
              >
                Create Memory Video
              </button>
            </div>
          </div>

          <div className="mt-6 grid gap-6 lg:grid-cols-12">
            <div className="space-y-4 lg:col-span-8">
              <div>
                <label className="block text-xs font-medium text-[#57534E]">
                  Final Memory Title
                </label>
                <input
                  type="text"
                  value={createdEntry.title}
                  onChange={(e) =>
                    setCreatedEntry({ ...createdEntry, title: e.target.value })
                  }
                  className="font-serif-display mt-1.5 w-full rounded-lg border border-[#D6CEBE] bg-[#FBF9F5] px-3 py-2 text-lg font-semibold text-[#1C1917]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#57534E]">
                  Polished Diary Entry (Editable)
                </label>
                <textarea
                  rows={6}
                  value={createdEntry.diaryContent}
                  onChange={(e) =>
                    setCreatedEntry({
                      ...createdEntry,
                      diaryContent: e.target.value,
                    })
                  }
                  className="mt-1.5 w-full rounded-lg border border-[#D6CEBE] bg-[#FBF9F5] p-3.5 text-sm leading-relaxed text-[#1C1917]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#57534E]">
                  Detailed Narrative
                </label>
                <textarea
                  rows={4}
                  value={createdEntry.detailedStory}
                  onChange={(e) =>
                    setCreatedEntry({
                      ...createdEntry,
                      detailedStory: e.target.value,
                    })
                  }
                  className="mt-1.5 w-full rounded-lg border border-[#D6CEBE] bg-[#FBF9F5] p-3.5 text-sm leading-relaxed text-[#1C1917]"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-[#57534E]">
                    Category
                  </label>
                  <select
                    value={createdEntry.categoryId ?? ''}
                    onChange={(e) =>
                      setCreatedEntry({
                        ...createdEntry,
                        categoryId: e.target.value
                          ? Number.parseInt(e.target.value, 10)
                          : null,
                      })
                    }
                    className="mt-1.5 w-full rounded-lg border border-[#D6CEBE] bg-[#FBF9F5] px-3 py-2 text-sm text-[#1C1917]"
                  >
                    <option value="">General</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#57534E]">
                    Short Summary
                  </label>
                  <input
                    type="text"
                    value={createdEntry.shortSummary}
                    onChange={(e) =>
                      setCreatedEntry({
                        ...createdEntry,
                        shortSummary: e.target.value,
                      })
                    }
                    className="mt-1.5 w-full rounded-lg border border-[#D6CEBE] bg-[#FBF9F5] px-3 py-2 text-sm text-[#1C1917]"
                  />
                </div>
              </div>

              <div className="flex items-center gap-4 pt-2">
                <button
                  type="button"
                  disabled={savingEdits}
                  onClick={handleSaveDiaryEdits}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#9A4D21] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#7C3A16] disabled:opacity-60"
                >
                  {editsSaved ? (
                    <>
                      <Check className="h-4 w-4" aria-hidden="true" />
                      <span>Saved to Diary</span>
                    </>
                  ) : (
                    <span>{savingEdits ? 'Saving...' : 'Save Final Edits'}</span>
                  )}
                </button>
              </div>
            </div>

            <aside className="space-y-5 border-t border-[#E5DDD0] pt-5 lg:col-span-4 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-6">
              <div>
                <h3 className="text-xs font-semibold tracking-wider uppercase text-[#78716C]">
                  Original Spoken Transcript
                </h3>
                <p className="mt-2 text-xs leading-relaxed text-[#57534E]">
                  {createdEntry.rawTranscript || 'No spoken transcript.'}
                </p>
              </div>

              {createdEntry.highlights.length > 0 && (
                <div className="border-t border-[#E5DDD0] pt-4">
                  <h3 className="text-xs font-semibold tracking-wider uppercase text-[#78716C]">
                    Key Highlights
                  </h3>
                  <ul className="mt-2 list-disc space-y-1.5 pl-4 text-xs text-[#292524]">
                    {createdEntry.highlights.map((h, i) => (
                      <li key={i}>{h}</li>
                    ))}
                  </ul>
                </div>
              )}

              {createdEntry.emotions.length > 0 && (
                <div className="border-t border-[#E5DDD0] pt-4">
                  <h3 className="text-xs font-semibold tracking-wider uppercase text-[#78716C]">
                    Expressed Emotions
                  </h3>
                  <p className="mt-2 text-sm text-[#1C1917]">
                    {createdEntry.emotions.join(' · ')}
                  </p>
                </div>
              )}
            </aside>
          </div>
        </section>
      )}
    </div>
  );
}
