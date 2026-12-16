import { normalizeWord, tokenizeNarration } from '../shared/timeline';
import type { ProfessorPose, ProjectSpec } from '../shared/types';
import type { WorldElement } from '../shared/worldDsl';
import { applyCompositionGuardrails } from './worldComposer';

interface BBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

function hexLuminance(hex?: string): number | null {
  if (!hex || !/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(hex.trim())) return null;
  let clean = hex.trim().slice(1);
  if (clean.length === 3) {
    clean = clean
      .split('')
      .map((c) => c + c)
      .join('');
  }
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function getElementBounds(el: WorldElement): BBox | null {
  switch (el.kind) {
    case 'rect':
    case 'liquid':
      return { minX: el.x, minY: el.y, maxX: el.x + el.w, maxY: el.y + el.h };
    case 'circle':
    case 'gear':
    case 'zoomInset':
      return { minX: el.cx - el.r, minY: el.cy - el.r, maxX: el.cx + el.r, maxY: el.cy + el.r };
    case 'ellipse':
      return { minX: el.cx - el.rx, minY: el.cy - el.ry, maxX: el.cx + el.rx, maxY: el.cy + el.ry };
    case 'polygon':
    case 'pipe': {
      if (el.points.length === 0) return null;
      const xs = el.points.map((p) => p[0]);
      const ys = el.points.map((p) => p[1]);
      return {
        minX: Math.min(...xs),
        minY: Math.min(...ys),
        maxX: Math.max(...xs),
        maxY: Math.max(...ys),
      };
    }
    case 'line':
    case 'arrow':
      return {
        minX: Math.min(el.x1, el.x2),
        minY: Math.min(el.y1, el.y2),
        maxX: Math.max(el.x1, el.x2),
        maxY: Math.max(el.y1, el.y2),
      };
    case 'path': {
      const nums = el.d.match(/-?\d+(\.\d+)?/g)?.map(Number) ?? [];
      if (nums.length < 4) return null;
      const xs: number[] = [];
      const ys: number[] = [];
      for (let i = 0; i + 1 < nums.length; i += 2) {
        if (nums[i] >= 0 && nums[i] <= 1200 && nums[i + 1] >= 0 && nums[i + 1] <= 1920) {
          xs.push(nums[i]);
          ys.push(nums[i + 1]);
        }
      }
      if (xs.length === 0) return null;
      return {
        minX: Math.min(...xs),
        minY: Math.min(...ys),
        maxX: Math.max(...xs),
        maxY: Math.max(...ys),
      };
    }
    default:
      return null;
  }
}

function mergeBounds(boxes: BBox[]): BBox | null {
  if (boxes.length === 0) return null;
  return {
    minX: Math.min(...boxes.map((b) => b.minX)),
    minY: Math.min(...boxes.map((b) => b.minY)),
    maxX: Math.max(...boxes.map((b) => b.maxX)),
    maxY: Math.max(...boxes.map((b) => b.maxY)),
  };
}

/**
 * Deterministic geometric & semantic guardrails applied before and after Vision QA:
 * 1. Removes ugly dark borders on large background backdrop rectangles.
 * 2. Lightens overly dark interior cavity backgrounds so hand-drawn anatomy stays crisp.
 * 3. Shrinks runaway cutawayZone polygons that accidentally swallow the entire exterior silhouette.
 * 4. Fixes decoupled partial-body `bob` / uncoupled wing feather `flap` motion.
 * 5. Guarantees flows tied to scene-visible elements are ACTUALLY activated (never left dormant!).
 * 6. Prevents physics arrows/curveFlows/text from leaking into Scene 1 hook.
 * 7. Ensures Professor stays visible with varied poses across scenes.
 */
export function lintAndAutoFixProject(project: ProjectSpec): string[] {
  const warnings: string[] = [];
  const decl = project.world.declarative;
  if (!decl) return warnings;

  // 1. Auto-fix huge dark-bordered background rects & dark cutaway cavity backgrounds
  for (const el of decl.elements) {
    if (
      el.layer === 'background' &&
      el.kind === 'rect' &&
      el.w > 650 &&
      el.h > 420 &&
      el.stroke !== 'none'
    ) {
      el.stroke = 'none';
      warnings.push(`Auto-fix: removida borda escura do retângulo gigante de fundo "${el.id}".`);
    }

    if (
      el.layer === 'interior' &&
      /cavity|cavidade|interior_bg|fundo_interno/i.test(el.id) &&
      'fill' in el &&
      typeof el.fill === 'string'
    ) {
      const lum = hexLuminance(el.fill);
      if (lum !== null && lum < 110) {
        el.fill = '#F6EFE6';
        warnings.push(
          `Auto-fix: cavidade interna "${el.id}" clareada para tom pastel suave (#F6EFE6) para melhor contraste hand-drawn.`
        );
      }
    }
  }

  // 2. Check exterior silhouette richness & cutaway containment
  const exteriorEls = decl.elements.filter((el) => el.layer === 'exterior');
  const hasPrefabs = Boolean(decl.prefabs && Object.keys(decl.prefabs).length > 0);
  if (!hasPrefabs && exteriorEls.length < 5) {
    warnings.push(
      `Exterior tem apenas ${exteriorEls.length} elementos — o objeto principal pode parecer simples demais.`
    );
  }

  const extBoxes = exteriorEls.map(getElementBounds).filter((b): b is BBox => b !== null);
  const extBounds = mergeBounds(extBoxes);

  if (decl.cutawayZone && decl.cutawayZone.points.length >= 3 && extBounds) {
    const czPts = decl.cutawayZone.points;
    const czMinX = Math.min(...czPts.map((p) => p[0]));
    const czMaxX = Math.max(...czPts.map((p) => p[0]));
    const czMinY = Math.min(...czPts.map((p) => p[1]));
    const czMaxY = Math.max(...czPts.map((p) => p[1]));

    const extW = Math.max(1, extBounds.maxX - extBounds.minX);
    const extH = Math.max(1, extBounds.maxY - extBounds.minY);
    const czW = czMaxX - czMinX;
    const czH = czMaxY - czMinY;

    if (czW > extW * 0.7 || czH > extH * 0.7) {
      const targetCenterX = (extBounds.minX + extBounds.maxX) / 2;
      const targetCenterY = (extBounds.minY + extBounds.maxY) / 2;
      const scaleX = czW > extW * 0.58 ? (extW * 0.56) / Math.max(1, czW) : 1;
      const scaleY = czH > extH * 0.58 ? (extH * 0.56) / Math.max(1, czH) : 1;
      const scale = Math.min(scaleX, scaleY);
      const oldCx = decl.cutawayZone.centerX;
      const oldCy = decl.cutawayZone.centerY;
      decl.cutawayZone.centerX = Math.round(targetCenterX);
      decl.cutawayZone.centerY = Math.round(targetCenterY);
      decl.cutawayZone.points = czPts.map(([px, py]) => [
        Math.round(targetCenterX + (px - oldCx) * scale),
        Math.round(targetCenterY + (py - oldCy) * scale),
      ]);
      warnings.push(
        'Auto-fix: cutawayZone era grande demais e apagava o objeto inteiro; reduzido para ficar contido no interior da silhueta.'
      );
    }
  }

  // 3. Fix decoupled partial-body `bob` and sync feather details with flapping wings
  const bobExterior = exteriorEls.filter((e) => e.motion === 'bob');
  if (bobExterior.length > 0 && bobExterior.length < exteriorEls.length * 0.6) {
    for (const el of bobExterior) {
      el.motion = undefined;
    }
    warnings.push(
      'Auto-fix: removido motion:"bob" isolado em parte do corpo para não descolar da cabeça/cauda/corte.'
    );
  }

  const flappingWing = exteriorEls.find((e) => e.motion === 'flap');
  if (flappingWing) {
    for (const el of exteriorEls) {
      if (
        el.id !== flappingWing.id &&
        !el.motion &&
        /feather|pena|wing_line|asa_detalhe/i.test(el.id)
      ) {
        el.motion = 'flap';
        el.pivotX = flappingWing.pivotX;
        el.pivotY = flappingWing.pivotY;
        warnings.push(
          `Auto-fix: detalhe "${el.id}" sincronizado ao motion:"flap" da asa "${flappingWing.id}".`
        );
      }
    }
  }

  // 4. Prevent explanatory physics arrows/curveFlows/text from leaking into Scene 1 hook
  const scene1Id = project.scenes[0]?.id;
  if (scene1Id && project.scenes.length > 1) {
    const laterScenes = project.scenes.slice(1).map((s) => s.id);
    for (const el of decl.elements) {
      const isPhysicsAnnotation =
        el.layer === 'foreground' &&
        (el.kind === 'arrow' || el.kind === 'curveFlow' || el.kind === 'text');
      if (isPhysicsAnnotation && !el.visibleInScenes && !el.onlyWhenFlow) {
        el.visibleInScenes = laterScenes;
        warnings.push(
          `Auto-fix: elemento explicativo "${el.id}" restrito às cenas após a Cena 1 para manter a abertura limpa.`
        );
      }
    }
  }

  // 5. Auto-activate dormant flows (if an element has flowId + visibleInScenes, ensure those scenes turn it on!)
  const elementFlowIds = new Set<string>();
  const flowToScenes = new Map<string, Set<string>>();

  const registerElementFlows = (els: WorldElement[], inheritedScenes?: string[]) => {
    for (const el of els) {
      const vis = el.visibleInScenes && el.visibleInScenes.length > 0 ? el.visibleInScenes : inheritedScenes;
      const fid =
        ('flowId' in el && el.flowId) ||
        ('bubbleFlowId' in el && el.bubbleFlowId) ||
        el.onlyWhenFlow;
      if (fid) {
        elementFlowIds.add(fid);
        if (vis && vis.length > 0) {
          if (!flowToScenes.has(fid)) flowToScenes.set(fid, new Set());
          vis.forEach((sid) => flowToScenes.get(fid)!.add(sid));
        }
      }
      if (el.kind === 'zoomInset') {
        registerElementFlows(el.elements, vis);
      }
    }
  };
  registerElementFlows(decl.elements);

  for (const [fid, sceneIds] of flowToScenes.entries()) {
    for (const sid of sceneIds) {
      const sc = project.scenes.find((s) => s.id === sid);
      if (!sc) continue;
      const alreadyActive = (sc.activeFlows ?? []).includes(fid);
      const triggeredByBeat = sc.beats.some(
        (b) => b.action === 'startFlow' && b.target === fid
      );
      if (!alreadyActive && !triggeredByBeat) {
        sc.activeFlows = [...(sc.activeFlows ?? []), fid];
        warnings.push(
          `Auto-fix: fluxo "${fid}" ativado automaticamente na cena "${sid}" para que o elemento desenhado apareça no vídeo.`
        );
      }
    }
  }

  // Also warn about any orphan flowIds referenced in scenes that have zero matching elements
  for (const sc of project.scenes) {
    for (const fid of sc.activeFlows ?? []) {
      if (!elementFlowIds.has(fid)) {
        warnings.push(`Cena "${sc.id}" ativa fluxo "${fid}" sem nenhum elemento animado usando esse flowId.`);
      }
    }
  }

  // 6. Keep Professor visible and diversify stagnant poses across scenes
  const fallbackPoses: ProfessorPose[] = [
    'presenting',
    'pointing_right',
    'pointing_up',
    'surprised',
    'celebrating',
  ];
  const uniquePoses = new Set(project.scenes.map((s) => s.professor.pose));
  const needsPoseVariety = project.scenes.length >= 4 && uniquePoses.size <= 2;

  project.scenes.forEach((sc, idx) => {
    if (!sc.professor.visible) {
      sc.professor.visible = true;
      warnings.push(`Auto-fix: Professor mantido visível na cena "${sc.id}" para continuidade.`);
    }
    if (needsPoseVariety && idx > 0 && idx < project.scenes.length - 1) {
      sc.professor.pose = fallbackPoses[idx % fallbackPoses.length];
    }
  });
  if (needsPoseVariety) {
    warnings.push('Auto-fix: poses do Professor diversificadas entre as cenas para maior dinamismo.');
  }

  // 7. Guarantee every scene has at least 1 synced beat (so HighlightRings & SFX pops stay lively!)
  const targetEntries = Object.entries(decl.targets);
  if (targetEntries.length > 0) {
    project.scenes.forEach((sc, idx) => {
      if (sc.beats.length > 0) return;
      const words = tokenizeNarration(sc.narration);
      if (idx === 0) {
        const midWord = words[Math.floor(words.length * 0.5)] || undefined;
        sc.beats.push({
          id: `auto_b1_q`,
          atWord: midWord,
          atProgress: 0.5,
          action: 'showQuestionMarks',
          target: targetEntries[0][0],
        });
        warnings.push('Auto-fix: beat showQuestionMarks adicionado na Cena 1.');
        return;
      }

      // Match best target by keyword overlap with scene narration
      const normNarration = normalizeWord(sc.narration);
      let bestTargetKey = targetEntries[(idx - 1) % targetEntries.length][0];
      let bestMatchWord: string | undefined;

      for (const [tKey, tSpec] of targetEntries) {
        const keywords = [...tKey.split('_'), ...tSpec.label.split(/\s+/)]
          .map(normalizeWord)
          .filter((k) => k.length >= 4 && k !== 'alvo');
        const foundWord = words.find((w) => {
          const nw = normalizeWord(w);
          if (nw.length < 4) return false;
          return keywords.some((kw) => nw.includes(kw) || kw.includes(nw));
        });
        if (foundWord && normNarration.length > 0) {
          bestTargetKey = tKey;
          bestMatchWord = foundWord;
          break;
        }
      }

      const fallbackContentWord =
        words.slice(Math.floor(words.length * 0.3)).find((w) => normalizeWord(w).length >= 4) ||
        words[Math.floor(words.length * 0.42)];

      sc.beats.push({
        id: `auto_b_${idx + 1}`,
        atWord: bestMatchWord || fallbackContentWord,
        atProgress: 0.42,
        action: 'highlight',
        target: bestTargetKey,
      });
      warnings.push(
        `Auto-fix: beat highlight em "${bestTargetKey}" adicionado na cena "${sc.id}" para sincronia visual.`
      );
    });
  }

  // 8. Composition guardrails: night mood, annotation budget (max 2/scene), lens size + safe placement
  warnings.push(...applyCompositionGuardrails(project));

  return warnings;
}
