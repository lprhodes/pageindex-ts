import { NextRequest, NextResponse } from 'next/server';
import { generateText, type LanguageModel, type LanguageModelUsage } from 'ai';
import { type GoogleGenerativeAIProviderOptions } from '@ai-sdk/google';
import { connectToDatabase } from '@/lib/db/connection';
import { DocumentModel } from '@/lib/db/models/document';
import { createModel, estimateCost } from '@/lib/pageindex/llm';
import { getModelFromEnv } from '@/lib/pageindex/config';
import type { StructureNode, PageIndexResult } from '@/lib/pageindex/types';

// --- Compact node helpers ---

interface CompactNode {
  node_id: string;
  title: string;
  summary?: string;
  pages?: string;
  has_children?: boolean;
}

/** Top-level only: titles + summaries, flag if node has children */
function compactTopLevel(nodes: StructureNode[]): CompactNode[] {
  return nodes.map((n) => {
    const compact: CompactNode = { node_id: n.node_id || '', title: n.title };
    if (n.summary) compact.summary = n.summary;
    if (n.start_index && n.end_index) compact.pages = `${n.start_index}-${n.end_index}`;
    if (n.nodes && n.nodes.length > 0) compact.has_children = true;
    return compact;
  });
}

/** Get direct children of a node by ID */
function getChildrenByNodeId(nodes: StructureNode[], id: string): StructureNode[] | null {
  for (const n of nodes) {
    if (n.node_id === id) return n.nodes || null;
    if (n.nodes) {
      const found = getChildrenByNodeId(n.nodes, id);
      if (found) return found;
    }
  }
  return null;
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

// --- LLM call helper ---

const GOOGLE_PROVIDER_OPTIONS = {
  google: {
    thinkingConfig: { thinkingLevel: 'low' as const },
  } satisfies GoogleGenerativeAIProviderOptions,
};

interface LlmMatch {
  doc_id: string;
  node_id: string;
  score: number;
  relevance: string;
  expand?: boolean;
}

async function rankNodes(
  model: LanguageModel,
  query: string,
  nodesJson: string,
  isExpansion: boolean,
): Promise<{ matches: LlmMatch[]; usage: LanguageModelUsage }> {
  const expandInstruction = isExpansion
    ? `\nIf a section has_children: true and you believe its children may contain more specific relevant information, set "expand": true to drill deeper.`
    : '';

  const { text, usage } = await generateText({
    model,
    temperature: 0,
    maxRetries: 3,
    providerOptions: GOOGLE_PROVIDER_OPTIONS,
    messages: [
      {
        role: 'user',
        content: `You are a document search assistant. Given a user query and document sections (with titles and summaries), identify the most relevant sections.
${expandInstruction}
Return a JSON array ranked by relevance score (highest first):
[
  {
    "doc_id": "<document id>",
    "node_id": "<node_id>",
    "score": <0.0 to 1.0>,
    "relevance": "<brief explanation>"${isExpansion ? ',\n    "expand": true or false' : ''}
  }
]

Score guide: 1.0 = directly answers the query, 0.7-0.9 = highly relevant, 0.4-0.6 = partially relevant.
Only return sections with a score of 0.7 or above. If nothing is relevant, return an empty array [].
Directly return the JSON array. Do not output anything else.

User query: ${query}

Sections:
${nodesJson}`,
      },
    ],
  });

  let matches: LlmMatch[] = [];
  try {
    const cleaned = text.replace(/```json\s*/g, '').replace(/```\s*/g, '').trim();
    matches = JSON.parse(cleaned);
  } catch {
    // parse failure — return empty
  }

  return { matches: matches.filter(m => m.score >= 0.7), usage };
}

// --- Main search handler ---

export async function POST(request: NextRequest) {
  try {
    const { query } = await request.json();
    if (!query || typeof query !== 'string') {
      return NextResponse.json({ error: 'Query is required' }, { status: 400 });
    }

    await connectToDatabase();

    // Lightweight query: only top-level structure metadata (no text, no deep nesting)
    const docs = await DocumentModel.find({ status: 'completed' })
      .select('filename blobUrl result.doc_name result.doc_description result.structure')
      .lean();

    if (docs.length === 0) {
      return NextResponse.json({ results: [], message: 'No completed documents to search' });
    }

    // Build doc index: doc_id → { doc, result }
    const docIndex = new Map<string, { doc: any; result: PageIndexResult }>();
    const topLevelNodes: Array<{ doc_id: string; doc_name?: string; doc_description?: string; sections: CompactNode[] }> = [];

    for (const doc of docs) {
      const result = doc.result as PageIndexResult | null;
      if (!result?.structure) continue;
      const docId = (doc._id as any).toString();
      docIndex.set(docId, { doc, result });
      topLevelNodes.push({
        doc_id: docId,
        doc_name: result.doc_name,
        doc_description: result.doc_description,
        sections: compactTopLevel(result.structure),
      });
    }

    if (topLevelNodes.length === 0) {
      return NextResponse.json({ results: [], message: 'No indexed documents found' });
    }

    const modelId = getModelFromEnv();
    const model: LanguageModel = createModel(modelId);
    const startTime = Date.now();
    let totalInputTokens = 0;
    let totalOutputTokens = 0;

    // --- Pass 1: Top-level nodes ---
    const pass1 = await rankNodes(model, query, JSON.stringify(topLevelNodes, null, 2), true);
    totalInputTokens += pass1.usage.inputTokens ?? 0;
    totalOutputTokens += pass1.usage.outputTokens ?? 0;

    // Split into final results vs nodes to expand
    const finalMatches: LlmMatch[] = [];
    const toExpand: LlmMatch[] = [];

    for (const match of pass1.matches) {
      if (match.expand) {
        toExpand.push(match);
      } else {
        finalMatches.push(match);
      }
    }

    // --- Pass 2: Expand children of selected nodes ---
    if (toExpand.length > 0) {
      const expandSections: Array<{ doc_id: string; parent_node_id: string; sections: CompactNode[] }> = [];

      for (const match of toExpand) {
        const entry = docIndex.get(match.doc_id);
        if (!entry) continue;
        const children = getChildrenByNodeId(entry.result.structure, match.node_id);
        if (children && children.length > 0) {
          expandSections.push({
            doc_id: match.doc_id,
            parent_node_id: match.node_id,
            sections: compactTopLevel(children),
          });
        } else {
          // Leaf node — no children to expand, keep as final
          finalMatches.push(match);
        }
      }

      if (expandSections.length > 0) {
        const pass2 = await rankNodes(model, query, JSON.stringify(expandSections, null, 2), true);
        totalInputTokens += pass2.usage.inputTokens ?? 0;
        totalOutputTokens += pass2.usage.outputTokens ?? 0;

        // Recurse one more level if needed
        const pass2Final: LlmMatch[] = [];
        const toExpand2: LlmMatch[] = [];

        for (const match of pass2.matches) {
          if (match.expand) {
            toExpand2.push(match);
          } else {
            pass2Final.push(match);
          }
        }

        finalMatches.push(...pass2Final);

        // --- Pass 3 (final): one more expansion level ---
        if (toExpand2.length > 0) {
          const expandSections2: Array<{ doc_id: string; parent_node_id: string; sections: CompactNode[] }> = [];

          for (const match of toExpand2) {
            const entry = docIndex.get(match.doc_id);
            if (!entry) continue;
            const children = getChildrenByNodeId(entry.result.structure, match.node_id);
            if (children && children.length > 0) {
              expandSections2.push({
                doc_id: match.doc_id,
                parent_node_id: match.node_id,
                sections: compactTopLevel(children),
              });
            } else {
              finalMatches.push(match);
            }
          }

          if (expandSections2.length > 0) {
            const pass3 = await rankNodes(model, query, JSON.stringify(expandSections2, null, 2), false);
            totalInputTokens += pass3.usage.inputTokens ?? 0;
            totalOutputTokens += pass3.usage.outputTokens ?? 0;
            finalMatches.push(...pass3.matches);
          }
        }
      }
    }

    // --- Resolve matches to full node data ---
    const matchedDocIds = [...new Set(finalMatches.map(m => m.doc_id))];
    const fullDocs = matchedDocIds.length > 0
      ? await DocumentModel.find({ _id: { $in: matchedDocIds } })
          .select('filename blobUrl result')
          .lean()
      : [];

    const results = finalMatches
      .sort((a, b) => b.score - a.score)
      .map((match) => {
        const doc = fullDocs.find((d) => (d._id as any).toString() === match.doc_id);
        if (!doc) return null;
        const result = doc.result as PageIndexResult | null;
        if (!result?.structure) return null;
        const node = findNodeById(result.structure, match.node_id);
        if (!node) return null;
        return {
          doc_id: match.doc_id,
          doc_name: result.doc_name,
          filename: doc.filename,
          blobUrl: (doc as any).blobUrl,
          node_id: node.node_id,
          title: node.title,
          summary: node.summary,
          text: node.text,
          start_index: node.start_index,
          end_index: node.end_index,
          score: match.score,
          relevance: match.relevance,
        };
      })
      .filter(Boolean);

    const durationMs = Date.now() - startTime;
    const costUsd = estimateCost(modelId, {
      inputTokens: totalInputTokens,
      outputTokens: totalOutputTokens,
    });

    return NextResponse.json({
      results,
      meta: {
        durationMs,
        inputTokens: totalInputTokens,
        outputTokens: totalOutputTokens,
        estimatedCostUsd: costUsd,
        passes: toExpand.length > 0 ? (finalMatches.length > pass1.matches.length ? 3 : 2) : 1,
      },
    });
  } catch (error) {
    console.error('Search error:', error);
    return NextResponse.json({ error: 'Search failed' }, { status: 500 });
  }
}
