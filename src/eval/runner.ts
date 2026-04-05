#!/usr/bin/env npx tsx
/**
 * PageIndex Benchmark Runner
 *
 * Usage:
 *   npx tsx src/eval/runner.ts                           # Full benchmark, all models
 *   npx tsx src/eval/runner.ts --quick                   # Quick: 1 model, 1 doc
 *   npx tsx src/eval/runner.ts --models gemini-3-flash/low,gpt-4o
 *   npx tsx src/eval/runner.ts --suite indexing           # Only indexing tests
 *   npx tsx src/eval/runner.ts --suite financebench --limit 10
 *   npx tsx src/eval/runner.ts --docs earthmover,four-lectures
 */
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import type { ModelConfig, BenchmarkSuite, IndexingBenchmarkResult, FinanceBenchResult, RetrievalBenchmarkResult } from './types';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
import { BENCHMARK_MODELS, QUICK_MODELS } from './models';
import { runIndexingBenchmark } from './benchmarks/indexing';
import { runFinanceBenchmark } from './benchmarks/financebench';

// --- CLI argument parsing ---

function parseArgs() {
  const args = process.argv.slice(2);
  const flags: Record<string, string> = {};
  const boolFlags = new Set<string>();

  for (let i = 0; i < args.length; i++) {
    if (args[i].startsWith('--')) {
      const key = args[i].slice(2);
      if (i + 1 < args.length && !args[i + 1].startsWith('--')) {
        flags[key] = args[++i];
      } else {
        boolFlags.add(key);
      }
    }
  }

  return { flags, boolFlags };
}

// --- Summary generation ---

function summarize(
  models: ModelConfig[],
  indexing: IndexingBenchmarkResult[],
  financebenchAnswers: FinanceBenchResult[],
  retrieval: RetrievalBenchmarkResult[]
) {
  return models.map(m => {
    const mIdx = indexing.filter(r => r.model.id === m.id && !r.error);
    const mFb = financebenchAnswers.filter(r => r.model.id === m.id);
    const mRet = retrieval.filter(r => r.model.id === m.id);

    return {
      model: m,
      indexing: {
        avgTitleMatchRate: avg(mIdx.map(r => r.treeCompare.titleMatchRate)),
        avgPageRangeAccuracy: avg(mIdx.map(r => r.treeCompare.pageRangeAccuracy)),
        avgCostUsd: avg(mIdx.map(r => r.estimatedCostUsd)),
        avgDurationMs: avg(mIdx.map(r => r.durationMs)),
      },
      retrieval: {
        avgRecall: avg(mRet.map(r => r.recall)),
        avgPrecision: avg(mRet.map(r => r.precision)),
      },
      financebench: {
        accuracy: mFb.length > 0 ? mFb.filter(r => r.judgement.correct).length / mFb.length : 0,
        totalQuestions: mFb.length,
        totalCostUsd: mFb.reduce((s, r) => s + r.estimatedCostUsd, 0),
      },
    };
  });
}

function avg(nums: number[]): number {
  return nums.length > 0 ? nums.reduce((s, n) => s + n, 0) / nums.length : 0;
}

function printSummaryTable(suite: BenchmarkSuite) {
  console.log('\n' + '='.repeat(100));
  console.log('BENCHMARK SUMMARY');
  console.log('='.repeat(100));

  const header = [
    'Model'.padEnd(28),
    'Titles%'.padStart(8),
    'Pages%'.padStart(8),
    'Cost$'.padStart(8),
    'Time(s)'.padStart(8),
    'Recall'.padStart(8),
    'FBAcc%'.padStart(8),
    'FBCost$'.padStart(8),
  ].join(' | ');

  console.log(header);
  console.log('-'.repeat(100));

  for (const m of suite.summary.models) {
    const row = [
      m.model.id.padEnd(28),
      (m.indexing.avgTitleMatchRate * 100).toFixed(1).padStart(8),
      (m.indexing.avgPageRangeAccuracy * 100).toFixed(1).padStart(8),
      m.indexing.avgCostUsd.toFixed(4).padStart(8),
      (m.indexing.avgDurationMs / 1000).toFixed(1).padStart(8),
      (m.retrieval.avgRecall * 100).toFixed(1).padStart(8),
      (m.financebench.accuracy * 100).toFixed(1).padStart(8),
      m.financebench.totalCostUsd.toFixed(4).padStart(8),
    ].join(' | ');
    console.log(row);
  }
  console.log('='.repeat(100));
}

// --- Main ---

async function main() {
  const { flags, boolFlags } = parseArgs();
  const isQuick = boolFlags.has('quick');
  const suite = flags.suite || 'all';
  const limit = flags.limit ? parseInt(flags.limit, 10) : undefined;
  const docFilter = flags.docs?.split(',');

  // Select models
  let models: ModelConfig[];
  if (flags.models) {
    const ids = flags.models.split(',');
    models = BENCHMARK_MODELS.filter(m => ids.includes(m.id));
    if (models.length === 0) {
      console.error(`No matching models found. Available: ${BENCHMARK_MODELS.map(m => m.id).join(', ')}`);
      process.exit(1);
    }
  } else {
    models = isQuick ? QUICK_MODELS : BENCHMARK_MODELS;
  }

  console.log(`\nPageIndex Benchmark`);
  console.log(`Models: ${models.map(m => m.id).join(', ')}`);
  console.log(`Suite: ${suite}`);
  if (docFilter) console.log(`Documents: ${docFilter.join(', ')}`);
  if (limit) console.log(`Limit: ${limit}`);
  console.log('');

  const allIndexing: IndexingBenchmarkResult[] = [];
  const allFinancebench: FinanceBenchResult[] = [];
  const allRetrieval: RetrievalBenchmarkResult[] = [];

  // Run indexing benchmarks
  if (suite === 'all' || suite === 'indexing') {
    console.log('── Indexing Benchmark ──');
    for (const model of models) {
      const effectiveDocFilter = isQuick ? ['earthmover'] : docFilter;
      const results = await runIndexingBenchmark(model, effectiveDocFilter);
      allIndexing.push(...results);
    }
  }

  // Run FinanceBench
  if (suite === 'all' || suite === 'financebench') {
    const pdfDir = flags['pdf-dir'] || path.resolve(__dirname, '../../../tests/financebench-pdfs');
    const cacheDir = path.resolve(__dirname, '../../../eval-cache');
    const judgeModel = models.find(m => m.provider === 'google') || models[0];

    console.log('\n── FinanceBench ──');
    for (const model of models) {
      try {
        const { answers, retrieval } = await runFinanceBenchmark(model, judgeModel, {
          pdfDir,
          indexCacheDir: cacheDir,
          limit: isQuick ? 5 : limit,
        });
        allFinancebench.push(...answers);
        allRetrieval.push(...retrieval);
      } catch (error) {
        console.log(`  [${model.id}] Skipped: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  }

  // Build suite result
  const benchmarkSuite: BenchmarkSuite = {
    runId: `run-${Date.now()}`,
    timestamp: new Date().toISOString(),
    results: {
      indexing: allIndexing,
      retrieval: allRetrieval,
      financebench: allFinancebench,
    },
    summary: { models: summarize(models, allIndexing, allFinancebench, allRetrieval) },
  };

  // Print summary
  printSummaryTable(benchmarkSuite);

  // Save results
  const outDir = path.resolve(__dirname, '../../../eval-results');
  fs.mkdirSync(outDir, { recursive: true });
  const outFile = path.join(outDir, `${benchmarkSuite.runId}.json`);
  fs.writeFileSync(outFile, JSON.stringify(benchmarkSuite, null, 2));
  console.log(`\nResults saved to ${outFile}`);
}

main().catch(err => {
  console.error('Benchmark failed:', err);
  process.exit(1);
});
