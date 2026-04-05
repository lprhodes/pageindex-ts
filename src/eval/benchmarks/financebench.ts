import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import type { ModelConfig, FinanceBenchResult, FinanceBenchQuestion, RetrievalBenchmarkResult } from '../types';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
import type { StructureNode, PageIndexResult } from '../../lib/pageindex/types';
import { pageIndexMain } from '../../lib/pageindex';
import { loadConfig } from '../../lib/pageindex/config';
import { withUsageTracking, estimateCost } from '../../lib/pageindex/llm';
import { createModelFromConfig, evalLlmCall, buildProviderOptions } from '../model-factory';
import { judgeAnswer } from '../metrics/answer-judge';

const DATA_DIR = path.resolve(__dirname, '../data');

/** Load FinanceBench questions from the local data file */
export function loadFinanceBenchQuestions(limit?: number): FinanceBenchQuestion[] {
  const filePath = path.join(DATA_DIR, 'financebench_open_source.jsonl');
  if (!fs.existsSync(filePath)) {
    throw new Error(
      `FinanceBench dataset not found at ${filePath}.\n` +
      `Download from: https://github.com/patronus-ai/financebench\n` +
      `Place financebench_open_source.jsonl in src/eval/data/`
    );
  }
  const lines = fs.readFileSync(filePath, 'utf-8').split('\n').filter(l => l.trim());
  const questions = lines.map(l => JSON.parse(l) as FinanceBenchQuestion);
  return limit ? questions.slice(0, limit) : questions;
}

/** Find nodes whose page range contains the target page */
function findNodesContainingPage(nodes: StructureNode[], page: number): StructureNode[] {
  const matches: StructureNode[] = [];
  for (const node of nodes) {
    if (node.start_index <= page && node.end_index >= page) {
      matches.push(node);
    }
    if (node.nodes) {
      matches.push(...findNodesContainingPage(node.nodes, page));
    }
  }
  return matches;
}

/** Get all pages covered by a set of nodes */
function getPageRange(nodes: StructureNode[]): number[] {
  const pages = new Set<number>();
  for (const node of nodes) {
    for (let p = node.start_index; p <= node.end_index; p++) {
      pages.add(p);
    }
  }
  return [...pages].sort((a, b) => a - b);
}

/** Compact structure for search prompt (top-level only) */
function compactTopLevel(nodes: StructureNode[]): Array<{ node_id: string; title: string; summary?: string; pages: string }> {
  return nodes.map(n => ({
    node_id: n.node_id || '',
    title: n.title,
    ...(n.summary ? { summary: n.summary } : {}),
    pages: `${n.start_index}-${n.end_index}`,
  }));
}

const QA_PROMPT = (question: string, context: string) => `
Answer the following financial question using ONLY the provided document context.
Be precise with numbers, percentages, and dollar amounts.

Question: ${question}

Document context:
${context}

Provide a concise, direct answer. If you cannot find the answer in the context, say "Information not found."`;

/**
 * Run the full FinanceBench pipeline for a model:
 * 1. Index the document (or use cached index)
 * 2. Retrieve relevant sections via tree navigation
 * 3. Answer the question using retrieved context
 * 4. Judge the answer against the gold standard
 */
export async function runFinanceBenchmark(
  config: ModelConfig,
  judgeConfig: ModelConfig,
  options: {
    pdfDir: string;
    indexCacheDir?: string;
    limit?: number;
    log?: (...args: unknown[]) => void;
  }
): Promise<{ answers: FinanceBenchResult[]; retrieval: RetrievalBenchmarkResult[] }> {
  const { pdfDir, indexCacheDir, limit, log = console.log } = options;
  const questions = loadFinanceBenchQuestions(limit);

  // Group questions by document
  const byDoc = new Map<string, FinanceBenchQuestion[]>();
  for (const q of questions) {
    const existing = byDoc.get(q.doc_name) || [];
    existing.push(q);
    byDoc.set(q.doc_name, existing);
  }

  const answers: FinanceBenchResult[] = [];
  const retrieval: RetrievalBenchmarkResult[] = [];

  for (const [docName, docQuestions] of byDoc) {
    log(`  [${config.id}] Processing ${docName} (${docQuestions.length} questions)...`);

    // Step 1: Index the document (or load from cache)
    let index: PageIndexResult;
    const cacheFile = indexCacheDir
      ? path.join(indexCacheDir, `${docName}_${config.id.replace(/\//g, '_')}.json`)
      : null;

    if (cacheFile && fs.existsSync(cacheFile)) {
      index = JSON.parse(fs.readFileSync(cacheFile, 'utf-8'));
      log(`    Loaded cached index`);
    } else {
      const pdfPath = path.join(pdfDir, `${docName}.pdf`);
      if (!fs.existsSync(pdfPath)) {
        log(`    ✗ PDF not found: ${pdfPath}`);
        continue;
      }

      const pdfBuffer = fs.readFileSync(pdfPath);
      const model = createModelFromConfig(config);
      const modelId = `${config.provider}:${config.model}`;
      const opt = loadConfig({ model: modelId });

      const { result } = await withUsageTracking(() =>
        pageIndexMain(pdfBuffer, docName, model, opt)
      );
      index = result;

      if (cacheFile) {
        fs.mkdirSync(path.dirname(cacheFile), { recursive: true });
        fs.writeFileSync(cacheFile, JSON.stringify(index, null, 2));
      }
    }

    // Step 2 & 3: For each question, retrieve + answer
    for (const q of docQuestions) {
      const qStart = Date.now();

      // Retrieval: use tree navigation to find relevant sections
      const model = createModelFromConfig(config);
      const topLevel = compactTopLevel(index.structure);
      const { text: searchResult, inputTokens: rIn, outputTokens: rOut } = await evalLlmCall(
        config,
        model,
        `Given this document structure, which section(s) are most likely to contain the answer to this question?
Question: ${q.question}
Sections: ${JSON.stringify(topLevel)}
Return a JSON array of node_ids: ["0001", "0003"]. Only return the JSON array.`
      );

      let retrievedNodeIds: string[] = [];
      try {
        retrievedNodeIds = JSON.parse(searchResult.replace(/```json\s*/g, '').replace(/```\s*/g, '').trim());
      } catch { /* empty */ }

      // Gather context from matched nodes
      const matchedNodes = retrievedNodeIds
        .map(id => findNodeById(index.structure, id))
        .filter((n): n is StructureNode => n !== null);

      const context = matchedNodes.map(n => n.text || n.summary || n.title).join('\n\n---\n\n');
      const retrievedPages = getPageRange(matchedNodes);
      const evidencePage = q.evidence[0]?.evidence_page_num ?? 0;

      retrieval.push({
        model: config,
        questionId: q.financebench_id,
        question: q.question,
        evidencePageNum: evidencePage,
        retrievedPages,
        recall: evidencePage > 0 && retrievedPages.includes(evidencePage) ? 1 : 0,
        precision: evidencePage > 0 && retrievedPages.length > 0
          ? (retrievedPages.includes(evidencePage) ? 1 / retrievedPages.length : 0)
          : 0,
        score: 0,
        durationMs: 0,
      });

      // Answer the question
      const { text: answer, inputTokens: aIn, outputTokens: aOut } = await evalLlmCall(
        config, model, QA_PROMPT(q.question, context)
      );

      // Judge the answer
      const judgement = await judgeAnswer(judgeConfig, q.question, q.answer, answer);

      const totalIn = rIn + aIn;
      const totalOut = rOut + aOut;
      const modelId = `${config.provider}:${config.model}`;

      answers.push({
        model: config,
        questionId: q.financebench_id,
        question: q.question,
        goldAnswer: q.answer,
        generatedAnswer: answer,
        judgement,
        retrievalPages: retrievedPages,
        evidencePageNum: evidencePage,
        durationMs: Date.now() - qStart,
        usage: { inputTokens: totalIn, outputTokens: totalOut },
        estimatedCostUsd: estimateCost(modelId, { inputTokens: totalIn, outputTokens: totalOut }),
      });

      const icon = judgement.correct ? '✓' : '✗';
      log(`    ${icon} ${q.financebench_id}: ${judgement.correct ? 'correct' : 'incorrect'}`);
    }
  }

  return { answers, retrieval };
}

function findNodeById(nodes: StructureNode[], id: string): StructureNode | null {
  for (const n of nodes) {
    if (n.node_id === id) return n;
    if (n.nodes) {
      const found = findNodeById(n.nodes, id);
      if (found) return found;
    }
  }
  return null;
}
