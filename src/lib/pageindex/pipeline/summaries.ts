import type { StructureNode } from '../types';
import type { LanguageModel } from 'ai';
import { llmCall } from '../llm';
import * as prompts from '../prompts/templates';
import { structureToList } from '../tree';
import { countTokens } from '../tokens';

const SUMMARY_TOKEN_THRESHOLD = 200;

export async function generateNodeSummary(node: StructureNode, model: LanguageModel): Promise<string> {
  const text = node.text || '';
  if (countTokens(text) < SUMMARY_TOKEN_THRESHOLD) return text;
  return llmCall(model, prompts.generateNodeSummaryPrompt(text));
}

export async function generateSummariesForStructure(
  structure: StructureNode[],
  model: LanguageModel
): Promise<StructureNode[]> {
  const nodes = structureToList(structure);
  const summaries = await Promise.all(nodes.map(node => generateNodeSummary(node, model)));
  for (let i = 0; i < nodes.length; i++) {
    nodes[i].summary = summaries[i];
  }
  return structure;
}

/** Generates a one-sentence document description from the structure. */
export function generateDocDescription(structure: any, model: LanguageModel): Promise<string> {
  return llmCall(model, prompts.generateDocDescriptionPrompt(JSON.stringify(structure)));
}
