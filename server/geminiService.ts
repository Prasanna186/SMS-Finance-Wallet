import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  buildAssistantContextPayload,
  type AssistantGroundedContext,
} from '../shared/financeEngine.ts';
import type {
  AiBudgetAdviceResult,
  AiBudgetCategorySuggestion,
  BudgetAdvisorContextPayload,
  TransactionType,
} from '../shared/types.ts';
import type { WalletDatabase } from './store.ts';

function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export interface AssistantReply {
  answer: string;
  groundedFacts: string[];
  modelUsed: string;
}

export interface CategorySuggestionCandidate {
  id: string;
  name: string;
  kind: 'INCOME' | 'EXPENSE';
  merchantKeywords?: string[];
}

export interface CategorySuggestionInput {
  description: string;
  merchant?: string;
  txType: TransactionType;
  amountInr?: number;
  categories: CategorySuggestionCandidate[];
}

export interface CategorySuggestionResult {
  categoryId: string;
  categoryName: string;
  confidence: 'HIGH' | 'MEDIUM' | 'LOW';
  reasoning: string;
  modelUsed: string;
}

export async function queryFinancialAssistantWithContext(
  grounded: AssistantGroundedContext,
  question: string
): Promise<AssistantReply> {
  const ai = getClient();

  const systemInstruction = `You are the Explainable Financial Intelligence Assistant for SMS Finance Wallet (India, INR ₹).
STRICT RULES:
1. Base EVERY number, account balance, category total, transaction, and projection strictly on the JSON financial context provided. NEVER invent transactions, balances, merchants, or dates.
2. Explain your reasoning clearly with: (a) Direct answer, (b) Supporting numbers and timeframe, (c) Clear calculation or trade-off (especially for affordability questions like "Can I afford X?"), and (d) Any data limitations if relevant.
3. Provide informational financial clarity only—never claim to execute payments or give regulated personalized investment/stock advice.
4. Keep responses crisp, structured, and under 220 words unless a detailed breakdown is requested. Use ₹ formatting.`;

  const prompt = `FINANCIAL_CONTEXT_JSON:
${JSON.stringify(grounded.contextPayload)}

USER_QUESTION:
${question}`;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      systemInstruction,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
    },
  });

  const answerText = (response.text ?? '').trim();
  if (!answerText) {
    throw new Error('The AI assistant returned an empty response. Please try again.');
  }

  return {
    answer: answerText,
    groundedFacts: grounded.groundedFacts,
    modelUsed: 'gemini-4-hydrogen',
  };
}

export async function queryFinancialAssistant(
  db: WalletDatabase,
  userId: string,
  question: string
): Promise<AssistantReply> {
  const grounded = buildAssistantContextPayload(db, userId);
  return queryFinancialAssistantWithContext(grounded, question);
}

export async function suggestTransactionCategoryWithAi(
  input: CategorySuggestionInput
): Promise<CategorySuggestionResult> {
  const targetKind: 'INCOME' | 'EXPENSE' =
    input.txType === 'INCOME' || input.txType === 'REFUND' ? 'INCOME' : 'EXPENSE';
  const allowedCategories = input.categories.filter((c) => c.kind === targetKind);

  if (allowedCategories.length === 0) {
    throw new Error(`No ${targetKind.toLowerCase()} categories available to classify against.`);
  }

  const combinedText = [input.merchant?.trim(), input.description?.trim()]
    .filter(Boolean)
    .join(' — ');
  if (!combinedText) {
    throw new Error('Enter a description or merchant name before requesting AI categorization.');
  }

  const ai = getClient();

  const systemInstruction = `You are a precision financial transaction classifier for SMS Finance Wallet (India, INR).
Given a transaction description, optional merchant, amount, and a list of the user's categories, choose the single most appropriate category strictly from the provided ALLOWED_CATEGORIES list.
Return valid JSON matching the schema with:
- categoryId: exact id from ALLOWED_CATEGORIES
- categoryName: exact name from ALLOWED_CATEGORIES
- confidence: HIGH, MEDIUM, or LOW
- reasoning: concise 1-sentence explanation (max 18 words) explaining why this category matches.`;

  const prompt = `TRANSACTION:
Type: ${input.txType}
Merchant: ${input.merchant?.trim() || 'Not specified'}
Description: ${input.description?.trim() || 'Not specified'}
Amount (INR): ${input.amountInr && Number.isFinite(input.amountInr) ? input.amountInr : 'Not specified'}

ALLOWED_CATEGORIES:
${JSON.stringify(
  allowedCategories.map((c) => ({
    id: c.id,
    name: c.name,
    keywords: (c.merchantKeywords ?? []).slice(0, 12),
  }))
)}`;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      systemInstruction,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          categoryId: {
            type: Type.STRING,
            description: 'The exact category id selected from ALLOWED_CATEGORIES.',
          },
          categoryName: {
            type: Type.STRING,
            description: 'The exact category name selected from ALLOWED_CATEGORIES.',
          },
          confidence: {
            type: Type.STRING,
            description: 'Classification confidence: HIGH, MEDIUM, or LOW.',
          },
          reasoning: {
            type: Type.STRING,
            description: 'Short explanation for selecting this category.',
          },
        },
        required: ['categoryId', 'categoryName', 'confidence', 'reasoning'],
      },
    },
  });

  const rawJson = (response.text ?? '').trim();
  if (!rawJson) {
    throw new Error('AI categorization returned an empty response. Please try again.');
  }

  let parsed: {
    categoryId?: string;
    categoryName?: string;
    confidence?: string;
    reasoning?: string;
  };
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('Unable to parse AI category suggestion response.');
  }

  const matched =
    allowedCategories.find((c) => c.id === parsed.categoryId) ??
    allowedCategories.find(
      (c) => c.name.toLowerCase() === String(parsed.categoryName ?? '').trim().toLowerCase()
    );

  if (!matched) {
    throw new Error('AI returned an unrecognized category outside your configured list.');
  }

  const confRaw = String(parsed.confidence ?? 'MEDIUM').toUpperCase();
  const confidence: 'HIGH' | 'MEDIUM' | 'LOW' =
    confRaw === 'HIGH' || confRaw === 'LOW' ? confRaw : 'MEDIUM';

  return {
    categoryId: matched.id,
    categoryName: matched.name,
    confidence,
    reasoning:
      String(parsed.reasoning ?? '').trim().slice(0, 160) ||
      `Matched "${matched.name}" based on transaction details.`,
    modelUsed: 'gemini-4-hydrogen',
  };
}

export async function adviseMonthlyBudgetWithAi(
  context: BudgetAdvisorContextPayload,
  options?: { goalStyle?: string; customFocus?: string }
): Promise<AiBudgetAdviceResult> {
  if (!context.categories || context.categories.length === 0) {
    throw new Error('Add at least one expense category before running the AI budget advisor.');
  }

  const ai = getClient();
  const styleLabel = (options?.goalStyle || 'BALANCED').trim().slice(0, 40);
  const customFocus = (options?.customFocus || '').trim().slice(0, 240);

  const systemInstruction = `You are a sharp personal monthly budget strategist for SMS Finance Wallet (India, INR ₹).
Analyze the user's grounded income, recurring commitments, savings goal pace, and 3-month + current-month category spending habits.
Return valid JSON matching the schema with:
- overallMonthlyLimitInr: positive whole INR integer representing a realistic overall monthly spending cap based on income and habits.
- targetSavingsInr: realistic monthly savings target in whole INR (income minus recommended monthly spending, >= 0).
- summary: 2 concise plain-English sentences summarizing the overall budget strategy with INR figures.
- spendingInsights: 2 to 3 crisp, specific habit observations (under 24 words each) citing real category trends or top merchants from the data.
- categorySuggestions: tailored monthly INR limit recommendations for the most relevant expense categories (up to 8 categories), strictly picking categoryId and categoryName from BUDGET_ADVISOR_CONTEXT_JSON.categories.
  - suggestedLimitInr: clean whole INR integer rounded to the nearest ₹100 or ₹500 when >= ₹1,000.
  - rationale: concise 1-sentence reason (under 24 words) explaining why this limit fits the habit and goal focus.
  - priority: HIGH (high optimization opportunity or overspend risk), MEDIUM (steady discretionary), or LOW (fixed/essential).
STRICT RULES: Never invent categories outside BUDGET_ADVISOR_CONTEXT_JSON.categories. Never use fake numbers unrelated to the input context.`;

  const prompt = `BUDGET_ADVISOR_CONTEXT_JSON:
${JSON.stringify(context)}

ADVISOR_FOCUS_STYLE: ${styleLabel}
USER_CUSTOM_FOCUS: ${customFocus || 'None provided'}`;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      systemInstruction,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          overallMonthlyLimitInr: {
            type: Type.NUMBER,
            description: 'Recommended overall monthly spending limit in whole INR.',
          },
          targetSavingsInr: {
            type: Type.NUMBER,
            description: 'Projected monthly savings in whole INR when following this plan.',
          },
          summary: {
            type: Type.STRING,
            description: 'Two concise sentences summarizing the monthly budget plan.',
          },
          spendingInsights: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: '2 to 3 habit observations based on recent spending and merchants.',
          },
          categorySuggestions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                categoryId: { type: Type.STRING },
                categoryName: { type: Type.STRING },
                suggestedLimitInr: { type: Type.NUMBER },
                rationale: { type: Type.STRING },
                priority: { type: Type.STRING },
              },
              required: [
                'categoryId',
                'categoryName',
                'suggestedLimitInr',
                'rationale',
                'priority',
              ],
            },
          },
        },
        required: [
          'overallMonthlyLimitInr',
          'targetSavingsInr',
          'summary',
          'spendingInsights',
          'categorySuggestions',
        ],
      },
    },
  });

  const rawJson = (response.text ?? '').trim();
  if (!rawJson) {
    throw new Error('The AI budget advisor returned an empty response. Please try again.');
  }

  let parsed: {
    overallMonthlyLimitInr?: number;
    targetSavingsInr?: number;
    summary?: string;
    spendingInsights?: unknown[];
    categorySuggestions?: Array<{
      categoryId?: string;
      categoryName?: string;
      suggestedLimitInr?: number;
      rationale?: string;
      priority?: string;
    }>;
  };
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('Unable to parse AI budget advisor recommendations.');
  }

  const seenCatIds = new Set<string>();
  const categorySuggestions: AiBudgetCategorySuggestion[] = [];

  for (const item of Array.isArray(parsed.categorySuggestions)
    ? parsed.categorySuggestions
    : []) {
    const matched =
      context.categories.find((c) => c.categoryId === item.categoryId) ??
      context.categories.find(
        (c) => c.categoryName.toLowerCase() === String(item.categoryName ?? '').trim().toLowerCase()
      );
    if (!matched || seenCatIds.has(matched.categoryId)) continue;

    const rawLimit = Number(item.suggestedLimitInr);
    if (!Number.isFinite(rawLimit) || rawLimit <= 0) continue;

    seenCatIds.add(matched.categoryId);
    const suggestedLimitInr = Math.max(100, Math.round(rawLimit));
    const prioRaw = String(item.priority ?? 'MEDIUM').toUpperCase();
    const priority: 'HIGH' | 'MEDIUM' | 'LOW' =
      prioRaw === 'HIGH' || prioRaw === 'LOW' ? prioRaw : 'MEDIUM';

    categorySuggestions.push({
      categoryId: matched.categoryId,
      categoryName: matched.categoryName,
      currentLimitInr: matched.currentLimitInr,
      recentMonthlyAvgInr: matched.threeMonthAvgSpentInr,
      currentMonthSpentInr: matched.currentMonthSpentInr,
      suggestedLimitInr,
      deltaInr:
        matched.currentLimitInr > 0
          ? suggestedLimitInr - matched.currentLimitInr
          : suggestedLimitInr - matched.threeMonthAvgSpentInr,
      rationale:
        String(item.rationale ?? '').trim().slice(0, 200) ||
        `Tailored to your recent ₹${matched.threeMonthAvgSpentInr.toLocaleString('en-IN')}/mo average.`,
      priority,
    });
  }

  if (categorySuggestions.length === 0) {
    throw new Error('AI budget advisor did not produce valid category limit suggestions.');
  }

  const suggestionSumInr = categorySuggestions.reduce(
    (s, c) => s + c.suggestedLimitInr,
    0
  );
  const rawOverall = Number(parsed.overallMonthlyLimitInr);
  const overallMonthlyLimitInr =
    Number.isFinite(rawOverall) && rawOverall > 0
      ? Math.max(Math.round(rawOverall), suggestionSumInr)
      : Math.max(1000, suggestionSumInr);

  const rawSavings = Number(parsed.targetSavingsInr);
  const targetSavingsInr =
    Number.isFinite(rawSavings) && rawSavings >= 0 ? Math.round(rawSavings) : 0;

  const spendingInsights = Array.isArray(parsed.spendingInsights)
    ? parsed.spendingInsights
        .map((s) => String(s ?? '').trim())
        .filter(Boolean)
        .slice(0, 4)
    : [];

  return {
    overallMonthlyLimitInr,
    targetSavingsInr,
    summary:
      String(parsed.summary ?? '').trim() ||
      `Recommended monthly cap of ₹${overallMonthlyLimitInr.toLocaleString('en-IN')} across ${categorySuggestions.length} categories.`,
    spendingInsights,
    categorySuggestions,
    modelUsed: 'gemini-4-hydrogen',
    generatedAt: new Date().toISOString(),
  };
}
