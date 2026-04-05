import { encode } from 'gpt-tokenizer';

/**
 * Count the number of tokens in a string using the GPT tokenizer.
 * Returns 0 for null, undefined, or empty strings.
 */
export function countTokens(text: string | null | undefined): number {
  if (!text) return 0;
  return encode(text).length;
}
