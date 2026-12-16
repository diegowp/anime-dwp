import React, { useMemo } from 'react';
import type { Options, PathInfo } from 'roughjs/bin/core';
import {
  buildRoughCirclePaths,
  buildRoughEllipsePaths,
  buildRoughLinePaths,
  buildRoughPathPaths,
  buildRoughPolygonPaths,
  buildRoughRectPaths,
  getBoilSeed,
  INK_COLOR,
} from './roughUtils';

function RenderPathInfos({
  paths,
  opacity = 1,
  strokeDasharray,
  strokeDashoffset,
}: {
  paths: PathInfo[];
  opacity?: number;
  strokeDasharray?: string | number;
  strokeDashoffset?: number;
}) {
  return (
    <>
      {paths.map((p, idx) => (
        <path
          key={idx}
          d={p.d}
          fill={p.fill || 'none'}
          stroke={p.stroke || 'none'}
          strokeWidth={p.strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity={opacity}
          strokeDasharray={strokeDasharray}
          strokeDashoffset={strokeDashoffset}
        />
      ))}
    </>
  );
}

interface CommonRoughProps {
  frame: number;
  seed: number;
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
  roughness?: number;
  bowing?: number;
  fillStyle?: Options['fillStyle'];
  hachureGap?: number;
  fillWeight?: number;
  opacity?: number;
  /** Subtle colored marker wash offset slightly behind the rough ink outline */
  softFill?: string;
  softFillOffset?: number;
}

export const RoughRect: React.FC<
  CommonRoughProps & { x: number; y: number; w: number; h: number; rx?: number }
> = ({
  x,
  y,
  w,
  h,
  rx = 6,
  frame,
  seed,
  fill,
  softFill,
  softFillOffset = 5,
  stroke = INK_COLOR,
  strokeWidth = 3.5,
  roughness = 1.35,
  bowing = 1.0,
  fillStyle = 'hachure',
  hachureGap = 8,
  fillWeight = 1.4,
  opacity = 1,
}) => {
  const boilSeed = getBoilSeed(frame, seed);
  const noStroke = stroke === 'none';
  const paths = useMemo(
    () =>
      noStroke
        ? []
        : buildRoughRectPaths(x, y, w, h, {
            seed: boilSeed,
            fill,
            stroke,
            strokeWidth,
            roughness,
            bowing,
            fillStyle,
            hachureGap,
            fillWeight,
          }),
    [x, y, w, h, boilSeed, noStroke, fill, stroke, strokeWidth, roughness, bowing, fillStyle, hachureGap, fillWeight]
  );

  return (
    <g opacity={opacity}>
      {softFill && (
        <rect
          x={x + (noStroke ? 0 : softFillOffset)}
          y={y + (noStroke ? 0 : softFillOffset)}
          width={w}
          height={h}
          rx={rx}
          fill={softFill}
          opacity={1}
        />
      )}
      {!noStroke && <RenderPathInfos paths={paths} />}
    </g>
  );
};

export const RoughCircle: React.FC<
  CommonRoughProps & { cx: number; cy: number; r: number }
> = ({
  cx,
  cy,
  r,
  frame,
  seed,
  fill,
  softFill,
  softFillOffset = 4,
  stroke = INK_COLOR,
  strokeWidth = 3.5,
  roughness = 1.3,
  bowing = 1.0,
  fillStyle = 'solid',
  hachureGap = 7,
  fillWeight = 1.4,
  opacity = 1,
}) => {
  const boilSeed = getBoilSeed(frame, seed);
  const noStroke = stroke === 'none';
  const paths = useMemo(
    () =>
      noStroke
        ? []
        : buildRoughCirclePaths(cx, cy, r * 2, {
            seed: boilSeed,
            fill,
            stroke,
            strokeWidth,
            roughness,
            bowing,
            fillStyle,
            hachureGap,
            fillWeight,
          }),
    [cx, cy, r, boilSeed, noStroke, fill, stroke, strokeWidth, roughness, bowing, fillStyle, hachureGap, fillWeight]
  );

  return (
    <g opacity={opacity}>
      {softFill && (
        <circle
          cx={cx + (noStroke ? 0 : softFillOffset)}
          cy={cy + (noStroke ? 0 : softFillOffset)}
          r={r}
          fill={softFill}
          opacity={1}
        />
      )}
      {!noStroke && <RenderPathInfos paths={paths} />}
    </g>
  );
};

export const RoughEllipse: React.FC<
  CommonRoughProps & { cx: number; cy: number; rx: number; ry: number }
> = ({
  cx,
  cy,
  rx,
  ry,
  frame,
  seed,
  fill,
  softFill,
  softFillOffset = 4,
  stroke = INK_COLOR,
  strokeWidth = 3.5,
  roughness = 1.3,
  bowing = 1.0,
  fillStyle = 'solid',
  hachureGap = 7,
  fillWeight = 1.4,
  opacity = 1,
}) => {
  const boilSeed = getBoilSeed(frame, seed);
  const noStroke = stroke === 'none';
  const paths = useMemo(
    () =>
      noStroke
        ? []
        : buildRoughEllipsePaths(cx, cy, rx * 2, ry * 2, {
            seed: boilSeed,
            fill,
            stroke,
            strokeWidth,
            roughness,
            bowing,
            fillStyle,
            hachureGap,
            fillWeight,
          }),
    [cx, cy, rx, ry, boilSeed, noStroke, fill, stroke, strokeWidth, roughness, bowing, fillStyle, hachureGap, fillWeight]
  );

  return (
    <g opacity={opacity}>
      {softFill && (
        <ellipse
          cx={cx + (noStroke ? 0 : softFillOffset)}
          cy={cy + (noStroke ? 0 : softFillOffset)}
          rx={rx}
          ry={ry}
          fill={softFill}
          opacity={1}
        />
      )}
      {!noStroke && <RenderPathInfos paths={paths} />}
    </g>
  );
};

export const RoughPolygon: React.FC<
  CommonRoughProps & { points: [number, number][] }
> = ({
  points,
  frame,
  seed,
  fill,
  softFill,
  softFillOffset = 5,
  stroke = INK_COLOR,
  strokeWidth = 3.5,
  roughness = 1.35,
  bowing = 1.0,
  fillStyle = 'hachure',
  hachureGap = 8,
  fillWeight = 1.4,
  opacity = 1,
}) => {
  const boilSeed = getBoilSeed(frame, seed);
  const noStroke = stroke === 'none';
  const pointsKey = points.map((p) => `${p[0]},${p[1]}`).join(' ');
  const paths = useMemo(
    () =>
      noStroke
        ? []
        : buildRoughPolygonPaths(points, {
            seed: boilSeed,
            fill,
            stroke,
            strokeWidth,
            roughness,
            bowing,
            fillStyle,
            hachureGap,
            fillWeight,
          }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pointsKey, boilSeed, noStroke, fill, stroke, strokeWidth, roughness, bowing, fillStyle, hachureGap, fillWeight]
  );

  const offsetPointsStr = useMemo(
    () =>
      points
        .map(([px, py]) => `${px + (noStroke ? 0 : softFillOffset)},${py + (noStroke ? 0 : softFillOffset)}`)
        .join(' '),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pointsKey, softFillOffset, noStroke]
  );

  return (
    <g opacity={opacity}>
      {softFill && <polygon points={offsetPointsStr} fill={softFill} opacity={1} />}
      {!noStroke && <RenderPathInfos paths={paths} />}
    </g>
  );
};

export const RoughLine: React.FC<{
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  frame: number;
  seed: number;
  stroke?: string;
  strokeWidth?: number;
  roughness?: number;
  opacity?: number;
}> = ({
  x1,
  y1,
  x2,
  y2,
  frame,
  seed,
  stroke = INK_COLOR,
  strokeWidth = 3.2,
  roughness = 1.25,
  opacity = 1,
}) => {
  const boilSeed = getBoilSeed(frame, seed);
  const paths = useMemo(
    () =>
      buildRoughLinePaths(x1, y1, x2, y2, {
        seed: boilSeed,
        stroke,
        strokeWidth,
        roughness,
      }),
    [x1, y1, x2, y2, boilSeed, stroke, strokeWidth, roughness]
  );
  return <RenderPathInfos paths={paths} opacity={opacity} />;
};

export const RoughPath: React.FC<CommonRoughProps & { d: string }> = ({
  d,
  frame,
  seed,
  fill,
  softFill,
  stroke = INK_COLOR,
  strokeWidth = 3.5,
  roughness = 1.2,
  bowing = 1.0,
  fillStyle = 'solid',
  opacity = 1,
}) => {
  const boilSeed = getBoilSeed(frame, seed);
  const noStroke = stroke === 'none';
  const paths = useMemo(
    () =>
      noStroke
        ? []
        : buildRoughPathPaths(d, {
            seed: boilSeed,
            fill,
            stroke,
            strokeWidth,
            roughness,
            bowing,
            fillStyle,
          }),
    [d, boilSeed, noStroke, fill, stroke, strokeWidth, roughness, bowing, fillStyle]
  );

  return (
    <g opacity={opacity}>
      {softFill && (
        <path
          d={d}
          fill={softFill}
          transform={noStroke ? undefined : 'translate(3, 3)'}
          opacity={1}
        />
      )}
      {!noStroke && <RenderPathInfos paths={paths} />}
    </g>
  );
};

/**
 * Animated hand-drawn marker ellipse ring to spotlight an object being explained.
 */
export const HighlightRing: React.FC<{
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  progress: number;
  frame: number;
  seed: number;
  color?: string;
}> = ({ cx, cy, rx, ry, progress, frame, seed, color = '#FF6B4A' }) => {
  if (progress <= 0.01) return null;
  const clamped = Math.min(1, Math.max(0, progress));
  const boilSeed = getBoilSeed(frame, seed);
  const pulse = 1 + Math.sin(frame * 0.16) * 0.025;
  const paths = useMemo(
    () =>
      buildRoughEllipsePaths(cx, cy, rx * 2 * pulse, ry * 2 * pulse, {
        seed: boilSeed,
        stroke: color,
        strokeWidth: 5.5,
        roughness: 1.8,
        bowing: 1.5,
      }),
    [cx, cy, rx, ry, pulse, boilSeed, color]
  );

  const perimeter = Math.PI * (3 * (rx + ry) - Math.sqrt((3 * rx + ry) * (rx + 3 * ry))) * 2.2;
  const dashOffset = perimeter * (1 - clamped);

  return (
    <RenderPathInfos
      paths={paths}
      opacity={Math.min(1, clamped * 1.6)}
      strokeDasharray={perimeter}
      strokeDashoffset={dashOffset}
    />
  );
};

/**
 * Hand-drawn sticky callout badge with sketched pointer arrow.
 */
export const HandDrawnCallout: React.FC<{
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  text: string;
  progress: number;
  frame: number;
  seed: number;
  accentColor?: string;
}> = ({
  x,
  y,
  targetX,
  targetY,
  text,
  progress,
  frame,
  seed,
  accentColor = '#FFF3B0',
}) => {
  if (progress <= 0.01) return null;
  const p = Math.min(1, Math.max(0, progress));
  const popScale = 0.72 + 0.28 * (1 - Math.pow(1 - p, 3));
  const boxW = Math.max(150, text.length * 14.5 + 38);
  const boxH = 54;
  const bx = x - boxW / 2;
  const by = y - boxH / 2;

  // Arrowhead pointing to target
  const angle = Math.atan2(targetY - y, targetX - x);
  const arrowLen = 14;
  const ax1 = targetX - Math.cos(angle - 0.5) * arrowLen;
  const ay1 = targetY - Math.sin(angle - 0.5) * arrowLen;
  const ax2 = targetX - Math.cos(angle + 0.5) * arrowLen;
  const ay2 = targetY - Math.sin(angle + 0.5) * arrowLen;

  return (
    <g opacity={Math.min(1, p * 1.8)}>
      {/* Sketched connector line */}
      <RoughLine
        x1={x}
        y1={y + (targetY > y ? boxH / 2 : -boxH / 2)}
        x2={targetX}
        y2={targetY}
        frame={frame}
        seed={seed + 3}
        stroke={INK_COLOR}
        strokeWidth={3.2}
        roughness={1.4}
      />
      <path
        d={`M ${ax1} ${ay1} L ${targetX} ${targetY} L ${ax2} ${ay2}`}
        fill="none"
        stroke={INK_COLOR}
        strokeWidth={3.5}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Sticky note pill */}
      <g transform={`translate(${x}, ${y}) scale(${popScale}) translate(${-x}, ${-y})`}>
        <RoughRect
          x={bx}
          y={by}
          w={boxW}
          h={boxH}
          rx={14}
          softFill={accentColor}
          softFillOffset={4}
          stroke={INK_COLOR}
          strokeWidth={3.2}
          roughness={1.4}
          frame={frame}
          seed={seed}
        />
        <text
          x={x}
          y={y + 8}
          textAnchor="middle"
          fill={INK_COLOR}
          fontFamily="'Patrick Hand', 'Fredoka', cursive, sans-serif"
          fontSize={29}
          fontWeight={700}
        >
          {text}
        </text>
      </g>
    </g>
  );
};
