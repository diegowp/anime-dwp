import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Player, type PlayerRef } from '@remotion/player';
import {
  CheckCircle2,
  Download,
  Film,
  KeyRound,
  Layers,
  Play,
  Plus,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Volume2,
  Wand2,
} from 'lucide-react';
import { DEFAULT_PLUMBING_PROJECT } from '../shared/defaultProject';
import { computeTimeline } from '../shared/timeline';
import type {
  AudioDesignConfig,
  BgmTrackId,
  CaptionStyleId,
  ExportJobStatus,
  GenerationJobStatus,
  NarrativeFormatId,
  PaperThemeId,
  ProjectSpec,
  SceneSpec,
} from '../shared/types';
import { DidacticVideo } from '../video/DidacticVideo';
import {
  deleteProjectApi,
  fetchExportStatusApi,
  fetchGenerationJobApi,
  fetchHealth,
  fetchProject,
  fetchProjectsList,
  generateAllTtsApi,
  generateSceneTtsApi,
  rechoreographApi,
  refineSceneAiApi,
  refineWorldAiApi,
  resetProject,
  resumeProjectGenerationApi,
  runVisualQaApi,
  saveProject,
  setSessionApiKey,
  startExportApi,
  startProjectGenerationApi,
  type HealthStatus,
  type ProjectSummary,
} from './api';
import { NewProjectModal } from './components/NewProjectModal';
import { SceneInspector } from './components/SceneInspector';

const VOICES = [
  'Kore',
  'Puck',
  'Aoede',
  'Charon',
  'Fenrir',
  'Leda',
  'Orus',
  'Zephyr',
];

type MobileTab = 'preview' | 'scenes' | 'inspector' | 'global';

export const App: React.FC = () => {
  const [projectsList, setProjectsList] = useState<ProjectSummary[]>([]);
  const [project, setProject] = useState<ProjectSpec>(DEFAULT_PLUMBING_PROJECT);
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [selectedSceneId, setSelectedSceneId] = useState<string>(
    DEFAULT_PLUMBING_PROJECT.scenes[0].id
  );
  const [mobileTab, setMobileTab] = useState<MobileTab>('preview');
  const [isDirty, setIsDirty] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [busyTtsScene, setBusyTtsScene] = useState<string | null>(null);
  const [busyAllTts, setBusyAllTts] = useState(false);
  const [busyAiRefine, setBusyAiRefine] = useState(false);
  const [busyWorldRefine, setBusyWorldRefine] = useState(false);
  const [busyVisualQa, setBusyVisualQa] = useState(false);
  const [busyRechoreograph, setBusyRechoreograph] = useState(false);
  const [generationJob, setGenerationJob] = useState<GenerationJobStatus | null>(null);
  const [exportJob, setExportJob] = useState<ExportJobStatus | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [showKeyModal, setShowKeyModal] = useState(false);
  const [showNewModal, setShowNewModal] = useState(false);
  const [apiKeyInput, setApiKeyInput] = useState('');

  const playerRef = useRef<PlayerRef>(null);

  const timeline = useMemo(() => computeTimeline(project), [project]);
  const selectedScene =
    project.scenes.find((s) => s.id === selectedSceneId) ?? project.scenes[0];

  const notify = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3800);
  };

  const refreshProjectsList = async () => {
    const list = await fetchProjectsList();
    setProjectsList(list);
  };

  useEffect(() => {
    void (async () => {
      try {
        const [h, list, proj] = await Promise.all([
          fetchHealth(),
          fetchProjectsList(),
          fetchProject(DEFAULT_PLUMBING_PROJECT.id),
        ]);
        setHealth(h);
        setProjectsList(list);
        setProject(proj);
        setSelectedSceneId(proj.scenes[0]?.id ?? DEFAULT_PLUMBING_PROJECT.scenes[0].id);
      } catch (err) {
        notify(`Aviso: API local ainda conectando (${(err as Error).message})`);
      }
    })();
  }, []);

  // Poll active export job until complete
  useEffect(() => {
    if (
      !exportJob ||
      exportJob.status === 'done' ||
      exportJob.status === 'error'
    ) {
      return;
    }
    const timer = window.setInterval(async () => {
      try {
        const latest = await fetchExportStatusApi(exportJob.id);
        setExportJob(latest);
        if (latest.status === 'done') {
          notify('Exportação Full HD (1080×1920 MP4) finalizada!');
        } else if (latest.status === 'error') {
          notify(`Erro na exportação: ${latest.error}`);
        }
      } catch {
        // Retry next tick
      }
    }, 900);
    return () => window.clearInterval(timer);
  }, [exportJob]);

  // Poll active multi-stage AI generation job until complete
  useEffect(() => {
    if (
      !generationJob ||
      generationJob.status === 'done' ||
      generationJob.status === 'error'
    ) {
      return;
    }
    const timer = window.setInterval(async () => {
      try {
        const latest = await fetchGenerationJobApi(generationJob.id);
        setGenerationJob(latest);
        if (latest.status === 'done' && latest.project) {
          await refreshProjectsList();
          setProject(latest.project);
          setSelectedSceneId(latest.project.scenes[0]?.id ?? 'scene_01');
          setIsDirty(false);
          setExportJob(null);
          setShowNewModal(false);
          playerRef.current?.seekTo(0);
          notify(latest.message);
        } else if (latest.status === 'error') {
          notify(`Erro na geração: ${latest.error}`);
        }
      } catch {
        // Retry next tick
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [generationJob]);

  const handleSelectProject = async (projectId: string) => {
    if (projectId === project.id) return;
    try {
      if (isDirty) {
        await saveProject(project);
        setIsDirty(false);
      }
      const loaded = await fetchProject(projectId);
      setProject(loaded);
      setSelectedSceneId(loaded.scenes[0]?.id ?? 'scene_01');
      setExportJob(null);
      playerRef.current?.seekTo(0);
    } catch (err) {
      notify(`Erro ao abrir projeto: ${(err as Error).message}`);
    }
  };

  const handleGenerateNewProject = async (params: {
    topic: string;
    sceneCount?: number;
    targetDurationSec: number;
    narrativeFormat: NarrativeFormatId;
    tone: string;
    theme: PaperThemeId;
    voiceName: string;
    autoTts: boolean;
    enableVisionQa: boolean;
  }) => {
    try {
      const job = await startProjectGenerationApi(params);
      setGenerationJob(job);
    } catch (err) {
      notify(`Erro ao iniciar geração: ${(err as Error).message}`);
    }
  };

  const handleResumeGenerationJob = async (jobId: string) => {
    try {
      const job = await resumeProjectGenerationApi(jobId);
      setGenerationJob(job);
    } catch (err) {
      notify(`Erro ao retomar geração: ${(err as Error).message}`);
    }
  };

  const handleDeleteCurrentProject = async () => {
    if (project.id === 'encanamento-casa' || project.id === 'cafeteira-italiana') return;
    try {
      await deleteProjectApi(project.id);
      const list = await fetchProjectsList();
      setProjectsList(list);
      const fallbackId = list[0]?.id || 'encanamento-casa';
      const fallback = await fetchProject(fallbackId);
      setProject(fallback);
      setSelectedSceneId(fallback.scenes[0]?.id ?? 'scene_01');
      setIsDirty(false);
      notify('Projeto removido.');
    } catch (err) {
      notify(`Erro ao remover projeto: ${(err as Error).message}`);
    }
  };

  const jumpToScene = (sceneId: string) => {
    setSelectedSceneId(sceneId);
    const cs = timeline.scenes.find((s) => s.scene.id === sceneId);
    if (cs && playerRef.current) {
      playerRef.current.seekTo(cs.startFrame);
    }
  };

  const handleSceneChange = (updated: SceneSpec) => {
    setProject((prev) => ({
      ...prev,
      scenes: prev.scenes.map((s) => (s.id === updated.id ? updated : s)),
    }));
    setIsDirty(true);
  };

  const handleAddScene = () => {
    const last = project.scenes[project.scenes.length - 1];
    const nextNum = project.scenes.length + 1;
    const newScene: SceneSpec = {
      id: `scene_${String(nextNum).padStart(2, '0')}_${Date.now().toString(36).slice(-3)}`,
      title: `${nextNum}. Nova Cena`,
      narration: 'Vamos ver mais um detalhe importante desse funcionamento.',
      paddingSec: 0.45,
      camera: { ...last.camera },
      cutawayProgress: last.cutawayProgress,
      professor: { ...last.professor },
      activeFlows: [...(last.activeFlows ?? [])],
      beats: [],
    };
    setProject((prev) => ({ ...prev, scenes: [...prev.scenes, newScene] }));
    setSelectedSceneId(newScene.id);
    setIsDirty(true);
  };

  const handleDeleteScene = (sceneId: string) => {
    if (project.scenes.length <= 1) return;
    const filtered = project.scenes.filter((s) => s.id !== sceneId);
    setProject((prev) => ({ ...prev, scenes: filtered }));
    if (selectedSceneId === sceneId) {
      setSelectedSceneId(filtered[0].id);
    }
    setIsDirty(true);
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      const saved = await saveProject(project);
      setProject(saved);
      setIsDirty(false);
      await refreshProjectsList();
      notify('Projeto salvo!');
    } catch (err) {
      notify(`Erro ao salvar: ${(err as Error).message}`);
    } finally {
      setIsSaving(false);
    }
  };

  const handleGenerateSceneTts = async (force = true) => {
    setBusyTtsScene(selectedScene.id);
    try {
      if (isDirty) {
        await saveProject(project);
        setIsDirty(false);
      }
      const res = await generateSceneTtsApi({
        projectId: project.id,
        sceneId: selectedScene.id,
        narration: selectedScene.narration,
        voiceStyle: selectedScene.voiceStyle,
        voice: project.meta.voice,
        force,
      });
      setProject(res.project);
      notify(
        res.scene.audio?.provider === 'gemini-tts'
          ? `Áudio Gemini TTS gerado para "${selectedScene.title}"!`
          : `Áudio Preview Offline gerado para "${selectedScene.title}".`
      );
    } catch (err) {
      notify(`Erro no TTS: ${(err as Error).message}`);
    } finally {
      setBusyTtsScene(null);
    }
  };

  const handleGenerateAllTts = async () => {
    setBusyAllTts(true);
    try {
      if (isDirty) {
        await saveProject(project);
        setIsDirty(false);
      }
      const updated = await generateAllTtsApi(project.id);
      setProject(updated);
      notify(
        health?.hasApiKey
          ? 'Todas as cenas narradas com Google Studio TTS e sincronizadas!'
          : 'Áudio Preview Offline gerado para todas as cenas!'
      );
    } catch (err) {
      notify(`Erro ao gerar narrações: ${(err as Error).message}`);
    } finally {
      setBusyAllTts(false);
    }
  };

  const handleAiRefine = async (instruction: string) => {
    setBusyAiRefine(true);
    try {
      if (isDirty) {
        await saveProject(project);
        setIsDirty(false);
      }
      const res = await refineSceneAiApi(project.id, selectedScene.id, instruction);
      setProject(res.project);
      notify('Cena refinada pelo Diretor IA!');
    } catch (err) {
      notify(`Erro no Diretor IA: ${(err as Error).message}`);
    } finally {
      setBusyAiRefine(false);
    }
  };

  const handleAiRefineWorld = async (instruction: string) => {
    setBusyWorldRefine(true);
    try {
      if (isDirty) {
        await saveProject(project);
        setIsDirty(false);
      }
      const updated = await refineWorldAiApi(project.id, instruction);
      setProject(updated);
      notify('Cenário hand-drawn atualizado pelo Ilustrador IA!');
    } catch (err) {
      notify(`Erro ao refinar cenário: ${(err as Error).message}`);
    } finally {
      setBusyWorldRefine(false);
    }
  };

  const handleRunVisualQa = async () => {
    setBusyVisualQa(true);
    try {
      if (isDirty) {
        await saveProject(project);
        setIsDirty(false);
      }
      const res = await runVisualQaApi(project.id);
      setProject(res.project);
      notify(
        res.appliedPatchCount > 0
          ? `QA Visual (nota ${res.score}/10): ${res.appliedPatchCount} correções aplicadas!`
          : `QA Visual aprovado com nota ${res.score}/10!`
      );
    } catch (err) {
      notify(`Erro no QA Visual: ${(err as Error).message}`);
    } finally {
      setBusyVisualQa(false);
    }
  };

  const handleRechoreograph = async () => {
    setBusyRechoreograph(true);
    try {
      if (isDirty) {
        await saveProject(project);
        setIsDirty(false);
      }
      const updated = await rechoreographApi(project.id);
      setProject(updated);
      notify('Câmera, poses do Professor e beats sincronizados atualizados (áudio preservado)!');
    } catch (err) {
      notify(`Erro ao re-coreografar: ${(err as Error).message}`);
    } finally {
      setBusyRechoreograph(false);
    }
  };

  const handleStartExport = async () => {
    try {
      if (isDirty) {
        await saveProject(project);
        setIsDirty(false);
      }
      const job = await startExportApi(project.id);
      setExportJob(job);
      notify('Exportação Full HD iniciada!');
    } catch (err) {
      notify(`Erro ao iniciar exportação: ${(err as Error).message}`);
    }
  };

  const handleSaveApiKey = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await setSessionApiKey(apiKeyInput);
      setHealth((prev) => (prev ? { ...prev, hasApiKey: res.hasApiKey } : prev));
      setShowKeyModal(false);
      setApiKeyInput('');
      notify(
        res.hasApiKey
          ? 'GEMINI_API_KEY ativa nesta sessão! IA e Gemini Studio TTS prontos.'
          : 'API Key removida — modo Preview Offline ativo.'
      );
    } catch (err) {
      notify(`Erro ao salvar chave: ${(err as Error).message}`);
    }
  };

  const handleReset = async () => {
    try {
      const fresh = await resetProject(project.id);
      setProject(fresh);
      setIsDirty(false);
      setSelectedSceneId(fresh.scenes[0].id);
      notify('Projeto restaurado para o modelo original.');
    } catch (err) {
      notify(`Erro ao restaurar: ${(err as Error).message}`);
    }
  };

  const audioDesign: AudioDesignConfig = {
    bgmTrack: project.meta.audioDesign?.bgmTrack ?? 'curious',
    bgmVolume: project.meta.audioDesign?.bgmVolume ?? 0.16,
    autoDucking: project.meta.audioDesign?.autoDucking ?? true,
    enableSfx: project.meta.audioDesign?.enableSfx ?? true,
    sfxVolume: project.meta.audioDesign?.sfxVolume ?? 0.32,
  };

  const updateAudioDesign = (patch: Partial<AudioDesignConfig>) => {
    setProject((prev) => ({
      ...prev,
      meta: {
        ...prev.meta,
        audioDesign: {
          ...audioDesign,
          ...patch,
        },
      },
    }));
    setIsDirty(true);
  };

  const isBuiltIn =
    project.id === 'encanamento-casa' || project.id === 'cafeteira-italiana';

  return (
    <div className="studio-shell">
      {/* ==================== TOP HEADER ==================== */}
      <header className="studio-header">
        <div className="header-main-row">
          <div className="brand-group">
            <div className="brand-logo">R</div>
            <div className="brand-text">
              <div className="brand-title">RabiscoLab Studio</div>
              <div className="brand-sub">
                1080×1920 @ {project.meta.fps}fps • {timeline.totalDurationSec.toFixed(1)}s
              </div>
            </div>
          </div>

          <div className="header-project-controls">
            <select
              className="select project-select"
              value={project.id}
              onChange={(e) => void handleSelectProject(e.target.value)}
              title="Alternar projeto"
              aria-label="Selecionar projeto"
            >
              {projectsList.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.title} ({item.sceneCount} cenas)
                </option>
              ))}
            </select>

            <button
              type="button"
              className="btn btn-ai btn-sm header-btn-new"
              onClick={() => setShowNewModal(true)}
            >
              <Sparkles size={14} />
              <span className="label-full">Novo Vídeo com IA</span>
              <span className="label-short">Novo IA</span>
            </button>
          </div>
        </div>

        <div className="header-actions">
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setShowKeyModal(true)}
            title="Configurar chave do Google AI Studio (Gemini API)"
          >
            <KeyRound size={14} />
            {health?.hasApiKey ? (
              <span style={{ color: '#5eead4' }}>
                <span className="label-full">Gemini Ativo</span>
                <span className="label-short">Gemini</span>
              </span>
            ) : (
              <span style={{ color: '#fcd34d' }}>
                <span className="label-full">API Key</span>
                <span className="label-short">API Key</span>
              </span>
            )}
          </button>

          <button
            type="button"
            className="btn btn-sm"
            onClick={handleSave}
            disabled={isSaving || !isDirty}
          >
            <Save size={14} />
            <span className="label-full">
              {isSaving ? 'Salvando...' : isDirty ? 'Salvar' : 'Salvo'}
            </span>
            <span className="label-short">
              {isSaving ? 'Salvando' : isDirty ? 'Salvar' : 'Salvo'}
            </span>
          </button>

          <button
            type="button"
            className="btn btn-warm btn-sm"
            onClick={handleGenerateAllTts}
            disabled={busyAllTts}
          >
            <Volume2 size={14} />
            <span className="label-full">
              {busyAllTts ? 'Narrando...' : 'Narrar Todas'}
            </span>
            <span className="label-short">
              {busyAllTts ? 'Narrando' : 'Narrar'}
            </span>
          </button>

          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={handleStartExport}
            disabled={
              exportJob?.status === 'bundling' || exportJob?.status === 'rendering'
            }
          >
            <Film size={14} />
            <span className="label-full">Exportar Full HD</span>
            <span className="label-short">MP4</span>
          </button>
        </div>
      </header>

      {/* ==================== 3-COLUMN BODY ==================== */}
      <div className="studio-body">
        {/* LEFT PANEL: SCENES & GLOBAL SETTINGS */}
        <aside
          className={`panel panel-left ${mobileTab === 'scenes' ? 'mobile-show-scenes' : ''} ${mobileTab === 'global' ? 'mobile-show-global' : ''}`}
        >
          <div className="left-scenes-section">
            <div className="section-title">
              <span>Cenas ({project.scenes.length})</span>
              <div style={{ display: 'flex', gap: 5 }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ padding: '3px 7px', fontSize: 11 }}
                  onClick={handleAddScene}
                  title="Adicionar nova cena"
                >
                  <Plus size={12} /> Cena
                </button>
                {isBuiltIn ? (
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ padding: '3px 7px', fontSize: 11 }}
                    onClick={handleReset}
                    title="Restaurar cenas originais"
                  >
                    <RotateCcw size={11} />
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ padding: '3px 7px', fontSize: 11, color: '#f87171' }}
                    onClick={handleDeleteCurrentProject}
                    title="Excluir este projeto"
                  >
                    <Trash2 size={11} />
                  </button>
                )}
              </div>
            </div>

            <div className="scene-list">
              {timeline.scenes.map((cs) => {
                const isSelected = cs.scene.id === selectedScene.id;
                return (
                  <div
                    key={cs.scene.id}
                    className={`scene-card ${isSelected ? 'active' : ''}`}
                    onClick={() => jumpToScene(cs.scene.id)}
                    role="button"
                    tabIndex={0}
                  >
                    <div className="scene-card-top">
                      <span className="scene-card-title">{cs.scene.title}</span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <span style={{ fontSize: 11, color: '#9aa3b8' }}>
                          {cs.totalDurationSec.toFixed(1)}s
                        </span>
                        {project.scenes.length > 1 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteScene(cs.scene.id);
                            }}
                            style={{
                              background: 'transparent',
                              border: 'none',
                              color: '#64748b',
                              cursor: 'pointer',
                              padding: 2,
                            }}
                            title="Remover cena"
                          >
                            <Trash2 size={12} />
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="scene-card-excerpt">{cs.scene.narration}</div>
                    <div className="scene-card-meta">
                      <span>
                        {cs.scene.cutawayProgress > 0.5 ? '✂️ Corte aberto' : '🎨 Exterior'}
                      </span>
                      {cs.scene.outcome && (
                        <>
                          <span>•</span>
                          <span
                            style={{
                              color:
                                cs.scene.outcome === 'success'
                                  ? '#5eead4'
                                  : cs.scene.outcome === 'partial'
                                    ? '#fcd34d'
                                    : '#fca5a5',
                            }}
                          >
                            {cs.scene.outcome === 'success'
                              ? '✓ Solução'
                              : cs.scene.outcome === 'partial'
                                ? '⚠ Ajuste'
                                : '✕ Falha'}
                          </span>
                        </>
                      )}
                      <span>•</span>
                      <span>
                        {cs.scene.audio
                          ? cs.scene.audio.provider === 'gemini-tts'
                            ? '🎙️ Gemini TTS'
                            : '🔊 Offline'
                          : '⏳ Sem áudio'}
                      </span>
                    </div>
                    {isSelected && (
                      <div className="mobile-scene-card-actions">
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={(e) => {
                            e.stopPropagation();
                            jumpToScene(cs.scene.id);
                            setMobileTab('preview');
                          }}
                        >
                          <Play size={12} /> Preview
                        </button>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={(e) => {
                            e.stopPropagation();
                            jumpToScene(cs.scene.id);
                            setMobileTab('inspector');
                          }}
                        >
                          <SlidersHorizontal size={12} /> Editar
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="left-global-section">
            <div className="card">
            <div className="section-title">
              <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                <Wand2 size={12} /> Estilo & Voz Global
              </span>
            </div>

            <div className="field">
              <label>Título exibido no topo</label>
              <input
                className="input"
                value={project.meta.title}
                onChange={(e) => {
                  setProject({
                    ...project,
                    meta: { ...project.meta, title: e.target.value },
                  });
                  setIsDirty(true);
                }}
              />
            </div>

            <div className="row-2">
              <div className="field">
                <label>Voz Google TTS</label>
                <select
                  className="select"
                  value={project.meta.voice.voiceName}
                  onChange={(e) => {
                    setProject({
                      ...project,
                      meta: {
                        ...project.meta,
                        voice: { ...project.meta.voice, voiceName: e.target.value },
                      },
                    });
                    setIsDirty(true);
                  }}
                >
                  {VOICES.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Tema de Papel</label>
                <select
                  className="select"
                  value={project.world.theme}
                  onChange={(e) => {
                    setProject({
                      ...project,
                      world: {
                        ...project.world,
                        theme: e.target.value as PaperThemeId,
                      },
                    });
                    setIsDirty(true);
                  }}
                >
                  <option value="paper-warm">Papel Quente</option>
                  <option value="blueprint-light">Blueprint Claro</option>
                  <option value="mint-studio">Papel Menta</option>
                  <option value="craft-peach">Kraft Suave</option>
                </select>
              </div>
            </div>

            <div className="field">
              <label>Estilo das Legendas</label>
              <select
                className="select"
                value={project.world.captionStyle ?? 'notebook-pill'}
                onChange={(e) => {
                  setProject({
                    ...project,
                    world: {
                      ...project.world,
                      captionStyle: e.target.value as CaptionStyleId,
                    },
                  });
                  setIsDirty(true);
                }}
              >
                <option value="notebook-pill">Caderno (Balão + Marca-texto)</option>
                <option value="bold-shorts">Shorts/Reels (Contorno Bold)</option>
                <option value="minimal-dark">Escuro Minimalista</option>
              </select>
            </div>
          </div>

          <div className="card">
            <div className="section-title">
              <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                <Volume2 size={12} /> Trilha & SFX (Estúdio)
              </span>
            </div>

            <div className="field">
              <label>Trilha de fundo (loop suave)</label>
              <select
                className="select"
                value={audioDesign.bgmTrack}
                onChange={(e) =>
                  updateAudioDesign({ bgmTrack: e.target.value as BgmTrackId })
                }
              >
                <option value="curious">Curioso (Kalimba / Marimba)</option>
                <option value="upbeat">Animado (Pizzicato Reels)</option>
                <option value="calm">Calmo (Rhodes Suave)</option>
                <option value="none">Sem trilha de fundo</option>
              </select>
            </div>

            {audioDesign.bgmTrack !== 'none' && (
              <>
                <div className="field">
                  <label>
                    <span>Volume da Trilha</span>
                    <span>{Math.round(audioDesign.bgmVolume * 100)}%</span>
                  </label>
                  <input
                    type="range"
                    className="slider"
                    min={0}
                    max={0.35}
                    step={0.01}
                    value={audioDesign.bgmVolume}
                    onChange={(e) =>
                      updateAudioDesign({ bgmVolume: Number(e.target.value) })
                    }
                  />
                </div>
                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 7,
                    fontSize: 12,
                    color: '#cbd5e1',
                    cursor: 'pointer',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={audioDesign.autoDucking}
                    onChange={(e) =>
                      updateAudioDesign({ autoDucking: e.target.checked })
                    }
                  />
                  Ducking automático (abaixa na fala)
                </label>
              </>
            )}

            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 7,
                fontSize: 12,
                color: '#cbd5e1',
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={audioDesign.enableSfx}
                onChange={(e) =>
                  updateAudioDesign({ enableSfx: e.target.checked })
                }
              />
              SFX sincronizados (lápis, whoosh, pop)
            </label>

            {audioDesign.enableSfx && (
              <div className="field">
                <label>
                  <span>Volume dos SFX</span>
                  <span>{Math.round(audioDesign.sfxVolume * 100)}%</span>
                </label>
                <input
                  type="range"
                  className="slider"
                  min={0.05}
                  max={0.6}
                  step={0.02}
                  value={audioDesign.sfxVolume}
                  onChange={(e) =>
                    updateAudioDesign({ sfxVolume: Number(e.target.value) })
                  }
                />
              </div>
            )}
            </div>
          </div>
        </aside>

        {/* CENTER STAGE: INTERACTIVE 9:16 REMOTION PLAYER */}
        <main className={`stage-panel ${mobileTab === 'preview' ? 'mobile-active' : ''}`}>
          <div className="phone-frame">
            <div className="phone-screen">
              <Player
                key={project.id}
                ref={playerRef}
                component={DidacticVideo}
                inputProps={{ project, mediaBaseUrl: '' }}
                durationInFrames={timeline.totalDurationFrames}
                compositionWidth={project.meta.width}
                compositionHeight={project.meta.height}
                fps={project.meta.fps}
                style={{ width: '100%', height: '100%' }}
                controls
                loop
                acknowledgeRemotionLicense
              />
            </div>
          </div>

          {/* Quick Scene Jump Bar */}
          <div className="timeline-strip">
            {timeline.scenes.map((cs) => (
              <button
                key={cs.scene.id}
                type="button"
                className={`timeline-seg ${cs.scene.id === selectedScene.id ? 'active' : ''}`}
                style={{ flex: cs.durationFrames }}
                onClick={() => jumpToScene(cs.scene.id)}
                title={`${cs.scene.title} (${cs.totalDurationSec.toFixed(1)}s)`}
              >
                C{cs.index + 1}
              </button>
            ))}
          </div>

          {/* Mobile active scene quick bar */}
          <div className="mobile-stage-scene-bar">
            <div className="mobile-stage-scene-info">
              <span className="mobile-stage-scene-title">{selectedScene.title}</span>
              <span className="mobile-stage-scene-meta">
                {selectedScene.cutawayProgress > 0.5 ? '✂️ Corte aberto' : '🎨 Exterior'} •{' '}
                {(
                  timeline.scenes.find((s) => s.scene.id === selectedScene.id)
                    ?.totalDurationSec ?? 0
                ).toFixed(1)}
                s
              </span>
            </div>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => setMobileTab('inspector')}
            >
              <SlidersHorizontal size={13} /> Editar cena
            </button>
          </div>

          {/* Export Status & Download Card */}
          {exportJob && (
            <div className="export-banner">
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  fontSize: 13,
                  fontWeight: 600,
                }}
              >
                <span style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                  {exportJob.status === 'done' ? (
                    <CheckCircle2 size={16} color="#5eead4" />
                  ) : (
                    <Film size={16} color="#fcd34d" />
                  )}
                  {exportJob.message}
                </span>
                <span>{Math.round(exportJob.progress * 100)}%</span>
              </div>

              <div className="progress-track">
                <div
                  className="progress-fill"
                  style={{ width: `${Math.round(exportJob.progress * 100)}%` }}
                />
              </div>

              {exportJob.status === 'done' && exportJob.outputUrl && (
                <div className="export-done-row">
                  <span className="export-path">
                    Arquivo salvo em: {exportJob.outputPath}
                  </span>
                  <a
                    href={exportJob.outputUrl}
                    download
                    className="btn btn-primary btn-sm"
                    style={{ textDecoration: 'none' }}
                  >
                    <Download size={14} /> Baixar MP4 Full HD
                  </a>
                </div>
              )}
            </div>
          )}
        </main>

        {/* RIGHT PANEL: SCENE INSPECTOR */}
        <aside className={`panel panel-right ${mobileTab === 'inspector' ? 'mobile-active' : ''}`}>
          <div className="mobile-scene-switcher">
            <div className="mobile-scene-pills">
              {timeline.scenes.map((cs) => (
                <button
                  key={cs.scene.id}
                  type="button"
                  className={`chip ${cs.scene.id === selectedScene.id ? 'on' : ''}`}
                  onClick={() => jumpToScene(cs.scene.id)}
                >
                  C{cs.index + 1}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setMobileTab('preview')}
            >
              <Play size={12} /> Preview
            </button>
          </div>

          <SceneInspector
            project={project}
            scene={selectedScene}
            hasApiKey={Boolean(health?.hasApiKey)}
            isGeneratingTts={busyTtsScene === selectedScene.id}
            isRefiningAi={busyAiRefine}
            isRefiningWorld={busyWorldRefine}
            isRunningQa={busyVisualQa}
            isRechoreographing={busyRechoreograph}
            onChange={handleSceneChange}
            onGenerateTts={handleGenerateSceneTts}
            onAiRefine={handleAiRefine}
            onAiRefineWorld={handleAiRefineWorld}
            onRunVisualQa={handleRunVisualQa}
            onRechoreograph={handleRechoreograph}
          />
        </aside>
      </div>

      {/* MOBILE BOTTOM NAVIGATION */}
      <nav className="mobile-bottom-nav" aria-label="Navegação do estúdio">
        <button
          type="button"
          className={`mobile-nav-btn ${mobileTab === 'preview' ? 'active' : ''}`}
          onClick={() => setMobileTab('preview')}
        >
          <Play size={18} />
          <span>Preview</span>
        </button>
        <button
          type="button"
          className={`mobile-nav-btn ${mobileTab === 'scenes' ? 'active' : ''}`}
          onClick={() => setMobileTab('scenes')}
        >
          <Layers size={18} />
          <span>Cenas ({project.scenes.length})</span>
        </button>
        <button
          type="button"
          className={`mobile-nav-btn ${mobileTab === 'inspector' ? 'active' : ''}`}
          onClick={() => setMobileTab('inspector')}
        >
          <SlidersHorizontal size={18} />
          <span>Editar</span>
        </button>
        <button
          type="button"
          className={`mobile-nav-btn ${mobileTab === 'global' ? 'active' : ''}`}
          onClick={() => setMobileTab('global')}
        >
          <Wand2 size={18} />
          <span>Estilo</span>
        </button>
      </nav>

      {/* NEW AI PROJECT MODAL */}
      {showNewModal && (
        <NewProjectModal
          hasApiKey={Boolean(health?.hasApiKey)}
          voices={VOICES}
          activeJob={generationJob}
          onClose={() => {
            setShowNewModal(false);
            if (generationJob?.status === 'done' || generationJob?.status === 'error') {
              setGenerationJob(null);
            }
          }}
          onGenerate={handleGenerateNewProject}
          onResume={handleResumeGenerationJob}
        />
      )}

      {/* API KEY MODAL */}
      {showKeyModal && (
        <div className="modal-backdrop" onClick={() => setShowKeyModal(false)}>
          <form
            className="modal-box"
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSaveApiKey}
          >
            <div style={{ fontWeight: 700, fontSize: 16 }}>
              Configurar Google AI Studio (GEMINI_API_KEY)
            </div>
            <p style={{ margin: 0, fontSize: 13, color: '#9aa3b8', lineHeight: 1.5 }}>
              Cole sua chave do Google AI Studio para ativar a criação completa de vídeos com IA,
              narração via <strong>Gemini Studio TTS</strong> ({health?.ttsModel || 'gemini-3.8-flash-tts'})
              e o Ilustrador/Diretor IA.
            </p>
            <input
              type="password"
              className="input"
              placeholder="AIza..."
              value={apiKeyInput}
              onChange={(e) => setApiKeyInput(e.target.value)}
              autoFocus
            />
            <div className="modal-actions">
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setShowKeyModal(false)}
              >
                Cancelar
              </button>
              <button type="submit" className="btn btn-primary btn-sm">
                Ativar Chave
              </button>
            </div>
          </form>
        </div>
      )}

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
};
