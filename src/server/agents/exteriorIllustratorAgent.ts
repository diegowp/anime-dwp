import { GoogleGenAI } from '@google/genai';
import type { SpatialBlueprint } from './layoutArchitectAgent';
import type { ScriptwriterOutput } from './scriptwriterAgent';
import { callAgentJson, DSL_V2_RULES } from './shared';

/**
 * Agent 3 — Ilustrador Exterior & Cenário
 * Responsabilidade única: desenhar background limpo + silhueta exterior rica e reconhecível
 * + detalhes sempre visíveis (olhos, acabamento), respeitando 100% as containmentRules.
 */
export async function runExteriorIllustratorAgent(params: {
  ai: GoogleGenAI;
  topic: string;
  script: ScriptwriterOutput;
  blueprint: SpatialBlueprint;
}): Promise<Record<string, unknown>[]> {
  const { ai, topic, script, blueprint } = params;

  const promptParts = [
    'Você é o Agente 3 (Ilustrador de Exterior e Cenário) do escritório RabiscoLab (estilo hand-drawn colorido simples, fofo e imediatamente reconhecível).',
    'SUA FUNÇÃO ÚNICA: desenhar APENAS as camadas "background", "exterior" e detalhes de rosto/acabamento em "foreground" (ex: olhos, bico, maçaneta). NÃO desenhe anatomia interna nem lupas nem setas de física!',
    `Tema: "${topic}"`,
    `Conceito: ${script.visualConcept}`,
    `Blueprint Espacial:\n${JSON.stringify(blueprint, null, 2)}`,
    script.stateGroups && Object.keys(script.stateGroups).length > 0
      ? `ESTADOS MUTÁVEIS (OBRIGATÓRIO):\n- Grupos: ${JSON.stringify(script.stateGroups)}\n- Cenas e estados ativos + reação visual: ${JSON.stringify(script.scenesPlan.map((s) => ({ id: s.id, activeStates: s.activeStates, outcome: s.outcome, outcomeVisualCue: s.outcomeVisualCue })))}\n- REGRA DE OURO DOS ESTADOS: desenhe o cenário/objeto base FIXO (gaiola, mesa, poleiro, corpo base) SEM stateGroup. Para cada valor diferente em stateGroups (ex: "capa":"total" vs "parcial", ou "ave_estado":"assustada" vs "calma"), desenhe APENAS as peças que mudam e marque-as com "stateGroup" e "stateValue" exatos! NÃO precisa calcular "visibleInScenes" — o sistema resolve automaticamente sem sobreposição.`
      : '',
    DSL_V2_RULES,
    'REGRAS OBRIGATÓRIAS DE QUALIDADE:',
    '1. RESPEITE AS "containmentRules" COM RIGOR MILIMÉTRICO! Se o blueprint diz que um animal/personagem está DENTRO de um viveiro/casa/recipiente, TODAS as suas partes (corpo, cauda, cabeça, patas, poleiro) devem ficar 100% dentro das coordenadas internas — NUNCA atravessando barras ou paredes externas! E se houver poleiro/chão, as patas devem APOIAR no poleiro/chão (não flutuar no ar).',
    '2. Fundo limpo: para céu/ambiente use stroke:"none" cobrindo suavemente de y=0 até y=1920 com opacity ~0.45 (ou nuvens fofinhas em path sem borda escura), e se houver sol coloque à esquerda (x≈190, y≈340) longe do selo "Cena X/N".',
    '3. RIQUEZA DE SILHUETA: desenhe o objeto principal e o recipiente/gaiola em "exterior" com 12 a 24 formas articuladas e carismáticas (curvas orgânicas em "path", asas, cauda, patas, bico, topete/penas e, se for gaiola/casa, grades verticais/horizontais, teto arredondado e bandeja — NUNCA um retângulo branco vazio ou uma bolinha sem corpo!).',
    '4. Animação coesa: NUNCA coloque motion:"bob" isolado só no tronco se cabeça/cauda forem separados. Se usar motion:"flap" em uma asa, aplique o MESMO motion:"flap" + pivotX/pivotY nos detalhes/penas dela.',
    '5. Mantenha cabeça, bico, cauda, telhado ou moldura externa FORA do cutawayZone para o objeto continuar 100% reconhecível quando o corte abrir.',
    `6. OBJETOS OBRIGATÓRIOS (a narração cita e o espectador PRECISA ver desenhados): ${JSON.stringify(script.scenesPlan.map((s) => ({ scene: s.id, objetos: s.mustShowObjects ?? [] })).filter((s) => s.objetos.length > 0))}. Desenhe CADA objeto como peça própria, id começando com "prop_" (ex: "prop_capa_tecido", "prop_luz_noturna"), com visibleInScenes apenas nas cenas listadas (ou stateGroup/stateValue se for estado), camada "foreground" (ou "exterior"), ESCALA realista e SEM tampar rosto/olhos do personagem nem o Professor (x<310,y>1210).`,
    '7. Ambiente noturno: se alguma cena tiver mood night/night_lamp, NÃO desenhe sol nem céu azul claro — o sistema já renderiza o céu noturno, lua e estrelas. Use fundos neutros leves e claros apenas atrás do objeto.',
    'Retorne JSON: { "elements": [ ... ] }',
  ];

  let res = await callAgentJson<{ elements: Record<string, unknown>[] }>(
    ai,
    'IlustradorExterior',
    promptParts.join('\n\n'),
    { tier: 'illustrator', temperature: 0.35 }
  );

  let elements = Array.isArray(res.elements) ? res.elements : [];
  const exteriorCount = elements.filter((e) => e.layer === 'exterior').length;
  const hasStateGroups = Boolean(script.stateGroups && Object.keys(script.stateGroups).length > 0);
  const taggedCount = elements.filter((e) => Boolean(e.stateGroup && e.stateValue)).length;

  // Quality gate: if the model returned a sparse/stub exterior or forgot stateGroup variants, retry once with explicit feedback
  if (exteriorCount < 8 || (hasStateGroups && taggedCount === 0)) {
    console.warn(
      `[Agent:IlustradorExterior] Sparse output (exterior=${exteriorCount}, taggedStates=${taggedCount}); retrying for richer illustration...`
    );
    res = await callAgentJson<{ elements: Record<string, unknown>[] }>(
      ai,
      'IlustradorExteriorRetry',
      [
        ...promptParts,
        `CORREÇÃO OBRIGATÓRIA DA TENTATIVA ANTERIOR: o desenho anterior veio pobre demais (apenas ${exteriorCount} elementos em "exterior" e ${taggedCount} variantes de estado). Você DEVE retornar pelo menos 12 elementos bem desenhados em "exterior" (corpo completo, cabeça, bico, asas, cauda, patas apoiadas no poleiro/base, grades/detalhes do cenário) e marcar TODAS as peças mutáveis com "stateGroup" e "stateValue"!`,
      ].join('\n\n'),
      { tier: 'illustrator', temperature: 0.4 }
    );
    if (Array.isArray(res.elements) && res.elements.length > elements.length) {
      elements = res.elements;
    }
  }

  return elements;
}
