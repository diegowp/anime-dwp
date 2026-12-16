import { GoogleGenAI } from '@google/genai';
import type { SpatialBlueprint } from './layoutArchitectAgent';
import type { ScriptwriterOutput } from './scriptwriterAgent';
import { callAgentJson, DSL_V2_RULES } from './shared';

/**
 * Agent 4 — Ilustrador Técnico / Interior
 * Responsabilidade única: desenhar exclusivamente o interior (camadas "interior" e "mechanics")
 * alinhado pixel a pixel dentro do cutawayZone, usando paleta pastel clara.
 */
export async function runInteriorIllustratorAgent(params: {
  ai: GoogleGenAI;
  topic: string;
  script: ScriptwriterOutput;
  blueprint: SpatialBlueprint;
  exteriorElements: Record<string, unknown>[];
}): Promise<Record<string, unknown>[]> {
  const { ai, topic, script, blueprint, exteriorElements } = params;

  const res = await callAgentJson<{ elements: Record<string, unknown>[] }>(
    ai,
    'IlustradorInterior',
    [
      'Você é o Agente 4 (Ilustrador Técnico e de Interior) do escritório RabiscoLab.',
      'SUA FUNÇÃO ÚNICA: desenhar APENAS as camadas "interior" e "mechanics" que ficam ESTRITAMENTE DENTRO do "cutawayZone". NÃO redesenhe o exterior e NÃO desenhe lupas nem setas externas (isso é trabalho do Agente 5).',
      `Tema: "${topic}"`,
      `Plano de cenas:\n${JSON.stringify(script.scenesPlan.map((s) => ({ id: s.id, visualGoal: s.visualGoal, needsCutaway: s.needsCutaway })))}`,
      `Blueprint Espacial:\n${JSON.stringify(blueprint, null, 2)}`,
      `Exterior JÁ DESENHADO pelo Agente 3 (alinhe-se exatamente a estas coordenadas!):\n${JSON.stringify(exteriorElements.slice(0, 26))}`,
      DSL_V2_RULES,
      'REGRAS OBRIGATÓRIAS:',
      '1. NUNCA redesenhe o corpo externo, cabeça, bico, cauda ou paredes externas na camada "interior"!',
      '2. Fundo da cavidade interna: use SEMPRE cor pastel clara (#F6EFE6, #FFFDF7 ou #EDF6F5) — NUNCA marrom escuro ou preto!',
      '3. Desenhe 8 a 16 peças internas claras, bem posicionadas e didáticas (ex: poleiros naturais de galho em alturas diferentes + comedouro + bebedouro + brinquedo pendurado; ou costelas + osso pneumático + músculo peitoral estriado + quilha; ou canos + engrenagens + líquidos).',
      '4. Todo elemento interno precisa caber com folga DENTRO do cutawayZone!',
      '5. CONSISTÊNCIA DE PERSONAGEM E ESCALA: se o exterior já desenha um animal/personagem, NÃO invente outro com cores diferentes no interior — reutilize as MESMAS cores e proporções do exterior, com tamanho compatível (o personagem deve ocupar pelo menos 35% da altura da janela do corte), e prefira peças grandes e legíveis a miniaturas soltas. Evite objetos ambiguos (copos, bolhas e manchas sem função clara).',
      '6. Deixe pelo menos 25% da janela livre (respiro), sem empilhar peças umas sobre as outras.',
      script.stateGroups && Object.keys(script.stateGroups).length > 0
        ? `7. Se alguma peça interna mudar conforme "stateGroups" (${JSON.stringify(script.stateGroups)}), marque apenas "stateGroup" e "stateValue" nessa peça (sem precisar calcular visibleInScenes).`
        : '',
      'Retorne JSON: { "elements": [ ... ] }',
    ].join('\n\n'),
    { tier: 'illustrator', temperature: 0.32 }
  );

  return Array.isArray(res.elements) ? res.elements : [];
}
