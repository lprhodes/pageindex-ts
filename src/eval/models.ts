import type { ModelConfig } from './types';

/**
 * All model/provider/thinking level combinations to benchmark.
 */
export const BENCHMARK_MODELS: ModelConfig[] = [
  // Google Gemini 3 Flash
  { id: 'gemini-3-flash/low',          provider: 'google',    model: 'gemini-3-flash-preview',        thinkingLevel: 'low' },
  { id: 'gemini-3-flash/high',         provider: 'google',    model: 'gemini-3-flash-preview',        thinkingLevel: 'high' },

  // Google Gemini 3.1 Flash Lite
  { id: 'gemini-3.1-flash-lite/low',   provider: 'google',    model: 'gemini-3.1-flash-lite-preview', thinkingLevel: 'low' },
  { id: 'gemini-3.1-flash-lite/high',  provider: 'google',    model: 'gemini-3.1-flash-lite-preview', thinkingLevel: 'high' },

  // Google Gemini 3.1 Pro
  { id: 'gemini-3.1-pro/low',          provider: 'google',    model: 'gemini-3.1-pro-preview',        thinkingLevel: 'low' },
  { id: 'gemini-3.1-pro/high',         provider: 'google',    model: 'gemini-3.1-pro-preview',        thinkingLevel: 'high' },

  // Anthropic
  { id: 'claude-sonnet-4.6',           provider: 'anthropic', model: 'claude-sonnet-4-6' },
  { id: 'claude-haiku-4.5',            provider: 'anthropic', model: 'claude-haiku-4-5-20251001' },
  { id: 'claude-opus-4.6',             provider: 'anthropic', model: 'claude-opus-4-6' },
];

/** Subset for quick smoke tests */
export const QUICK_MODELS: ModelConfig[] = [
  { id: 'gemini-3-flash/low', provider: 'google', model: 'gemini-3-flash-preview', thinkingLevel: 'low' },
];
