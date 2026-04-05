import type { StructureNode } from '../types';

function getParentStructure(structure: string): string | null {
  if (!structure) return null;
  const parts = String(structure).split('.');
  return parts.length > 1 ? parts.slice(0, -1).join('.') : null;
}

function cleanNode(node: StructureNode): StructureNode {
  if (!node.nodes || node.nodes.length === 0) {
    delete node.nodes;
  } else {
    for (const child of node.nodes) {
      cleanNode(child);
    }
  }
  return node;
}

export function listToTree(data: StructureNode[]): StructureNode[] {
  const nodes: Record<string, StructureNode> = {};
  const rootNodes: StructureNode[] = [];

  for (const item of data) {
    const structure = item.structure;
    if (!structure) continue;

    const node: StructureNode = {
      title: item.title,
      start_index: item.start_index,
      end_index: item.end_index,
      nodes: [],
    };
    nodes[structure] = node;

    const parentStructure = getParentStructure(structure);
    if (parentStructure && nodes[parentStructure]) {
      nodes[parentStructure].nodes!.push(node);
    } else {
      rootNodes.push(node);
    }
  }

  return rootNodes.map(n => cleanNode(n));
}

export function addPrefaceIfNeeded(data: StructureNode[]): StructureNode[] {
  if (!Array.isArray(data) || data.length === 0) return data;
  if (data[0].physical_index != null && data[0].physical_index > 1) {
    data.unshift({
      structure: '0',
      title: 'Preface',
      physical_index: 1,
    } as StructureNode);
  }
  return data;
}
