import 'dotenv/config';
import cors from 'cors';
import express from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import { GoogleGenAI } from '@google/genai';
import { DEFAULT_PLUMBING_PROJECT } from '../shared/defaultProject';
import { MOKA_PRESET_PROJECT } from '../shared/mokaPreset';
import type { ProjectSpec } from '../shared/types';
import { refineSceneWithAi } from './aiDirector';
import {
  getGenerationJob,
  rechoreographProject,
  refineDeclarativeWorldWithAi,
  resumeMultiStageGenerationJob,
  runVisualQaPass,
  startMultiStageGenerationJob,
  type GenerateProjectRequest,
} from './aiGenerator';
import { getExportJob, listExportJobs, startFullHdExportJob } from './renderer';
import { ensureAudioLibrary } from './soundEngine';
import {
  DEFAULT_ARCHITECT_MODEL,
  DEFAULT_FAST_MODEL,
  getEffectiveModel,
} from './agents/shared';
import { generateSceneTts } from './tts';
import { lintAndAutoFixProject } from './worldValidator';

const app = express();
const PORT = Number(process.env.PORT || 3001);
const PROJECTS_ROOT = path.resolve(process.cwd(), 'projects');

let runtimeApiKey: string | undefined = process.env.GEMINI_API_KEY?.trim() || undefined;

app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use('/media', express.static(PROJECTS_ROOT));

function getProjectDir(projectId: string): string {
  const safeId = projectId.replace(/[^a-zA-Z0-9_-]/g, '');
  if (!safeId) throw new Error('ID de projeto inválido.');
  return path.join(PROJECTS_ROOT, safeId);
}

async function ensurePresetProject(preset: ProjectSpec): Promise<ProjectSpec> {
  const dir = getProjectDir(preset.id);
  const jsonPath = path.join(dir, 'project.json');
  try {
    const raw = await fs.readFile(jsonPath, 'utf-8');
    return JSON.parse(raw) as ProjectSpec;
  } catch {
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(jsonPath, JSON.stringify(preset, null, 2), 'utf-8');
    return preset;
  }
}

async function ensureBuiltInProjects(): Promise<void> {
  await ensurePresetProject(DEFAULT_PLUMBING_PROJECT);
  await ensurePresetProject(MOKA_PRESET_PROJECT);
}

async function loadProject(projectId: string): Promise<ProjectSpec> {
  if (projectId === DEFAULT_PLUMBING_PROJECT.id) {
    return ensurePresetProject(DEFAULT_PLUMBING_PROJECT);
  }
  if (projectId === MOKA_PRESET_PROJECT.id) {
    return ensurePresetProject(MOKA_PRESET_PROJECT);
  }
  const jsonPath = path.join(getProjectDir(projectId), 'project.json');
  const raw = await fs.readFile(jsonPath, 'utf-8');
  return JSON.parse(raw) as ProjectSpec;
}

async function saveProject(project: ProjectSpec): Promise<void> {
  const dir = getProjectDir(project.id);
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(
    path.join(dir, 'project.json'),
    JSON.stringify(project, null, 2),
    'utf-8'
  );
}

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    hasApiKey: Boolean(runtimeApiKey),
    ttsModel: process.env.GEMINI_TTS_MODEL || 'gemini-3.8-flash-tts',
    directorModel: getEffectiveModel(process.env.GEMINI_DIRECTOR_MODEL, DEFAULT_FAST_MODEL),
    architectModel: getEffectiveModel(process.env.GEMINI_ARCHITECT_MODEL, DEFAULT_ARCHITECT_MODEL),
    port: PORT,
  });
});

app.post('/api/config/apikey', (req, res) => {
  const key = typeof req.body?.apiKey === 'string' ? req.body.apiKey.trim() : '';
  runtimeApiKey = key || undefined;
  res.json({
    ok: true,
    hasApiKey: Boolean(runtimeApiKey),
  });
});

app.get('/api/projects', async (_req, res) => {
  try {
    await ensureBuiltInProjects();
    const entries = await fs.readdir(PROJECTS_ROOT, { withFileTypes: true });
    const projects: Array<{
      id: string;
      title: string;
      sceneCount: number;
      template: ProjectSpec['world']['template'];
    }> = [];
    for (const entry of entries) {
      if (!entry.isDirectory() || entry.name.startsWith('_')) continue;
      try {
        const proj = await loadProject(entry.name);
        projects.push({
          id: proj.id,
          title: proj.meta.title,
          sceneCount: proj.scenes.length,
          template: proj.world.template,
        });
      } catch {
        // Ignore folders without project.json
      }
    }
    res.json({ projects });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

app.post('/api/projects/generate', async (req, res) => {
  try {
    if (!runtimeApiKey) {
      res.status(400).json({
        error:
          'Configure sua GEMINI_API_KEY (no .env ou na barra superior) para gerar novos vídeos completos com IA.',
      });
      return;
    }

    const body = req.body as GenerateProjectRequest;
    if (!body?.topic || !body.topic.trim()) {
      res.status(400).json({ error: 'Informe um tema para o vídeo.' });
      return;
    }

    const apiKey = runtimeApiKey;
    const job = startMultiStageGenerationJob({
      apiKey,
      request: {
        topic: body.topic.trim(),
        sceneCount: body.sceneCount,
        targetDurationSec: body.targetDurationSec,
        narrativeFormat: body.narrativeFormat,
        tone: body.tone,
        theme: body.theme,
        voiceName: body.voiceName,
        autoTts: Boolean(body.autoTts),
        enableVisionQa: body.enableVisionQa !== false,
      },
      onSaveProject: saveProject,
      onGenerateTtsAll: async (project) => {
        for (let i = 0; i < project.scenes.length; i++) {
          const audio = await generateSceneTts({
            projectDir: getProjectDir(project.id),
            projectId: project.id,
            scene: project.scenes[i],
            voice: project.meta.voice,
            fps: project.meta.fps,
            apiKey,
          });
          project.scenes[i] = { ...project.scenes[i], audio };
        }
        return project;
      },
    });

    res.json({ ok: true, job });
  } catch (err) {
    console.error('[API] Generate project error:', err);
    res.status(500).json({ error: (err as Error).message });
  }
});

app.post('/api/projects/generate/:jobId/resume', async (req, res) => {
  try {
    if (!runtimeApiKey) {
      res.status(400).json({
        error: 'Configure sua GEMINI_API_KEY antes de retomar a geração.',
      });
      return;
    }
    const apiKey = runtimeApiKey;
    const job = await resumeMultiStageGenerationJob({
      apiKey,
      jobId: req.params.jobId,
      onSaveProject: async (project) => {
        await saveProject(project);
      },
      onGenerateTtsAll: async (project) => {
        const projectDir = getProjectDir(project.id);
        for (let i = 0; i < project.scenes.length; i++) {
          const audio = await generateSceneTts({
            projectDir,
            projectId: project.id,
            scene: project.scenes[i],
            voice: project.meta.voice,
            fps: project.meta.fps,
            apiKey,
          });
          project.scenes[i] = { ...project.scenes[i], audio };
        }
        return project;
      },
    });
    res.json({ ok: true, job });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.get('/api/generation-jobs/:jobId', (req, res) => {
  const job = getGenerationJob(req.params.jobId);
  if (!job) {
    res.status(404).json({ error: 'Job de geração não encontrado.' });
    return;
  }
  res.json({ job });
});

app.delete('/api/projects/:id', async (req, res) => {
  try {
    const id = req.params.id;
    if (id === DEFAULT_PLUMBING_PROJECT.id || id === MOKA_PRESET_PROJECT.id) {
      res.status(400).json({ error: 'Projetos modelo padrão não podem ser removidos.' });
      return;
    }
    const dir = getProjectDir(id);
    await fs.rm(dir, { recursive: true, force: true });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

app.get('/api/projects/:id', async (req, res) => {
  try {
    const project = await loadProject(req.params.id);
    res.json({ project });
  } catch (err) {
    res.status(404).json({ error: (err as Error).message });
  }
});

app.put('/api/projects/:id', async (req, res) => {
  try {
    const project = req.body?.project as ProjectSpec | undefined;
    if (!project || project.id !== req.params.id) {
      res.status(400).json({ error: 'Payload de projeto inválido.' });
      return;
    }
    await saveProject(project);
    res.json({ ok: true, project });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

app.post('/api/projects/:id/reset', async (req, res) => {
  try {
    if (req.params.id === DEFAULT_PLUMBING_PROJECT.id) {
      await saveProject(DEFAULT_PLUMBING_PROJECT);
      res.json({ ok: true, project: DEFAULT_PLUMBING_PROJECT });
      return;
    }
    if (req.params.id === MOKA_PRESET_PROJECT.id) {
      await saveProject(MOKA_PRESET_PROJECT);
      res.json({ ok: true, project: MOKA_PRESET_PROJECT });
      return;
    }
    res.status(400).json({ error: 'Reset disponível apenas para projetos modelo padrão.' });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

app.post('/api/projects/:id/ai-refine-world', async (req, res) => {
  try {
    if (!runtimeApiKey) {
      res.status(400).json({
        error: 'Configure sua GEMINI_API_KEY para refinar o cenário com IA.',
      });
      return;
    }
    const instruction = typeof req.body?.instruction === 'string' ? req.body.instruction.trim() : '';
    if (!instruction) {
      res.status(400).json({ error: 'Descreva o ajuste visual desejado para o cenário.' });
      return;
    }
    const project = await loadProject(req.params.id);
    const updatedWorld = await refineDeclarativeWorldWithAi({
      apiKey: runtimeApiKey,
      project,
      instruction,
    });
    project.world = {
      ...project.world,
      declarative: updatedWorld,
    };
    lintAndAutoFixProject(project);
    await saveProject(project);
    res.json({ ok: true, project });
  } catch (err) {
    console.error('[API] AI refine world error:', err);
    res.status(500).json({ error: (err as Error).message });
  }
});

app.post('/api/projects/:id/run-visual-qa', async (req, res) => {
  try {
    if (!runtimeApiKey) {
      res.status(400).json({
        error: 'Configure sua GEMINI_API_KEY para acionar o Agente de QA Visual.',
      });
      return;
    }
    const project = await loadProject(req.params.id);
    const lintWarnings = lintAndAutoFixProject(project);
    const ai = new GoogleGenAI({ apiKey: runtimeApiKey });
    const qa = await runVisualQaPass({
      ai,
      project,
      round: 1,
      maxRounds: 1,
      lintWarnings,
    });
    await saveProject(qa.project);
    res.json({
      ok: true,
      project: qa.project,
      score: qa.score,
      summary: qa.summary,
      issues: qa.issues,
      appliedPatchCount: qa.appliedPatchCount,
    });
  } catch (err) {
    console.error('[API] Run Visual QA error:', err);
    res.status(500).json({ error: (err as Error).message });
  }
});

app.post('/api/projects/:id/rechoreograph', async (req, res) => {
  try {
    if (!runtimeApiKey) {
      res.status(400).json({
        error: 'Configure sua GEMINI_API_KEY para acionar o Diretor de Câmera & Beats.',
      });
      return;
    }
    const project = await loadProject(req.params.id);
    const updated = await rechoreographProject({
      apiKey: runtimeApiKey,
      project,
    });
    lintAndAutoFixProject(updated);
    await saveProject(updated);
    res.json({ ok: true, project: updated });
  } catch (err) {
    console.error('[API] Rechoreograph error:', err);
    res.status(500).json({ error: (err as Error).message });
  }
});

app.post('/api/projects/:id/scenes/:sceneId/tts', async (req, res) => {
  try {
    const project = await loadProject(req.params.id);
    const sceneIdx = project.scenes.findIndex((s) => s.id === req.params.sceneId);
    if (sceneIdx === -1) {
      res.status(404).json({ error: 'Cena não encontrada.' });
      return;
    }

    // Allow passing edited narration/voice directly before generating
    if (typeof req.body?.narration === 'string') {
      project.scenes[sceneIdx].narration = req.body.narration;
    }
    if (typeof req.body?.voiceStyle === 'string') {
      project.scenes[sceneIdx].voiceStyle = req.body.voiceStyle;
    }
    if (req.body?.voice) {
      project.meta.voice = { ...project.meta.voice, ...req.body.voice };
    }

    const audio = await generateSceneTts({
      projectDir: getProjectDir(project.id),
      projectId: project.id,
      scene: project.scenes[sceneIdx],
      voice: project.meta.voice,
      fps: project.meta.fps,
      apiKey: runtimeApiKey,
      forceRegenerate: Boolean(req.body?.force),
      offlineOnly: Boolean(req.body?.offlineOnly),
    });

    project.scenes[sceneIdx] = {
      ...project.scenes[sceneIdx],
      audio,
    };

    await saveProject(project);
    res.json({ ok: true, scene: project.scenes[sceneIdx], project });
  } catch (err) {
    console.error('[API] Scene TTS error:', err);
    res.status(500).json({ error: (err as Error).message });
  }
});

app.post('/api/projects/:id/tts-all', async (req, res) => {
  try {
    const project = await loadProject(req.params.id);
    const force = Boolean(req.body?.force);
    const offlineOnly = Boolean(req.body?.offlineOnly);

    for (let i = 0; i < project.scenes.length; i++) {
      const audio = await generateSceneTts({
        projectDir: getProjectDir(project.id),
        projectId: project.id,
        scene: project.scenes[i],
        voice: project.meta.voice,
        fps: project.meta.fps,
        apiKey: runtimeApiKey,
        forceRegenerate: force,
        offlineOnly,
      });
      project.scenes[i] = { ...project.scenes[i], audio };
    }

    await saveProject(project);
    res.json({ ok: true, project });
  } catch (err) {
    console.error('[API] All TTS error:', err);
    res.status(500).json({ error: (err as Error).message });
  }
});

app.post('/api/projects/:id/ai-refine', async (req, res) => {
  try {
    if (!runtimeApiKey) {
      res.status(400).json({
        error: 'Configure sua GEMINI_API_KEY (no .env ou na barra superior) para usar o Diretor IA.',
      });
      return;
    }
    const { sceneId, instruction } = req.body as { sceneId?: string; instruction?: string };
    if (!sceneId || !instruction?.trim()) {
      res.status(400).json({ error: 'Informe sceneId e instruction.' });
      return;
    }

    const project = await loadProject(req.params.id);
    const updatedScene = await refineSceneWithAi({
      apiKey: runtimeApiKey,
      project,
      sceneId,
      instruction: instruction.trim(),
    });

    project.scenes = project.scenes.map((s) => (s.id === sceneId ? updatedScene : s));
    await saveProject(project);
    res.json({ ok: true, scene: updatedScene, project });
  } catch (err) {
    console.error('[API] AI refine error:', err);
    res.status(500).json({ error: (err as Error).message });
  }
});

app.post('/api/projects/:id/export', async (req, res) => {
  try {
    const project = await loadProject(req.params.id);
    const mediaBaseUrl = `http://127.0.0.1:${PORT}`;
    const job = startFullHdExportJob({
      project,
      projectDir: getProjectDir(project.id),
      mediaBaseUrl,
    });
    res.json({ ok: true, job });
  } catch (err) {
    console.error('[API] Export error:', err);
    res.status(500).json({ error: (err as Error).message });
  }
});

app.get('/api/exports', (req, res) => {
  const projectId = typeof req.query.projectId === 'string' ? req.query.projectId : undefined;
  res.json({ jobs: listExportJobs(projectId) });
});

app.get('/api/exports/:jobId', (req, res) => {
  const job = getExportJob(req.params.jobId);
  if (!job) {
    res.status(404).json({ error: 'Job de exportação não encontrado.' });
    return;
  }
  res.json({ job });
});

app.listen(PORT, '127.0.0.1', async () => {
  await ensureBuiltInProjects();
  await ensureAudioLibrary(PROJECTS_ROOT);
  console.log(`\n🎨 RabiscoLab API rodando em http://127.0.0.1:${PORT}`);
  console.log(
    runtimeApiKey
      ? '✅ GEMINI_API_KEY detectada (Gemini Studio TTS & Diretor IA ativos)'
      : 'ℹ️ GEMINI_API_KEY não definida — usando modo Preview Offline até você configurar a chave no .env ou na interface.'
  );
});
