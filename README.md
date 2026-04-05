# PageIndex-TS

A TypeScript port and extension of [VectifyAI/PageIndex](https://github.com/VectifyAI/PageIndex) — a vectorless, reasoning-based RAG system that builds hierarchical tree indices from documents and uses LLMs to reason over them for retrieval.

## What's Different from the Original

The original PageIndex is a Python library that builds hierarchical tree indices from PDFs using LLM-powered TOC detection and structure extraction. It does **not** include any search or retrieval functionality — it only produces the index.

This TypeScript version is a full-stack web application that ports the indexing pipeline and adds:

### Search / Retrieval (New)

The original repo has no search implementation. This project adds a multi-pass, LLM-driven tree search that navigates the index hierarchy without embeddings or vector databases:

1. **Top-level ranking** — All document root sections (with titles, summaries, and page ranges) are sent to the LLM alongside the query. The LLM scores relevance (0.0–1.0) and flags sections to expand.
2. **Child expansion** — Sections marked for expansion have their children sent to the LLM for re-ranking. This drills deeper into the tree only where relevant.
3. **Final resolution** — After up to 3 passes of expansion, matched node IDs are resolved to full content (text, summaries, page ranges).

This approach is architecturally distinctive: search is entirely LLM-reasoning against the tree's summaries, not vector similarity. The hierarchical structure means the LLM only sees compact summaries during navigation, keeping token costs low.

### Multi-Provider LLM Support

The original uses OpenAI only. This version supports **OpenAI**, **Anthropic (Claude)**, and **Google (Gemini)** via the [Vercel AI SDK](https://sdk.vercel.ai), configurable with a `provider:model` string syntax.

### Web Application

Built with Next.js 15 (App Router) and deployed on Vercel:

- **Document upload** — PDFs and Markdown files uploaded to Vercel Blob
- **Async processing queue** — Documents are indexed in the background via a cron-triggered processor with atomic MongoDB-based locking
- **Document library** — Browse all indexed documents with status tracking
- **Search interface** — Query across all documents with scored results, token usage, and cost estimation
- **Benchmarks** — Run indexing quality and FinanceBench end-to-end QA evaluations from the UI

### Other Additions

- **Markdown indexing** — `mdToTree()` builds trees from Markdown header hierarchy with optional section thinning
- **Token usage tracking** — Per-request token counts and cost estimates via `AsyncLocalStorage`
- **Eval suite** — CLI-driven benchmarking with indexing accuracy metrics (title match, page range accuracy), FinanceBench QA with LLM-as-judge, and retrieval recall/precision

## Getting Started

### Prerequisites

- Node.js 18+
- MongoDB instance
- At least one LLM API key (OpenAI, Anthropic, or Google)
- [Vercel Blob](https://vercel.com/docs/storage/vercel-blob) token (for file storage)

### Setup

```bash
# Install dependencies
npm install

# Copy environment template and fill in your keys
cp .env.example .env.local

# Run locally
npm run dev
```

### Environment Variables

See `.env.example` for all required variables. At minimum you need:

- One LLM API key (`OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, or `GOOGLE_GENERATIVE_AI_API_KEY`)
- `MONGODB_URI` — connection string for document storage
- `BLOB_READ_WRITE_TOKEN` — Vercel Blob storage token

### Running Evals

```bash
# Full eval suite
npm run eval

# Quick run
npm run eval:quick

# Individual suites
npm run eval:indexing
npm run eval:financebench
```

## Tech Stack

- **Framework**: Next.js 15, React 19, TypeScript
- **LLM**: Vercel AI SDK with OpenAI, Anthropic, Google providers
- **Storage**: MongoDB (Mongoose), Vercel Blob
- **PDF Parsing**: pdf-parse
- **Token Counting**: gpt-tokenizer
- **Deployment**: Vercel

## License

See the [original PageIndex repo](https://github.com/VectifyAI/PageIndex) for licensing terms.
