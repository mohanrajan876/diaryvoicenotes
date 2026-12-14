import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export interface RenderSceneInput {
  sceneOrder: number;
  captionText: string;
  imageUrl: string;
  durationSec: number;
}

export interface VideoRenderRequest {
  projectId: number;
  title: string;
  scenes: RenderSceneInput[];
  narrationAudioPath?: string | null;
  musicMood: string;
  targetDurationSec: number;
  outputDir: string;
  rootDir: string;
}

export interface VideoRenderResult {
  provider: string;
  videoUrl: string;
  thumbnailUrl: string;
  durationSec: number;
  resolution: string;
  fileSizeBytes: number;
}

export interface VideoRenderProvider {
  readonly id: string;
  render(request: VideoRenderRequest): Promise<VideoRenderResult>;
}

const FALLBACK_IMAGES = [
  '/src/assets/images/hero_memory_journal_1797244708283.jpg',
  '/src/assets/images/chapter_college_friends_1797244708894.jpg',
  '/src/assets/images/chapter_family_gathering_1797244709591.jpg',
  '/src/assets/images/chapter_childhood_1797244708092.jpg',
  '/src/assets/images/chapter_travel_horizon_1797244708991.jpg',
];

function resolveSafeAssetPath(urlPath: string, rootDir: string): string | null {
  if (!urlPath || typeof urlPath !== 'string') return null;
  const trimmed = urlPath.replace(/^\/+/, '');
  if (
    !trimmed.startsWith('uploads/') &&
    !trimmed.startsWith('src/assets/images/')
  ) {
    return null;
  }
  const resolved = path.resolve(rootDir, trimmed);
  const allowedUploads = path.resolve(rootDir, 'uploads') + path.sep;
  const allowedAssets = path.resolve(rootDir, 'src/assets/images') + path.sep;
  if (!resolved.startsWith(allowedUploads) && !resolved.startsWith(allowedAssets)) {
    return null;
  }
  return resolved;
}

function formatSrtTime(seconds: number): string {
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  const ms = Math.floor((seconds % 1) * 1000);
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

export class FfmpegSlideshowProvider implements VideoRenderProvider {
  readonly id = 'ffmpeg-kenburns-slideshow';

  async render(request: VideoRenderRequest): Promise<VideoRenderResult> {
    const workId = `${request.projectId}_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const workDir = path.resolve(request.outputDir, `_tmp_${workId}`);
    await fs.mkdir(request.outputDir, { recursive: true });
    await fs.mkdir(workDir, { recursive: true });

    try {
      const scenes =
        request.scenes.length > 0
          ? request.scenes
          : [
              {
                sceneOrder: 1,
                captionText: request.title,
                imageUrl: FALLBACK_IMAGES[0],
                durationSec: Math.max(8, request.targetDurationSec),
              },
            ];

      const totalDuration = scenes.reduce(
        (sum, s) => sum + Math.max(3, s.durationSec),
        0,
      );

      // 1. Render each scene image into a 1280x720 animated Ken Burns clip
      const sceneClips: string[] = [];
      let srtContent = '';
      let cursorSec = 0;

      for (let i = 0; i < scenes.length; i++) {
        const scene = scenes[i];
        const dur = Math.max(3, scene.durationSec);
        const fallbackRel = FALLBACK_IMAGES[i % FALLBACK_IMAGES.length];

        let imgPath = resolveSafeAssetPath(scene.imageUrl, request.rootDir);
        if (imgPath) {
          try {
            await fs.access(imgPath);
          } catch {
            imgPath = null;
          }
        }
        if (!imgPath) {
          imgPath = resolveSafeAssetPath(fallbackRel, request.rootDir)!;
        }

        const clipPath = path.resolve(workDir, `scene_${i}.mp4`);
        const frames = dur * 25;
        // Subtle Ken Burns zoom alternating zoom-in and zoom-out
        const zoomExpr =
          i % 2 === 0
            ? `min(zoom+0.0008,1.15)`
            : `if(lte(zoom,1.0),1.12,max(1.0,zoom-0.0008))`;

        await execFileAsync('ffmpeg', [
          '-y',
          '-loop',
          '1',
          '-i',
          imgPath,
          '-vf',
          `scale=1600:-2,zoompan=z='${zoomExpr}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${frames}:s=1280x720:fps=25,format=yuv420p`,
          '-t',
          String(dur),
          '-c:v',
          'libx264',
          '-preset',
          'veryfast',
          '-pix_fmt',
          'yuv420p',
          clipPath,
        ]);

        sceneClips.push(clipPath);

        const cleanCaption = scene.captionText
          .replace(/\r?\n/g, ' ')
          .trim()
          .slice(0, 120);
        if (cleanCaption) {
          srtContent += `${i + 1}\n${formatSrtTime(cursorSec + 0.25)} --> ${formatSrtTime(cursorSec + dur - 0.2)}\n${cleanCaption}\n\n`;
        }
        cursorSec += dur;
      }

      // 2. Concatenate scene clips
      const concatListPath = path.resolve(workDir, 'concat.txt');
      await fs.writeFile(
        concatListPath,
        sceneClips.map((c) => `file '${c.replace(/'/g, "'\\''")}'`).join('\n'),
      );
      const silentVideoPath = path.resolve(workDir, 'silent.mp4');
      await execFileAsync('ffmpeg', [
        '-y',
        '-f',
        'concat',
        '-safe',
        '0',
        '-i',
        concatListPath,
        '-c',
        'copy',
        silentVideoPath,
      ]);

      // 3. Burn subtitles if present
      const srtPath = path.resolve(workDir, 'captions.srt');
      await fs.writeFile(srtPath, srtContent || '1\n00:00:00,200 --> 00:00:04,000\nDiary Voice Notes\n');

      const captionedVideoPath = path.resolve(workDir, 'captioned.mp4');
      const escapedSrt = srtPath.replace(/\\/g, '/').replace(/:/g, '\\:');
      await execFileAsync('ffmpeg', [
        '-y',
        '-i',
        silentVideoPath,
        '-vf',
        `subtitles='${escapedSrt}':force_style='FontName=Liberation Sans,FontSize=20,PrimaryColour=&H00FBF9F5,BackColour=&H881C1917,BorderStyle=4,Outline=0,Shadow=0,MarginV=30'`,
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-pix_fmt',
        'yuv420p',
        captionedVideoPath,
      ]);

      // 4. Generate warm ambient music pad using FFmpeg aevalsrc (royalty-free procedural harmony)
      const bgMusicPath = path.resolve(workDir, 'ambient.wav');
      const freqBase = request.musicMood.toLowerCase().includes('nostalgic')
        ? 220
        : 261.63;
      await execFileAsync('ffmpeg', [
        '-y',
        '-f',
        'lavfi',
        '-i',
        `aevalsrc=0.05*sin(2*PI*${freqBase}*t)+0.035*sin(2*PI*${(freqBase * 1.25).toFixed(2)}*t)+0.025*sin(2*PI*${(freqBase * 1.5).toFixed(2)}*t):s=24000:d=${totalDuration}`,
        '-af',
        `afade=t=in:st=0:d=2,afade=t=out:st=${Math.max(1, totalDuration - 2)}:d=2`,
        bgMusicPath,
      ]);

      // 5. Mix narration (if available) + warm background music onto captioned video
      const finalFilename = `memory_video_${workId}.mp4`;
      const finalOutputPath = path.resolve(request.outputDir, finalFilename);

      let hasNarration = false;
      if (request.narrationAudioPath) {
        try {
          await fs.access(request.narrationAudioPath);
          hasNarration = true;
        } catch {
          hasNarration = false;
        }
      }

      if (hasNarration && request.narrationAudioPath) {
        await execFileAsync('ffmpeg', [
          '-y',
          '-i',
          captionedVideoPath,
          '-i',
          request.narrationAudioPath,
          '-i',
          bgMusicPath,
          '-filter_complex',
          '[1:a]aresample=24000,volume=1.15[narr];[2:a]volume=0.22[bgm];[narr][bgm]amix=inputs=2:duration=longest:dropout_transition=2[aout]',
          '-map',
          '0:v',
          '-map',
          '[aout]',
          '-t',
          String(totalDuration),
          '-c:v',
          'copy',
          '-c:a',
          'aac',
          '-b:a',
          '160k',
          '-movflags',
          '+faststart',
          finalOutputPath,
        ]);
      } else {
        await execFileAsync('ffmpeg', [
          '-y',
          '-i',
          captionedVideoPath,
          '-i',
          bgMusicPath,
          '-map',
          '0:v',
          '-map',
          '1:a',
          '-t',
          String(totalDuration),
          '-c:v',
          'copy',
          '-c:a',
          'aac',
          '-b:a',
          '128k',
          '-movflags',
          '+faststart',
          finalOutputPath,
        ]);
      }

      // 6. Extract thumbnail frame
      const thumbFilename = `thumb_${workId}.jpg`;
      const thumbPath = path.resolve(request.outputDir, thumbFilename);
      await execFileAsync('ffmpeg', [
        '-y',
        '-i',
        finalOutputPath,
        '-ss',
        '00:00:01',
        '-vframes',
        '1',
        thumbPath,
      ]);

      const stat = await fs.stat(finalOutputPath);

      return {
        provider: this.id,
        videoUrl: `/generated_videos/${finalFilename}`,
        thumbnailUrl: `/generated_videos/${thumbFilename}`,
        durationSec: totalDuration,
        resolution: '1280x720',
        fileSizeBytes: stat.size,
      };
    } finally {
      await fs.rm(workDir, { recursive: true, force: true }).catch(() => {});
    }
  }
}

export function getVideoRenderProvider(): VideoRenderProvider {
  // Replaceable provider factory: external AI video providers (e.g. Veo/Omni) can be plugged in here
  return new FfmpegSlideshowProvider();
}
