import { connectToDatabase } from '../db/connection';
import { DocumentModel, type IDocument } from '../db/models/document';
import { pageIndex, mdToTree, createModel, loadConfig } from '../pageindex';
import crypto from 'crypto';

const LOCK_TIMEOUT_MS = parseInt(process.env.PAGEINDEX_LOCK_TIMEOUT_MS || '300000', 10); // 5 min default
const BATCH_SIZE = parseInt(process.env.PAGEINDEX_BATCH_SIZE || '3', 10);

/**
 * Acquire a batch of documents for processing using atomic findOneAndUpdate.
 * This prevents race conditions - only one worker can lock a given document.
 */
async function acquireDocuments(workerId: string): Promise<IDocument[]> {
  await connectToDatabase();
  const acquired: IDocument[] = [];
  const now = new Date();
  const staleThreshold = new Date(now.getTime() - LOCK_TIMEOUT_MS);

  for (let i = 0; i < BATCH_SIZE; i++) {
    // Atomically find and lock one document that is either:
    // 1. pending and not locked, OR
    // 2. processing but with a stale lock (lock expired)
    const doc = await DocumentModel.findOneAndUpdate(
      {
        $or: [
          { status: 'pending', lockedAt: null },
          { status: 'processing', lockedAt: { $lt: staleThreshold } },
        ],
        attempts: { $lt: 3 },
      },
      {
        $set: {
          status: 'processing',
          lockedAt: now,
          lockedBy: workerId,
        },
        $inc: { attempts: 1 },
      },
      {
        new: true,
        sort: { createdAt: 1 }, // FIFO ordering
      }
    );

    if (!doc) break;
    acquired.push(doc);
  }

  return acquired;
}

function isMarkdownFile(filename: string): boolean {
  const lower = filename.toLowerCase();
  return lower.endsWith('.md') || lower.endsWith('.markdown');
}

/**
 * Process a single document: download from blob, run pageIndex or mdToTree, save result.
 */
async function processDocument(doc: IDocument): Promise<void> {
  try {
    const response = await fetch(doc.blobUrl);
    if (!response.ok) {
      throw new Error(`Failed to download blob: ${response.status} ${response.statusText}`);
    }
    const arrayBuffer = await response.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    let result;
    if (isMarkdownFile(doc.filename)) {
      // Markdown processing
      const markdownContent = buffer.toString('utf-8');
      const opt = loadConfig();
      const model = createModel(opt.model);
      result = await mdToTree(markdownContent, doc.filename, model, {
        ifAddNodeSummary: opt.if_add_node_summary,
        ifAddDocDescription: opt.if_add_doc_description,
        ifAddNodeText: opt.if_add_node_text,
        ifAddNodeId: opt.if_add_node_id,
      });
    } else {
      // PDF processing
      result = await pageIndex(buffer, doc.filename);
    }

    await DocumentModel.findByIdAndUpdate(doc._id, {
      $set: {
        status: 'completed',
        result,
        lockedAt: null,
        lockedBy: null,
        error: null,
      },
    });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    const shouldRetry = (doc.attempts || 0) < (doc.maxAttempts || 3);

    await DocumentModel.findByIdAndUpdate(doc._id, {
      $set: {
        status: shouldRetry ? 'pending' : 'failed',
        error: errorMessage,
        lockedAt: null,
        lockedBy: null,
      },
    });
  }
}

/**
 * Main queue processing function. Called by the cron job.
 * Acquires documents atomically and processes them.
 */
export async function processQueue(): Promise<{
  processed: number;
  succeeded: number;
  failed: number;
}> {
  const workerId = `worker-${crypto.randomUUID().slice(0, 8)}`;
  const documents = await acquireDocuments(workerId);

  if (documents.length === 0) {
    return { processed: 0, succeeded: 0, failed: 0 };
  }

  const results = await Promise.allSettled(documents.map(doc => processDocument(doc)));
  let succeeded = 0;
  let failed = 0;
  for (const r of results) {
    if (r.status === 'fulfilled') succeeded++;
    else failed++;
  }

  return { processed: documents.length, succeeded, failed };
}
