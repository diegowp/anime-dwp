import { GoogleGenAI } from '@google/genai';
import type { PrefabAssetSpec } from '../../shared/worldDsl';
import type { AssetManifest, ScriptwriterOutput } from './scriptwriterAgent';
import { callAgentJson, clamp, DSL_V2_RULES, sanitizeElement } from './shared';

/**
 * Etapa 1A — Character Sheet Designer (Multi-Vista + Estados)
 * Desenha cada personagem em coordenadas locais centradas em (0, 0) com vistas articuladas
 * (ex: side, front) e estados visuais (ex: assustado, calmo, vibrante).
 */
export async function runCharacterSheetAgent(params: {
  ai: GoogleGenAI;
  topic: string;
  script: ScriptwriterOutput;
  manifest: AssetManifest;
}): Promise<Record<string, PrefabAssetSpec>> {
  const { ai, topic, script, manifest } = params;
  if (!manifest.characters || manifest.characters.length === 0) {
    return {};
  }

  const res = await callAgentJson<{ characters?: Record<string, unknown> }>(
    ai,
    'CharacterSheetDesigner',
    [
      'Você é o Agente 1A (Character Sheet Designer) do escritório RabiscoLab.',
      'SUA FUNÇÃO ÚNICA: criar o Character Sheet vetorial em COORDENADAS LOCAIS centradas em (0, 0) (faixa -140..+140 em X e Y, onde y=+70 é a base dos pés/patas!) para cada personagem do manifesto.',
      `Tema: "${topic}" | Conceito: ${script.visualConcept}`,
      `Paleta obrigatória: ${JSON.stringify(manifest.palette)}`,
      `Personagens solicitados:\n${JSON.stringify(manifest.characters, null, 2)}`,
      DSL_V2_RULES,
      'REGRAS DO CHARACTER SHEET:',
      '1. Use COORDENADAS LOCAIS em volta de (0, 0) (ex.: cabeça em cy=-55, corpo em cy=5, pés em y=+65..+80). NÃO use coordenadas de tela como x=560, y=820!',
      '2. Cada vista (ex: "side", "front") deve ter 8 a 14 peças articuladas e fofas (corpo, cabeça, bico/rosto, olhos, asas/braços, cauda, patas) usando camadas "exterior" e "foreground" (para olhos/bico).',
      '3. Em "states", desenhe APENAS os detalhes/sobreposições que mudam por estado (ex.: penas caindo, olhos arregalados vs fechados dormindo, plumagem brilhante).',
      '4. Mantenha exatamente as mesmas cores-base entre todas as vistas para consistência 100%.',
      '5. Declare "baseY" (número exato do Y local onde os pés/patas/base tocam o chão ou poleiro, ex: 75). NUNCA coloque elementos kind:"text" dentro do Character Sheet (textos são tarefa do Montador de Cenas).',
      'Retorne JSON: { "characters": { "<id>": { "id": "<id>", "kind": "character", "baseY": 75, "views": { "side": [ ... ], "front": [ ... ] }, "states": { "estado_1": [ ... ] } } } }',
    ].join('\n\n'),
    { tier: 'illustrator', temperature: 0.34 }
  );

  const out: Record<string, PrefabAssetSpec> = {};
  for (const [id, raw] of Object.entries(res.characters ?? {})) {
    if (!raw || typeof raw !== 'object') continue;
    const obj = raw as Record<string, unknown>;
    const views: Record<string, ReturnType<typeof sanitizeElement>[]> = {};
    if (obj.views && typeof obj.views === 'object') {
      for (const [vName, arr] of Object.entries(obj.views as Record<string, unknown>)) {
        if (!Array.isArray(arr)) continue;
        const clean = arr
          .map((el, i) => (el && typeof el === 'object' ? sanitizeElement(el as Record<string, unknown>, i, 0, true) : null))
          .filter(Boolean);
        if (clean.length > 0) views[vName] = clean;
      }
    }
    const states: Record<string, ReturnType<typeof sanitizeElement>[]> = {};
    if (obj.states && typeof obj.states === 'object') {
      for (const [sName, arr] of Object.entries(obj.states as Record<string, unknown>)) {
        if (!Array.isArray(arr)) continue;
        const clean = arr
          .map((el, i) => (el && typeof el === 'object' ? sanitizeElement(el as Record<string, unknown>, i, 0, true) : null))
          .filter(Boolean);
        if (clean.length > 0) states[sName] = clean;
      }
    }
    if (Object.keys(views).length > 0) {
      out[id] = {
        id,
        kind: 'character',
        baseY: typeof obj.baseY === 'number' && Number.isFinite(obj.baseY) ? clamp(obj.baseY, -300, 300, 70) : undefined,
        views: views as PrefabAssetSpec['views'],
        states: Object.keys(states).length > 0 ? (states as PrefabAssetSpec['states']) : undefined,
      };
    }
  }
  return out;
}
