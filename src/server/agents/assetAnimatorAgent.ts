import { GoogleGenAI } from '@google/genai';
import type { ElementMotion, PrefabAssetSpec } from '../../shared/worldDsl';
import { callAgentJson } from './shared';

/**
 * Etapa 4 — Animador Independente de Assets
 * Atribui `motion` (flap, sway, pulse, bob) e pivôs exatos por peça dentro de cada prefab,
 * sem alterar nenhuma geometria ou coordenada de cena.
 */
export async function runAssetAnimatorAgent(params: {
  ai: GoogleGenAI;
  prefabs: Record<string, PrefabAssetSpec>;
}): Promise<Record<string, PrefabAssetSpec>> {
  const { ai, prefabs } = params;
  const entries = Object.values(prefabs).filter((p) => p.kind !== 'scenery');
  if (entries.length === 0) return prefabs;

  const summary = entries.map((p) => ({
    id: p.id,
    kind: p.kind,
    views: Object.fromEntries(
      Object.entries(p.views).map(([v, els]) => [
        v,
        els.map((e) => ({ id: e.id, kind: e.kind, layer: e.layer })),
      ])
    ),
    states: p.states
      ? Object.fromEntries(
          Object.entries(p.states).map(([s, els]) => [
            s,
            els.map((e) => ({ id: e.id, kind: e.kind, layer: e.layer })),
          ])
        )
      : undefined,
  }));

  try {
    const res = await callAgentJson<{
      animations?: Array<{
        prefabId: string;
        elementId: string;
        motion: ElementMotion;
        pivotX?: number;
        pivotY?: number;
      }>;
    }>(
      ai,
      'AnimadorAssets',
      [
        'Você é o Agente 4 (Animador Independente de Assets) do estúdio RabiscoLab.',
        'SUA FUNÇÃO ÚNICA: atribuir animações orgânicas sutis ("flap", "sway", "pulse", "bob") e pivôs locais a peças específicas dos prefabs listados abaixo.',
        `Assets disponíveis:\n${JSON.stringify(summary, null, 2)}`,
        'REGRAS:',
        '- "flap": asas, penas da asa (use o MESMO pivotX, pivotY em toda a asa!).',
        '- "sway": cauda, folhas, plantas, cortinas, brinquedos pendurados.',
        '- "pulse": lâmpadas, brilhos, corações, notas musicais.',
        '- NUNCA coloque "bob" isolado só na cabeça ou só no corpo se eles forem peças separadas (use "sway" suave ou "none").',
        '- Escolha 2 a 6 peças-chave no máximo para não virar poluição visual.',
        'Retorne JSON: { "animations": [ { "prefabId": "...", "elementId": "...", "motion": "flap", "pivotX": 0, "pivotY": 0 } ] }',
      ].join('\n\n'),
      { tier: 'fast', temperature: 0.2 }
    );

    const cloned: Record<string, PrefabAssetSpec> = structuredClone(prefabs);
    for (const anim of res.animations ?? []) {
      const prefab = cloned[anim.prefabId];
      if (!prefab) continue;
      const validMotion = ['flap', 'sway', 'pulse', 'bob'].includes(anim.motion)
        ? anim.motion
        : undefined;
      if (!validMotion) continue;

      const applyTo = (els?: PrefabAssetSpec['views'][string]) => {
        if (!els) return;
        for (const el of els) {
          if (el.id === anim.elementId) {
            el.motion = validMotion;
            if (typeof anim.pivotX === 'number') el.pivotX = anim.pivotX;
            if (typeof anim.pivotY === 'number') el.pivotY = anim.pivotY;
          }
        }
      };
      Object.values(prefab.views).forEach(applyTo);
      if (prefab.states) Object.values(prefab.states).forEach(applyTo);
    }
    return cloned;
  } catch (err) {
    console.warn('[Agent:AnimadorAssets] Skipped animation pass:', (err as Error).message);
    return prefabs;
  }
}
