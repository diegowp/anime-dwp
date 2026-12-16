import React, { useState } from 'react';
import {
  Camera,
  Clapperboard,
  Eye,
  Mic,
  Palette,
  Scissors,
  Sparkles,
  User,
  Volume2,
  Waves,
} from 'lucide-react';
import type {
  ProfessorExpression,
  ProfessorPose,
  ProjectSpec,
  SceneSpec,
} from '../../shared/types';

interface SceneInspectorProps {
  project: ProjectSpec;
  scene: SceneSpec;
  hasApiKey: boolean;
  isGeneratingTts: boolean;
  isRefiningAi: boolean;
  isRefiningWorld: boolean;
  isRunningQa: boolean;
  isRechoreographing: boolean;
  onChange: (updated: SceneSpec) => void;
  onGenerateTts: (force?: boolean) => void;
  onAiRefine: (instruction: string) => Promise<void>;
  onAiRefineWorld: (instruction: string) => Promise<void>;
  onRunVisualQa: () => Promise<void>;
  onRechoreograph: () => Promise<void>;
}

const POSES: Array<{ value: ProfessorPose; label: string }> = [
  { value: 'presenting', label: 'Apresentando' },
  { value: 'pointing_up', label: 'Apontando p/ cima' },
  { value: 'pointing_right', label: 'Apontando p/ direita' },
  { value: 'pointing_left', label: 'Apontando p/ esquerda' },
  { value: 'thinking', label: 'Pensando' },
  { value: 'surprised', label: 'Surpreso' },
  { value: 'celebrating', label: 'Comemorando' },
];

const EXPRESSIONS: Array<{ value: ProfessorExpression; label: string }> = [
  { value: 'happy', label: 'Feliz' },
  { value: 'curious', label: 'Curioso' },
  { value: 'surprised', label: 'Surpreso' },
  { value: 'proud', label: 'Orgulhoso' },
];

const PLUMBING_FLOW_OPTIONS = [
  { id: 'cold_water', label: 'Canos Azuis' },
  { id: 'faucet_stream', label: 'Torneira' },
  { id: 'drain_water', label: 'Ralo + Sifão' },
  { id: 'sewage_main', label: 'Esgoto Rua' },
];

export const SceneInspector: React.FC<SceneInspectorProps> = ({
  project,
  scene,
  hasApiKey,
  isGeneratingTts,
  isRefiningAi,
  isRefiningWorld,
  isRunningQa,
  isRechoreographing,
  onChange,
  onGenerateTts,
  onAiRefine,
  onAiRefineWorld,
  onRunVisualQa,
  onRechoreograph,
}) => {
  const [aiPrompt, setAiPrompt] = useState('');
  const [worldPrompt, setWorldPrompt] = useState('');

  const isDeclarative = project.world.template === 'declarative-dsl';
  const flowOptions =
    isDeclarative && project.world.declarative
      ? project.world.declarative.flows
      : PLUMBING_FLOW_OPTIONS;

  const toggleFlow = (flowId: string) => {
    const current = new Set(scene.activeFlows ?? []);
    if (current.has(flowId)) current.delete(flowId);
    else current.add(flowId);
    onChange({ ...scene, activeFlows: Array.from(current) });
  };

  const handleRefineSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aiPrompt.trim()) return;
    await onAiRefine(aiPrompt.trim());
    setAiPrompt('');
  };

  const handleWorldRefineSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!worldPrompt.trim()) return;
    await onAiRefineWorld(worldPrompt.trim());
    setWorldPrompt('');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="section-title">
        <span>Inspetor da Cena</span>
        <span style={{ color: '#5eead4' }}>{scene.id}</span>
      </div>

      {/* Narration & TTS Card */}
      <div className="card">
        <div className="section-title">
          <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <Mic size={13} /> Narração & Sincronia (TTS)
          </span>
          {scene.audio && (
            <span style={{ color: '#5eead4', fontSize: 11 }}>
              {scene.audio.durationSec.toFixed(2)}s (
              {scene.audio.provider === 'gemini-tts' ? 'Gemini TTS' : 'Offline'})
            </span>
          )}
        </div>

        <div className="field">
          <label>Título da cena</label>
          <input
            className="input"
            value={scene.title}
            onChange={(e) => onChange({ ...scene, title: e.target.value })}
          />
        </div>

        <div className="field">
          <label>Texto falado (sincroniza duração, legendas e boca)</label>
          <textarea
            className="textarea"
            value={scene.narration}
            onChange={(e) => onChange({ ...scene, narration: e.target.value })}
          />
        </div>

        <div className="field">
          <label>Notas de tom (referência para o Diretor IA — não é lido no TTS)</label>
          <input
            className="input"
            value={scene.voiceStyle ?? ''}
            placeholder="Ex: Didático, empolgado, pausa dramática..."
            onChange={(e) => onChange({ ...scene, voiceStyle: e.target.value })}
          />
        </div>

        <button
          className="btn btn-primary"
          disabled={isGeneratingTts}
          onClick={() => onGenerateTts(true)}
        >
          <Volume2 size={15} />
          {isGeneratingTts
            ? 'Gerando áudio e alinhando...'
            : hasApiKey
              ? 'Gerar / Atualizar Áudio (Gemini TTS)'
              : 'Gerar Áudio Preview Offline'}
        </button>
      </div>

      {/* AI Director quick scene refinement */}
      <form className="card" onSubmit={handleRefineSubmit}>
        <div className="section-title">
          <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <Sparkles size={13} /> Diretor IA (Refinar esta cena)
          </span>
        </div>
        <input
          className="input"
          placeholder="Ex: Aproxime mais a câmera e deixe o texto mais curto e divertido"
          value={aiPrompt}
          onChange={(e) => setAiPrompt(e.target.value)}
        />
        <button
          type="submit"
          className="btn btn-sm"
          disabled={isRefiningAi || !aiPrompt.trim()}
        >
          <Sparkles size={14} />
          {isRefiningAi ? 'Refinando cena com Gemini...' : 'Aplicar ajuste na cena'}
        </button>
      </form>

      {/* AI World Visual Refiner + Department Actions (for declarative-dsl projects) */}
      {isDeclarative && (
        <form className="card" onSubmit={handleWorldRefineSubmit}>
          <div className="section-title">
            <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Palette size={13} /> Escritório IA (Cenário & QA)
            </span>
          </div>
          <input
            className="input"
            placeholder="Ex: Coloque a calopsita mais para dentro da gaiola"
            value={worldPrompt}
            onChange={(e) => setWorldPrompt(e.target.value)}
          />
          <button
            type="submit"
            className="btn btn-sm"
            disabled={isRefiningWorld || !worldPrompt.trim()}
          >
            <Palette size={14} />
            {isRefiningWorld ? 'Redesenhando cenário com IA...' : 'Refinar desenho com IA'}
          </button>

          <div className="row-2" style={{ marginTop: 2 }}>
            <button
              type="button"
              className="btn btn-sm"
              disabled={isRunningQa || !hasApiKey}
              onClick={() => void onRunVisualQa()}
              title="Agente 7: renderiza frames reais, audita com Gemini Vision e corrige desalinhamentos"
            >
              <Eye size={13} />
              {isRunningQa ? 'Auditando...' : 'QA Visual (A7)'}
            </button>
            <button
              type="button"
              className="btn btn-sm"
              disabled={isRechoreographing || !hasApiKey}
              onClick={() => void onRechoreograph()}
              title="Agente 6: recria câmera, poses do Professor e beats sincronizados mantendo o áudio"
            >
              <Clapperboard size={13} />
              {isRechoreographing ? 'Criando...' : 'Beats/Câm (A6)'}
            </button>
          </div>
        </form>
      )}

      {/* Camera & Cutaway */}
      <div className="card">
        <div className="section-title">
          <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <Camera size={13} /> Câmera & Corte (Cutaway)
          </span>
        </div>

        <div className="field">
          <label>
            <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
              <Scissors size={12} /> Abertura do Corte (Cutaway)
            </span>
            <span>{Math.round(scene.cutawayProgress * 100)}%</span>
          </label>
          <input
            type="range"
            className="slider"
            min={0}
            max={1}
            step={0.05}
            value={scene.cutawayProgress}
            onChange={(e) =>
              onChange({ ...scene, cutawayProgress: Number(e.target.value) })
            }
          />
        </div>

        <div className="field">
          <label>
            <span>Zoom da Câmera</span>
            <span>{scene.camera.zoom.toFixed(2)}x</span>
          </label>
          <input
            type="range"
            className="slider"
            min={0.95}
            max={2.35}
            step={0.02}
            value={scene.camera.zoom}
            onChange={(e) =>
              onChange({
                ...scene,
                camera: { ...scene.camera, zoom: Number(e.target.value) },
              })
            }
          />
        </div>

        <div className="row-2">
          <div className="field">
            <label>
              <span>Foco X</span>
              <span>{Math.round(scene.camera.x)}</span>
            </label>
            <input
              type="range"
              className="slider"
              min={260}
              max={860}
              step={5}
              value={scene.camera.x}
              onChange={(e) =>
                onChange({
                  ...scene,
                  camera: { ...scene.camera, x: Number(e.target.value) },
                })
              }
            />
          </div>
          <div className="field">
            <label>
              <span>Foco Y</span>
              <span>{Math.round(scene.camera.y)}</span>
            </label>
            <input
              type="range"
              className="slider"
              min={460}
              max={1360}
              step={5}
              value={scene.camera.y}
              onChange={(e) =>
                onChange({
                  ...scene,
                  camera: { ...scene.camera, y: Number(e.target.value) },
                })
              }
            />
          </div>
        </div>
      </div>

      {/* Professor Controls */}
      <div className="card">
        <div className="section-title">
          <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <User size={13} /> Personagem Professor
          </span>
          <label style={{ display: 'flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={scene.professor.visible}
              onChange={(e) =>
                onChange({
                  ...scene,
                  professor: { ...scene.professor, visible: e.target.checked },
                })
              }
            />
            Visível
          </label>
        </div>

        <div className="row-2">
          <div className="field">
            <label>Pose</label>
            <select
              className="select"
              value={scene.professor.pose}
              onChange={(e) =>
                onChange({
                  ...scene,
                  professor: {
                    ...scene.professor,
                    pose: e.target.value as ProfessorPose,
                  },
                })
              }
            >
              {POSES.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label>Expressão</label>
            <select
              className="select"
              value={scene.professor.expression}
              onChange={(e) =>
                onChange({
                  ...scene,
                  professor: {
                    ...scene.professor,
                    expression: e.target.value as ProfessorExpression,
                  },
                })
              }
            >
              {EXPRESSIONS.map((ex) => (
                <option key={ex.value} value={ex.value}>
                  {ex.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Flows & Visual Beats */}
      <div className="card">
        <div className="section-title">
          <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <Waves size={13} /> Fluxos & Efeitos Ativos
          </span>
        </div>

        <div className="chip-grid">
          {flowOptions.map((fl) => {
            const active = (scene.activeFlows ?? []).includes(fl.id);
            return (
              <button
                key={fl.id}
                type="button"
                className={`chip ${active ? 'on' : ''}`}
                onClick={() => toggleFlow(fl.id)}
              >
                {fl.label}
              </button>
            );
          })}
          {!isDeclarative && (
            <button
              type="button"
              className={`chip ${scene.showSmellBlock ? 'on' : ''}`}
              onClick={() => onChange({ ...scene, showSmellBlock: !scene.showSmellBlock })}
            >
              Bloqueio Mau Cheiro
            </button>
          )}
          <button
            type="button"
            className={`chip ${scene.showQuestionMarks ? 'on' : ''}`}
            onClick={() =>
              onChange({ ...scene, showQuestionMarks: !scene.showQuestionMarks })
            }
          >
            Interrogações (?)
          </button>
        </div>

        {scene.beats.length > 0 && (
          <div style={{ marginTop: 4 }}>
            <div style={{ fontSize: 11, color: '#9aa3b8', marginBottom: 6 }}>
              Gatilhos sincronizados à fala ({scene.beats.length}):
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {scene.beats.map((b) => (
                <div key={b.id} className="beat-item">
                  <span>
                    Na palavra <strong>&ldquo;{b.atWord || 'tempo'}&rdquo;</strong>
                  </span>
                  <span style={{ color: '#5eead4' }}>
                    {b.action} → {b.target}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
