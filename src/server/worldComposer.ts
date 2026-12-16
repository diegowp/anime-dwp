import { estimateNarrationDurationSec } from '../shared/timeline';
import type { ProjectSpec, SceneMood, SceneSpec } from '../shared/types';
import type {
  DslZoomInsetElement,
  PrefabAssetSpec,
  PrefabSurfaceSpec,
  WorldElement,
} from '../shared/worldDsl';

/* ------------------------------------------------------------------ */
/* Geometry helpers (generic transform for any DSL element)           */
/* ------------------------------------------------------------------ */

type PointMap = (x: number, y: number) => [number, number];

const r1 = (n: number) => Math.round(n * 10) / 10;

/** Transforms an absolute SVG path made only of M/L/C/Q/Z commands. Returns null when unsupported. */
function transformPathD(d: string, map: PointMap): string | null {
  const tokens = d.match(/[A-Za-z]|-?\d*\.?\d+(?:e-?\d+)?/g);
  if (!tokens) return null;
  if (tokens.some((t) => /^[A-Za-z]$/.test(t) && !/^[MLCQZ]$/.test(t))) return null;

  const out: string[] = [];
  let pendingX: number | null = null;
  for (const tok of tokens) {
    if (/^[A-Za-z]$/.test(tok)) {
      out.push(tok);
      pendingX = null;
      continue;
    }
    const n = Number(tok);
    if (pendingX === null) {
      pendingX = n;
    } else {
      const [nx, ny] = map(pendingX, n);
      out.push(`${r1(nx)} ${r1(ny)}`);
      pendingX = null;
    }
  }
  return out.join(' ');
}

/** Applies a point map + uniform size scale `k` to an element (deep for zoomInset children). */
export function transformElement(el: WorldElement, map: PointMap, k: number): void {
  const e = el as unknown as Record<string, unknown>;
  const num = (key: string) => (typeof e[key] === 'number' ? (e[key] as number) : undefined);

  if (num('pivotX') !== undefined && num('pivotY') !== undefined) {
    const [px, py] = map(num('pivotX')!, num('pivotY')!);
    e.pivotX = r1(px);
    e.pivotY = r1(py);
  }

  switch (el.kind) {
    case 'rect':
    case 'liquid': {
      const [nx, ny] = map(el.x, el.y);
      el.x = r1(nx);
      el.y = r1(ny);
      el.w = r1(el.w * k);
      el.h = r1(el.h * k);
      if (typeof el.rx === 'number') el.rx = r1(el.rx * k);
      break;
    }
    case 'circle':
    case 'gear': {
      const [nx, ny] = map(el.cx, el.cy);
      el.cx = r1(nx);
      el.cy = r1(ny);
      el.r = r1(el.r * k);
      break;
    }
    case 'ellipse': {
      const [nx, ny] = map(el.cx, el.cy);
      el.cx = r1(nx);
      el.cy = r1(ny);
      el.rx = r1(el.rx * k);
      el.ry = r1(el.ry * k);
      break;
    }
    case 'polygon':
      el.points = el.points.map(([x, y]) => {
        const [nx, ny] = map(x, y);
        return [r1(nx), r1(ny)] as [number, number];
      });
      break;
    case 'pipe':
      el.points = el.points.map(([x, y]) => {
        const [nx, ny] = map(x, y);
        return [r1(nx), r1(ny)] as [number, number];
      });
      if (typeof el.width === 'number') el.width = r1(el.width * k);
      break;
    case 'line':
    case 'arrow': {
      const [ax, ay] = map(el.x1, el.y1);
      const [bx, by] = map(el.x2, el.y2);
      el.x1 = r1(ax);
      el.y1 = r1(ay);
      el.x2 = r1(bx);
      el.y2 = r1(by);
      break;
    }
    case 'path': {
      const nd = transformPathD(el.d, map);
      if (nd) el.d = nd;
      break;
    }
    case 'curveFlow': {
      const nd = transformPathD(el.d, map);
      if (nd) el.d = nd;
      if (el.labelX !== undefined && el.labelY !== undefined) {
        const [lx, ly] = map(el.labelX, el.labelY);
        el.labelX = r1(lx);
        el.labelY = r1(ly);
      }
      break;
    }
    case 'text': {
      const [nx, ny] = map(el.x, el.y);
      el.x = r1(nx);
      el.y = r1(ny);
      if (typeof el.size === 'number') el.size = r1(el.size * k);
      break;
    }
    case 'particles': {
      const [nx, ny] = map(el.x, el.y);
      el.x = r1(nx);
      el.y = r1(ny);
      el.spreadX = r1(el.spreadX * k);
      el.travelY = r1(el.travelY * k);
      if (typeof el.travelX === 'number') el.travelX = r1(el.travelX * k);
      break;
    }
    case 'zoomInset': {
      const [nx, ny] = map(el.cx, el.cy);
      el.cx = r1(nx);
      el.cy = r1(ny);
      el.r = r1(el.r * k);
      el.elements.forEach((child) => transformElement(child, map, k));
      break;
    }
    default:
      break;
  }
}

/* ------------------------------------------------------------------ */
/* Per-scene annotation budget (max 2 text-like annotations)          */
/* ------------------------------------------------------------------ */

function isVisibleInScene(el: WorldElement, sceneId: string): boolean {
  return !el.visibleInScenes || el.visibleInScenes.length === 0 || el.visibleInScenes.includes(sceneId);
}

function hideInScene(el: WorldElement, sceneId: string, allSceneIds: string[]): void {
  const base = el.visibleInScenes && el.visibleInScenes.length > 0 ? el.visibleInScenes : allSceneIds;
  el.visibleInScenes = base.filter((id) => id !== sceneId);
}

const MAX_ANNOTATIONS_PER_SCENE = 2;
const MAX_INSET_RADIUS = 120;

function enforceAnnotationBudget(project: ProjectSpec, warnings: string[]): void {
  const decl = project.world.declarative;
  if (!decl) return;
  const allSceneIds = project.scenes.map((s) => s.id);

  for (const scene of project.scenes) {
    type Item = { el: WorldElement; kind: 'inset' | 'text' | 'curveLabel' | 'arrowLabel'; priority: number };
    const items: Item[] = [];
    for (const el of decl.elements) {
      if (!isVisibleInScene(el, scene.id)) continue;
      if (el.kind === 'zoomInset') items.push({ el, kind: 'inset', priority: 3 });
      else if (el.kind === 'text') items.push({ el, kind: 'text', priority: 2 });
      else if (el.kind === 'curveFlow' && el.label) items.push({ el, kind: 'curveLabel', priority: 1 });
      else if (el.kind === 'arrow' && el.label) items.push({ el, kind: 'arrowLabel', priority: 1 });
    }

    // Only ONE magnifying lens per scene
    const insets = items.filter((i) => i.kind === 'inset');
    for (const extra of insets.slice(1)) {
      hideInScene(extra.el, scene.id, allSceneIds);
      warnings.push(`Auto-fix: lupa extra "${extra.el.id}" ocultada na cena "${scene.id}" (máximo 1 lupa por cena).`);
      items.splice(items.indexOf(extra), 1);
    }

    const sorted = [...items].sort((a, b) => b.priority - a.priority);
    const dropped = sorted.slice(MAX_ANNOTATIONS_PER_SCENE);
    for (const item of dropped) {
      if (item.kind === 'curveLabel' || item.kind === 'arrowLabel') {
        const target = item.el as { label?: string; labelX?: number; labelY?: number };
        target.label = undefined;
        warnings.push(`Auto-fix: rótulo de "${item.el.id}" removido na cena "${scene.id}" (limite de ${MAX_ANNOTATIONS_PER_SCENE} anotações por cena).`);
      } else {
        hideInScene(item.el, scene.id, allSceneIds);
        warnings.push(`Auto-fix: "${item.el.id}" ocultado na cena "${scene.id}" (limite de ${MAX_ANNOTATIONS_PER_SCENE} anotações por cena).`);
      }
    }
  }

  // Drop elements that became invisible in every scene
  decl.elements = decl.elements.filter(
    (el) => !(el.visibleInScenes && el.visibleInScenes.length === 0)
  );
}

/* ------------------------------------------------------------------ */
/* Magnifying lens sizing + safe placement                            */
/* ------------------------------------------------------------------ */

interface Circle {
  x: number;
  y: number;
  r: number;
}

interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

function circleHitsRect(c: Circle, rc: Rect): boolean {
  const nx = Math.max(rc.x0, Math.min(c.x, rc.x1));
  const ny = Math.max(rc.y0, Math.min(c.y, rc.y1));
  return Math.hypot(c.x - nx, c.y - ny) < c.r;
}

function professorScreenRect(scene: SceneSpec): Rect {
  const p = scene.professor;
  const s = p.scale || 0.95;
  return {
    x0: p.x - 105 * s - 18,
    x1: p.x + 110 * s + 18,
    y0: p.y - 160 * s - 18,
    y1: p.y + 140 * s + 18,
  };
}

function worldTextRect(el: WorldElement): Rect | null {
  if (el.kind === 'text') {
    const sz = el.size ?? 28;
    const w = el.text.length * sz * 0.56 + 26;
    const h = sz + 16;
    return { x0: el.x - w / 2, x1: el.x + w / 2, y0: el.y - h * 0.68, y1: el.y + h * 0.32 };
  }
  if (el.kind === 'curveFlow' && el.label && el.labelX !== undefined && el.labelY !== undefined) {
    const w = el.label.length * 13.6 + 28;
    return { x0: el.labelX - w / 2, x1: el.labelX + w / 2, y0: el.labelY - 19, y1: el.labelY + 15 };
  }
  return null;
}

function relocateAndResizeInsets(project: ProjectSpec, warnings: string[]): void {
  const decl = project.world.declarative;
  if (!decl) return;

  for (const el of decl.elements) {
    if (el.kind !== 'zoomInset') continue;
    const inset = el as DslZoomInsetElement;

    // 1) Size cap
    if (inset.r > MAX_INSET_RADIUS) {
      const k = MAX_INSET_RADIUS / inset.r;
      const cx = inset.cx;
      const cy = inset.cy;
      inset.elements.forEach((child) =>
        transformElement(child, (x, y) => [cx + (x - cx) * k, cy + (y - cy) * k], k)
      );
      inset.r = MAX_INSET_RADIUS;
      warnings.push(`Auto-fix: lupa "${inset.id}" reduzida para raio ${MAX_INSET_RADIUS} (estava grande demais e poluía o quadro).`);
    }
    if (inset.title && inset.title.length > 22) {
      inset.title = inset.title.slice(0, 21).replace(/\s+\S*$/, '') || inset.title.slice(0, 21);
    }

    // 2) Safe placement in screen space for the first scene where it is visible
    const sceneIds =
      inset.visibleInScenes && inset.visibleInScenes.length > 0
        ? inset.visibleInScenes
        : project.scenes.map((s) => s.id);
    const scenes = sceneIds
      .map((id) => project.scenes.find((s) => s.id === id))
      .filter((s): s is SceneSpec => Boolean(s));
    if (scenes.length === 0) continue;

    const toScreen = (sc: SceneSpec, x: number, y: number): [number, number] => [
      (x - sc.camera.x) * sc.camera.zoom + 540,
      (y - sc.camera.y) * sc.camera.zoom + 960,
    ];

    const obstacles = (sc: SceneSpec): Rect[] =>
      decl.elements
        .filter((o) => o.id !== inset.id && isVisibleInScene(o, sc.id))
        .map(worldTextRect)
        .filter((rc): rc is Rect => rc !== null);

    const otherInsets = (sc: SceneSpec): Circle[] =>
      decl.elements
        .filter((o): o is DslZoomInsetElement => o.kind === 'zoomInset' && o.id !== inset.id && isVisibleInScene(o, sc.id))
        .map((o) => ({ x: o.cx, y: o.cy, r: o.r + 12 }));

    const isValidAt = (cx: number, cy: number): boolean => {
      for (const sc of scenes) {
        const z = sc.camera.zoom;
        const [sx, sy] = toScreen(sc, cx, cy);
        const R = inset.r * z;
        const titleH = inset.title ? 48 * z : 0;
        if (sx - R < 22 || sx + R > 1058) return false;
        if (sy - R - titleH < 300) return false; // title card + "Cena X/N" badge
        if (sy + R > 1470) return false; // captions + progress bar
        if (circleHitsRect({ x: sx, y: sy, r: R }, professorScreenRect(sc))) return false;
        for (const rc of obstacles(sc)) {
          if (circleHitsRect({ x: cx, y: cy, r: inset.r + 10 }, rc)) return false;
        }
        for (const oc of otherInsets(sc)) {
          if (Math.hypot(oc.x - cx, oc.y - cy) < oc.r + inset.r + 8) return false;
        }
      }
      return true;
    };

    if (isValidAt(inset.cx, inset.cy)) continue;

    let best: { x: number; y: number; d: number } | null = null;
    for (let dist = 30; dist <= 520 && !best; dist += 30) {
      for (let a = 0; a < 24; a++) {
        const ang = (a / 24) * Math.PI * 2;
        const x = inset.cx + Math.cos(ang) * dist;
        const y = inset.cy + Math.sin(ang) * dist;
        if (!isValidAt(x, y)) continue;
        // prefer positions close to the anchor so the dashed connector stays short
        const d = dist + Math.hypot(x - inset.anchorX, y - inset.anchorY) * 0.35;
        if (!best || d < best.d) best = { x, y, d };
      }
    }

    if (best) {
      const dx = best.x - inset.cx;
      const dy = best.y - inset.cy;
      const moved = (x: number, y: number): [number, number] => [x + dx, y + dy];
      const { anchorX, anchorY } = inset;
      transformElement(inset, moved, 1);
      inset.anchorX = anchorX;
      inset.anchorY = anchorY;
      warnings.push(
        `Auto-fix: lupa "${inset.id}" reposicionada (${Math.round(dx)}, ${Math.round(dy)}) para não cobrir Professor, legendas, título ou outros rótulos.`
      );
    } else {
      warnings.push(`Aviso: não foi encontrado local totalmente seguro para a lupa "${inset.id}".`);
    }
  }
}

/* ------------------------------------------------------------------ */
/* Night / lamp mood heuristics                                       */
/* ------------------------------------------------------------------ */

function fold(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

const NIGHT_TOPIC = /\b(noite|noturn\w*|escuro|escurid\w*|dormir|madrugada|luar)\b/;
const NIGHT_SCENE =
  /\b(noite|noturn\w*|escur\w*|dorm\w*|sono|madrugada|luar|lua|sombr\w*|breu|pesadelo|panico)\b/;
const LAMP_SCENE = /(luz noturna|luz fraca|abajur|luminaria|lampada|lanterna|luz suave)/;

function applyMoodHeuristics(project: ProjectSpec, warnings: string[]): void {
  if (project.scenes.some((s) => s.mood)) return;

  const topicText = fold(`${project.meta.topic} ${project.meta.title}`);
  if (!NIGHT_TOPIC.test(topicText)) {
    project.scenes.forEach((s) => (s.mood = 'day'));
    return;
  }

  const moods: SceneMood[] = project.scenes.map((s) => {
    const text = fold(`${s.title} ${s.narration}`);
    if (LAMP_SCENE.test(text)) return 'night_lamp';
    if (NIGHT_SCENE.test(text)) return 'night';
    return 'day';
  });

  // Fill gaps between night scenes and keep the lamp on after it was lit
  for (let i = 0; i < moods.length; i++) {
    const prevNight = i > 0 && moods[i - 1] !== 'day';
    const nextNight = moods.slice(i + 1).some((m) => m !== 'day');
    if (moods[i] === 'day' && prevNight && nextNight) moods[i] = 'night';
  }
  const lampIdx = moods.indexOf('night_lamp');
  if (lampIdx >= 0) {
    for (let i = lampIdx + 1; i < moods.length; i++) {
      if (moods[i] === 'night') moods[i] = 'night_lamp';
    }
  }

  project.scenes.forEach((s, i) => (s.mood = moods[i]));
  warnings.push(`Auto-fix: ambiente noturno aplicado às cenas (${moods.join(', ')}).`);
}

/* ------------------------------------------------------------------ */
/* Cutaway window sizing                                              */
/* ------------------------------------------------------------------ */

/** Warns about "mustShowObjects" (props like a cover or night light) missing from the drawing. */
export function auditMustShowObjects(
  project: ProjectSpec,
  plan: Array<{ id: string; mustShowObjects?: string[] }>
): string[] {
  const decl = project.world.declarative;
  if (!decl) return [];
  const warnings: string[] = [];
  const props = decl.elements.filter((e) => /^prop_/i.test(e.id));

  for (const p of plan) {
    const needed = (p.mustShowObjects ?? []).filter(Boolean);
    if (needed.length === 0) continue;
    const visibleProps = props.filter((e) => isVisibleInScene(e, p.id));
    if (visibleProps.length < needed.length) {
      warnings.push(
        `Objeto(s) citado(s) na narração da cena "${p.id}" sem desenho visível: ${needed.join(', ')} (esperado elemento id "prop_*" visível nessa cena).`
      );
    }
  }
  return warnings;
}

/**
 * Estimates total video duration in seconds from narration text + padding before TTS runs.
 */
export function estimateScriptDurationSec(
  scenes: Array<{ narration: string; paddingSec?: number }>,
  lastPaddingSec = 0.7
): number {
  return scenes.reduce((sum, sc, idx) => {
    const pad = sc.paddingSec ?? (idx === scenes.length - 1 ? lastPaddingSec : 0.45);
    return sum + estimateNarrationDurationSec(sc.narration) + pad;
  }, 0);
}

/**
 * Deterministically translates (el.stateGroup, el.stateValue) + each scene's activeStates
 * into exact `visibleInScenes` arrays, guaranteeing mutual exclusivity across states.
 */
export function resolveStateGroupsToScenes(
  elements: WorldElement[],
  scenesPlan: Array<{ id: string; activeStates?: Record<string, string> }>
): string[] {
  const warnings: string[] = [];
  const usedValues = new Map<string, Set<string>>();

  for (const el of elements) {
    if (!el.stateGroup || !el.stateValue) continue;
    const grp = el.stateGroup;
    const val = el.stateValue;
    if (!usedValues.has(grp)) usedValues.set(grp, new Set());
    usedValues.get(grp)!.add(val);

    const matchingScenes = scenesPlan
      .filter((sc) => sc.activeStates?.[grp] === val)
      .map((sc) => sc.id);

    el.visibleInScenes = matchingScenes;
    if (el.kind === 'zoomInset') {
      el.elements.forEach((child) => {
        if (!child.visibleInScenes) child.visibleInScenes = matchingScenes;
      });
    }
  }

  // Warn if a scene requests a stateValue that no element actually implemented
  for (const sc of scenesPlan) {
    for (const [grp, val] of Object.entries(sc.activeStates ?? {})) {
      if (!val || val === 'none' || val === 'nenhum') continue;
      if (!usedValues.get(grp)?.has(val)) {
        warnings.push(
          `Estado "${grp}=${val}" ativo na cena "${sc.id}" não possui nenhum elemento desenhado com stateGroup="${grp}" e stateValue="${val}".`
        );
      }
    }
  }

  return warnings;
}

/**
 * Ensures mutually-exclusive stateGroup variants never overlap in any scene, and keeps
 * `success` scenes free of red/alert arrows or stray question marks.
 */
function enforceStateAndOutcomeIntegrity(project: ProjectSpec, warnings: string[]): void {
  const decl = project.world.declarative;
  if (!decl) return;

  const hasPrefabs = Boolean(decl.prefabs && Object.keys(decl.prefabs).length > 0);
  const hasAnyActiveStates = project.scenes.some(
    (sc) => sc.activeStates && Object.keys(sc.activeStates).length > 0
  );
  if (hasAnyActiveStates && !hasPrefabs) {
    warnings.push(...resolveStateGroupsToScenes(decl.elements, project.scenes));
  }

  // Keep Scene 1 hook free of zoomInsets when the project has multiple scenes
  const scene1Id = project.scenes[0]?.id;
  if (scene1Id && project.scenes.length > 1) {
    const laterScenes = project.scenes.slice(1).map((s) => s.id);
    for (const el of decl.elements) {
      if (el.kind !== 'zoomInset') continue;
      if (!el.visibleInScenes || el.visibleInScenes.length === 0) {
        el.visibleInScenes = laterScenes;
        warnings.push(`Auto-fix: lupa "${el.id}" movida para depois da Cena 1.`);
      } else if (el.visibleInScenes.includes(scene1Id)) {
        el.visibleInScenes = el.visibleInScenes.filter((sid) => sid !== scene1Id);
        warnings.push(`Auto-fix: lupa "${el.id}" removida da Cena 1 para manter abertura limpa.`);
      }
    }
  }

  // On scenes explicitly marked outcome === 'success', ensure alert arrows/question marks are hidden
  const successSceneIds = new Set(
    project.scenes.filter((s) => s.outcome === 'success').map((s) => s.id)
  );
  if (successSceneIds.size > 0) {
    const nonSuccessIds = project.scenes
      .filter((s) => s.outcome !== 'success')
      .map((s) => s.id);
    for (const el of decl.elements) {
      if (
        (el.kind === 'arrow' || el.kind === 'particles') &&
        /susto|alerta|impact|stress|erro|falha|tremor/i.test(el.id)
      ) {
        const cur = el.visibleInScenes && el.visibleInScenes.length > 0
          ? el.visibleInScenes
          : nonSuccessIds;
        const filtered = cur.filter((sid) => !successSceneIds.has(sid));
        if (filtered.length !== cur.length) {
          el.visibleInScenes = filtered;
          warnings.push(`Auto-fix: alerta "${el.id}" ocultado na cena de solução (outcome=success).`);
        }
      }
    }
  }
}

function keepTextsClearAndInsideCutaway(project: ProjectSpec, warnings: string[]): void {
  const decl = project.world.declarative;
  if (!decl) return;

  // 1. Keep interior text labels strictly inside cutawayZone bounds so clipPath never slices words
  if (decl.cutawayZone && decl.cutawayZone.points.length >= 3) {
    const xs = decl.cutawayZone.points.map((p) => p[0]);
    const ys = decl.cutawayZone.points.map((p) => p[1]);
    const czMinX = Math.min(...xs);
    const czMaxX = Math.max(...xs);
    const czMinY = Math.min(...ys);
    const czMaxY = Math.max(...ys);

    for (const el of decl.elements) {
      if (el.kind !== 'text' || el.layer !== 'interior') continue;
      const sz = el.size ?? 24;
      const halfW = (el.text.length * sz * 0.56 + 26) / 2;
      const minAllowedX = czMinX + halfW + 10;
      const maxAllowedX = czMaxX - halfW - 10;
      const clampedX =
        minAllowedX <= maxAllowedX
          ? Math.max(minAllowedX, Math.min(maxAllowedX, el.x))
          : (czMinX + czMaxX) / 2;
      const clampedY = Math.max(czMinY + 28, Math.min(czMaxY - 14, el.y));
      if (Math.abs(clampedX - el.x) > 1 || Math.abs(clampedY - el.y) > 1) {
        el.x = Math.round(clampedX);
        el.y = Math.round(clampedY);
        warnings.push(`Auto-fix: texto interno "${el.id}" centralizado dentro do cutaway para não ser cortado.`);
      }
    }
  }

  // 2. Compute core protagonist bounding box (excluding large containers like cage/house/perch/feeders)
  const subjectBoxes: Rect[] = [];
  for (const el of decl.elements) {
    if (el.layer !== 'exterior') continue;
    if (/cage|gaiola|viveiro|house|casa|perch|poleiro|feeder|comedouro|tray|bandeja|roof|base|bar/i.test(el.id)) {
      continue;
    }
    let box: Rect | null = null;
    if (el.kind === 'circle') box = { x0: el.cx - el.r, x1: el.cx + el.r, y0: el.cy - el.r, y1: el.cy + el.r };
    else if (el.kind === 'ellipse') box = { x0: el.cx - el.rx, x1: el.cx + el.rx, y0: el.cy - el.ry, y1: el.cy + el.ry };
    else if (el.kind === 'rect') box = { x0: el.x, x1: el.x + el.w, y0: el.y, y1: el.y + el.h };
    if (box && box.x1 - box.x0 < 280 && box.y1 - box.y0 < 280) {
      subjectBoxes.push(box);
    }
  }

  // If Prefab mode is active and decl.elements has no exterior shapes, derive character bounds from instances
  if (subjectBoxes.length === 0 && decl.prefabs) {
    for (const sc of project.scenes) {
      for (const inst of sc.instances ?? []) {
        const pf = decl.prefabs[inst.ref];
        if (pf?.kind === 'character') {
          const r = 85 * (inst.scale ?? 1);
          subjectBoxes.push({ x0: inst.x - r, x1: inst.x + r, y0: inst.y - r, y1: inst.y + r });
        }
      }
    }
  }

  const subjRect: Rect | null =
    subjectBoxes.length > 0
      ? {
          x0: Math.min(...subjectBoxes.map((b) => b.x0)),
          y0: Math.min(...subjectBoxes.map((b) => b.y0)),
          x1: Math.max(...subjectBoxes.map((b) => b.x1)),
          y1: Math.max(...subjectBoxes.map((b) => b.y1)),
        }
      : null;

  // 3. Nudge foreground text pills / curveFlow labels away from protagonist & zoomInsets
  const insets = decl.elements.filter((e): e is DslZoomInsetElement => e.kind === 'zoomInset');

  for (const el of decl.elements) {
    if (el.layer !== 'foreground') continue;

    if (el.kind === 'text') {
      const rc = worldTextRect(el);
      if (rc && subjRect) {
        const overlapsSubject =
          rc.x0 < subjRect.x1 && rc.x1 > subjRect.x0 && rc.y0 < subjRect.y1 && rc.y1 > subjRect.y0;
        if (overlapsSubject) {
          el.y = Math.max(350, Math.round(subjRect.y0 - 32));
          warnings.push(`Auto-fix: balão "${el.id}" movido para acima do protagonista para não cobrir o desenho.`);
        }
      }
      for (const inset of insets) {
        const sharesScene = project.scenes.some(
          (sc) => isVisibleInScene(el, sc.id) && isVisibleInScene(inset, sc.id)
        );
        if (!sharesScene) continue;
        const curRc = worldTextRect(el);
        if (curRc && circleHitsRect({ x: inset.cx, y: inset.cy, r: inset.r + 14 }, curRc)) {
          const goAbove = el.y <= inset.cy;
          el.y = Math.max(
            350,
            Math.min(1360, Math.round(goAbove ? inset.cy - inset.r - 48 : inset.cy + inset.r + 36))
          );
          warnings.push(`Auto-fix: balão "${el.id}" afastado da lupa "${inset.id}".`);
        }
      }
    }

    if (el.kind === 'curveFlow' && el.label && el.labelX !== undefined && el.labelY !== undefined) {
      for (const inset of insets) {
        const sharesScene = project.scenes.some(
          (sc) => isVisibleInScene(el, sc.id) && isVisibleInScene(inset, sc.id)
        );
        if (!sharesScene) continue;
        const curRc = worldTextRect(el);
        if (curRc && circleHitsRect({ x: inset.cx, y: inset.cy, r: inset.r + 14 }, curRc)) {
          el.labelY = Math.min(1360, Math.round(inset.cy + inset.r + 34));
          warnings.push(`Auto-fix: rótulo da curva "${el.id}" afastado da lupa "${inset.id}".`);
        }
      }
    }
  }
}

function elementYExtent(el: WorldElement): { minY: number; maxY: number; minX: number; maxX: number } | null {
  switch (el.kind) {
    case 'rect':
    case 'liquid':
      return { minX: el.x, maxX: el.x + el.w, minY: el.y, maxY: el.y + el.h };
    case 'circle':
    case 'gear':
      return { minX: el.cx - el.r, maxX: el.cx + el.r, minY: el.cy - el.r, maxY: el.cy + el.r };
    case 'ellipse':
      return { minX: el.cx - el.rx, maxX: el.cx + el.rx, minY: el.cy - el.ry, maxY: el.cy + el.ry };
    case 'polygon':
    case 'pipe': {
      if (el.points.length === 0) return null;
      const xs = el.points.map((p) => p[0]);
      const ys = el.points.map((p) => p[1]);
      return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
    }
    case 'line':
    case 'arrow':
      return {
        minX: Math.min(el.x1, el.x2),
        maxX: Math.max(el.x1, el.x2),
        minY: Math.min(el.y1, el.y2),
        maxY: Math.max(el.y1, el.y2),
      };
    case 'path': {
      const nums = el.d.match(/-?\d+(\.\d+)?/g)?.map(Number) ?? [];
      const xs: number[] = [];
      const ys: number[] = [];
      for (let i = 0; i + 1 < nums.length; i += 2) {
        xs.push(nums[i]);
        ys.push(nums[i + 1]);
      }
      if (xs.length === 0) return null;
      return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
    }
    default:
      return null;
  }
}

function inferPrefabBaseY(prefab: PrefabAssetSpec, viewName: string): number {
  if (typeof prefab.baseY === 'number' && Number.isFinite(prefab.baseY)) {
    return prefab.baseY;
  }
  const els = prefab.views[viewName] ?? Object.values(prefab.views)[0] ?? [];
  let maxY = -Infinity;
  for (const el of els) {
    if (el.layer === 'background') continue;
    const ext = elementYExtent(el);
    if (ext && ext.maxY > maxY) maxY = ext.maxY;
  }
  return Number.isFinite(maxY) ? maxY : 60;
}

function inferPrefabSurfaces(prefab: PrefabAssetSpec): Record<string, PrefabSurfaceSpec> {
  const out: Record<string, PrefabSurfaceSpec> = { ...(prefab.surfaces ?? {}) };
  const surfaceNameRe = /mesa|table|bancada|balcao|chao|floor|ground|poleiro|perch|prateleira|shelf|tampo|cuba|pia|sink/i;

  for (const els of Object.values(prefab.views)) {
    for (const el of els) {
      if (el.kind !== 'rect' && el.kind !== 'polygon' && el.kind !== 'line') continue;
      const ext = elementYExtent(el);
      if (!ext) continue;
      const width = ext.maxX - ext.minX;
      const isNamedSurface = surfaceNameRe.test(el.id);
      const isSceneryTable =
        prefab.kind === 'scenery' && el.kind === 'rect' && width >= 260 && ext.minY >= 620 && ext.minY <= 1320 && ext.maxY - ext.minY <= 260;

      if (isNamedSurface || isSceneryTable) {
        const key = el.id.toLowerCase();
        if (!out[key]) {
          out[key] = { y: ext.minY, minX: ext.minX, maxX: ext.maxX };
        }
        // Provide convenient generic alias "mesa" / "superficie" when scenery has a table
        if (isSceneryTable && !out.mesa) {
          out.mesa = { y: ext.minY, minX: ext.minX, maxX: ext.maxX };
        }
      }
    }
  }
  return out;
}

function findMatchingSurface(
  surfaces: Record<string, PrefabSurfaceSpec>,
  requested: string
): PrefabSurfaceSpec | undefined {
  if (surfaces[requested]) return surfaces[requested];
  const reqNorm = requested.toLowerCase().trim();
  for (const [k, v] of Object.entries(surfaces)) {
    const kLow = k.toLowerCase();
    if (kLow.includes(reqNorm) || reqNorm.includes(kLow)) return v;
  }
  return Object.values(surfaces)[0];
}

function validateAndFixSceneInstances(project: ProjectSpec, warnings: string[]): void {
  const decl = project.world.declarative;
  if (!decl?.prefabs) return;

  // 1. Strip text elements accidentally placed inside character/object prefabs so they can't overlap or bypass budgets
  for (const prefab of Object.values(decl.prefabs)) {
    if (prefab.kind === 'scenery') continue;
    let stripped = 0;
    for (const [vName, els] of Object.entries(prefab.views)) {
      const kept = els.filter((e) => e.kind !== 'text');
      stripped += els.length - kept.length;
      prefab.views[vName] = kept;
    }
    if (prefab.states) {
      for (const [sName, els] of Object.entries(prefab.states)) {
        const kept = els.filter((e) => e.kind !== 'text');
        stripped += els.length - kept.length;
        prefab.states[sName] = kept;
      }
    }
    if (stripped > 0) {
      warnings.push(`Auto-fix: removidos ${stripped} textos internos do prefab "${prefab.id}" para evitar sobreposição.`);
    }
  }

  for (const sc of project.scenes) {
    if (!sc.instances || sc.instances.length === 0) continue;
    const valid: typeof sc.instances = [];
    for (const inst of sc.instances) {
      const prefab = decl.prefabs[inst.ref];
      if (!prefab) {
        warnings.push(`Auto-fix: instância "${inst.id}" na cena "${sc.id}" removida (prefab "${inst.ref}" inexistente).`);
        continue;
      }
      if (!prefab.views[inst.view]) {
        const firstView = Object.keys(prefab.views)[0];
        if (!firstView) continue;
        warnings.push(`Auto-fix: vista "${inst.view}" de "${inst.ref}" ajustada para "${firstView}" na cena "${sc.id}".`);
        inst.view = firstView;
      }
      if (inst.state && (!prefab.states || !prefab.states[inst.state])) {
        inst.state = undefined;
      }
      valid.push(inst);
    }
    sc.instances = valid;

    // 2. Resolve logical mountOn surface attachments in topological passes (scenery -> object -> character)
    const byId = new Map(valid.map((i) => [i.id, i]));
    for (let pass = 0; pass < 3; pass++) {
      for (const inst of valid) {
        if (!inst.mountOn) continue;
        const parent = byId.get(inst.mountOn.instanceId);
        if (!parent) continue;
        const parentPrefab = decl.prefabs[parent.ref];
        const childPrefab = decl.prefabs[inst.ref];
        if (!parentPrefab || !childPrefab || childPrefab.kind === 'scenery') continue;

        const parentSurfaces = inferPrefabSurfaces(parentPrefab);
        const surf = findMatchingSurface(parentSurfaces, inst.mountOn.surface);
        if (!surf) continue;

        const parentScale = parent.scale ?? 1;
        const childScale = inst.scale ?? 1;
        const surfWorldY =
          parentPrefab.kind === 'scenery' ? surf.y : parent.y + surf.y * parentScale;
        const surfMinX =
          parentPrefab.kind === 'scenery' ? surf.minX : parent.x + surf.minX * parentScale;
        const surfMaxX =
          parentPrefab.kind === 'scenery' ? surf.maxX : parent.x + surf.maxX * parentScale;

        const childBaseY = inferPrefabBaseY(childPrefab, inst.view);
        const snappedY = Math.round(surfWorldY - childBaseY * childScale + (inst.mountOn.offsetY ?? 0));
        inst.y = Math.max(260, Math.min(1440, snappedY));

        if (surfMaxX - surfMinX > 60) {
          inst.x = Math.round(Math.max(surfMinX + 24, Math.min(surfMaxX - 24, inst.x)));
        }
      }
    }
  }
}

/** Entry point called from lintAndAutoFixProject (after all other guardrails). */
export function applyCompositionGuardrails(project: ProjectSpec): string[] {
  const warnings: string[] = [];
  const decl = project.world.declarative;
  if (!decl) return warnings;

  validateAndFixSceneInstances(project, warnings);
  enforceStateAndOutcomeIntegrity(project, warnings);
  applyMoodHeuristics(project, warnings);
  keepTextsClearAndInsideCutaway(project, warnings);
  enforceAnnotationBudget(project, warnings);
  relocateAndResizeInsets(project, warnings);
  return warnings;
}
