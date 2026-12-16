import { GoogleGenAI } from '@google/genai';
import type { ProjectSpec, SceneSpec } from '../shared/types';
import { callAgentJson } from './agents/shared';

/**
 * Refines a single scene's narration, camera framing, cutaway state, or professor pose
 * using Gemini API based on natural-language instructions from the creator.
 */
export async function refineSceneWithAi(params: {
  apiKey: string;
  project: ProjectSpec;
  sceneId: string;
  instruction: string;
}): Promise<SceneSpec> {
  const { apiKey, project, sceneId, instruction } = params;
  const targetScene = project.scenes.find((s) => s.id === sceneId);
  if (!targetScene) {
    throw new Error(`Cena "${sceneId}" não encontrada.`);
  }

  const ai = new GoogleGenAI({ apiKey });

  const prompt = [
    'Você é o Diretor de Cenas de um estúdio de vídeos didáticos verticais 9:16 (1080x1920) no estilo hand-drawn.',
    'O usuário quer ajustar uma cena específica mantendo a consistência com o restante do vídeo.',
    `Título do vídeo: "${project.meta.title}"`,
    `Cena atual (JSON):\n${JSON.stringify({ ...targetScene, audio: undefined }, null, 2)}`,
    `Instrução do usuário: "${instruction}"`,
    'Regras:',
    '- Mantenha o mesmo "id" da cena.',
    '- Ajuste apenas os campos necessários (narration, title, voiceStyle, camera, cutawayProgress, professor, activeFlows, visibleLabels, highlights, showSmellBlock, showQuestionMarks, beats).',
    '- camera.x entre 220 e 860, camera.y entre 420 e 1450, camera.zoom entre 0.95 e 2.35.',
    '- cutawayProgress entre 0 e 1.',
    '- professor.pose deve ser um de: presenting, pointing_up, pointing_right, pointing_left, thinking, surprised, celebrating.',
    '- professor.expression deve ser um de: happy, curious, surprised, proud.',
    '- Retorne APENAS o JSON válido da cena atualizada (sem markdown).',
  ].join('\n');

  const updated = await callAgentJson<Partial<SceneSpec>>(ai, 'RefinoCena', prompt, {
    tier: 'fast',
    temperature: 0.35,
  });

  const merged: SceneSpec = {
    ...targetScene,
    ...updated,
    id: targetScene.id,
    camera: {
      x: clamp(updated.camera?.x ?? targetScene.camera.x, 180, 900),
      y: clamp(updated.camera?.y ?? targetScene.camera.y, 350, 1550),
      zoom: clamp(updated.camera?.zoom ?? targetScene.camera.zoom, 0.9, 2.5),
    },
    cutawayProgress: clamp(updated.cutawayProgress ?? targetScene.cutawayProgress, 0, 1),
    professor: {
      ...targetScene.professor,
      ...(updated.professor || {}),
    },
    // Preserve previous audio only if narration did not change
    audio:
      updated.narration && updated.narration.trim() !== targetScene.narration.trim()
        ? undefined
        : targetScene.audio,
  };

  return merged;
}

function clamp(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, val));
}
