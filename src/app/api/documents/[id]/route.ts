import { NextRequest, NextResponse } from 'next/server';
import { del } from '@vercel/blob';
import { connectToDatabase } from '@/lib/db/connection';
import { DocumentModel } from '@/lib/db/models/document';

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    await connectToDatabase();
    const doc = await DocumentModel.findById(id).lean();

    if (!doc) {
      return NextResponse.json({ error: 'Document not found' }, { status: 404 });
    }

    return NextResponse.json({ document: doc });
  } catch (error) {
    console.error('Get document error:', error);
    return NextResponse.json({ error: 'Failed to get document' }, { status: 500 });
  }
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    await connectToDatabase();
    const doc = await DocumentModel.findById(id);

    if (!doc) {
      return NextResponse.json({ error: 'Document not found' }, { status: 404 });
    }

    // Delete from Vercel Blob
    if (doc.blobUrl) {
      try {
        await del(doc.blobUrl);
      } catch (error) {
        console.error('Blob deletion failed (continuing):', error);
      }
    }

    // Delete from MongoDB
    await DocumentModel.findByIdAndDelete(id);

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Delete document error:', error);
    return NextResponse.json({ error: 'Failed to delete document' }, { status: 500 });
  }
}
