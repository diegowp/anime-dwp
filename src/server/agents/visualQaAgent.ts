import { GoogleGenAI } from '@google/genai';
import type { ProjectSpec } from '../../shared/types';
import type { SceneAssetInstance, WorldElement } from '../../shared/worldDsl';
import { renderScenePreviewStills } from '../renderer';
import { lintAndAutoFixProject } from '../worldValidator';
import {
  callAgentJson,
  clamp,
  DSL_V2_RULES,
  sanitizeDeclarativeWorld,
  sanitizeElement,
} from './shared';

export interface VisualQaPassResult {
  project: ProjectSpec;
  score: number;
  summary: string;
  issues: string[];
  appliedPatchCount: number;
}

/**
 * Agent 7 — Diretor de Arte (QA Visual Real com Gemini Vision)
 * Responsabilidade única: renderizar frames PNG reais de TODAS as cenas, auditar com
 * checklist rigoroso de 6 pontos (contenção espacial, âncoras de lupa no objeto real,
 * sobreposição de balões/topetes, contraste do corte, física e zonas seguras) e aplicar
 * patches cirúrgicos SEM apagar os beats sincronizados.
 */
export async function runVisualQaPass(params: {
  ai: GoogleGenAI;
  project: ProjectSpec;
  round: number;
  maxRounds: number;
  lintWarnings?: string[];
  onStatus?: (msg: string) => void;
}): Promise<VisualQaPassResult> {
  const { ai, project, round, maxRounds, lintWarnings = [], onStatus } = params;
  const decl = project.world.declarative;
  if (!decl) {
    return {
      project,
      score: 10,
      summary: 'Projeto usa template fixo (sem QA declarativo).',
      issues: [],
      appliedPatchCount: 0,
    };
  }

  onStatus?.(`Agente 7/7 (QA Visual — rodada ${round}/${maxRounds}): renderizando frames reais...`);
  const allStills = await renderScenePreviewStills(project);

  // When a video has >8 short scenes, audit up to 8 representative frames (first, last, state transitions, why & solution)
  const stills =
    allStills.length <= 8
      ? allStills
      : (() => {
          const picked = new Set<number>([0, allStills.length - 1]);
          project.scenes.forEach((sc, idx) => {
            if (sc.narrativePhase === 'why' || sc.narrativePhase === 'solution' || sc.outcome === 'success') {
              picked.add(idx);
            }
          });
          const step = (allStills.length - 1) / 7;
          for (let k = 1; picked.size < 8 && k < 7; k++) {
            picked.add(Math.round(k * step));
          }
          return Array.from(picked)
            .sort((a, b) => a - b)
            .slice(0, 8)
            .map((idx) => allStills[idx]);
        })();

  onStatus?.(
    `Agente 7/7 (QA Visual — rodada ${round}/${maxRounds}): auditando ${stills.length} frames com Gemini Vision...`
  );

  const qaResult = await callAgentJson<{
    score: number;
    summary: string;
    issues: string[];
    patches?: {
      upsertElements?: Record<string, unknown>[];
      removeElementIds?: string[];
      updateCutawayZone?: Record<string, unknown> | null;
      updateTargets?: Record<string, unknown>;
      updateScenes?: Array<{
        id: string;
        camera?: { x: number; y: number; zoom: number };
        cutawayProgress?: number;
        activeFlows?: string[];
        instances?: SceneAssetInstance[];
      }>;
    };
  }>(
    ai,
    'DiretorArteQA',
    [
      'Você é o Agente 7 (Diretor de Arte e Revisor de QA Visual) do escritório RabiscoLab.',
      'Você está inspecionando FRAMES PNG REAIS renderizados de cada cena do vídeo vertical 1080x1920.',
      `Tema do vídeo: "${project.meta.topic}"`,
      `Avisos do Guardião Determinístico: ${lintWarnings.length > 0 ? lintWarnings.join(' | ') : 'Nenhum'}`,
      'CHECKLIST RIGOROSO DE 8 PONTOS (SEJA CRÍTICO — NÃO DÊ NOTA >= 8 SE QUALQUER ITEM FALHAR!):',
      '1. CONTENÇÃO ESPACIAL: se há um animal/objeto dentro de um viveiro/casa/recipiente, ele está 100% DENTRO dos limites (sem atravessar a grade/parede lateral)?',
      '2. ÂNCORAS DAS LUPAS (zoomInset): a bolinha amarela (anchorX, anchorY) de CADA lupa encosta EXATAMENTE no objeto real que ela explica (ex: barra da grade, poleiro de madeira, brinquedo, osso, asa)? Se estiver flutuando no espaço vazio ou em cima de um texto, CORRIJA anchorX/anchorY!',
      '3. TEXTOS E BALÕES: há algum texto cortado no meio da palavra, encostando na borda da lupa, ou balão cobrindo rosto/topete/olho do personagem ou cruzando o anel de destaque?',
      '4. CONSISTÊNCIA E CORTE (CUTAWAY): o objeto mantém a mesma cor e silhueta em todas as cenas? A Cena 1 está limpa (sem setas/etiquetas vazando)? A cavidade do corte tem fundo pastel claro?',
      '5. FÍSICA E FLUXOS: as setas, curvas de ar e fluxos estão visíveis e na direção fisicamente correta?',
      '6. ZONAS SEGURAS: nenhuma lupa, sol ou rótulo colide com o título do topo, selo "Cena X/N", Professor ou legendas de baixo?',
      '7. POLUIÇÃO: há mais de 2 anotações de texto por cena, lupa grande demais (>120 de raio) ou ilegível, rótulos amontoados? Os objetos citados na narração (ex: capa, luz noturna) estão realmente desenhados? O clima (dia/noite) combina com o tema?',
      '8. PROGRESSÃO DE ESTADOS E RIQUEZA VISUAL: reprove com nota <= 5 se o protagonista for apenas uma forma abstrata/bolinha flutuante sem corpo completo ou desconectado do poleiro/base, se uma gaiola/caixa for só um retângulo vazio sem grades/detalhes, ou se houver "stateGroups" sem diferença visual clara no protagonista entre as cenas!',
      `Estado atual do DeclarativeWorldSpec:\n${JSON.stringify({
        ...decl,
        prefabs: decl.prefabs
          ? Object.fromEntries(
              Object.entries(decl.prefabs).map(([k, pf]) => [
                k,
                {
                  kind: pf.kind,
                  views: Object.keys(pf.views),
                  states: pf.states ? Object.keys(pf.states) : [],
                },
              ])
            )
          : undefined,
      })}`,
      `Estado atual das cenas:\n${JSON.stringify(
        project.scenes.map((s) => ({
          id: s.id,
          title: s.title,
          narration: s.narration,
          camera: s.camera,
          cutawayProgress: s.cutawayProgress,
          activeFlows: s.activeFlows,
          instances: s.instances,
          beatsCount: s.beats.length,
        }))
      )}`,
      DSL_V2_RULES,
      'Penalize a nota para <= 7 sempre que encontrar qualquer defeito acima e envie "patches" concretos e completos para corrigir!',
      'Retorne JSON:',
      `{
  "score": 8,
  "summary": "Resumo objetivo da revisão visual",
  "issues": ["Defeito 1 encontrado...", "..."],
  "patches": {
    "removeElementIds": [],
    "upsertElements": [],
    "updateCutawayZone": null,
    "updateTargets": {},
    "updateScenes": []
  }
}`,
    ].join('\n\n'),
    {
      tier: 'vision',
      temperature: 0.22,
      images: stills.map((st) => ({
        label: `FRAME REAL — ${st.sceneId} (${st.title}) | Narração: "${st.narration}"`,
        pngBuffer: st.pngBuffer,
      })),
    }
  );

  const score = clamp(qaResult.score, 1, 10, 7);
  const issues = Array.isArray(qaResult.issues) ? qaResult.issues.map(String) : [];
  const summary = String(qaResult.summary || 'Auditoria visual concluída.');
  const patches = qaResult.patches;

  const upsertCount = patches?.upsertElements?.length ?? 0;
  const removeCount = patches?.removeElementIds?.length ?? 0;
  const scenePatchCount = patches?.updateScenes?.length ?? 0;
  const targetPatchCount = patches?.updateTargets ? Object.keys(patches.updateTargets).length : 0;
  const appliedPatchCount =
    upsertCount +
    removeCount +
    scenePatchCount +
    targetPatchCount +
    (patches?.updateCutawayZone ? 1 : 0);

  if (score >= 8 || appliedPatchCount === 0 || !patches) {
    return {
      project,
      score,
      summary,
      issues,
      appliedPatchCount: 0,
    };
  }

  // Apply patches surgically while preserving existing scene beats & audio!
  const removeSet = new Set(patches.removeElementIds ?? []);
  const kept = decl.elements.filter((el) => !removeSet.has(el.id));
  const byId = new Map<string, WorldElement>(kept.map((el) => [el.id, el]));

  (patches.upsertElements ?? []).forEach((rawEl, i) => {
    const clean = sanitizeElement(rawEl, 900 + i);
    if (clean) byId.set(clean.id, clean);
  });

  const mergedTargets = {
    ...decl.targets,
    ...(patches.updateTargets || {}),
  };

  project.world.declarative = sanitizeDeclarativeWorld({
    backdropColor: decl.backdropColor,
    cutawayZone: patches.updateCutawayZone ?? decl.cutawayZone,
    flows: decl.flows,
    targets: mergedTargets,
    stateGroups: decl.stateGroups,
    prefabs: decl.prefabs,
    elements: Array.from(byId.values()),
  });

  if (Array.isArray(patches.updateScenes)) {
    for (const scPatch of patches.updateScenes) {
      const targetSc = project.scenes.find((s) => s.id === scPatch.id);
      if (!targetSc) continue;
      if (scPatch.camera) {
        targetSc.camera = {
          x: clamp(scPatch.camera.x, 300, 820, targetSc.camera.x),
          y: clamp(scPatch.camera.y, 480, 1280, targetSc.camera.y),
          zoom: clamp(scPatch.camera.zoom, 0.95, 1.95, targetSc.camera.zoom),
        };
      }
      if (scPatch.cutawayProgress !== undefined) {
        targetSc.cutawayProgress = clamp(
          scPatch.cutawayProgress,
          0,
          1,
          targetSc.cutawayProgress
        );
      }
      if (Array.isArray(scPatch.activeFlows)) {
        // Merge flows instead of wiping existing active flows
        targetSc.activeFlows = Array.from(
          new Set([...(targetSc.activeFlows ?? []), ...scPatch.activeFlows.map(String)])
        );
      }
      if (Array.isArray(scPatch.instances) && scPatch.instances.length > 0) {
        targetSc.instances = scPatch.instances
          .filter((inst) => inst && typeof inst.ref === 'string' && inst.ref.trim())
          .map((inst, iIdx) => ({
            id: String(inst.id || `qa_inst_${targetSc.id}_${iIdx + 1}`),
            ref: String(inst.ref).trim(),
            view: String(inst.view || 'default').trim(),
            state: typeof inst.state === 'string' && inst.state.trim() ? inst.state.trim() : undefined,
            x: clamp(inst.x, 80, 1000, 560),
            y: clamp(inst.y, 260, 1440, 840),
            scale: inst.scale !== undefined ? clamp(inst.scale, 0.3, 2.5, 1) : 1,
            flipX: Boolean(inst.flipX),
            opacity: inst.opacity !== undefined ? clamp(inst.opacity, 0.05, 1, 1) : undefined,
            mountOn: inst.mountOn,
          }));
      }
    }
  }

  lintAndAutoFixProject(project);

  return {
    project,
    score,
    summary,
    issues,
    appliedPatchCount,
  };
}
