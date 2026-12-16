import { GoogleGenAI } from '@google/genai';
import type { PrefabAssetSpec, PrefabSurfaceSpec } from '../../shared/worldDsl';
import type { AssetManifest, ScriptwriterOutput } from './scriptwriterAgent';
import { callAgentJson, clamp, DSL_V2_RULES, sanitizeElement } from './shared';

/**
 * Etapa 1C — Scenery Sheet Designer
 * Desenha os cenários de fundo em coordenadas do canvas 1080x1920 (camada "background").
 */
export async function runScenerySheetAgent(params: {
  ai: GoogleGenAI;
  topic: string;
  script: ScriptwriterOutput;
  manifest: AssetManifest;
}): Promise<Record<string, PrefabAssetSpec>> {
  const { ai, topic, script, manifest } = params;
  if (!manifest.scenery || manifest.scenery.length === 0) {
    return {};
  }

  const res = await callAgentJson<{ scenery?: Record<string, unknown> }>(
    ai,
    'ScenerySheetDesigner',
    [
      'Você é o Agente 1C (Scenery Sheet Designer) do escritório RabiscoLab.',
      'SUA FUNÇÃO ÚNICA: desenhar APENAS o cenário de fundo (mesa, bancada, janela, chão, horizonte) no canvas 1080x1920 usando camada "background". NÃO desenhe personagens nem objetos principais.',
      `Tema: "${topic}" | Conceito: ${script.visualConcept}`,
      `Paleta obrigatória: ${JSON.stringify(manifest.palette)}`,
      `Cenários solicitados:\n${JSON.stringify(manifest.scenery, null, 2)}`,
      DSL_V2_RULES,
      'REGRAS DO SCENERY SHEET:',
      '1. Use stroke:"none" para grandes áreas de parede/céu para nunca criar caixas pretas soltas.',
      '2. SUPERFÍCIES DE APOIO (CRÍTICO): se houver mesa, bancada, chão ou prateleira no cenário, posicione o tampo principal entre y=940 e y=1060 (bem visível no centro-inferior, acima do Professor) e declare TODAS as superfícies em "surfaces" (ex: {"mesa": {"y": 990, "minX": 180, "maxX": 960}}).',
      '3. Deixe o canto inferior esquerdo (x<310, y>1210) livre para o Professor.',
      '4. Crie TODAS as vistas listadas em "views" de cada cenário no manifesto (ex.: "day", "night", "day_sombra", "day_sol") com chaves exatas.',
      'Retorne JSON: { "scenery": { "<id>": { "id": "<id>", "kind": "scenery", "surfaces": { "mesa": { "y": 990, "minX": 180, "maxX": 960 } }, "views": { "day": [ ... ] } } } }',
    ].join('\n\n'),
    { tier: 'architect', temperature: 0.3 }
  );

  const out: Record<string, PrefabAssetSpec> = {};
  for (const [id, raw] of Object.entries(res.scenery ?? {})) {
    if (!raw || typeof raw !== 'object') continue;
    const obj = raw as Record<string, unknown>;
    const views: Record<string, ReturnType<typeof sanitizeElement>[]> = {};
    if (obj.views && typeof obj.views === 'object') {
      for (const [vName, arr] of Object.entries(obj.views as Record<string, unknown>)) {
        if (!Array.isArray(arr)) continue;
        const clean = arr
          .map((el, i) => (el && typeof el === 'object' ? sanitizeElement(el as Record<string, unknown>, i, 0, false) : null))
          .filter(Boolean);
        if (clean.length > 0) views[vName] = clean;
      }
    }
    const surfaces: Record<string, PrefabSurfaceSpec> = {};
    if (obj.surfaces && typeof obj.surfaces === 'object') {
      for (const [sk, sv] of Object.entries(obj.surfaces as Record<string, unknown>)) {
        if (!sv || typeof sv !== 'object') continue;
        const sObj = sv as Record<string, unknown>;
        if (typeof sObj.y === 'number' && typeof sObj.minX === 'number' && typeof sObj.maxX === 'number') {
          surfaces[sk.trim()] = {
            y: clamp(sObj.y, 320, 1420, 1000),
            minX: Math.min(sObj.minX, sObj.maxX),
            maxX: Math.max(sObj.minX, sObj.maxX),
          };
        }
      }
    }
    if (Object.keys(views).length > 0) {
      out[id] = {
        id,
        kind: 'scenery',
        surfaces: Object.keys(surfaces).length > 0 ? surfaces : undefined,
        views: views as PrefabAssetSpec['views'],
      };
    }
  }
  return out;
}
