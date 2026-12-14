export type AppView =
  | 'dashboard'
  | 'record'
  | 'timeline'
  | 'video'
  | 'journey'
  | 'profile';

export interface UserRecord {
  id: number;
  uid: string;
  email: string;
  displayName: string;
  createdAt: string;
}

export interface UserProfileRecord {
  id: number;
  userId: number;
  bio: string;
  familyLegacyNote: string;
  birthYear: string;
  hometown: string;
  preferredVoice: string;
  avatarUrl: string;
  updatedAt: string;
}

export interface DashboardStats {
  totalMemories: number;
  totalRecordingSeconds: number;
  totalGeneratedStories: number;
  totalGeneratedVideos: number;
}

export interface MemoryCategory {
  id: number;
  userId: number;
  name: string;
  slug: string;
  description: string;
}

export interface VoiceRecordingRecord {
  id: number;
  userId: number;
  title: string;
  audioUrl: string;
  mimeType: string;
  durationSeconds: number;
  fileSizeBytes: number;
  waveformJson: string;
  recordedDate: string;
  transcript: string;
  status: string;
  createdAt: string;
}

export interface PhotoRecord {
  id: number;
  userId: number;
  diaryEntryId: number | null;
  fileUrl: string;
  caption: string;
  takenDate: string;
  createdAt: string;
}

export interface GeneratedStoryRecord {
  id: number;
  userId: number;
  diaryEntryId: number;
  style: string;
  title: string;
  storyText: string;
  videoScript: string;
  createdAt: string;
}

export interface DiaryEntryFull {
  id: number;
  userId: number;
  voiceRecordingId: number | null;
  categoryId: number | null;
  title: string;
  memoryDate: string;
  rawTranscript: string;
  diaryContent: string;
  shortSummary: string;
  detailedStory: string;
  highlights: string[];
  emotions: string[];
  lifeChapter: string;
  isPrivate: boolean;
  createdAt: string;
  updatedAt: string;
  category: MemoryCategory | null;
  voiceRecording: VoiceRecordingRecord | null;
  tags: string[];
  photos: PhotoRecord[];
  stories: GeneratedStoryRecord[];
}

export interface VideoSceneRecord {
  id: number;
  videoProjectId: number;
  sceneOrder: number;
  captionText: string;
  narrationSegment: string;
  visualPrompt: string;
  imageUrl: string;
  durationSec: number;
}

export interface GeneratedVideoRecord {
  id: number;
  userId: number;
  videoProjectId: number;
  title: string;
  videoUrl: string;
  thumbnailUrl: string;
  durationSec: number;
  resolution: string;
  fileSizeBytes: number;
  provider: string;
  createdAt: string;
}

export interface VideoProjectFull {
  id: number;
  userId: number;
  title: string;
  targetDurationSec: number;
  videoStyle: string;
  sourceEntryIdsJson: string;
  scriptText: string;
  narrationText: string;
  narrationAudioUrl: string;
  musicMood: string;
  status: string;
  createdAt: string;
  scenes: VideoSceneRecord[];
  videos: GeneratedVideoRecord[];
}

export interface SharedMemoryRecord {
  id: number;
  userId: number;
  shareToken: string;
  collectionTitle: string;
  recipientNote: string;
  lifeChapter: string;
  diaryEntryIdsJson: string;
  consentConfirmed: boolean;
  isActive: boolean;
  createdAt: string;
}

export interface PublicSharedCollection {
  collectionTitle: string;
  recipientNote: string;
  lifeChapter: string;
  authorName: string;
  createdAt: string;
  entries: Array<{
    id: number;
    title: string;
    memoryDate: string;
    diaryContent: string;
    shortSummary: string;
    lifeChapter: string;
    emotions: string[];
    photos: PhotoRecord[];
  }>;
}

export const STORY_STYLES = [
  'Simple personal diary',
  'Family storytelling',
  'Childhood memories',
  'Emotional life journey',
  'Achievement stories',
  'Funny daily experiences',
  'Life lessons',
] as const;

export const VIDEO_STYLES = [
  'Cinematic memories',
  'Family storytelling',
  'Daily life memories',
  'Childhood memories',
  'Life journey',
  'Celebration memories',
] as const;

export const LIFE_CHAPTERS = [
  'Childhood memories',
  'Student life',
  'First job',
  'Career achievements',
  'Marriage and family memories',
  "Children's childhood memories",
  'Important life events',
  'Personal life lessons',
] as const;

export const NARRATOR_VOICES = [
  { id: 'Kore', label: 'Kore — Warm & Gentle' },
  { id: 'Puck', label: 'Puck — Bright & Conversational' },
  { id: 'Charon', label: 'Charon — Deep & Reflective' },
  { id: 'Fenrir', label: 'Fenrir — Storyteller Baritone' },
  { id: 'Zephyr', label: 'Zephyr — Calm & Clear' },
] as const;

export const ARCHIVAL_GALLERY = [
  {
    url: '/src/assets/images/hero_memory_journal_1797244708283.jpg',
    label: 'Journal & Voice Recorder',
  },
  {
    url: '/src/assets/images/chapter_childhood_1797244708092.jpg',
    label: 'Childhood Oak Swing',
  },
  {
    url: '/src/assets/images/chapter_college_friends_1797244708894.jpg',
    label: 'College Courtyard Lunch',
  },
  {
    url: '/src/assets/images/chapter_family_gathering_1797244709591.jpg',
    label: 'Family Dinner Table',
  },
  {
    url: '/src/assets/images/chapter_travel_horizon_1797244708991.jpg',
    label: 'Coastal Sunset Train',
  },
] as const;
