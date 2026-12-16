import { GoogleGenAI } from '@google/genai';
import type { ProjectSpec } from '../shared/types';
import type { DeclarativeWorldSpec } from '../shared/worldDsl';
import {
  callAgentJson,
  DSL_V2_RULES,
  sanitizeDeclarativeWorld,
} from './agents/shared';

export {
  getGenerationJob,
  resumeMultiStageGenerationJob,
  runMultiAgentOffice as generateMultiStageProject,
  startMultiStageGenerationJob,
  type GenerateProjectRequest,
} from './agents/orchestrator';
export { rechoreographProject } from './agents/choreographerAgent';
export { runVisualQaPass, type VisualQaPassResult } from './agents/visualQaAgent';

/**
 * Refines an existing declarative-dsl world visually based on natural language feedback.
 */
export async function refineDeclarativeWorldWithAi(params: {
  apiKey: string;
  project: ProjectSpec;
  instruction: string;
}): Promise<DeclarativeWorldSpec> {
  const { apiKey, project, instruction } = params;
  if (project.world.template !== 'declarative-dsl' || !project.world.declarative) {
    throw new Error(
      'O refinamento visual de cenário está disponível para projetos criados com o motor Declarative DSL.'
    );
  }

  const ai = new GoogleGenAI({ apiKey });
  const parsed = await callAgentJson<Record<string, unknown>>(
    ai,
    'IlustradorRefino',
    [
      'Você é o Ilustrador Vetorial Hand-Drawn do RabiscoLab.',
      `Projeto: "${project.meta.title}" (${project.meta.topic})`,
      `Instrução de ajuste visual do usuário: "${instruction}"`,
      DSL_V2_RULES,
      `Cenário atual (JSON DeclarativeWorldSpec):\n${JSON.stringify(project.world.declarative, null, 2)}`,
      'Mantenha os IDs de flows e targets já usados nas cenas sempre que possível, aplicando o pedido do usuário com precisão e riqueza visual.',
      'Retorne APENAS o JSON válido atualizado do DeclarativeWorldSpec.',
    ].join('\n\n'),
    { tier: 'architect', temperature: 0.32 }
  );

  const sanitized = sanitizeDeclarativeWorld({
    ...parsed,
    stateGroups: parsed.stateGroups ?? project.world.declarative.stateGroups,
    prefabs: parsed.prefabs ?? project.world.declarative.prefabs,
  });
  if (sanitized.elements.length < 3 && !sanitized.prefabs) {
    throw new Error('Cenário refinado veio vazio ou inválido.');
  }
  return sanitized;
}
