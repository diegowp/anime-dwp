import { GoogleGenAI } from '@google/genai';
import type { ScriptwriterOutput } from './scriptwriterAgent';
import { callAgentJson, DSL_V2_RULES } from './shared';

export interface SpatialBlueprint {
  facingDirection: 'right' | 'left' | 'front' | 'top';
  subjectSummary: string;
  subjectBounds: { minX: number; minY: number; maxX: number; maxY: number };
  /** Explicit spatial containment rules (e.g. "calopsita deve ficar 100% DENTRO do viveiro x=380..760") */
  containmentRules: string[];
  cutawayZone?: {
    centerX: number;
    centerY: number;
    rimColor?: string;
    points: [number, number][];
  } | null;
  /** Reserved circular zones for magnifying lenses (exact anchorX/Y will be snapped AFTER drawing!) */
  zoomInsetSlots: Array<{
    id: string;
    cx: number;
    cy: number;
    r: number;
    title: string;
    visibleInScenes: string[];
    anchorTargetDescription: string;
    concept: string;
  }>;
  /** Fixed anchor bounding boxes for each stateGroup so variants never jump across scenes */
  stateGroupSlots?: Record<string, {
    description: string;
    bounds: { minX: number; minY: number; maxX: number; maxY: number };
  }>;
  flows: Array<{ id: string; label: string }>;
}

/**
 * Agent 2 — Arquiteto Espacial
 * Responsabilidade única: definir bounding boxes, regras de contenção espacial, cutawayZone
 * estritamente contido e espaços livres para lupas — antes de qualquer traço ser desenhado.
 */
export async function runLayoutArchitectAgent(params: {
  ai: GoogleGenAI;
  topic: string;
  script: ScriptwriterOutput;
}): Promise<SpatialBlueprint> {
  const { ai, topic, script } = params;

  return callAgentJson<SpatialBlueprint>(
    ai,
    'ArquitetoEspacial',
    [
      'Você é o Agente 2 (Arquiteto Espacial) do escritório RabiscoLab.',
      'SUA FUNÇÃO ÚNICA: planejar proporções, bounding boxes, regras de contenção espacial e espaços livres no canvas 1080x1920 para que os Ilustradores desenhem sem sobreposições nem peças fora do lugar.',
      `Tema: "${topic}"`,
      `Conceito visual: ${script.visualConcept}`,
      script.stateGroups && Object.keys(script.stateGroups).length > 0
        ? `Grupos de estado mutáveis (defina uma caixa âncora fixa para cada grupo em "stateGroupSlots"): ${JSON.stringify(script.stateGroups)}`
        : '',
      `Plano de cenas:\n${JSON.stringify(script.scenesPlan, null, 2)}`,
      DSL_V2_RULES,
      'REGRAS CRÍTICAS DE ARQUITETURA:',
      '1. Objeto principal bem proporcionado dentro de x=220..920, y=410..1180 (deixando o canto inferior esquerdo x<310, y>1210 livre para o Professor!).',
      '2. CONTENÇÃO ESPACIAL EXPLÍCITA ("containmentRules"): se houver um animal/objeto dentro de um recipiente (ex: calopsita dentro do viveiro, água dentro da caixa, coração no tórax), escreva regras numéricas exatas garantindo que o objeto interno fique 100% DENTRO das bordas do recipiente (NUNCA atravessando grades ou paredes)!',
      '3. CUTAWAY SEGURO: se houver cutawayZone, o polígono DEVE ficar ESTRITAMENTE DENTRO da área interna (45% a 68% do objeto). Bordas externas, cabeça, bico, telhado ou moldura DEVEM continuar visíveis ao redor do corte.',
      '4. SLOTS DE LUPAS ("zoomInsetSlots"): reserve posições livres (ex: cx≈720, cy≈1090, r=130) para cada lupa pedida no roteiro, sem sobrepor o Professor nem legendas (y<=1260). NÃO precisa chutar anchorX/anchorY agora — o Agente 5 fará a ancoragem exata depois que os desenhos existirem!',
      '5b. LIMITES DAS LUPAS: no MÁXIMO 1 lupa por cena, raio entre 95 e 120, posicionada onde NÃO cubra a base do objeto, o Professor (canto inferior esquerdo) nem as legendas (y>1260).',
      '5c. CUTAWAY TIPO "JANELA": o cutawayZone é uma janela retangular ARREDONDADA que cobre no máximo 55% da largura e 55% da altura do objeto; as barras/bordas externas continuam visíveis ao redor e ficam fantasmas (translúcidas) sobre a janela. Nunca cubra o objeto inteiro com um painel opaco.',
      '5d. ESCALA DO INTERIOR: se há animal/personagem dentro do objeto, ele deve aparecer no cutaway com a MESMA escala, cores e posição aproximada que no exterior (sem miniaturas soltas em espaço vazio). Descreva isso em "containmentRules".',
      '5. Defina "flows" apenas para animações realmente úteis nas cenas (2 a 4 fluxos claros).',
      'Retorne JSON:',
      `{
  "facingDirection": "right",
  "subjectSummary": "Mapa claro das partes principais e suas coordenadas exatas",
  "subjectBounds": { "minX": 260, "minY": 480, "maxX": 880, "maxY": 1160 },
  "containmentRules": [
    "Objeto secundário fica estritamente dentro de x=380..760, y=580..1040 sem cruzar as barras externas."
  ],
  "cutawayZone": { "centerX": 570, "centerY": 820, "rimColor": "#E5D3B3", "points": [[370,560],[770,560],[770,1040],[370,1040]] },
  "zoomInsetSlots": [
    {
      "id": "inset_1",
      "cx": 725,
      "cy": 1095,
      "r": 130,
      "title": "Nome curto da lupa",
      "visibleInScenes": ["scene_02"],
      "anchorTargetDescription": "Qual peça real do desenho esta lupa deve apontar (ex: barra vertical direita da grade)",
      "concept": "O que desenhar em detalhe dentro do círculo da lupa"
    }
  ],
  "flows": [ { "id": "fluxo_1", "label": "Nome curto" } ],
  "stateGroupSlots": {}
}`,
    ].join('\n\n'),
    { tier: 'architect', temperature: 0.22 }
  );
}
