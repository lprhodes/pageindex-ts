import type { StructureNode, PageData, TitleCheckResult } from '../types';
import type { LanguageModel } from 'ai';
import { llmCall } from '../llm';
import { extractJson } from '../json-utils';
import * as prompts from '../prompts/templates';

/** Single combined LLM call: checks both "appears on page" and "starts at beginning" */
async function checkTitleAppearanceAndStart(
  title: string,
  pageText: string,
  model: LanguageModel
): Promise<{ answer: string; start_begin: string }> {
  const response = await llmCall(model, prompts.checkTitleAppearanceAndStartPrompt(title, pageText));
  const json = extractJson(response) as any;
  return { answer: json.answer || 'no', start_begin: json.start_begin || 'no' };
}

export async function checkTitleAppearance(
  item: StructureNode,
  pageList: PageData[],
  startIndex: number,
  model: LanguageModel
): Promise<TitleCheckResult> {
  const title = item.title;
  if (!item.physical_index) {
    return { list_index: item.list_index ?? 0, answer: 'no', title, page_number: null };
  }

  const pageNumber = item.physical_index;
  const pageText = pageList[pageNumber - startIndex][0];
  const { answer } = await checkTitleAppearanceAndStart(title, pageText, model);
  return { list_index: item.list_index ?? 0, answer: answer as 'yes' | 'no', title, page_number: pageNumber };
}

export async function checkTitleAppearanceInStartConcurrent(
  structure: StructureNode[],
  pageList: PageData[],
  model: LanguageModel
): Promise<StructureNode[]> {
  for (const item of structure) {
    if (item.physical_index == null) {
      item.appear_start = 'no';
    }
  }

  const validItems = structure.filter(item => item.physical_index != null);
  const results = await Promise.allSettled(
    validItems.map(item => {
      const pageText = pageList[item.physical_index! - 1][0];
      return checkTitleAppearanceAndStart(item.title, pageText, model);
    })
  );

  for (let i = 0; i < validItems.length; i++) {
    const result = results[i];
    validItems[i].appear_start = result.status === 'fulfilled' ? result.value.start_begin : 'no';
  }

  return structure;
}

export async function verifyToc(
  pageList: PageData[],
  listResult: StructureNode[],
  startIndex: number,
  model: LanguageModel,
  n?: number
): Promise<{ accuracy: number; incorrectResults: TitleCheckResult[] }> {
  // Find last non-null physical_index
  let lastPhysicalIndex: number | null = null;
  for (let i = listResult.length - 1; i >= 0; i--) {
    if (listResult[i].physical_index != null) {
      lastPhysicalIndex = listResult[i].physical_index!;
      break;
    }
  }

  if (lastPhysicalIndex == null || lastPhysicalIndex < pageList.length / 2) {
    return { accuracy: 0, incorrectResults: [] };
  }

  let sampleIndices: number[];
  if (n == null) {
    sampleIndices = Array.from({ length: listResult.length }, (_, i) => i);
  } else {
    const count = Math.min(n, listResult.length);
    sampleIndices = [];
    const available = Array.from({ length: listResult.length }, (_, i) => i);
    for (let i = 0; i < count; i++) {
      const idx = Math.floor(Math.random() * available.length);
      sampleIndices.push(available[idx]);
      available.splice(idx, 1);
    }
  }

  const indexedSampleList = sampleIndices
    .filter(idx => listResult[idx].physical_index != null)
    .map(idx => ({ ...listResult[idx], list_index: idx }));

  const results = await Promise.all(
    indexedSampleList.map(item => checkTitleAppearance(item, pageList, startIndex, model))
  );

  let correctCount = 0;
  const incorrectResults: TitleCheckResult[] = [];
  for (const result of results) {
    if (result.answer === 'yes') correctCount++;
    else incorrectResults.push(result);
  }

  const accuracy = results.length > 0 ? correctCount / results.length : 0;
  return { accuracy, incorrectResults };
}
