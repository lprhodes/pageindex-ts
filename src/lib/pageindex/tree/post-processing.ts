import type { StructureNode } from '../types';
import { listToTree } from './list-to-tree';

export function postProcessing(structure: StructureNode[], endPhysicalIndex: number): StructureNode[] {
  for (let i = 0; i < structure.length; i++) {
    structure[i].start_index = structure[i].physical_index!;
    if (i < structure.length - 1) {
      if (structure[i + 1].appear_start === 'yes') {
        structure[i].end_index = structure[i + 1].physical_index! - 1;
      } else {
        structure[i].end_index = structure[i + 1].physical_index!;
      }
    } else {
      structure[i].end_index = endPhysicalIndex;
    }
  }
  const tree = listToTree(structure);
  if (tree.length !== 0) return tree;
  // Fallback: clean up and return flat
  for (const node of structure) {
    delete node.appear_start;
    delete node.physical_index;
  }
  return structure;
}

export function reorderDict(data: Record<string, any>, keyOrder: string[]): Record<string, any> {
  if (!keyOrder || keyOrder.length === 0) return data;
  const result: Record<string, any> = {};
  for (const key of keyOrder) {
    if (key in data) result[key] = data[key];
  }
  return result;
}

export function formatStructure(structure: StructureNode | StructureNode[], order?: string[]): any {
  if (!order) return structure;
  if (Array.isArray(structure)) {
    return structure.map(item => formatStructure(item, order));
  }
  if (structure.nodes) {
    structure.nodes = formatStructure(structure.nodes, order) as StructureNode[];
  }
  if (!structure.nodes || structure.nodes.length === 0) {
    delete structure.nodes;
  }
  return reorderDict(structure as any, order);
}

export function removeFields(data: any, fields: string[] = ['text']): any {
  if (Array.isArray(data)) {
    return data.map(item => removeFields(item, fields));
  }
  if (data && typeof data === 'object') {
    const result: Record<string, any> = {};
    for (const [k, v] of Object.entries(data)) {
      if (!fields.includes(k)) {
        result[k] = removeFields(v, fields);
      }
    }
    return result;
  }
  return data;
}

export function removeStructureText(data: any): any {
  if (Array.isArray(data)) {
    for (const item of data) removeStructureText(item);
  } else if (data && typeof data === 'object') {
    delete data.text;
    if (data.nodes) removeStructureText(data.nodes);
  }
  return data;
}

export function cleanStructurePost(data: any): any {
  if (Array.isArray(data)) {
    for (const section of data) cleanStructurePost(section);
  } else if (data && typeof data === 'object') {
    delete data.page_number;
    delete data.start_index;
    delete data.end_index;
    if (data.nodes) cleanStructurePost(data.nodes);
  }
  return data;
}
