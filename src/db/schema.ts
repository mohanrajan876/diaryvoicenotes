import { relations } from 'drizzle-orm';
import {
  boolean,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

// 1. users
export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name').notNull().default('Memory Keeper'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 2. user_profiles
export const userProfiles = pgTable('user_profiles', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  bio: text('bio').notNull().default(''),
  familyLegacyNote: text('family_legacy_note').notNull().default(''),
  birthYear: text('birth_year').notNull().default(''),
  hometown: text('hometown').notNull().default(''),
  preferredVoice: text('preferred_voice').notNull().default('Kore'),
  avatarUrl: text('avatar_url').notNull().default(''),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 5. memory_categories
export const memoryCategories = pgTable('memory_categories', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  slug: text('slug').notNull(),
  description: text('description').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 3. voice_recordings
export const voiceRecordings = pgTable('voice_recordings', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  audioUrl: text('audio_url').notNull(),
  mimeType: text('mime_type').notNull().default('audio/webm'),
  durationSeconds: integer('duration_seconds').notNull().default(0),
  fileSizeBytes: integer('file_size_bytes').notNull().default(0),
  waveformJson: text('waveform_json').notNull().default('[]'),
  recordedDate: text('recorded_date').notNull(), // YYYY-MM-DD
  transcript: text('transcript').notNull().default(''),
  status: text('status').notNull().default('recorded'), // recorded | transcribed | processed
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 4. diary_entries
export const diaryEntries = pgTable('diary_entries', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  voiceRecordingId: integer('voice_recording_id').references(
    () => voiceRecordings.id,
    { onDelete: 'set null' },
  ),
  categoryId: integer('category_id').references(() => memoryCategories.id, {
    onDelete: 'set null',
  }),
  title: text('title').notNull(),
  memoryDate: text('memory_date').notNull(), // YYYY-MM-DD
  rawTranscript: text('raw_transcript').notNull().default(''),
  diaryContent: text('diary_content').notNull(),
  shortSummary: text('short_summary').notNull().default(''),
  detailedStory: text('detailed_story').notNull().default(''),
  highlightsJson: text('highlights_json').notNull().default('[]'),
  emotionsJson: text('emotions_json').notNull().default('[]'),
  lifeChapter: text('life_chapter').notNull().default('Daily Life'),
  isPrivate: boolean('is_private').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 6. memory_tags
export const memoryTags = pgTable('memory_tags', {
  id: serial('id').primaryKey(),
  diaryEntryId: integer('diary_entry_id')
    .references(() => diaryEntries.id, { onDelete: 'cascade' })
    .notNull(),
  tagName: text('tag_name').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 7. photos
export const photos = pgTable('photos', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  diaryEntryId: integer('diary_entry_id').references(() => diaryEntries.id, {
    onDelete: 'set null',
  }),
  fileUrl: text('file_url').notNull(),
  caption: text('caption').notNull().default(''),
  takenDate: text('taken_date').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 8. generated_stories
export const generatedStories = pgTable('generated_stories', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  diaryEntryId: integer('diary_entry_id')
    .references(() => diaryEntries.id, { onDelete: 'cascade' })
    .notNull(),
  style: text('style').notNull(),
  title: text('title').notNull(),
  storyText: text('story_text').notNull(),
  videoScript: text('video_script').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 9. video_projects
export const videoProjects = pgTable('video_projects', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  targetDurationSec: integer('target_duration_sec').notNull().default(30),
  videoStyle: text('video_style').notNull().default('Cinematic memories'),
  sourceEntryIdsJson: text('source_entry_ids_json').notNull().default('[]'),
  scriptText: text('script_text').notNull().default(''),
  narrationText: text('narration_text').notNull().default(''),
  narrationAudioUrl: text('narration_audio_url').notNull().default(''),
  musicMood: text('music_mood').notNull().default('Warm Acoustic Piano'),
  status: text('status').notNull().default('draft'), // draft | scripted | narrated | rendered
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 10. video_scenes
export const videoScenes = pgTable('video_scenes', {
  id: serial('id').primaryKey(),
  videoProjectId: integer('video_project_id')
    .references(() => videoProjects.id, { onDelete: 'cascade' })
    .notNull(),
  sceneOrder: integer('scene_order').notNull(),
  captionText: text('caption_text').notNull(),
  narrationSegment: text('narration_segment').notNull().default(''),
  visualPrompt: text('visual_prompt').notNull().default(''),
  imageUrl: text('image_url').notNull().default(''),
  durationSec: integer('duration_sec').notNull().default(6),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 11. generated_videos
export const generatedVideos = pgTable('generated_videos', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  videoProjectId: integer('video_project_id')
    .references(() => videoProjects.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  videoUrl: text('video_url').notNull(),
  thumbnailUrl: text('thumbnail_url').notNull().default(''),
  durationSec: integer('duration_sec').notNull().default(30),
  resolution: text('resolution').notNull().default('1280x720'),
  fileSizeBytes: integer('file_size_bytes').notNull().default(0),
  provider: text('provider').notNull().default('ffmpeg-kenburns-slideshow'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 12. shared_memories
export const sharedMemories = pgTable('shared_memories', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  shareToken: text('share_token').notNull().unique(),
  collectionTitle: text('collection_title').notNull(),
  recipientNote: text('recipient_note').notNull().default(''),
  lifeChapter: text('life_chapter').notNull().default('Family Archive'),
  diaryEntryIdsJson: text('diary_entry_ids_json').notNull().default('[]'),
  consentConfirmed: boolean('consent_confirmed').notNull().default(false),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// Drizzle Relations
export const usersRelations = relations(users, ({ one, many }) => ({
  profile: one(userProfiles, {
    fields: [users.id],
    references: [userProfiles.userId],
  }),
  voiceRecordings: many(voiceRecordings),
  diaryEntries: many(diaryEntries),
  categories: many(memoryCategories),
  photos: many(photos),
  generatedStories: many(generatedStories),
  videoProjects: many(videoProjects),
  generatedVideos: many(generatedVideos),
  sharedMemories: many(sharedMemories),
}));

export const diaryEntriesRelations = relations(diaryEntries, ({ one, many }) => ({
  author: one(users, {
    fields: [diaryEntries.userId],
    references: [users.id],
  }),
  voiceRecording: one(voiceRecordings, {
    fields: [diaryEntries.voiceRecordingId],
    references: [voiceRecordings.id],
  }),
  category: one(memoryCategories, {
    fields: [diaryEntries.categoryId],
    references: [memoryCategories.id],
  }),
  tags: many(memoryTags),
  photos: many(photos),
  stories: many(generatedStories),
}));

export const memoryTagsRelations = relations(memoryTags, ({ one }) => ({
  diaryEntry: one(diaryEntries, {
    fields: [memoryTags.diaryEntryId],
    references: [diaryEntries.id],
  }),
}));

export const photosRelations = relations(photos, ({ one }) => ({
  diaryEntry: one(diaryEntries, {
    fields: [photos.diaryEntryId],
    references: [diaryEntries.id],
  }),
}));

export const generatedStoriesRelations = relations(generatedStories, ({ one }) => ({
  diaryEntry: one(diaryEntries, {
    fields: [generatedStories.diaryEntryId],
    references: [diaryEntries.id],
  }),
}));

export const videoProjectsRelations = relations(videoProjects, ({ one, many }) => ({
  author: one(users, {
    fields: [videoProjects.userId],
    references: [users.id],
  }),
  scenes: many(videoScenes),
  videos: many(generatedVideos),
}));

export const videoScenesRelations = relations(videoScenes, ({ one }) => ({
  project: one(videoProjects, {
    fields: [videoScenes.videoProjectId],
    references: [videoProjects.id],
  }),
}));

export const generatedVideosRelations = relations(generatedVideos, ({ one }) => ({
  project: one(videoProjects, {
    fields: [generatedVideos.videoProjectId],
    references: [videoProjects.id],
  }),
}));
