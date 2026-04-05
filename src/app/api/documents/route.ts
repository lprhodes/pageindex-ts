import { NextResponse } from 'next/server';
import { connectToDatabase } from '@/lib/db/connection';
import { DocumentModel } from '@/lib/db/models/document';

export async function GET() {
  try {
    await connectToDatabase();
    const documents = await DocumentModel.find()
      .sort({ createdAt: -1 })
      .select('filename blobUrl status createdAt updatedAt error attempts result.usage')
      .limit(100)
      .lean();

    return NextResponse.json({ documents });
  } catch (error) {
    console.error('List documents error:', error);
    return NextResponse.json({ error: 'Failed to list documents' }, { status: 500 });
  }
}
