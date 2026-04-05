import type { StructureNode, PageData } from '../types';
import type { LanguageModel } from 'ai';
import { llmCall, llmCallWithFinishReason } from '../llm';
import { extractJson } from '../json-utils';
import { countTokens } from '../tokens';
import * as prompts from '../prompts/templates';
import { tocTransformer, tocIndexExtractor } from './toc-extraction';
import { extractMatchingPagePairs, calculatePageOffset, addPageOffsetToTocJson } from './page-offset';
import { pageListToGroupText } from './page-grouping';

export function convertPhysicalIndexToInt(data: StructureNode[] | string): any {
  if (typeof data === 'string') {
    if (data.startsWith('<physical_index_')) {
      return parseInt(data.split('_').pop()!.replace('>', '').trim(), 10) || null;
    }
    if (data.startsWith('physical_index_')) {
      return parseInt(data.split('_').pop()!.trim(), 10) || null;
    }
    return null;
  }
  if (Array.isArray(data)) {
    for (const item of data) {
      if (item.physical_index && typeof item.physical_index === 'string') {
        const str = item.physical_index as unknown as string;
        if (str.startsWith('<physical_index_') || str.startsWith('physical_index_')) {
          item.physical_index = parseInt(str.split('_').pop()!.replace('>', '').trim(), 10) || null;
        }
      }
    }
  }
  return data;
}

export function validateAndTruncatePhysicalIndices(
  tocWithPageNumber: StructureNode[],
  pageListLength: number,
  startIndex = 1
): StructureNode[] {
  if (!tocWithPageNumber) return tocWithPageNumber;
  const maxAllowedPage = pageListLength + startIndex - 1;
  for (const item of tocWithPageNumber) {
    if (item.physical_index != null && item.physical_index > maxAllowedPage) {
      item.physical_index = null;
    }
  }
  return tocWithPageNumber;
}

function removePageNumber(data: any): any {
  if (Array.isArray(data)) {
    for (const item of data) removePageNumber(item);
  } else if (data && typeof data === 'object') {
    delete data.page_number;
    if (data.nodes) removePageNumber(data.nodes);
  }
  return data;
}

async function addPageNumberToToc(
  part: string,
  structure: StructureNode[],
  model: LanguageModel
): Promise<StructureNode[]> {
  const response = await llmCall(
    model,
    prompts.addPageNumberToTocPrompt(part, JSON.stringify(structure, null, 2))
  );
  const result = extractJson(response) as StructureNode[];
  for (const item of result) {
    delete item.start;
  }
  return result;
}

async function generateTocInit(part: string, model: LanguageModel): Promise<StructureNode[]> {
  const { text: response, finishReason } = await llmCallWithFinishReason(
    model,
    prompts.generateTocInitPrompt(part)
  );
  if (finishReason === 'finished') return extractJson(response) as StructureNode[];
  throw new Error(`finish reason: ${finishReason}`);
}

async function generateTocContinue(
  tocContent: StructureNode[],
  part: string,
  model: LanguageModel
): Promise<StructureNode[]> {
  const { text: response, finishReason } = await llmCallWithFinishReason(
    model,
    prompts.generateTocContinuePrompt(part, JSON.stringify(tocContent, null, 2))
  );
  if (finishReason === 'finished') return extractJson(response) as StructureNode[];
  throw new Error(`finish reason: ${finishReason}`);
}

export async function processNoToc(
  pageList: PageData[],
  startIndex: number,
  model: LanguageModel
): Promise<StructureNode[]> {
  const pageContents: string[] = [];
  const tokenLengths: number[] = [];

  for (let pageIndex = startIndex; pageIndex < startIndex + pageList.length; pageIndex++) {
    const pageText = `<physical_index_${pageIndex}>\n${pageList[pageIndex - startIndex][0]}\n<physical_index_${pageIndex}>\n\n`;
    pageContents.push(pageText);
    tokenLengths.push(countTokens(pageText));
  }

  const groupTexts = pageListToGroupText(pageContents, tokenLengths);
  let tocWithPageNumber = await generateTocInit(groupTexts[0], model);

  for (let i = 1; i < groupTexts.length; i++) {
    const additional = await generateTocContinue(tocWithPageNumber, groupTexts[i], model);
    tocWithPageNumber.push(...additional);
  }

  return convertPhysicalIndexToInt(tocWithPageNumber);
}

export async function processTocNoPageNumbers(
  tocContent: string,
  tocPageList: number[],
  pageList: PageData[],
  startIndex: number,
  model: LanguageModel
): Promise<StructureNode[]> {
  const pageContents: string[] = [];
  const tokenLengths: number[] = [];
  const transformedToc = await tocTransformer(tocContent, model);

  for (let pageIndex = startIndex; pageIndex < startIndex + pageList.length; pageIndex++) {
    const pageText = `<physical_index_${pageIndex}>\n${pageList[pageIndex - startIndex][0]}\n<physical_index_${pageIndex}>\n\n`;
    pageContents.push(pageText);
    tokenLengths.push(countTokens(pageText));
  }

  const groupTexts = pageListToGroupText(pageContents, tokenLengths);
  let tocWithPageNumber = structuredClone(transformedToc);

  for (const groupText of groupTexts) {
    tocWithPageNumber = await addPageNumberToToc(groupText, tocWithPageNumber, model);
  }

  return convertPhysicalIndexToInt(tocWithPageNumber);
}

async function processNonePageNumbers(
  tocItems: StructureNode[],
  pageList: PageData[],
  startIndex: number,
  model: LanguageModel
): Promise<StructureNode[]> {
  // Collect all items missing a physical_index with their search ranges
  const missing: Array<{ idx: number; prevPhysicalIndex: number; nextPhysicalIndex: number }> = [];
  for (let i = 0; i < tocItems.length; i++) {
    if (!('physical_index' in tocItems[i]) || tocItems[i].physical_index == null) {
      let prevPhysicalIndex = 0;
      for (let j = i - 1; j >= 0; j--) {
        if (tocItems[j].physical_index != null) {
          prevPhysicalIndex = tocItems[j].physical_index!;
          break;
        }
      }
      let nextPhysicalIndex = -1;
      for (let j = i + 1; j < tocItems.length; j++) {
        if (tocItems[j].physical_index != null) {
          nextPhysicalIndex = tocItems[j].physical_index!;
          break;
        }
      }
      missing.push({ idx: i, prevPhysicalIndex, nextPhysicalIndex });
    }
  }

  // Resolve all missing indices in parallel
  await Promise.all(missing.map(async ({ idx, prevPhysicalIndex, nextPhysicalIndex }) => {
    const pageContents: string[] = [];
    for (let pageIndex = prevPhysicalIndex; pageIndex <= nextPhysicalIndex; pageIndex++) {
      const listIndex = pageIndex - startIndex;
      if (listIndex >= 0 && listIndex < pageList.length) {
        pageContents.push(
          `<physical_index_${pageIndex}>\n${pageList[listIndex][0]}\n<physical_index_${pageIndex}>\n\n`
        );
      }
    }

    const itemCopy = { ...tocItems[idx] };
    delete itemCopy.page;
    const result = await addPageNumberToToc(pageContents.join(''), [itemCopy], model);
    if (
      result[0]?.physical_index &&
      typeof result[0].physical_index === 'string' &&
      (result[0].physical_index as string).startsWith('<physical_index')
    ) {
      tocItems[idx].physical_index = parseInt(
        (result[0].physical_index as unknown as string).split('_').pop()!.replace('>', '').trim(),
        10
      );
      delete tocItems[idx].page;
    }
  }));

  return tocItems;
}

export async function processTocWithPageNumbers(
  tocContent: string,
  tocPageList: number[],
  pageList: PageData[],
  tocCheckPageNum: number,
  model: LanguageModel
): Promise<StructureNode[]> {
  const tocWithPageNumber = await tocTransformer(tocContent, model);
  const tocNoPageNumber = removePageNumber(structuredClone(tocWithPageNumber));

  const startPageIndex = tocPageList[tocPageList.length - 1] + 1;
  let mainContent = '';
  for (let pageIndex = startPageIndex; pageIndex < Math.min(startPageIndex + tocCheckPageNum, pageList.length); pageIndex++) {
    mainContent += `<physical_index_${pageIndex + 1}>\n${pageList[pageIndex][0]}\n<physical_index_${pageIndex + 1}>\n\n`;
  }

  let tocWithPhysicalIndex = await tocIndexExtractor(tocNoPageNumber, mainContent, model);
  tocWithPhysicalIndex = convertPhysicalIndexToInt(tocWithPhysicalIndex);

  const matchingPairs = extractMatchingPagePairs(tocWithPageNumber, tocWithPhysicalIndex, startPageIndex);
  const offset = calculatePageOffset(matchingPairs);

  if (offset == null) {
    // Fallback - can't determine offset
    return tocWithPageNumber;
  }

  const result = addPageOffsetToTocJson(tocWithPageNumber, offset);
  return processNonePageNumbers(result, pageList, 1, model);
}
