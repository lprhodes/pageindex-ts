import type { StructureNode } from '../../lib/pageindex/types';
import type { TreeCompareResult } from '../types';

/** Flatten a tree into a list of all nodes */
function flattenNodes(nodes: StructureNode[]): StructureNode[] {
  const result: StructureNode[] = [];
  for (const node of nodes) {
    result.push(node);
    if (node.nodes) result.push(...flattenNodes(node.nodes));
  }
  return result;
}

/** Get maximum depth of tree */
function maxDepth(nodes: StructureNode[], depth = 1): number {
  let max = depth;
  for (const node of nodes) {
    if (node.nodes && node.nodes.length > 0) {
      max = Math.max(max, maxDepth(node.nodes, depth + 1));
    }
  }
  return max;
}

/** Normalize a title for fuzzy comparison */
function normalizeTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/[^\w\s]/g, '')
    .trim();
}

/** Find the best fuzzy match for a title in a list */
function fuzzyMatch(title: string, candidates: string[]): string | null {
  const normalized = normalizeTitle(title);
  // Exact normalized match
  const exact = candidates.find(c => normalizeTitle(c) === normalized);
  if (exact) return exact;
  // Substring containment
  const contains = candidates.find(c =>
    normalizeTitle(c).includes(normalized) || normalized.includes(normalizeTitle(c))
  );
  return contains || null;
}

/**
 * Compare an actual generated tree structure against an expected reference.
 * Returns detailed metrics on structural similarity.
 */
export function compareTreeStructures(
  expected: StructureNode[],
  actual: StructureNode[]
): TreeCompareResult {
  const expectedFlat = flattenNodes(expected);
  const actualFlat = flattenNodes(actual);

  const expectedTitles = expectedFlat.map(n => n.title);
  const actualTitles = actualFlat.map(n => n.title);

  // Title matching
  let titleMatches = 0;
  const matchedActual = new Set<string>();
  const missingTitles: string[] = [];

  for (const expTitle of expectedTitles) {
    const match = fuzzyMatch(expTitle, actualTitles.filter(t => !matchedActual.has(t)));
    if (match) {
      titleMatches++;
      matchedActual.add(match);
    } else {
      missingTitles.push(expTitle);
    }
  }
  const extraTitles = actualTitles.filter(t => !matchedActual.has(t));

  // Page range accuracy (for matched titles)
  let pageRangeMatches = 0;
  let pageRangeTotal = 0;
  for (const expNode of expectedFlat) {
    const actualNode = actualFlat.find(a => fuzzyMatch(expNode.title, [a.title]) !== null);
    if (actualNode && expNode.start_index && expNode.end_index) {
      pageRangeTotal++;
      if (actualNode.start_index === expNode.start_index && actualNode.end_index === expNode.end_index) {
        pageRangeMatches++;
      }
    }
  }

  return {
    nodeCountExpected: expectedFlat.length,
    nodeCountActual: actualFlat.length,
    nodeCountDiff: actualFlat.length - expectedFlat.length,
    titleMatchRate: expectedTitles.length > 0 ? titleMatches / expectedTitles.length : 1,
    pageRangeAccuracy: pageRangeTotal > 0 ? pageRangeMatches / pageRangeTotal : 1,
    structureDepthExpected: maxDepth(expected),
    structureDepthActual: maxDepth(actual),
    missingTitles,
    extraTitles,
  };
}
