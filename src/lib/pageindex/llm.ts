import { AsyncLocalStorage } from 'node:async_hooks';
import { generateText, type LanguageModel, type LanguageModelUsage } from 'ai';
import { createOpenAI } from '@ai-sdk/openai';
import { createAnthropic } from '@ai-sdk/anthropic';
import { createGoogleGenerativeAI, type GoogleGenerativeAIProviderOptions } from '@ai-sdk/google';

// --- Cost tracking via AsyncLocalStorage (zero changes to pipeline call sites) ---

export interface UsageTotals {
  inputTokens: number;
  outputTokens: number;
}

const usageStorage = new AsyncLocalStorage<UsageTotals>();

function trackUsage(usage: LanguageModelUsage) {
  const store = usageStorage.getStore();
  if (store) {
    store.inputTokens += usage.inputTokens ?? 0;
    store.outputTokens += usage.outputTokens ?? 0;
  }
}

/** Run an async function while accumulating token usage from all llmCall/llmCallWithFinishReason invocations inside it. */
export function withUsageTracking<T>(fn: () => Promise<T>): Promise<{ result: T; usage: UsageTotals }> {
  const totals: UsageTotals = { inputTokens: 0, outputTokens: 0 };
  return usageStorage.run(totals, async () => {
    const result = await fn();
    return { result, usage: totals };
  });
}

// --- Model pricing (USD per 1M tokens) ---

interface ModelPricing {
  input: number;  // per 1M input tokens
  output: number; // per 1M output tokens (including thinking)
}

const MODEL_PRICING: Record<string, ModelPricing> = {
  // Google Gemini 3
  'gemini-3-flash-preview':         { input: 0.50,  output: 3.00  },
  'gemini-3-pro-preview':           { input: 1.25,  output: 10.00 },
  'gemini-3.1-pro-preview':         { input: 2.00,  output: 12.00 },
  'gemini-3.1-flash-lite-preview':  { input: 0.25,  output: 1.50  },
  // Google Gemini 2.5
  'gemini-2.5-flash':               { input: 0.30,  output: 2.50  },
  'gemini-2.5-pro':                 { input: 1.25,  output: 10.00 },
  'gemini-2.5-flash-lite':          { input: 0.10,  output: 0.40  },
  // Anthropic (per https://docs.anthropic.com/en/docs/about-claude/models)
  'claude-opus-4-6':                { input: 15.00, output: 75.00 },
  'claude-sonnet-4-6':              { input: 3.00,  output: 15.00 },
  'claude-haiku-4-5-20251001':      { input: 0.80,  output: 4.00  },
};

export function estimateCost(modelId: string, usage: UsageTotals): number {
  // Strip provider prefix (e.g. "google:gemini-3-flash-preview" -> "gemini-3-flash-preview")
  const bare = modelId.includes(':') ? modelId.split(':').pop()! : modelId;
  const pricing = MODEL_PRICING[bare];
  if (!pricing) return 0;
  return (usage.inputTokens / 1_000_000) * pricing.input
       + (usage.outputTokens / 1_000_000) * pricing.output;
}

// --- Model creation ---

/**
 * Create a language model instance from a model ID string.
 * Supports "provider:model" syntax (e.g. "anthropic:claude-sonnet-4-20250514").
 * Defaults to OpenAI if no provider prefix is given.
 */
export function createModel(modelId: string): LanguageModel {
  if (modelId.startsWith('anthropic:')) {
    const anthropic = createAnthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
    return anthropic(modelId.replace('anthropic:', ''));
  }
  if (modelId.startsWith('google:')) {
    const google = createGoogleGenerativeAI({ apiKey: process.env.GOOGLE_GENERATIVE_AI_API_KEY });
    return google(modelId.replace('google:', ''));
  }
  // Default: OpenAI
  const openai = createOpenAI({ apiKey: process.env.OPENAI_API_KEY });
  const id = modelId.startsWith('openai:') ? modelId.replace('openai:', '') : modelId;
  return openai(id);
}

// --- LLM call wrappers ---

/**
 * Replaces ChatGPT_API - simple LLM call returning text.
 * Returns "Error" sentinel on failure, matching the Python original.
 */
export async function llmCall(model: LanguageModel, prompt: string): Promise<string> {
  try {
    const { text, usage } = await generateText({
      model,
      messages: [{ role: 'user', content: prompt }],
      temperature: 0,
      maxRetries: 5,
      providerOptions: {
        google: {
          thinkingConfig: {
            thinkingLevel: 'low',
          },
        } satisfies GoogleGenerativeAIProviderOptions,
      },
    });
    trackUsage(usage);
    return text;
  } catch (error) {
    console.error('LLM call failed:', error);
    return 'Error';
  }
}

/**
 * Replaces ChatGPT_API_with_finish_reason - returns text + finish status.
 * Returns ("", "error") on failure, matching the Python original.
 */
export async function llmCallWithFinishReason(
  model: LanguageModel,
  prompt: string,
  chatHistory?: Array<{ role: 'user' | 'assistant'; content: string }>
): Promise<{ text: string; finishReason: 'max_output_reached' | 'finished' | 'error' }> {
  try {
    const messages: Array<{ role: 'user' | 'assistant'; content: string }> = chatHistory
      ? [...chatHistory, { role: 'user' as const, content: prompt }]
      : [{ role: 'user' as const, content: prompt }];

    const { text, finishReason, usage } = await generateText({
      model,
      messages,
      temperature: 0,
      maxRetries: 5,
      providerOptions: {
        google: {
          thinkingConfig: {
            thinkingLevel: 'low',
          },
        } satisfies GoogleGenerativeAIProviderOptions,
      },
    });
    trackUsage(usage);

    return {
      text,
      finishReason: finishReason === 'length' ? 'max_output_reached' : 'finished',
    };
  } catch (error) {
    console.error('LLM call with finish reason failed:', error);
    return { text: '', finishReason: 'error' };
  }
}

/** Replaces ChatGPT_API_async - identical to llmCall since TS is natively async */
export const llmCallAsync = llmCall;
