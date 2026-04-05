import type { StructureNode } from '../types';
import type { LanguageModel } from 'ai';
import { llmCall, llmCallWithFinishReason } from '../llm';
import { extractJson, getJsonContent } from '../json-utils';
import * as prompts from '../prompts/templates';

async function checkIfTocTransformationIsComplete(
  content: string,
  toc: string,
  model: LanguageModel
): Promise<string> {
  const response = await llmCall(model, prompts.tocTransformationCompletenessPrompt(content, toc));
  const json = extractJson(response);
  return (json as any).completed || 'no';
}

export async function extractTocContent(content: string, model: LanguageModel): Promise<string> {
  let { text: response, finishReason } = await llmCallWithFinishReason(
    model,
    prompts.extractTocContentPrompt(content)
  );

  let ifComplete = await checkIfTocTransformationIsComplete(content, response, model);
  if (ifComplete === 'yes' && finishReason === 'finished') return response;

  let chatHistory: Array<{ role: 'user' | 'assistant'; content: string }> = [
    { role: 'user', content: prompts.extractTocContentPrompt(content) },
    { role: 'assistant', content: response },
  ];

  let result = await llmCallWithFinishReason(model, prompts.tocContinuationPrompt, chatHistory);
  response = response + result.text;
  finishReason = result.finishReason;
  ifComplete = await checkIfTocTransformationIsComplete(content, response, model);

  let attempt = 0;
  const maxAttempts = 5;
  while (!(ifComplete === 'yes' && finishReason === 'finished')) {
    attempt++;
    if (attempt > maxAttempts) throw new Error('Failed to complete table of contents after maximum retries');

    chatHistory = [
      { role: 'user', content: prompts.tocContinuationPrompt },
      { role: 'assistant', content: response },
    ];
    result = await llmCallWithFinishReason(model, prompts.tocContinuationPrompt, chatHistory);
    response = response + result.text;
    finishReason = result.finishReason;
    ifComplete = await checkIfTocTransformationIsComplete(content, response, model);
  }
  return response;
}

function convertPageToInt(data: StructureNode[]): StructureNode[] {
  for (const item of data) {
    if (item.page !== undefined && typeof item.page === 'string') {
      const parsed = parseInt(item.page, 10);
      if (!isNaN(parsed)) item.page = parsed;
    }
  }
  return data;
}

export async function tocTransformer(tocContent: string, model: LanguageModel): Promise<StructureNode[]> {
  let { text: lastComplete, finishReason } = await llmCallWithFinishReason(
    model,
    prompts.tocTransformerPrompt(tocContent)
  );

  let ifComplete = await checkIfTocTransformationIsComplete(tocContent, lastComplete, model);
  if (ifComplete === 'yes' && finishReason === 'finished') {
    const parsed = extractJson(lastComplete) as any;
    return convertPageToInt(parsed.table_of_contents || parsed);
  }

  lastComplete = getJsonContent(lastComplete);
  while (!(ifComplete === 'yes' && finishReason === 'finished')) {
    const position = lastComplete.lastIndexOf('}');
    if (position !== -1) {
      lastComplete = lastComplete.substring(0, position + 2);
    }
    const result = await llmCallWithFinishReason(
      model,
      prompts.tocTransformerContinuationPrompt(tocContent, lastComplete)
    );
    let newComplete = result.text;
    finishReason = result.finishReason;

    if (newComplete.startsWith('```json')) {
      newComplete = getJsonContent(newComplete);
      lastComplete = lastComplete + newComplete;
    }
    ifComplete = await checkIfTocTransformationIsComplete(tocContent, lastComplete, model);
  }

  const parsed = JSON.parse(lastComplete);
  return convertPageToInt(parsed.table_of_contents || parsed);
}

export async function tocIndexExtractor(
  toc: StructureNode[],
  content: string,
  model: LanguageModel
): Promise<StructureNode[]> {
  const response = await llmCall(model, prompts.tocIndexExtractorPrompt(JSON.stringify(toc), content));
  return extractJson(response) as StructureNode[];
}
