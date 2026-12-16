export type WorldLayer =
  | 'background'
  | 'interior'
  | 'mechanics'
  | 'exterior'
  | 'foreground';

export type ElementMotion = 'none' | 'bob' | 'flap' | 'pulse' | 'sway';

interface BaseElement {
  id: string;
  layer: WorldLayer;
  opacity?: number;
  /** Optional flowId that makes this element appear/animate only when active */
  onlyWhenFlow?: string;
  /** Optional scene IDs where this element is visible (e.g. ["scene_02"]). Omit to show in all scenes. */
  visibleInScenes?: string[];
  /** Optional state group + value for mutually-exclusive variants across scenes (resolved deterministically) */
  stateGroup?: string;
  stateValue?: string;
  /** Subtle continuous hand-drawn animation */
  motion?: ElementMotion;
  /** Pivot coordinates for flap/pulse/sway animations */
  pivotX?: number;
  pivotY?: number;
}

export interface DslRectElement extends BaseElement {
  kind: 'rect';
  x: number;
  y: number;
  w: number;
  h: number;
  rx?: number;
  fill?: string;
  /** Pass "none" for soft borderless fills (skies, backdrops, shadows) */
  stroke?: string;
  strokeWidth?: number;
  hatch?: boolean;
}

export interface DslCircleElement extends BaseElement {
  kind: 'circle';
  cx: number;
  cy: number;
  r: number;
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
  hatch?: boolean;
}

export interface DslEllipseElement extends BaseElement {
  kind: 'ellipse';
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
  rotation?: number;
}

export interface DslPolygonElement extends BaseElement {
  kind: 'polygon';
  points: [number, number][];
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
  hatch?: boolean;
}

export interface DslLineElement extends BaseElement {
  kind: 'line';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  stroke?: string;
  strokeWidth?: number;
  dashed?: boolean;
}

export interface DslPathElement extends BaseElement {
  kind: 'path';
  d: string;
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
}

/**
 * Animated pipe, cable, channel, or blood vessel connecting sequential waypoints.
 * When `flowId` is active in the scene, animated pulses glide along the exact geometry.
 */
export interface DslPipeElement extends BaseElement {
  kind: 'pipe';
  points: [number, number][];
  width?: number;
  pipeColor: string;
  flowId?: string;
  flowColor?: string;
  flowSpeed?: number;
  dashStyle?: 'drops' | 'dashes' | 'sparks';
}

/**
 * Animated curved streamline (airfoil airflow, thermal convection, magnetic field, blood curve).
 * Automatically draws a directional arrowhead tangent to the end of the SVG curve `d`.
 */
export interface DslCurveFlowElement extends BaseElement {
  kind: 'curveFlow';
  /** SVG path string (e.g. "M 820 560 Q 580 470 340 560") flowing from start -> end */
  d: string;
  color: string;
  width?: number;
  flowId?: string;
  speed?: number;
  showArrowHead?: boolean;
  label?: string;
  labelX?: number;
  labelY?: number;
}

/**
 * Animated sloshing liquid reservoir (water tank, coffee chamber, boiler, etc.).
 */
export interface DslLiquidElement extends BaseElement {
  kind: 'liquid';
  x: number;
  y: number;
  w: number;
  h: number;
  rx?: number;
  /** 0.1..1.0 fill height inside container */
  fillLevel: number;
  color: string;
  waveColor?: string;
  /** When this flowId is active, gentle rising bubbles animate inside the liquid */
  bubbleFlowId?: string;
}

/**
 * Animated rotating gear, turbine, rotor, or fan.
 */
export interface DslGearElement extends BaseElement {
  kind: 'gear';
  cx: number;
  cy: number;
  r: number;
  teeth?: number;
  color: string;
  flowId?: string;
  speed?: number;
}

/**
 * Animated rising/moving particles (steam, heat waves, electrons, bubbles, drops, flames).
 */
export interface DslParticlesElement extends BaseElement {
  kind: 'particles';
  x: number;
  y: number;
  spreadX: number;
  travelX?: number;
  travelY: number;
  color: string;
  style: 'steam' | 'bubbles' | 'sparks' | 'waves' | 'drops' | 'flames';
  flowId?: string;
  count?: number;
}

/**
 * Hand-drawn directional arrow (can appear continuously or only when a flowId is active).
 */
export interface DslArrowElement extends BaseElement {
  kind: 'arrow';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color?: string;
  strokeWidth?: number;
  flowId?: string;
  label?: string;
}

/**
 * Short in-world sketched annotation/symbol (e.g., "100°C", "+", "Sustentação ↑").
 */
export interface DslTextElement extends BaseElement {
  kind: 'text';
  x: number;
  y: number;
  text: string;
  size?: number;
  color?: string;
  rotation?: number;
  pillColor?: string;
}

/**
 * Hand-drawn circular magnifying glass / callout lens showing micro-details
 * (e.g., porous hollow bone cross-section, wing airfoil aerodynamics, valve closeup)
 * cleanly clipped inside a circle and connected to an anchor point on the main subject.
 */
export interface DslZoomInsetElement extends BaseElement {
  kind: 'zoomInset';
  cx: number;
  cy: number;
  r: number;
  anchorX: number;
  anchorY: number;
  title?: string;
  bgColor?: string;
  borderColor?: string;
  /** Nested elements drawn in absolute canvas coordinates centered around (cx, cy) and clipped to the circle */
  elements: WorldElement[];
}

export type WorldElement =
  | DslRectElement
  | DslCircleElement
  | DslEllipseElement
  | DslPolygonElement
  | DslLineElement
  | DslPathElement
  | DslPipeElement
  | DslCurveFlowElement
  | DslLiquidElement
  | DslGearElement
  | DslParticlesElement
  | DslArrowElement
  | DslTextElement
  | DslZoomInsetElement;

export interface CutawayZoneSpec {
  centerX: number;
  centerY: number;
  points: [number, number][];
  rimColor?: string;
}

export interface WorldTargetSpec {
  label: string;
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  labelX: number;
  labelY: number;
  color?: string;
}

export interface WorldFlowMeta {
  id: string;
  label: string;
}

export interface PrefabSurfaceSpec {
  /** Y coordinate of the top support surface (local for character/object, canvas for scenery) */
  y: number;
  minX: number;
  maxX: number;
}

export interface PrefabAssetSpec {
  id: string;
  kind: 'character' | 'object' | 'scenery';
  /** Local Y coordinate of the bottom/feet contact point (used by deterministic surface snapper) */
  baseY?: number;
  /** Named support surfaces inside this prefab (e.g. "mesa", "poleiro", "borda", "fundo_agua") */
  surfaces?: Record<string, PrefabSurfaceSpec>;
  /** View name (e.g. "front", "side", "cutaway") -> elements in local coordinates around (0,0) (or 1080x1920 for scenery) */
  views: Record<string, WorldElement[]>;
  /** Optional state variants (e.g. "scared", "calm", "open") -> local elements merged/overlaid onto the view */
  states?: Record<string, WorldElement[]>;
}

export interface InstanceMountSpec {
  /** Target instance ID in the same scene (e.g. "inst_scenery_1", "inst_tigela_4") */
  instanceId: string;
  /** Surface name declared on the target prefab (e.g. "mesa", "borda", "poleiro") */
  surface: string;
  /** Optional vertical nudge in pixels (e.g. +12 to dip feet slightly into water) */
  offsetY?: number;
}

export interface SceneAssetInstance {
  id: string;
  /** Prefab ID inside DeclarativeWorldSpec.prefabs */
  ref: string;
  view: string;
  state?: string;
  x: number;
  y: number;
  scale?: number;
  flipX?: boolean;
  opacity?: number;
  /** Logical surface attachment resolved deterministically to exact Y */
  mountOn?: InstanceMountSpec;
}

export interface DeclarativeWorldSpec {
  backdropColor?: string;
  /** Optional cutaway mask that peels open the 'exterior' layer as cutawayProgress goes 0 -> 1 */
  cutawayZone?: CutawayZoneSpec;
  /** Registered flow IDs with human-friendly Portuguese names for the Studio UI */
  flows: WorldFlowMeta[];
  /** Named anatomical/mechanical parts for highlights and callout labels */
  targets: Record<string, WorldTargetSpec>;
  /** Optional state groups (e.g. { cover: ["none", "full", "partial"] }) for iterative storytelling */
  stateGroups?: Record<string, string[]>;
  /** Reusable multi-view/multi-state character, object & scenery prefabs */
  prefabs?: Record<string, PrefabAssetSpec>;
  /** All hand-drawn primitives across layers */
  elements: WorldElement[];
}
