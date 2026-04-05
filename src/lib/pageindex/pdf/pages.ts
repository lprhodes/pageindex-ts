import type { PageData } from '../types';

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

export function getFirstStartPageFromText(text: string): number {
  const match = text.match(/<start_index_(\d+)>/);
  return match ? parseInt(match[1], 10) : -1;
}

export function getLastStartPageFromText(text: string): number {
  const matches = [...text.matchAll(/<start_index_(\d+)>/g)];
  return matches.length > 0 ? parseInt(matches[matches.length - 1][1], 10) : -1;
}

export function sanitizeFilename(filename: string, replacement = '-'): string {
  return filename.replace(/\//g, replacement);
}
