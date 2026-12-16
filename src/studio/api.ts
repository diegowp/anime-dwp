import type {
  ExportJobStatus,
  GenerationJobStatus,
  NarrativeFormatId,
  PaperThemeId,
  ProjectSpec,
  SceneSpec,
} from '../shared/types';

export interface HealthStatus {
  ok: boolean;
  hasApiKey: boolean;
  ttsModel: string;
  directorModel: string;
  port: number;
}

async function handleJson<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `HTTP ${res.status}`);
  }
  return data as T;
}

export async function fetchHealth(): Promise<HealthStatus> {
  return handleJson(await fetch('/api/health'));
}

export async function setSessionApiKey(apiKey: string): Promise<{ ok: boolean; hasApiKey: boolean }> {
  return handleJson(
    await fetch('/api/config/apikey', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ apiKey }),
    })
  );
}

export interface ProjectSummary {
  id: string;
  title: string;
  sceneCount: number;
  template: ProjectSpec['world']['template'];
}

export async function fetchProjectsList(): Promise<ProjectSummary[]> {
  const data = await handleJson<{ projects: ProjectSummary[] }>(
    await fetch('/api/projects')
  );
  return data.projects;
}

export async function startProjectGenerationApi(params: {
  topic: string;
  sceneCount?: number;
  targetDurationSec?: number;
  narrativeFormat?: NarrativeFormatId;
  tone: string;
  theme: PaperThemeId;
  voiceName: string;
  autoTts: boolean;
  enableVisionQa?: boolean;
}): Promise<GenerationJobStatus> {
  const data = await handleJson<{ job: GenerationJobStatus }>(
    await fetch('/api/projects/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    })
  );
  return data.job;
}

export async function resumeProjectGenerationApi(jobId: string): Promise<GenerationJobStatus> {
  const data = await handleJson<{ job: GenerationJobStatus }>(
    await fetch(`/api/projects/generate/${encodeURIComponent(jobId)}/resume`, {
      method: 'POST',
    })
  );
  return data.job;
}

export async function fetchGenerationJobApi(jobId: string): Promise<GenerationJobStatus> {
  const data = await handleJson<{ job: GenerationJobStatus }>(
    await fetch(`/api/generation-jobs/${encodeURIComponent(jobId)}`)
  );
  return data.job;
}

export async function refineWorldAiApi(
  projectId: string,
  instruction: string
): Promise<ProjectSpec> {
  const data = await handleJson<{ project: ProjectSpec }>(
    await fetch(`/api/projects/${encodeURIComponent(projectId)}/ai-refine-world`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ instruction }),
    })
  );
  return data.project;
}

export async function runVisualQaApi(projectId: string): Promise<{
  project: ProjectSpec;
  score: number;
  summary: string;
  issues: string[];
  appliedPatchCount: number;
}> {
  return handleJson(
    await fetch(`/api/projects/${encodeURIComponent(projectId)}/run-visual-qa`, {
      method: 'POST',
    })
  );
}

export async function rechoreographApi(projectId: string): Promise<ProjectSpec> {
  const data = await handleJson<{ project: ProjectSpec }>(
    await fetch(`/api/projects/${encodeURIComponent(projectId)}/rechoreograph`, {
      method: 'POST',
    })
  );
  return data.project;
}

export async function deleteProjectApi(projectId: string): Promise<void> {
  await handleJson(
    await fetch(`/api/projects/${encodeURIComponent(projectId)}`, {
      method: 'DELETE',
    })
  );
}

export async function fetchProject(projectId: string): Promise<ProjectSpec> {
  const data = await handleJson<{ project: ProjectSpec }>(
    await fetch(`/api/projects/${encodeURIComponent(projectId)}`)
  );
  return data.project;
}

export async function saveProject(project: ProjectSpec): Promise<ProjectSpec> {
  const data = await handleJson<{ project: ProjectSpec }>(
    await fetch(`/api/projects/${encodeURIComponent(project.id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ project }),
    })
  );
  return data.project;
}

export async function resetProject(projectId: string): Promise<ProjectSpec> {
  const data = await handleJson<{ project: ProjectSpec }>(
    await fetch(`/api/projects/${encodeURIComponent(projectId)}/reset`, {
      method: 'POST',
    })
  );
  return data.project;
}

export async function generateSceneTtsApi(params: {
  projectId: string;
  sceneId: string;
  narration: string;
  voiceStyle?: string;
  voice?: ProjectSpec['meta']['voice'];
  force?: boolean;
  offlineOnly?: boolean;
}): Promise<{ scene: SceneSpec; project: ProjectSpec }> {
  return handleJson(
    await fetch(
      `/api/projects/${encodeURIComponent(params.projectId)}/scenes/${encodeURIComponent(params.sceneId)}/tts`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          narration: params.narration,
          voiceStyle: params.voiceStyle,
          voice: params.voice,
          force: params.force,
          offlineOnly: params.offlineOnly,
        }),
      }
    )
  );
}

export async function generateAllTtsApi(
  projectId: string,
  options?: { force?: boolean; offlineOnly?: boolean }
): Promise<ProjectSpec> {
  const data = await handleJson<{ project: ProjectSpec }>(
    await fetch(`/api/projects/${encodeURIComponent(projectId)}/tts-all`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(options ?? {}),
    })
  );
  return data.project;
}

export async function refineSceneAiApi(
  projectId: string,
  sceneId: string,
  instruction: string
): Promise<{ scene: SceneSpec; project: ProjectSpec }> {
  return handleJson(
    await fetch(`/api/projects/${encodeURIComponent(projectId)}/ai-refine`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sceneId, instruction }),
    })
  );
}

export async function startExportApi(projectId: string): Promise<ExportJobStatus> {
  const data = await handleJson<{ job: ExportJobStatus }>(
    await fetch(`/api/projects/${encodeURIComponent(projectId)}/export`, {
      method: 'POST',
    })
  );
  return data.job;
}

export async function fetchExportStatusApi(jobId: string): Promise<ExportJobStatus> {
  const data = await handleJson<{ job: ExportJobStatus }>(
    await fetch(`/api/exports/${encodeURIComponent(jobId)}`)
  );
  return data.job;
}
