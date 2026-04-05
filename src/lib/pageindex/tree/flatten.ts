import type { StructureNode } from '../types';

export function getNodes(structure: StructureNode | StructureNode[]): StructureNode[] {
  if (Array.isArray(structure)) {
    const nodes: StructureNode[] = [];
    for (const item of structure) {
      nodes.push(...getNodes(item));
    }
    return nodes;
  }
  const { nodes: children, ...rest } = structure;
  const result: StructureNode[] = [{ ...rest } as StructureNode];
  if (children) {
    result.push(...getNodes(children));
  }
  return result;
}

export function structureToList(structure: StructureNode | StructureNode[]): StructureNode[] {
  if (Array.isArray(structure)) {
    const nodes: StructureNode[] = [];
    for (const item of structure) {
      nodes.push(...structureToList(item));
    }
    return nodes;
  }
  const nodes: StructureNode[] = [structure];
  if (structure.nodes) {
    nodes.push(...structureToList(structure.nodes));
  }
  return nodes;
}

export function getLeafNodes(structure: StructureNode | StructureNode[]): StructureNode[] {
  if (Array.isArray(structure)) {
    const leaves: StructureNode[] = [];
    for (const item of structure) {
      leaves.push(...getLeafNodes(item));
    }
    return leaves;
  }
  if (!structure.nodes || structure.nodes.length === 0) {
    const { nodes: _, ...rest } = structure;
    return [{ ...rest } as StructureNode];
  }
  return getLeafNodes(structure.nodes);
}

export function isLeafNode(data: StructureNode | StructureNode[], nodeId: string): boolean {
  function findNode(d: StructureNode | StructureNode[], id: string): StructureNode | null {
    if (Array.isArray(d)) {
      for (const item of d) {
        const result = findNode(item, id);
        if (result) return result;
      }
      return null;
    }
    if (d.node_id === id) return d;
    if (d.nodes) return findNode(d.nodes, id);
    return null;
  }
  const node = findNode(data, nodeId);
  return node !== null && (!node.nodes || node.nodes.length === 0);
}

export function getLastNode(structure: StructureNode[]): StructureNode {
  return structure[structure.length - 1];
}
