import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { GoogleGenAI } from '@google/genai';
import type {
  GenerationJobStatus,
  NarrativeFormatId,
  PaperThemeId,
  ProjectSpec,
} from '../../shared/types';
import type { PrefabAssetSpec } from '../../shared/worldDsl';
import { lintAndAutoFixProject } from '../worldValidator';
import {
  auditMustShowObjects,
  estimateScriptDurationSec,
  resolveStateGroupsToScenes,
} from '../worldComposer';
import { runAssetAnimatorAgent } from './assetAnimatorAgent';
import { runCharacterSheetAgent } from './characterSheetAgent';
import { runChoreographerAgent } from './choreographerAgent';
import { runExteriorIllustratorAgent } from './exteriorIllustratorAgent';
import { runInteriorIllustratorAgent } from './interiorIllustratorAgent';
import { runLayoutArchitectAgent, type SpatialBlueprint } from './layoutArchitectAgent';
import { runObjectSheetAgent } from './objectSheetAgent';
import { runPhysicsAndInsetsAgent } from './physicsInsetsAgent';
import { runSceneAssemblerAgent, type SceneAssemblerOutput } from './sceneAssemblerAgent';
import { runScenerySheetAgent } from './scenerySheetAgent';
import {
  compressScriptToDuration,
  runScriptwriterAgent,
  type ScriptwriterOutput,
} from './scriptwriterAgent';
import { sanitizeDeclarativeWorld, sanitizeElement, slugify, smartTruncate } from './shared';
import { runVisualQaPass } from './visualQaAgent';

export interface GenerateProjectRequest {
  topic: string;
  sceneCount?: number;
  targetDurationSec?: number;
  narrativeFormat?: NarrativeFormatId;
  tone?: string;
  theme?: PaperThemeId;
  voiceName?: string;
  autoTts?: boolean;
  enableVisionQa?: boolean;
}

const generationJobs = new Map<string, GenerationJobStatus>();
const CHECKPOINTS_DIR = path.resolve(process.cwd(), 'projects', '_checkpoints');

interface OfficeCheckpoint {
  jobId: string;
  request: GenerateProjectRequest;
  completedStage: number;
  script?: ScriptwriterOutput;
  prefabs?: Record<string, PrefabAssetSpec>;
  animatedPrefabs?: Record<string, PrefabAssetSpec>;
  assembly?: SceneAssemblerOutput;
  blueprint?: SpatialBlueprint;
  exteriorElements?: Record<string, unknown>[];
  interiorElements?: Record<string, unknown>[];
  physicsAndInsets?: {
    elements: Record<string, unknown>[];
    targets: Record<string, unknown>;
  };
  project?: ProjectSpec;
}

async function saveCheckpoint(cp: OfficeCheckpoint): Promise<void> {
  await fs.mkdir(CHECKPOINTS_DIR, { recursive: true });
  await fs.writeFile(
    path.join(CHECKPOINTS_DIR, `${cp.jobId}.json`),
    JSON.stringify(cp, null, 2),
    'utf-8'
  );
}

async function loadCheckpoint(jobId: string): Promise<OfficeCheckpoint | null> {
  try {
    const raw = await fs.readFile(path.join(CHECKPOINTS_DIR, `${jobId}.json`), 'utf-8');
    return JSON.parse(raw) as OfficeCheckpoint;
  } catch {
    return null;
  }
}

async function deleteCheckpoint(jobId: string): Promise<void> {
  await fs.unlink(path.join(CHECKPOINTS_DIR, `${jobId}.json`)).catch(() => undefined);
}

export function getGenerationJob(jobId: string): GenerationJobStatus | undefined {
  return generationJobs.get(jobId);
}

/**
 * Office Orchestrator — Coordinates all 7 specialized agents + Deterministic Guardian:
 * 1. Roteirista Didático
 * 2. Arquiteto Espacial (containment + cutaway + inset slots)
 * 3. Ilustrador Exterior & Cenário
 * 4. Ilustrador Técnico / Interior
 * 5. Engenheiro de Física & Lupas (anchors insets onto REAL drawn coordinates!)
 * 6. Diretor de Câmera, Professor & Sincronia (mandatory word-synced beats)
 * 7. Diretor de Arte / QA Visual (real PNG render + Gemini Vision 6-point audit, up to 2 rounds)
 */
export async function runMultiAgentOffice(params: {
  apiKey: string;
  request: GenerateProjectRequest;
  checkpointId?: string;
  onProgress?: (stageIndex: number, progress: number, message: string) => void;
  onQaUpdate?: (score: number, rounds: number) => void;
}): Promise<ProjectSpec> {
  const { apiKey, request, checkpointId, onProgress, onQaUpdate } = params;
  const ai = new GoogleGenAI({ apiKey });
  const narrativeFormat: NarrativeFormatId =
    request.narrativeFormat === 'iterative-refinement'
      ? 'iterative-refinement'
      : 'direct-explanation';
  const targetDurationSec = Math.max(30, Math.min(115, request.targetDurationSec ?? 75));
  const sceneCount = request.sceneCount ? Math.max(3, Math.min(14, request.sceneCount)) : undefined;
  const tone = request.tone || 'Didático, curioso, leve e visual';
  const theme: PaperThemeId = request.theme || 'paper-warm';
  const voiceName = request.voiceName || 'Kore';

  const report = (stage: number, pct: number, msg: string) => {
    console.log(`[Office A${stage}] ${msg}`);
    onProgress?.(stage, pct, msg);
  };

  const cp: OfficeCheckpoint =
    (checkpointId ? await loadCheckpoint(checkpointId) : null) ?? {
      jobId: checkpointId || 'adhoc',
      request,
      completedStage: 0,
    };

  const persist = async (stage: number) => {
    cp.completedStage = stage;
    if (checkpointId) await saveCheckpoint(cp);
  };

  // AGENT 1 — ROTEIRISTA DIDÁTICO
  if (!cp.script) {
    report(1, 0.08, 'Agente 1/7 — Roteirista escrevendo cenas e estados visuais...');
    let script = await runScriptwriterAgent({
      ai,
      topic: request.topic,
      sceneCount,
      targetDurationSec,
      narrativeFormat,
      tone,
    });

    // TIME GUARDIAN (0 tokens): ensure estimated video stays strictly under 2 minutes (<= 115s)
    const estDuration = estimateScriptDurationSec(script.scenesPlan);
    if (estDuration > 115) {
      console.log(`[TimeGuardian] Estimated ${estDuration.toFixed(1)}s (>115s); compressing script...`);
      report(1, 0.14, `Guardião de Tempo: ajustando roteiro (${Math.round(estDuration)}s → <115s)...`);
      script = await compressScriptToDuration({
        ai,
        script,
        maxDurationSec: 108,
      });
    }
    cp.script = script;
    await persist(1);
  } else {
    report(1, 0.14, 'Checkpoint: Etapa 1/7 (Roteirista) já concluída, avançando...');
  }
  const script = cp.script;

  const hasManifest = Boolean(
    script.assetManifest &&
      ((script.assetManifest.characters?.length ?? 0) > 0 ||
        (script.assetManifest.objects?.length ?? 0) > 0)
  );

  // ==================== PREFAB ASSET-SHEET PIPELINE (DEFAULT) ====================
  if (hasManifest && script.assetManifest) {
    const manifest = script.assetManifest;

    // STAGES 1A + 1B + 1C IN PARALLEL: Character + Object + Scenery Sheets
    if (!cp.prefabs) {
      report(
        2,
        0.24,
        'Etapa 2/7 — Criando Character Sheet, Object Sheet e Scenery Sheet em paralelo...'
      );
      const [chars, objs, scenery] = await Promise.all([
        runCharacterSheetAgent({ ai, topic: request.topic, script, manifest }),
        runObjectSheetAgent({ ai, topic: request.topic, script, manifest }),
        runScenerySheetAgent({ ai, topic: request.topic, script, manifest }),
      ]);
      cp.prefabs = { ...scenery, ...objs, ...chars };
      await persist(2);
    } else {
      report(2, 0.28, 'Checkpoint: Asset Sheets já desenhadas, avançando...');
    }

    if (Object.keys(cp.prefabs).length > 0) {
      // STAGE 4: Independent Asset Animator
      if (!cp.animatedPrefabs) {
        report(3, 0.44, 'Etapa 3/7 — Animando peças de cada personagem e objeto...');
        cp.animatedPrefabs = await runAssetAnimatorAgent({ ai, prefabs: cp.prefabs });
        await persist(3);
      }

      // STAGE 5: Scene Assembler
      if (!cp.assembly) {
        report(4, 0.58, 'Etapa 4/7 — Montando cenas com vistas e estados consistentes...');
        cp.assembly = await runSceneAssemblerAgent({
          ai,
          topic: request.topic,
          script,
          prefabs: cp.animatedPrefabs,
        });
        await persist(4);
      }

      const declarative = sanitizeDeclarativeWorld({
        backdropColor: script.backdropColor || '#E4F1FB',
        flows: cp.assembly.flows,
        targets: cp.assembly.targets,
        stateGroups: script.stateGroups,
        prefabs: cp.animatedPrefabs,
        elements: cp.assembly.elements,
      });

      let lintWarnings: string[] = [];
      if (!cp.project || cp.project.scenes.length === 0) {
        report(5, 0.72, 'Etapa 5/7 — Diretor de Arte definindo ângulos, zoom, Professor e beats...');
        const scenes = await runChoreographerAgent({
          ai,
          scenesPlan: script.scenesPlan,
          world: declarative,
          sceneInstancesMap: cp.assembly.sceneInstances,
        });

        scenes.forEach((sc, idx) => {
          const planned = script.scenesPlan.find((p) => p.id === sc.id) ?? script.scenesPlan[idx];
          if (planned?.mood === 'night' || planned?.mood === 'night_lamp' || planned?.mood === 'day') {
            sc.mood = planned.mood;
          }
          if (planned?.narrativePhase) sc.narrativePhase = planned.narrativePhase;
          if (planned?.outcome) sc.outcome = planned.outcome;
          if (planned?.activeStates && Object.keys(planned.activeStates).length > 0) {
            sc.activeStates = planned.activeStates;
          }
        });

        const builtProject: ProjectSpec = {
          id: slugify(script.title || request.topic),
          meta: {
            title: smartTruncate(script.title || request.topic, 48),
            topic: request.topic.trim(),
            fps: 30,
            width: 1080,
            height: 1920,
            narrativeFormat,
            targetDurationSec,
            voice: {
              model: process.env.GEMINI_TTS_MODEL || 'gemini-3.8-flash-tts',
              voiceName,
              style: tone,
            },
            audioDesign: {
              bgmTrack: 'curious',
              bgmVolume: 0.16,
              autoDucking: true,
              enableSfx: true,
              sfxVolume: 0.32,
            },
          },
          world: {
            template: 'declarative-dsl',
            theme,
            captionStyle: 'notebook-pill',
            badgeText: smartTruncate(script.badgeText || 'Como funciona?', 26),
            declarative,
          },
          scenes,
        };

        lintWarnings = lintAndAutoFixProject(builtProject);
        if (lintWarnings.length > 0) {
          console.log('[Guardian Lint Prefabs]', lintWarnings);
        }

        cp.project = builtProject;
        await persist(6);
      }

      let project = cp.project;
      if (request.enableVisionQa !== false) {
        const maxRounds = 2;
        for (let round = 1; round <= maxRounds; round++) {
          try {
            const qa = await runVisualQaPass({
              ai,
              project,
              round,
              maxRounds,
              lintWarnings,
              onStatus: (msg) => report(7, 0.8 + (round - 1) * 0.08, msg),
            });
            project = qa.project;
            onQaUpdate?.(qa.score, round);
            if (qa.score >= 8 || qa.appliedPatchCount === 0) {
              report(7, 0.95, `QA Visual aprovado com nota ${qa.score}/10 na rodada ${round}!`);
              break;
            }
          } catch (err) {
            console.warn('[VisualQA] Skipped due to error:', (err as Error).message);
            break;
          }
        }
      }
      return project;
    }
  }

  // ==================== CLASSIC PIPELINE FALLBACK ====================
  // AGENT 2 — ARQUITETO ESPACIAL
  if (!cp.blueprint) {
    report(2, 0.2, 'Agente 2/7 — Arquiteto Espacial definindo proporções, contenção e corte...');
    cp.blueprint = await runLayoutArchitectAgent({
      ai,
      topic: request.topic,
      script,
    });
    await persist(2);
  } else {
    report(2, 0.24, 'Checkpoint: Etapa 2/7 (Arquiteto Espacial) já concluída, avançando...');
  }
  const blueprint = cp.blueprint;

  // AGENT 3 — ILUSTRADOR EXTERIOR & CENÁRIO
  if (!cp.exteriorElements) {
    report(3, 0.34, 'Agente 3/7 — Ilustrador desenhando cenário e silhueta exterior...');
    cp.exteriorElements = await runExteriorIllustratorAgent({
      ai,
      topic: request.topic,
      script,
      blueprint,
    });
    await persist(3);
  } else {
    report(3, 0.38, 'Checkpoint: Etapa 3/7 (Ilustrador Exterior) já concluída, avançando...');
  }
  const exteriorElements = cp.exteriorElements;

  // AGENT 4 — ILUSTRADOR TÉCNICO / INTERIOR
  if (!cp.interiorElements) {
    report(4, 0.48, 'Agente 4/7 — Ilustrador Técnico desenhando interior alinhado ao corte...');
    cp.interiorElements = await runInteriorIllustratorAgent({
      ai,
      topic: request.topic,
      script,
      blueprint,
      exteriorElements,
    });
    await persist(4);
  } else {
    report(4, 0.52, 'Checkpoint: Etapa 4/7 (Ilustrador Interior) já concluída, avançando...');
  }
  const interiorElements = cp.interiorElements;

  // DETERMINISTIC STATE RESOLVER (0 tokens): map stateGroup/stateValue -> visibleInScenes BEFORE Agent 5
  const rawDrawn = [...exteriorElements, ...interiorElements];
  const sanitizedDrawn = rawDrawn
    .map((el, idx) => sanitizeElement(el, idx))
    .filter((el): el is NonNullable<typeof el> => el !== null);
  const stateWarnings = resolveStateGroupsToScenes(sanitizedDrawn, script.scenesPlan);
  if (stateWarnings.length > 0) {
    console.log('[StateResolver]', stateWarnings);
  }

  // AGENT 5 — ENGENHEIRO DE FÍSICA & LUPAS (receives REAL drawn elements from Agents 3 & 4!)
  if (!cp.physicsAndInsets) {
    report(5, 0.62, 'Agente 5/7 — Engenheiro ancorando lupas nos objetos reais e criando fluxos...');
    cp.physicsAndInsets = await runPhysicsAndInsetsAgent({
      ai,
      topic: request.topic,
      script,
      blueprint,
      drawnElements: sanitizedDrawn as unknown as Record<string, unknown>[],
    });
    await persist(5);
  } else {
    report(5, 0.66, 'Checkpoint: Etapa 5/7 (Física & Lupas) já concluída, avançando...');
  }
  const physicsAndInsets = cp.physicsAndInsets;

  const declarative = sanitizeDeclarativeWorld({
    backdropColor: script.backdropColor || '#E4F1FB',
    cutawayZone: blueprint.cutawayZone || undefined,
    flows: blueprint.flows,
    targets: physicsAndInsets.targets,
    stateGroups: script.stateGroups,
    elements: [...sanitizedDrawn, ...physicsAndInsets.elements],
  });

  let lintWarnings: string[] = [];
  if (!cp.project || cp.project.scenes.length === 0) {
    // AGENT 6 — DIRETOR DE CÂMERA, PROFESSOR & SINCRONIA (BEATS)
    report(6, 0.74, 'Agente 6/7 — Diretor coreografando câmera, Professor e beats sincronizados...');
    const scenes = await runChoreographerAgent({
      ai,
      scenesPlan: script.scenesPlan,
      world: declarative,
    });

    // Moods, phases, outcomes and activeStates come deterministically from Scriptwriter plan
    scenes.forEach((sc, idx) => {
      const planned = script.scenesPlan.find((p) => p.id === sc.id) ?? script.scenesPlan[idx];
      if (planned?.mood === 'night' || planned?.mood === 'night_lamp' || planned?.mood === 'day') {
        sc.mood = planned.mood;
      }
      if (planned?.narrativePhase) sc.narrativePhase = planned.narrativePhase;
      if (planned?.outcome) sc.outcome = planned.outcome;
      if (planned?.activeStates && Object.keys(planned.activeStates).length > 0) {
        sc.activeStates = planned.activeStates;
      }
    });

    const builtProject: ProjectSpec = {
      id: slugify(script.title || request.topic),
      meta: {
        title: smartTruncate(script.title || request.topic, 48),
        topic: request.topic.trim(),
        fps: 30,
        width: 1080,
        height: 1920,
        narrativeFormat,
        targetDurationSec,
        voice: {
          model: process.env.GEMINI_TTS_MODEL || 'gemini-3.8-flash-tts',
          voiceName,
          style: tone,
        },
        audioDesign: {
          bgmTrack: 'curious',
          bgmVolume: 0.16,
          autoDucking: true,
          enableSfx: true,
          sfxVolume: 0.32,
        },
      },
      world: {
        template: 'declarative-dsl',
        theme,
        captionStyle: 'notebook-pill',
        badgeText: smartTruncate(script.badgeText || 'Como funciona?', 26),
        declarative,
      },
      scenes,
    };

    // DETERMINISTIC GUARDIAN (0 tokens)
    lintWarnings = lintAndAutoFixProject(builtProject);
    lintWarnings.push(...stateWarnings, ...auditMustShowObjects(builtProject, script.scenesPlan));
    if (lintWarnings.length > 0) {
      console.log('[Guardian Lint]', lintWarnings);
    }

    cp.project = builtProject;
    await persist(6);
  }
  let project = cp.project;

  // AGENT 7 — DIRETOR DE ARTE / QA VISUAL (real PNG render + Gemini Vision up to 2 rounds)
  if (request.enableVisionQa !== false) {
    const maxRounds = 2;
    for (let round = 1; round <= maxRounds; round++) {
      try {
        const qa = await runVisualQaPass({
          ai,
          project,
          round,
          maxRounds,
          lintWarnings,
          onStatus: (msg) => report(7, 0.78 + (round - 1) * 0.09, msg),
        });
        project = qa.project;
        onQaUpdate?.(qa.score, round);
        console.log(`[VisualQA R${round}] score=${qa.score}/10 patches=${qa.appliedPatchCount} | ${qa.summary}`);

        if (qa.score >= 8 || qa.appliedPatchCount === 0) {
          report(7, 0.95, `Agente 7/7 — QA Visual aprovado com nota ${qa.score}/10 na rodada ${round}!`);
          break;
        }
        report(
          7,
          0.9,
          `Agente 7/7 — QA Visual (nota ${qa.score}/10): aplicando ${qa.appliedPatchCount} correções cirúrgicas...`
        );
      } catch (err) {
        console.warn('[VisualQA] Skipped due to error:', (err as Error).message);
        break;
      }
    }
  }

  return project;
}

export function startMultiStageGenerationJob(params: {
  apiKey: string;
  request: GenerateProjectRequest;
  resumeJobId?: string;
  onSaveProject: (project: ProjectSpec) => Promise<void>;
  onGenerateTtsAll?: (project: ProjectSpec) => Promise<ProjectSpec>;
}): GenerationJobStatus {
  const { apiKey, request, resumeJobId, onSaveProject, onGenerateTtsAll } = params;
  const id = resumeJobId || `gen_${crypto.randomBytes(4).toString('hex')}`;
  const totalStages = request.autoTts ? 8 : 7;

  const existing = resumeJobId ? generationJobs.get(resumeJobId) : undefined;
  const job: GenerationJobStatus = existing
    ? Object.assign(existing, {
        status: 'running' as const,
        canResume: false,
        error: undefined,
        message: 'Retomando do último checkpoint salvo...',
        logs: [...existing.logs, 'Retomando execução a partir do último checkpoint salvo...'],
      })
    : {
        id,
        topic: request.topic,
        status: 'running',
        stageIndex: 1,
        totalStages,
        progress: 0.03,
        message: 'Acionando o escritório de 7 agentes especialistas...',
        logs: ['Escritório multiagente iniciado (7 especialistas + Guardião Determinístico)...'],
        startedAt: Date.now(),
      };
  generationJobs.set(id, job);

  void (async () => {
    try {
      let project = await runMultiAgentOffice({
        apiKey,
        request,
        checkpointId: id,
        onProgress: (stageIndex, progress, message) => {
          job.stageIndex = stageIndex;
          job.progress = Number((request.autoTts ? progress * 0.88 : progress).toFixed(3));
          job.message = message;
          if (job.logs[job.logs.length - 1] !== message) {
            job.logs.push(message);
          }
        },
        onQaUpdate: (score, rounds) => {
          job.qaScore = score;
          job.qaRounds = rounds;
        },
      });

      await onSaveProject(project);

      if (request.autoTts && onGenerateTtsAll) {
        job.stageIndex = 8;
        job.progress = 0.92;
        const msg = 'Etapa 8/8 — Sintetizando narrações limpas com Google Studio TTS...';
        job.message = msg;
        job.logs.push(msg);
        project = await onGenerateTtsAll(project);
        await onSaveProject(project);
      }

      await deleteCheckpoint(id);
      job.status = 'done';
      job.canResume = false;
      job.progress = 1;
      job.projectId = project.id;
      job.project = project;
      job.message = job.qaScore
        ? `Projeto "${project.meta.title}" pronto (QA Visual: ${job.qaScore}/10)!`
        : `Projeto "${project.meta.title}" pronto!`;
      job.finishedAt = Date.now();
    } catch (err) {
      console.error('[OfficeJob] Failed:', err);
      job.status = 'error';
      job.failedStage = job.stageIndex;
      job.canResume = Boolean(await loadCheckpoint(id));
      job.error = err instanceof Error ? err.message : String(err);
      job.message = `Erro na etapa ${job.stageIndex}: ${job.error}`;
      job.logs.push(job.message);
      job.finishedAt = Date.now();
    }
  })();

  return job;
}

export async function resumeMultiStageGenerationJob(params: {
  apiKey: string;
  jobId: string;
  onSaveProject: (project: ProjectSpec) => Promise<void>;
  onGenerateTtsAll?: (project: ProjectSpec) => Promise<ProjectSpec>;
}): Promise<GenerationJobStatus> {
  const { apiKey, jobId, onSaveProject, onGenerateTtsAll } = params;
  const cp = await loadCheckpoint(jobId);
  if (!cp) {
    throw new Error('Checkpoint não encontrado para retomar este projeto.');
  }
  return startMultiStageGenerationJob({
    apiKey,
    request: cp.request,
    resumeJobId: jobId,
    onSaveProject,
    onGenerateTtsAll,
  });
}
