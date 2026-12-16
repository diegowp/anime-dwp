import React, { useMemo } from 'react';
import {
  AbsoluteFill,
  Audio,
  Easing,
  Sequence,
  interpolate,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import {
  computeSfxCues,
  computeTimeline,
  getBeatState,
  getMouthOpenness,
  getSceneAtFrame,
  getSpeechActivityAtFrame,
} from '../shared/timeline';
import type { PaperThemeId, PlumbingFlowId, ProjectSpec } from '../shared/types';
import { CaptionsOverlay } from './captions/CaptionsOverlay';
import { Professor } from './character/Professor';
import { RoughRect } from './handdrawn/RoughShape';
import { INK_COLOR } from './handdrawn/roughUtils';
import { DeclarativeWorld } from './world/DeclarativeWorld';
import { LampGlow, moodToLampLevel, moodToNightLevel, NightSky } from './world/NightSky';
import { PlumbingWorld } from './world/PlumbingWorld';

export type DidacticVideoProps = {
  project: ProjectSpec;
  /** Optional base URL for audio assets (e.g., http://127.0.0.1:3001 during headless render) */
  mediaBaseUrl?: string;
  /** When true, skips mounting <Audio> tags (used when system FFmpeg muxes WAV tracks externally) */
  muteAudioTracks?: boolean;
};

const TRANSITION_FRAMES = 22;

const PAPER_THEMES: Record<PaperThemeId, { bg: string; grid: string; bar: string }> = {
  'paper-warm': { bg: '#FAF6EE', grid: '#ECE4D5', bar: '#2A9D8F' },
  'blueprint-light': { bg: '#EFF6FF', grid: '#CBDFF8', bar: '#2563EB' },
  'mint-studio': { bg: '#EEF8F4', grid: '#D2EBE0', bar: '#0F766E' },
  'craft-peach': { bg: '#FBF2E6', grid: '#EBD9C3', bar: '#E76F51' },
};

function resolveMediaUrl(relativeUrl: string, mediaBaseUrl?: string): string {
  if (/^https?:\/\//i.test(relativeUrl)) return relativeUrl;
  if (!mediaBaseUrl) return relativeUrl;
  return `${mediaBaseUrl.replace(/\/$/, '')}${relativeUrl}`;
}

export const DidacticVideo: React.FC<DidacticVideoProps> = ({
  project,
  mediaBaseUrl = '',
  muteAudioTracks = false,
}) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();

  const timeline = useMemo(() => computeTimeline(project), [project]);
  const sfxCues = useMemo(() => computeSfxCues(project, timeline), [project, timeline]);
  const audioDesign = {
    bgmTrack: project.meta.audioDesign?.bgmTrack ?? 'curious',
    bgmVolume: project.meta.audioDesign?.bgmVolume ?? 0.16,
    autoDucking: project.meta.audioDesign?.autoDucking ?? true,
    enableSfx: project.meta.audioDesign?.enableSfx ?? true,
    sfxVolume: project.meta.audioDesign?.sfxVolume ?? 0.32,
  };
  const active = getSceneAtFrame(timeline, frame);
  const { computed, prevComputed, localFrame, localSec } = active;
  const scene = computed.scene;
  const prevScene = prevComputed?.scene ?? scene;

  // Smooth cubic transition for camera, cutawayProgress, and Professor position
  const t = interpolate(localFrame, [0, TRANSITION_FRAMES], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.inOut(Easing.cubic),
  });

  const camX = interpolate(t, [0, 1], [prevScene.camera.x, scene.camera.x]);
  const camY = interpolate(t, [0, 1], [prevScene.camera.y, scene.camera.y]);
  const camZoom = interpolate(t, [0, 1], [prevScene.camera.zoom, scene.camera.zoom]);

  // Cutaway opens slightly slower & more dramatically so the viewer enjoys the wall peeling open
  const cutawayT = interpolate(localFrame, [4, 34], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.inOut(Easing.cubic),
  });
  const cutawayProgress = interpolate(
    cutawayT,
    [0, 1],
    [prevScene.cutawayProgress, scene.cutawayProgress]
  );

  // Professor screen-space interpolation
  const profX = interpolate(t, [0, 1], [prevScene.professor.x, scene.professor.x]);
  const profY = interpolate(t, [0, 1], [prevScene.professor.y, scene.professor.y]);
  const profScale = interpolate(t, [0, 1], [prevScene.professor.scale, scene.professor.scale]);
  const mouthOpenness = getMouthOpenness(computed, localFrame, timeline.fps);

  // Ambient mood (day / night / night_lamp) cross-fades together with the camera
  const nightLevel = interpolate(
    t,
    [0, 1],
    [moodToNightLevel(prevScene.mood), moodToNightLevel(scene.mood)]
  );
  const lampLevel = interpolate(
    t,
    [0, 1],
    [moodToLampLevel(prevScene.mood), moodToLampLevel(scene.mood)]
  );

  // Evaluate scene base state + word-synced beats
  const activeFlows = new Set<string>(scene.activeFlows ?? []);
  const highlights = new Map<string, number>();
  const labels = new Map<string, { text: string; progress: number }>();

  for (const h of scene.highlights ?? []) {
    highlights.set(h, 1);
  }
  for (const l of scene.visibleLabels ?? []) {
    labels.set(l, { text: '', progress: 1 });
  }

  let smellBlockProgress = scene.showSmellBlock ? 1 : 0;
  let questionMarksProgress = scene.showQuestionMarks ? 1 : 0;

  for (const beat of scene.beats ?? []) {
    const state = getBeatState(beat, computed, localSec);
    if (!state.active) continue;
    const animP = Math.min(1, state.elapsedSec / 0.55);

    switch (beat.action) {
      case 'startFlow':
        activeFlows.add(beat.target);
        break;
      case 'highlight':
        highlights.set(beat.target, Math.max(highlights.get(beat.target) ?? 0, animP));
        break;
      case 'showLabel':
        labels.set(beat.target, {
          text: beat.label || '',
          progress: Math.max(labels.get(beat.target)?.progress ?? 0, animP),
        });
        break;
      case 'showSmellBlock':
        smellBlockProgress = Math.max(smellBlockProgress, animP);
        break;
      case 'showQuestionMarks':
        questionMarksProgress = Math.max(questionMarksProgress, animP);
        break;
    }
  }

  const themePalette = PAPER_THEMES[project.world.theme] ?? PAPER_THEMES['paper-warm'];
  const paperBg = themePalette.bg;
  const gridColor = themePalette.grid;

  // Camera transform maps world point (camX, camY) to screen center (width/2, height/2)
  const cameraTransform = `translate(${width / 2}, ${height / 2}) scale(${camZoom}) translate(${-camX}, ${-camY})`;

  return (
    <AbsoluteFill style={{ backgroundColor: paperBg, overflow: 'hidden' }}>
      {/* ==================== BACKGROUND MUSIC WITH AUTO-DUCKING ==================== */}
      {!muteAudioTracks && audioDesign.bgmTrack !== 'none' && audioDesign.bgmVolume > 0 && (
        <Audio
          loop
          src={resolveMediaUrl(
            `/media/_audio_library/bgm_${audioDesign.bgmTrack}.wav`,
            mediaBaseUrl
          )}
          volume={(f) => {
            const fadeOut = interpolate(
              f,
              [Math.max(0, timeline.totalDurationFrames - timeline.fps), timeline.totalDurationFrames],
              [1, 0],
              { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
            );
            if (!audioDesign.autoDucking) {
              return audioDesign.bgmVolume * fadeOut;
            }
            const speech = getSpeechActivityAtFrame(timeline, f);
            const duckFactor = 1 - speech * 0.72; // Dips to ~28% under narration, swells during pauses
            return audioDesign.bgmVolume * duckFactor * fadeOut;
          }}
        />
      )}

      {/* ==================== SYNCHRONIZED STUDIO SFX CUES ==================== */}
      {!muteAudioTracks &&
        audioDesign.enableSfx &&
        audioDesign.sfxVolume > 0 &&
        sfxCues.map((cue) => (
          <Sequence
            key={cue.id}
            from={cue.frame}
            durationInFrames={22}
            name={`SFX: ${cue.kind}`}
          >
            <Audio
              src={resolveMediaUrl(
                `/media/_audio_library/sfx_${cue.kind}.wav`,
                mediaBaseUrl
              )}
              volume={audioDesign.sfxVolume * (cue.volumeScale ?? 1)}
            />
          </Sequence>
        ))}

      {/* ==================== SCENE-SYNCED NARRATION TRACKS ==================== */}
      {!muteAudioTracks &&
        timeline.scenes.map((cs) => {
          if (!cs.scene.audio?.relativeUrl) return null;
          return (
            <Sequence
              key={cs.scene.id}
              from={cs.startFrame}
              durationInFrames={cs.durationFrames}
              name={`Audio: ${cs.scene.title}`}
            >
              <Audio src={resolveMediaUrl(cs.scene.audio.relativeUrl, mediaBaseUrl)} />
            </Sequence>
          );
        })}

      {/* ==================== MASTER SVG CANVAS (1080x1920) ==================== */}
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        style={{ position: 'absolute', inset: 0 }}
      >
        {/* Subtle notebook paper dot/grid background */}
        <defs>
          <pattern id="paper-grid" width="44" height="44" patternUnits="userSpaceOnUse">
            <path
              d="M 44 0 L 0 0 0 44"
              fill="none"
              stroke={gridColor}
              strokeWidth="1.5"
              opacity={0.7}
            />
          </pattern>
        </defs>
        <rect x={0} y={0} width={width} height={height} fill={paperBg} />
        <rect x={0} y={0} width={width} height={height} fill="url(#paper-grid)" />

        {/* Night sky (stars + moon) fades in over the paper when the scene mood is night */}
        <NightSky level={nightLevel} frame={frame} />

        {/* Subtle warm paper vignette */}
        <rect
          x={24}
          y={24}
          width={width - 48}
          height={height - 48}
          rx={32}
          fill="none"
          stroke={INK_COLOR}
          strokeWidth={3}
          strokeDasharray="18 14"
          opacity={0.14}
        />

        {/* -------- CAMERA-DRIVEN PERSISTENT WORLD STAGE -------- */}
        <g transform={cameraTransform}>
          {project.world.template === 'declarative-dsl' && project.world.declarative ? (
            <DeclarativeWorld
              spec={project.world.declarative}
              frame={frame}
              fps={timeline.fps}
              activeSceneId={scene.id}
              localFrame={localFrame}
              cutawayProgress={cutawayProgress}
              activeFlows={activeFlows}
              highlights={highlights}
              labels={labels}
              questionMarksProgress={questionMarksProgress}
              nightLevel={nightLevel}
              sceneOutcome={scene.outcome}
              sceneInstances={scene.instances}
            />
          ) : (
            <PlumbingWorld
              frame={frame}
              fps={timeline.fps}
              cutawayProgress={cutawayProgress}
              activeFlows={activeFlows as Set<PlumbingFlowId>}
              highlights={highlights}
              labels={labels}
              smellBlockProgress={smellBlockProgress}
              questionMarksProgress={questionMarksProgress}
            />
          )}
        </g>

        {/* Warm amber lamp glow for "night_lamp" scenes */}
        <LampGlow level={lampLevel} frame={frame} />

        {/* -------- TOP TITLE / TOPIC BADGE (SAFE ZONE) -------- */}
        <g transform="translate(540, 148)">
          <RoughRect
            x={-370}
            y={-58}
            w={740}
            h={112}
            rx={22}
            softFill="#FFFDF7"
            softFillOffset={6}
            stroke={INK_COLOR}
            strokeWidth={4}
            roughness={1.25}
            frame={frame}
            seed={801}
          />
          {project.world.badgeText && (() => {
            const badgeW = Math.max(185, project.world.badgeText.length * 13.5 + 42);
            return (
              <g transform="translate(-260, -58)">
                <RoughRect
                  x={-88}
                  y={-22}
                  w={badgeW}
                  h={42}
                  rx={12}
                  softFill="#FFE066"
                  softFillOffset={3}
                  stroke={INK_COLOR}
                  strokeWidth={3}
                  frame={frame}
                  seed={802}
                />
                <text
                  x={-88 + badgeW / 2}
                  y={7}
                  textAnchor="middle"
                  fill={INK_COLOR}
                  fontFamily="'Fredoka', sans-serif"
                  fontSize={22}
                  fontWeight={700}
                >
                  {project.world.badgeText}
                </text>
              </g>
            );
          })()}
          <text
            x={0}
            y={15}
            textAnchor="middle"
            fill={INK_COLOR}
            fontFamily="'Fredoka', 'Patrick Hand', sans-serif"
            fontSize={36}
            fontWeight={700}
          >
            {project.meta.title}
          </text>
        </g>

        {/* -------- SCENE INDICATOR PILL (TOP RIGHT) -------- */}
        <g transform="translate(955, 248)">
          <rect
            x={-72}
            y={-20}
            width={144}
            height={38}
            rx={19}
            fill="#24252E"
            opacity={0.85}
          />
          <text
            x={0}
            y={6}
            textAnchor="middle"
            fill="#FAF6EE"
            fontFamily="'Fredoka', sans-serif"
            fontSize={21}
            fontWeight={600}
          >
            Cena {computed.index + 1}/{timeline.scenes.length}
          </text>
        </g>

        {/* -------- PROFESSOR CHARACTER (SCREEN-SPACE CONSISTENT) -------- */}
        {scene.professor.visible && (
          <Professor
            x={profX}
            y={profY}
            scale={profScale}
            pose={scene.professor.pose}
            expression={scene.professor.expression}
            mouthOpenness={mouthOpenness}
            frame={frame}
            flipX={scene.professor.flipX}
          />
        )}
      </svg>

      {/* ==================== KARAOKE SYNCED CAPTIONS ==================== */}
      <CaptionsOverlay
        words={computed.effectiveWords}
        localSec={localSec}
        captionStyle={project.world.captionStyle}
      />

      {/* ==================== SUBTLE BOTTOM PROGRESS BAR ==================== */}
      <div
        style={{
          position: 'absolute',
          left: 72,
          right: 72,
          bottom: 120,
          height: 10,
          borderRadius: 99,
          backgroundColor: 'rgba(36, 37, 46, 0.14)',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            width: `${((frame + 1) / Math.max(1, timeline.totalDurationFrames)) * 100}%`,
            height: '100%',
            backgroundColor: themePalette.bar,
            borderRadius: 99,
          }}
        />
      </div>
    </AbsoluteFill>
  );
};
