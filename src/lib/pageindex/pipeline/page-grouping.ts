export function pageListToGroupText(
  pageContents: string[],
  tokenLengths: number[],
  maxTokens = 20000,
  overlapPage = 0
): string[] {
  const numTokens = tokenLengths.reduce((a, b) => a + b, 0);

  if (numTokens <= maxTokens) {
    return [pageContents.join('')];
  }

  const subsets: string[] = [];
  let currentSubset: string[] = [];
  let currentTokenCount = 0;

  const expectedPartsNum = Math.ceil(numTokens / maxTokens);
  const averageTokensPerPart = Math.ceil((numTokens / expectedPartsNum + maxTokens) / 2);

  for (let i = 0; i < pageContents.length; i++) {
    const pageTokens = tokenLengths[i];

    if (currentTokenCount + pageTokens > averageTokensPerPart) {
      subsets.push(currentSubset.join(''));
      const overlapStart = Math.max(i - overlapPage, 0);
      currentSubset = pageContents.slice(overlapStart, i);
      currentTokenCount = tokenLengths.slice(overlapStart, i).reduce((a, b) => a + b, 0);
    }

    currentSubset.push(pageContents[i]);
    currentTokenCount += pageTokens;
  }

  if (currentSubset.length > 0) {
    subsets.push(currentSubset.join(''));
  }

  return subsets;
}
