import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import dotenv from 'dotenv';
import express from 'express';
import multer from 'multer';
import {
  createDiaryEntry,
  createGeneratedStory,
  createGeneratedVideo,
  createPhoto,
  createSharedMemory,
  createVideoProject,
  createVoiceRecording,
  deleteDiaryEntry,
  deleteGeneratedVideo,
  deletePhoto,
  deleteUserAccount,
  getCategories,
  getDashboardStats,
  getDiaryEntryById,
  getOrCreateUser,
  getPublicSharedMemoryByToken,
  getUserProfile,
  getVideoProjectWithScenes,
  getVoiceRecordingById,
  listDiaryEntriesFull,
  listPhotos,
  listSharedMemories,
  listVideoProjectsWithVideos,
  listVoiceRecordings,
  replaceVideoScenes,
  revokeSharedMemory,
  seedSampleArchiveForUser,
  updateDiaryEntry,
  updateUserProfile,
  updateVideoProject,
  updateVoiceRecordingTranscript,
} from './src/db/repository.ts';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import {
  generateDiaryFromTranscript,
  generateStoryFromDiary,
  generateVideoBlueprint,
  synthesizeNarrationWav,
  transcribeAudioBuffer,
} from './src/services/geminiService.ts';
import { getVideoRenderProvider } from './src/services/videoService.ts';

dotenv.config();

const ROOT_DIR = process.cwd();
const UPLOADS_DIR = path.resolve(ROOT_DIR, 'uploads');
const AUDIO_DIR = path.resolve(UPLOADS_DIR, 'audio');
const PHOTOS_DIR = path.resolve(UPLOADS_DIR, 'photos');
const NARRATION_DIR = path.resolve(UPLOADS_DIR, 'narration');
const VIDEOS_DIR = path.resolve(ROOT_DIR, 'generated_videos');

async function ensureStorageDirs() {
  await Promise.all([
    fs.mkdir(AUDIO_DIR, { recursive: true }),
    fs.mkdir(PHOTOS_DIR, { recursive: true }),
    fs.mkdir(NARRATION_DIR, { recursive: true }),
    fs.mkdir(VIDEOS_DIR, { recursive: true }),
  ]);
}

const audioUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (
      file.mimetype.startsWith('audio/') ||
      file.mimetype === 'video/webm' ||
      file.mimetype === 'application/octet-stream'
    ) {
      cb(null, true);
    } else {
      cb(new Error('Unsupported audio format. Please record or upload MP3, WAV, M4A, OGG, or WebM audio.'));
    }
  },
});

const photoUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (
      ['image/jpeg', 'image/png', 'image/webp', 'image/jpg'].includes(
        file.mimetype.toLowerCase(),
      )
    ) {
      cb(null, true);
    } else {
      cb(new Error('Unsupported image format. Please upload JPG, PNG, or WebP photos.'));
    }
  },
});

function extFromMime(mime: string, fallback: string): string {
  const clean = mime.toLowerCase().split(';')[0].trim();
  const map: Record<string, string> = {
    'audio/webm': '.webm',
    'video/webm': '.webm',
    'audio/mp3': '.mp3',
    'audio/mpeg': '.mp3',
    'audio/wav': '.wav',
    'audio/wave': '.wav',
    'audio/x-wav': '.wav',
    'audio/ogg': '.ogg',
    'audio/mp4': '.m4a',
    'audio/x-m4a': '.m4a',
    'image/jpeg': '.jpg',
    'image/jpg': '.jpg',
    'image/png': '.png',
    'image/webp': '.webp',
  };
  return map[clean] || fallback;
}

function resolveInsideDir(urlPath: string, baseDir: string): string | null {
  if (!urlPath) return null;
  const filename = path.basename(urlPath);
  const resolved = path.resolve(baseDir, filename);
  if (!resolved.startsWith(baseDir + path.sep)) return null;
  return resolved;
}

async function resolveCurrentUser(req: AuthRequest) {
  const uid = req.user?.uid;
  if (!uid) throw new Error('Missing authenticated user ID');
  const email = req.user?.email || 'member@diaryvoicenotes.local';
  const name = req.user?.name || email.split('@')[0];
  return await getOrCreateUser(uid, email, name);
}

async function startServer() {
  await ensureStorageDirs();

  const app = express();
  app.use(express.json({ limit: '15mb' }));

  // Serve uploaded media and generated videos safely
  app.use('/uploads', express.static(UPLOADS_DIR));
  app.use('/generated_videos', express.static(VIDEOS_DIR));

  // Health endpoint
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Public shared memory collection (only active & consent-confirmed)
  app.get('/api/shared/:token', async (req, res) => {
    try {
      const token = String(req.params.token || '').trim();
      if (!token || !/^[a-f0-9]{16,64}$/.test(token)) {
        res.status(404).json({ error: 'Shared collection not found.' });
        return;
      }
      const data = await getPublicSharedMemoryByToken(token);
      if (!data) {
        res.status(404).json({ error: 'This shared memory link is inactive or unavailable.' });
        return;
      }
      res.json(data);
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Unable to load shared memories.',
      });
    }
  });

  // Current user profile, stats, and categories
  app.get('/api/me', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveCurrentUser(req);
      const [{ profile }, stats, categories] = await Promise.all([
        getUserProfile(user.id),
        getDashboardStats(user.id),
        getCategories(user.id),
      ]);
      res.json({ user, profile, stats, categories });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to load profile.',
      });
    }
  });

  app.put('/api/profile', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveCurrentUser(req);
      const body = req.body as Record<string, unknown>;
      const updated = await updateUserProfile(user.id, {
        displayName: typeof body.displayName === 'string' ? body.displayName : undefined,
        bio: typeof body.bio === 'string' ? body.bio : undefined,
        familyLegacyNote:
          typeof body.familyLegacyNote === 'string' ? body.familyLegacyNote : undefined,
        birthYear: typeof body.birthYear === 'string' ? body.birthYear : undefined,
        hometown: typeof body.hometown === 'string' ? body.hometown : undefined,
        preferredVoice:
          typeof body.preferredVoice === 'string' ? body.preferredVoice : undefined,
      });
      res.json({ profile: updated });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to update profile.',
      });
    }
  });

  app.delete('/api/account', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveCurrentUser(req);
      const { filesToClean } = await deleteUserAccount(user.id);
      for (const f of filesToClean) {
        const audioCandidate = resolveInsideDir(f, AUDIO_DIR);
        const photoCandidate = resolveInsideDir(f, PHOTOS_DIR);
        const videoCandidate = resolveInsideDir(f, VIDEOS_DIR);
        for (const p of [audioCandidate, photoCandidate, videoCandidate]) {
          if (p && (f.startsWith('/uploads/') || f.startsWith('/generated_videos/'))) {
            await fs.unlink(p).catch(() => {});
          }
        }
      }
      res.json({ deleted: true });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to delete account.',
      });
    }
  });

  // Load sample life archive data for immediate demo exploration
  app.post('/api/demo/seed', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveCurrentUser(req);
      const result = await seedSampleArchiveForUser(user.id);
      res.json(result);
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to load sample memories.',
      });
    }
  });

  // Voice recordings + AI Voice-to-Diary processing
  app.get('/api/voice-notes', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveCurrentUser(req);
      const recordings = await listVoiceRecordings(user.id);
      res.json({ recordings });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to load recordings.',
      });
    }
  });

  app.post(
    '/api/voice-notes',
    requireAuth,
    audioUpload.single('audio'),
    async (req: AuthRequest, res) => {
      try {
        const user = await resolveCurrentUser(req);
        if (!req.file) {
          res.status(400).json({ error: 'Audio file is required.' });
          return;
        }

        const title = String(req.body.title || 'Voice Memory').trim().slice(0, 140);
        const recordedDate = String(
          req.body.recordedDate || new Date().toISOString().slice(0, 10),
        );
        const durationSeconds = Math.max(
          1,
          Number.parseInt(String(req.body.durationSeconds || '1'), 10) || 1,
        );
        const tagsInput = String(req.body.tags || '');
        const userTags = tagsInput
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean);
        const waveformJson = String(req.body.waveformJson || '[]');
        const autoProcess = String(req.body.autoProcess || 'true') === 'true';

        const ext = extFromMime(req.file.mimetype, '.webm');
        const filename = `voice_${user.id}_${Date.now()}_${crypto.randomBytes(4).toString('hex')}${ext}`;
        const filePath = path.resolve(AUDIO_DIR, filename);
        await fs.writeFile(filePath, req.file.buffer);

        const recording = await createVoiceRecording({
          userId: user.id,
          title,
          audioUrl: `/uploads/audio/${filename}`,
          mimeType: req.file.mimetype,
          durationSeconds,
          fileSizeBytes: req.file.size,
          waveformJson,
          recordedDate,
          status: 'recorded',
        });

        if (!autoProcess) {
          res.json({ recording, diaryEntry: null });
          return;
        }

        // Step 1 & 2: Speech-to-text via Gemini
        const transcript = await transcribeAudioBuffer(
          req.file.buffer,
          req.file.mimetype,
        );
        await updateVoiceRecordingTranscript(
          recording.id,
          user.id,
          transcript,
          'transcribed',
        );

        // Step 3-6: Structured Diary generation via Gemini
        const structured = await generateDiaryFromTranscript(
          transcript,
          title !== 'Voice Memory' ? title : undefined,
          recordedDate,
        );

        const categories = await getCategories(user.id);
        const matchedCat = categories.find(
          (c) => c.name.toLowerCase() === structured.suggestedCategory.toLowerCase(),
        );

        const combinedTags = [...new Set([...userTags, ...structured.suggestedTags])];

        const diaryEntry = await createDiaryEntry({
          userId: user.id,
          voiceRecordingId: recording.id,
          categoryId: matchedCat?.id ?? null,
          title: title !== 'Voice Memory' ? title : structured.title,
          memoryDate: recordedDate,
          rawTranscript: transcript,
          diaryContent: structured.diaryContent,
          shortSummary: structured.shortSummary,
          detailedStory: structured.detailedStory,
          highlights: structured.highlights,
          emotions: structured.emotions,
          lifeChapter: structured.lifeChapter,
          tags: combinedTags,
          isPrivate: true,
        });

        await updateVoiceRecordingTranscript(
          recording.id,
          user.id,
          transcript,
          'processed',
        );

        res.json({
          recording: { ...recording, transcript, status: 'processed' },
          diaryEntry,
          structured,
        });
      } catch (error) {
        console.error('Voice note processing error:', error);
        res.status(500).json({
          error:
            error instanceof Error
              ? error.message
              : 'Failed to save or transcribe voice recording.',
        });
      }
    },
  );

  app.post(
    '/api/voice-notes/:id/process',
    requireAuth,
    async (req: AuthRequest, res) => {
      try {
        const user = await resolveCurrentUser(req);
        const recordingId = Number.parseInt(String(req.params.id), 10);
        const recording = await getVoiceRecordingById(recordingId, user.id);
        if (!recording) {
          res.status(404).json({ error: 'Voice recording not found.' });
          return;
        }

        const audioPath = resolveInsideDir(recording.audioUrl, AUDIO_DIR);
        if (!audioPath) {
          res.status(400).json({ error: 'Invalid recording path.' });
          return;
        }
        const buffer = await fs.readFile(audioPath);
        const transcript =
          recording.transcript ||
          (await transcribeAudioBuffer(buffer, recording.mimeType));

        const structured = await generateDiaryFromTranscript(
          transcript,
          recording.title,
          recording.recordedDate,
        );

        const categories = await getCategories(user.id);
        const matchedCat = categories.find(
          (c) => c.name.toLowerCase() === structured.suggestedCategory.toLowerCase(),
        );

        const diaryEntry = await createDiaryEntry({
          userId: user.id,
          voiceRecordingId: recording.id,
          categoryId: matchedCat?.id ?? null,
          title: recording.title || structured.title,
          memoryDate: recording.recordedDate,
          rawTranscript: transcript,
          diaryContent: structured.diaryContent,
          shortSummary: structured.shortSummary,
          detailedStory: structured.detailedStory,
          highlights: structured.highlights,
          emotions: structured.emotions,
          lifeChapter: structured.lifeChapter,
          tags: structured.suggestedTags,
          isPrivate: true,
        });

        await updateVoiceRecordingTranscript(
          recording.id,
          user.id,
          transcript,
          'processed',
        );

        res.json({ diaryEntry, transcript });
      } catch (error) {
        res.status(500).json({
          error:
            error instanceof Error ? error.message : 'Failed to process recording.',
        });
      }
    },
  );

  // Diary entries CRUD
  app.get('/api/diary-entries', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveCurrentUser(req);
      const entries = await listDiaryEntriesFull(user.id);
      res.json({ entries });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to load diary entries.',
      });
    }
  });

  app.post('/api/diary-entries', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveCurrentUser(req);
      const body = req.body as Record<string, unknown>;
      const rawText = String(body.diaryContent || body.rawTranscript || '').trim();
      if (!rawText) {
        res.status(400).json({ error: 'Diary content or spoken text is required.' });
        return;
      }

      const useAiPolish = body.useAiPolish === true;
      const titleHint = typeof body.title === 'string' ? body.title.trim() : '';
      const memoryDate =
        typeof body.memoryDate === 'string' && body.memoryDate
          ? body.memoryDate
          : new Date().toISOString().slice(0, 10);
      const userTags = Array.isArray(body.tags)
        ? body.tags.map(String)
        : [];

      if (useAiPolish) {
        const structured = await generateDiaryFromTranscript(
          rawText,
          titleHint || undefined,
          memoryDate,
        );
        const categories = await getCategories(user.id);
        const matchedCat = categories.find(
          (c) => c.name.toLowerCase() === structured.suggestedCategory.toLowerCase(),
        );
        const entry = await createDiaryEntry({
          userId: user.id,
          categoryId:
            typeof body.categoryId === 'number'
              ? body.categoryId
              : (matchedCat?.id ?? null),
          title: titleHint || structured.title,
          memoryDate,
          rawTranscript: rawText,
          diaryContent: structured.diaryContent,
          shortSummary: structured.shortSummary,
          detailedStory: structured.detailedStory,
          highlights: structured.highlights,
          emotions: structured.emotions,
          lifeChapter:
            typeof body.lifeChapter === 'string' && body.lifeChapter
              ? body.lifeChapter
              : structured.lifeChapter,
          tags: [...new Set([...userTags, ...structured.suggestedTags])],
          isPrivate: true,
        });
        res.json({ diaryEntry: entry });
        return;
      }

      const entry = await createDiaryEntry({
        userId: user.id,
        categoryId: typeof body.categoryId === 'number' ? body.categoryId : null,
        title: titleHint || 'Personal Memory',
        memoryDate,
        rawTranscript: rawText,
        diaryContent: rawText,
        shortSummary: rawText.slice(0, 160),
        lifeChapter:
          typeof body.lifeChapter === 'string' && body.lifeChapter
            ? body.lifeChapter
            : 'Daily Life',
        tags: userTags,
        isPrivate: true,
      });
      res.json({ diaryEntry: entry });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to create diary entry.',
      });
    }
  });

  app.put('/api/diary-entries/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveCurrentUser(req);
      const entryId = Number.parseInt(String(req.params.id), 10);
      const body = req.body as Record<string, unknown>;
      const updated = await updateDiaryEntry(entryId, user.id, {
        title: typeof body.title === 'string' ? body.title : undefined,
        memoryDate: typeof body.memoryDate === 'string' ? body.memoryDate : undefined,
        diaryContent:
          typeof body.diaryContent === 'string' ? body.diaryContent : undefined,
        shortSummary:
          typeof body.shortSummary === 'string' ? body.shortSummary : undefined,
        detailedStory:
          typeof body.detailedStory === 'string' ? body.detailedStory : undefined,
        lifeChapter:
          typeof body.lifeChapter === 'string' ? body.lifeChapter : undefined,
        categoryId:
          typeof body.categoryId === 'number' || body.categoryId === null
            ? (body.categoryId as number | null)
            : undefined,
        tags: Array.isArray(body.tags) ? body.tags.map(String) : undefined,
      });
      if (!updated) {
        res.status(404).json({ error: 'Diary entry not found.' });
        return;
      }
      res.json({ diaryEntry: updated });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to update diary entry.',
      });
    }
  });

  app.delete('/api/diary-entries/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveCurrentUser(req);
      const entryId = Number.parseInt(String(req.params.id), 10);
      const deleted = await deleteDiaryEntry(entryId, user.id);
      if (!deleted) {
        res.status(404).json({ error: 'Diary entry not found.' });
        return;
      }
      res.json({ deleted: true });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to delete diary entry.',
      });
    }
  });

  // AI Story generation from a diary entry
  app.post(
    '/api/diary-entries/:id/stories',
    requireAuth,
    async (req: AuthRequest, res) => {
      try {
        const user = await resolveCurrentUser(req);
        const entryId = Number.parseInt(String(req.params.id), 10);
        const entry = await getDiaryEntryById(entryId, user.id);
        if (!entry) {
          res.status(404).json({ error: 'Diary entry not found.' });
          return;
        }

        const style = String(
          (req.body as Record<string, unknown>)?.style || 'Family storytelling',
        );
        const generated = await generateStoryFromDiary(
          entry.diaryContent,
          entry.title,
          style,
          entry.memoryDate,
        );

        const story = await createGeneratedStory({
          userId: user.id,
          diaryEntryId: entry.id,
          style,
          title: generated.title,
          storyText: generated.storyText,
          videoScript: generated.videoScript,
        });

        res.json({ story });
      } catch (error) {
        res.status(500).json({
          error:
            error instanceof Error ? error.message : 'Failed to generate AI story.',
        });
      }
    },
  );

  // Photos upload & management
  app.get('/api/photos', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveCurrentUser(req);
      const items = await listPhotos(user.id);
      res.json({ photos: items });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to load photos.',
      });
    }
  });

  app.post(
    '/api/photos',
    requireAuth,
    photoUpload.single('photo'),
    async (req: AuthRequest, res) => {
      try {
        const user = await resolveCurrentUser(req);
        if (!req.file) {
          res.status(400).json({ error: 'Image file is required.' });
          return;
        }
        const ext = extFromMime(req.file.mimetype, '.jpg');
        const filename = `photo_${user.id}_${Date.now()}_${crypto.randomBytes(4).toString('hex')}${ext}`;
        const filePath = path.resolve(PHOTOS_DIR, filename);
        await fs.writeFile(filePath, req.file.buffer);

        const diaryEntryIdRaw = req.body.diaryEntryId
          ? Number.parseInt(String(req.body.diaryEntryId), 10)
          : null;

        const photo = await createPhoto({
          userId: user.id,
          diaryEntryId: Number.isFinite(diaryEntryIdRaw) ? diaryEntryIdRaw : null,
          fileUrl: `/uploads/photos/${filename}`,
          caption: String(req.body.caption || '').slice(0, 200),
          takenDate: String(
            req.body.takenDate || new Date().toISOString().slice(0, 10),
          ),
        });

        res.json({ photo });
      } catch (error) {
        res.status(500).json({
          error: error instanceof Error ? error.message : 'Failed to upload photo.',
        });
      }
    },
  );

  app.delete('/api/photos/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveCurrentUser(req);
      const photoId = Number.parseInt(String(req.params.id), 10);
      const deleted = await deletePhoto(photoId, user.id);
      if (!deleted) {
        res.status(404).json({ error: 'Photo not found.' });
        return;
      }
      if (deleted.fileUrl.startsWith('/uploads/photos/')) {
        const p = resolveInsideDir(deleted.fileUrl, PHOTOS_DIR);
        if (p) await fs.unlink(p).catch(() => {});
      }
      res.json({ deleted: true });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to delete photo.',
      });
    }
  });

  // Memory Video Generator Workflow
  app.get('/api/videos', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveCurrentUser(req);
      const data = await listVideoProjectsWithVideos(user.id);
      res.json(data);
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to load video projects.',
      });
    }
  });

  app.post('/api/videos/blueprint', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveCurrentUser(req);
      const body = req.body as {
        entryIds?: number[];
        durationSec?: number;
        videoStyle?: string;
      };

      const entryIds = Array.isArray(body.entryIds)
        ? body.entryIds.map(Number).filter((n) => Number.isFinite(n))
        : [];
      if (entryIds.length === 0) {
        res.status(400).json({ error: 'Please select at least one memory entry.' });
        return;
      }

      const allEntries = await listDiaryEntriesFull(user.id);
      const selected = allEntries.filter((e) => entryIds.includes(e.id));
      if (selected.length === 0) {
        res.status(404).json({ error: 'Selected memory entries not found.' });
        return;
      }

      const targetDurationSec = [30, 60, 180, 300].includes(Number(body.durationSec))
        ? Number(body.durationSec)
        : 30;
      const videoStyle = String(body.videoStyle || 'Cinematic memories');

      const blueprint = await generateVideoBlueprint(
        selected.map((e) => ({
          title: e.title,
          memoryDate: e.memoryDate,
          diaryContent: e.diaryContent,
        })),
        targetDurationSec,
        videoStyle,
      );

      const availablePhotos = selected.flatMap((e) => e.photos.map((p) => p.fileUrl));
      const defaultGallery = [
        '/src/assets/images/hero_memory_journal_1797244708283.jpg',
        '/src/assets/images/chapter_college_friends_1797244708894.jpg',
        '/src/assets/images/chapter_family_gathering_1797244709591.jpg',
        '/src/assets/images/chapter_childhood_1797244708092.jpg',
        '/src/assets/images/chapter_travel_horizon_1797244708991.jpg',
      ];
      const photoPool = availablePhotos.length > 0 ? availablePhotos : defaultGallery;

      const project = await createVideoProject({
        userId: user.id,
        title: blueprint.title,
        targetDurationSec,
        videoStyle,
        sourceEntryIds: selected.map((e) => e.id),
        scriptText: blueprint.scriptText,
        narrationText: blueprint.narrationText,
        musicMood: blueprint.musicMood,
        status: 'scripted',
      });

      const scenes = await replaceVideoScenes(
        project.id,
        blueprint.scenes.map((s, idx) => ({
          sceneOrder: s.sceneOrder || idx + 1,
          captionText: s.captionText,
          narrationSegment: s.narrationSegment,
          visualPrompt: s.visualPrompt,
          imageUrl: photoPool[idx % photoPool.length],
          durationSec: Math.max(4, s.durationSec || 6),
        })),
      );

      res.json({ project: { ...project, scenes } });
    } catch (error) {
      res.status(500).json({
        error:
          error instanceof Error
            ? error.message
            : 'Failed to generate video script and scenes.',
      });
    }
  });

  app.put(
    '/api/videos/projects/:id/scenes',
    requireAuth,
    async (req: AuthRequest, res) => {
      try {
        const user = await resolveCurrentUser(req);
        const projectId = Number.parseInt(String(req.params.id), 10);
        const project = await getVideoProjectWithScenes(projectId, user.id);
        if (!project) {
          res.status(404).json({ error: 'Video project not found.' });
          return;
        }

        const body = req.body as {
          title?: string;
          narrationText?: string;
          musicMood?: string;
          scenes?: Array<{
            sceneOrder: number;
            captionText: string;
            narrationSegment: string;
            visualPrompt: string;
            imageUrl: string;
            durationSec: number;
          }>;
        };

        if (body.title || body.narrationText || body.musicMood) {
          await updateVideoProject(projectId, user.id, {
            title: body.title,
            narrationText: body.narrationText,
            musicMood: body.musicMood,
          });
        }

        const scenes = Array.isArray(body.scenes)
          ? await replaceVideoScenes(projectId, body.scenes)
          : project.scenes;

        const updated = await getVideoProjectWithScenes(projectId, user.id);
        res.json({ project: updated, scenes });
      } catch (error) {
        res.status(500).json({
          error: error instanceof Error ? error.message : 'Failed to update scenes.',
        });
      }
    },
  );

  app.post(
    '/api/videos/projects/:id/narrate',
    requireAuth,
    async (req: AuthRequest, res) => {
      try {
        const user = await resolveCurrentUser(req);
        const projectId = Number.parseInt(String(req.params.id), 10);
        const project = await getVideoProjectWithScenes(projectId, user.id);
        if (!project) {
          res.status(404).json({ error: 'Video project not found.' });
          return;
        }

        const { profile } = await getUserProfile(user.id);
        const requestedVoice = String(
          (req.body as Record<string, unknown>)?.voiceName ||
            profile?.preferredVoice ||
            'Kore',
        );
        const textToSpeak = String(
          (req.body as Record<string, unknown>)?.narrationText ||
            project.narrationText ||
            project.scriptText,
        );

        const { audioUrl } = await synthesizeNarrationWav(
          textToSpeak,
          requestedVoice,
          NARRATION_DIR,
        );

        const updated = await updateVideoProject(projectId, user.id, {
          narrationText: textToSpeak,
          narrationAudioUrl: audioUrl,
          status: 'narrated',
        });

        res.json({ project: { ...updated, scenes: project.scenes }, audioUrl });
      } catch (error) {
        res.status(500).json({
          error:
            error instanceof Error
              ? error.message
              : 'Failed to generate voice narration.',
        });
      }
    },
  );

  app.post(
    '/api/videos/projects/:id/render',
    requireAuth,
    async (req: AuthRequest, res) => {
      try {
        const user = await resolveCurrentUser(req);
        const projectId = Number.parseInt(String(req.params.id), 10);
        const project = await getVideoProjectWithScenes(projectId, user.id);
        if (!project) {
          res.status(404).json({ error: 'Video project not found.' });
          return;
        }

        const narrationPath = project.narrationAudioUrl
          ? resolveInsideDir(project.narrationAudioUrl, NARRATION_DIR)
          : null;

        const provider = getVideoRenderProvider();
        const result = await provider.render({
          projectId: project.id,
          title: project.title,
          scenes: project.scenes.map((s) => ({
            sceneOrder: s.sceneOrder,
            captionText: s.captionText,
            imageUrl: s.imageUrl,
            durationSec: s.durationSec,
          })),
          narrationAudioPath: narrationPath,
          musicMood: project.musicMood,
          targetDurationSec: project.targetDurationSec,
          outputDir: VIDEOS_DIR,
          rootDir: ROOT_DIR,
        });

        const video = await createGeneratedVideo({
          userId: user.id,
          videoProjectId: project.id,
          title: project.title,
          videoUrl: result.videoUrl,
          thumbnailUrl: result.thumbnailUrl,
          durationSec: result.durationSec,
          resolution: result.resolution,
          fileSizeBytes: result.fileSizeBytes,
          provider: result.provider,
        });

        await updateVideoProject(projectId, user.id, { status: 'rendered' });

        res.json({ video });
      } catch (error) {
        console.error('FFmpeg render failed:', error);
        res.status(500).json({
          error:
            error instanceof Error ? error.message : 'Failed to render memory video.',
        });
      }
    },
  );

  app.delete('/api/videos/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveCurrentUser(req);
      const videoId = Number.parseInt(String(req.params.id), 10);
      const deleted = await deleteGeneratedVideo(videoId, user.id);
      if (!deleted) {
        res.status(404).json({ error: 'Video not found.' });
        return;
      }
      for (const fileUrl of [deleted.videoUrl, deleted.thumbnailUrl]) {
        const p = resolveInsideDir(fileUrl, VIDEOS_DIR);
        if (p) await fs.unlink(p).catch(() => {});
      }
      res.json({ deleted: true });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to delete video.',
      });
    }
  });

  // Family & Future Generation Sharing
  app.get('/api/shares', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveCurrentUser(req);
      const shares = await listSharedMemories(user.id);
      res.json({ shares });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to load shared links.',
      });
    }
  });

  app.post('/api/shares', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveCurrentUser(req);
      const body = req.body as {
        collectionTitle?: string;
        recipientNote?: string;
        lifeChapter?: string;
        diaryEntryIds?: number[];
        consentConfirmed?: boolean;
      };
      if (body.consentConfirmed !== true) {
        res.status(400).json({
          error: 'Explicit consent confirmation is required before sharing private memories.',
        });
        return;
      }
      const diaryEntryIds = Array.isArray(body.diaryEntryIds)
        ? body.diaryEntryIds.map(Number).filter((n) => Number.isFinite(n))
        : [];
      if (diaryEntryIds.length === 0) {
        res.status(400).json({ error: 'Select at least one memory to include in the shared collection.' });
        return;
      }

      const share = await createSharedMemory({
        userId: user.id,
        collectionTitle: String(body.collectionTitle || 'Family Memory Keepsake').slice(0, 120),
        recipientNote: String(body.recipientNote || '').slice(0, 500),
        lifeChapter: String(body.lifeChapter || 'Family Archive'),
        diaryEntryIds,
        consentConfirmed: true,
      });

      res.json({ share });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to create share link.',
      });
    }
  });

  app.delete('/api/shares/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveCurrentUser(req);
      const shareId = Number.parseInt(String(req.params.id), 10);
      const revoked = await revokeSharedMemory(shareId, user.id);
      if (!revoked) {
        res.status(404).json({ error: 'Share link not found.' });
        return;
      }
      res.json({ revoked: true });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to revoke share link.',
      });
    }
  });

  // Vite dev middleware or static dist serving
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  const PORT = 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Diary Voice Notes server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
