import type { StructureNode, PageIndexResult } from '../types';
import type { LanguageModel } from 'ai';
import { countTokens } from '../tokens';
import { writeNodeId, structureToList, formatStructure } from '../tree';
import { createCleanStructureForDescription } from '../tree';
import { llmCall } from '../llm';
import * as prompts from '../prompts/templates';
import { generateDocDescription } from './summaries';
import path from 'path';

function extractNodesFromMarkdown(markdownContent: string): { nodeList: Array<{ node_title: string; line_num: number }>; lines: string[] } {
  const headerPattern = /^(#{1,6})\s+(.+)$/;
  const codeBlockPattern = /^```/;
  const nodeList: Array<{ node_title: string; line_num: number }> = [];
  const lines = markdownContent.split('\n');
  let inCodeBlock = false;

  for (let lineNum = 0; lineNum < lines.length; lineNum++) {
    const stripped = lines[lineNum].trim();
    if (codeBlockPattern.test(stripped)) {
      inCodeBlock = !inCodeBlock;
      continue;
    }
    if (!stripped) continue;
    if (!inCodeBlock) {
      const match = stripped.match(headerPattern);
      if (match) {
        nodeList.push({ node_title: match[2].trim(), line_num: lineNum + 1 });
      }
    }
  }
  return { nodeList, lines };
}

interface ProcessedNode {
  title: string;
  line_num: number;
  level: number;
  text: string;
  text_token_count?: number;
}

function extractNodeTextContent(nodeList: Array<{ node_title: string; line_num: number }>, markdownLines: string[]): ProcessedNode[] {
  const allNodes: ProcessedNode[] = [];
  for (const node of nodeList) {
    const lineContent = markdownLines[node.line_num - 1];
    const headerMatch = lineContent.match(/^(#{1,6})/);
    if (!headerMatch) continue;
    allNodes.push({ title: node.node_title, line_num: node.line_num, level: headerMatch[1].length, text: '' });
  }

  for (let i = 0; i < allNodes.length; i++) {
    const startLine = allNodes[i].line_num - 1;
    const endLine = i + 1 < allNodes.length ? allNodes[i + 1].line_num - 1 : markdownLines.length;
    allNodes[i].text = markdownLines.slice(startLine, endLine).join('\n').trim();
  }
  return allNodes;
}

function updateNodeListWithTextTokenCount(nodeList: ProcessedNode[]): ProcessedNode[] {
  const result = [...nodeList];
  for (let i = result.length - 1; i >= 0; i--) {
    const currentLevel = result[i].level;
    let totalText = result[i].text || '';
    for (let j = i + 1; j < result.length; j++) {
      if (result[j].level <= currentLevel) break;
      if (result[j].text) totalText += '\n' + result[j].text;
    }
    result[i].text_token_count = countTokens(totalText);
  }
  return result;
}

function treeThinningForIndex(nodeList: ProcessedNode[], minNodeToken: number): ProcessedNode[] {
  const result = [...nodeList];
  const nodesToRemove = new Set<number>();

  for (let i = result.length - 1; i >= 0; i--) {
    if (nodesToRemove.has(i)) continue;
    const currentLevel = result[i].level;
    const totalTokens = result[i].text_token_count || 0;

    if (totalTokens < minNodeToken) {
      const childrenIndices: number[] = [];
      for (let j = i + 1; j < result.length; j++) {
        if (result[j].level <= currentLevel) break;
        childrenIndices.push(j);
      }

      const childrenTexts: string[] = [];
      for (const ci of childrenIndices.sort((a, b) => a - b)) {
        if (!nodesToRemove.has(ci) && result[ci].text?.trim()) {
          childrenTexts.push(result[ci].text);
        }
        nodesToRemove.add(ci);
      }

      if (childrenTexts.length > 0) {
        let mergedText = result[i].text || '';
        for (const ct of childrenTexts) {
          if (mergedText && !mergedText.endsWith('\n')) mergedText += '\n\n';
          mergedText += ct;
        }
        result[i].text = mergedText;
        result[i].text_token_count = countTokens(mergedText);
      }
    }
  }

  return result.filter((_, idx) => !nodesToRemove.has(idx));
}

function buildTreeFromNodes(nodeList: ProcessedNode[]): StructureNode[] {
  if (!nodeList.length) return [];
  const stack: Array<[StructureNode, number]> = [];
  const rootNodes: StructureNode[] = [];
  let nodeCounter = 1;

  for (const node of nodeList) {
    // Markdown nodes use line_num; start_index/end_index are placeholder values
    // that get stripped by formatStructure before output
    const treeNode: StructureNode = {
      title: node.title,
      start_index: 0,
      end_index: 0,
      node_id: String(nodeCounter).padStart(4, '0'),
      text: node.text,
      line_num: node.line_num,
      nodes: [],
    };
    nodeCounter++;

    while (stack.length > 0 && stack[stack.length - 1][1] >= node.level) {
      stack.pop();
    }

    if (!stack.length) {
      rootNodes.push(treeNode);
    } else {
      stack[stack.length - 1][0].nodes!.push(treeNode);
    }
    stack.push([treeNode, node.level]);
  }
  return rootNodes;
}

function cleanTreeForOutput(treeNodes: StructureNode[]): StructureNode[] {
  return treeNodes.map(node => {
    const cleaned: StructureNode = { title: node.title, node_id: node.node_id, text: node.text, line_num: node.line_num } as StructureNode;
    if (node.nodes && node.nodes.length > 0) {
      cleaned.nodes = cleanTreeForOutput(node.nodes);
    }
    return cleaned;
  });
}

async function getNodeSummary(node: StructureNode, summaryTokenThreshold: number, model: LanguageModel): Promise<string> {
  const numTokens = countTokens(node.text);
  if (numTokens < summaryTokenThreshold) return node.text || '';
  return llmCall(model, prompts.generateNodeSummaryPrompt(node.text || ''));
}

async function generateSummariesForStructureMd(
  structure: StructureNode[],
  summaryTokenThreshold: number,
  model: LanguageModel
): Promise<StructureNode[]> {
  const nodes = structureToList(structure);
  const summaries = await Promise.all(
    nodes.map(node => getNodeSummary(node, summaryTokenThreshold, model))
  );
  for (let i = 0; i < nodes.length; i++) {
    if (!nodes[i].nodes || nodes[i].nodes!.length === 0) {
      nodes[i].summary = summaries[i];
    } else {
      nodes[i].prefix_summary = summaries[i];
    }
  }
  return structure;
}

export async function mdToTree(
  markdownContent: string,
  filename: string,
  model: LanguageModel,
  options: {
    ifThinning?: boolean;
    minTokenThreshold?: number;
    ifAddNodeSummary?: string;
    summaryTokenThreshold?: number;
    ifAddDocDescription?: string;
    ifAddNodeText?: string;
    ifAddNodeId?: string;
  } = {}
): Promise<PageIndexResult> {
  const {
    ifThinning = false,
    minTokenThreshold = 5000,
    ifAddNodeSummary = 'no',
    summaryTokenThreshold = 200,
    ifAddDocDescription = 'no',
    ifAddNodeText = 'no',
    ifAddNodeId = 'yes',
  } = options;

  const { nodeList, lines } = extractNodesFromMarkdown(markdownContent);
  let nodesWithContent = extractNodeTextContent(nodeList, lines);

  if (ifThinning) {
    nodesWithContent = updateNodeListWithTextTokenCount(nodesWithContent);
    nodesWithContent = treeThinningForIndex(nodesWithContent, minTokenThreshold);
  }

  let treeStructure = buildTreeFromNodes(nodesWithContent);
  if (ifAddNodeId === 'yes') writeNodeId(treeStructure);

  const docName = filename.replace(/\.[^.]+$/, '');

  if (ifAddNodeSummary === 'yes') {
    treeStructure = formatStructure(treeStructure, ['title', 'node_id', 'summary', 'prefix_summary', 'text', 'line_num', 'nodes']) as StructureNode[];
    treeStructure = await generateSummariesForStructureMd(treeStructure, summaryTokenThreshold, model);

    if (ifAddNodeText === 'no') {
      treeStructure = formatStructure(treeStructure, ['title', 'node_id', 'summary', 'prefix_summary', 'line_num', 'nodes']) as StructureNode[];
    }

    if (ifAddDocDescription === 'yes') {
      const description = await generateDocDescription(treeStructure, model);
      return { doc_name: docName, doc_description: description, structure: treeStructure };
    }
  } else {
    const order = ifAddNodeText === 'yes'
      ? ['title', 'node_id', 'summary', 'prefix_summary', 'text', 'line_num', 'nodes']
      : ['title', 'node_id', 'summary', 'prefix_summary', 'line_num', 'nodes'];
    treeStructure = formatStructure(treeStructure, order) as StructureNode[];
  }

  return { doc_name: docName, structure: treeStructure };
}
