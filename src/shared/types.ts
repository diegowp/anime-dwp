import type { DeclarativeWorldSpec, SceneAssetInstance } from './worldDsl';

export interface CameraState {
  /** World X focus point (0..1080, 540 = center) */
  x: number;
  /** World Y focus point (0..1920, 960 = center) */
  y: number;
  /** Zoom multiplier (1.0 = full vertical view, 2.2 = close-up) */
  zoom: number;
}

export type ProfessorPose =
  | 'presenting'
  | 'pointing_up'
  | 'pointing_right'
  | 'pointing_left'
  | 'thinking'
  | 'surprised'
  | 'celebrating';

export type ProfessorExpression = 'happy' | 'curious' | 'surprised' | 'proud';

export interface ProfessorState {
  visible: boolean;
  /** Screen-space X coordinate (0..1080) */
  x: number;
  /** Screen-space Y coordinate (0..1920) */
  y: number;
  scale: number;
  pose: ProfessorPose;
  expression: ProfessorExpression;
  flipX?: boolean;
}

/** Flow IDs: plumbing defaults OR any custom flow ID declared in a DeclarativeWorldSpec */
export type FlowId = string;
export type PlumbingFlowId =
  | 'cold_water'
  | 'faucet_stream'
  | 'drain_water'
  | 'sewage_main';

export type BeatAction =
  | 'startFlow'
  | 'highlight'
  | 'showLabel'
  | 'showSmellBlock'
  | 'showQuestionMarks';

export interface SceneBeat {
  id: string;
  /** Trigger when narration reaches a word matching this token (accent-insensitive) */
  atWord?: string;
  /** Fallback or explicit normalized scene progress (0..1) */
  atProgress?: number;
  action: BeatAction;
  target: string;
  label?: string;
}

export interface WordTiming {
  word: string;
  startSec: number;
  endSec: number;
}

export interface SceneAudioMeta {
  /** Relative media path e.g. /media/encanamento-casa/audio/scene_01_abc.wav */
  relativeUrl: string;
  provider: 'gemini-tts' | 'offline-preview';
  voiceName: string;
  textHash: string;
  durationSec: number;
  /** Normalized 0..1 amplitude per video frame for organic lip-sync */
  rmsPerFrame: number[];
  /** Word-level timestamps for karaoke captions and beat triggers */
  words: WordTiming[];
}

/** Ambient lighting of a scene: daylight, night (moon + stars), or night with a soft warm lamp glow */
export type SceneMood = 'day' | 'night' | 'night_lamp';

export type NarrativeFormatId = 'direct-explanation' | 'iterative-refinement';

export type NarrativePhase = 'problem' | 'attempt' | 'why' | 'refinement' | 'solution';

export type SceneOutcome = 'fail' | 'partial' | 'success';

export interface SceneSpec {
  id: string;
  title: string;
  narration: string;
  voiceStyle?: string;
  /** Extra breathing pause after speech ends (seconds) */
  paddingSec?: number;
  camera: CameraState;
  /** 0 = closed exterior facade, 1 = full cutaway wall showing internal plumbing */
  cutawayProgress: number;
  /** Ambient lighting (defaults to 'day'). Smoothly cross-fades between scenes. */
  mood?: SceneMood;
  /** Optional narrative metadata for iterative-refinement storytelling */
  narrativePhase?: NarrativePhase;
  outcome?: SceneOutcome;
  /** Active stateValue per stateGroup for this scene (used by deterministic state resolver) */
  activeStates?: Record<string, string>;
  /** Prefab instances mounted in this scene (when using multi-view Asset Sheets) */
  instances?: SceneAssetInstance[];
  professor: ProfessorState;
  /** Flows already active from the start of this scene */
  activeFlows?: FlowId[];
  /** Labels already visible from the start of this scene */
  visibleLabels?: string[];
  /** Highlights already active from the start of this scene */
  highlights?: string[];
  showSmellBlock?: boolean;
  showQuestionMarks?: boolean;
  beats: SceneBeat[];
  audio?: SceneAudioMeta;
}

export interface VoiceConfig {
  model: string;
  voiceName: string;
  style: string;
}

export type BgmTrackId = 'none' | 'curious' | 'upbeat' | 'calm';

export interface AudioDesignConfig {
  bgmTrack: BgmTrackId;
  /** Base BGM volume when narrator is paused (0..0.4, default 0.18) */
  bgmVolume: number;
  /** Automatically lower BGM while the Professor is speaking */
  autoDucking: boolean;
  /** Play subtle synchronized SFX on cutaway, zoom insets, highlights, and flows */
  enableSfx: boolean;
  /** SFX volume multiplier (0..0.6, default 0.34) */
  sfxVolume: number;
}

export interface ProjectMeta {
  title: string;
  topic: string;
  fps: number;
  width: number;
  height: number;
  voice: VoiceConfig;
  audioDesign?: AudioDesignConfig;
  narrativeFormat?: NarrativeFormatId;
  targetDurationSec?: number;
}

export type PaperThemeId =
  | 'paper-warm'
  | 'blueprint-light'
  | 'mint-studio'
  | 'craft-peach';

export type CaptionStyleId = 'notebook-pill' | 'bold-shorts' | 'minimal-dark';

export interface WorldSpec {
  template: 'plumbing-house' | 'declarative-dsl';
  theme: PaperThemeId;
  captionStyle?: CaptionStyleId;
  badgeText?: string;
  /** Present when template === 'declarative-dsl' (AI-generated or custom worlds) */
  declarative?: DeclarativeWorldSpec;
}

export interface ProjectSpec {
  id: string;
  meta: ProjectMeta;
  world: WorldSpec;
  scenes: SceneSpec[];
}

export interface ComputedScene {
  scene: SceneSpec;
  index: number;
  startFrame: number;
  durationFrames: number;
  endFrame: number;
  audioDurationSec: number;
  totalDurationSec: number;
  effectiveWords: WordTiming[];
}

export interface ComputedTimeline {
  fps: number;
  totalDurationFrames: number;
  totalDurationSec: number;
  scenes: ComputedScene[];
}

export interface ExportJobStatus {
  id: string;
  projectId: string;
  status: 'queued' | 'bundling' | 'rendering' | 'done' | 'error';
  progress: number;
  message: string;
  outputUrl?: string;
  outputPath?: string;
  error?: string;
  startedAt: number;
  finishedAt?: number;
}

export interface GenerationJobStatus {
  id: string;
  topic: string;
  status: 'queued' | 'running' | 'done' | 'error';
  stageIndex: number;
  totalStages: number;
  progress: number;
  message: string;
  logs: string[];
  qaScore?: number;
  qaRounds?: number;
  canResume?: boolean;
  failedStage?: number;
  projectId?: string;
  project?: ProjectSpec;
  error?: string;
  startedAt: number;
  finishedAt?: number;
}
