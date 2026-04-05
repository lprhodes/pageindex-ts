import { NextRequest, NextResponse } from 'next/server';
import { handleUpload, type HandleUploadBody } from '@vercel/blob/client';
import { connectToDatabase } from '@/lib/db/connection';
import { DocumentModel } from '@/lib/db/models/document';

export async function POST(request: NextRequest) {
  const body = (await request.json()) as HandleUploadBody;

  try {
    const jsonResponse = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async (pathname, clientPayload) => {
        // Validate auth
        const password = process.env.APP_PASSWORD || 'diolog-now';
        if (clientPayload !== password) {
          throw new Error('Unauthorized');
        }
        // Validate file type
        const lower = pathname.toLowerCase();
        if (!lower.endsWith('.pdf') && !lower.endsWith('.md') && !lower.endsWith('.markdown')) {
          throw new Error('Only PDF and Markdown files are supported');
        }
        return {
          allowedContentTypes: [
            'application/pdf',
            'text/markdown',
            'text/x-markdown',
            'text/plain',
            'application/octet-stream',
          ],
          maximumSizeInBytes: 100 * 1024 * 1024, // 100MB
        };
      },
      onUploadCompleted: async ({ blob }) => {
        // Create document record in MongoDB
        const filename = blob.pathname.replace(/^documents\/\d+-/, '');
        await connectToDatabase();
        await DocumentModel.create({
          filename,
          blobUrl: blob.url,
          status: 'pending',
        });
      },
    });

    return NextResponse.json(jsonResponse);
  } catch (error) {
    console.error('Upload error:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to upload document' },
      { status: 500 }
    );
  }
}
