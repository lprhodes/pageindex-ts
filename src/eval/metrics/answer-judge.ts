import type { LanguageModel } from 'ai';
import type { ModelConfig, AnswerJudgement } from '../types';
import { evalLlmCall, createModelFromConfig } from '../model-factory';

/**
 * LLM-as-judge: check if a generated answer is equivalent to the gold answer.
 * Based on the FinanceBench eval.py methodology with lenient criteria.
 */
const JUDGE_PROMPT = (question: string, goldAnswer: string, generatedAnswer: string) => `
You are a financial expert evaluating whether two answers to a financial question are equivalent.

Question: ${question}

Gold Answer: ${goldAnswer}

Generated Answer: ${generatedAnswer}

Apply lenient criteria:
- Rounding differences are acceptable
- Fractions, percentages, and numeric equivalents are the same (e.g., "11 of 14" = "79%")
- Superset answers are acceptable (more detail is fine)
- Same conclusion/rationale counts as correct
- Minor wording differences are fine if the meaning is the same

Return a JSON object:
{
  "correct": true or false,
  "reasoning": "<brief explanation>"
}
Directly return the JSON. Do not output anything else.`;

export async function judgeAnswer(
  judgeConfig: ModelConfig,
  question: string,
  goldAnswer: string,
  generatedAnswer: string
): Promise<AnswerJudgement> {
  const model = createModelFromConfig(judgeConfig);
  const { text } = await evalLlmCall(
    judgeConfig,
    model,
    JUDGE_PROMPT(question, goldAnswer, generatedAnswer)
  );

  try {
    const cleaned = text.replace(/```json\s*/g, '').replace(/```\s*/g, '').trim();
    const parsed = JSON.parse(cleaned);
    return {
      correct: parsed.correct === true,
      judgeModel: judgeConfig.id,
      reasoning: parsed.reasoning,
    };
  } catch {
    return { correct: false, judgeModel: judgeConfig.id, reasoning: 'Failed to parse judge response' };
  }
}

/**
 * Hybrid judging: run multiple judge models and accept if ANY says correct.
 * Matches the eval.py approach of reducing false negatives.
 */
export async function judgeAnswerHybrid(
  judgeConfigs: ModelConfig[],
  question: string,
  goldAnswer: string,
  generatedAnswer: string
): Promise<AnswerJudgement> {
  const results = await Promise.allSettled(
    judgeConfigs.map(c => judgeAnswer(c, question, goldAnswer, generatedAnswer))
  );

  for (const result of results) {
    if (result.status === 'fulfilled' && result.value.correct) {
      return result.value;
    }
  }

  // All judges said incorrect (or failed) — return the first successful one
  for (const result of results) {
    if (result.status === 'fulfilled') return result.value;
  }

  return { correct: false, judgeModel: 'none', reasoning: 'All judge models failed' };
}
