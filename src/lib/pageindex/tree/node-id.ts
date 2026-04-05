import type { StructureNode } from '../types';

export function writeNodeId(data: StructureNode | StructureNode[], nodeId = 0): number {
  if (Array.isArray(data)) {
    for (let i = 0; i < data.length; i++) {
      nodeId = writeNodeId(data[i], nodeId);
    }
  } else {
    data.node_id = String(nodeId).padStart(4, '0');
    nodeId++;
    if (data.nodes) {
      nodeId = writeNodeId(data.nodes, nodeId);
    }
  }
  return nodeId;
}
