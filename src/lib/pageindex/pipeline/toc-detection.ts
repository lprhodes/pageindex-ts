import type { PageData, TocCheckResult } from '../types';
import type { LanguageModel } from 'ai';
import { llmCall } from '../llm';
import { extractJson } from '../json-utils';
import * as prompts from '../prompts/templates';

export function tocDetectorSinglePage(content: string, model: LanguageModel): Promise<string> {
  return llmCall(model, prompts.tocDetectorPrompt(content)).then(response => {
    const json = extractJson(response);
    return (json as any).toc_detected || 'no';
  });
}

export async function findTocPages(
  startPageIndex: number,
  pageList: PageData[],
  model: LanguageModel,
  tocCheckPageNum: number
): Promise<number[]> {
  // Fire all detection calls in parallel up to tocCheckPageNum
  const endIndex = Math.min(pageList.length, tocCheckPageNum);
  const pagesToCheck = Array.from(
    { length: endIndex - startPageIndex },
    (_, i) => startPageIndex + i
  );

  const results = await Promise.all(
    pagesToCheck.map(i => tocDetectorSinglePage(pageList[i][0], model))
  );

  // Find the first contiguous run of "yes" results
  const tocPageList: number[] = [];
  let foundYes = false;
  for (let i = 0; i < results.length; i++) {
    if (results[i] === 'yes') {
      tocPageList.push(pagesToCheck[i]);
      foundYes = true;
    } else if (foundYes) {
      break;
    }
  }
  return tocPageList;
}

export function detectPageIndex(tocContent: string, model: LanguageModel): Promise<string> {
  return llmCall(model, prompts.detectPageIndexPrompt(tocContent)).then(response => {
    const json = extractJson(response);
    return (json as any).page_index_given_in_toc || 'no';
  });
}

function transformDotsToColon(text: string): string {
  let result = text.replace(/\.{5,}/g, ': ');
  result = result.replace(/(?:\. ){5,}\.?/g, ': ');
  return result;
}

export async function tocExtractor(
  pageList: PageData[],
  tocPageList: number[],
  model: LanguageModel
): Promise<{ toc_content: string; page_index_given_in_toc: string }> {
  let tocContent = '';
  for (const pageIndex of tocPageList) {
    tocContent += pageList[pageIndex][0];
  }
  tocContent = transformDotsToColon(tocContent);
  const hasPageIndex = await detectPageIndex(tocContent, model);
  return { toc_content: tocContent, page_index_given_in_toc: hasPageIndex };
}

export async function checkToc(
  pageList: PageData[],
  model: LanguageModel,
  tocCheckPageNum: number
): Promise<TocCheckResult> {
  const tocPageList = await findTocPages(0, pageList, model, tocCheckPageNum);

  if (tocPageList.length === 0) {
    return { toc_content: null, toc_page_list: [], page_index_given_in_toc: 'no' };
  }

  const tocJson = await tocExtractor(pageList, tocPageList, model);
  if (tocJson.page_index_given_in_toc === 'yes') {
    return {
      toc_content: tocJson.toc_content,
      toc_page_list: tocPageList,
      page_index_given_in_toc: 'yes',
    };
  }

  // Look for additional TOC sections with page indices
  let currentStartIndex = tocPageList[tocPageList.length - 1] + 1;
  while (
    tocJson.page_index_given_in_toc === 'no' &&
    currentStartIndex < pageList.length &&
    currentStartIndex < tocCheckPageNum
  ) {
    const additionalTocPages = await findTocPages(currentStartIndex, pageList, model, tocCheckPageNum);
    if (additionalTocPages.length === 0) break;

    const additionalTocJson = await tocExtractor(pageList, additionalTocPages, model);
    if (additionalTocJson.page_index_given_in_toc === 'yes') {
      return {
        toc_content: additionalTocJson.toc_content,
        toc_page_list: additionalTocPages,
        page_index_given_in_toc: 'yes',
      };
    }
    currentStartIndex = additionalTocPages[additionalTocPages.length - 1] + 1;
  }

  return {
    toc_content: tocJson.toc_content,
    toc_page_list: tocPageList,
    page_index_given_in_toc: 'no',
  };
}
