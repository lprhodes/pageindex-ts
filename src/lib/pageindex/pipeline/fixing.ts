import type { StructureNode, PageData, TitleCheckResult, FixResult } from '../types';
import type { LanguageModel } from 'ai';
import { llmCall } from '../llm';
import { extractJson } from '../json-utils';
import * as prompts from '../prompts/templates';
import { convertPhysicalIndexToInt } from './toc-processing';

function singleTocItemIndexFixer(
  sectionTitle: string,
  content: string,
  model: LanguageModel
): Promise<{ physicalIndex: number | null; verified: boolean }> {
  return llmCall(model, prompts.singleTocItemFixerPrompt(sectionTitle, content)).then(response => {
    const json = extractJson(response) as any;
    const physicalIndex = convertPhysicalIndexToInt(json.physical_index) as number | null;
    const verified = json.verified === 'yes';
    return { physicalIndex, verified };
  });
}

export async function fixIncorrectToc(
  tocWithPageNumber: StructureNode[],
  pageList: PageData[],
  incorrectResults: TitleCheckResult[],
  startIndex: number,
  model: LanguageModel
): Promise<{ toc: StructureNode[]; invalidResults: TitleCheckResult[] }> {
  const incorrectIndices = new Set(incorrectResults.map(r => r.list_index));
  const endIndex = pageList.length + startIndex - 1;

  const results = await Promise.allSettled(
    incorrectResults.map(async (incorrectItem): Promise<FixResult> => {
      const listIndex = incorrectItem.list_index;
      if (listIndex < 0 || listIndex >= tocWithPageNumber.length) {
        return { list_index: listIndex, title: incorrectItem.title, physical_index: null, is_valid: false };
      }

      // Find previous correct item
      let prevCorrect: number | null = null;
      for (let i = listIndex - 1; i >= 0; i--) {
        if (!incorrectIndices.has(i) && tocWithPageNumber[i]?.physical_index != null) {
          prevCorrect = tocWithPageNumber[i].physical_index!;
          break;
        }
      }
      if (prevCorrect == null) prevCorrect = startIndex - 1;

      // Find next correct item
      let nextCorrect: number | null = null;
      for (let i = listIndex + 1; i < tocWithPageNumber.length; i++) {
        if (!incorrectIndices.has(i) && tocWithPageNumber[i]?.physical_index != null) {
          nextCorrect = tocWithPageNumber[i].physical_index!;
          break;
        }
      }
      if (nextCorrect == null) nextCorrect = endIndex;

      const pageContents: string[] = [];
      for (let pageIndex = prevCorrect; pageIndex <= nextCorrect; pageIndex++) {
        const pageListIdx = pageIndex - startIndex;
        if (pageListIdx >= 0 && pageListIdx < pageList.length) {
          pageContents.push(
            `<physical_index_${pageIndex}>\n${pageList[pageListIdx][0]}\n<physical_index_${pageIndex}>\n\n`
          );
        }
      }

      const { physicalIndex, verified } = await singleTocItemIndexFixer(incorrectItem.title, pageContents.join(''), model);

      return {
        list_index: listIndex,
        title: incorrectItem.title,
        physical_index: physicalIndex,
        is_valid: verified,
      };
    })
  );

  const invalidResults: TitleCheckResult[] = [];
  for (const result of results) {
    if (result.status !== 'fulfilled') continue;
    const fix = result.value;
    if (fix.is_valid && fix.list_index >= 0 && fix.list_index < tocWithPageNumber.length) {
      tocWithPageNumber[fix.list_index].physical_index = fix.physical_index;
    } else {
      invalidResults.push({
        list_index: fix.list_index,
        title: fix.title,
        answer: 'no',
        page_number: fix.physical_index,
      });
    }
  }

  return { toc: tocWithPageNumber, invalidResults };
}

export async function fixIncorrectTocWithRetries(
  tocWithPageNumber: StructureNode[],
  pageList: PageData[],
  incorrectResults: TitleCheckResult[],
  startIndex: number,
  model: LanguageModel,
  maxAttempts = 3
): Promise<{ toc: StructureNode[]; invalidResults: TitleCheckResult[] }> {
  let currentToc = tocWithPageNumber;
  let currentIncorrect = incorrectResults;
  let fixAttempt = 0;
  const permanentlyFailed = new Set<number>();

  while (currentIncorrect.length > 0) {
    const toRetry = currentIncorrect.filter(r => !permanentlyFailed.has(r.list_index));
    if (toRetry.length === 0) break;

    const result = await fixIncorrectToc(currentToc, pageList, toRetry, startIndex, model);
    currentToc = result.toc;

    // Any entry that failed again on the same attempt gets marked as permanently failed
    for (const invalid of result.invalidResults) {
      permanentlyFailed.add(invalid.list_index);
    }

    currentIncorrect = result.invalidResults;
    fixAttempt++;
    if (fixAttempt >= maxAttempts) break;
  }

  return { toc: currentToc, invalidResults: currentIncorrect };
}
