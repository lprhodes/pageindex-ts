import { generateText, type LanguageModel } from 'ai';
import { createOpenAI } from '@ai-sdk/openai';
import { createAnthropic } from '@ai-sdk/anthropic';
import { createGoogleGenerativeAI, type GoogleGenerativeAIProviderOptions } from '@ai-sdk/google';
import type { ModelConfig } from './types';

export function createModelFromConfig(config: ModelConfig): LanguageModel {
  switch (config.provider) {
    case 'google': {
      const google = createGoogleGenerativeAI({ apiKey: process.env.GOOGLE_GENERATIVE_AI_API_KEY });
      return google(config.model);
    }
    case 'openai': {
      const openai = createOpenAI({ apiKey: process.env.OPENAI_API_KEY });
      return openai(config.model);
    }
    case 'anthropic': {
      const anthropic = createAnthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
      return anthropic(config.model);
    }
    default:
      throw new Error(`Unknown provider: ${config.provider}`);
  }
}

export function buildProviderOptions(config: ModelConfig) {
  if (config.provider === 'google' && config.thinkingLevel) {
    return {
      google: {
        thinkingConfig: { thinkingLevel: config.thinkingLevel },
      } satisfies GoogleGenerativeAIProviderOptions,
    } as const;
  }
  return undefined;
}

/** LLM call with provider-specific options. Returns text + usage. */
export async function evalLlmCall(
  config: ModelConfig,
  model: LanguageModel,
  prompt: string
): Promise<{ text: string; inputTokens: number; outputTokens: number }> {
  const { text, usage } = await generateText({
    model,
    messages: [{ role: 'user', content: prompt }],
    temperature: 0,
    maxRetries: 3,
    providerOptions: buildProviderOptions(config),
  });
  return {
    text,
    inputTokens: usage.inputTokens ?? 0,
    outputTokens: usage.outputTokens ?? 0,
  };
}
