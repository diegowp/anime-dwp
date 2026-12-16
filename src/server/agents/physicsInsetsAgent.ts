import { GoogleGenAI } from '@google/genai';
import type { SpatialBlueprint } from './layoutArchitectAgent';
import type { ScriptwriterOutput } from './scriptwriterAgent';
import { callAgentJson, DSL_V2_RULES } from './shared';

/**
 * Agent 5 — Engenheiro de Física, Fluxos & Lupas (Pós-Desenho!)
 * Responsabilidade única: receber os desenhos REAIS dos Agentes 3 e 4 já prontos e então:
 * 1) Criar cada zoomInset com anchorX/anchorY cravado nas coordenadas REAIS de um objeto desenhado!
 * 2) Criar curveFlows, setas de força e partículas usando TODOS os flowIds do blueprint.
 * 3) Definir targets nomeados alinhados às coordenadas reais dos elementos.
 */
export async function runPhysicsAndInsetsAgent(params: {
  ai: GoogleGenAI;
  topic: string;
  script: ScriptwriterOutput;
  blueprint: SpatialBlueprint;
  drawnElements: Record<string, unknown>[];
}): Promise<{
  elements: Record<string, unknown>[];
  targets: Record<string, unknown>;
}> {
  const { ai, topic, script, blueprint, drawnElements } = params;

  const res = await callAgentJson<{
    elements?: Record<string, unknown>[];
    targets?: Record<string, unknown>;
  }>(
    ai,
    'EngenheiroFisicaLupas',
    [
      'Você é o Agente 5 (Engenheiro de Física, Fluxos e Lupas) do escritório RabiscoLab.',
      'SUA FUNÇÃO ÚNICA: agora que os Agentes 3 e 4 JÁ DESENHARAM todas as peças com coordenadas reais, você adiciona:',
      '(a) As lupas didáticas ("zoomInset") ancoradas EXATAMENTE em cima de um elemento real desenhado;',
      '(b) Os fluxos curvos ("curveFlow"), setas de força ("arrow"), partículas ("particles") e rótulos curtos ("text");',
      '(c) O dicionário "targets" com as coordenadas reais dos pontos-chave para círculos de destaque.',
      `Tema: "${topic}"`,
      `Plano de cenas:\n${JSON.stringify(script.scenesPlan, null, 2)}`,
      `Blueprint (slots de lupa e flows obrigatórios):\n${JSON.stringify({ facingDirection: blueprint.facingDirection, zoomInsetSlots: blueprint.zoomInsetSlots, flows: blueprint.flows }, null, 2)}`,
      `ELEMENTOS JÁ DESENHADOS (use estas coordenadas REAIS para calcular anchorX/anchorY e targets!):\n${JSON.stringify(drawnElements)}`,
      DSL_V2_RULES,
      'REGRAS DE OURO:',
      '1. ANCORAGEM CIRÚRGICA DE LUPAS: para cada slot em "zoomInsetSlots", olhe o JSON dos ELEMENTOS JÁ DESENHADOS acima e escolha (anchorX, anchorY) EXATAMENTE SOBRE o elemento real correspondente (ex: se a lupa é "Grade Segura", ancore em cima de uma linha/barra real da grade; se é "Poleiro Natural", ancore em cima das coordenadas x,y de um galho/poleiro real desenhado; NUNCA no espaço vazio e NUNCA em cima de um texto!).',
      '2. CONTEÚDO RICO E CENTRALIZADO NA LUPA: cada zoomInset deve ter 5 a 12 elementos filhos desenhados em coordenadas absolutas dentro de (cx ± r*0.72, cy ± r*0.72), deixando respiro abaixo do título amarelo (y >= cy - r + 42) e acima da borda inferior (y <= cy + r - 28)!',
      '3. LIMPEZA DA CENA 1: TODO elemento criado por você ("arrow", "curveFlow", "text", "zoomInset", "particles") DEVE definir "visibleInScenes" explícito (SEM incluir "scene_01"!) para manter a Cena 1 limpa e bonita.',
      '4. ZERO FLUXOS ÓRFÃOS: TODO flowId listado em "blueprint.flows" DEVE ser usado por pelo menos 1 elemento animado seu (curveFlow, arrow, particles, etc.).',
      '5. NÃO SOBREPONHA BALÕES DE TEXTO sobre rosto, corpo, topete, olho ou bico de personagens/animais, nem encostando na borda das lupas! Coloque balões de texto ACIMA ou AO LADO do protagonista, e mantenha textos da camada "interior" bem centralizados dentro do cutawayZone.',
      '6. RÓTULOS CURTOS E COMPLETOS: escreva textos curtos (<=32 chars) claros e completos (ex: "Largura mín.: 80 cm", "Ar rápido ↑").',
      '7. Crie 3 a 5 "targets" em coordenadas reais dos elementos desenhados (para o Agente 6 criar círculos de destaque sincronizados à fala).',
      '8. LIMITE DE POLUIÇÃO VISUAL (CRÍTICO): em CADA cena podem aparecer no MÁXIMO 2 anotações textuais somadas (text + label de curveFlow/arrow + título de lupa). No máximo 1 lupa por cena, raio entre 95 e 120, com UM detalhe simples, grande e legível (5 a 8 peças bem contrastadas, sem manchas escuras indecifráveis), posicionada longe do Professor (canto inferior esquerdo), da base do objeto e das legendas. Título da lupa com no máximo 20 caracteres.',
      '9. NÃO crie rótulos soltos que não apontem para algo desenhado. Os objetos "prop_*" (capa, luz etc.) já foram desenhados pelo Agente 3 — apenas ancore lupas/setas neles quando fizer sentido; não redesenhe.',
      '10. FEEDBACK POR RESULTADO DA CENA (outcome): em cenas "fail" ou "partial", use setas/partículas de alerta ou falha APENAS nessas cenas (visibleInScenes explícito!). Em cenas "success", NÃO mostre setas de perigo/susto; prefira um elemento leve de calma/sucesso ou nenhuma anotação extra.',
      'Retorne JSON:',
      `{
  "elements": [ ... novos elementos de física, fluxos, setas, textos e zoomInsets ... ],
  "targets": {
    "alvo_1": { "label": "Nome curto", "cx": 560, "cy": 780, "rx": 90, "ry": 65, "labelX": 560, "labelY": 640, "color": "#FFF3B0" }
  }
}`,
    ].join('\n\n'),
    { tier: 'illustrator', temperature: 0.28 }
  );

  return {
    elements: Array.isArray(res.elements) ? res.elements : [],
    targets: res.targets && typeof res.targets === 'object' ? res.targets : {},
  };
}
