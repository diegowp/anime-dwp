import { GoogleGenAI } from '@google/genai';
import type { PrefabAssetSpec, PrefabSurfaceSpec } from '../../shared/worldDsl';
import type { AssetManifest, ScriptwriterOutput } from './scriptwriterAgent';
import { callAgentJson, clamp, DSL_V2_RULES, sanitizeElement } from './shared';

/**
 * Etapa 1B — Object Sheet Designer (Multi-Vista + Estados + Cutaways)
 * Desenha objetos, recipientes e props em coordenadas locais centradas em (0, 0).
 */
export async function runObjectSheetAgent(params: {
  ai: GoogleGenAI;
  topic: string;
  script: ScriptwriterOutput;
  manifest: AssetManifest;
}): Promise<Record<string, PrefabAssetSpec>> {
  const { ai, topic, script, manifest } = params;
  if (!manifest.objects || manifest.objects.length === 0) {
    return {};
  }

  const res = await callAgentJson<{ objects?: Record<string, unknown> }>(
    ai,
    'ObjectSheetDesigner',
    [
      'Você é o Agente 1B (Object Sheet Designer) do escritório RabiscoLab.',
      'SUA FUNÇÃO ÚNICA: criar o Object Sheet vetorial em COORDENADAS LOCAIS centradas em (0, 0) (faixa -280..+280 em X e -320..+320 em Y) para cada objeto/prop do manifesto.',
      `Tema: "${topic}" | Conceito: ${script.visualConcept}`,
      `Paleta obrigatória: ${JSON.stringify(manifest.palette)}`,
      `Objetos solicitados:\n${JSON.stringify(manifest.objects, null, 2)}`,
      DSL_V2_RULES,
      'REGRAS DO OBJECT SHEET:',
      '1. Use COORDENADAS LOCAIS centradas em (0, 0). Se for uma gaiola/caixa/aparelho, desenhe com riqueza real (grades verticais/horizontais, teto, base, poleiro/suporte, portas — NUNCA um retângulo vazio!).',
      '2. Para vista "cutaway", desenhe peças internas com cores pastel claras (#F6EFE6) na camada "interior"/"mechanics".',
      '3. Em "states", desenhe apenas as variações/acessórios (ex: comedouro cheio de sementes vs farinhada dourada, capa total vs capa parcial).',
      '4. Declare "baseY" (onde a base do objeto apoia na mesa/chão, ex: 90) e "surfaces" (superfícies onde outros objetos/personagens podem pousar/entrar, ex: {"borda":{"y":-40,"minX":-100,"maxX":100},"fundo_agua":{"y":45,"minX":-80,"maxX":80}} ou {"poleiro":{"y":10,"minX":-170,"maxX":170}}).',
      '5. NUNCA coloque elementos kind:"text" dentro do Object Sheet (textos explicativos ficam exclusivamente no Montador de Cenas).',
      'Retorne JSON: { "objects": { "<id>": { "id": "<id>", "kind": "object", "baseY": 90, "surfaces": {}, "views": { "exterior": [ ... ] }, "states": { "estado_1": [ ... ] } } } }',
    ].join('\n\n'),
    { tier: 'illustrator', temperature: 0.32 }
  );

  const out: Record<string, PrefabAssetSpec> = {};
  for (const [id, raw] of Object.entries(res.objects ?? {})) {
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
    const surfaces: Record<string, PrefabSurfaceSpec> = {};
    if (obj.surfaces && typeof obj.surfaces === 'object') {
      for (const [sk, sv] of Object.entries(obj.surfaces as Record<string, unknown>)) {
        if (!sv || typeof sv !== 'object') continue;
        const sObj = sv as Record<string, unknown>;
        if (typeof sObj.y === 'number' && typeof sObj.minX === 'number' && typeof sObj.maxX === 'number') {
          surfaces[sk.trim()] = {
            y: clamp(sObj.y, -480, 480, 0),
            minX: Math.min(sObj.minX, sObj.maxX),
            maxX: Math.max(sObj.minX, sObj.maxX),
          };
        }
      }
    }
    if (Object.keys(views).length > 0) {
      out[id] = {
        id,
        kind: 'object',
        baseY: typeof obj.baseY === 'number' && Number.isFinite(obj.baseY) ? clamp(obj.baseY, -350, 350, 80) : undefined,
        surfaces: Object.keys(surfaces).length > 0 ? surfaces : undefined,
        views: views as PrefabAssetSpec['views'],
        states: Object.keys(states).length > 0 ? (states as PrefabAssetSpec['states']) : undefined,
      };
    }
  }
  return out;
}
