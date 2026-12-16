import { GoogleGenAI } from '@google/genai';
import type { PrefabAssetSpec, SceneAssetInstance } from '../../shared/worldDsl';
import type { ScriptwriterOutput } from './scriptwriterAgent';
import { callAgentJson, DSL_V2_RULES } from './shared';

export interface SceneAssemblerOutput {
  sceneInstances: Record<string, SceneAssetInstance[]>;
  elements: Record<string, unknown>[];
  targets: Record<string, unknown>;
  flows: Array<{ id: string; label: string }>;
}

/**
 * Etapa 5 — Montador de Cenas
 * Instancia os prefabs das Sheets (character, object, scenery) em cada cena com posição,
 * escala, vista e estado exatos, além de adicionar lupas, fluxos e setas didáticas.
 */
export async function runSceneAssemblerAgent(params: {
  ai: GoogleGenAI;
  topic: string;
  script: ScriptwriterOutput;
  prefabs: Record<string, PrefabAssetSpec>;
}): Promise<SceneAssemblerOutput> {
  const { ai, topic, script, prefabs } = params;

  const catalog = Object.values(prefabs).map((p) => ({
    id: p.id,
    kind: p.kind,
    baseY: p.baseY,
    surfaces: p.surfaces,
    views: Object.keys(p.views),
    states: p.states ? Object.keys(p.states) : [],
  }));

  const res = await callAgentJson<Partial<SceneAssemblerOutput>>(
    ai,
    'MontadorCenas',
    [
      'Você é o Agente 5 (Montador de Cenas) do estúdio RabiscoLab (canvas 1080x1920).',
      'SUA FUNÇÃO ÚNICA: montar cada cena do roteiro instanciando os prefabs das Sheets (escolhendo ref, view, state, x, y, scale) e adicionando no máximo 1 lupa (zoomInset) ou fluxos/setas didáticas quando necessário.',
      `Tema: "${topic}"`,
      `Catálogo de Prefabs disponíveis:\n${JSON.stringify(catalog, null, 2)}`,
      `Plano de cenas:\n${JSON.stringify(script.scenesPlan, null, 2)}`,
      DSL_V2_RULES,
      'REGRAS OBRIGATÓRIAS DE MONTAGEM:',
      '1. APOIO FÍSICO OBRIGATÓRIO ("mountOn"): NUNCA deixe personagens ou objetos flutuando no ar! Sempre que um objeto ou personagem estiver apoiado em uma mesa, chão, poleiro ou dentro/na borda de outro objeto, preencha "mountOn": { "instanceId": "<id da instância pai>", "surface": "<nome da superfície>", "offsetY": 0 }! O sistema calcula automaticamente o Y exato do contato.',
      '2. Varie a vista ("view") e estado ("state") conforme o roteiro da cena (ex: vista "side" -> "front" -> "cutaway", estado "opaco" -> "vibrante").',
      '3. Para cada "zoomInset", ancore (anchorX, anchorY) na coordenada real de tela do objeto montado, raio <= 115, e NUNCA coloque lupa na Cena 1 ("scene_01").',
      '4. Máximo 2 anotações textuais por cena (somando textos + rótulos + título de lupa) e nunca sobreponha balões sobre o rosto/corpo do personagem.',
      '5. Defina 3 a 5 "targets" alinhados exatamente ao centro (cx, cy) das instâncias montadas na cena para o Diretor de Arte criar anéis de destaque.',
      'Retorne JSON:',
      `{
  "sceneInstances": {
    "scene_01": [
      { "id": "inst_scenery", "ref": "scenery_...", "view": "day", "x": 540, "y": 960, "scale": 1 },
      { "id": "inst_obj", "ref": "obj_...", "view": "exterior", "state": "...", "x": 560, "y": 900, "scale": 1, "mountOn": { "instanceId": "inst_scenery", "surface": "mesa" } },
      { "id": "inst_char", "ref": "char_...", "view": "side", "state": "...", "x": 560, "y": 820, "scale": 1, "mountOn": { "instanceId": "inst_scenery", "surface": "mesa" } }
    ]
  },
  "elements": [ ... apenas zoomInset, curveFlow, arrow, particles, text com visibleInScenes explícito ... ],
  "flows": [ { "id": "fluxo_1", "label": "Nome curto" } ],
  "targets": {
    "alvo_1": { "label": "Nome curto", "cx": 560, "cy": 800, "rx": 90, "ry": 70, "labelX": 560, "labelY": 650, "color": "#FFF3B0" }
  }
}`,
    ].join('\n\n'),
    { tier: 'architect', temperature: 0.28 }
  );

  return {
    sceneInstances: res.sceneInstances && typeof res.sceneInstances === 'object' ? res.sceneInstances : {},
    elements: Array.isArray(res.elements) ? res.elements : [],
    targets: res.targets && typeof res.targets === 'object' ? res.targets : {},
    flows: Array.isArray(res.flows) ? res.flows : [],
  };
}
