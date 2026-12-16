import { GoogleGenAI } from '@google/genai';
import type { NarrativeFormatId, NarrativePhase, SceneOutcome } from '../../shared/types';
import { callAgentJson } from './shared';

export interface SceneStoryPlan {
  id: string;
  title: string;
  narration: string;
  voiceStyle: string;
  visualGoal: string;
  needsCutaway: boolean;
  /** Ambient lighting: 'night' for dark/night/sleep scenes, 'night_lamp' when a dim lamp/night-light is present, else 'day' */
  mood?: 'day' | 'night' | 'night_lamp';
  narrativePhase?: NarrativePhase;
  outcome?: SceneOutcome;
  /** Active stateValue per stateGroup for this scene (e.g. { cover: "full", bird_mood: "scared" }) */
  activeStates?: Record<string, string>;
  /** Concrete visual reaction expected in this scene (e.g. "ave agitada com olhos arregalados") */
  outcomeVisualCue?: string;
  /** Concrete objects the narration mentions that MUST be visibly drawn in this scene (e.g. "capa de tecido sobre a gaiola", "luz noturna") */
  mustShowObjects?: string[];
  neededZoomInset?: {
    title: string;
    anchorTargetDescription: string;
    diagramConcept: string;
  } | null;
  neededPhysics?: string | null;
}

export interface AssetManifest {
  palette: {
    primary: string;
    secondary: string;
    accent: string;
    bgPastel: string;
  };
  characters: Array<{
    id: string;
    description: string;
    views: string[];
    states: string[];
  }>;
  objects: Array<{
    id: string;
    description: string;
    views: string[];
    states: string[];
  }>;
  scenery: Array<{
    id: string;
    description: string;
    views: string[];
  }>;
}

export interface ScriptwriterOutput {
  title: string;
  badgeText: string;
  backdropColor: string;
  visualConcept: string;
  stateGroups?: Record<string, string[]>;
  assetManifest?: AssetManifest;
  scenesPlan: SceneStoryPlan[];
}

/**
 * Agent 1 — Roteirista Didático
 * Responsabilidade única: roteiro envolvente em PT-BR + estados/provas visuais de cada cena (zero coordenadas).
 */
export async function runScriptwriterAgent(params: {
  ai: GoogleGenAI;
  topic: string;
  sceneCount?: number;
  targetDurationSec?: number;
  narrativeFormat?: NarrativeFormatId;
  tone: string;
}): Promise<ScriptwriterOutput> {
  const {
    ai,
    topic,
    sceneCount,
    targetDurationSec = 75,
    narrativeFormat = 'direct-explanation',
    tone,
  } = params;

  const clampedDuration = Math.max(30, Math.min(110, targetDurationSec));
  const maxWords = Math.round(clampedDuration * 2.15);

  const formatBlock =
    narrativeFormat === 'iterative-refinement'
      ? [
          'FORMATO ESCOLHIDO: "Tentativa e Aprimoramento" (Solução em Camadas).',
          '- Em vez de entregar a solução pronta no começo, estruture uma cadeia de HIPÓTESE -> FALHA/LIMITAÇÃO -> AJUSTE -> SOLUÇÃO VALIDADA.',
          '- NÃO existe limite rígido de quantidade de cenas: use entre 6 e 10 cenas curtas e ágeis (6s a 12s cada), separando claramente a cena de AÇÃO/TENTATIVA da cena curta de REAÇÃO/CONSEQUÊNCIA (ex.: Cena 1 = escuro total; Cena 2 = pássaro ainda assustado; Cena 3 = + cobrir gaiola inteira; Cena 4 = ainda assustado + por quê; Cena 5 = capa parcial + luz fraca; Cena 6 = dormindo tranquilo).',
          '- TRAVA ANTI-REPETIÇÃO: faça no máximo 2 ciclos de falha/ajuste intermediários, e CADA falha deve revelar uma causa nova ou limitação diferente antes da solução final.',
          '- Defina "stateGroups" (2 a 3 grupos pequenos, ex: {"capa":["none","total","parcial"],"estado_personagem":["assustado","calmo"]}) e preencha "activeStates", "narrativePhase" ("problem"|"attempt"|"why"|"refinement"|"solution"), "outcome" ("fail"|"partial"|"success") e "outcomeVisualCue" em TODA cena!',
        ]
      : [
          'FORMATO ESCOLHIDO: "Explicação Direta" (Clássico).',
          sceneCount
            ? `Quantidade exata de cenas: ${sceneCount}.`
            : 'Use entre 4 e 6 cenas bem estruturadas (gancho exterior -> funcionamento interno -> conclusão).',
          '- Cena 1: gancho curioso mostrando o objeto/animal/cenário inteiro por fora (needsCutaway=false, neededZoomInset=null).',
          '- Cenas intermediárias: revele o funcionamento por dentro (needsCutaway=true) e defina lupas didáticas ("neededZoomInset") quando agregarem.',
          '- Última cena: visão geral integrada e conclusão memorável.',
          '- Preencha "stateGroups": {} e "activeStates": {} se não houver troca de estados.',
        ];

  return callAgentJson<ScriptwriterOutput>(
    ai,
    'Roteirista',
    [
      'Você é o Agente 1 (Roteirista Didático) do escritório RabiscoLab (vídeos curtos verticais 9:16 estilo hand-drawn colorido).',
      'SUA FUNÇÃO ÚNICA: escrever o roteiro falado e planejar o que o espectador precisa VER em cada cena. NÃO invente coordenadas.',
      `Tema: "${topic}"`,
      `Tom didático: "${tone}".`,
      `ORÇAMENTO DE TEMPO RÍGIDO: o vídeo inteiro NÃO PODE PASSAR DE 2 MINUTOS (alvo: ~${clampedDuration}s, máximo absoluto de ${maxWords} palavras somando TODAS as narrações!). Seja conciso e dinâmico (10 a 22 palavras por cena).`,
      ...formatBlock,
      'REGRAS GERAIS:',
      '- Narração natural e ágil em português do Brasil (SEM instruções de prompt!).',
      '- "mood" por cena (iluminação do ambiente): use "night" quando o assunto/cena acontece à noite, no escuro, durante o sono ou com sombras; "night_lamp" quando há uma luz noturna/abajur fraco acesa; "day" nos demais casos. Se o tema é noturno, TODAS as cenas relacionadas ao escuro devem ser "night" (ou "night_lamp").',
      '- "mustShowObjects": liste (1-3 itens curtos, em PT-BR) todo OBJETO CONCRETO citado na narração daquela cena que o espectador precisa VER desenhado (ex: "capa de tecido cobrindo toda a gaiola", "capa parcial", "luz noturna acesa"). Se não houver, retorne [].',
      '- No máximo 1 lupa (neededZoomInset) por cena e somente quando ela realmente agrega.',
      '- Preencha OBRIGATORIAMENTE "assetManifest" listando os personagens, objetos/props e cenários únicos com suas vistas (ex: "front", "side", "cutaway") e estados (ex: "assustado", "calmo") e uma paleta harmônica de 4 cores hex.',
      'Retorne JSON:',
      `{
  "title": "Título curto e claro (<=38 chars)",
  "badgeText": "Selo curto de 1-3 palavras",
  "backdropColor": "#hex pastel suave",
  "visualConcept": "Descrição clara do cenário único persistente e do objeto/personagem principal",
  "stateGroups": {
    "grupo_1": ["valor_a", "valor_b"]
  },
  "assetManifest": {
    "palette": { "primary": "#FFE066", "secondary": "#C68B59", "accent": "#2A9D8F", "bgPastel": "#F6EFE6" },
    "characters": [ { "id": "char_passaro", "description": "Calopsita fofa", "views": ["side", "front"], "states": ["opaco", "vibrante"] } ],
    "objects": [ { "id": "obj_gaiola", "description": "Gaiola com grades e poleiro", "views": ["exterior", "cutaway"], "states": ["com_sementes", "com_farinhada"] } ],
    "scenery": [ { "id": "scenery_quarto", "description": "Parede suave e mesa de madeira", "views": ["day", "night"] } ]
  },
  "scenesPlan": [
    {
      "id": "scene_01",
      "title": "1. Título curto",
      "narration": "Texto falado natural em PT-BR",
      "voiceStyle": "Nota curta de intenção",
      "visualGoal": "O que o espectador precisa enxergar claramente nesta cena",
      "needsCutaway": false,
      "mood": "day",
      "narrativePhase": "problem",
      "outcome": "fail",
      "activeStates": {},
      "outcomeVisualCue": "Descrição da reação visual esperada",
      "mustShowObjects": [],
      "neededZoomInset": null,
      "neededPhysics": null
    }
  ]
}`,
    ].join('\n\n'),
    { tier: 'script', temperature: 0.45 }
  );
}

/**
 * Fast compression pass invoked by the Time Guardian when total estimated duration exceeds 115s.
 */
export async function compressScriptToDuration(params: {
  ai: GoogleGenAI;
  script: ScriptwriterOutput;
  maxDurationSec: number;
}): Promise<ScriptwriterOutput> {
  const { ai, script, maxDurationSec } = params;
  const targetWords = Math.round(maxDurationSec * 2.05);

  const res = await callAgentJson<{ scenesPlan: Array<{ id: string; narration: string }> }>(
    ai,
    'RoteiristaCompressor',
    [
      'O roteiro abaixo ultrapassou o limite de 2 minutos.',
      `Reescreva APENAS as "narration" das cenas para que a SOMA TOTAL tenha no máximo ${targetWords} palavras (alvo <= ${maxDurationSec}s), mantendo exatamente os mesmos "id", a mesma quantidade de cenas e o mesmo sentido didático em PT-BR ágil.`,
      JSON.stringify(script.scenesPlan.map((s) => ({ id: s.id, title: s.title, narration: s.narration }))),
      'Retorne JSON: { "scenesPlan": [ { "id": "scene_01", "narration": "..." } ] }',
    ].join('\n\n'),
    { tier: 'fast', temperature: 0.2 }
  );

  const byId = new Map((res.scenesPlan ?? []).map((s) => [s.id, s.narration]));
  return {
    ...script,
    scenesPlan: script.scenesPlan.map((sc) => ({
      ...sc,
      narration: byId.get(sc.id)?.trim() || sc.narration,
    })),
  };
}
