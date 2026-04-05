import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';

export const dynamic = 'force-dynamic';

const MODELS = [
  { id: 'gemini-3-flash/low',          provider: 'google',    model: 'gemini-3-flash-preview',        thinkingLevel: 'low' },
  { id: 'gemini-3-flash/high',         provider: 'google',    model: 'gemini-3-flash-preview',        thinkingLevel: 'high' },
  { id: 'gemini-3.1-flash-lite/low',   provider: 'google',    model: 'gemini-3.1-flash-lite-preview', thinkingLevel: 'low' },
  { id: 'gemini-3.1-flash-lite/high',  provider: 'google',    model: 'gemini-3.1-flash-lite-preview', thinkingLevel: 'high' },
  { id: 'gemini-3.1-pro/low',          provider: 'google',    model: 'gemini-3.1-pro-preview',        thinkingLevel: 'low' },
  { id: 'gemini-3.1-pro/high',         provider: 'google',    model: 'gemini-3.1-pro-preview',        thinkingLevel: 'high' },
  { id: 'claude-sonnet-4.6',           provider: 'anthropic', model: 'claude-sonnet-4-6' },
  { id: 'claude-haiku-4.5',            provider: 'anthropic', model: 'claude-haiku-4-5-20251001' },
  { id: 'claude-opus-4.6',             provider: 'anthropic', model: 'claude-opus-4-6' },
];

export async function GET() {
  const testsDir = path.resolve(process.cwd(), '../tests');
  const resultsDir = path.join(testsDir, 'results');

  let documents: string[] = [];
  try {
    documents = fs.readdirSync(resultsDir)
      .filter(f => f.endsWith('_structure.json'))
      .map(f => f.replace('_structure.json', ''))
      .filter(name => fs.existsSync(path.join(testsDir, 'pdfs', `${name}.pdf`)));
  } catch { /* tests dir may not exist in production */ }

  return NextResponse.json({ models: MODELS, documents });
}
