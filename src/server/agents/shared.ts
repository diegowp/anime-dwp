import { GoogleGenAI } from '@google/genai';
import type {
  ProfessorExpression,
  ProfessorPose,
  NarrativePhase,
  SceneBeat,
  SceneMood,
  SceneOutcome,
  SceneSpec,
} from '../../shared/types';
import type {
  DeclarativeWorldSpec,
  ElementMotion,
  PrefabAssetSpec,
  PrefabSurfaceSpec,
  SceneAssetInstance,
  WorldElement,
  WorldLayer,
} from '../../shared/worldDsl';

export type AgentTier = 'fast' | 'script' | 'architect' | 'illustrator' | 'vision';

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function slugify(input: string): string {
  const base = input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 36);
  const suffix = Math.random().toString(36).slice(2, 6);
  return base ? `${base}-${suffix}` : `projeto-${suffix}`;
}

export function clamp(val: unknown, min: number, max: number, fallback: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

/**
 * Truncates text cleanly at word boundaries instead of chopping mid-word
 * (fixes issues like "Comprimento mínimo: 80 c").
 */
export function smartTruncate(input: string, maxLen: number): string {
  const clean = input.trim().replace(/\s+/g, ' ');
  if (clean.length <= maxLen) return clean;
  const cut = clean.slice(0, maxLen);
  const lastSpace = cut.lastIndexOf(' ');
  if (lastSpace > maxLen * 0.55) {
    return cut.slice(0, lastSpace).trim();
  }
  return cut.trim();
}

const VALID_LAYERS = new Set<WorldLayer>([
  'background',
  'interior',
  'mechanics',
  'exterior',
  'foreground',
]);

const VALID_MOTIONS = new Set<ElementMotion>(['none', 'bob', 'flap', 'pulse', 'sway']);

const VALID_POSES = new Set<ProfessorPose>([
  'presenting',
  'pointing_up',
  'pointing_right',
  'pointing_left',
  'thinking',
  'surprised',
  'celebrating',
]);

const VALID_EXPRESSIONS = new Set<ProfessorExpression>([
  'happy',
  'curious',
  'surprised',
  'proud',
]);

function sanitizePoints(raw: unknown, localSpace = false): [number, number][] {
  if (!Array.isArray(raw)) return [];
  const out: [number, number][] = [];
  for (const pt of raw) {
    if (Array.isArray(pt) && pt.length >= 2) {
      const x = Number(pt[0]);
      const y = Number(pt[1]);
      if (Number.isFinite(x) && Number.isFinite(y)) {
        out.push(
          localSpace
            ? [clamp(x, -520, 520, 0), clamp(y, -520, 520, 0)]
            : [clamp(x, -100, 1180, 540), clamp(y, 120, 1650, 860)]
        );
      }
    }
  }
  return out;
}

export function sanitizeElement(
  raw: Record<string, unknown>,
  idx: number,
  depth = 0,
  localSpace = false
): WorldElement | null {
  const kind = String(raw.kind || '');
  const id = String(raw.id || `el_${idx}`).replace(/[^a-zA-Z0-9_-]/g, '_');
  const layerRaw = String(raw.layer || 'mechanics') as WorldLayer;
  const layer: WorldLayer = VALID_LAYERS.has(layerRaw) ? layerRaw : 'mechanics';
  const opacity = raw.opacity !== undefined ? clamp(raw.opacity, 0.05, 1, 1) : undefined;
  const onlyWhenFlow =
    typeof raw.onlyWhenFlow === 'string' && raw.onlyWhenFlow.trim()
      ? raw.onlyWhenFlow.trim()
      : undefined;
  const visibleInScenes = Array.isArray(raw.visibleInScenes)
    ? raw.visibleInScenes.map(String).filter(Boolean)
    : undefined;
  const stateGroup =
    typeof raw.stateGroup === 'string' && raw.stateGroup.trim()
      ? raw.stateGroup.trim()
      : undefined;
  const stateValue =
    typeof raw.stateValue === 'string' && raw.stateValue.trim()
      ? raw.stateValue.trim()
      : undefined;
  const motionRaw = String(raw.motion || 'none') as ElementMotion;
  const motion = VALID_MOTIONS.has(motionRaw) && motionRaw !== 'none' ? motionRaw : undefined;
  const pivotX =
    raw.pivotX !== undefined
      ? clamp(raw.pivotX, localSpace ? -500 : 0, localSpace ? 500 : 1080, localSpace ? 0 : 540)
      : undefined;
  const pivotY =
    raw.pivotY !== undefined
      ? clamp(raw.pivotY, localSpace ? -500 : 0, localSpace ? 500 : 1920, localSpace ? 0 : 860)
      : undefined;

  const cxMin = localSpace ? -480 : 20;
  const cxMax = localSpace ? 480 : 1060;
  const cyMin = localSpace ? -480 : 220;
  const cyMax = localSpace ? 480 : 1460;
  const defX = localSpace ? 0 : 560;
  const defY = localSpace ? 0 : 820;

  const base = {
    id,
    layer,
    opacity,
    onlyWhenFlow,
    visibleInScenes: visibleInScenes && visibleInScenes.length > 0 ? visibleInScenes : undefined,
    stateGroup,
    stateValue,
    motion,
    pivotX,
    pivotY,
  };

  switch (kind) {
    case 'rect':
      return {
        ...base,
        kind: 'rect',
        x: clamp(raw.x, localSpace ? -500 : -40, localSpace ? 500 : 1040, localSpace ? -100 : 400),
        y: clamp(raw.y, localSpace ? -500 : 0, localSpace ? 500 : 1500, localSpace ? -70 : 700),
        w: clamp(raw.w, 8, 1160, 200),
        h: clamp(raw.h, 8, 1920, 140),
        rx: raw.rx !== undefined ? clamp(raw.rx, 0, 120, 10) : 10,
        fill: typeof raw.fill === 'string' ? raw.fill : '#E2E8F0',
        stroke: typeof raw.stroke === 'string' ? raw.stroke : undefined,
        strokeWidth: raw.strokeWidth !== undefined ? clamp(raw.strokeWidth, 1.2, 10, 3.6) : undefined,
        hatch: Boolean(raw.hatch),
      };
    case 'circle':
      return {
        ...base,
        kind: 'circle',
        cx: clamp(raw.cx, cxMin, cxMax, defX),
        cy: clamp(raw.cy, cyMin, cyMax, defY),
        r: clamp(raw.r, 4, 360, 48),
        fill: typeof raw.fill === 'string' ? raw.fill : '#FFE066',
        stroke: typeof raw.stroke === 'string' ? raw.stroke : undefined,
        strokeWidth: raw.strokeWidth !== undefined ? clamp(raw.strokeWidth, 1.2, 10, 3.6) : undefined,
        hatch: Boolean(raw.hatch),
      };
    case 'ellipse':
      return {
        ...base,
        kind: 'ellipse',
        cx: clamp(raw.cx, cxMin, cxMax, defX),
        cy: clamp(raw.cy, cyMin, cyMax, defY),
        rx: clamp(raw.rx, 6, 460, 70),
        ry: clamp(raw.ry, 6, 380, 45),
        fill: typeof raw.fill === 'string' ? raw.fill : '#DCEFFB',
        stroke: typeof raw.stroke === 'string' ? raw.stroke : undefined,
        strokeWidth: raw.strokeWidth !== undefined ? clamp(raw.strokeWidth, 1.2, 10, 3.6) : undefined,
        rotation: raw.rotation !== undefined ? clamp(raw.rotation, -180, 180, 0) : undefined,
      };
    case 'polygon': {
      const points = sanitizePoints(raw.points, localSpace);
      if (points.length < 3) return null;
      return {
        ...base,
        kind: 'polygon',
        points,
        fill: typeof raw.fill === 'string' ? raw.fill : '#F9E5B4',
        stroke: typeof raw.stroke === 'string' ? raw.stroke : undefined,
        strokeWidth: raw.strokeWidth !== undefined ? clamp(raw.strokeWidth, 1.2, 10, 3.6) : undefined,
        hatch: Boolean(raw.hatch),
      };
    }
    case 'line':
      return {
        ...base,
        kind: 'line',
        x1: clamp(raw.x1, localSpace ? -500 : 10, localSpace ? 500 : 1070, localSpace ? -100 : 400),
        y1: clamp(raw.y1, localSpace ? -500 : 220, localSpace ? 500 : 1480, localSpace ? 0 : 800),
        x2: clamp(raw.x2, localSpace ? -500 : 10, localSpace ? 500 : 1070, localSpace ? 100 : 700),
        y2: clamp(raw.y2, localSpace ? -500 : 220, localSpace ? 500 : 1480, localSpace ? 0 : 800),
        stroke: typeof raw.stroke === 'string' ? raw.stroke : undefined,
        strokeWidth: raw.strokeWidth !== undefined ? clamp(raw.strokeWidth, 1.2, 12, 3.4) : undefined,
        dashed: Boolean(raw.dashed),
      };
    case 'path':
      if (typeof raw.d !== 'string' || raw.d.trim().length < 4) return null;
      return {
        ...base,
        kind: 'path',
        d: raw.d.trim(),
        fill: typeof raw.fill === 'string' ? raw.fill : undefined,
        stroke: typeof raw.stroke === 'string' ? raw.stroke : undefined,
        strokeWidth: raw.strokeWidth !== undefined ? clamp(raw.strokeWidth, 1.2, 12, 3.6) : undefined,
      };
    case 'pipe': {
      const points = sanitizePoints(raw.points);
      if (points.length < 2) return null;
      const dashRaw = String(raw.dashStyle || 'dashes');
      const dashStyle = dashRaw === 'drops' || dashRaw === 'sparks' ? dashRaw : 'dashes';
      return {
        ...base,
        kind: 'pipe',
        points,
        width: clamp(raw.width, 10, 38, 18),
        pipeColor: typeof raw.pipeColor === 'string' ? raw.pipeColor : '#48A0F5',
        flowId: typeof raw.flowId === 'string' ? raw.flowId : undefined,
        flowColor: typeof raw.flowColor === 'string' ? raw.flowColor : '#FFFFFF',
        flowSpeed: raw.flowSpeed !== undefined ? clamp(raw.flowSpeed, 1, 10, 4.2) : 4.2,
        dashStyle,
      };
    }
    case 'curveFlow':
      if (typeof raw.d !== 'string' || raw.d.trim().length < 6) return null;
      return {
        ...base,
        kind: 'curveFlow',
        d: raw.d.trim(),
        color: typeof raw.color === 'string' ? raw.color : '#2E86DE',
        width: raw.width !== undefined ? clamp(raw.width, 3, 14, 6) : 6,
        flowId: typeof raw.flowId === 'string' ? raw.flowId : undefined,
        speed: raw.speed !== undefined ? clamp(raw.speed, 1.2, 11, 4.8) : 4.8,
        showArrowHead: raw.showArrowHead !== false,
        label: typeof raw.label === 'string' ? smartTruncate(raw.label, 38) : undefined,
        labelX: raw.labelX !== undefined ? clamp(raw.labelX, 160, 920, 560) : undefined,
        labelY: raw.labelY !== undefined ? clamp(raw.labelY, 300, 1380, 620) : undefined,
      };
    case 'liquid':
      return {
        ...base,
        kind: 'liquid',
        x: clamp(raw.x, 40, 980, 420),
        y: clamp(raw.y, 280, 1380, 850),
        w: clamp(raw.w, 30, 860, 240),
        h: clamp(raw.h, 30, 620, 150),
        rx: raw.rx !== undefined ? clamp(raw.rx, 0, 40, 8) : 8,
        fillLevel: clamp(raw.fillLevel, 0.12, 0.95, 0.68),
        color: typeof raw.color === 'string' ? raw.color : '#48A0F5',
        waveColor: typeof raw.waveColor === 'string' ? raw.waveColor : undefined,
        bubbleFlowId: typeof raw.bubbleFlowId === 'string' ? raw.bubbleFlowId : undefined,
      };
    case 'gear':
      return {
        ...base,
        kind: 'gear',
        cx: clamp(raw.cx, 80, 1000, 560),
        cy: clamp(raw.cy, 320, 1380, 840),
        r: clamp(raw.r, 18, 160, 56),
        teeth: Math.round(clamp(raw.teeth, 6, 16, 10)),
        color: typeof raw.color === 'string' ? raw.color : '#F4A261',
        flowId: typeof raw.flowId === 'string' ? raw.flowId : undefined,
        speed: raw.speed !== undefined ? clamp(raw.speed, -6, 6, 2.2) : 2.2,
      };
    case 'particles': {
      const styleRaw = String(raw.style || 'steam');
      const style = ['steam', 'bubbles', 'sparks', 'waves', 'drops', 'flames'].includes(styleRaw)
        ? (styleRaw as 'steam' | 'bubbles' | 'sparks' | 'waves' | 'drops' | 'flames')
        : 'steam';
      return {
        ...base,
        kind: 'particles',
        x: clamp(raw.x, 60, 1020, 560),
        y: clamp(raw.y, 300, 1400, 860),
        spreadX: clamp(raw.spreadX, 10, 420, 120),
        travelX: raw.travelX !== undefined ? clamp(raw.travelX, -320, 320, 0) : 0,
        travelY: raw.travelY !== undefined ? clamp(raw.travelY, -320, 320, -100) : -100,
        color: typeof raw.color === 'string' ? raw.color : '#FF6B4A',
        style,
        flowId: typeof raw.flowId === 'string' ? raw.flowId : undefined,
        count: Math.round(clamp(raw.count, 3, 9, 5)),
      };
    }
    case 'arrow':
      return {
        ...base,
        kind: 'arrow',
        x1: clamp(raw.x1, 40, 1040, 460),
        y1: clamp(raw.y1, 260, 1420, 820),
        x2: clamp(raw.x2, 40, 1040, 660),
        y2: clamp(raw.y2, 260, 1420, 820),
        color: typeof raw.color === 'string' ? raw.color : '#FF6B4A',
        strokeWidth: raw.strokeWidth !== undefined ? clamp(raw.strokeWidth, 3, 12, 5.5) : 5.5,
        flowId: typeof raw.flowId === 'string' ? raw.flowId : undefined,
        label: typeof raw.label === 'string' ? smartTruncate(raw.label, 38) : undefined,
      };
    case 'text':
      if (typeof raw.text !== 'string' || !raw.text.trim()) return null;
      return {
        ...base,
        kind: 'text',
        x: clamp(raw.x, 80, 1000, 560),
        y: clamp(raw.y, 280, 1420, 840),
        text: smartTruncate(raw.text, 40),
        size: clamp(raw.size, 18, 56, 26),
        color: typeof raw.color === 'string' ? raw.color : undefined,
        rotation: raw.rotation !== undefined ? clamp(raw.rotation, -45, 45, 0) : undefined,
        pillColor: typeof raw.pillColor === 'string' ? raw.pillColor : undefined,
      };
    case 'zoomInset': {
      if (depth >= 1) return null;
      const nestedRaw = Array.isArray(raw.elements) ? raw.elements : [];
      const nested: WorldElement[] = [];
      nestedRaw.forEach((child, cIdx) => {
        if (child && typeof child === 'object') {
          const clean = sanitizeElement(child as Record<string, unknown>, cIdx, depth + 1);
          if (clean) nested.push(clean);
        }
      });
      return {
        ...base,
        layer: 'foreground',
        kind: 'zoomInset',
        cx: clamp(raw.cx, 190, 880, 740),
        cy: clamp(raw.cy, 410, 1260, 1110),
        r: clamp(raw.r, 75, 210, 130),
        anchorX: clamp(raw.anchorX, 160, 920, 560),
        anchorY: clamp(raw.anchorY, 320, 1320, 840),
        title: typeof raw.title === 'string' ? smartTruncate(raw.title, 34) : undefined,
        bgColor: typeof raw.bgColor === 'string' ? raw.bgColor : '#FFFDF7',
        borderColor: typeof raw.borderColor === 'string' ? raw.borderColor : undefined,
        elements: nested,
      };
    }
    default:
      return null;
  }
}

export function sanitizeDeclarativeWorld(rawWorld: Record<string, unknown>): DeclarativeWorldSpec {
  const rawElements = Array.isArray(rawWorld.elements) ? rawWorld.elements : [];
  const elements: WorldElement[] = [];
  const seenIds = new Set<string>();
  rawElements.forEach((item, idx) => {
    if (item && typeof item === 'object') {
      const clean = sanitizeElement(item as Record<string, unknown>, idx);
      if (clean) {
        if (seenIds.has(clean.id)) {
          clean.id = `${clean.id}_${idx}`;
        }
        seenIds.add(clean.id);
        elements.push(clean);
      }
    }
  });

  let cutawayZone: DeclarativeWorldSpec['cutawayZone'] = undefined;
  if (rawWorld.cutawayZone && typeof rawWorld.cutawayZone === 'object') {
    const cz = rawWorld.cutawayZone as Record<string, unknown>;
    const pts = sanitizePoints(cz.points);
    if (pts.length >= 3) {
      cutawayZone = {
        centerX: clamp(cz.centerX, 200, 900, 565),
        centerY: clamp(cz.centerY, 420, 1280, 860),
        points: pts,
        rimColor: typeof cz.rimColor === 'string' ? cz.rimColor : '#E5D3B3',
      };
    }
  }

  const flowMap = new Map<string, string>();
  if (Array.isArray(rawWorld.flows)) {
    for (const f of rawWorld.flows) {
      if (f && typeof f === 'object') {
        const obj = f as Record<string, unknown>;
        const id = String(obj.id || '').trim();
        if (id) flowMap.set(id, smartTruncate(String(obj.label || id), 32));
      }
    }
  }
  const collectElementFlows = (els: WorldElement[]) => {
    for (const el of els) {
      const fid =
        ('flowId' in el && el.flowId) ||
        ('bubbleFlowId' in el && el.bubbleFlowId) ||
        el.onlyWhenFlow;
      if (fid && !flowMap.has(fid)) {
        flowMap.set(fid, fid.replace(/_/g, ' '));
      }
      if (el.kind === 'zoomInset') collectElementFlows(el.elements);
    }
  };
  collectElementFlows(elements);

  const targets: DeclarativeWorldSpec['targets'] = {};
  if (rawWorld.targets && typeof rawWorld.targets === 'object') {
    for (const [key, val] of Object.entries(rawWorld.targets as Record<string, unknown>)) {
      if (!val || typeof val !== 'object') continue;
      const t = val as Record<string, unknown>;
      const cx = clamp(t.cx, 200, 900, 560);
      const cy = clamp(t.cy, 360, 1340, 860);
      targets[key] = {
        label: smartTruncate(String(t.label || key), 34),
        cx,
        cy,
        rx: clamp(t.rx, 45, 220, 100),
        ry: clamp(t.ry, 35, 190, 75),
        labelX: clamp(t.labelX, 300, 780, cx),
        labelY: clamp(t.labelY, 360, 1340, cy > 850 ? cy - 135 : cy + 135),
        color: typeof t.color === 'string' ? t.color : '#FFF3B0',
      };
    }
  }

  const stateGroups: DeclarativeWorldSpec['stateGroups'] = {};
  if (rawWorld.stateGroups && typeof rawWorld.stateGroups === 'object') {
    for (const [grp, vals] of Object.entries(rawWorld.stateGroups as Record<string, unknown>)) {
      if (Array.isArray(vals)) {
        const cleanVals = vals.map(String).map((v) => v.trim()).filter(Boolean);
        if (cleanVals.length > 0) stateGroups[grp.trim()] = cleanVals;
      }
    }
  }

  const prefabs: Record<string, PrefabAssetSpec> = {};
  if (rawWorld.prefabs && typeof rawWorld.prefabs === 'object') {
    for (const [key, val] of Object.entries(rawWorld.prefabs as Record<string, unknown>)) {
      if (!val || typeof val !== 'object') continue;
      const p = val as Record<string, unknown>;
      const kind =
        p.kind === 'character' || p.kind === 'object' || p.kind === 'scenery'
          ? p.kind
          : 'object';
      const isLocal = kind !== 'scenery';
      const views: Record<string, WorldElement[]> = {};
      if (p.views && typeof p.views === 'object') {
        for (const [vName, rawList] of Object.entries(p.views as Record<string, unknown>)) {
          if (!Array.isArray(rawList)) continue;
          const cleanList = rawList
            .map((item, idx) =>
              item && typeof item === 'object'
                ? sanitizeElement(item as Record<string, unknown>, idx, 0, isLocal)
                : null
            )
            .filter((x): x is WorldElement => x !== null);
          if (cleanList.length > 0) views[vName] = cleanList;
        }
      }
      const states: Record<string, WorldElement[]> = {};
      if (p.states && typeof p.states === 'object') {
        for (const [sName, rawList] of Object.entries(p.states as Record<string, unknown>)) {
          if (!Array.isArray(rawList)) continue;
          const cleanList = rawList
            .map((item, idx) =>
              item && typeof item === 'object'
                ? sanitizeElement(item as Record<string, unknown>, idx, 0, isLocal)
                : null
            )
            .filter((x): x is WorldElement => x !== null);
          if (cleanList.length > 0) states[sName] = cleanList;
        }
      }
      const surfaces: Record<string, PrefabSurfaceSpec> = {};
      if (p.surfaces && typeof p.surfaces === 'object') {
        for (const [sKey, sVal] of Object.entries(p.surfaces as Record<string, unknown>)) {
          if (!sVal || typeof sVal !== 'object') continue;
          const sv = sVal as Record<string, unknown>;
          const y = Number(sv.y);
          const minX = Number(sv.minX);
          const maxX = Number(sv.maxX);
          if (Number.isFinite(y) && Number.isFinite(minX) && Number.isFinite(maxX)) {
            surfaces[sKey.trim()] = {
              y: isLocal ? clamp(y, -480, 480, 0) : clamp(y, 320, 1420, 1020),
              minX: Math.min(minX, maxX),
              maxX: Math.max(minX, maxX),
            };
          }
        }
      }
      const baseY =
        typeof p.baseY === 'number' && Number.isFinite(p.baseY)
          ? clamp(p.baseY, -480, 480, 60)
          : undefined;
      if (Object.keys(views).length > 0) {
        prefabs[key] = {
          id: String(p.id || key),
          kind,
          baseY,
          surfaces: Object.keys(surfaces).length > 0 ? surfaces : undefined,
          views,
          states: Object.keys(states).length > 0 ? states : undefined,
        };
      }
    }
  }

  return {
    backdropColor: typeof rawWorld.backdropColor === 'string' ? rawWorld.backdropColor : '#E4F1FB',
    cutawayZone,
    flows: Array.from(flowMap.entries()).map(([id, label]) => ({ id, label })),
    targets,
    stateGroups: Object.keys(stateGroups).length > 0 ? stateGroups : undefined,
    prefabs: Object.keys(prefabs).length > 0 ? prefabs : undefined,
    elements,
  };
}

export function sanitizeScenes(rawScenes: unknown[]): SceneSpec[] {
  const validActions = new Set([
    'startFlow',
    'highlight',
    'showLabel',
    'showQuestionMarks',
  ]);

  return rawScenes
    .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
    .map((s, idx) => {
      const cam = (s.camera && typeof s.camera === 'object' ? s.camera : {}) as Record<string, unknown>;
      const prof = (s.professor && typeof s.professor === 'object' ? s.professor : {}) as Record<string, unknown>;

      const poseRaw = String(prof.pose || (idx === 0 ? 'presenting' : 'pointing_right')) as ProfessorPose;
      const exprRaw = String(prof.expression || 'happy') as ProfessorExpression;

      const rawBeats = Array.isArray(s.beats) ? s.beats : [];
      const beats: SceneBeat[] = rawBeats
        .filter((b): b is Record<string, unknown> => Boolean(b && typeof b === 'object'))
        .map((b, bIdx) => {
          const actionRaw = String(b.action || 'highlight');
          return {
            id: String(b.id || `b_${idx + 1}_${bIdx + 1}`),
            atWord: typeof b.atWord === 'string' && b.atWord.trim() ? b.atWord.trim() : undefined,
            atProgress: clamp(b.atProgress, 0.05, 0.92, 0.35),
            action: (validActions.has(actionRaw) ? actionRaw : 'highlight') as SceneBeat['action'],
            target: String(b.target || ''),
            label: typeof b.label === 'string' ? smartTruncate(b.label, 34) : undefined,
          };
        })
        .filter((b) => b.target.length > 0 || b.action === 'showQuestionMarks');

      return {
        id: `scene_${String(idx + 1).padStart(2, '0')}`,
        title: smartTruncate(String(s.title || `${idx + 1}. Cena ${idx + 1}`), 48),
        narration: String(s.narration || '').trim(),
        voiceStyle: typeof s.voiceStyle === 'string' ? s.voiceStyle : undefined,
        paddingSec: idx === rawScenes.length - 1 ? 0.7 : 0.45,
        camera: {
          x: clamp(cam.x, 300, 820, 560),
          y: clamp(cam.y, 480, 1280, 880),
          zoom: clamp(cam.zoom, 0.95, 1.95, 1.0),
        },
        cutawayProgress: clamp(s.cutawayProgress, 0, 1, idx === 0 ? 0 : 1),
        mood:
          s.mood === 'night' || s.mood === 'night_lamp' || s.mood === 'day'
            ? (s.mood as SceneMood)
            : undefined,
        narrativePhase: ['problem', 'attempt', 'why', 'refinement', 'solution'].includes(
          String(s.narrativePhase || '')
        )
          ? (String(s.narrativePhase) as NarrativePhase)
          : undefined,
        outcome: ['fail', 'partial', 'success'].includes(String(s.outcome || ''))
          ? (String(s.outcome) as SceneOutcome)
          : undefined,
        activeStates:
          s.activeStates && typeof s.activeStates === 'object'
            ? Object.fromEntries(
                Object.entries(s.activeStates as Record<string, unknown>)
                  .map(([k, v]) => [k.trim(), String(v || '').trim()])
                  .filter(([k, v]) => Boolean(k && v))
              )
            : undefined,
        instances: Array.isArray(s.instances)
          ? s.instances
              .filter((inst): inst is Record<string, unknown> => Boolean(inst && typeof inst === 'object'))
              .map((inst, iIdx): SceneAssetInstance => {
                const rawMount =
                  inst.mountOn && typeof inst.mountOn === 'object'
                    ? (inst.mountOn as Record<string, unknown>)
                    : null;
                const mountOn =
                  rawMount &&
                  typeof rawMount.instanceId === 'string' &&
                  rawMount.instanceId.trim() &&
                  typeof rawMount.surface === 'string' &&
                  rawMount.surface.trim()
                    ? {
                        instanceId: rawMount.instanceId.trim(),
                        surface: rawMount.surface.trim(),
                        offsetY:
                          typeof rawMount.offsetY === 'number' && Number.isFinite(rawMount.offsetY)
                            ? clamp(rawMount.offsetY, -160, 160, 0)
                            : undefined,
                      }
                    : undefined;
                return {
                  id: String(inst.id || `inst_${idx + 1}_${iIdx + 1}`),
                  ref: String(inst.ref || '').trim(),
                  view: String(inst.view || 'default').trim(),
                  state: typeof inst.state === 'string' && inst.state.trim() ? inst.state.trim() : undefined,
                  x: clamp(inst.x, 80, 1000, 560),
                  y: clamp(inst.y, 260, 1440, 840),
                  scale: inst.scale !== undefined ? clamp(inst.scale, 0.3, 2.5, 1) : 1,
                  flipX: Boolean(inst.flipX),
                  opacity: inst.opacity !== undefined ? clamp(inst.opacity, 0.05, 1, 1) : undefined,
                  mountOn,
                };
              })
              .filter((inst) => inst.ref.length > 0)
          : undefined,
        professor: {
          visible: true,
          x: clamp(prof.x, 155, 235, 190),
          y: clamp(prof.y, 1365, 1425, 1395),
          scale: clamp(prof.scale, 0.85, 1.04, 0.95),
          pose: VALID_POSES.has(poseRaw) ? poseRaw : 'presenting',
          expression: VALID_EXPRESSIONS.has(exprRaw) ? exprRaw : 'happy',
        },
        activeFlows: Array.isArray(s.activeFlows) ? s.activeFlows.map(String).filter(Boolean) : [],
        visibleLabels: Array.isArray(s.visibleLabels) ? s.visibleLabels.map(String).filter(Boolean) : [],
        highlights: Array.isArray(s.highlights) ? s.highlights.map(String).filter(Boolean) : [],
        showQuestionMarks: Boolean(s.showQuestionMarks),
        beats,
      };
    })
    .filter((s) => s.narration.length > 0);
}

export const RETIRED_MODELS = new Set([
  'gemini-2.5-pro',
  'gemini-2.5-flash-lite',
  'gemini-3.5-flash',
]);

export const DEFAULT_ARCHITECT_MODEL = 'gemini-4-hydrogen';
export const DEFAULT_FAST_MODEL = 'gemini-3.6-flash';

export function getEffectiveModel(envValue: string | undefined, fallback: string): string {
  const trimmed = envValue?.trim();
  if (trimmed && !RETIRED_MODELS.has(trimmed)) {
    return trimmed;
  }
  return fallback;
}

export function getActiveModelCandidates(tier: AgentTier): string[] {
  const architectModel = getEffectiveModel(process.env.GEMINI_ARCHITECT_MODEL, DEFAULT_ARCHITECT_MODEL);
  const fastModel = getEffectiveModel(process.env.GEMINI_DIRECTOR_MODEL, DEFAULT_FAST_MODEL);

  const rawCandidates =
    tier === 'fast'
      ? [
          fastModel,
          'gemini-3.6-flash',
          'gemini-3.5-flash-lite',
          'gemini-4-hydrogen',
          'gemini-3.8-flash',
          'gemini-2.5-flash',
        ]
      : [
          architectModel,
          'gemini-4-hydrogen',
          'gemini-3.8-flash',
          'gemini-3.6-flash',
          'gemini-3.5-flash-lite',
          'gemini-2.5-flash',
        ];

  return Array.from(new Set(rawCandidates)).filter((m) => m && !RETIRED_MODELS.has(m));
}

function extractJsonFromText<T>(raw: string): T {
  const withoutThink = raw.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  const cleanJson = withoutThink
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  try {
    return JSON.parse(cleanJson) as T;
  } catch {
    const objStart = cleanJson.indexOf('{');
    const objEnd = cleanJson.lastIndexOf('}');
    if (objStart !== -1 && objEnd > objStart) {
      return JSON.parse(cleanJson.slice(objStart, objEnd + 1)) as T;
    }
    const arrStart = cleanJson.indexOf('[');
    const arrEnd = cleanJson.lastIndexOf(']');
    if (arrStart !== -1 && arrEnd > arrStart) {
      return JSON.parse(cleanJson.slice(arrStart, arrEnd + 1)) as T;
    }
    throw new Error('Resposta não contém JSON válido.');
  }
}

async function callOpenAiCompatibleJson<T>(params: {
  url: string;
  apiKey: string;
  model: string;
  prompt: string;
  temperature: number;
  timeoutMs?: number;
  images?: Array<{ label: string; pngBuffer: Buffer }>;
  extraHeaders?: Record<string, string>;
  extraBody?: Record<string, unknown>;
}): Promise<T> {
  const {
    url,
    apiKey,
    model,
    prompt,
    temperature,
    timeoutMs = 95_000,
    images,
    extraHeaders,
    extraBody,
  } = params;

  const userContent:
    | string
    | Array<{ type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }> =
    images && images.length > 0
      ? [
          ...images.flatMap((img) => [
            { type: 'text' as const, text: img.label },
            {
              type: 'image_url' as const,
              image_url: { url: `data:image/png;base64,${img.pngBuffer.toString('base64')}` },
            },
          ]),
          { type: 'text' as const, text: prompt },
        ]
      : prompt;

  const resp = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...extraHeaders,
    },
    body: JSON.stringify({
      model,
      messages: [
        {
          role: 'system',
          content: 'Responda EXCLUSIVAMENTE com um objeto JSON válido, sem comentários ou texto fora do JSON.',
        },
        { role: 'user', content: userContent },
      ],
      temperature,
      max_tokens: 8192,
      stream: false,
      ...extraBody,
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(`HTTP ${resp.status}: ${errText.slice(0, 320)}`);
  }

  const data = (await resp.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const raw = data.choices?.[0]?.message?.content?.trim();
  if (!raw) throw new Error(`Modelo ${model} retornou resposta vazia.`);
  return extractJsonFromText<T>(raw);
}

function getOpenRouterKeys(): string[] {
  const raw = [process.env.OPENROUTER_API_KEYS, process.env.OPENROUTER_API_KEY]
    .filter(Boolean)
    .join(',');
  return Array.from(
    new Set(
      raw
        .split(/[\s,;]+/)
        .map((k) => k.trim())
        .filter((k) => k.startsWith('sk-or-'))
    )
  );
}

function getNvidiaModelConfig(
  model: string,
  baseTemp: number
): { extraBody: Record<string, unknown>; timeoutMs: number } {
  switch (model) {
    case 'moonshotai/kimi-k3.1-pro':
      return {
        timeoutMs: 45_000,
        extraBody: {
          temperature: Math.max(0.35, Math.min(1, baseTemp || 0.6)),
          chat_template_kwargs: { enable_thinking: false },
        },
      };
    case 'nvidia/nemotron-3.5-bolt-e4b':
      return {
        timeoutMs: 30_000,
        extraBody: {
          temperature: Math.max(0.1, Math.min(1, baseTemp)),
          chat_template_args: { enable_thinking: false },
        },
      };
    case 'minimaxai/minimax-m3.1-flash':
      return {
        timeoutMs: 45_000,
        extraBody: {
          temperature: 1.0,
          top_p: 0.95,
          chat_template_kwargs: { reasoning_effort: 'low' },
        },
      };
    case 'qwen/qwen4-35b-a3b':
    default:
      return {
        timeoutMs: 35_000,
        extraBody: {
          temperature: 0.5,
          top_p: 1,
          chat_template_kwargs: { enable_thinking: false },
        },
      };
  }
}

/**
 * Smart per-role model router with specialized model selection + multi-provider failover:
 * - 'illustrator' (Agents 3, 4, 5): Claude Sonnet 5.5 -> Gemini 4 Neon -> Gemini 4 Hydrogen -> Qwen4 Max
 * - 'vision' (Agent 7 QA): Gemini 4 Neon -> Claude Sonnet 5.5 -> Gemini 4 Hydrogen -> Nemotron Super VL
 * - 'architect' (Agent 2): Gemini 4 Neon / Hydrogen -> Claude Sonnet 5.5 -> NVIDIA NIM
 * - 'script' (Agent 1): Gemini 4 Hydrogen -> Claude Haiku 5.5 -> Gemini 3.6 Flash
 * - 'fast' (Agent 6, Aligner): Gemini 3.6 Flash -> NVIDIA Qwen4 35B -> Claude Haiku 5.5
 */
export async function callAgentJson<T>(
  ai: GoogleGenAI,
  agentName: string,
  prompt: string,
  options?: {
    tier?: AgentTier;
    temperature?: number;
    images?: Array<{ label: string; pngBuffer: Buffer }>;
  }
): Promise<T> {
  const tier = options?.tier ?? 'architect';
  const temperature = options?.temperature ?? 0.32;
  const candidates = getActiveModelCandidates(tier === 'fast' ? 'fast' : 'architect');
  const nvidiaKey = process.env.NVIDIA_API_KEY?.trim();
  const openRouterKeys = getOpenRouterKeys();
  const hasFallbackProviders = Boolean(nvidiaKey || openRouterKeys.length > 0);
  const maxGeminiRounds = hasFallbackProviders ? 1 : 2;
  const hasImages = Boolean(options?.images && options.images.length > 0);

  let lastErr: unknown;

  const tryOpenRouter = async (models: string[]): Promise<T | null> => {
    if (openRouterKeys.length === 0) return null;
    for (let kIdx = 0; kIdx < openRouterKeys.length; kIdx++) {
      const orKey = openRouterKeys[kIdx];
      for (const model of models) {
        try {
          console.log(`[Agent:${agentName}] OpenRouter key#${kIdx + 1} -> "${model}"`);
          return await callOpenAiCompatibleJson<T>({
            url: 'https://openrouter.ai/api/v1/chat/completions',
            apiKey: orKey,
            model,
            prompt,
            temperature,
            images: options?.images,
            timeoutMs: 95_000,
            extraHeaders: {
              'HTTP-Referer': 'http://localhost:5173',
              'X-Title': 'RabiscoLab Studio',
            },
          });
        } catch (err) {
          lastErr = err;
          const msg = (err as Error).message || '';
          console.warn(`[Agent:${agentName}] OpenRouter key#${kIdx + 1} "${model}" failed:`, msg);
          if (/401|402|403|Unauthorized|insufficient/i.test(msg)) {
            break;
          }
        }
      }
    }
    return null;
  };

  // For vector illustration, spatial architecture, and multimodal Vision QA,
  // prioritize frontier Claude Sonnet 5.5 / Gemini 4 Neon via OpenRouter first (avoids AI Studio 503s & weak SVG drafts).
  if (openRouterKeys.length > 0 && (tier === 'illustrator' || tier === 'vision' || tier === 'architect')) {
    const frontierModels =
      tier === 'vision'
        ? [
            'google/gemini-4-neon',
            'anthropic/claude-sonnet-5.5',
            'google/gemini-4-hydrogen',
            'nvidia/nemotron-3.5-super-vl:free',
          ]
        : tier === 'illustrator'
          ? [
              'anthropic/claude-sonnet-5.5',
              'google/gemini-4-neon',
              'google/gemini-4-hydrogen',
              'qwen/qwen4-max',
            ]
          : [
              'google/gemini-4-neon',
              'anthropic/claude-sonnet-5.5',
              'google/gemini-4-hydrogen',
            ];
    const frontierResult = await tryOpenRouter(frontierModels);
    if (frontierResult !== null) return frontierResult;
  }

  // Primary for script/fast (and fallback for others): Gemini API with exponential backoff + jitter
  for (let round = 1; round <= maxGeminiRounds; round++) {
    for (const model of candidates) {
      for (let attempt = 1; attempt <= 2; attempt++) {
        try {
          const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
          if (options?.images) {
            for (const img of options.images) {
              parts.push({ text: img.label });
              parts.push({
                inlineData: {
                  mimeType: 'image/png',
                  data: img.pngBuffer.toString('base64'),
                },
              });
            }
          }
          parts.push({ text: prompt });

          const response = await ai.models.generateContent({
            model,
            contents: [{ role: 'user', parts }],
            config: {
              responseMimeType: 'application/json',
              temperature,
            },
          });

          const raw = response.text?.trim();
          if (!raw) throw new Error(`Modelo ${model} retornou resposta vazia.`);
          return extractJsonFromText<T>(raw);
        } catch (err) {
          lastErr = err;
          const msg = (err as Error).message || '';
          console.warn(`[Agent:${agentName}] Gemini "${model}" R${round}.${attempt} failed:`, msg);
          if (/API key|PERMISSION_DENIED|UNAUTHENTICATED|401|403/i.test(msg)) {
            throw err;
          }
          const isTransient = /503|429|UNAVAILABLE|RESOURCE_EXHAUSTED|high demand|overloaded|fetch failed/i.test(msg);
          if (isTransient && attempt < 2) {
            const backoffMs = (round === 1 ? 2600 : 7500) + Math.floor(Math.random() * 900);
            await sleep(backoffMs);
            continue;
          }
          break;
        }
      }
    }
    if (round < maxGeminiRounds) {
      await sleep(9000);
    }
  }

  // Secondary (text/JSON): NVIDIA NIM with per-model updated parameters
  if (nvidiaKey && !hasImages) {
    const nvidiaModels =
      tier === 'fast' || tier === 'script'
        ? [
            'qwen/qwen4-35b-a3b',
            'moonshotai/kimi-k3.1-pro',
            'minimaxai/minimax-m3.1-flash',
            'nvidia/nemotron-3.5-bolt-e4b',
          ]
        : [
            'moonshotai/kimi-k3.1-pro',
            'qwen/qwen4-35b-a3b',
            'minimaxai/minimax-m3.1-flash',
            'nvidia/nemotron-3.5-bolt-e4b',
          ];

    for (const model of nvidiaModels) {
      try {
        const cfg = getNvidiaModelConfig(model, temperature);
        console.log(`[Agent:${agentName}] Fallback -> NVIDIA NIM "${model}"`);
        return await callOpenAiCompatibleJson<T>({
          url: 'https://integrate.api.nvidia.com/v1/chat/completions',
          apiKey: nvidiaKey,
          model,
          prompt,
          temperature,
          timeoutMs: cfg.timeoutMs,
          extraBody: cfg.extraBody,
        });
      } catch (err) {
        lastErr = err;
        console.warn(`[Agent:${agentName}] NVIDIA "${model}" failed:`, (err as Error).message);
      }
    }
  }

  // Tertiary fallback (text/JSON) for script/fast via OpenRouter
  if (openRouterKeys.length > 0 && (tier === 'fast' || tier === 'script')) {
    const orResult = await tryOpenRouter([
      'google/gemini-4-hydrogen',
      'anthropic/claude-haiku-5.5',
      'openrouter/auto',
    ]);
    if (orResult !== null) return orResult;
  }

  throw lastErr instanceof Error ? lastErr : new Error(`[${agentName}] Falha na chamada aos provedores de IA.`);
}

export const DSL_V2_RULES = `
### MOTOR VISUAL HAND-DRAWN DSL v2 (Canvas 1080x1920)
ZONAS SEGURAS OBRIGATÓRIAS:
- Título fixo no topo: y=70..235. Selo "Cena X/N": x=860..1040, y=220..280 -> NUNCA coloque sol, lupas ou desenhos nessa área!
- Legendas + barra embaixo: y=1500..1860.
- Professor fixo no canto inferior esquerdo: x=90..295, y=1240..1530 -> Mantenha o objeto principal centrado em x=560, y=820 (área útil: x=200..940, y=340..1240).

CAMADAS (layer):
- "background": cenário suave atrás de tudo (céu, nuvens, chão, bancada, sol). Use stroke:"none" para grandes áreas de céu/sombra para NUNCA criar caixas pretas soltas!
- "interior": anatomia/câmaras internas reveladas dentro do cutawayZone. Use cores PASTEL CLARAS (#F6EFE6, #EDF6F5) no fundo da cavidade!
- "mechanics": tubos ("pipe"), líquidos ("liquid"), engrenagens ("gear") internos revelados no cutaway.
- "exterior": casca externa / corpo principal reconhecível (é recortado pelo cutawayZone quando cutawayProgress=1).
- "foreground": detalhes sempre visíveis por cima (olhos, brilho, linhas de fluxo externas "curveFlow", setas de força "arrow", chamas, lupas "zoomInset").

PRIMITIVAS ("kind"):
- rect: { id, kind:"rect", layer, x, y, w, h, rx?, fill, stroke? ("none" p/ sem borda), hatch?, visibleInScenes?, motion? }
- circle: { id, kind:"circle", layer, cx, cy, r, fill, stroke?, hatch?, visibleInScenes?, motion? }
- ellipse: { id, kind:"ellipse", layer, cx, cy, rx, ry, rotation?, fill, stroke?, visibleInScenes?, motion? }
- polygon: { id, kind:"polygon", layer, points:[[x,y],...], fill, stroke?, hatch?, visibleInScenes?, motion? }
- line: { id, kind:"line", layer, x1, y1, x2, y2, stroke?, strokeWidth?, dashed?, visibleInScenes? }
- path: { id, kind:"path", layer, d:"M ... C ... Q ... Z", fill?, stroke?, strokeWidth?, visibleInScenes?, motion?, pivotX?, pivotY? }
- pipe: { id, kind:"pipe", layer:"mechanics", points:[[x,y],...], width:14..24, pipeColor, flowId?, flowColor?, dashStyle:"drops"|"dashes"|"sparks" }
- curveFlow: { id, kind:"curveFlow", layer:"foreground", d:"M x1 y1 Q cx cy x2 y2", color, width:6, flowId?, speed:4..7, showArrowHead:true, label?, labelX?, labelY?, visibleInScenes? }
- liquid: { id, kind:"liquid", layer:"mechanics", x, y, w, h, fillLevel:0.3..0.85, color, waveColor?, bubbleFlowId? }
- gear: { id, kind:"gear", layer:"mechanics", cx, cy, r, teeth:8..12, color, flowId?, speed:2 }
- particles: { id, kind:"particles", layer, x, y, spreadX, travelX?, travelY, color, style:"steam"|"bubbles"|"sparks"|"waves"|"drops"|"flames", flowId?, count:4..6, visibleInScenes? }
- arrow: { id, kind:"arrow", layer:"foreground", x1, y1, x2, y2, color, strokeWidth:6..8, flowId?, label?, visibleInScenes? }
- text: { id, kind:"text", layer:"foreground", x, y, text, size:22..32, color?, pillColor?:"#FFFDF7", visibleInScenes? }
- zoomInset: { id, kind:"zoomInset", layer:"foreground", cx, cy, r:115..155, anchorX, anchorY, title:"Nome curto", bgColor:"#FFFDF7", visibleInScenes:["scene_02"], elements:[ ... filhos em coordenadas absolutas centradas em (cx, cy) dentro de r*0.72 ... ] }

ANIMAÇÃO ORGÂNICA ("motion"):
- "flap": bater asa/alavanca (informe pivotX, pivotY exatos e use o MESMO pivot em detalhes da asa); "pulse": pulsar; "sway": balançar; evite "bob" isolado em só parte do corpo.

PALETA HAND-DRAWN HARMONIOSA:
- Céu/Água/Ar: #DCEFFB, #7DD3FC, #48A0F5, #2E86DE
- Quente/Músculo/Força/Fogo: #FF6B4A, #F4A261, #FFE066, #EF476F
- Verde/Natureza/Sustentação: #2A9D8F, #A3DE83
- Neutros/Ossos/Madeira/Metal: #FFFDF7, #F6EFE6, #F8FAFC, #E2E8F0, #CBD5E1, #94A3B8, #F9E5B4, #D9B791, #C68B59, #7C4A2D
`;
