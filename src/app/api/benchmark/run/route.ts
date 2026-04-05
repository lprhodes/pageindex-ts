import { NextRequest } from 'next/server';
import fs from 'fs';
import path from 'path';
import type { StructureNode, PageIndexResult } from '@/lib/pageindex/types';
import { pageIndexMain } from '@/lib/pageindex';
import { loadConfig } from '@/lib/pageindex/config';
import { createModel } from '@/lib/pageindex/llm';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { createAnthropic } from '@ai-sdk/anthropic';
import type { LanguageModel } from 'ai';

export const maxDuration = 300;
export const dynamic = 'force-dynamic';

interface ModelConfig {
  id: string;
  provider: string;
  model: string;
  thinkingLevel?: string;
}

// --- Tree comparison (inline to avoid import issues in Next.js API route) ---

function flattenNodes(nodes: StructureNode[]): StructureNode[] {
  const result: StructureNode[] = [];
  for (const node of nodes) {
    result.push(node);
    if (node.nodes) result.push(...flattenNodes(node.nodes));
  }
  return result;
}

function normalizeTitle(title: string): string {
  return title.toLowerCase().replace(/\s+/g, ' ').replace(/[^\w\s]/g, '').trim();
}

function fuzzyMatch(title: string, candidates: string[]): string | null {
  const normalized = normalizeTitle(title);
  return candidates.find(c => normalizeTitle(c) === normalized)
    || candidates.find(c => normalizeTitle(c).includes(normalized) || normalized.includes(normalizeTitle(c)))
    || null;
}

function maxDepth(nodes: StructureNode[], depth = 1): number {
  let max = depth;
  for (const node of nodes) {
    if (node.nodes?.length) max = Math.max(max, maxDepth(node.nodes, depth + 1));
  }
  return max;
}

function compareTree(expected: StructureNode[], actual: StructureNode[]) {
  const expFlat = flattenNodes(expected);
  const actFlat = flattenNodes(actual);
  const expTitles = expFlat.map(n => n.title);
  const actTitles = actFlat.map(n => n.title);

  let titleMatches = 0;
  const matched = new Set<string>();
  const missing: string[] = [];
  for (const t of expTitles) {
    const m = fuzzyMatch(t, actTitles.filter(x => !matched.has(x)));
    if (m) { titleMatches++; matched.add(m); } else missing.push(t);
  }

  let pageMatches = 0, pageTotal = 0;
  for (const e of expFlat) {
    const a = actFlat.find(x => fuzzyMatch(e.title, [x.title]) !== null);
    if (a && e.start_index && e.end_index) {
      pageTotal++;
      if (a.start_index === e.start_index && a.end_index === e.end_index) pageMatches++;
    }
  }

  return {
    nodesExpected: expFlat.length,
    nodesActual: actFlat.length,
    titleMatchRate: expTitles.length > 0 ? titleMatches / expTitles.length : 1,
    pageRangeAccuracy: pageTotal > 0 ? pageMatches / pageTotal : 1,
    depthExpected: maxDepth(expected),
    depthActual: maxDepth(actual),
    missingTitles: missing,
  };
}

// --- Model factory ---

function createModelForBenchmark(config: ModelConfig): LanguageModel {
  if (config.provider === 'google') {
    const google = createGoogleGenerativeAI({ apiKey: process.env.GOOGLE_GENERATIVE_AI_API_KEY });
    return google(config.model);
  }
  if (config.provider === 'anthropic') {
    const anthropic = createAnthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
    return anthropic(config.model);
  }
  throw new Error(`Unknown provider: ${config.provider}`);
}

// --- SSE handler ---

export async function POST(request: NextRequest) {
  const { models, documents } = await request.json() as {
    models: ModelConfig[];
    documents: string[];
  };

  const testsDir = path.resolve(process.cwd(), '../tests');
  const totalTasks = models.length * documents.length;

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      function send(event: string, data: unknown) {
        controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      }

      send('init', { totalTasks, models: models.map(m => m.id), documents });

      let completed = 0;

      for (const modelConfig of models) {
        for (const docName of documents) {
          send('progress', {
            completed,
            total: totalTasks,
            current: { model: modelConfig.id, document: docName, status: 'running' },
          });

          const start = Date.now();
          try {
            const pdfPath = path.join(testsDir, 'pdfs', `${docName}.pdf`);
            const expectedPath = path.join(testsDir, 'results', `${docName}_structure.json`);

            if (!fs.existsSync(pdfPath)) throw new Error(`PDF not found: ${docName}.pdf`);

            const pdfBuffer = fs.readFileSync(pdfPath);
            const expected: PageIndexResult = fs.existsSync(expectedPath)
              ? JSON.parse(fs.readFileSync(expectedPath, 'utf-8'))
              : null;

            const model = createModelForBenchmark(modelConfig);
            const modelId = `${modelConfig.provider}:${modelConfig.model}`;
            const opt = loadConfig({ model: modelId });

            const actual = await pageIndexMain(pdfBuffer, docName + '.pdf', model, opt);
            const durationMs = Date.now() - start;
            const usage = actual.usage ?? { inputTokens: 0, outputTokens: 0, estimatedCostUsd: 0 };

            const tree = expected ? compareTree(expected.structure, actual.structure) : null;

            completed++;
            send('result', {
              completed,
              total: totalTasks,
              result: {
                model: modelConfig.id,
                document: docName,
                durationMs,
                cost: usage.estimatedCostUsd,
                inputTokens: usage.inputTokens,
                outputTokens: usage.outputTokens,
                titleMatchRate: tree?.titleMatchRate ?? null,
                pageRangeAccuracy: tree?.pageRangeAccuracy ?? null,
                nodesExpected: tree?.nodesExpected ?? null,
                nodesActual: tree?.nodesActual ?? null,
                depthExpected: tree?.depthExpected ?? null,
                depthActual: tree?.depthActual ?? null,
                error: null,
              },
            });
          } catch (error) {
            completed++;
            send('result', {
              completed,
              total: totalTasks,
              result: {
                model: modelConfig.id,
                document: docName,
                durationMs: Date.now() - start,
                cost: 0,
                inputTokens: 0,
                outputTokens: 0,
                titleMatchRate: null,
                pageRangeAccuracy: null,
                nodesExpected: null,
                nodesActual: null,
                depthExpected: null,
                depthActual: null,
                error: error instanceof Error ? error.message : String(error),
              },
            });
          }
        }
      }

      send('complete', { completed: totalTasks, total: totalTasks });
      controller.close();
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    },
  });
}
