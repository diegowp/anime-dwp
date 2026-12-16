import React from 'react';
import type { SceneOutcome } from '../../shared/types';
import type {
  DeclarativeWorldSpec,
  DslArrowElement,
  DslCurveFlowElement,
  DslGearElement,
  DslLiquidElement,
  DslParticlesElement,
  DslPipeElement,
  DslZoomInsetElement,
  SceneAssetInstance,
  WorldElement,
  WorldLayer,
} from '../../shared/worldDsl';
import {
  HandDrawnCallout,
  HighlightRing,
  RoughCircle,
  RoughEllipse,
  RoughLine,
  RoughPath,
  RoughPolygon,
  RoughRect,
} from '../handdrawn/RoughShape';
import { INK_COLOR } from '../handdrawn/roughUtils';

export interface DeclarativeWorldProps {
  spec: DeclarativeWorldSpec;
  frame: number;
  fps: number;
  activeSceneId: string;
  localFrame: number;
  cutawayProgress: number;
  activeFlows: Set<string>;
  highlights: Map<string, number>;
  labels: Map<string, { text: string; progress: number }>;
  questionMarksProgress: number;
  /** 0 = daylight, 1 = full night — tints the world with a cool moonlit multiply layer */
  nightLevel?: number;
  sceneOutcome?: SceneOutcome;
  sceneInstances?: SceneAssetInstance[];
}

function hashSeed(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (Math.abs(h) % 9000) + 100;
}

function inferElementPivot(el: WorldElement): [number, number] {
  if (el.pivotX !== undefined && el.pivotY !== undefined) {
    return [el.pivotX, el.pivotY];
  }
  switch (el.kind) {
    case 'rect':
    case 'liquid':
      return [el.x + el.w / 2, el.y + el.h / 2];
    case 'circle':
    case 'ellipse':
    case 'gear':
    case 'zoomInset':
      return [el.cx, el.cy];
    case 'line':
    case 'arrow':
      return [(el.x1 + el.x2) / 2, (el.y1 + el.y2) / 2];
    case 'polygon':
    case 'pipe': {
      if (el.points.length === 0) return [540, 860];
      const sx = el.points.reduce((a, p) => a + p[0], 0) / el.points.length;
      const sy = el.points.reduce((a, p) => a + p[1], 0) / el.points.length;
      return [sx, sy];
    }
    case 'particles':
    case 'text':
      return [el.x, el.y];
    default:
      return [560, 840];
  }
}

function getMotionTransform(el: WorldElement, frame: number): string | undefined {
  if (!el.motion || el.motion === 'none') return undefined;
  const seed = hashSeed(el.id);
  const [px, py] = inferElementPivot(el);

  switch (el.motion) {
    case 'bob': {
      const dy = Math.sin(frame * 0.1 + seed * 0.1) * 7.5;
      return `translate(0, ${dy.toFixed(2)})`;
    }
    case 'flap': {
      // Share exact phase across elements anchored to the same pivot (e.g. wing + feather lines)
      const pivotPhase = ((Math.round(px / 20) * 31 + Math.round(py / 20) * 17) % 10) * 0.08;
      const deg = Math.sin(frame * 0.28 + pivotPhase) * 13;
      return `rotate(${deg.toFixed(2)}, ${px}, ${py})`;
    }
    case 'pulse': {
      const s = 1 + Math.sin(frame * 0.18 + seed * 0.07) * 0.055;
      return `translate(${px}, ${py}) scale(${s.toFixed(3)}) translate(${-px}, ${-py})`;
    }
    case 'sway': {
      const deg = Math.sin(frame * 0.08 + seed * 0.1) * 4.5;
      return `rotate(${deg.toFixed(2)}, ${px}, ${py})`;
    }
    default:
      return undefined;
  }
}

function buildRoundedPolylinePath(points: [number, number][], cornerRadius = 22): string {
  if (!points || points.length === 0) return '';
  if (points.length === 1) return `M ${points[0][0]} ${points[0][1]}`;
  if (points.length === 2) {
    return `M ${points[0][0]} ${points[0][1]} L ${points[1][0]} ${points[1][1]}`;
  }

  let d = `M ${points[0][0]} ${points[0][1]}`;
  for (let i = 1; i < points.length - 1; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    const next = points[i + 1];

    const v1x = prev[0] - curr[0];
    const v1y = prev[1] - curr[1];
    const len1 = Math.hypot(v1x, v1y);

    const v2x = next[0] - curr[0];
    const v2y = next[1] - curr[1];
    const len2 = Math.hypot(v2x, v2y);

    if (len1 < 1 || len2 < 1) {
      d += ` L ${curr[0]} ${curr[1]}`;
      continue;
    }

    const r = Math.min(cornerRadius, len1 * 0.42, len2 * 0.42);
    const p1x = curr[0] + (v1x / len1) * r;
    const p1y = curr[1] + (v1y / len1) * r;
    const p2x = curr[0] + (v2x / len2) * r;
    const p2y = curr[1] + (v2y / len2) * r;

    d += ` L ${p1x.toFixed(1)} ${p1y.toFixed(1)} Q ${curr[0]} ${curr[1]} ${p2x.toFixed(1)} ${p2y.toFixed(1)}`;
  }

  const last = points[points.length - 1];
  d += ` L ${last[0]} ${last[1]}`;
  return d;
}

const PipeRenderer: React.FC<{
  el: DslPipeElement;
  frame: number;
  activeFlows: Set<string>;
}> = ({ el, frame, activeFlows }) => {
  const pathD = buildRoundedPolylinePath(el.points, 22);
  if (!pathD) return null;

  const pipeW = Math.max(10, Math.min(40, el.width ?? 18));
  const isFlowing = Boolean(el.flowId && activeFlows.has(el.flowId));
  const speed = el.flowSpeed ?? 4.2;
  const dashOffset = -(frame * speed);
  const dashArray =
    el.dashStyle === 'drops'
      ? '8 24'
      : el.dashStyle === 'sparks'
        ? '14 18'
        : '16 24';

  return (
    <g opacity={el.opacity ?? 1}>
      <path
        d={pathD}
        fill="none"
        stroke={INK_COLOR}
        strokeWidth={pipeW + 8}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d={pathD}
        fill="none"
        stroke={el.pipeColor || '#48A0F5'}
        strokeWidth={pipeW}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d={pathD}
        fill="none"
        stroke="#FFFFFF"
        strokeWidth={Math.max(2.5, pipeW * 0.22)}
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity={0.45}
      />
      {isFlowing && (
        <path
          d={pathD}
          fill="none"
          stroke={el.flowColor || '#FFFFFF'}
          strokeWidth={Math.max(5, pipeW * 0.44)}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray={dashArray}
          strokeDashoffset={dashOffset}
          opacity={0.95}
        />
      )}
    </g>
  );
};

const CurveFlowRenderer: React.FC<{
  el: DslCurveFlowElement;
  frame: number;
  activeFlows: Set<string>;
}> = ({ el, frame, activeFlows }) => {
  if (el.flowId && !activeFlows.has(el.flowId)) return null;
  const width = Math.max(3, Math.min(14, el.width ?? 6));
  const speed = el.speed ?? 4.5;
  const dashOffset = -(frame * speed);
  const color = el.color || '#2E86DE';
  const markerId = `cf-arrow-${el.id.replace(/[^a-zA-Z0-9_-]/g, '')}`;

  return (
    <g opacity={el.opacity ?? 1}>
      {el.showArrowHead !== false && (
        <defs>
          <marker
            id={markerId}
            viewBox="0 0 12 12"
            refX="9"
            refY="6"
            markerWidth="6.5"
            markerHeight="6.5"
            orient="auto"
          >
            <path
              d="M 2 2 L 10 6 L 2 10"
              fill="none"
              stroke={color}
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </marker>
        </defs>
      )}
      {/* Soft continuous guide streamline */}
      <path
        d={el.d}
        fill="none"
        stroke={color}
        strokeWidth={width}
        strokeLinecap="round"
        opacity={0.28}
        markerEnd={el.showArrowHead !== false ? `url(#${markerId})` : undefined}
      />
      {/* Animated directional dashes gliding along the curve */}
      <path
        d={el.d}
        fill="none"
        stroke={color}
        strokeWidth={width}
        strokeLinecap="round"
        strokeDasharray="18 18"
        strokeDashoffset={dashOffset}
        opacity={0.95}
      />
      {el.label && el.labelX !== undefined && el.labelY !== undefined && (
        <g>
          <rect
            x={el.labelX - (el.label.length * 6.8 + 14)}
            y={el.labelY - 19}
            width={el.label.length * 13.6 + 28}
            height={34}
            rx={11}
            fill="#FFFDF7"
            stroke={color}
            strokeWidth={2.5}
          />
          <text
            x={el.labelX}
            y={el.labelY + 5}
            textAnchor="middle"
            fill={INK_COLOR}
            fontFamily="'Fredoka', 'Patrick Hand', sans-serif"
            fontSize={21}
            fontWeight={700}
          >
            {el.label}
          </text>
        </g>
      )}
    </g>
  );
};

const LiquidRenderer: React.FC<{
  el: DslLiquidElement;
  frame: number;
  activeFlows: Set<string>;
}> = ({ el, frame, activeFlows }) => {
  const clipId = `dsl-liq-${el.id.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const fillLevel = Math.max(0.08, Math.min(0.96, el.fillLevel));
  const surfaceY = el.y + el.h * (1 - fillLevel);
  const wave = Math.sin(frame * 0.14 + hashSeed(el.id)) * 5;
  const bubbling = Boolean(el.bubbleFlowId && activeFlows.has(el.bubbleFlowId));

  return (
    <g opacity={el.opacity ?? 1}>
      <defs>
        <clipPath id={clipId}>
          <rect x={el.x} y={el.y} width={el.w} height={el.h} rx={el.rx ?? 10} />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clipId})`}>
        <path
          d={`M ${el.x - 10} ${surfaceY + wave} Q ${el.x + el.w * 0.28} ${surfaceY - wave}, ${el.x + el.w * 0.5} ${surfaceY + wave} T ${el.x + el.w + 12} ${surfaceY - wave} L ${el.x + el.w + 12} ${el.y + el.h + 10} L ${el.x - 10} ${el.y + el.h + 10} Z`}
          fill={el.color}
          opacity={0.88}
        />
        <path
          d={`M ${el.x - 10} ${surfaceY + 14 - wave} Q ${el.x + el.w * 0.35} ${surfaceY + 14 + wave}, ${el.x + el.w * 0.6} ${surfaceY + 14 - wave} T ${el.x + el.w + 12} ${surfaceY + 14 + wave} L ${el.x + el.w + 12} ${el.y + el.h + 10} L ${el.x - 10} ${el.y + el.h + 10} Z`}
          fill={el.waveColor || el.color}
          opacity={0.48}
        />
        {bubbling &&
          [0, 1, 2, 3, 4].map((idx) => {
            const phase = (frame * 0.055 + idx * 0.21) % 1;
            const bx = el.x + el.w * (0.16 + ((idx * 0.19) % 0.72)) + Math.sin(frame * 0.15 + idx) * 6;
            const by = el.y + el.h - 10 - phase * (el.h * fillLevel - 8);
            const r = 4 + (idx % 3) * 2;
            return (
              <circle
                key={idx}
                cx={bx}
                cy={by}
                r={r}
                fill="#FFFFFF"
                opacity={0.75 * (1 - phase * 0.5)}
                stroke={INK_COLOR}
                strokeWidth={1.6}
              />
            );
          })}
      </g>
    </g>
  );
};

const GearRenderer: React.FC<{
  el: DslGearElement;
  frame: number;
  activeFlows: Set<string>;
}> = ({ el, frame, activeFlows }) => {
  const teeth = Math.max(6, Math.min(16, el.teeth ?? 10));
  const spinning = !el.flowId || activeFlows.has(el.flowId);
  const speed = el.speed ?? 2.2;
  const angle = spinning ? frame * speed : 0;
  const seed = hashSeed(el.id);

  const outerR = el.r;
  const innerR = el.r * 0.76;
  const gearPoints: [number, number][] = [];
  for (let i = 0; i < teeth; i++) {
    const a0 = (i / teeth) * Math.PI * 2;
    const a1 = ((i + 0.28) / teeth) * Math.PI * 2;
    const a2 = ((i + 0.52) / teeth) * Math.PI * 2;
    const a3 = ((i + 0.8) / teeth) * Math.PI * 2;
    gearPoints.push([Math.cos(a0) * innerR, Math.sin(a0) * innerR]);
    gearPoints.push([Math.cos(a1) * outerR, Math.sin(a1) * outerR]);
    gearPoints.push([Math.cos(a2) * outerR, Math.sin(a2) * outerR]);
    gearPoints.push([Math.cos(a3) * innerR, Math.sin(a3) * innerR]);
  }

  return (
    <g transform={`translate(${el.cx}, ${el.cy}) rotate(${angle})`} opacity={el.opacity ?? 1}>
      <RoughPolygon
        points={gearPoints}
        softFill={el.color || '#F59E0B'}
        softFillOffset={2}
        stroke={INK_COLOR}
        strokeWidth={3.2}
        roughness={0.95}
        frame={frame}
        seed={seed}
      />
      <circle
        cx={0}
        cy={0}
        r={el.r * 0.32}
        fill="#FAF6EE"
        stroke={INK_COLOR}
        strokeWidth={3.2}
      />
    </g>
  );
};

const ParticlesRenderer: React.FC<{
  el: DslParticlesElement;
  frame: number;
  activeFlows: Set<string>;
}> = ({ el, frame, activeFlows }) => {
  if (el.flowId && !activeFlows.has(el.flowId)) return null;
  const count = Math.max(3, Math.min(10, el.count ?? 5));
  const travelX = el.travelX ?? 0;

  return (
    <g opacity={el.opacity ?? 1}>
      {Array.from({ length: count }).map((_, idx) => {
        const phase = (frame * 0.055 + idx / count) % 1;
        const spreadOffset =
          count === 1 ? 0 : ((idx / (count - 1)) - 0.5) * el.spreadX;
        const px = el.x + spreadOffset + travelX * phase + Math.sin(frame * 0.18 + idx * 1.9) * 7;
        const py = el.y + el.travelY * phase;
        const alpha = phase < 0.15 ? phase / 0.15 : phase > 0.8 ? (1 - phase) / 0.2 : 0.92;

        if (el.style === 'flames') {
          const flicker = 0.85 + Math.sin(frame * 0.45 + idx * 1.7) * 0.2;
          const fx = el.x + spreadOffset;
          const fy = el.y;
          return (
            <g
              key={idx}
              transform={`translate(${fx}, ${fy}) scale(${flicker})`}
              opacity={0.92}
            >
              <path
                d="M 0 10 C -14 4, -12 -14, 0 -28 C 12 -14, 14 4, 0 10 Z"
                fill={el.color || '#FF6B4A'}
                stroke={INK_COLOR}
                strokeWidth={2.5}
              />
              <path
                d="M 0 6 C -6 2, -5 -8, 0 -15 C 5 -8, 6 2, 0 6 Z"
                fill="#FFE066"
              />
            </g>
          );
        }

        if (el.style === 'steam' || el.style === 'waves') {
          return (
            <path
              key={idx}
              d={`M ${px - 7} ${py + 14} Q ${px + 7} ${py + 4}, ${px - 4} ${py - 6} T ${px + 5} ${py - 20}`}
              fill="none"
              stroke={el.color}
              strokeWidth={4.5}
              strokeLinecap="round"
              opacity={alpha}
            />
          );
        }

        if (el.style === 'sparks') {
          return (
            <path
              key={idx}
              d={`M ${px - 4} ${py - 10} L ${px + 5} ${py - 1} L ${px - 1} ${py + 1} L ${px + 6} ${py + 11}`}
              fill="none"
              stroke={el.color || '#FACC15'}
              strokeWidth={4.2}
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity={alpha}
            />
          );
        }

        if (el.style === 'drops') {
          return (
            <path
              key={idx}
              d={`M ${px} ${py - 10} Q ${px + 8} ${py + 3}, ${px} ${py + 8} Q ${px - 8} ${py + 3}, ${px} ${py - 10} Z`}
              fill={el.color || '#38BDF8'}
              stroke={INK_COLOR}
              strokeWidth={2}
              opacity={alpha}
            />
          );
        }

        return (
          <circle
            key={idx}
            cx={px}
            cy={py}
            r={5 + (idx % 3) * 2.5}
            fill={el.color || '#FFFFFF'}
            stroke={INK_COLOR}
            strokeWidth={2}
            opacity={alpha}
          />
        );
      })}
    </g>
  );
};

const ArrowRenderer: React.FC<{
  el: DslArrowElement;
  frame: number;
  activeFlows: Set<string>;
}> = ({ el, frame, activeFlows }) => {
  if (el.flowId && !activeFlows.has(el.flowId)) return null;
  const seed = hashSeed(el.id);
  const color = el.color || '#FF6B4A';
  const sw = el.strokeWidth ?? 5.5;
  const angle = Math.atan2(el.y2 - el.y1, el.x2 - el.x1);
  const head = Math.max(15, sw * 3.1);
  const ax1 = el.x2 - Math.cos(angle - 0.5) * head;
  const ay1 = el.y2 - Math.sin(angle - 0.5) * head;
  const ax2 = el.x2 - Math.cos(angle + 0.5) * head;
  const ay2 = el.y2 - Math.sin(angle + 0.5) * head;

  const midX = (el.x1 + el.x2) / 2;
  const midY = (el.y1 + el.y2) / 2;

  return (
    <g opacity={el.opacity ?? 1}>
      <RoughLine
        x1={el.x1}
        y1={el.y1}
        x2={el.x2}
        y2={el.y2}
        stroke={color}
        strokeWidth={sw}
        frame={frame}
        seed={seed}
      />
      <path
        d={`M ${ax1} ${ay1} L ${el.x2} ${el.y2} L ${ax2} ${ay2}`}
        fill="none"
        stroke={color}
        strokeWidth={sw}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {el.label && (
        <g transform={`translate(${midX}, ${midY})`}>
          <rect
            x={-(el.label.length * 7 + 14)}
            y={-20}
            width={el.label.length * 14 + 28}
            height={36}
            rx={12}
            fill="#FFFDF7"
            stroke={color}
            strokeWidth={3}
          />
          <text
            x={0}
            y={6}
            textAnchor="middle"
            fill={INK_COLOR}
            fontFamily="'Fredoka', sans-serif"
            fontSize={22}
            fontWeight={700}
          >
            {el.label}
          </text>
        </g>
      )}
    </g>
  );
};

const ZoomInsetRenderer: React.FC<{
  el: DslZoomInsetElement;
  frame: number;
  activeSceneId: string;
  localFrame: number;
  activeFlows: Set<string>;
}> = ({ el, frame, activeSceneId, localFrame, activeFlows }) => {
  const seed = hashSeed(el.id);
  const clipId = `inset-clip-${el.id.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const pop = Math.min(1, localFrame / 14);
  const scale = 0.8 + 0.2 * (1 - Math.pow(1 - pop, 3));

  // Connector line starts from the rim of the magnifying circle toward the anchor
  const dx = el.anchorX - el.cx;
  const dy = el.anchorY - el.cy;
  const dist = Math.max(1, Math.hypot(dx, dy));
  const rimX = el.cx + (dx / dist) * el.r;
  const rimY = el.cy + (dy / dist) * el.r;

  const titleW = el.title ? Math.max(150, el.title.length * 13.5 + 34) : 0;

  return (
    <g opacity={(el.opacity ?? 1) * Math.min(1, pop * 1.4)}>
      {/* Sketched connector line + anchor dot */}
      <line
        x1={rimX}
        y1={rimY}
        x2={el.anchorX}
        y2={el.anchorY}
        stroke={INK_COLOR}
        strokeWidth={3.5}
        strokeDasharray="8 6"
        strokeLinecap="round"
      />
      <circle
        cx={el.anchorX}
        cy={el.anchorY}
        r={9}
        fill="#FFE066"
        stroke={INK_COLOR}
        strokeWidth={3}
      />

      <g transform={`translate(${el.cx}, ${el.cy}) scale(${scale}) translate(${-el.cx}, ${-el.cy})`}>
        <defs>
          <clipPath id={clipId}>
            <circle cx={el.cx} cy={el.cy} r={el.r - 3} />
          </clipPath>
        </defs>

        {/* Soft paper shadow behind lens */}
        <circle cx={el.cx + 7} cy={el.cy + 8} r={el.r} fill={INK_COLOR} opacity={0.14} />

        {/* Lens interior fill */}
        <circle cx={el.cx} cy={el.cy} r={el.r} fill={el.bgColor || '#FFFDF7'} />

        {/* Nested zoomed micro-diagram clipped strictly inside lens */}
        <g clipPath={`url(#${clipId})`}>
          {el.elements.map((child) =>
            renderWorldElement(child, frame, activeSceneId, localFrame, activeFlows)
          )}
        </g>

        {/* Outer hand-drawn magnifying glass frame */}
        <RoughCircle
          cx={el.cx}
          cy={el.cy}
          r={el.r}
          fill="none"
          stroke={el.borderColor || INK_COLOR}
          strokeWidth={5.2}
          roughness={1.25}
          frame={frame}
          seed={seed}
        />

        {/* Optional title pill at top of lens */}
        {el.title && (
          <g transform={`translate(${el.cx}, ${el.cy - el.r - 4})`}>
            <RoughRect
              x={-titleW / 2}
              y={-22}
              w={titleW}
              h={42}
              rx={14}
              softFill="#FFE066"
              softFillOffset={3}
              stroke={INK_COLOR}
              strokeWidth={3}
              frame={frame}
              seed={seed + 5}
            />
            <text
              x={0}
              y={7}
              textAnchor="middle"
              fill={INK_COLOR}
              fontFamily="'Fredoka', 'Patrick Hand', sans-serif"
              fontSize={23}
              fontWeight={700}
            >
              {el.title}
            </text>
          </g>
        )}
      </g>
    </g>
  );
};

function renderWorldElement(
  el: WorldElement,
  frame: number,
  activeSceneId: string,
  localFrame: number,
  activeFlows: Set<string>
): React.ReactNode {
  if (el.visibleInScenes && el.visibleInScenes.length > 0) {
    if (!el.visibleInScenes.includes(activeSceneId)) {
      return null;
    }
  }
  if (el.onlyWhenFlow && !activeFlows.has(el.onlyWhenFlow)) {
    return null;
  }

  const seed = hashSeed(el.id);
  const sceneFade =
    el.visibleInScenes && el.visibleInScenes.length > 0
      ? Math.min(1, localFrame / 10)
      : 1;
  const effOpacity = (el.opacity ?? 1) * sceneFade;
  const motionTransform = getMotionTransform(el, frame);

  let content: React.ReactNode = null;

  switch (el.kind) {
    case 'rect':
      content = (
        <RoughRect
          x={el.x}
          y={el.y}
          w={el.w}
          h={el.h}
          rx={el.rx ?? 10}
          softFill={el.fill}
          softFillOffset={el.layer === 'interior' || el.stroke === 'none' ? 0 : 4}
          fill={el.hatch && el.fill ? el.fill : undefined}
          fillStyle={el.hatch ? 'hachure' : 'solid'}
          hachureGap={14}
          stroke={el.stroke ?? INK_COLOR}
          strokeWidth={el.strokeWidth ?? 3.6}
          opacity={effOpacity}
          frame={frame}
          seed={seed}
        />
      );
      break;
    case 'circle':
      content = (
        <RoughCircle
          cx={el.cx}
          cy={el.cy}
          r={el.r}
          softFill={el.fill}
          softFillOffset={el.stroke === 'none' ? 0 : 3}
          fill={el.hatch && el.fill ? el.fill : undefined}
          fillStyle={el.hatch ? 'hachure' : 'solid'}
          stroke={el.stroke ?? INK_COLOR}
          strokeWidth={el.strokeWidth ?? 3.6}
          opacity={effOpacity}
          frame={frame}
          seed={seed}
        />
      );
      break;
    case 'ellipse':
      content = (
        <g
          transform={
            el.rotation ? `rotate(${el.rotation}, ${el.cx}, ${el.cy})` : undefined
          }
        >
          <RoughEllipse
            cx={el.cx}
            cy={el.cy}
            rx={el.rx}
            ry={el.ry}
            softFill={el.fill}
            softFillOffset={el.stroke === 'none' ? 0 : 3}
            stroke={el.stroke ?? INK_COLOR}
            strokeWidth={el.strokeWidth ?? 3.6}
            opacity={effOpacity}
            frame={frame}
            seed={seed}
          />
        </g>
      );
      break;
    case 'polygon':
      content = (
        <RoughPolygon
          points={el.points}
          softFill={el.fill}
          softFillOffset={el.layer === 'interior' || el.stroke === 'none' ? 0 : 4}
          fill={el.hatch && el.fill ? el.fill : undefined}
          fillStyle={el.hatch ? 'hachure' : 'solid'}
          hachureGap={14}
          stroke={el.stroke ?? INK_COLOR}
          strokeWidth={el.strokeWidth ?? 3.8}
          opacity={effOpacity}
          frame={frame}
          seed={seed}
        />
      );
      break;
    case 'line':
      content = el.dashed ? (
        <line
          x1={el.x1}
          y1={el.y1}
          x2={el.x2}
          y2={el.y2}
          stroke={el.stroke ?? INK_COLOR}
          strokeWidth={el.strokeWidth ?? 3.4}
          strokeDasharray="10 8"
          strokeLinecap="round"
          opacity={effOpacity}
        />
      ) : (
        <RoughLine
          x1={el.x1}
          y1={el.y1}
          x2={el.x2}
          y2={el.y2}
          stroke={el.stroke ?? INK_COLOR}
          strokeWidth={el.strokeWidth ?? 3.4}
          opacity={effOpacity}
          frame={frame}
          seed={seed}
        />
      );
      break;
    case 'path':
      content = (
        <RoughPath
          d={el.d}
          softFill={el.fill}
          stroke={el.stroke ?? INK_COLOR}
          strokeWidth={el.strokeWidth ?? 3.6}
          opacity={effOpacity}
          frame={frame}
          seed={seed}
        />
      );
      break;
    case 'pipe':
      content = <PipeRenderer el={{ ...el, opacity: effOpacity }} frame={frame} activeFlows={activeFlows} />;
      break;
    case 'curveFlow':
      content = <CurveFlowRenderer el={{ ...el, opacity: effOpacity }} frame={frame} activeFlows={activeFlows} />;
      break;
    case 'liquid':
      content = <LiquidRenderer el={{ ...el, opacity: effOpacity }} frame={frame} activeFlows={activeFlows} />;
      break;
    case 'gear':
      content = <GearRenderer el={{ ...el, opacity: effOpacity }} frame={frame} activeFlows={activeFlows} />;
      break;
    case 'particles':
      content = <ParticlesRenderer el={{ ...el, opacity: effOpacity }} frame={frame} activeFlows={activeFlows} />;
      break;
    case 'arrow':
      content = <ArrowRenderer el={{ ...el, opacity: effOpacity }} frame={frame} activeFlows={activeFlows} />;
      break;
    case 'text': {
      const sz = el.size ?? 28;
      const boxW = el.text.length * (sz * 0.56) + 26;
      const boxH = sz + 16;
      content = (
        <g
          opacity={effOpacity}
          transform={el.rotation ? `rotate(${el.rotation}, ${el.x}, ${el.y})` : undefined}
        >
          {el.pillColor && (
            <rect
              x={el.x - boxW / 2}
              y={el.y - boxH * 0.68}
              width={boxW}
              height={boxH}
              rx={12}
              fill={el.pillColor}
              stroke={INK_COLOR}
              strokeWidth={2.5}
            />
          )}
          <text
            x={el.x}
            y={el.y}
            textAnchor="middle"
            fill={el.color || INK_COLOR}
            fontFamily="'Fredoka', 'Patrick Hand', sans-serif"
            fontSize={sz}
            fontWeight={700}
          >
            {el.text}
          </text>
        </g>
      );
      break;
    }
    case 'zoomInset':
      content = (
        <ZoomInsetRenderer
          el={{ ...el, opacity: effOpacity }}
          frame={frame}
          activeSceneId={activeSceneId}
          localFrame={localFrame}
          activeFlows={activeFlows}
        />
      );
      break;
    default:
      return null;
  }

  return motionTransform ? (
    <g key={el.id} transform={motionTransform}>
      {content}
    </g>
  ) : (
    <React.Fragment key={el.id}>{content}</React.Fragment>
  );
}

/**
 * Renders any DeclarativeWorldSpec (DSL v2) inside the 1080x1920 persistent stage,
 * supporting cutaway masks, curved aerodynamic streamlines, magnifying zoom insets,
 * organic motion, per-scene diagram visibility, highlights, and callouts.
 */
export const DeclarativeWorld: React.FC<DeclarativeWorldProps> = ({
  spec,
  frame,
  activeSceneId,
  localFrame,
  cutawayProgress,
  activeFlows,
  highlights,
  labels,
  questionMarksProgress,
  nightLevel = 0,
  sceneOutcome,
  sceneInstances,
}) => {
  const cut = Math.max(0, Math.min(1, cutawayProgress));
  const hasCutaway = Boolean(spec.cutawayZone && spec.cutawayZone.points.length >= 3);

  const scaledCutPoints: [number, number][] = hasCutaway
    ? spec.cutawayZone!.points.map(([px, py]) => [
        spec.cutawayZone!.centerX + (px - spec.cutawayZone!.centerX) * cut,
        spec.cutawayZone!.centerY + (py - spec.cutawayZone!.centerY) * cut,
      ])
    : [];
  const cutPolygonStr = scaledCutPoints.map(([px, py]) => `${px},${py}`).join(' ');

  const byLayer = (layer: WorldLayer) =>
    spec.elements.filter((el) => el.layer === layer);

  const renderInstancesForLayer = (layer: WorldLayer) => {
    if (!sceneInstances || !spec.prefabs) return null;
    return sceneInstances.map((inst) => {
      const prefab = spec.prefabs?.[inst.ref];
      if (!prefab) return null;
      const viewEls =
        prefab.views[inst.view] ?? Object.values(prefab.views)[0] ?? [];
      const stateEls =
        inst.state && prefab.states?.[inst.state] ? prefab.states[inst.state] : [];
      const combined = [...viewEls, ...stateEls].filter((el) => el.layer === layer);
      if (combined.length === 0) return null;

      const isScenery = prefab.kind === 'scenery';
      const s = inst.scale ?? 1;
      const sx = inst.flipX ? -s : s;
      const transform = isScenery
        ? undefined
        : `translate(${inst.x}, ${inst.y}) scale(${sx}, ${s})`;

      return (
        <g key={`${inst.id}_${layer}`} transform={transform} opacity={inst.opacity ?? 1}>
          {combined.map((el) =>
            renderWorldElement(
              { ...el, id: `${inst.id}_${el.id}` },
              frame,
              activeSceneId,
              localFrame,
              activeFlows
            )
          )}
        </g>
      );
    });
  };

  return (
    <g>
      {hasCutaway && (
        <defs>
          <mask id="dsl-exterior-cutaway-mask">
            <rect x={0} y={0} width={1080} height={1920} fill="#FFFFFF" />
            {cut > 0.02 && <polygon points={cutPolygonStr} fill="#000000" />}
          </mask>
          {/* Keeps interior + mechanics strictly inside the opened cutaway window */}
          <clipPath id="dsl-interior-cutaway-clip">
            <polygon points={cutPolygonStr || '0,0 0,0 0,0'} />
          </clipPath>
        </defs>
      )}

      {/* Soft ambient watercolor wash behind main subject */}
      <ellipse
        cx={560}
        cy={860}
        rx={490}
        ry={490}
        fill={spec.backdropColor || '#E4F1FB'}
        opacity={0.55 * (1 - 0.85 * nightLevel)}
      />

      {/* LAYER 1: BACKGROUND (large day-colored wall/sky rects fade away at night so the starry sky shows through) */}
      <g>
        {byLayer('background').map((el) => {
          const node = renderWorldElement(el, frame, activeSceneId, localFrame, activeFlows);
          if (!node || nightLevel <= 0.01 || el.kind !== 'rect') return node;
          const area = el.w * el.h;
          const fade = area > 1_000_000 ? 0.97 : area > 300_000 ? 0.75 : 0;
          if (fade === 0) return node;
          return (
            <g key={`${el.id}_night`} opacity={1 - fade * nightLevel}>
              {node}
            </g>
          );
        })}
        {renderInstancesForLayer('background')}
      </g>

      {/* LAYER 2 & 3: INTERIOR + INTERNAL MECHANICS (fades smoothly as cutaway opens/closes) */}
      <g
        opacity={!hasCutaway ? 1 : Math.min(1, Math.max(0, (cut - 0.14) * 1.45))}
        clipPath={hasCutaway ? 'url(#dsl-interior-cutaway-clip)' : undefined}
      >
        {byLayer('interior').map((el) =>
          renderWorldElement(el, frame, activeSceneId, localFrame, activeFlows)
        )}
        {renderInstancesForLayer('interior')}
        {byLayer('mechanics').map((el) =>
          renderWorldElement(el, frame, activeSceneId, localFrame, activeFlows)
        )}
        {renderInstancesForLayer('mechanics')}
      </g>

      {/* LAYER 4: EXTERIOR (masked cleanly by cutawayZone) */}
      <g mask={hasCutaway ? 'url(#dsl-exterior-cutaway-mask)' : undefined}>
        {byLayer('exterior').map((el) =>
          renderWorldElement(el, frame, activeSceneId, localFrame, activeFlows)
        )}
        {renderInstancesForLayer('exterior')}
      </g>

      {/* X-ray "glass" effect: straight bars/frame lines of the exterior stay faintly visible over the opened window */}
      {hasCutaway && cut > 0.05 && (
        <g opacity={0.42 * Math.min(1, cut * 1.3)}>
          {byLayer('exterior')
            .filter((el) => el.kind === 'line')
            .map((el) => renderWorldElement(el, frame, activeSceneId, localFrame, activeFlows))}
        </g>
      )}

      {/* Cool moonlight tint over the scenery (stays below foreground annotations and lenses) */}
      {nightLevel > 0.01 && (
        <rect
          x={-1500}
          y={-1500}
          width={4080}
          height={4920}
          fill="#8A9BD6"
          opacity={0.62 * nightLevel}
          style={{ mixBlendMode: 'multiply', pointerEvents: 'none' }}
        />
      )}

      {/* Hand-drawn cross-section rim drawn around the cutaway opening */}
      {hasCutaway && cut > 0.08 && (
        <g opacity={Math.min(1, cut * 1.4)}>
          <polygon
            points={cutPolygonStr}
            fill="none"
            stroke={spec.cutawayZone?.rimColor || '#E5D3B3'}
            strokeWidth={10}
            strokeLinejoin="round"
          />
          <RoughPolygon
            points={scaledCutPoints}
            fill="none"
            stroke={INK_COLOR}
            strokeWidth={3.6}
            roughness={1.4}
            frame={frame}
            seed={777}
          />
        </g>
      )}

      {/* LAYER 5: FOREGROUND (eyes, external forces/curveFlows, flames, magnifying zoomInsets) */}
      <g>
        {byLayer('foreground').map((el) =>
          renderWorldElement(el, frame, activeSceneId, localFrame, activeFlows)
        )}
        {renderInstancesForLayer('foreground')}
      </g>

      {/* Floating question marks beat */}
      {questionMarksProgress > 0.02 && (
        <g opacity={Math.min(1, questionMarksProgress * 1.6)}>
          {[
            { x: 420, y: 690, rot: -12, size: 74, delay: 0 },
            { x: 585, y: 580, rot: 8, size: 86, delay: 0.2 },
            { x: 745, y: 710, rot: 14, size: 68, delay: 0.35 },
          ].map((q, idx) => {
            const floatY = Math.sin(frame * 0.14 + idx * 1.7) * 9;
            const localP = Math.max(0, Math.min(1, (questionMarksProgress - q.delay) * 2.4));
            return (
              <text
                key={idx}
                x={q.x}
                y={q.y + floatY}
                textAnchor="middle"
                fill="#FF6B4A"
                stroke={INK_COLOR}
                strokeWidth={3}
                fontFamily="'Fredoka', cursive, sans-serif"
                fontSize={q.size}
                fontWeight={700}
                transform={`rotate(${q.rot}, ${q.x}, ${q.y + floatY}) scale(${localP})`}
                style={{ transformOrigin: `${q.x}px ${q.y + floatY}px` }}
              >
                ?
              </text>
            );
          })}
        </g>
      )}

      {/* Animated marker highlight rings driven by spec.targets */}
      {Array.from(highlights.entries()).map(([targetId, progress], idx) => {
        const cfg = spec.targets[targetId];
        if (!cfg) return null;
        return (
          <HighlightRing
            key={targetId}
            cx={cfg.cx}
            cy={cfg.cy}
            rx={cfg.rx}
            ry={cfg.ry}
            progress={progress}
            frame={frame}
            seed={500 + idx * 13}
            color={sceneOutcome === 'success' ? '#2A9D8F' : undefined}
          />
        );
      })}

      {/* Animated hand-drawn callout labels driven by spec.targets */}
      {Array.from(labels.entries()).map(([targetId, info], idx) => {
        const cfg = spec.targets[targetId];
        if (!cfg) return null;
        return (
          <HandDrawnCallout
            key={targetId}
            x={cfg.labelX}
            y={cfg.labelY}
            targetX={cfg.cx}
            targetY={cfg.cy}
            text={info.text || cfg.label}
            progress={info.progress}
            frame={frame}
            seed={600 + idx * 17}
            accentColor={cfg.color || '#FFF3B0'}
          />
        );
      })}
    </g>
  );
};
