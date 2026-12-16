import React from 'react';
import type { SceneMood } from '../../shared/types';

/** 0 = full daylight paper, 1 = full night sky */
export function moodToNightLevel(mood?: SceneMood): number {
  if (mood === 'night') return 1;
  if (mood === 'night_lamp') return 0.92;
  return 0;
}

/** 0 = no warm lamp glow, 1 = full soft amber lamp glow */
export function moodToLampLevel(mood?: SceneMood): number {
  return mood === 'night_lamp' ? 1 : 0;
}

const STARS: Array<[number, number, number, number]> = [
  [96, 96, 3.4, 0],
  [250, 300, 2.6, 1.3],
  [420, 40, 2.8, 2.1],
  [640, 310, 3.2, 0.7],
  [790, 52, 2.6, 1.9],
  [960, 330, 3.4, 2.7],
  [1030, 560, 2.8, 0.4],
  [48, 640, 3.0, 1.6],
  [60, 1010, 2.6, 2.4],
  [1020, 1010, 3.2, 1.1],
  [980, 1380, 2.8, 2.9],
  [330, 1700, 2.6, 0.9],
  [560, 1650, 3.0, 2.2],
  [820, 1760, 2.8, 1.5],
  [140, 1840, 2.6, 0.2],
  [1000, 1830, 3.0, 2.6],
];

/**
 * Screen-space night backdrop (deep indigo gradient, twinkling stars, crescent moon).
 * Drawn behind the persistent world stage so the paper theme turns into a calm night.
 */
export const NightSky: React.FC<{ level: number; frame: number }> = ({ level, frame }) => {
  if (level <= 0.01) return null;
  return (
    <g opacity={Math.min(1, level)}>
      <defs>
        <linearGradient id="night-sky-grad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#101835" />
          <stop offset="55%" stopColor="#1F2B57" />
          <stop offset="100%" stopColor="#2E3B72" />
        </linearGradient>
        <radialGradient id="night-moon-glow">
          <stop offset="0%" stopColor="#FFF3C4" stopOpacity={0.55} />
          <stop offset="100%" stopColor="#FFF3C4" stopOpacity={0} />
        </radialGradient>
      </defs>
      <rect x={0} y={0} width={1080} height={1920} fill="url(#night-sky-grad)" />

      {STARS.map(([x, y, r, phase], i) => {
        const tw = 0.55 + 0.45 * Math.sin(frame * 0.09 + phase * 2.3);
        return (
          <g key={i} opacity={tw}>
            <circle cx={x} cy={y} r={r} fill="#FFF8DC" />
            <path
              d={`M ${x - r * 2.6} ${y} L ${x + r * 2.6} ${y} M ${x} ${y - r * 2.6} L ${x} ${y + r * 2.6}`}
              stroke="#FFF8DC"
              strokeWidth={1.6}
              strokeLinecap="round"
              opacity={0.7}
            />
          </g>
        );
      })}

      {/* Crescent moon (top-left, clear of title and scene badge) */}
      <circle cx={132} cy={332} r={110} fill="url(#night-moon-glow)" />
      <path
        d="M 150 284 A 52 52 0 1 0 150 380 A 40 40 0 1 1 150 284 Z"
        fill="#FFF1B8"
        stroke="#F3DE8E"
        strokeWidth={3}
        strokeLinejoin="round"
      />
    </g>
  );
};

/** Soft warm amber glow cast by a dim night lamp (drawn above the world, below UI chrome). */
export const LampGlow: React.FC<{ level: number; frame: number }> = ({ level, frame }) => {
  if (level <= 0.01) return null;
  const flicker = 0.94 + 0.06 * Math.sin(frame * 0.07);
  return (
    <g opacity={level * flicker} style={{ pointerEvents: 'none' }}>
      <defs>
        <radialGradient id="lamp-glow-grad" cx="0.5" cy="0.45" r="0.6">
          <stop offset="0%" stopColor="#FFC970" stopOpacity={0.34} />
          <stop offset="60%" stopColor="#FFB45A" stopOpacity={0.14} />
          <stop offset="100%" stopColor="#FFB45A" stopOpacity={0} />
        </radialGradient>
      </defs>
      <rect x={0} y={0} width={1080} height={1920} fill="url(#lamp-glow-grad)" />
    </g>
  );
};
