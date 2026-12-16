import { GoogleGenAI } from '@google/genai';
import type { ProjectSpec, SceneSpec } from '../../shared/types';
import type { DeclarativeWorldSpec, SceneAssetInstance } from '../../shared/worldDsl';
import type { SceneStoryPlan } from './scriptwriterAgent';
import { callAgentJson, sanitizeScenes } from './shared';

/**
 * Agent 6 — Diretor de Câmera, Professor & Sincronia (Beats)
 * Responsabilidade única: coreografar câmera dinâmica, poses variadas do Professor,
 * ativação de fluxos e OBRIGATORIAMENTE beats sincronizados às palavras exatas da narração.
 */
export async function runChoreographerAgent(params: {
  ai: GoogleGenAI;
  scenesPlan: Array<
    Pick<
      SceneStoryPlan,
      'id' | 'title' | 'narration' | 'voiceStyle' | 'visualGoal' | 'needsCutaway' | 'mood' | 'narrativePhase' | 'outcome' | 'activeStates'
    >
  >;
  world: DeclarativeWorldSpec;
  preserveAudioFrom?: SceneSpec[];
  sceneInstancesMap?: Record<string, SceneAssetInstance[]>;
}): Promise<SceneSpec[]> {
  const { ai, scenesPlan, world, preserveAudioFrom, sceneInstancesMap } = params;

  const insetsSummary = world.elements
    .filter((e) => e.kind === 'zoomInset')
    .map((e) => ({
      id: e.id,
      cx: e.cx,
      cy: e.cy,
      title: e.title,
      visibleInScenes: e.visibleInScenes,
    }));

  const flowElementMap = world.elements
    .filter((e) => ('flowId' in e && e.flowId) || e.onlyWhenFlow)
    .map((e) => ({
      id: e.id,
      flowId: ('flowId' in e && e.flowId) || e.onlyWhenFlow,
      visibleInScenes: e.visibleInScenes,
    }));

  const res = await callAgentJson<{ scenes?: unknown[]; cenas?: unknown[] } | unknown[]>(
    ai,
    'DiretorCameraSincronia',
    [
      'Você é o Agente 6 (Diretor de Câmera, Professor e Sincronia) do escritório RabiscoLab.',
      'SUA FUNÇÃO ÚNICA: transformar o roteiro e o mundo já desenhado em cenas vivas com câmera suave, poses variadas do Professor, fluxos ativados no momento certo e BEATS sincronizados às palavras exatas da narração.',
      `Cenas (copie id, title e narration EXATAMENTE em cada objeto retornado!):\n${JSON.stringify(scenesPlan, null, 2)}`,
      `Fluxos disponíveis:\n${JSON.stringify(world.flows)}`,
      `Onde cada fluxo foi desenhado:\n${JSON.stringify(flowElementMap)}`,
      `Targets disponíveis para HighlightRing:\n${JSON.stringify(world.targets)}`,
      `Lupas (zoomInset) disponíveis:\n${JSON.stringify(insetsSummary)}`,
      'REGRAS OBRIGATÓRIAS DE DIREÇÃO:',
      '1. TODA cena DEVE ter 1 a 2 "beats" sincronizados à fala! NUNCA retorne beats:[] vazio!',
      '   - Cena 1: beat action:"showQuestionMarks" numa palavra curiosa da narração.',
      '   - Cenas 2..N: combine action:"highlight" (usando chave real de "Targets disponíveis") e/ou action:"startFlow" (usando id real de "Fluxos disponíveis") com "atWord" sendo EXATAMENTE uma palavra que aparece dentro da "narration" daquela mesma cena!',
      '2. ATIVAÇÃO GARANTIDA DE FLUXOS: todo flowId listado em "Fluxos disponíveis" deve ser ativado nas cenas correspondentes (via activeFlows ou via beat startFlow).',
      '3. VARIE A CÂMERA com suavidade entre as cenas (ex: zoom 1.0 -> 1.14 -> 1.20 -> 1.16 -> 1.0). Em cenas com lupa (zoomInset), mantenha zoom <= 1.22 para a lupa nunca encostar nas legendas!',
      '4. VARIE AS POSES DO PROFESSOR em cada cena (ex: presenting -> pointing_right -> pointing_up -> surprised -> celebrating) e mantenha professor.visible = true sempre!',
      '5. Cena 1: cutawayProgress=0. Cenas intermediárias explicando o interior: cutawayProgress=1. Última cena: cutawayProgress=0 (ou 1 se fizer mais sentido).',
      '6. MOOD (iluminação): copie exatamente o campo "mood" (day | night | night_lamp) de cada cena do plano para o campo "mood" da cena retornada.',
      '7. Destaques (highlight) com cores/anéis vermelhos só em cenas de alerta/perigo; em cenas calmas/conclusão (ou outcome="success") prefira highlight suave ou nenhum além do obrigatório.',
      '8. EXPRESSÃO DO PROFESSOR POR OUTCOME: se a cena tiver outcome="fail", use pose/expressão "surprised" ou "curious"; se "partial" ou narrativePhase="why", use "thinking" ou "pointing_up"; se "success", use "celebrating" e expressão "proud".',
      'Retorne JSON: { "scenes": [ { "id": "scene_01", "title": "...", "narration": "...", "camera": {"x":560,"y":880,"zoom":1}, "cutawayProgress": 0, "professor": {"pose":"presenting","expression":"happy"}, "activeFlows": [], "beats": [] } ] }',
    ].join('\n\n'),
    { tier: 'fast', temperature: 0.25 }
  );

  const rawArray = Array.isArray(res)
    ? res
    : Array.isArray(res?.scenes)
      ? res.scenes
      : Array.isArray(res?.cenas)
        ? res.cenas
        : [];

  // Merge title/narration/voiceStyle from scenesPlan so missing LLM fields NEVER drop scenes to []!
  const mergedRaw = scenesPlan.map((planned, idx) => {
    const match = rawArray.find(
      (item): item is Record<string, unknown> =>
        Boolean(item && typeof item === 'object' && (item as Record<string, unknown>).id === planned.id)
    ) ?? (rawArray[idx] && typeof rawArray[idx] === 'object' ? (rawArray[idx] as Record<string, unknown>) : {});

    return {
      ...match,
      id: planned.id,
      title: typeof match.title === 'string' && match.title.trim() ? match.title : planned.title,
      narration:
        typeof match.narration === 'string' && match.narration.trim()
          ? match.narration
          : planned.narration,
      voiceStyle:
        typeof match.voiceStyle === 'string' && match.voiceStyle.trim()
          ? match.voiceStyle
          : planned.voiceStyle,
      cutawayProgress:
        match.cutawayProgress !== undefined ? match.cutawayProgress : planned.needsCutaway ? 1 : 0,
    };
  });

  let cleanScenes = sanitizeScenes(mergedRaw);

  if (sceneInstancesMap) {
    cleanScenes = cleanScenes.map((sc) => ({
      ...sc,
      instances: sceneInstancesMap[sc.id] ?? sc.instances,
    }));
  }

  // Preserve existing TTS audio when re-choreographing an existing project
  if (preserveAudioFrom && preserveAudioFrom.length > 0) {
    return cleanScenes.map((sc, idx) => {
      const prev = preserveAudioFrom.find((p) => p.id === sc.id) ?? preserveAudioFrom[idx];
      return {
        ...sc,
        instances: sc.instances ?? prev?.instances,
        audio:
          prev && prev.narration.trim() === sc.narration.trim() && prev.audio
            ? prev.audio
            : sc.audio,
      };
    });
  }

  return cleanScenes;
}

/**
 * Standalone department action: re-choreographs camera, Professor poses, activeFlows,
 * and word-synced beats on an existing declarative-dsl project while preserving TTS audio.
 */
export async function rechoreographProject(params: {
  apiKey: string;
  project: ProjectSpec;
}): Promise<ProjectSpec> {
  const { apiKey, project } = params;
  if (project.world.template !== 'declarative-dsl' || !project.world.declarative) {
    throw new Error('Re-coreografia disponível apenas para projetos Declarative DSL.');
  }

  const ai = new GoogleGenAI({ apiKey });
  const scenesPlan = project.scenes.map((s) => ({
    id: s.id,
    title: s.title,
    narration: s.narration,
    voiceStyle: s.voiceStyle || '',
    visualGoal: s.title,
    needsCutaway: s.cutawayProgress > 0.5,
    mood: s.mood,
    narrativePhase: s.narrativePhase,
    outcome: s.outcome,
    activeStates: s.activeStates,
  }));

  const updatedScenes = await runChoreographerAgent({
    ai,
    scenesPlan,
    world: project.world.declarative,
    preserveAudioFrom: project.scenes,
  });

  return {
    ...project,
    scenes: updatedScenes,
  };
}
