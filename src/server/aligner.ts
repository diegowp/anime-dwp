import fs from 'node:fs/promises';
import { GoogleGenAI } from '@google/genai';
import type { WordTiming } from '../shared/types';
import {
  buildFallbackWordTimings,
  normalizeWord,
  tokenizeNarration,
} from '../shared/timeline';
import { getActiveModelCandidates } from './agents/shared';

/**
 * Aligns words to real speech activity detected from the RMS amplitude curve.
 * Automatically trims leading/trailing silence so captions match voice onset/offset.
 */
export function alignWordsWithRmsEnvelope(
  narration: string,
  durationSec: number,
  rmsPerFrame: number[],
  fps: number
): WordTiming[] {
  const words = tokenizeNarration(narration);
  if (words.length === 0) return [];
  if (!rmsPerFrame || rmsPerFrame.length === 0) {
    return buildFallbackWordTimings(narration, durationSec);
  }

  const threshold = 0.06;
  let firstActive = 0;
  let lastActive = rmsPerFrame.length - 1;

  for (let i = 0; i < rmsPerFrame.length; i++) {
    if (rmsPerFrame[i] > threshold) {
      firstActive = Math.max(0, i - 1);
      break;
    }
  }
  for (let i = rmsPerFrame.length - 1; i >= 0; i--) {
    if (rmsPerFrame[i] > threshold) {
      lastActive = Math.min(rmsPerFrame.length - 1, i + 2);
      break;
    }
  }

  const speechStartSec = firstActive / fps;
  const speechEndSec = Math.max(speechStartSec + 0.4, (lastActive + 1) / fps);
  const activeSpanSec = Math.min(durationSec - speechStartSec, speechEndSec - speechStartSec);

  const weights = words.map((w) => {
    const cleanLen = Math.max(2, normalizeWord(w).length);
    const pauseWeight = /[.!?]$/.test(w) ? 3.0 : /[,;:]$/.test(w) ? 1.6 : 0;
    return cleanLen + 1.4 + pauseWeight;
  });
  const totalWeight = weights.reduce((a, b) => a + b, 0);

  let cursor = speechStartSec;
  return words.map((word, i) => {
    const slice = (weights[i] / totalWeight) * activeSpanSec;
    const startSec = Number(cursor.toFixed(3));
    const endSec = Number(Math.min(durationSec, cursor + slice).toFixed(3));
    cursor += slice;
    return { word, startSec, endSec };
  });
}

/**
 * Attempts high-precision word-level forced alignment using Gemini multimodal audio
 * understanding. Falls back gracefully to RMS-guided alignment if offline or unavailable.
 */
export async function alignSceneAudioWords(params: {
  narration: string;
  wavPath: string;
  durationSec: number;
  rmsPerFrame: number[];
  fps: number;
  apiKey?: string;
  provider: 'gemini-tts' | 'offline-preview';
}): Promise<WordTiming[]> {
  const { narration, wavPath, durationSec, rmsPerFrame, fps, apiKey, provider } = params;
  const fallback = alignWordsWithRmsEnvelope(narration, durationSec, rmsPerFrame, fps);

  if (!apiKey || provider !== 'gemini-tts') {
    return fallback;
  }

  const originalWords = tokenizeNarration(narration);
  if (originalWords.length === 0) return [];

  try {
    const ai = new GoogleGenAI({ apiKey });
    const audioBytes = await fs.readFile(wavPath);
    const candidateModels = getActiveModelCandidates('fast');

    const prompt = [
      'Você é um alinhador preciso de áudio para legendas.',
      `A duração total exata do áudio é ${durationSec.toFixed(3)} segundos.`,
      'Abaixo está a lista exata de palavras faladas no áudio, em ordem:',
      JSON.stringify(originalWords),
      'Retorne APENAS um JSON válido no formato:',
      '{"words":[{"word":"...","startSec":0.12,"endSec":0.45}]}',
      'Regras obrigatórias:',
      `- Deve conter EXATAMENTE ${originalWords.length} itens na mesma ordem da lista acima.`,
      `- Todos os valores de startSec e endSec devem estar entre 0 e ${durationSec.toFixed(3)} e em ordem crescente.`,
    ].join('\n');

    let rawText: string | undefined;
    for (const model of candidateModels) {
      try {
        const response = await ai.models.generateContent({
          model,
          contents: [
            {
              role: 'user',
              parts: [
                { text: prompt },
                {
                  inlineData: {
                    mimeType: 'audio/wav',
                    data: audioBytes.toString('base64'),
                  },
                },
              ],
            },
          ],
          config: {
            responseMimeType: 'application/json',
            temperature: 0,
          },
        });
        rawText = response.text?.trim();
        if (rawText) break;
      } catch (innerErr) {
        console.warn(`[Aligner] Model "${model}" failed:`, (innerErr as Error).message);
      }
    }

    if (!rawText) return fallback;

    const parsed = JSON.parse(rawText) as { words?: Array<{ word?: string; startSec?: number; endSec?: number }> };
    if (!Array.isArray(parsed.words) || parsed.words.length !== originalWords.length) {
      return fallback;
    }

    let prevEnd = 0;
    const sanitized: WordTiming[] = originalWords.map((word, idx) => {
      const item = parsed.words![idx];
      let startSec = typeof item.startSec === 'number' && Number.isFinite(item.startSec)
        ? item.startSec
        : fallback[idx].startSec;
      let endSec = typeof item.endSec === 'number' && Number.isFinite(item.endSec)
        ? item.endSec
        : fallback[idx].endSec;

      const remaining = originalWords.length - idx;
      const maxStart = Math.max(prevEnd, durationSec - remaining * 0.04);
      startSec = Math.max(prevEnd, Math.min(maxStart, startSec));
      endSec = Math.max(startSec + 0.03, Math.min(durationSec, endSec));
      prevEnd = endSec;

      return {
        word,
        startSec: Number(startSec.toFixed(3)),
        endSec: Number(endSec.toFixed(3)),
      };
    });

    // If alignment looks wildly shifted (e.g. first word starts past 35% of clip or collapsed at end),
    // fall back to RMS-guided alignment for clean captions.
    if (
      sanitized.length > 0 &&
      (sanitized[0].startSec > durationSec * 0.35 ||
        sanitized[sanitized.length - 1].endSec - sanitized[0].startSec < durationSec * 0.3)
    ) {
      console.warn('[Aligner] Suspicious timestamp alignment detected, using RMS fallback.');
      return fallback;
    }

    return sanitized;
  } catch (err) {
    console.warn('[Aligner] Gemini word alignment failed, using RMS fallback:', (err as Error).message);
    return fallback;
  }
}
