export interface ModelConfig {
  id: string;           // Display name e.g. "gemini-3-flash/low"
  provider: string;     // "google" | "openai" | "anthropic"
  model: string;        // Model ID e.g. "gemini-3-flash-preview"
  thinkingLevel?: 'minimal' | 'low' | 'medium' | 'high'; // Gemini only
}

export interface TreeCompareResult {
  nodeCountExpected: number;
  nodeCountActual: number;
  nodeCountDiff: number;
  titleMatchRate: number;       // Fuzzy match of titles (0-1)
  pageRangeAccuracy: number;    // Exact match of start_index/end_index (0-1)
  structureDepthExpected: number;
  structureDepthActual: number;
  missingTitles: string[];
  extraTitles: string[];
}

export interface IndexingBenchmarkResult {
  model: ModelConfig;
  document: string;
  treeCompare: TreeCompareResult;
  usage: { inputTokens: number; outputTokens: number };
  estimatedCostUsd: number;
  durationMs: number;
  error?: string;
}

export interface RetrievalBenchmarkResult {
  model: ModelConfig;
  questionId: string;
  question: string;
  evidencePageNum: number;
  retrievedPages: number[];
  recall: number;             // Was evidence page in retrieved pages?
  precision: number;          // How focused was retrieval?
  score: number;
  durationMs: number;
}

export interface AnswerJudgement {
  correct: boolean;
  judgeModel: string;
  reasoning?: string;
}

export interface FinanceBenchResult {
  model: ModelConfig;
  questionId: string;
  question: string;
  goldAnswer: string;
  generatedAnswer: string;
  judgement: AnswerJudgement;
  retrievalPages: number[];
  evidencePageNum: number;
  durationMs: number;
  usage: { inputTokens: number; outputTokens: number };
  estimatedCostUsd: number;
}

export interface BenchmarkSuite {
  runId: string;
  timestamp: string;
  results: {
    indexing: IndexingBenchmarkResult[];
    retrieval: RetrievalBenchmarkResult[];
    financebench: FinanceBenchResult[];
  };
  summary: BenchmarkSummary;
}

export interface BenchmarkSummary {
  models: Array<{
    model: ModelConfig;
    indexing: { avgTitleMatchRate: number; avgPageRangeAccuracy: number; avgCostUsd: number; avgDurationMs: number };
    retrieval: { avgRecall: number; avgPrecision: number };
    financebench: { accuracy: number; totalQuestions: number; totalCostUsd: number };
  }>;
}

export interface FinanceBenchQuestion {
  financebench_id: string;
  company: string;
  doc_name: string;
  question: string;
  answer: string;
  justification: string;
  evidence: Array<{
    evidence_text: string;
    doc_name: string;
    evidence_page_num: number;
    evidence_text_full_page: string;
  }>;
}
