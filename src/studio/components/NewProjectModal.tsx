import React, { useState } from 'react';
import { CheckCircle2, Eye, Loader2, Sparkles, X } from 'lucide-react';
import type {
  GenerationJobStatus,
  NarrativeFormatId,
  PaperThemeId,
} from '../../shared/types';

interface NewProjectModalProps {
  hasApiKey: boolean;
  voices: string[];
  activeJob: GenerationJobStatus | null;
  onClose: () => void;
  onGenerate: (params: {
    topic: string;
    sceneCount?: number;
    targetDurationSec: number;
    narrativeFormat: NarrativeFormatId;
    tone: string;
    theme: PaperThemeId;
    voiceName: string;
    autoTts: boolean;
    enableVisionQa: boolean;
  }) => Promise<void>;
  onResume?: (jobId: string) => Promise<void>;
}

const TOPIC_IDEAS = [
  'Como os pássaros voam? Explique ossos ocos, músculos e aerodinâmica da asa.',
  'Como funciona uma geladeira por dentro?',
  'Como a eletricidade chega da usina até a tomada?',
  'Como o coração bombeia sangue pelo corpo?',
  'Como funciona o motor de um carro?',
];

export const NewProjectModal: React.FC<NewProjectModalProps> = ({
  hasApiKey,
  voices,
  activeJob,
  onClose,
  onGenerate,
  onResume,
}) => {
  const [topic, setTopic] = useState('');
  const [narrativeFormat, setNarrativeFormat] = useState<NarrativeFormatId>('iterative-refinement');
  const [targetDurationSec, setTargetDurationSec] = useState(75);
  const [tone, setTone] = useState('Didático, curioso, leve e visual');
  const [theme, setTheme] = useState<PaperThemeId>('paper-warm');
  const [voiceName, setVoiceName] = useState('Kore');
  const [autoTts, setAutoTts] = useState(true);
  const [enableVisionQa, setEnableVisionQa] = useState(true);

  const isGenerating = Boolean(activeJob && (activeJob.status === 'queued' || activeJob.status === 'running'));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!topic.trim() || isGenerating) return;
    await onGenerate({
      topic: topic.trim(),
      targetDurationSec,
      narrativeFormat,
      tone,
      theme,
      voiceName,
      autoTts,
      enableVisionQa,
    });
  };

  return (
    <div
      className="modal-backdrop"
      onClick={() => {
        if (!isGenerating) onClose();
      }}
    >
      <form
        className="modal-box modal-box-lg"
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
      >
        <div className="modal-header">
          <div className="modal-title">
            <Sparkles size={18} color="#5eead4" style={{ flexShrink: 0 }} />
            <span>Escritório Multiagente (7 Especialistas) — Novo Vídeo</span>
          </div>
          <button
            type="button"
            className="btn btn-sm"
            style={{ padding: '4px 6px', flexShrink: 0 }}
            disabled={isGenerating}
            onClick={onClose}
            aria-label="Fechar modal"
          >
            <X size={15} />
          </button>
        </div>

        {!hasApiKey && (
          <div
            style={{
              background: 'rgba(245, 158, 11, 0.14)',
              border: '1px solid rgba(245, 158, 11, 0.4)',
              borderRadius: 10,
              padding: '9px 12px',
              fontSize: 12.5,
              color: '#fcd34d',
              lineHeight: 1.45,
            }}
          >
            Configure sua <strong>GEMINI_API_KEY</strong> na barra superior (ou no arquivo{' '}
            <code>.env</code>) para usar o estúdio multi-etapas com IA.
          </div>
        )}

        {isGenerating && activeJob ? (
          <div className="card" style={{ gap: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontWeight: 700, fontSize: 13.5, display: 'flex', alignItems: 'center', gap: 8 }}>
                <Loader2 size={16} className="spin" color="#5eead4" />
                Etapa {activeJob.stageIndex} de {activeJob.totalStages}
              </span>
              <span style={{ fontSize: 12.5, color: '#5eead4', fontWeight: 700 }}>
                {Math.round(activeJob.progress * 100)}%
              </span>
            </div>

            <div className="progress-track">
              <div
                className="progress-fill"
                style={{ width: `${Math.round(activeJob.progress * 100)}%` }}
              />
            </div>

            <div style={{ fontSize: 13, color: '#e2e8f0', fontWeight: 500 }}>
              {activeJob.message}
            </div>

            {activeJob.qaScore !== undefined && (
              <div className="pill pill-ok" style={{ alignSelf: 'flex-start' }}>
                <Eye size={13} /> QA Visual (rodada {activeJob.qaRounds}): Nota {activeJob.qaScore}/10
              </div>
            )}

            <div
              style={{
                background: '#141720',
                borderRadius: 8,
                padding: '10px 12px',
                maxHeight: 170,
                overflowY: 'auto',
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
                fontSize: 12,
                color: '#9aa3b8',
              }}
            >
              {activeJob.logs.map((line, i) => {
                const isLast = i === activeJob.logs.length - 1;
                return (
                  <div
                    key={i}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 7,
                      color: isLast ? '#f3f5fa' : '#9aa3b8',
                    }}
                  >
                    {isLast ? (
                      <Loader2 size={12} className="spin" color="#5eead4" />
                    ) : (
                      <CheckCircle2 size={12} color="#2a9d8f" />
                    )}
                    <span>{line}</span>
                  </div>
                );
              })}
            </div>

            <div style={{ fontSize: 11.5, color: '#9aa3b8' }}>
              Cada departamento tem função exclusiva: Roteirista → Arquiteto Espacial → Ilustrador Exterior → Ilustrador Interior → Engenheiro de Física & Lupas → Diretor de Câmera/Beats → QA Visual com Gemini Vision.
            </div>
          </div>
        ) : (
          <>
            {activeJob?.status === 'error' && (
              <div
                style={{
                  background: 'rgba(239, 68, 68, 0.14)',
                  border: '1px solid rgba(239, 68, 68, 0.45)',
                  borderRadius: 10,
                  padding: '9px 12px',
                  fontSize: 12.5,
                  color: '#fca5a5',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div>{activeJob.error}</div>
                {activeJob.canResume && onResume && (
                  <button
                    type="button"
                    className="btn btn-warm btn-sm"
                    style={{ alignSelf: 'flex-start' }}
                    onClick={() => void onResume(activeJob.id)}
                  >
                    Retomar da Etapa {activeJob.failedStage ?? activeJob.stageIndex} (sem perder progresso)
                  </button>
                )}
              </div>
            )}

            <div className="field">
              <label>Qual assunto ou objeto você quer explicar?</label>
              <textarea
                className="textarea"
                style={{ minHeight: 74 }}
                placeholder="Ex: Como os pássaros voam? Explique ossos ocos, músculos peitorais e o formato aerodinâmico da asa..."
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                autoFocus
              />
            </div>

            <div>
              <div style={{ fontSize: 11, color: '#9aa3b8', marginBottom: 6 }}>
                Ideias rápidas para testar:
              </div>
              <div className="chip-grid">
                {TOPIC_IDEAS.map((idea) => (
                  <button
                    key={idea}
                    type="button"
                    className="chip chip-idea"
                    onClick={() => setTopic(idea)}
                  >
                    {idea}
                  </button>
                ))}
              </div>
            </div>

            <div className="field">
              <label>Formato do Roteiro</label>
              <select
                className="select"
                value={narrativeFormat}
                onChange={(e) => setNarrativeFormat(e.target.value as NarrativeFormatId)}
              >
                <option value="iterative-refinement">
                  Tentativa e Aprimoramento (testa soluções até funcionar)
                </option>
                <option value="direct-explanation">
                  Explicação Direta (clássico passo a passo)
                </option>
              </select>
            </div>

            <div className="row-2">
              <div className="field">
                <label>Duração alvo (máx. 2 min)</label>
                <select
                  className="select"
                  value={targetDurationSec}
                  onChange={(e) => setTargetDurationSec(Number(e.target.value))}
                >
                  <option value={45}>Curto (~45s)</option>
                  <option value={75}>Médio (~75s — ideal)</option>
                  <option value={105}>Completo (~105s, até 2 min)</option>
                </select>
              </div>
              <div className="field">
                <label>Voz Google Studio TTS</label>
                <select
                  className="select"
                  value={voiceName}
                  onChange={(e) => setVoiceName(e.target.value)}
                >
                  {voices.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="row-2">
              <div className="field">
                <label>Tom didático</label>
                <select
                  className="select"
                  value={tone}
                  onChange={(e) => setTone(e.target.value)}
                >
                  <option value="Didático, curioso, leve e visual">Didático e leve</option>
                  <option value="Curioso e dinâmico no ritmo 'Você sabia?'">Ritmo "Você sabia?"</option>
                  <option value="Explicação técnica descomplicada com analogias simples">Técnico descomplicado</option>
                </select>
              </div>
              <div className="field">
                <label>Estilo de papel</label>
                <select
                  className="select"
                  value={theme}
                  onChange={(e) => setTheme(e.target.value as PaperThemeId)}
                >
                  <option value="paper-warm">Papel Quente (Caderno)</option>
                  <option value="blueprint-light">Blueprint Claro (Técnico)</option>
                  <option value="mint-studio">Papel Menta Didático</option>
                  <option value="craft-peach">Papel Kraft Suave</option>
                </select>
              </div>
            </div>

            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={enableVisionQa}
                onChange={(e) => setEnableVisionQa(e.target.checked)}
              />
              <span>
                Ativar Agente 7 — QA Visual Automático (renderiza frames reais e audita com Gemini Vision)
              </span>
            </label>

            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={autoTts}
                onChange={(e) => setAutoTts(e.target.checked)}
              />
              <span>Já narrar todas as cenas com Google Studio TTS ao finalizar</span>
            </label>

            <div className="modal-actions">
              <button type="button" className="btn btn-sm" onClick={onClose}>
                Cancelar
              </button>
              <button
                type="submit"
                className="btn btn-primary btn-sm"
                disabled={!topic.trim() || !hasApiKey}
              >
                <Sparkles size={14} /> Acionar Escritório (7 Agentes)
              </button>
            </div>
          </>
        )}
      </form>
    </div>
  );
};
