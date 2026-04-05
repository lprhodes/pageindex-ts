import type { StructureNode } from '../types';

export function extractMatchingPagePairs(
  tocPage: StructureNode[],
  tocPhysicalIndex: StructureNode[],
  startPageIndex: number
): Array<{ title: string; page: number; physical_index: number }> {
  const pairs: Array<{ title: string; page: number; physical_index: number }> = [];
  for (const phyItem of tocPhysicalIndex) {
    for (const pageItem of tocPage) {
      if (phyItem.title === pageItem.title) {
        const physicalIndex = phyItem.physical_index;
        if (physicalIndex != null && Number(physicalIndex) >= startPageIndex) {
          pairs.push({
            title: phyItem.title,
            page: pageItem.page as number,
            physical_index: physicalIndex as number,
          });
        }
      }
    }
  }
  return pairs;
}

export function calculatePageOffset(
  pairs: Array<{ page: number; physical_index: number }>
): number | null {
  const differences: number[] = [];
  for (const pair of pairs) {
    try {
      differences.push(pair.physical_index - pair.page);
    } catch {
      continue;
    }
  }
  if (differences.length === 0) return null;

  const counts: Record<number, number> = {};
  for (const diff of differences) {
    counts[diff] = (counts[diff] || 0) + 1;
  }
  let mostCommon = differences[0];
  let maxCount = 0;
  for (const [diff, count] of Object.entries(counts)) {
    if (count > maxCount) {
      maxCount = count;
      mostCommon = Number(diff);
    }
  }
  return mostCommon;
}

export function addPageOffsetToTocJson(data: StructureNode[], offset: number): StructureNode[] {
  for (const item of data) {
    if (item.page != null && typeof item.page === 'number') {
      item.physical_index = item.page + offset;
      delete item.page;
    }
  }
  return data;
}
