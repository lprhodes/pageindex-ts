import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import type { ModelConfig, IndexingBenchmarkResult } from '../types';
import type { PageIndexResult } from '../../lib/pageindex/types';
import { compareTreeStructures } from '../metrics/tree-compare';
import { pageIndexMain } from '../../lib/pageindex';
import { loadConfig } from '../../lib/pageindex/config';
import { estimateCost } from '../../lib/pageindex/llm';
import { createModelFromConfig } from '../model-factory';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TESTS_DIR = path.resolve(__dirname, '../../../../tests');

interface TestCase {
  pdfPath: string;
  expectedPath: string;
  name: string;
}

function discoverTestCases(): TestCase[] {
  const resultsDir = path.join(TESTS_DIR, 'results');
  const pdfsDir = path.join(TESTS_DIR, 'pdfs');

  if (!fs.existsSync(resultsDir)) return [];

  return fs.readdirSync(resultsDir)
    .filter(f => f.endsWith('_structure.json'))
    .map(f => {
      const name = f.replace('_structure.json', '');
      const pdfPath = path.join(pdfsDir, `${name}.pdf`);
      const expectedPath = path.join(resultsDir, f);
      return { pdfPath, expectedPath, name };
    })
    .filter(tc => fs.existsSync(tc.pdfPath));
}

/**
 * Run the indexing benchmark for a single model config against all test PDFs.
 * Optionally filter to specific document names.
 */
export async function runIndexingBenchmark(
  config: ModelConfig,
  documentFilter?: string[],
  log = console.log,
): Promise<IndexingBenchmarkResult[]> {
  const testCases = discoverTestCases();
  const filtered = documentFilter
    ? testCases.filter(tc => documentFilter.some(f => tc.name.includes(f)))
    : testCases;

  const results: IndexingBenchmarkResult[] = [];

  for (const tc of filtered) {
    log(`  [${config.id}] Indexing ${tc.name}...`);
    const start = Date.now();

    try {
      const pdfBuffer = fs.readFileSync(tc.pdfPath);
      const expected: PageIndexResult = JSON.parse(fs.readFileSync(tc.expectedPath, 'utf-8'));
      const model = createModelFromConfig(config);

      // Build config — override model with provider prefix
      const modelId = `${config.provider}:${config.model}`;
      const opt = loadConfig({ model: modelId });

      const actual = await pageIndexMain(pdfBuffer, tc.name + '.pdf', model, opt);
      const usage = actual.usage ?? { inputTokens: 0, outputTokens: 0, estimatedCostUsd: 0 };

      const treeCompare = compareTreeStructures(expected.structure, actual.structure);
      const durationMs = Date.now() - start;
      const cost = usage.estimatedCostUsd;

      log(`    ✓ titles=${(treeCompare.titleMatchRate * 100).toFixed(0)}% pages=${(treeCompare.pageRangeAccuracy * 100).toFixed(0)}% nodes=${treeCompare.nodeCountActual}/${treeCompare.nodeCountExpected} ${(durationMs / 1000).toFixed(1)}s $${cost.toFixed(4)}`);

      results.push({
        model: config,
        document: tc.name,
        treeCompare,
        usage: { inputTokens: usage.inputTokens, outputTokens: usage.outputTokens },
        estimatedCostUsd: cost,
        durationMs,
      });
    } catch (error) {
      const durationMs = Date.now() - start;
      log(`    ✗ Error: ${error instanceof Error ? error.message : String(error)}`);
      results.push({
        model: config,
        document: tc.name,
        treeCompare: {
          nodeCountExpected: 0, nodeCountActual: 0, nodeCountDiff: 0,
          titleMatchRate: 0, pageRangeAccuracy: 0,
          structureDepthExpected: 0, structureDepthActual: 0,
          missingTitles: [], extraTitles: [],
        },
        usage: { inputTokens: 0, outputTokens: 0 },
        estimatedCostUsd: 0,
        durationMs,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  return results;
}
