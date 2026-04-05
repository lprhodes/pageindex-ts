import mongoose, { Schema, type Document as MongoDocument } from 'mongoose';

export type DocumentStatus = 'pending' | 'processing' | 'completed' | 'failed';

export interface IDocument extends MongoDocument {
  filename: string;
  blobUrl: string;
  status: DocumentStatus;
  lockedAt: Date | null;
  lockedBy: string | null;
  result: Record<string, unknown> | null;
  error: string | null;
  createdAt: Date;
  updatedAt: Date;
  attempts: number;
  maxAttempts: number;
}

const DocumentSchema = new Schema<IDocument>(
  {
    filename: { type: String, required: true },
    blobUrl: { type: String, required: true },
    status: {
      type: String,
      enum: ['pending', 'processing', 'completed', 'failed'],
      default: 'pending',
      index: true,
    },
    lockedAt: { type: Date, default: null },
    lockedBy: { type: String, default: null },
    result: { type: Schema.Types.Mixed, default: null },
    error: { type: String, default: null },
    attempts: { type: Number, default: 0 },
    maxAttempts: { type: Number, default: 3 },
  },
  { timestamps: true }
);

// Compound index for efficient queue queries
DocumentSchema.index({ status: 1, createdAt: 1 });
// Index for stale lock detection
DocumentSchema.index({ status: 1, lockedAt: 1 });

export const DocumentModel =
  (mongoose.models.Document as mongoose.Model<IDocument>) ||
  mongoose.model<IDocument>('Document', DocumentSchema, 'pageindex_documents');
