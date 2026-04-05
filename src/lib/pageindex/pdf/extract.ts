import type { PageData } from '../types';
import { countTokens } from '../tokens';

export async function extractPagesFromBuffer(pdfBuffer: Buffer): Promise<string[]> {
  const pdfParse = (await import('pdf-parse')).default;

  const pages: string[] = [];

  await pdfParse(pdfBuffer, {
    pagerender: async (pageData: any) => {
      const textContent = await pageData.getTextContent();
      // Reconstruct text with newlines based on Y-position changes,
      // matching the behavior of pdf-parse's default renderer
      let lastY: number | null = null;
      let text = '';
      for (const item of textContent.items) {
        if (lastY !== null && Math.abs(item.transform[5] - lastY) > 1) {
          text += '\n';
        }
        text += item.str;
        lastY = item.transform[5];
      }
      pages[pageData.pageIndex] = text;
      return text;
    },
  });

  return pages;
}

export async function getPageTokens(pdfBuffer: Buffer): Promise<PageData[]> {
  const pages = await extractPagesFromBuffer(pdfBuffer);
  return pages.map(pageText => {
    const text = pageText || '';
    return [text, countTokens(text)] as PageData;
  });
}

export function getPdfNameFromFilename(filename: string): string {
  return filename.replace(/^.*[\\/]/, '');
}

export function getNumberOfPages(pages: string[]): number {
  return pages.length;
}
