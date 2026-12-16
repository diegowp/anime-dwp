import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { bundle } from '@remotion/bundler';
import { renderFrames, renderMedia, renderStill, selectComposition } from '@remotion/renderer';
import { computeSfxCues, computeTimeline } from '../shared/timeline';
import type { ExportJobStatus, ProjectSpec } from '../shared/types';
import { ensureAudioLibrary, getAudioLibraryDir } from './soundEngine';

const execFileAsync = promisify(execFile);

const jobs = new Map<string, ExportJobStatus>();
let cachedServeUrl: string | null = null;
let bundlePromise: Promise<string> | null = null;
let bundledCompositorOk: boolean | null = null;

async function canUseBundledCompositor(): Promise<boolean> {
  if (bundledCompositorOk !== null) return bundledCompositorOk;
  if (process.platform !== 'win32') {
    bundledCompositorOk = true;
    return true;
  }
  const bundledFfmpeg = path.resolve(
    process.cwd(),
    'node_modules',
    '@remotion',
    'compositor-win32-x64-msvc',
    'ffmpeg.exe'
  );
  try {
    await execFileAsync(bundledFfmpeg, ['-version'], { timeout: 5000 });
    bundledCompositorOk = true;
  } catch {
    bundledCompositorOk = false;
  }
  return bundledCompositorOk;
}

async function ensureRemotionBundle(): Promise<string> {
  if (cachedServeUrl) return cachedServeUrl;
  if (bundlePromise) return bundlePromise;

  const entryPoint = path.resolve(process.cwd(), 'src', 'video', 'index.ts');
  bundlePromise = bundle({
    entryPoint,
    webpackOverride: (config) => config,
  })
    .then((serveUrl) => {
      cachedServeUrl = serveUrl;
      return serveUrl;
    })
    .catch((err) => {
      bundlePromise = null;
      throw err;
    });

  return bundlePromise;
}

export interface RenderedSceneStill {
  sceneId: string;
  sceneIndex: number;
  title: string;
  narration: string;
  frame: number;
  pngBuffer: Buffer;
}

/**
 * Renders 1 lightweight 540x960 preview PNG for each scene (around 68% through the scene
 * so cutaway transitions, highlights, labels, and flows are all visible) for automated
 * Gemini Vision QA inspection.
 */
export async function renderScenePreviewStills(
  project: ProjectSpec
): Promise<RenderedSceneStill[]> {
  const serveUrl = await ensureRemotionBundle();
  const inputProps = {
    project,
    mediaBaseUrl: '',
    muteAudioTracks: true,
  };

  const composition = await selectComposition({
    serveUrl,
    id: 'DidacticVerticalVideo',
    inputProps,
  });

  const timeline = computeTimeline(project);
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'rabiscolab-qa-'));
  const results: RenderedSceneStill[] = [];

  try {
    for (const cs of timeline.scenes) {
      const sampleFrame = Math.min(
        cs.endFrame - 1,
        cs.startFrame + Math.floor(cs.durationFrames * 0.68)
      );
      const outFile = path.join(tmpDir, `${cs.scene.id}.png`);
      await renderStill({
        composition,
        serveUrl,
        frame: sampleFrame,
        output: outFile,
        imageFormat: 'png',
        scale: 0.5, // 540x960: crisp enough for Vision QA, 4x faster to render
        inputProps,
      });
      const pngBuffer = await fs.readFile(outFile);
      results.push({
        sceneId: cs.scene.id,
        sceneIndex: cs.index,
        title: cs.scene.title,
        narration: cs.scene.narration,
        frame: sampleFrame,
        pngBuffer,
      });
    }
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }

  return results;
}

export function getExportJob(jobId: string): ExportJobStatus | undefined {
  return jobs.get(jobId);
}

export function listExportJobs(projectId?: string): ExportJobStatus[] {
  const all = Array.from(jobs.values()).sort((a, b) => b.startedAt - a.startedAt);
  return projectId ? all.filter((j) => j.projectId === projectId) : all;
}

export function startFullHdExportJob(params: {
  project: ProjectSpec;
  projectDir: string;
  mediaBaseUrl: string;
}): ExportJobStatus {
  const { project, projectDir, mediaBaseUrl } = params;
  const id = `exp_${crypto.randomBytes(4).toString('hex')}`;

  const job: ExportJobStatus = {
    id,
    projectId: project.id,
    status: 'queued',
    progress: 0,
    message: 'Preparando exportação Full HD (1080×1920)...',
    startedAt: Date.now(),
  };
  jobs.set(id, job);

  void runExport(job, project, projectDir, mediaBaseUrl);
  return job;
}

/**
 * Fallback encoder using Remotion renderFrames (Chromium Headless Shell) + system FFmpeg.
 * Ensures Full HD 1080x1920 H.264 + AAC export succeeds even if the bundled compositor
 * binary fails on restricted Windows setups.
 */
async function renderWithSystemFfmpeg(params: {
  job: ExportJobStatus;
  project: ProjectSpec;
  projectDir: string;
  serveUrl: string;
  composition: Awaited<ReturnType<typeof selectComposition>>;
  inputProps: Record<string, unknown>;
  outputLocation: string;
}): Promise<void> {
  const { job, project, projectDir, serveUrl, composition, inputProps, outputLocation } = params;
  const framesDir = await fs.mkdtemp(path.join(os.tmpdir(), 'rabiscolab-frames-'));

  try {
    job.message = `Renderizando ${composition.durationInFrames} frames Full HD (motor FFmpeg)...`;
    await renderFrames({
      composition,
      serveUrl,
      outputDir: framesDir,
      imageFormat: 'jpeg',
      jpegQuality: 92,
      concurrency: 4,
      inputProps: { ...inputProps, muteAudioTracks: true },
      onStart: () => {
        job.progress = 0.2;
      },
      onFrameUpdate: (renderedFrames) => {
        const ratio = renderedFrames / Math.max(1, composition.durationInFrames);
        job.progress = Number((0.2 + ratio * 0.65).toFixed(3));
        job.message = `Renderizando quadros Full HD: ${Math.round(ratio * 100)}% (${renderedFrames}/${composition.durationInFrames})`;
      },
    });

    job.progress = 0.88;
    job.message = 'Codificando MP4 Full HD (H.264 + áudio sincronizado)...';

    // Determine zero-padding length used by renderFrames (element-0.jpeg / element-000.jpeg)
    const files = (await fs.readdir(framesDir)).filter((f) => f.endsWith('.jpeg')).sort();
    const firstFile = files[0] || 'element-0.jpeg';
    const digitsMatch = firstFile.match(/element-(\d+)\.jpeg/);
    const padLen = digitsMatch ? digitsMatch[1].length : 1;
    const framePattern = path.join(
      framesDir,
      padLen > 1 ? `element-%0${padLen}d.jpeg` : 'element-%d.jpeg'
    );

    const timeline = computeTimeline(project);
    const totalDurSec = composition.durationInFrames / composition.fps;
    const projectsRoot = path.dirname(projectDir);
    await ensureAudioLibrary(projectsRoot);
    const audioLibDir = getAudioLibraryDir(projectsRoot);

    const audioDesign = {
      bgmTrack: project.meta.audioDesign?.bgmTrack ?? 'curious',
      bgmVolume: project.meta.audioDesign?.bgmVolume ?? 0.16,
      autoDucking: project.meta.audioDesign?.autoDucking ?? true,
      enableSfx: project.meta.audioDesign?.enableSfx ?? true,
      sfxVolume: project.meta.audioDesign?.sfxVolume ?? 0.32,
    };

    const args: string[] = [
      '-y',
      '-framerate',
      String(composition.fps),
      '-i',
      framePattern,
    ];

    let nextInputIdx = 1;
    const filterParts: string[] = [];
    const finalBusTags: string[] = [];

    // 1. Voice narration bus
    const voiceTracks: Array<{ inputIdx: number; delayMs: number }> = [];
    for (const cs of timeline.scenes) {
      const rel = cs.scene.audio?.relativeUrl;
      if (!rel) continue;
      const audioFileName = path.basename(rel.split('?')[0]);
      const localWav = path.join(projectDir, 'audio', audioFileName);
      try {
        await fs.access(localWav);
        args.push('-i', localWav);
        voiceTracks.push({
          inputIdx: nextInputIdx++,
          delayMs: Math.round((cs.startFrame / timeline.fps) * 1000),
        });
      } catch {
        // Skip missing audio files
      }
    }

    const hasVoice = voiceTracks.length > 0;
    const useBgm = audioDesign.bgmTrack !== 'none' && audioDesign.bgmVolume > 0;
    const useSidechainDuck = useBgm && audioDesign.autoDucking && hasVoice;

    if (hasVoice) {
      const vTags: string[] = [];
      voiceTracks.forEach((vt, idx) => {
        const tag = `v${idx}`;
        filterParts.push(
          `[${vt.inputIdx}:a]aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo,adelay=${vt.delayMs}|${vt.delayMs}[${tag}]`
        );
        vTags.push(`[${tag}]`);
      });

      const voiceMixExpr =
        vTags.length === 1
          ? `${vTags[0]}apad=whole_dur=${totalDurSec.toFixed(3)}`
          : `${vTags.join('')}amix=inputs=${vTags.length}:duration=longest:normalize=0,apad=whole_dur=${totalDurSec.toFixed(3)}`;

      if (useSidechainDuck) {
        filterParts.push(`${voiceMixExpr},asplit=2[voice_out][voice_sc]`);
      } else {
        filterParts.push(`${voiceMixExpr}[voice_out]`);
      }
      finalBusTags.push('[voice_out]');
    }

    // 2. Background Music bus (looped + trimmed + fade-out + sidechain ducking under voice)
    if (useBgm) {
      const bgmPath = path.join(audioLibDir, `bgm_${audioDesign.bgmTrack}.wav`);
      try {
        await fs.access(bgmPath);
        args.push('-stream_loop', '-1', '-i', bgmPath);
        const bgmIdx = nextInputIdx++;
        const fadeStart = Math.max(0, totalDurSec - 1.1).toFixed(2);
        filterParts.push(
          `[${bgmIdx}:a]aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo,atrim=0:${totalDurSec.toFixed(3)},asetpts=PTS-STARTPTS,volume=${audioDesign.bgmVolume.toFixed(3)},afade=t=out:st=${fadeStart}:d=1.0[bgm_pre]`
        );
        if (useSidechainDuck) {
          filterParts.push(
            `[bgm_pre][voice_sc]sidechaincompress=threshold=0.025:ratio=4.5:attack=70:release=420:makeup=1[bgm_out]`
          );
          finalBusTags.push('[bgm_out]');
        } else {
          finalBusTags.push('[bgm_pre]');
        }
      } catch {
        // BGM asset unavailable
      }
    }

    // 3. Synchronized SFX bus (pop, pencil, whoosh, chime)
    if (audioDesign.enableSfx && audioDesign.sfxVolume > 0) {
      const cues = computeSfxCues(project, timeline);
      const sfxTags: string[] = [];
      for (let i = 0; i < cues.length; i++) {
        const cue = cues[i];
        const sfxPath = path.join(audioLibDir, `sfx_${cue.kind}.wav`);
        try {
          await fs.access(sfxPath);
          args.push('-i', sfxPath);
          const sfxIdx = nextInputIdx++;
          const delayMs = Math.round((cue.frame / timeline.fps) * 1000);
          const vol = (audioDesign.sfxVolume * (cue.volumeScale ?? 1)).toFixed(3);
          const tag = `s${i}`;
          filterParts.push(
            `[${sfxIdx}:a]aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo,volume=${vol},adelay=${delayMs}|${delayMs}[${tag}]`
          );
          sfxTags.push(`[${tag}]`);
        } catch {
          // Skip missing sfx
        }
      }
      if (sfxTags.length > 0) {
        if (sfxTags.length === 1) {
          filterParts.push(`${sfxTags[0]}anull[sfx_out]`);
        } else {
          filterParts.push(
            `${sfxTags.join('')}amix=inputs=${sfxTags.length}:duration=longest:normalize=0[sfx_out]`
          );
        }
        finalBusTags.push('[sfx_out]');
      }
    }

    // 4. Master audio mix with gentle limiter
    if (finalBusTags.length > 0) {
      if (finalBusTags.length === 1) {
        filterParts.push(`${finalBusTags[0]}alimiter=limit=0.95[aout]`);
      } else {
        filterParts.push(
          `${finalBusTags.join('')}amix=inputs=${finalBusTags.length}:duration=longest:normalize=0,alimiter=limit=0.95[aout]`
        );
      }

      args.push(
        '-filter_complex',
        filterParts.join(';'),
        '-map',
        '0:v',
        '-map',
        '[aout]',
        '-c:a',
        'aac',
        '-b:a',
        '192k'
      );
    } else {
      args.push('-an');
    }

    args.push(
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      '-crf',
      '18',
      '-movflags',
      '+faststart',
      '-t',
      totalDurSec.toFixed(3),
      outputLocation
    );

    await execFileAsync('ffmpeg', args, { maxBuffer: 1024 * 1024 * 16 });
  } finally {
    await fs.rm(framesDir, { recursive: true, force: true }).catch(() => {});
  }
}

async function runExport(
  job: ExportJobStatus,
  project: ProjectSpec,
  projectDir: string,
  mediaBaseUrl: string
): Promise<void> {
  try {
    job.status = 'bundling';
    job.progress = 0.05;
    job.message = 'Compilando motor visual Remotion...';

    const serveUrl = await ensureRemotionBundle();
    const useNative = await canUseBundledCompositor();

    const inputProps = {
      project,
      mediaBaseUrl,
      muteAudioTracks: !useNative,
    };

    job.progress = 0.14;
    job.message = 'Calculando timeline e frames da composição...';

    const composition = await selectComposition({
      serveUrl,
      id: 'DidacticVerticalVideo',
      inputProps,
    });

    const exportsDir = path.join(projectDir, 'exports');
    await fs.mkdir(exportsDir, { recursive: true });

    const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const fileName = `${project.id}_1080x1920_${timestamp}.mp4`;
    const outputLocation = path.join(exportsDir, fileName);

    job.status = 'rendering';
    job.progress = 0.18;
    job.message = `Renderizando ${composition.durationInFrames} frames em 1080×1920 @ ${composition.fps}fps...`;

    if (useNative) {
      await renderMedia({
        composition,
        serveUrl,
        codec: 'h264',
        audioCodec: 'aac',
        pixelFormat: 'yuv420p',
        crf: 18,
        outputLocation,
        inputProps,
        onProgress: ({ progress, renderedFrames, encodedFrames }) => {
          const mapped = 0.18 + progress * 0.8;
          job.progress = Number(Math.min(0.99, mapped).toFixed(3));
          const pct = Math.round(progress * 100);
          job.message = `Renderizando Full HD: ${pct}% (${renderedFrames}/${composition.durationInFrames} frames, codificados: ${encodedFrames})`;
        },
      });
    } else {
      console.log(
        '[Renderer] Using Chromium renderFrames + system FFmpeg encoder for Full HD MP4'
      );
      await renderWithSystemFfmpeg({
        job,
        project,
        projectDir,
        serveUrl,
        composition,
        inputProps,
        outputLocation,
      });
    }

    job.status = 'done';
    job.progress = 1;
    job.message = 'Exportação Full HD (1080×1920 MP4) concluída!';
    job.outputPath = outputLocation;
    job.outputUrl = `/media/${project.id}/exports/${fileName}`;
    job.finishedAt = Date.now();

    // Auto-prune obsolete MP4 exports (keep only the 2 most recent exports per project)
    try {
      const mp4Files = (await fs.readdir(exportsDir))
        .filter((f) => f.endsWith('.mp4'))
        .sort()
        .reverse();
      for (const oldFile of mp4Files.slice(2)) {
        await fs.rm(path.join(exportsDir, oldFile), { force: true });
      }
    } catch {
      // Non-fatal cleanup error
    }
  } catch (err) {
    console.error('[Renderer] Export failed:', err);
    job.status = 'error';
    job.error = err instanceof Error ? err.message : String(err);
    job.message = `Erro na exportação: ${job.error}`;
    job.finishedAt = Date.now();
  }
}
