import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { GoogleGenAI, Type } from '@google/genai';

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Please add your Gemini API key in Settings > Secrets.',
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function getTtsClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Please add your Gemini API key in Settings > Secrets.',
    );
  }
  return new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export async function transcribeAudioBuffer(
  audioBuffer: Buffer,
  mimeType: string,
): Promise<string> {
  const ai = getAiClient();
  const base64Audio = audioBuffer.toString('base64');
  const safeMime = mimeType.split(';')[0].trim() || 'audio/webm';

  const response = await ai.models.generateContent({
    model: 'gemini-3.5-transcribe',
    contents: {
      parts: [
        {
          inlineData: {
            mimeType: safeMime,
            data: base64Audio,
          },
        },
        {
          text: 'Transcribe this personal voice diary recording accurately into natural written text. Preserve the speaker’s exact meaning and events without adding commentary.',
        },
      ],
    },
  });

  const text = (response.text ?? '').trim();
  if (!text) {
    throw new Error('Could not transcribe audio. Please speak clearly or try uploading another clip.');
  }
  return text;
}

export interface StructuredDiaryResult {
  title: string;
  diaryContent: string;
  shortSummary: string;
  detailedStory: string;
  highlights: string[];
  emotions: string[];
  suggestedCategory: string;
  suggestedTags: string[];
  lifeChapter: string;
}

export async function generateDiaryFromTranscript(
  transcript: string,
  titleHint?: string,
  dateHint?: string,
): Promise<StructuredDiaryResult> {
  const ai = getAiClient();

  const prompt = `Transform this spoken voice diary transcript into a well-written personal diary entry.

Spoken transcript:
"""
${transcript}
"""

Optional title hint: ${titleHint || 'None'}
Memory date: ${dateHint || 'Today'}

CRITICAL RULES:
1. Preserve the speaker's authentic voice, meaning, and first-person perspective.
2. Correct grammar and sentence flow naturally.
3. DO NOT invent events, people, places, or emotions that were not mentioned or clearly expressed by the speaker.
4. Choose the closest lifeChapter from: "Childhood memories", "Student life", "First job", "Career achievements", "Marriage and family memories", "Children's childhood memories", "Important life events", "Personal life lessons", "Daily Life".
5. Choose the closest suggestedCategory from: "Family", "College", "Friends", "Travel", "Achievements", "Special Occasions".`;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      systemInstruction:
        'You are a thoughtful personal archivist helping preserve real spoken memories into heartfelt, accurate written diaries without fabricating any facts.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING, description: 'Concise, memorable title for this diary entry.' },
          diaryContent: { type: Type.STRING, description: 'Clean, polished first-person diary entry.' },
          shortSummary: { type: Type.STRING, description: 'One to two sentence summary.' },
          detailedStory: { type: Type.STRING, description: 'Warm, expanded narrative keeping strictly to the mentioned events.' },
          highlights: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: 'Key moments mentioned by the speaker (2 to 4 bullets).',
          },
          emotions: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: 'Emotions genuinely expressed in the recording (1 to 4 words).',
          },
          suggestedCategory: { type: Type.STRING },
          suggestedTags: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: '3 to 5 single-word lowercase tags.',
          },
          lifeChapter: { type: Type.STRING },
        },
        required: [
          'title',
          'diaryContent',
          'shortSummary',
          'detailedStory',
          'highlights',
          'emotions',
          'suggestedCategory',
          'suggestedTags',
          'lifeChapter',
        ],
      },
    },
  });

  const raw = (response.text ?? '{}').trim();
  return JSON.parse(raw) as StructuredDiaryResult;
}

export interface GeneratedStoryResult {
  title: string;
  storyText: string;
  videoScript: string;
}

export async function generateStoryFromDiary(
  diaryContent: string,
  entryTitle: string,
  style: string,
  memoryDate: string,
): Promise<GeneratedStoryResult> {
  const ai = getAiClient();

  const prompt = `Convert the following diary entry into a deeply engaging personal story in the style: "${style}".

Memory Title: ${entryTitle}
Date: ${memoryDate}
Diary Entry:
"""
${diaryContent}
"""

Keep every fact faithful to the diary entry—never invent fictional characters or events. Also generate a concise 4-scene narration video script suitable for a short keepsake memory film.`;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      systemInstruction:
        'You are a memoir author crafting enduring family stories that future generations will treasure, strictly honoring the truth of the original memory.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING, description: 'Evocative story title.' },
          storyText: { type: Type.STRING, description: '2 to 4 warm paragraphs written in the requested storytelling style.' },
          videoScript: { type: Type.STRING, description: 'Structured narration script split into Scene 1..4.' },
        },
        required: ['title', 'storyText', 'videoScript'],
      },
    },
  });

  return JSON.parse((response.text ?? '{}').trim()) as GeneratedStoryResult;
}

export interface GeneratedVideoBlueprint {
  title: string;
  scriptText: string;
  narrationText: string;
  musicMood: string;
  scenes: Array<{
    sceneOrder: number;
    captionText: string;
    narrationSegment: string;
    visualPrompt: string;
    durationSec: number;
  }>;
}

export async function generateVideoBlueprint(
  entries: Array<{ title: string; memoryDate: string; diaryContent: string }>,
  targetDurationSec: number,
  videoStyle: string,
): Promise<GeneratedVideoBlueprint> {
  const ai = getAiClient();
  const sceneCount =
    targetDurationSec <= 30
      ? 4
      : targetDurationSec <= 60
        ? 6
        : targetDurationSec <= 180
          ? 8
          : 10;
  const baseSceneDuration = Math.max(5, Math.round(targetDurationSec / sceneCount));

  const memoriesText = entries
    .map(
      (e, idx) =>
        `Memory ${idx + 1} (${e.memoryDate}) — ${e.title}:\n${e.diaryContent}`,
    )
    .join('\n\n');

  const prompt = `Create a cohesive memory video blueprint for these real personal memories.
Target total duration: ${targetDurationSec} seconds.
Video style: ${videoStyle}
Number of scenes: ${sceneCount} (each roughly ${baseSceneDuration} seconds, summing to ${targetDurationSec} seconds).

Source Memories:
"""
${memoriesText}
"""

Requirements:
- Keep the spoken narration concise enough to fit naturally inside ${targetDurationSec} seconds (approx. 2 words per second max).
- Each scene needs a short on-screen caption (max 12 words), a spoken narrationSegment, a vivid visualPrompt describing a photograph or nostalgic scene, and durationSec.
- Stay faithful to the actual events in the memories.`;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      systemInstruction:
        'You are a documentary memory filmmaker composing warm, heartfelt video scripts and visual storyboards from real family diary entries.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          scriptText: { type: Type.STRING, description: 'Full readable video script with scene cues.' },
          narrationText: { type: Type.STRING, description: 'Continuous spoken voiceover script.' },
          musicMood: { type: Type.STRING, description: 'e.g., Warm Acoustic Piano, Nostalgic Strings, Gentle Guitar' },
          scenes: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                sceneOrder: { type: Type.INTEGER },
                captionText: { type: Type.STRING },
                narrationSegment: { type: Type.STRING },
                visualPrompt: { type: Type.STRING },
                durationSec: { type: Type.INTEGER },
              },
              required: [
                'sceneOrder',
                'captionText',
                'narrationSegment',
                'visualPrompt',
                'durationSec',
              ],
            },
          },
        },
        required: ['title', 'scriptText', 'narrationText', 'musicMood', 'scenes'],
      },
    },
  });

  return JSON.parse((response.text ?? '{}').trim()) as GeneratedVideoBlueprint;
}

export async function synthesizeNarrationWav(
  narrationText: string,
  voiceName: string,
  outputDir: string,
): Promise<{ audioUrl: string; absolutePath: string }> {
  const ttsAi = getTtsClient();
  const cleanText = narrationText.trim().slice(0, 1800);
  const validVoices = ['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr'];
  const selectedVoice = validVoices.includes(voiceName) ? voiceName : 'Kore';

  const response = await ttsAi.models.generateContent({
    model: 'gemini-3.8-flash-lite-tts',
    contents: [
      {
        role: 'user',
        parts: [
          {
            text: cleanText,
            speechMetadata: {
              style: 'Warm, gentle, nostalgic documentary storyteller',
            },
          },
        ],
      },
    ],
    config: {
      responseModalities: ['AUDIO'],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: { voiceName: selectedVoice },
        },
      },
    },
  });

  const base64Audio =
    response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
  if (!base64Audio) {
    throw new Error('Text-to-speech did not return audio data.');
  }

  await fs.mkdir(outputDir, { recursive: true });
  const filename = `narration_${Date.now()}_${crypto.randomBytes(4).toString('hex')}.wav`;
  const absolutePath = path.resolve(outputDir, filename);
  await fs.writeFile(absolutePath, Buffer.from(base64Audio, 'base64'));

  return {
    audioUrl: `/uploads/narration/${filename}`,
    absolutePath,
  };
}
