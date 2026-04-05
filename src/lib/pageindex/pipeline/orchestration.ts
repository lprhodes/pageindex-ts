import type { StructureNode, PageData, PageIndexConfig } from '../types';
import type { LanguageModel } from 'ai';
import { checkToc } from './toc-detection';
import { processNoToc, processTocNoPageNumbers, processTocWithPageNumbers, validateAndTruncatePhysicalIndices } from './toc-processing';
import { verifyToc, checkTitleAppearanceInStartConcurrent } from './verification';
import { fixIncorrectTocWithRetries } from './fixing';
import { postProcessing } from '../tree';
import { addPrefaceIfNeeded } from '../tree';

export async function metaProcessor(
  pageList: PageData[],
  model: LanguageModel,
  opt: PageIndexConfig,
  options: {
    mode: string;
    tocContent?: string | null;
    tocPageList?: number[];
    startIndex?: number;
  }
): Promise<StructureNode[]> {
  const { mode, tocContent, tocPageList, startIndex = 1 } = options;

  let tocWithPageNumber: StructureNode[];

  if (mode === 'process_toc_with_page_numbers') {
    tocWithPageNumber = await processTocWithPageNumbers(
      tocContent!, tocPageList!, pageList, opt.toc_check_page_num, model
    );
  } else if (mode === 'process_toc_no_page_numbers') {
    tocWithPageNumber = await processTocNoPageNumbers(
      tocContent!, tocPageList!, pageList, startIndex, model
    );
  } else {
    tocWithPageNumber = await processNoToc(pageList, startIndex, model);
  }

  tocWithPageNumber = tocWithPageNumber.filter(item => item.physical_index != null);
  tocWithPageNumber = validateAndTruncatePhysicalIndices(tocWithPageNumber, pageList.length, startIndex);

  const { accuracy, incorrectResults } = await verifyToc(pageList, tocWithPageNumber, startIndex, model);

  if (accuracy === 1.0 && incorrectResults.length === 0) return tocWithPageNumber;

  if (accuracy > 0.6 && incorrectResults.length > 0) {
    const fixed = await fixIncorrectTocWithRetries(tocWithPageNumber, pageList, incorrectResults, startIndex, model);
    return fixed.toc;
  }

  // Fallback to simpler modes
  if (mode === 'process_toc_with_page_numbers') {
    return metaProcessor(pageList, model, opt, {
      mode: 'process_toc_no_page_numbers', tocContent, tocPageList, startIndex,
    });
  }
  if (mode === 'process_toc_no_page_numbers') {
    return metaProcessor(pageList, model, opt, { mode: 'process_no_toc', startIndex });
  }
  throw new Error('Processing failed');
}

export async function processLargeNodeRecursively(
  node: StructureNode,
  pageList: PageData[],
  model: LanguageModel,
  opt: PageIndexConfig
): Promise<StructureNode> {
  const nodePageList = pageList.slice(node.start_index - 1, node.end_index);
  const tokenNum = nodePageList.reduce((sum, page) => sum + page[1], 0);

  if (
    node.end_index - node.start_index > opt.max_page_num_each_node &&
    tokenNum >= opt.max_token_num_each_node
  ) {
    let nodeTocTree = await metaProcessor(nodePageList, model, opt, {
      mode: 'process_no_toc',
      startIndex: node.start_index,
    });

    nodeTocTree = await checkTitleAppearanceInStartConcurrent(nodeTocTree, pageList, model);
    const validItems = nodeTocTree.filter(item => item.physical_index != null);

    if (validItems.length > 0 && node.title.trim() === validItems[0].title.trim()) {
      node.nodes = postProcessing(validItems.slice(1), node.end_index);
      node.end_index = validItems.length > 1 ? validItems[1].start_index : node.end_index;
    } else {
      node.nodes = postProcessing(validItems, node.end_index);
      node.end_index = validItems.length > 0 ? validItems[0].start_index : node.end_index;
    }
  }

  if (node.nodes && node.nodes.length > 0) {
    await Promise.all(
      node.nodes.map(child => processLargeNodeRecursively(child, pageList, model, opt))
    );
  }

  return node;
}

export async function treeParser(
  pageList: PageData[],
  model: LanguageModel,
  opt: PageIndexConfig
): Promise<StructureNode[]> {
  const checkTocResult = await checkToc(pageList, model, opt.toc_check_page_num);

  let tocWithPageNumber: StructureNode[];
  if (checkTocResult.toc_content?.trim() && checkTocResult.page_index_given_in_toc === 'yes') {
    tocWithPageNumber = await metaProcessor(pageList, model, opt, {
      mode: 'process_toc_with_page_numbers',
      startIndex: 1,
      tocContent: checkTocResult.toc_content,
      tocPageList: checkTocResult.toc_page_list,
    });
  } else if (checkTocResult.toc_content?.trim()) {
    tocWithPageNumber = await metaProcessor(pageList, model, opt, {
      mode: 'process_toc_no_page_numbers',
      startIndex: 1,
      tocContent: checkTocResult.toc_content,
      tocPageList: checkTocResult.toc_page_list,
    });
  } else {
    tocWithPageNumber = await metaProcessor(pageList, model, opt, {
      mode: 'process_no_toc',
      startIndex: 1,
    });
  }

  const withPreface = addPrefaceIfNeeded(tocWithPageNumber);
  const withAppearStart = await checkTitleAppearanceInStartConcurrent(withPreface, pageList, model);
  const validItems = withAppearStart.filter(item => item.physical_index != null);
  const tocTree = postProcessing(validItems, pageList.length);

  await Promise.all(
    tocTree.map(node => processLargeNodeRecursively(node, pageList, model, opt))
  );

  return tocTree;
}
