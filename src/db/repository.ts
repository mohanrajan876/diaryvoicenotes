import crypto from 'node:crypto';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { db } from './index.ts';
import {
  diaryEntries,
  generatedStories,
  generatedVideos,
  memoryCategories,
  memoryTags,
  photos,
  sharedMemories,
  userProfiles,
  users,
  videoProjects,
  videoScenes,
  voiceRecordings,
} from './schema.ts';

const DEFAULT_CATEGORIES = [
  { name: 'Family', slug: 'family', description: 'Warm gatherings, milestones, and shared heritage.' },
  { name: 'College', slug: 'college', description: 'Student years, lectures, late-night talks, and growth.' },
  { name: 'Friends', slug: 'friends', description: 'Laughter, meals, and lifelong companions.' },
  { name: 'Travel', slug: 'travel', description: 'Journeys, horizons, and places that shaped you.' },
  { name: 'Achievements', slug: 'achievements', description: 'Proud moments, breakthroughs, and firsts.' },
  { name: 'Special Occasions', slug: 'special-occasions', description: 'Birthdays, anniversaries, and celebrations.' },
];

function dbError(label: string, error: unknown): Error {
  console.error(`[DB] ${label}:`, error);
  return new Error(`Database operation failed (${label}). Please try again.`, {
    cause: error,
  });
}

export async function getOrCreateUser(
  uid: string,
  email: string,
  displayName?: string,
) {
  try {
    const safeName = (displayName || email.split('@')[0] || 'Memory Keeper').slice(0, 80);
    const [user] = await db
      .insert(users)
      .values({
        uid,
        email,
        displayName: safeName,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email },
      })
      .returning();

    // Ensure profile exists
    const existingProfile = await db
      .select()
      .from(userProfiles)
      .where(eq(userProfiles.userId, user.id))
      .limit(1);

    if (existingProfile.length === 0) {
      await db.insert(userProfiles).values({
        userId: user.id,
        bio: 'Collecting everyday voice memories for the generations to come.',
        familyLegacyNote:
          'To my future family: every voice note here is a quiet window into our daily joys, lessons, and love.',
        preferredVoice: 'Kore',
      });
    }

    // Ensure default categories exist
    const existingCats = await db
      .select()
      .from(memoryCategories)
      .where(eq(memoryCategories.userId, user.id));

    if (existingCats.length === 0) {
      await db.insert(memoryCategories).values(
        DEFAULT_CATEGORIES.map((c) => ({
          userId: user.id,
          name: c.name,
          slug: c.slug,
          description: c.description,
        })),
      );
    }

    return user;
  } catch (error) {
    throw dbError('user sync', error);
  }
}

export async function getUserProfile(userId: number) {
  try {
    const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    const [profile] = await db
      .select()
      .from(userProfiles)
      .where(eq(userProfiles.userId, userId))
      .limit(1);
    return { user, profile };
  } catch (error) {
    throw dbError('fetch profile', error);
  }
}

export async function updateUserProfile(
  userId: number,
  data: {
    displayName?: string;
    bio?: string;
    familyLegacyNote?: string;
    birthYear?: string;
    hometown?: string;
    preferredVoice?: string;
  },
) {
  try {
    if (data.displayName) {
      await db
        .update(users)
        .set({ displayName: data.displayName.trim().slice(0, 80) })
        .where(eq(users.id, userId));
    }

    const [updated] = await db
      .update(userProfiles)
      .set({
        bio: data.bio ?? undefined,
        familyLegacyNote: data.familyLegacyNote ?? undefined,
        birthYear: data.birthYear ?? undefined,
        hometown: data.hometown ?? undefined,
        preferredVoice: data.preferredVoice ?? undefined,
        updatedAt: new Date(),
      })
      .where(eq(userProfiles.userId, userId))
      .returning();

    return updated;
  } catch (error) {
    throw dbError('update profile', error);
  }
}

export async function deleteUserAccount(userId: number) {
  try {
    const userPhotos = await db
      .select({ fileUrl: photos.fileUrl })
      .from(photos)
      .where(eq(photos.userId, userId));
    const userAudio = await db
      .select({ audioUrl: voiceRecordings.audioUrl })
      .from(voiceRecordings)
      .where(eq(voiceRecordings.userId, userId));
    const userVideos = await db
      .select({
        videoUrl: generatedVideos.videoUrl,
        thumbnailUrl: generatedVideos.thumbnailUrl,
      })
      .from(generatedVideos)
      .where(eq(generatedVideos.userId, userId));

    await db.delete(users).where(eq(users.id, userId));
    return {
      filesToClean: [
        ...userPhotos.map((p) => p.fileUrl),
        ...userAudio.map((a) => a.audioUrl),
        ...userVideos.flatMap((v) => [v.videoUrl, v.thumbnailUrl]),
      ],
    };
  } catch (error) {
    throw dbError('delete account', error);
  }
}

export async function getCategories(userId: number) {
  try {
    return await db
      .select()
      .from(memoryCategories)
      .where(eq(memoryCategories.userId, userId));
  } catch (error) {
    throw dbError('list categories', error);
  }
}

export async function getDashboardStats(userId: number) {
  try {
    const entries = await db
      .select()
      .from(diaryEntries)
      .where(eq(diaryEntries.userId, userId));
    const recordings = await db
      .select()
      .from(voiceRecordings)
      .where(eq(voiceRecordings.userId, userId));
    const stories = await db
      .select()
      .from(generatedStories)
      .where(eq(generatedStories.userId, userId));
    const videos = await db
      .select()
      .from(generatedVideos)
      .where(eq(generatedVideos.userId, userId));

    const totalSeconds = recordings.reduce(
      (sum, r) => sum + (r.durationSeconds || 0),
      0,
    );

    return {
      totalMemories: entries.length,
      totalRecordingSeconds: totalSeconds,
      totalGeneratedStories: stories.length,
      totalGeneratedVideos: videos.length,
    };
  } catch (error) {
    throw dbError('dashboard stats', error);
  }
}

export async function createVoiceRecording(data: {
  userId: number;
  title: string;
  audioUrl: string;
  mimeType: string;
  durationSeconds: number;
  fileSizeBytes: number;
  waveformJson: string;
  recordedDate: string;
  transcript?: string;
  status?: string;
}) {
  try {
    const [row] = await db.insert(voiceRecordings).values(data).returning();
    return row;
  } catch (error) {
    throw dbError('save voice recording', error);
  }
}

export async function updateVoiceRecordingTranscript(
  recordingId: number,
  userId: number,
  transcript: string,
  status: string,
) {
  try {
    const [row] = await db
      .update(voiceRecordings)
      .set({ transcript, status })
      .where(and(eq(voiceRecordings.id, recordingId), eq(voiceRecordings.userId, userId)))
      .returning();
    return row;
  } catch (error) {
    throw dbError('update recording transcript', error);
  }
}

export async function listVoiceRecordings(userId: number) {
  try {
    return await db
      .select()
      .from(voiceRecordings)
      .where(eq(voiceRecordings.userId, userId))
      .orderBy(desc(voiceRecordings.createdAt));
  } catch (error) {
    throw dbError('list voice recordings', error);
  }
}

export async function getVoiceRecordingById(recordingId: number, userId: number) {
  try {
    const [row] = await db
      .select()
      .from(voiceRecordings)
      .where(and(eq(voiceRecordings.id, recordingId), eq(voiceRecordings.userId, userId)))
      .limit(1);
    return row || null;
  } catch (error) {
    throw dbError('get voice recording', error);
  }
}

export async function createDiaryEntry(data: {
  userId: number;
  voiceRecordingId?: number | null;
  categoryId?: number | null;
  title: string;
  memoryDate: string;
  rawTranscript?: string;
  diaryContent: string;
  shortSummary?: string;
  detailedStory?: string;
  highlights?: string[];
  emotions?: string[];
  lifeChapter?: string;
  tags?: string[];
  isPrivate?: boolean;
}) {
  try {
    const [entry] = await db
      .insert(diaryEntries)
      .values({
        userId: data.userId,
        voiceRecordingId: data.voiceRecordingId ?? null,
        categoryId: data.categoryId ?? null,
        title: data.title,
        memoryDate: data.memoryDate,
        rawTranscript: data.rawTranscript ?? '',
        diaryContent: data.diaryContent,
        shortSummary: data.shortSummary ?? '',
        detailedStory: data.detailedStory ?? '',
        highlightsJson: JSON.stringify(data.highlights ?? []),
        emotionsJson: JSON.stringify(data.emotions ?? []),
        lifeChapter: data.lifeChapter ?? 'Daily Life',
        isPrivate: data.isPrivate ?? true,
      })
      .returning();

    if (data.tags && data.tags.length > 0) {
      const cleanTags = [...new Set(data.tags.map((t) => t.trim()).filter(Boolean))];
      if (cleanTags.length > 0) {
        await db.insert(memoryTags).values(
          cleanTags.map((tagName) => ({
            diaryEntryId: entry.id,
            tagName,
          })),
        );
      }
    }

    return entry;
  } catch (error) {
    throw dbError('create diary entry', error);
  }
}

export async function listDiaryEntriesFull(userId: number) {
  try {
    const entries = await db
      .select()
      .from(diaryEntries)
      .where(eq(diaryEntries.userId, userId))
      .orderBy(desc(diaryEntries.memoryDate), desc(diaryEntries.createdAt));

    if (entries.length === 0) return [];

    const entryIds = entries.map((e) => e.id);
    const [allTags, allPhotos, allStories, allCategories, allRecordings] =
      await Promise.all([
        db
          .select()
          .from(memoryTags)
          .where(inArray(memoryTags.diaryEntryId, entryIds)),
        db.select().from(photos).where(eq(photos.userId, userId)),
        db
          .select()
          .from(generatedStories)
          .where(eq(generatedStories.userId, userId))
          .orderBy(desc(generatedStories.createdAt)),
        db
          .select()
          .from(memoryCategories)
          .where(eq(memoryCategories.userId, userId)),
        db
          .select()
          .from(voiceRecordings)
          .where(eq(voiceRecordings.userId, userId)),
      ]);

    const catMap = new Map(allCategories.map((c) => [c.id, c]));
    const recMap = new Map(allRecordings.map((r) => [r.id, r]));

    return entries.map((entry) => ({
      ...entry,
      highlights: safeParseJsonArray(entry.highlightsJson),
      emotions: safeParseJsonArray(entry.emotionsJson),
      category: entry.categoryId ? catMap.get(entry.categoryId) || null : null,
      voiceRecording: entry.voiceRecordingId
        ? recMap.get(entry.voiceRecordingId) || null
        : null,
      tags: allTags
        .filter((t) => t.diaryEntryId === entry.id)
        .map((t) => t.tagName),
      photos: allPhotos.filter((p) => p.diaryEntryId === entry.id),
      stories: allStories.filter((s) => s.diaryEntryId === entry.id),
    }));
  } catch (error) {
    throw dbError('list diary entries', error);
  }
}

export async function getDiaryEntryById(entryId: number, userId: number) {
  try {
    const [entry] = await db
      .select()
      .from(diaryEntries)
      .where(and(eq(diaryEntries.id, entryId), eq(diaryEntries.userId, userId)))
      .limit(1);
    return entry || null;
  } catch (error) {
    throw dbError('get diary entry', error);
  }
}

export async function updateDiaryEntry(
  entryId: number,
  userId: number,
  data: {
    title?: string;
    memoryDate?: string;
    diaryContent?: string;
    shortSummary?: string;
    detailedStory?: string;
    lifeChapter?: string;
    categoryId?: number | null;
    tags?: string[];
  },
) {
  try {
    const [updated] = await db
      .update(diaryEntries)
      .set({
        title: data.title,
        memoryDate: data.memoryDate,
        diaryContent: data.diaryContent,
        shortSummary: data.shortSummary,
        detailedStory: data.detailedStory,
        lifeChapter: data.lifeChapter,
        categoryId: data.categoryId,
        updatedAt: new Date(),
      })
      .where(and(eq(diaryEntries.id, entryId), eq(diaryEntries.userId, userId)))
      .returning();

    if (!updated) return null;

    if (data.tags !== undefined) {
      await db.delete(memoryTags).where(eq(memoryTags.diaryEntryId, entryId));
      const cleanTags = [...new Set(data.tags.map((t) => t.trim()).filter(Boolean))];
      if (cleanTags.length > 0) {
        await db.insert(memoryTags).values(
          cleanTags.map((tagName) => ({
            diaryEntryId: entryId,
            tagName,
          })),
        );
      }
    }

    return updated;
  } catch (error) {
    throw dbError('update diary entry', error);
  }
}

export async function deleteDiaryEntry(entryId: number, userId: number) {
  try {
    const [deleted] = await db
      .delete(diaryEntries)
      .where(and(eq(diaryEntries.id, entryId), eq(diaryEntries.userId, userId)))
      .returning();
    return deleted || null;
  } catch (error) {
    throw dbError('delete diary entry', error);
  }
}

export async function createPhoto(data: {
  userId: number;
  diaryEntryId?: number | null;
  fileUrl: string;
  caption?: string;
  takenDate?: string;
}) {
  try {
    const [row] = await db.insert(photos).values(data).returning();
    return row;
  } catch (error) {
    throw dbError('save photo', error);
  }
}

export async function listPhotos(userId: number) {
  try {
    return await db
      .select()
      .from(photos)
      .where(eq(photos.userId, userId))
      .orderBy(desc(photos.createdAt));
  } catch (error) {
    throw dbError('list photos', error);
  }
}

export async function deletePhoto(photoId: number, userId: number) {
  try {
    const [deleted] = await db
      .delete(photos)
      .where(and(eq(photos.id, photoId), eq(photos.userId, userId)))
      .returning();
    return deleted || null;
  } catch (error) {
    throw dbError('delete photo', error);
  }
}

export async function createGeneratedStory(data: {
  userId: number;
  diaryEntryId: number;
  style: string;
  title: string;
  storyText: string;
  videoScript: string;
}) {
  try {
    const [row] = await db.insert(generatedStories).values(data).returning();
    return row;
  } catch (error) {
    throw dbError('save generated story', error);
  }
}

export async function createVideoProject(data: {
  userId: number;
  title: string;
  targetDurationSec: number;
  videoStyle: string;
  sourceEntryIds: number[];
  scriptText: string;
  narrationText: string;
  musicMood: string;
  status?: string;
}) {
  try {
    const [project] = await db
      .insert(videoProjects)
      .values({
        userId: data.userId,
        title: data.title,
        targetDurationSec: data.targetDurationSec,
        videoStyle: data.videoStyle,
        sourceEntryIdsJson: JSON.stringify(data.sourceEntryIds),
        scriptText: data.scriptText,
        narrationText: data.narrationText,
        musicMood: data.musicMood,
        status: data.status ?? 'scripted',
      })
      .returning();
    return project;
  } catch (error) {
    throw dbError('create video project', error);
  }
}

export async function replaceVideoScenes(
  videoProjectId: number,
  scenes: Array<{
    sceneOrder: number;
    captionText: string;
    narrationSegment: string;
    visualPrompt: string;
    imageUrl: string;
    durationSec: number;
  }>,
) {
  try {
    await db
      .delete(videoScenes)
      .where(eq(videoScenes.videoProjectId, videoProjectId));
    if (scenes.length === 0) return [];
    return await db
      .insert(videoScenes)
      .values(
        scenes.map((s) => ({
          videoProjectId,
          ...s,
        })),
      )
      .returning();
  } catch (error) {
    throw dbError('save video scenes', error);
  }
}

export async function updateVideoProject(
  projectId: number,
  userId: number,
  data: Partial<{
    title: string;
    scriptText: string;
    narrationText: string;
    narrationAudioUrl: string;
    musicMood: string;
    status: string;
  }>,
) {
  try {
    const [updated] = await db
      .update(videoProjects)
      .set({ ...data, updatedAt: new Date() })
      .where(and(eq(videoProjects.id, projectId), eq(videoProjects.userId, userId)))
      .returning();
    return updated || null;
  } catch (error) {
    throw dbError('update video project', error);
  }
}

export async function getVideoProjectWithScenes(projectId: number, userId: number) {
  try {
    const [project] = await db
      .select()
      .from(videoProjects)
      .where(and(eq(videoProjects.id, projectId), eq(videoProjects.userId, userId)))
      .limit(1);
    if (!project) return null;

    const scenes = await db
      .select()
      .from(videoScenes)
      .where(eq(videoScenes.videoProjectId, projectId))
      .orderBy(videoScenes.sceneOrder);

    return { ...project, scenes };
  } catch (error) {
    throw dbError('get video project', error);
  }
}

export async function listVideoProjectsWithVideos(userId: number) {
  try {
    const projects = await db
      .select()
      .from(videoProjects)
      .where(eq(videoProjects.userId, userId))
      .orderBy(desc(videoProjects.createdAt));

    const videos = await db
      .select()
      .from(generatedVideos)
      .where(eq(generatedVideos.userId, userId))
      .orderBy(desc(generatedVideos.createdAt));

    const projectIds = projects.map((p) => p.id);
    const scenes =
      projectIds.length > 0
        ? await db
            .select()
            .from(videoScenes)
            .where(inArray(videoScenes.videoProjectId, projectIds))
            .orderBy(videoScenes.sceneOrder)
        : [];

    return {
      projects: projects.map((p) => ({
        ...p,
        scenes: scenes.filter((s) => s.videoProjectId === p.id),
        videos: videos.filter((v) => v.videoProjectId === p.id),
      })),
      videos,
    };
  } catch (error) {
    throw dbError('list video projects', error);
  }
}

export async function createGeneratedVideo(data: {
  userId: number;
  videoProjectId: number;
  title: string;
  videoUrl: string;
  thumbnailUrl: string;
  durationSec: number;
  resolution: string;
  fileSizeBytes: number;
  provider: string;
}) {
  try {
    const [row] = await db.insert(generatedVideos).values(data).returning();
    return row;
  } catch (error) {
    throw dbError('save generated video', error);
  }
}

export async function deleteGeneratedVideo(videoId: number, userId: number) {
  try {
    const [deleted] = await db
      .delete(generatedVideos)
      .where(and(eq(generatedVideos.id, videoId), eq(generatedVideos.userId, userId)))
      .returning();
    return deleted || null;
  } catch (error) {
    throw dbError('delete generated video', error);
  }
}

export async function createSharedMemory(data: {
  userId: number;
  collectionTitle: string;
  recipientNote: string;
  lifeChapter: string;
  diaryEntryIds: number[];
  consentConfirmed: boolean;
}) {
  try {
    const shareToken = crypto.randomBytes(16).toString('hex');
    const [row] = await db
      .insert(sharedMemories)
      .values({
        userId: data.userId,
        shareToken,
        collectionTitle: data.collectionTitle,
        recipientNote: data.recipientNote,
        lifeChapter: data.lifeChapter,
        diaryEntryIdsJson: JSON.stringify(data.diaryEntryIds),
        consentConfirmed: data.consentConfirmed,
        isActive: true,
      })
      .returning();
    return row;
  } catch (error) {
    throw dbError('create shared memory', error);
  }
}

export async function listSharedMemories(userId: number) {
  try {
    return await db
      .select()
      .from(sharedMemories)
      .where(eq(sharedMemories.userId, userId))
      .orderBy(desc(sharedMemories.createdAt));
  } catch (error) {
    throw dbError('list shared memories', error);
  }
}

export async function revokeSharedMemory(shareId: number, userId: number) {
  try {
    const [updated] = await db
      .update(sharedMemories)
      .set({ isActive: false })
      .where(and(eq(sharedMemories.id, shareId), eq(sharedMemories.userId, userId)))
      .returning();
    return updated || null;
  } catch (error) {
    throw dbError('revoke shared memory', error);
  }
}

export async function getPublicSharedMemoryByToken(token: string) {
  try {
    const [share] = await db
      .select()
      .from(sharedMemories)
      .where(
        and(
          eq(sharedMemories.shareToken, token),
          eq(sharedMemories.isActive, true),
          eq(sharedMemories.consentConfirmed, true),
        ),
      )
      .limit(1);

    if (!share) return null;

    const [author] = await db
      .select({ displayName: users.displayName })
      .from(users)
      .where(eq(users.id, share.userId))
      .limit(1);

    const entryIds = safeParseJsonNumberArray(share.diaryEntryIdsJson);
    const entries =
      entryIds.length > 0
        ? await db
            .select()
            .from(diaryEntries)
            .where(
              and(
                eq(diaryEntries.userId, share.userId),
                inArray(diaryEntries.id, entryIds),
              ),
            )
            .orderBy(desc(diaryEntries.memoryDate))
        : [];

    const entryPhotos =
      entryIds.length > 0
        ? await db
            .select()
            .from(photos)
            .where(
              and(
                eq(photos.userId, share.userId),
                inArray(photos.diaryEntryId, entryIds),
              ),
            )
        : [];

    return {
      collectionTitle: share.collectionTitle,
      recipientNote: share.recipientNote,
      lifeChapter: share.lifeChapter,
      authorName: author?.displayName || 'Family Storyteller',
      createdAt: share.createdAt,
      entries: entries.map((e) => ({
        id: e.id,
        title: e.title,
        memoryDate: e.memoryDate,
        diaryContent: e.diaryContent,
        shortSummary: e.shortSummary,
        lifeChapter: e.lifeChapter,
        emotions: safeParseJsonArray(e.emotionsJson),
        photos: entryPhotos.filter((p) => p.diaryEntryId === e.id),
      })),
    };
  } catch (error) {
    throw dbError('fetch shared memory', error);
  }
}

export async function seedSampleArchiveForUser(userId: number) {
  try {
    const existing = await db
      .select({ id: diaryEntries.id })
      .from(diaryEntries)
      .where(eq(diaryEntries.userId, userId))
      .limit(1);

    if (existing.length > 0) {
      return { seeded: false, message: 'Your archive already contains memories.' };
    }

    const cats = await getCategories(userId);
    const catBySlug = new Map(cats.map((c) => [c.slug, c.id]));

    const sampleMemories = [
      {
        title: 'Lunch Under the Courtyard Oak at College',
        memoryDate: '2026-11-18',
        categoryId: catBySlug.get('college') ?? null,
        lifeChapter: 'Student life',
        rawTranscript:
          'Today I went to college. I met my friends. We enjoyed lunch together under the old courtyard oak tree. I learned something new in our afternoon seminar and came home happily.',
        diaryContent:
          'Today was one of those simple, grounding college days I want to remember forever. After morning classes, I met my friends by the courtyard tables and we shared lunch together in the autumn sun. In the afternoon seminar, a new concept finally clicked for me, and I walked home feeling deeply grateful and energized.',
        shortSummary:
          'Shared a sunny courtyard lunch with college friends and enjoyed a breakthrough in afternoon class.',
        detailedStory:
          'The courtyard was filled with warm sunlight filtering through the oak branches as we spread out our notebooks and sandwiches. Everyone was laughing over small stories from the week. Later, the seminar discussion sparked an insight I had been wrestling with for days, making the walk home feel lighter than usual.',
        highlights: [
          'Met close friends for lunch in the sunny courtyard',
          'Understood a challenging topic during afternoon seminar',
          'Walked home feeling peaceful and accomplished',
        ],
        emotions: ['Happy', 'Grateful', 'Inspired'],
        tags: ['college', 'friends', 'lunch', 'gratitude'],
        photoUrl: '/src/assets/images/chapter_college_friends_1797244708894.jpg',
        photoCaption: 'Courtyard lunch with classmates',
        storyStyle: 'Family storytelling',
        storyTitle: 'The Afternoon Everything Clicked',
        storyText:
          'Years from now, when you wonder what university felt like for me, remember this Tuesday afternoon. It was not marked by grand trophies—just warm sunlight on a wooden table, friends laughing between bites of lunch, and the quiet joy of learning something new that stayed with me all the way home.',
      },
      {
        title: 'Grandmother’s Sunday Table and Old Stories',
        memoryDate: '2026-10-25',
        categoryId: catBySlug.get('family') ?? null,
        lifeChapter: 'Marriage and family memories',
        rawTranscript:
          'We gathered at the family dining table this evening. Grandma told us how she used to walk two miles to school with her sister, and the whole room burst into laughter when Dad tried to remember his first bicycle.',
        diaryContent:
          'Three generations sat around the wooden table tonight while warm lamps glowed overhead. Grandma shared memories of walking to school with her sister, and Dad brought everyone to tears of laughter recounting his wobbly first bicycle ride. I realized how precious it is to keep these voices alive.',
        shortSummary:
          'An intimate multi-generational family dinner filled with Grandma’s childhood stories and shared laughter.',
        detailedStory:
          'As bowls of homemade food passed from hand to hand, conversation wandered back forty years. Even the youngest kids leaned in to listen when Grandma described rainy mornings on the dirt road to school, proving that family stories connect every generation in the room.',
        highlights: [
          'Three generations gathered around the Sunday table',
          'Grandma shared stories from her childhood walk to school',
          'Recorded warm family laughter to cherish later',
        ],
        emotions: ['Warm', 'Nostalgic', 'Loved'],
        tags: ['family', 'dinner', 'heritage', 'grandparents'],
        photoUrl: '/src/assets/images/chapter_family_gathering_1797244709591.jpg',
        photoCaption: 'Sunday evening family dinner',
        storyStyle: 'Life lessons',
        storyTitle: 'Stories Passed Around the Table',
        storyText:
          'Meals fade quickly from memory, yet the stories told across the table linger for decades. Watching our elders light up while sharing their youth reminded me why preserving these moments matters so deeply for our children.',
      },
      {
        title: 'The Wooden Swing Beneath the Backyard Oak',
        memoryDate: '2026-09-12',
        categoryId: catBySlug.get('family') ?? null,
        lifeChapter: 'Childhood memories',
        rawTranscript:
          'I visited my childhood home today and stood under the old oak tree. The wooden swing my father tied when I was seven is still hanging there, swaying gently in the late afternoon breeze.',
        diaryContent:
          'Returning to my childhood garden felt like stepping back inside a photograph. Under the broad oak branches, the weathered wooden swing my father built when I was seven still hangs peacefully in the golden afternoon light. For a quiet moment, I could hear my younger self laughing in the breeze.',
        shortSummary:
          'Revisited the childhood oak tree swing and reflected on quiet afternoons growing up.',
        detailedStory:
          'Golden light poured through the garden leaves just as it did twenty years ago. Touching the knotted rope of the old swing brought back memories of summer evenings, scraped knees, and my father calling us inside for dinner.',
        highlights: [
          'Visited the childhood backyard garden at golden hour',
          'Saw the wooden oak swing built at age seven',
          'Reflected on how simple moments shape a lifetime',
        ],
        emotions: ['Nostalgic', 'Peaceful', 'Reflective'],
        tags: ['childhood', 'home', 'memories'],
        photoUrl: '/src/assets/images/chapter_childhood_1797244708092.jpg',
        photoCaption: 'The backyard oak swing at golden hour',
        storyStyle: 'Childhood memories',
        storyTitle: 'Where Summer Evenings Slowed Down',
        storyText:
          'Before calendars and busy weeks took over, happiness was measured by how high the wooden swing could carry you beneath the oak tree. Seeing it still standing reminded me that our roots never truly leave us.',
      },
      {
        title: 'Coastal Train Ride at Sunset',
        memoryDate: '2026-08-04',
        categoryId: catBySlug.get('travel') ?? null,
        lifeChapter: 'Important life events',
        rawTranscript:
          'Took the evening train along the coast after completing my big work presentation. Watching the golden light shimmer across the quiet ocean made every ounce of hard work worth it.',
        diaryContent:
          'After wrapping up my milestone presentation, I boarded the coastal train just before dusk. Looking out the brass-framed window as amber sunlight spilled over the hills and calm sea, I felt a rare, quiet pride in how far I have come.',
        shortSummary:
          'Celebrated completing a major milestone with a peaceful sunset train journey along the coast.',
        detailedStory:
          'The rhythmic clack of the train tracks softened all the stress of the past month. Villages passed below coastal cliffs while the horizon turned gold, giving me space to breathe and appreciate the journey.',
        highlights: [
          'Completed a major career presentation milestone',
          'Boarded the evening coastal train at sunset',
          'Captured a reflective view of the golden horizon',
        ],
        emotions: ['Proud', 'Serene', 'Hopeful'],
        tags: ['travel', 'achievements', 'coast', 'sunset'],
        photoUrl: '/src/assets/images/chapter_travel_horizon_1797244708991.jpg',
        photoCaption: 'Golden hour from the coastal train window',
        storyStyle: 'Achievement stories',
        storyTitle: 'After the Milestone, the Sea',
        storyText:
          'Every big step forward deserves a quiet pause afterward. Sitting beside the train window as the sun settled over the sea, I promised myself never to rush past the victories without savoring them.',
      },
    ];

    for (const item of sampleMemories) {
      const entry = await createDiaryEntry({
        userId,
        categoryId: item.categoryId,
        title: item.title,
        memoryDate: item.memoryDate,
        rawTranscript: item.rawTranscript,
        diaryContent: item.diaryContent,
        shortSummary: item.shortSummary,
        detailedStory: item.detailedStory,
        highlights: item.highlights,
        emotions: item.emotions,
        lifeChapter: item.lifeChapter,
        tags: item.tags,
        isPrivate: true,
      });

      await createPhoto({
        userId,
        diaryEntryId: entry.id,
        fileUrl: item.photoUrl,
        caption: item.photoCaption,
        takenDate: item.memoryDate,
      });

      await createGeneratedStory({
        userId,
        diaryEntryId: entry.id,
        style: item.storyStyle,
        title: item.storyTitle,
        storyText: item.storyText,
        videoScript: `Scene 1: ${item.shortSummary}\nScene 2: ${item.storyText}`,
      });
    }

    return { seeded: true, count: sampleMemories.length };
  } catch (error) {
    throw dbError('seed sample archive', error);
  }
}

function safeParseJsonArray(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

function safeParseJsonNumberArray(raw: string): number[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.map(Number).filter((n) => Number.isFinite(n))
      : [];
  } catch {
    return [];
  }
}
