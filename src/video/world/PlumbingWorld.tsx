import React from 'react';
import type { PlumbingFlowId } from '../../shared/types';
import {
  HandDrawnCallout,
  HighlightRing,
  RoughCircle,
  RoughLine,
  RoughPath,
  RoughPolygon,
  RoughRect,
} from '../handdrawn/RoughShape';
import { INK_COLOR } from '../handdrawn/roughUtils';

export interface PlumbingWorldRenderState {
  frame: number;
  fps: number;
  /** 0 = solid exterior house, 1 = full architectural cutaway showing pipes & subsolo */
  cutawayProgress: number;
  activeFlows: Set<PlumbingFlowId>;
  highlights: Map<string, number>; // target -> 0..1 draw progress
  labels: Map<string, { text: string; progress: number }>;
  smellBlockProgress: number; // 0..1
  questionMarksProgress: number; // 0..1
}

// Exact geometric paths shared by pipes AND animated flowing droplets
const COLD_PIPE_PATH = 'M 530 642 L 530 765 L 725 765 L 725 955 L 676 955';
const DRAIN_SIPHON_PATH =
  'M 645 1046 L 645 1158 C 645 1212, 725 1212, 725 1158 L 725 1140 C 725 1118, 785 1118, 785 1148 L 785 1332';
const SEWAGE_MAIN_PATH = 'M 785 1332 L 1035 1372';

const LABEL_CONFIG: Record<
  string,
  { defaultText: string; x: number; y: number; targetX: number; targetY: number; color: string }
> = {
  water_tank: {
    defaultText: 'Caixa d’água',
    x: 785,
    y: 492,
    targetX: 605,
    targetY: 568,
    color: '#D7F3FF',
  },
  cold_pipes: {
    defaultText: 'Água limpa',
    x: 865,
    y: 725,
    targetX: 730,
    targetY: 765,
    color: '#CFE8FF',
  },
  sink: {
    defaultText: 'Pia e ralo',
    x: 845,
    y: 930,
    targetX: 695,
    targetY: 1005,
    color: '#FFF3B0',
  },
  siphon: {
    defaultText: 'Sifão (selo d’água)',
    x: 618,
    y: 1295,
    targetX: 678,
    targetY: 1196,
    color: '#FFE3B3',
  },
  sewage: {
    defaultText: 'Rede de esgoto',
    x: 895,
    y: 1460,
    targetX: 930,
    targetY: 1365,
    color: '#EBD9C8',
  },
};

const HIGHLIGHT_TARGETS: Record<string, { cx: number; cy: number; rx: number; ry: number }> = {
  water_tank: { cx: 530, cy: 584, rx: 102, ry: 74 },
  cold_pipes: { cx: 615, cy: 765, rx: 140, ry: 44 },
  sink: { cx: 645, cy: 1005, rx: 108, ry: 68 },
  siphon: { cx: 690, cy: 1172, rx: 78, ry: 64 },
  sewage: { cx: 905, cy: 1352, rx: 135, ry: 52 },
};

/**
 * Multi-layered hand-drawn house + plumbing cutaway world (1080x1920 world space).
 * All layers live in the exact same coordinate frame so cutaway walls, zoom, and pan
 * preserve 100% spatial consistency across scenes.
 */
export const PlumbingWorld: React.FC<PlumbingWorldRenderState> = ({
  frame,
  cutawayProgress,
  activeFlows,
  highlights,
  labels,
  smellBlockProgress,
  questionMarksProgress,
}) => {
  const cut = Math.max(0, Math.min(1, cutawayProgress));
  const cloudDrift = Math.sin(frame * 0.018) * 26;
  const sunSpin = frame * 0.35;
  const waterWave = Math.sin(frame * 0.14) * 5;
  const flowDashOffset = -(frame * 4.5);
  const drainDashOffset = -(frame * 3.8);
  const sewageDashOffset = -(frame * 3.2);

  // Smoothly expanding organic jagged polygon for the architectural wall cutaway
  const cutCenterX = 590;
  const cutCenterY = 935;
  const baseCutPoints: [number, number][] = [
    [400, 485],
    [605, 485],
    [760, 565],
    [825, 715],
    [840, 955],
    [835, 1215],
    [740, 1228],
    [430, 1228],
    [390, 1020],
    [405, 760],
  ];
  const scaledCutPoints: [number, number][] = baseCutPoints.map(([px, py]) => [
    cutCenterX + (px - cutCenterX) * cut,
    cutCenterY + (py - cutCenterY) * cut,
  ]);
  const cutPolygonStr = scaledCutPoints.map(([px, py]) => `${px},${py}`).join(' ');

  // Soil cutaway reveals underground sewer pipe in sync with cutawayProgress
  const soilCutPoints: [number, number][] = [
    [660, 1255],
    [1045, 1255],
    [1045, 1445],
    [650, 1445],
  ];
  const scaledSoilCut: [number, number][] = soilCutPoints.map(([px, py]) => [
    850 + (px - 850) * cut,
    1350 + (py - 1350) * cut,
  ]);
  const soilCutStr = scaledSoilCut.map(([px, py]) => `${px},${py}`).join(' ');

  return (
    <g>
      {/* ===================== DEFS: CUTAWAY MASKS ===================== */}
      <defs>
        <mask id="house-exterior-cutaway-mask">
          <rect x={0} y={0} width={1080} height={1920} fill="#FFFFFF" />
          {cut > 0.02 && <polygon points={cutPolygonStr} fill="#000000" />}
        </mask>
        <mask id="soil-cutaway-mask">
          <rect x={0} y={0} width={1080} height={1920} fill="#FFFFFF" />
          {cut > 0.02 && <polygon points={soilCutStr} fill="#000000" />}
        </mask>
        <clipPath id="tank-water-clip">
          <rect x={460} y={534} width={140} height={106} rx={8} />
        </clipPath>
      </defs>

      {/* ===================== LAYER 1: SKY, SUN, CLOUDS, GARDEN ===================== */}
      {/* Soft watercolor sky blob */}
      <ellipse cx={540} cy={620} rx={520} ry={470} fill="#DCEFFB" opacity={0.55} />

      {/* Cute hand-drawn sun */}
      <g transform={`translate(885, 315) rotate(${sunSpin})`}>
        <RoughCircle
          cx={0}
          cy={0}
          r={46}
          softFill="#FFE066"
          softFillOffset={3}
          stroke={INK_COLOR}
          strokeWidth={3.5}
          frame={frame}
          seed={101}
        />
        {[0, 45, 90, 135, 180, 225, 270, 315].map((deg, idx) => {
          const rad = (deg * Math.PI) / 180;
          return (
            <RoughLine
              key={deg}
              x1={Math.cos(rad) * 58}
              y1={Math.sin(rad) * 58}
              x2={Math.cos(rad) * 76}
              y2={Math.sin(rad) * 76}
              stroke="#F59E0B"
              strokeWidth={4}
              frame={frame}
              seed={110 + idx}
            />
          );
        })}
      </g>

      {/* Drifting clouds */}
      <g transform={`translate(${210 + cloudDrift}, 345)`}>
        <RoughPath
          d="M -60 15 C -75 -10, -40 -34, -15 -22 C -4 -44, 38 -42, 48 -18 C 75 -20, 88 8, 66 22 L -52 22 Z"
          softFill="#FFFFFF"
          stroke={INK_COLOR}
          strokeWidth={3}
          roughness={1.2}
          frame={frame}
          seed={120}
        />
      </g>
      <g transform={`translate(${745 - cloudDrift * 0.7}, 390) scale(0.75)`}>
        <RoughPath
          d="M -60 15 C -75 -10, -40 -34, -15 -22 C -4 -44, 38 -42, 48 -18 C 75 -20, 88 8, 66 22 L -52 22 Z"
          softFill="#FFFFFF"
          stroke={INK_COLOR}
          strokeWidth={3}
          roughness={1.2}
          frame={frame}
          seed={121}
        />
      </g>

      {/* Ground grass & soil base */}
      <RoughRect
        x={40}
        y={1228}
        w={1000}
        h={42}
        rx={12}
        softFill="#A3DE83"
        softFillOffset={3}
        stroke={INK_COLOR}
        strokeWidth={3.5}
        frame={frame}
        seed={130}
      />

      {/* Underground soil cutaway base (revealed when cutaway opens) */}
      <g opacity={0.35 + cut * 0.65}>
        <RoughRect
          x={50}
          y={1270}
          w={985}
          h={195}
          rx={14}
          softFill="#D9B791"
          softFillOffset={4}
          fill="#C9A279"
          fillStyle="hachure"
          hachureGap={16}
          stroke={INK_COLOR}
          strokeWidth={3.2}
          frame={frame}
          seed={131}
        />
        {/* Cute soil pebbles */}
        <circle cx={290} cy={1350} r={7} fill="#B08968" />
        <circle cx={435} cy={1395} r={5} fill="#B08968" />
        <circle cx={595} cy={1330} r={6} fill="#B08968" />
        <circle cx={720} cy={1415} r={8} fill="#B08968" />
      </g>

      {/* Little bush on left side of house */}
      <g transform="translate(215, 1212)">
        <RoughPath
          d="M -45 18 C -52 -8, -22 -24, -4 -14 C 12 -32, 46 -22, 46 6 C 58 10, 56 22, 40 22 L -38 22 Z"
          softFill="#7ED374"
          stroke={INK_COLOR}
          strokeWidth={3.2}
          frame={frame}
          seed={135}
        />
      </g>

      {/* ===================== LAYER 2: HOUSE INTERIOR (BEHIND CUTAWAY) ===================== */}
      <g opacity={cut > 0.01 ? 1 : 0}>
        {/* Attic interior backdrop */}
        <RoughPolygon
          points={[
            [570, 425],
            [895, 668],
            [245, 668],
          ]}
          softFill="#F4EBD9"
          softFillOffset={0}
          stroke={INK_COLOR}
          strokeWidth={3.5}
          frame={frame}
          seed={200}
        />

        {/* Room interior tiled wall */}
        <RoughRect
          x={260}
          y={668}
          w={620}
          h={562}
          rx={4}
          softFill="#EBF6F5"
          softFillOffset={0}
          stroke={INK_COLOR}
          strokeWidth={3.5}
          frame={frame}
          seed={201}
        />

        {/* Subtle sketchy bathroom/kitchen wall tiles */}
        <g opacity={0.22}>
          {[740, 810, 880, 950, 1020, 1090, 1160].map((ty) => (
            <line key={ty} x1={270} y1={ty} x2={870} y2={ty} stroke="#7FA8A5" strokeWidth={2} />
          ))}
          {[350, 440, 530, 620, 710, 800].map((tx) => (
            <line key={tx} x1={tx} y1={675} x2={tx} y2={1225} stroke="#7FA8A5" strokeWidth={2} />
          ))}
        </g>

        {/* Wooden attic floor beam */}
        <RoughRect
          x={252}
          y={652}
          w={636}
          h={24}
          softFill="#C99A6B"
          softFillOffset={2}
          stroke={INK_COLOR}
          strokeWidth={3.2}
          frame={frame}
          seed={202}
        />

        {/* Cute framed mirror above the sink */}
        <RoughRect
          x={588}
          y={812}
          w={112}
          h={104}
          rx={14}
          softFill="#D7F3FF"
          softFillOffset={3}
          stroke={INK_COLOR}
          strokeWidth={3.2}
          frame={frame}
          seed={205}
        />
        <line x1={610} y1={832} x2={640} y2={862} stroke="#FFFFFF" strokeWidth={4} strokeLinecap="round" opacity={0.85} />
        <line x1={624} y1={828} x2={644} y2={848} stroke="#FFFFFF" strokeWidth={3} strokeLinecap="round" opacity={0.85} />

        {/* -------- CAIXA D'ÁGUA (ATTIC WATER TANK) -------- */}
        <g>
          {/* Animated sloshing water inside tank */}
          <g clipPath="url(#tank-water-clip)">
            <path
              d={`M 452 ${566 + waterWave} Q 492 ${557 - waterWave}, 530 ${566 + waterWave} T 608 ${566 - waterWave} L 608 648 L 452 648 Z`}
              fill="#63C5F2"
              opacity={0.9}
            />
            <path
              d={`M 452 ${580 - waterWave} Q 492 ${572 + waterWave}, 530 ${580 - waterWave} T 608 ${580 + waterWave} L 608 648 L 452 648 Z`}
              fill="#38A3E8"
              opacity={0.58}
            />
          </g>
          {/* Tank body */}
          <RoughRect
            x={458}
            y={530}
            w={144}
            h={112}
            rx={10}
            fill="none"
            stroke={INK_COLOR}
            strokeWidth={4}
            frame={frame}
            seed={210}
          />
          {/* Tank lid */}
          <RoughRect
            x={450}
            y={518}
            w={160}
            h={16}
            rx={6}
            softFill="#56A7E6"
            softFillOffset={2}
            stroke={INK_COLOR}
            strokeWidth={3.5}
            frame={frame}
            seed={211}
          />
          {/* Little float ball (boia) */}
          <line x1={465} y1={548} x2={504} y2={562 + waterWave * 0.7} stroke={INK_COLOR} strokeWidth={3} />
          <circle cx={509} cy={564 + waterWave * 0.7} r={8.5} fill="#FF9F43" stroke={INK_COLOR} strokeWidth={2.5} />
        </g>

        {/* ===================== LAYER 3: PLUMBING & FLOW MECHANICS ===================== */}

        {/* --- COLD WATER PIPE NETWORK (BLUE) --- */}
        {/* Outer ink casing */}
        <path
          d={COLD_PIPE_PATH}
          fill="none"
          stroke={INK_COLOR}
          strokeWidth={24}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Blue pipe body */}
        <path
          d={COLD_PIPE_PATH}
          fill="none"
          stroke="#48A0F5"
          strokeWidth={16}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Subtle pipe highlight */}
        <path
          d={COLD_PIPE_PATH}
          fill="none"
          stroke="#A8D8FF"
          strokeWidth={4}
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity={0.75}
        />

        {/* Animated cold water flow pulses */}
        {activeFlows.has('cold_water') && (
          <path
            d={COLD_PIPE_PATH}
            fill="none"
            stroke="#FFFFFF"
            strokeWidth={7}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray="16 26"
            strokeDashoffset={flowDashOffset}
            opacity={0.95}
          />
        )}

        {/* Red shut-off valve (Registro) on horizontal pipe */}
        <g transform="translate(605, 765)">
          <rect x={-12} y={-14} width={24} height={28} rx={4} fill="#D9E2EC" stroke={INK_COLOR} strokeWidth={3} />
          <line x1={0} y1={-14} x2={0} y2={-28} stroke={INK_COLOR} strokeWidth={4} />
          <ellipse cx={0} cy={-31} rx={20} ry={7} fill="#EF476F" stroke={INK_COLOR} strokeWidth={3} />
        </g>

        {/* --- FAUCET & SINK --- */}
        {/* Faucet spout */}
        <path
          d="M 678 955 Q 645 952 645 977"
          fill="none"
          stroke={INK_COLOR}
          strokeWidth={14}
          strokeLinecap="round"
        />
        <path
          d="M 678 955 Q 645 952 645 977"
          fill="none"
          stroke="#CBD5E1"
          strokeWidth={8}
          strokeLinecap="round"
        />
        {/* Faucet handle */}
        <line x1={676} y1={948} x2={676} y2={934} stroke={INK_COLOR} strokeWidth={4} />
        <line x1={666} y1={934} x2={686} y2={934} stroke="#3B82F6" strokeWidth={5} strokeLinecap="round" />

        {/* Pouring water stream from faucet into sink */}
        {activeFlows.has('faucet_stream') && (
          <g>
            <line
              x1={645}
              y1={980}
              x2={645}
              y2={1028}
              stroke="#38BDF8"
              strokeWidth={9}
              strokeLinecap="round"
              opacity={0.85}
            />
            <line
              x1={645}
              y1={980}
              x2={645}
              y2={1028}
              stroke="#FFFFFF"
              strokeWidth={4}
              strokeDasharray="6 10"
              strokeDashoffset={-(frame * 4)}
              strokeLinecap="round"
            />
            {/* Cute splash droplets */}
            <circle cx={633} cy={1016 - Math.abs(Math.sin(frame * 0.4)) * 9} r={3.5} fill="#38BDF8" />
            <circle cx={657} cy={1014 - Math.abs(Math.cos(frame * 0.45)) * 10} r={3.5} fill="#38BDF8" />
          </g>
        )}

        {/* Sink basin (Pia) */}
        <RoughPath
          d="M 562 992 L 728 992 L 712 1046 Q 645 1058 578 1046 Z"
          softFill="#FFFFFF"
          stroke={INK_COLOR}
          strokeWidth={4}
          roughness={1.15}
          frame={frame}
          seed={220}
        />
        {/* Countertop rim */}
        <RoughRect
          x={548}
          y={984}
          w={194}
          h={14}
          rx={5}
          softFill="#D4E4ED"
          softFillOffset={2}
          stroke={INK_COLOR}
          strokeWidth={3.2}
          frame={frame}
          seed={221}
        />
        {/* Drain grille inside sink */}
        <ellipse cx={645} cy={1038} rx={16} ry={4.5} fill="#64748B" stroke={INK_COLOR} strokeWidth={2} />

        {/* --- DRAIN & U-SHAPED SIPHON (SIFÃO) --- */}
        {/* Outer ink pipe */}
        <path
          d={DRAIN_SIPHON_PATH}
          fill="none"
          stroke={INK_COLOR}
          strokeWidth={28}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Pipe interior (soft cream-gray PVC so water seal stands out clearly!) */}
        <path
          d={DRAIN_SIPHON_PATH}
          fill="none"
          stroke="#E5E7EB"
          strokeWidth={20}
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* VISIBLE WATER SEAL (SELO HÍDRICO) trapped inside the U-bend of the siphon */}
        <path
          d="M 645 1148 L 645 1158 C 645 1212, 725 1212, 725 1158 L 725 1148"
          fill="none"
          stroke="#38BDF8"
          strokeWidth={18}
          strokeLinecap="butt"
        />
        <path
          d="M 645 1160 C 645 1208, 725 1208, 725 1160"
          fill="none"
          stroke="#7DD3FC"
          strokeWidth={6}
          strokeLinecap="round"
          opacity={0.9}
        />
        {/* Little water surface meniscus lines inside siphon */}
        <line x1={637} y1={1148 + Math.sin(frame * 0.2) * 1.5} x2={653} y2={1148 + Math.sin(frame * 0.2) * 1.5} stroke="#0284C7" strokeWidth={3} />
        <line x1={717} y1={1148 - Math.sin(frame * 0.2) * 1.5} x2={733} y2={1148 - Math.sin(frame * 0.2) * 1.5} stroke="#0284C7" strokeWidth={3} />

        {/* Animated drain water flowing through siphon */}
        {activeFlows.has('drain_water') && (
          <path
            d={DRAIN_SIPHON_PATH}
            fill="none"
            stroke="#0EA5E9"
            strokeWidth={7}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray="12 24"
            strokeDashoffset={drainDashOffset}
          />
        )}

        {/* --- BAD SMELL WAVES BLOCKED BY SIPHON WATER SEAL (SCENE 4 & 5) --- */}
        {smellBlockProgress > 0.02 && (
          <g opacity={Math.min(1, smellBlockProgress * 1.5)}>
            {/* Wavy green odor lines coming up from sewer side toward siphon */}
            {[0, 1, 2].map((idx) => {
              const phase = (frame * 0.08 + idx * 0.33) % 1;
              const cy = 1265 - phase * 105;
              const cx = 785 - Math.max(0, (phase - 0.55) * 115);
              const wobble = Math.sin(frame * 0.3 + idx * 2) * 6;
              const waveOpacity = phase > 0.85 ? (1 - phase) / 0.15 : 0.9;
              return (
                <path
                  key={idx}
                  d={`M ${cx - 8} ${cy + 14} Q ${cx + wobble} ${cy + 5}, ${cx - 4} ${cy - 4} T ${cx + 4} ${cy - 18}`}
                  fill="none"
                  stroke="#65A30D"
                  strokeWidth={4.5}
                  strokeLinecap="round"
                  opacity={waveOpacity}
                />
              );
            })}
            {/* Hand-drawn red "X" barrier right at the siphon seal */}
            <g transform={`translate(725, 1146) scale(${0.85 + Math.sin(frame * 0.25) * 0.08})`}>
              <circle cx={0} cy={0} r={19} fill="#FEE2E2" stroke="#EF4444" strokeWidth={3.5} />
              <line x1={-8} y1={-8} x2={8} y2={8} stroke="#EF4444" strokeWidth={4.5} strokeLinecap="round" />
              <line x1={8} y1={-8} x2={-8} y2={8} stroke="#EF4444" strokeWidth={4.5} strokeLinecap="round" />
            </g>
          </g>
        )}

        {/* --- UNDERGROUND SLOPED SEWAGE MAIN PIPE --- */}
        <path
          d={SEWAGE_MAIN_PATH}
          fill="none"
          stroke={INK_COLOR}
          strokeWidth={32}
          strokeLinecap="round"
        />
        <path
          d={SEWAGE_MAIN_PATH}
          fill="none"
          stroke="#9C7A65"
          strokeWidth={22}
          strokeLinecap="round"
        />
        {activeFlows.has('sewage_main') && (
          <path
            d={SEWAGE_MAIN_PATH}
            fill="none"
            stroke="#FDE68A"
            strokeWidth={7}
            strokeLinecap="round"
            strokeDasharray="14 22"
            strokeDashoffset={sewageDashOffset}
            opacity={0.9}
          />
        )}
        {/* Street sewer connection box at right edge */}
        <RoughRect
          x={995}
          y={1325}
          w={62}
          h={92}
          rx={8}
          softFill="#94A3B8"
          softFillOffset={2}
          stroke={INK_COLOR}
          strokeWidth={3.5}
          frame={frame}
          seed={230}
        />
      </g>

      {/* ===================== LAYER 4: EXTERIOR WALL & ROOF (MASKED BY CUTAWAY) ===================== */}
      <g mask="url(#house-exterior-cutaway-mask)">
        {/* Exterior house wall (warm butter cream) */}
        <RoughRect
          x={260}
          y={668}
          w={620}
          h={562}
          rx={6}
          softFill="#F9E5B4"
          softFillOffset={5}
          stroke={INK_COLOR}
          strokeWidth={4.2}
          frame={frame}
          seed={301}
        />

        {/* Decorative subtle bricks on exterior wall */}
        <g opacity={0.35}>
          <RoughRect x={300} y={735} w={42} h={18} stroke="#C99A6B" strokeWidth={2.2} frame={frame} seed={302} />
          <RoughRect x={324} y={755} w={42} h={18} stroke="#C99A6B" strokeWidth={2.2} frame={frame} seed={303} />
          <RoughRect x={765} y={1085} w={42} h={18} stroke="#C99A6B" strokeWidth={2.2} frame={frame} seed={304} />
        </g>

        {/* Cute wooden front door (left side — remains partially visible even when cutaway opens!) */}
        <RoughRect
          x={302}
          y={995}
          w={108}
          h={235}
          rx={8}
          softFill="#C68B59"
          softFillOffset={4}
          stroke={INK_COLOR}
          strokeWidth={3.8}
          frame={frame}
          seed={305}
        />
        <RoughCircle cx={386} cy={1120} r={7} softFill="#FFE066" strokeWidth={2.5} frame={frame} seed={306} />

        {/* Exterior window (disappears seamlessly inside cutaway) */}
        <RoughRect
          x={605}
          y={800}
          w={150}
          h={138}
          rx={10}
          softFill="#BCE6FF"
          softFillOffset={4}
          stroke={INK_COLOR}
          strokeWidth={3.8}
          frame={frame}
          seed={307}
        />
        <RoughLine x1={680} y1={800} x2={680} y2={938} strokeWidth={3.2} frame={frame} seed={308} />
        <RoughLine x1={605} y1={869} x2={755} y2={869} strokeWidth={3.2} frame={frame} seed={309} />
        {/* Window sill */}
        <RoughRect x={592} y={934} w={176} h={16} rx={4} softFill="#E76F51" strokeWidth={3} frame={frame} seed={310} />

        {/* Chimney */}
        <RoughRect
          x={322}
          y={458}
          w={56}
          h={125}
          rx={4}
          softFill="#D66853"
          softFillOffset={3}
          stroke={INK_COLOR}
          strokeWidth={3.8}
          frame={frame}
          seed={311}
        />

        {/* Warm terracotta roof */}
        <RoughPolygon
          points={[
            [570, 412],
            [932, 675],
            [208, 675],
          ]}
          softFill="#E76F51"
          softFillOffset={5}
          fill="#D45D41"
          fillStyle="hachure"
          hachureGap={18}
          stroke={INK_COLOR}
          strokeWidth={4.4}
          frame={frame}
          seed={312}
        />
      </g>

      {/* Soil front cover masked by soil cutaway */}
      {cut < 0.99 && (
        <g mask="url(#soil-cutaway-mask)">
          <rect x={54} y={1272} width={980} height={190} rx={12} fill="#DEC2A1" />
        </g>
      )}

      {/* Hand-drawn torn cross-section rim drawn AROUND the cutaway opening */}
      {cut > 0.08 && (
        <g opacity={Math.min(1, cut * 1.4)}>
          <polygon
            points={cutPolygonStr}
            fill="none"
            stroke="#E5D3B3"
            strokeWidth={13}
            strokeLinejoin="round"
          />
          <RoughPolygon
            points={scaledCutPoints}
            fill="none"
            stroke={INK_COLOR}
            strokeWidth={4.2}
            roughness={1.7}
            frame={frame}
            seed={350}
          />
        </g>
      )}

      {/* ===================== LAYER 5: ANNOTATIONS, HIGHLIGHTS & BEATS ===================== */}

      {/* Scene 1 floating question marks ("?") */}
      {questionMarksProgress > 0.02 && (
        <g opacity={Math.min(1, questionMarksProgress * 1.6)}>
          {[
            { x: 465, y: 865, rot: -12, size: 74, delay: 0 },
            { x: 585, y: 740, rot: 8, size: 88, delay: 0.2 },
            { x: 705, y: 895, rot: 14, size: 68, delay: 0.35 },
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

      {/* Animated marker highlight rings */}
      {Array.from(highlights.entries()).map(([target, progress], idx) => {
        const cfg = HIGHLIGHT_TARGETS[target];
        if (!cfg) return null;
        return (
          <HighlightRing
            key={target}
            cx={cfg.cx}
            cy={cfg.cy}
            rx={cfg.rx}
            ry={cfg.ry}
            progress={progress}
            frame={frame}
            seed={500 + idx * 13}
          />
        );
      })}

      {/* Animated hand-drawn callout labels */}
      {Array.from(labels.entries()).map(([target, info], idx) => {
        const cfg = LABEL_CONFIG[target];
        if (!cfg) return null;
        return (
          <HandDrawnCallout
            key={target}
            x={cfg.x}
            y={cfg.y}
            targetX={cfg.targetX}
            targetY={cfg.targetY}
            text={info.text || cfg.defaultText}
            progress={info.progress}
            frame={frame}
            seed={600 + idx * 17}
            accentColor={cfg.color}
          />
        );
      })}
    </g>
  );
};
