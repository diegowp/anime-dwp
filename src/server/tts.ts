import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { GoogleGenAI } from '@google/genai';
import type { SceneAudioMeta, SceneSpec, VoiceConfig } from '../shared/types';
import { estimateNarrationDurationSec, tokenizeNarration } from '../shared/timeline';
import { alignSceneAudioWords } from './aligner';

const DEFAULT_SAMPLE_RATE = 24000;

/**
 * Wraps raw 16-bit mono signed PCM data in a standard 44-byte RIFF/WAVE header.
 */
function pcm16ToWavBuffer(pcmData: Buffer, sampleRate = DEFAULT_SAMPLE_RATE, numChannels = 1): Buffer {
  const bitsPerSample = 16;
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const dataSize = pcmData.length;
  const header = Buffer.alloc(44);

  header.write('RIFF', 0);
  header.writeUInt32LE(36 + dataSize, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16); // PCM chunk size
  header.writeUInt16LE(1, 20); // AudioFormat = PCM
  header.writeUInt16LE(numChannels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36);
  header.writeUInt32LE(dataSize, 40);

  return Buffer.concat([header, pcmData]);
}

function parseSampleRateFromMime(mimeType?: string): number {
  if (!mimeType) return DEFAULT_SAMPLE_RATE;
  const match = mimeType.match(/rate=(\d+)/i);
  if (match) {
    const parsed = Number(match[1]);
    if (Number.isFinite(parsed) && parsed >= 8000 && parsed <= 96000) {
      return parsed;
    }
  }
  return DEFAULT_SAMPLE_RATE;
}

/**
 * Extracts raw 16-bit PCM samples and sampleRate from a WAV buffer.
 */
function inspectWavBuffer(wavBuffer: Buffer): {
  sampleRate: number;
  durationSec: number;
  samples: Int16Array;
} {
  const isRiff = wavBuffer.length > 44 && wavBuffer.toString('ascii', 0, 4) === 'RIFF';
  const sampleRate = isRiff ? wavBuffer.readUInt32LE(24) : DEFAULT_SAMPLE_RATE;
  const numChannels = isRiff ? Math.max(1, wavBuffer.readUInt16LE(22)) : 1;

  // Locate the 'data' subchunk robustly
  let dataOffset = 44;
  let dataSize = wavBuffer.length - 44;
  if (isRiff) {
    let offset = 12;
    while (offset + 8 <= wavBuffer.length) {
      const chunkId = wavBuffer.toString('ascii', offset, offset + 4);
      const chunkSize = wavBuffer.readUInt32LE(offset + 4);
      if (chunkId === 'data') {
        dataOffset = offset + 8;
        dataSize = Math.min(chunkSize, wavBuffer.length - dataOffset);
        break;
      }
      offset += 8 + chunkSize + (chunkSize % 2);
    }
  }

  const alignedLength = dataSize - (dataSize % 2);
  const samples = new Int16Array(
    wavBuffer.buffer,
    wavBuffer.byteOffset + dataOffset,
    alignedLength / 2
  );

  // Downmix to mono if needed
  const monoCount = Math.floor(samples.length / numChannels);
  const mono = numChannels === 1 ? samples : new Int16Array(monoCount);
  if (numChannels > 1) {
    for (let i = 0; i < monoCount; i++) {
      let sum = 0;
      for (let c = 0; c < numChannels; c++) {
        sum += samples[i * numChannels + c];
      }
      mono[i] = Math.round(sum / numChannels);
    }
  }

  const durationSec = mono.length / sampleRate;
  return { sampleRate, durationSec, samples: mono };
}

/**
 * Computes normalized 0..1 RMS amplitude per video frame for smooth lip-sync.
 */
export function computeRmsPerFrame(
  samples: Int16Array,
  sampleRate: number,
  fps: number
): number[] {
  const samplesPerFrame = Math.max(1, Math.floor(sampleRate / fps));
  const totalFrames = Math.ceil(samples.length / samplesPerFrame);
  const rawRms: number[] = [];

  for (let f = 0; f < totalFrames; f++) {
    const start = f * samplesPerFrame;
    const end = Math.min(samples.length, start + samplesPerFrame);
    if (start >= end) {
      rawRms.push(0);
      continue;
    }
    let sumSq = 0;
    for (let i = start; i < end; i++) {
      const norm = samples[i] / 32768;
      sumSq += norm * norm;
    }
    rawRms.push(Math.sqrt(sumSq / (end - start)));
  }

  const peak = Math.max(0.08, ...rawRms);
  return rawRms.map((val) => {
    const normalized = Math.min(1, val / (peak * 0.82));
    // Soft noise gate so silence fully closes the mouth
    if (normalized < 0.07) return 0;
    return Number(Math.pow(normalized, 0.78).toFixed(3));
  });
}

/**
 * Generates a gentle, subtle rhythmic placeholder WAV when running offline
 * without a GEMINI_API_KEY so the user can preview cadence and test Full HD export.
 */
function buildOfflinePreviewWav(narration: string): Buffer {
  const durationSec = estimateNarrationDurationSec(narration);
  const sampleRate = DEFAULT_SAMPLE_RATE;
  const totalSamples = Math.floor(durationSec * sampleRate);
  const pcm = new Int16Array(totalSamples);
  const words = tokenizeNarration(narration);
  const wordCount = Math.max(1, words.length);
  const activeStart = 0.14;
  const activeSpan = Math.max(0.5, durationSec - 0.28);

  for (let i = 0; i < totalSamples; i++) {
    const t = i / sampleRate;
    let env = 0;
    if (t >= activeStart && t <= activeStart + activeSpan) {
      const localT = (t - activeStart) / activeSpan;
      const wordPhase = (localT * wordCount) % 1;
      // Soft syllable envelope
      const syllable = Math.sin(wordPhase * Math.PI);
      const micro = 0.65 + 0.35 * Math.sin(t * 28);
      env = Math.max(0, syllable * micro);
    }

    // Very soft warm marimba/hum cue (low volume so it's pleasant in preview)
    const baseFreq = 260 + 35 * Math.sin(t * 2.4);
    const wave =
      Math.sin(2 * Math.PI * baseFreq * t) * 0.6 +
      Math.sin(2 * Math.PI * (baseFreq * 1.5) * t) * 0.25;
    pcm[i] = Math.round(wave * env * 2200);
  }

  const rawBuf = Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength);
  return pcm16ToWavBuffer(rawBuf, sampleRate, 1);
}

/**
 * Synthesizes speech using Google AI Studio / Gemini API TTS (@google/genai).
 * Automatically falls back across supported Gemini TTS model IDs if needed.
 */
async function synthesizeWithGeminiTts(params: {
  apiKey: string;
  narration: string;
  voice: VoiceConfig;
}): Promise<{ wavBuffer: Buffer; modelUsed: string }> {
  const { apiKey, narration, voice } = params;
  const ai = new GoogleGenAI({ apiKey });

  const preferred = voice.model || process.env.GEMINI_TTS_MODEL || 'gemini-3.8-flash-tts';
  const candidateModels = Array.from(
    new Set([
      preferred,
      'gemini-3.8-flash-tts',
      'gemini-3.8-flash-lite-tts',
      'gemini-2.5-flash-preview-tts',
    ])
  );

  // IMPORTANT: Gemini TTS models treat `contents` strictly as the verbatim transcript to speak.
  // Never prepend prose instructions ("Fale em português...") into `contents` or the model will
  // read the prompt aloud. Keep `contents` 100% clean narration text only.
  const cleanTranscript = narration.trim();

  let lastError: unknown;

  for (const model of candidateModels) {
    // Try with languageCode first, then without if a specific preview model rejects the field
    const speechConfigs = [
      {
        languageCode: 'pt-BR',
        voiceConfig: {
          prebuiltVoiceConfig: {
            voiceName: voice.voiceName || 'Kore',
          },
        },
      },
      {
        voiceConfig: {
          prebuiltVoiceConfig: {
            voiceName: voice.voiceName || 'Kore',
          },
        },
      },
    ];

    for (const speechConfig of speechConfigs) {
      try {
        const response = await ai.models.generateContent({
          model,
          contents: [{ role: 'user', parts: [{ text: cleanTranscript }] }],
          config: {
            responseModalities: ['AUDIO'],
            speechConfig,
          },
        });

        const parts = response.candidates?.[0]?.content?.parts ?? [];
        const audioPart = parts.find((p) => p.inlineData?.data);
        if (!audioPart?.inlineData?.data) {
          throw new Error(`Modelo ${model} não retornou dados de áudio.`);
        }

        const rawBytes = Buffer.from(audioPart.inlineData.data, 'base64');
        const mimeType = audioPart.inlineData.mimeType || 'audio/L16;rate=24000';

        let wavBuffer: Buffer;
        if (rawBytes.length > 44 && rawBytes.toString('ascii', 0, 4) === 'RIFF') {
          wavBuffer = rawBytes;
        } else {
          const sampleRate = parseSampleRateFromMime(mimeType);
          wavBuffer = pcm16ToWavBuffer(rawBytes, sampleRate, 1);
        }

        return { wavBuffer, modelUsed: model };
      } catch (err) {
        lastError = err;
        const msg = (err as Error).message || '';
        console.warn(`[TTS] Attempt with model "${model}" failed:`, msg);
        if (/API key|PERMISSION_DENIED|UNAUTHENTICATED|401|403/i.test(msg)) {
          throw err;
        }
        // Only retry without languageCode if the error specifically complains about languageCode/speechConfig
        if (!/language|speech_config|speechConfig|INVALID_ARGUMENT/i.test(msg)) {
          break;
        }
      }
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('Falha ao sintetizar áudio com a Gemini API TTS.');
}

export function computeNarrationHash(
  narration: string,
  voice: VoiceConfig,
  _sceneStyle?: string,
  providerMode?: string
): string {
  return crypto
    .createHash('sha256')
    .update(
      JSON.stringify({
        v: 2, // Verbatim transcript format (invalidates v1 audio that included spoken prompt)
        narration: narration.trim(),
        model: voice.model,
        voiceName: voice.voiceName,
        providerMode,
      })
    )
    .digest('hex')
    .slice(0, 10);
}

export async function generateSceneTts(params: {
  projectDir: string;
  projectId: string;
  scene: SceneSpec;
  voice: VoiceConfig;
  fps: number;
  apiKey?: string;
  forceRegenerate?: boolean;
  offlineOnly?: boolean;
}): Promise<SceneAudioMeta> {
  const {
    projectDir,
    projectId,
    scene,
    voice,
    fps,
    apiKey,
    forceRegenerate = false,
    offlineOnly = false,
  } = params;

  const useGemini = Boolean(apiKey && !offlineOnly);
  const provider: 'gemini-tts' | 'offline-preview' = useGemini
    ? 'gemini-tts'
    : 'offline-preview';
  const textHash = computeNarrationHash(scene.narration, voice, scene.voiceStyle, provider);

  const audioDir = path.join(projectDir, 'audio');
  await fs.mkdir(audioDir, { recursive: true });

  const fileName = `${scene.id}_${textHash}.wav`;
  const wavPath = path.join(audioDir, fileName);
  const relativeUrl = `/media/${projectId}/audio/${fileName}?v=${Date.now()}`;

  // Reuse cache if audio already exists with matching hash and metadata
  if (
    !forceRegenerate &&
    scene.audio &&
    scene.audio.textHash === textHash &&
    scene.audio.provider === provider
  ) {
    try {
      await fs.access(wavPath);
      return scene.audio;
    } catch {
      // Cache file missing, regenerate below
    }
  }

  let wavBuffer: Buffer;
  if (useGemini && apiKey) {
    const result = await synthesizeWithGeminiTts({
      apiKey,
      narration: scene.narration,
      voice,
    });
    wavBuffer = result.wavBuffer;
    console.log(`[TTS] Generated "${scene.id}" via ${result.modelUsed}`);
  } else {
    wavBuffer = buildOfflinePreviewWav(scene.narration);
    console.log(`[TTS] Generated "${scene.id}" via offline preview synthesizer`);
  }

  await fs.writeFile(wavPath, wavBuffer);

  const { sampleRate, durationSec, samples } = inspectWavBuffer(wavBuffer);
  const rmsPerFrame = computeRmsPerFrame(samples, sampleRate, fps);
  const words = await alignSceneAudioWords({
    narration: scene.narration,
    wavPath,
    durationSec,
    rmsPerFrame,
    fps,
    apiKey,
    provider,
  });

  return {
    relativeUrl,
    provider,
    voiceName: useGemini ? voice.voiceName : 'Preview Offline',
    textHash,
    durationSec: Number(durationSec.toFixed(3)),
    rmsPerFrame,
    words,
  };
}
