# Diary Voice Notes

**Your Voice. Your Story. Your Lifetime Memories.**

Diary Voice Notes preserves daily life experiences, family moments, and personal milestones by turning spoken voice recordings into edited diary entries, heartfelt stories, and downloadable MP4 memory videos.

## Architecture Overview

- **Frontend:** React 19, Vite, Tailwind CSS v4, Lucide Icons
- **Backend:** Express + TypeScript (`server.ts`)
- **Database:** PostgreSQL (Cloud SQL) via Drizzle ORM (`src/db/schema.ts`)
- **Authentication:** Firebase Auth (Google Sign-In with verified ID tokens)
- **AI Engine:** `@google/genai` (`gemini-3.5-transcribe` for speech-to-text, `gemini-4-hydrogen` for diary/story/script generation, `gemini-3.8-flash-lite-tts` for spoken video narration)
- **Video Renderer:** FFmpeg Ken Burns slideshow renderer (`src/services/videoService.ts`) with burned-in SRT captions, Gemini TTS narration, and procedural warm ambient music

## Windows VS Code Local Setup Commands

1. Install dependencies:
   ```powershell
   npm install
   ```
2. Ensure **FFmpeg** is installed and available on your `PATH`:
   ```powershell
   winget install Gyan.FFmpeg
   ffmpeg -version
   ```
3. Configure environment variables in `.env` (see `.env.example` for required keys):
   - `GEMINI_API_KEY`
   - `SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME`, `SQL_ADMIN_USER`, `SQL_ADMIN_PASSWORD`
4. Push PostgreSQL schema via Drizzle Kit:
   ```powershell
   npx drizzle-kit push --config=src/db/drizzle.config.ts
   ```
5. Run the development server:
   ```powershell
   npm run dev
   ```
6. Build for production:
   ```powershell
   npm run build
   npm start
   ```

## Sample Data & Demo Workflow

1. Sign in with your Google account.
2. On the Dashboard, click **Load 4 Sample Memories** to populate PostgreSQL with realistic College, Family, Childhood, and Travel memories, photographs, and stories.
3. Click **Record Voice** to record from your microphone (or test **Quick Spoken Text**), transcribe with Gemini, and refine your diary entry.
4. Open **Video Studio** to generate a script, assign photos, synthesize voice narration, and render a downloadable MP4 keepsake video.
