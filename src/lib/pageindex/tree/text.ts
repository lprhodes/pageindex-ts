import type { StructureNode, PageData } from '../types';

export function getTextOfPdfPages(pdfPages: PageData[], startPage: number, endPage: number): string {
  let text = '';
  for (let pageNum = startPage - 1; pageNum < endPage; pageNum++) {
    if (pageNum >= 0 && pageNum < pdfPages.length) {
      text += pdfPages[pageNum][0];
    }
  }
  return text;
}

export function getTextOfPdfPagesWithLabels(pdfPages: PageData[], startPage: number, endPage: number): string {
  let text = '';
  for (let pageNum = startPage - 1; pageNum < endPage; pageNum++) {
    if (pageNum >= 0 && pageNum < pdfPages.length) {
      text += `<physical_index_${pageNum + 1}>\n${pdfPages[pageNum][0]}\n<physical_index_${pageNum + 1}>\n`;
    }
  }
  return text;
}

export function addNodeText(node: StructureNode | StructureNode[], pdfPages: PageData[]): void {
  if (Array.isArray(node)) {
    for (const item of node) addNodeText(item, pdfPages);
    return;
  }
  node.text = getTextOfPdfPages(pdfPages, node.start_index, node.end_index);
  if (node.nodes) addNodeText(node.nodes, pdfPages);
}

export function addNodeTextWithLabels(node: StructureNode | StructureNode[], pdfPages: PageData[]): void {
  if (Array.isArray(node)) {
    for (const item of node) addNodeTextWithLabels(item, pdfPages);
    return;
  }
  node.text = getTextOfPdfPagesWithLabels(pdfPages, node.start_index, node.end_index);
  if (node.nodes) addNodeTextWithLabels(node.nodes, pdfPages);
}

export function createCleanStructureForDescription(structure: StructureNode | StructureNode[]): any {
  if (Array.isArray(structure)) {
    return structure.map(item => createCleanStructureForDescription(item));
  }
  const cleanNode: Record<string, any> = {};
  for (const key of ['title', 'node_id', 'summary', 'prefix_summary']) {
    if (key in structure) {
      cleanNode[key] = (structure as any)[key];
    }
  }
  if (structure.nodes && structure.nodes.length > 0) {
    cleanNode.nodes = createCleanStructureForDescription(structure.nodes);
  }
  return cleanNode;
}
