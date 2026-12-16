import React from 'react';
import type { ProfessorExpression, ProfessorPose } from '../../shared/types';
import {
  RoughCircle,
  RoughLine,
  RoughPath,
  RoughRect,
} from '../handdrawn/RoughShape';
import { INK_COLOR } from '../handdrawn/roughUtils';

interface ProfessorProps {
  x: number;
  y: number;
  scale?: number;
  pose: ProfessorPose;
  expression: ProfessorExpression;
  mouthOpenness: number; // 0..1
  frame: number;
  flipX?: boolean;
}

/**
 * Modular, expressive hand-drawn Professor character with:
 * - Organic RMS-driven lip-sync
 * - Automatic periodic blinking
 * - Idle breathing & lively gestures per pose
 */
export const Professor: React.FC<ProfessorProps> = ({
  x,
  y,
  scale = 1,
  pose,
  expression,
  mouthOpenness,
  frame,
  flipX = false,
}) => {
  const breatheY = Math.sin(frame * 0.11) * 3.2;
  const talkBounce = mouthOpenness * Math.sin(frame * 0.55) * 2.5;
  const headTilt =
    pose === 'thinking'
      ? -7 + Math.sin(frame * 0.08) * 1.5
      : pose === 'surprised'
        ? 5 + Math.sin(frame * 0.25) * 2
        : Math.sin(frame * 0.09) * 2.2 + mouthOpenness * 1.8;

  // Periodic natural blink (closed for 4 frames every ~110 frames)
  const blinkCycle = frame % 112;
  const isBlinking = blinkCycle >= 106 && blinkCycle <= 109;

  const gestureSwing = Math.sin(frame * 0.22) * (4 + mouthOpenness * 8);

  // Determine arm angles/endpoints by pose
  const renderArms = () => {
    switch (pose) {
      case 'pointing_up':
        return (
          <g>
            {/* Left arm relaxed on hip */}
            <RoughPath
              d="M -36 18 Q -72 52 -56 96"
              stroke={INK_COLOR}
              strokeWidth={6}
              roughness={1.1}
              frame={frame}
              seed={911}
            />
            <RoughCircle cx={-54} cy={100} r={11} softFill="#FFD8B8" strokeWidth={3} frame={frame} seed={912} />
            {/* Right arm pointing up with wooden pointer stick */}
            <RoughPath
              d={`M 38 18 Q 86 -18 ${92 + gestureSwing * 0.4} -88`}
              stroke={INK_COLOR}
              strokeWidth={6}
              roughness={1.1}
              frame={frame}
              seed={913}
            />
            <RoughCircle
              cx={92 + gestureSwing * 0.4}
              cy={-90}
              r={11}
              softFill="#FFD8B8"
              strokeWidth={3}
              frame={frame}
              seed={914}
            />
            {/* Pointer stick */}
            <RoughLine
              x1={92 + gestureSwing * 0.4}
              y1={-90}
              x2={125 + gestureSwing * 0.6}
              y2={-168}
              stroke="#C97B3A"
              strokeWidth={5}
              frame={frame}
              seed={915}
            />
          </g>
        );

      case 'pointing_right':
        return (
          <g>
            <RoughPath
              d="M -36 18 Q -70 56 -52 94"
              stroke={INK_COLOR}
              strokeWidth={6}
              roughness={1.1}
              frame={frame}
              seed={921}
            />
            <RoughCircle cx={-50} cy={98} r={11} softFill="#FFD8B8" strokeWidth={3} frame={frame} seed={922} />
            <RoughPath
              d={`M 38 22 Q 95 16 ${132 + gestureSwing * 0.4} ${-6 + gestureSwing * 0.3}`}
              stroke={INK_COLOR}
              strokeWidth={6}
              roughness={1.1}
              frame={frame}
              seed={923}
            />
            <RoughCircle
              cx={134 + gestureSwing * 0.4}
              cy={-6 + gestureSwing * 0.3}
              r={11}
              softFill="#FFD8B8"
              strokeWidth={3}
              frame={frame}
              seed={924}
            />
            <RoughLine
              x1={138 + gestureSwing * 0.4}
              y1={-7 + gestureSwing * 0.3}
              x2={208 + gestureSwing * 0.5}
              y2={-28 + gestureSwing * 0.4}
              stroke="#C97B3A"
              strokeWidth={5}
              frame={frame}
              seed={925}
            />
          </g>
        );

      case 'pointing_left':
        return (
          <g>
            <RoughPath
              d={`M -38 22 Q -96 14 ${-132 - gestureSwing * 0.4} ${-8 + gestureSwing * 0.3}`}
              stroke={INK_COLOR}
              strokeWidth={6}
              roughness={1.1}
              frame={frame}
              seed={931}
            />
            <RoughCircle
              cx={-134 - gestureSwing * 0.4}
              cy={-8 + gestureSwing * 0.3}
              r={11}
              softFill="#FFD8B8"
              strokeWidth={3}
              frame={frame}
              seed={932}
            />
            <RoughPath
              d="M 36 18 Q 70 56 54 94"
              stroke={INK_COLOR}
              strokeWidth={6}
              roughness={1.1}
              frame={frame}
              seed={933}
            />
            <RoughCircle cx={52} cy={98} r={11} softFill="#FFD8B8" strokeWidth={3} frame={frame} seed={934} />
          </g>
        );

      case 'surprised':
        return (
          <g>
            <RoughPath
              d={`M -38 18 Q -88 -8 ${-78 - gestureSwing * 0.3} -64`}
              stroke={INK_COLOR}
              strokeWidth={6}
              roughness={1.1}
              frame={frame}
              seed={941}
            />
            <RoughCircle cx={-78 - gestureSwing * 0.3} cy={-68} r={11} softFill="#FFD8B8" strokeWidth={3} frame={frame} seed={942} />
            <RoughPath
              d={`M 38 18 Q 88 -8 ${78 + gestureSwing * 0.3} -64`}
              stroke={INK_COLOR}
              strokeWidth={6}
              roughness={1.1}
              frame={frame}
              seed={943}
            />
            <RoughCircle cx={78 + gestureSwing * 0.3} cy={-68} r={11} softFill="#FFD8B8" strokeWidth={3} frame={frame} seed={944} />
            {/* Tiny exclamation lines */}
            <RoughLine x1={-66} y1={-124} x2={-78} y2={-148} stroke="#FF6B4A" strokeWidth={4.5} frame={frame} seed={945} />
            <RoughLine x1={66} y1={-124} x2={78} y2={-148} stroke="#FF6B4A" strokeWidth={4.5} frame={frame} seed={946} />
          </g>
        );

      case 'celebrating':
        return (
          <g>
            <RoughPath
              d={`M -38 18 Q -84 -32 ${-86} ${-102 - Math.abs(gestureSwing) * 0.6}`}
              stroke={INK_COLOR}
              strokeWidth={6}
              roughness={1.1}
              frame={frame}
              seed={951}
            />
            <RoughCircle cx={-86} cy={-106 - Math.abs(gestureSwing) * 0.6} r={11} softFill="#FFD8B8" strokeWidth={3} frame={frame} seed={952} />
            <RoughPath
              d={`M 38 18 Q 84 -32 ${86} ${-102 - Math.abs(gestureSwing) * 0.6}`}
              stroke={INK_COLOR}
              strokeWidth={6}
              roughness={1.1}
              frame={frame}
              seed={953}
            />
            <RoughCircle cx={86} cy={-106 - Math.abs(gestureSwing) * 0.6} r={11} softFill="#FFD8B8" strokeWidth={3} frame={frame} seed={954} />
            {/* Celebratory sparkle doodles */}
            <g opacity={0.85 + Math.sin(frame * 0.3) * 0.15}>
              <RoughLine x1={-110} y1={-135} x2={-90} y2={-135} stroke="#F59E0B" strokeWidth={4} frame={frame} seed={955} />
              <RoughLine x1={-100} y1={-145} x2={-100} y2={-125} stroke="#F59E0B" strokeWidth={4} frame={frame} seed={956} />
              <RoughLine x1={90} y1={-135} x2={110} y2={-135} stroke="#F59E0B" strokeWidth={4} frame={frame} seed={957} />
              <RoughLine x1={100} y1={-145} x2={100} y2={-125} stroke="#F59E0B" strokeWidth={4} frame={frame} seed={958} />
            </g>
          </g>
        );

      case 'thinking':
        return (
          <g>
            <RoughPath
              d="M -36 18 Q -70 56 -48 94"
              stroke={INK_COLOR}
              strokeWidth={6}
              roughness={1.1}
              frame={frame}
              seed={961}
            />
            <RoughCircle cx={-46} cy={98} r={11} softFill="#FFD8B8" strokeWidth={3} frame={frame} seed={962} />
            {/* Hand resting near chin */}
            <RoughPath
              d="M 36 22 Q 74 28 28 -18"
              stroke={INK_COLOR}
              strokeWidth={6}
              roughness={1.1}
              frame={frame}
              seed={963}
            />
            <RoughCircle cx={25} cy={-20} r={11} softFill="#FFD8B8" strokeWidth={3} frame={frame} seed={964} />
          </g>
        );

      case 'presenting':
      default:
        return (
          <g>
            <RoughPath
              d={`M -36 20 Q -76 46 ${-84} ${14 + gestureSwing * 0.5}`}
              stroke={INK_COLOR}
              strokeWidth={6}
              roughness={1.1}
              frame={frame}
              seed={971}
            />
            <RoughCircle cx={-86} cy={12 + gestureSwing * 0.5} r={11} softFill="#FFD8B8" strokeWidth={3} frame={frame} seed={972} />
            <RoughPath
              d={`M 36 20 Q 80 42 ${92} ${8 - gestureSwing * 0.5}`}
              stroke={INK_COLOR}
              strokeWidth={6}
              roughness={1.1}
              frame={frame}
              seed={973}
            />
            <RoughCircle cx={94} cy={6 - gestureSwing * 0.5} r={11} softFill="#FFD8B8" strokeWidth={3} frame={frame} seed={974} />
          </g>
        );
    }
  };

  // Organic mouth driven by RMS openness
  const renderMouth = () => {
    const m = Math.min(1, Math.max(0, mouthOpenness));
    if (m < 0.08) {
      if (expression === 'surprised') {
        return <circle cx={4} cy={-30} r={7} fill={INK_COLOR} />;
      }
      if (expression === 'curious') {
        return (
          <path
            d="M -10 -31 Q 4 -27 16 -33"
            fill="none"
            stroke={INK_COLOR}
            strokeWidth={3.6}
            strokeLinecap="round"
          />
        );
      }
      return (
        <path
          d="M -14 -33 Q 2 -20 18 -33"
          fill="none"
          stroke={INK_COLOR}
          strokeWidth={3.8}
          strokeLinecap="round"
        />
      );
    }

    const mouthW = 11 + m * 10;
    const mouthH = 5 + m * 13;
    return (
      <g>
        <ellipse
          cx={3}
          cy={-31 + mouthH * 0.15}
          rx={mouthW}
          ry={mouthH}
          fill="#4A1D24"
          stroke={INK_COLOR}
          strokeWidth={3.2}
        />
        {m > 0.35 && (
          <ellipse
            cx={3}
            cy={-31 + mouthH * 0.55}
            rx={mouthW * 0.58}
            ry={mouthH * 0.34}
            fill="#F28482"
          />
        )}
      </g>
    );
  };

  const browLift =
    expression === 'surprised' ? -8 : expression === 'curious' ? -4 : 0;

  return (
    <g
      transform={`translate(${x}, ${y + breatheY + talkBounce}) scale(${flipX ? -scale : scale}, ${scale})`}
    >
      {/* Ground contact shadow */}
      <ellipse cx={0} cy={148} rx={72} ry={14} fill="#24252E" opacity={0.12} />

      {/* Simple legs */}
      <RoughLine x1={-22} y1={108} x2={-26} y2={145} stroke={INK_COLOR} strokeWidth={7} frame={frame} seed={901} />
      <RoughLine x1={22} y1={108} x2={26} y2={145} stroke={INK_COLOR} strokeWidth={7} frame={frame} seed={902} />
      {/* Little sneakers */}
      <ellipse cx={-32} cy={147} rx={16} ry={8} fill="#E76F51" stroke={INK_COLOR} strokeWidth={3} />
      <ellipse cx={32} cy={147} rx={16} ry={8} fill="#E76F51" stroke={INK_COLOR} strokeWidth={3} />

      {/* Arms behind/around torso */}
      {renderArms()}

      {/* Torso (Teal sweater) */}
      <RoughRect
        x={-44}
        y={2}
        w={88}
        h={108}
        rx={28}
        softFill="#2A9D8F"
        softFillOffset={4}
        stroke={INK_COLOR}
        strokeWidth={4}
        roughness={1.3}
        frame={frame}
        seed={903}
      />

      {/* White shirt collar & coral bow tie */}
      <path
        d="M -20 4 L 0 24 L 20 4"
        fill="#FFFFFF"
        stroke={INK_COLOR}
        strokeWidth={3.2}
        strokeLinejoin="round"
      />
      <path
        d="M -14 16 L 0 23 L -14 30 Z M 14 16 L 0 23 L 14 30 Z"
        fill="#FF6B4A"
        stroke={INK_COLOR}
        strokeWidth={2.6}
        strokeLinejoin="round"
      />
      <circle cx={0} cy={23} r={4.5} fill="#FF6B4A" stroke={INK_COLOR} strokeWidth={2.5} />

      {/* Pocket with tiny pen */}
      <path
        d="M 12 46 L 32 46 L 32 66 Q 22 72 12 66 Z"
        fill="#21867A"
        stroke={INK_COLOR}
        strokeWidth={2.5}
      />
      <line x1={22} y1={35} x2={25} y2={48} stroke="#FFE066" strokeWidth={4} strokeLinecap="round" />

      {/* Head Group */}
      <g transform={`rotate(${headTilt}, 0, -10)`}>
        {/* Head circle */}
        <RoughCircle
          cx={0}
          cy={-62}
          r={52}
          softFill="#FFE0C2"
          softFillOffset={4}
          stroke={INK_COLOR}
          strokeWidth={4}
          roughness={1.25}
          frame={frame}
          seed={905}
        />

        {/* Rosy cheeks */}
        <ellipse cx={-26} cy={-44} rx={8} ry={5} fill="#FF8FA3" opacity={0.45} />
        <ellipse cx={30} cy={-44} rx={8} ry={5} fill="#FF8FA3" opacity={0.45} />

        {/* Simple friendly hair tuft */}
        <RoughPath
          d="M -46 -80 Q -36 -124 4 -120 Q 34 -126 48 -84 Q 24 -102 -8 -98 Q -28 -98 -46 -80 Z"
          softFill="#4A3F35"
          stroke={INK_COLOR}
          strokeWidth={3.2}
          roughness={1.2}
          frame={frame}
          seed={906}
        />

        {/* Eyebrows */}
        <path
          d={`M -28 ${-83 + browLift} Q -16 ${-89 + browLift} -6 ${-83 + browLift}`}
          fill="none"
          stroke={INK_COLOR}
          strokeWidth={3.4}
          strokeLinecap="round"
        />
        <path
          d={`M 10 ${-83 + browLift} Q 22 ${-89 + browLift} 33 ${-83 + browLift}`}
          fill="none"
          stroke={INK_COLOR}
          strokeWidth={3.4}
          strokeLinecap="round"
        />

        {/* Glasses */}
        <circle cx={-16} cy={-64} r={14} fill="#FFFFFF" fillOpacity={0.45} stroke={INK_COLOR} strokeWidth={3.4} />
        <circle cx={21} cy={-64} r={14} fill="#FFFFFF" fillOpacity={0.45} stroke={INK_COLOR} strokeWidth={3.4} />
        <line x1={-2} y1={-64} x2={7} y2={-64} stroke={INK_COLOR} strokeWidth={3.4} />

        {/* Eyes (with blink) */}
        {isBlinking ? (
          <>
            <path d="M -22 -64 Q -16 -60 -10 -64" fill="none" stroke={INK_COLOR} strokeWidth={3.2} strokeLinecap="round" />
            <path d="M 15 -64 Q 21 -60 27 -64" fill="none" stroke={INK_COLOR} strokeWidth={3.2} strokeLinecap="round" />
          </>
        ) : (
          <>
            <circle cx={-14} cy={-64} r={4.2} fill={INK_COLOR} />
            <circle cx={23} cy={-64} r={4.2} fill={INK_COLOR} />
            <circle cx={-15.5} cy={-65.5} r={1.4} fill="#FFFFFF" />
            <circle cx={21.5} cy={-65.5} r={1.4} fill="#FFFFFF" />
          </>
        )}

        {/* Tiny nose */}
        <path
          d="M 3 -56 Q 9 -50 3 -47"
          fill="none"
          stroke={INK_COLOR}
          strokeWidth={2.8}
          strokeLinecap="round"
        />

        {/* Lip-synced mouth */}
        {renderMouth()}
      </g>
    </g>
  );
};
