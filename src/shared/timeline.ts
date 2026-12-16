import type {
  ComputedScene,
  ComputedTimeline,
  ProjectSpec,
  SceneBeat,
  WordTiming,
} from './types';

export function normalizeWord(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

export function tokenizeNarration(narration: string): string[] {
  return narration
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 0);
}

/**
 * Estimates natural Portuguese narration duration based on character/word cadence
 * when TTS audio has not yet been generated.
 */
export function estimateNarrationDurationSec(narration: string): number {
  const words = tokenizeNarration(narration);
  if (words.length === 0) return 3.0;
  const punctuationPauses = (narration.match(/[.,!?;:]/g) || []).length * 0.16;
  const baseTime = words.length / 2.55;
  return Math.max(2.6, Number((baseTime + punctuationPauses).toFixed(2)));
}

/**
 * Generates smooth proportional word timings as a fallback before audio alignment.
 * Weights longer words and punctuation slightly more for natural rhythm.
 */
export function buildFallbackWordTimings(
  narration: string,
  durationSec: number,
  leadInSec = 0.12
): WordTiming[] {
  const words = tokenizeNarration(narration);
  if (words.length === 0) return [];

  const weights = words.map((w) => {
    const cleanLen = Math.max(2, normalizeWord(w).length);
    const hasHardPause = /[.!?]$/.test(w) ? 3.2 : /[,;:]$/.test(w) ? 1.8 : 0;
    return cleanLen + 1.5 + hasHardPause;
  });

  const totalWeight = weights.reduce((acc, val) => acc + val, 0);
  const usableDuration = Math.max(0.5, durationSec - leadInSec - 0.12);

  let cursor = leadInSec;
  return words.map((word, idx) => {
    const slice = (weights[idx] / totalWeight) * usableDuration;
    const startSec = Number(cursor.toFixed(3));
    const endSec = Number((cursor + slice).toFixed(3));
    cursor += slice;
    return { word, startSec, endSec };
  });
}

export function computeTimeline(project: ProjectSpec): ComputedTimeline {
  const fps = project.meta.fps || 30;
  let cursorFrame = 0;

  const computedScenes: ComputedScene[] = project.scenes.map((scene, index) => {
    const paddingSec = scene.paddingSec ?? 0.45;
    const audioDurationSec =
      scene.audio && scene.audio.durationSec > 0
        ? scene.audio.durationSec
        : estimateNarrationDurationSec(scene.narration);

    const totalDurationSec = audioDurationSec + paddingSec;
    const durationFrames = Math.max(
      Math.round(fps * 1.5),
      Math.ceil(totalDurationSec * fps)
    );

    const effectiveWords =
      scene.audio?.words && scene.audio.words.length > 0
        ? scene.audio.words
        : buildFallbackWordTimings(scene.narration, audioDurationSec);

    const startFrame = cursorFrame;
    const endFrame = startFrame + durationFrames;
    cursorFrame = endFrame;

    return {
      scene,
      index,
      startFrame,
      durationFrames,
      endFrame,
      audioDurationSec,
      totalDurationSec,
      effectiveWords,
    };
  });

  const totalDurationFrames = Math.max(fps * 3, cursorFrame);

  return {
    fps,
    totalDurationFrames,
    totalDurationSec: totalDurationFrames / fps,
    scenes: computedScenes,
  };
}

export interface ActiveSceneFrame {
  computed: ComputedScene;
  prevComputed: ComputedScene | null;
  localFrame: number;
  localSec: number;
  localProgress: number;
}

export function getSceneAtFrame(
  timeline: ComputedTimeline,
  frame: number
): ActiveSceneFrame {
  const clamped = Math.max(0, Math.min(frame, timeline.totalDurationFrames - 1));
  for (let i = 0; i < timeline.scenes.length; i++) {
    const cs = timeline.scenes[i];
    if (clamped < cs.endFrame || i === timeline.scenes.length - 1) {
      const localFrame = Math.max(0, clamped - cs.startFrame);
      const localSec = localFrame / timeline.fps;
      const localProgress = Math.min(1, localFrame / Math.max(1, cs.durationFrames - 1));
      return {
        computed: cs,
        prevComputed: i > 0 ? timeline.scenes[i - 1] : null,
        localFrame,
        localSec,
        localProgress,
      };
    }
  }

  const first = timeline.scenes[0];
  return {
    computed: first,
    prevComputed: null,
    localFrame: 0,
    localSec: 0,
    localProgress: 0,
  };
}

export function resolveBeatStartSec(
  beat: SceneBeat,
  computed: ComputedScene
): number {
  if (beat.atWord) {
    const targetNorm = normalizeWord(beat.atWord);
    const match = computed.effectiveWords.find((w) =>
      normalizeWord(w.word).includes(targetNorm)
    );
    if (match) {
      return match.startSec;
    }
  }
  const progress = beat.atProgress ?? 0.25;
  return progress * computed.audioDurationSec;
}

export function getBeatState(
  beat: SceneBeat,
  computed: ComputedScene,
  localSec: number
): { active: boolean; elapsedSec: number } {
  const triggerSec = resolveBeatStartSec(beat, computed);
  if (localSec < triggerSec) {
    return { active: false, elapsedSec: 0 };
  }
  return { active: true, elapsedSec: localSec - triggerSec };
}

export type SfxKind = 'pop' | 'pencil' | 'whoosh' | 'chime';

export interface SfxCue {
  id: string;
  kind: SfxKind;
  frame: number;
  volumeScale?: number;
}

/**
 * Derives a clean, tasteful schedule of synchronized SFX cues directly from the
 * project's scenes, cutaway transitions, zoomInsets, and word-synced beats.
 */
export function computeSfxCues(
  project: ProjectSpec,
  timeline: ComputedTimeline
): SfxCue[] {
  const cues: SfxCue[] = [];
  const usedFrames = new Set<number>();

  const pushCue = (id: string, kind: SfxKind, frame: number, volumeScale = 1) => {
    const safeFrame = Math.max(2, Math.min(timeline.totalDurationFrames - 6, Math.round(frame)));
    // Avoid stacking two identical SFX within 8 frames (~260ms)
    const bucket = Math.floor(safeFrame / 8);
    const key = bucket * 10 + (kind === 'pop' ? 1 : kind === 'pencil' ? 2 : kind === 'whoosh' ? 3 : 4);
    if (usedFrames.has(key)) return;
    usedFrames.add(key);
    cues.push({ id, kind, frame: safeFrame, volumeScale });
  };

  const declElements = project.world.declarative?.elements ?? [];

  for (let i = 0; i < timeline.scenes.length; i++) {
    const cs = timeline.scenes[i];
    const prev = i > 0 ? timeline.scenes[i - 1] : null;

    // 1. Cutaway opening or closing -> subtle pencil/paper sketch cue
    if (prev && Math.abs(cs.scene.cutawayProgress - prev.scene.cutawayProgress) >= 0.5) {
      pushCue(`cut_${cs.scene.id}`, 'pencil', cs.startFrame + 6, 0.95);
    }

    // 2. Magnifying lens (zoomInset) appearing in this scene -> soft pencil/pop
    const hasInsetInScene = declElements.some(
      (el) =>
        el.kind === 'zoomInset' &&
        el.visibleInScenes &&
        el.visibleInScenes.includes(cs.scene.id) &&
        (!prev || !el.visibleInScenes.includes(prev.scene.id))
    );
    if (hasInsetInScene) {
      pushCue(`inset_${cs.scene.id}`, 'pencil', cs.startFrame + 8, 0.85);
    }

    // 3. Word-synced beats -> whoosh for flows, pop for highlights/labels/questions
    for (const beat of cs.scene.beats ?? []) {
      const triggerSec = resolveBeatStartSec(beat, cs);
      const triggerFrame = cs.startFrame + Math.round(triggerSec * timeline.fps);
      if (beat.action === 'startFlow') {
        pushCue(`beat_${cs.scene.id}_${beat.id}`, 'whoosh', triggerFrame, 0.9);
      } else {
        pushCue(`beat_${cs.scene.id}_${beat.id}`, 'pop', triggerFrame, 0.85);
      }
    }

    // 4. Celebration finale chime on final scene
    if (i === timeline.scenes.length - 1 && cs.scene.professor.pose === 'celebrating') {
      pushCue(`finale_${cs.scene.id}`, 'chime', cs.startFrame + 10, 0.85);
    }
  }

  return cues.sort((a, b) => a.frame - b.frame);
}

/**
 * Computes smoothed 0..1 ducking envelope at any global frame:
 * returns ~1.0 while narrator is speaking (duck BGM), ~0.0 during pauses (let BGM swell).
 */
export function getSpeechActivityAtFrame(
  timeline: ComputedTimeline,
  globalFrame: number
): number {
  const active = getSceneAtFrame(timeline, globalFrame);
  const { computed, localFrame } = active;
  const rms = computed.scene.audio?.rmsPerFrame;

  if (rms && rms.length > 0) {
    // Smooth over a 16-frame lookahead/release window for silky ducking transitions
    let maxVal = 0;
    const start = Math.max(0, localFrame - 10);
    const end = Math.min(rms.length - 1, localFrame + 6);
    for (let f = start; f <= end; f++) {
      if (rms[f] > maxVal) maxVal = rms[f];
    }
    return Math.min(1, maxVal * 2.2);
  }

  const localSec = localFrame / timeline.fps;
  const speaking = computed.effectiveWords.some(
    (w) => localSec >= w.startSec - 0.15 && localSec <= w.endSec + 0.2
  );
  return speaking ? 0.85 : 0;
}

/**
 * Computes organic 0..1 mouth openness for the Professor character.
 * Uses real RMS audio energy when available, or syllable-paced modulation otherwise.
 */
export function getMouthOpenness(
  computed: ComputedScene,
  localFrame: number,
  fps: number
): number {
  const rms = computed.scene.audio?.rmsPerFrame;
  if (rms && rms.length > 0) {
    if (localFrame < rms.length) {
      const prev = rms[Math.max(0, localFrame - 1)] ?? 0;
      const curr = rms[localFrame] ?? 0;
      const next = rms[Math.min(rms.length - 1, localFrame + 1)] ?? 0;
      return Math.min(1, Math.max(0, (prev * 0.25 + curr * 0.5 + next * 0.25)));
    }
    return 0;
  }

  const localSec = localFrame / fps;
  const activeWord = computed.effectiveWords.find(
    (w) => localSec >= w.startSec && localSec <= w.endSec
  );
  if (!activeWord) return 0;

  const wave = Math.abs(Math.sin(localSec * 19.5)) * 0.65 + 0.25;
  return Math.min(1, wave);
}
