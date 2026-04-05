import type { PageIndexConfig, PageIndexResult, PageData } from './types';
import type { LanguageModel } from 'ai';
import { loadConfig } from './config';
import { createModel, withUsageTracking, estimateCost } from './llm';
export type { UsageTotals } from './llm';
export { estimateCost } from './llm';
import { getPageTokens, getPdfNameFromFilename } from './pdf';
import { treeParser } from './pipeline/orchestration';
import { writeNodeId, addNodeText, removeStructureText } from './tree';
import { createCleanStructureForDescription } from './tree';
import { generateSummariesForStructure, generateDocDescription } from './pipeline/summaries';

export type { PageIndexConfig, PageIndexResult, StructureNode, PageData } from './types';
export { createModel } from './llm';
export { loadConfig } from './config';

export async function pageIndex(
  pdfBuffer: Buffer,
  filename: string,
  userOpt?: Partial<PageIndexConfig>
): Promise<PageIndexResult> {
  const opt = loadConfig(userOpt);
  const model = createModel(opt.model);
  return pageIndexMain(pdfBuffer, filename, model, opt);
}

export async function pageIndexMain(
  pdfBuffer: Buffer,
  filename: string,
  model: LanguageModel,
  opt: PageIndexConfig
): Promise<PageIndexResult> {
  const { result: indexResult, usage } = await withUsageTracking(async () => {
    const pageList = await getPageTokens(pdfBuffer);
    const structure = await treeParser(pageList, model, opt);

    if (opt.if_add_node_id === 'yes') writeNodeId(structure);
    if (opt.if_add_node_text === 'yes') addNodeText(structure, pageList);

    if (opt.if_add_node_summary === 'yes') {
      if (opt.if_add_node_text === 'no') addNodeText(structure, pageList);
      await generateSummariesForStructure(structure, model);
      if (opt.if_add_node_text === 'no') removeStructureText(structure);

      if (opt.if_add_doc_description === 'yes') {
        const cleanStructure = createCleanStructureForDescription(structure);
        const docDescription = await generateDocDescription(cleanStructure, model);
        return { doc_name: filename, doc_description: docDescription, structure } as PageIndexResult;
      }
    }

    return { doc_name: filename, structure } as PageIndexResult;
  });

  indexResult.usage = {
    inputTokens: usage.inputTokens,
    outputTokens: usage.outputTokens,
    estimatedCostUsd: estimateCost(opt.model, usage),
  };

  return indexResult;
}

export { mdToTree } from './pipeline/markdown';
