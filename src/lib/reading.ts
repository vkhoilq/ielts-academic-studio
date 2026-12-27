import { countWords } from "./ielts.ts";
import type {
  ReadingGradedResult,
  ReadingMode,
  ReadingParagraph,
  ReadingPassage,
  ReadingPassageBundle,
  ReadingPublicQuestion,
  ReadingQuestion,
  ReadingQuestionType,
  ReadingTypeBreakdown,
} from "./types";

export const READING_THEMES = [
  "Natural History & Evolution",
  "Psychology & Cognitive Science",
  "Archaeology & Ancient Civilizations",
  "Urban Design & Architecture",
  "Climate, Ecology & Conservation",
  "Economics, Labour & Technology",
  "Linguistics, Culture & Communication",
  "Medicine, Sleep & Neuroscience",
] as const;

export const READING_QUESTION_TYPE_LABELS: Record<ReadingQuestionType, string> =
  {
    tfng: "True / False / Not Given",
    ynng: "Yes / No / Not Given",
    mcq: "Multiple Choice",
    matching_headings: "Matching Headings",
    matching_info: "Matching Information",
    summary_completion: "Summary / Gap Completion",
    short_answer: "Short Answer",
  };

/**
 * Official IELTS Academic Reading raw-score (out of 40) to Band conversion.
 * For non-40-question drills/single passages, scales proportionally to /40 first.
 */
export function calculateReadingBand(
  rawScore: number,
  totalQuestions: number
): number {
  if (totalQuestions <= 0 || rawScore <= 0) return 0;
  const clamped = Math.max(0, Math.min(totalQuestions, rawScore));
  const scaled40 =
    totalQuestions === 40
      ? clamped
      : Math.round((clamped / totalQuestions) * 40);

  if (scaled40 >= 39) return 9.0;
  if (scaled40 >= 37) return 8.5;
  if (scaled40 >= 35) return 8.0;
  if (scaled40 >= 33) return 7.5;
  if (scaled40 >= 30) return 7.0;
  if (scaled40 >= 27) return 6.5;
  if (scaled40 >= 23) return 6.0;
  if (scaled40 >= 19) return 5.5;
  if (scaled40 >= 15) return 5.0;
  if (scaled40 >= 13) return 4.5;
  if (scaled40 >= 10) return 4.0;
  if (scaled40 >= 8) return 3.5;
  if (scaled40 >= 6) return 3.0;
  if (scaled40 >= 4) return 2.5;
  if (scaled40 >= 1) return 2.0;
  return 0;
}

export function normalizeReadingText(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[-–—]/g, " ")
    .replace(/[^\w\s'%/.]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeChoiceToken(
  type: ReadingQuestionType,
  raw: string
): string {
  const clean = normalizeReadingText(raw);
  if (!clean) return "";

  if (type === "tfng") {
    if (clean === "t" || clean === "true") return "true";
    if (clean === "f" || clean === "false") return "false";
    if (clean === "ng" || clean === "not given" || clean === "notgiven") {
      return "not given";
    }
  }

  if (type === "ynng") {
    if (clean === "y" || clean === "yes") return "yes";
    if (clean === "n" || clean === "no") return "no";
    if (clean === "ng" || clean === "not given" || clean === "notgiven") {
      return "not given";
    }
  }

  if (type === "mcq" || type === "matching_info") {
    // Allow "A", "A.", "A) option text", "Paragraph B"
    const paraMatch = clean.match(/^(?:paragraph\s+)?([a-z])(?:\b|$)/i);
    if (paraMatch) return paraMatch[1].toLowerCase();
  }

  if (type === "matching_headings") {
    // Allow "iv", "iv. Some heading", "iv) ..."
    const romanMatch = clean.match(/^([ivx]+)(?:\b|$)/i);
    if (romanMatch) return romanMatch[1].toLowerCase();
  }

  return clean;
}

export function evaluateSingleReadingAnswer(
  question: ReadingQuestion,
  rawUserAnswer: string
): { isCorrect: boolean; wordLimitExceeded: boolean } {
  const trimmed = (rawUserAnswer ?? "").trim();
  if (!trimmed) {
    return { isCorrect: false, wordLimitExceeded: false };
  }

  if (
    (question.type === "summary_completion" ||
      question.type === "short_answer") &&
    question.wordLimit &&
    countWords(trimmed) > question.wordLimit
  ) {
    return { isCorrect: false, wordLimitExceeded: true };
  }

  const normalizedUser = normalizeChoiceToken(question.type, trimmed);
  const isCorrect = question.correctAnswers.some((accepted) => {
    const normAccepted = normalizeChoiceToken(question.type, accepted);
    return normAccepted.length > 0 && normAccepted === normalizedUser;
  });

  return { isCorrect, wordLimitExceeded: false };
}

export function gradeReadingSubmission(
  questions: ReadingQuestion[],
  answers: Record<string, string>
): {
  rawScore: number;
  totalQuestions: number;
  estimatedBand: number;
  results: ReadingGradedResult[];
  breakdown: ReadingTypeBreakdown[];
} {
  let rawScore = 0;
  const byType = new Map<
    ReadingQuestionType,
    { correct: number; total: number }
  >();

  const results: ReadingGradedResult[] = questions.map((q) => {
    const userAnswer = (answers[String(q.questionNumber)] ?? "").trim();
    const { isCorrect, wordLimitExceeded } = evaluateSingleReadingAnswer(
      q,
      userAnswer
    );
    if (isCorrect) rawScore += 1;

    const prev = byType.get(q.type) ?? { correct: 0, total: 0 };
    byType.set(q.type, {
      correct: prev.correct + (isCorrect ? 1 : 0),
      total: prev.total + 1,
    });

    return {
      questionNumber: q.questionNumber,
      passageNumber: q.passageNumber,
      type: q.type,
      prompt: q.prompt,
      userAnswer,
      correctAnswers: q.correctAnswers,
      isCorrect,
      wordLimitExceeded,
      evidenceParagraph: q.evidenceParagraph,
      evidenceQuote: q.evidenceQuote,
      explanation: q.explanation,
    };
  });

  const breakdown: ReadingTypeBreakdown[] = Array.from(byType.entries()).map(
    ([type, stats]) => ({
      type,
      label: READING_QUESTION_TYPE_LABELS[type],
      correct: stats.correct,
      total: stats.total,
      accuracyPct:
        stats.total > 0 ? Math.round((stats.correct / stats.total) * 100) : 0,
    })
  );

  const totalQuestions = questions.length;
  const estimatedBand = calculateReadingBand(rawScore, totalQuestions);

  return {
    rawScore,
    totalQuestions,
    estimatedBand,
    results,
    breakdown,
  };
}

export function stripReadingAnswerKeys(
  questions: ReadingQuestion[]
): ReadingPublicQuestion[] {
  return questions.map((q) => ({
    questionNumber: q.questionNumber,
    passageNumber: q.passageNumber,
    type: q.type,
    instruction: q.instruction,
    prompt: q.prompt,
    options: q.options ?? [],
    wordLimit: q.wordLimit ?? null,
  }));
}

/**
 * Splits a pasted custom passage into labeled paragraphs (A, B, C...).
 * Preserves existing "A." / "Paragraph A:" labels if present.
 */
export function parseCustomPassageParagraphs(
  rawText: string
): ReadingParagraph[] {
  const blocks = rawText
    .split(/\n\s*\n+/)
    .map((b) => b.trim())
    .filter((b) => b.length >= 20);

  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  return blocks.map((block, idx) => {
    const labeled = block.match(/^(?:Paragraph\s+)?([A-Z])[.):\s-]+\s*([\s\S]+)$/i);
    if (labeled && labeled[2].trim().length >= 20) {
      return {
        label: labeled[1].toUpperCase(),
        text: labeled[2].trim(),
      };
    }
    return {
      label: alphabet[idx] ?? String(idx + 1),
      text: block,
    };
  });
}

export function normalizePassageBundle(
  bundle: ReadingPassageBundle,
  passageNumber: number,
  startingQuestionNumber: number
): { passage: ReadingPassage; questions: ReadingQuestion[] } {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  const passage: ReadingPassage = {
    passageNumber,
    title: bundle.passage.title.trim(),
    subtitle: bundle.passage.subtitle?.trim() || "",
    paragraphs: bundle.passage.paragraphs.map((p, idx) => ({
      label: p.label.trim().toUpperCase() || alphabet[idx] || String(idx + 1),
      text: p.text.trim(),
    })),
  };

  const questions: ReadingQuestion[] = bundle.questions.map((q, idx) => {
    let wordLimit = q.wordLimit ?? null;
    if (
      (q.type === "summary_completion" || q.type === "short_answer") &&
      wordLimit !== null
    ) {
      const maxAnsWords = Math.max(
        ...q.correctAnswers.map((a) => countWords(a)),
        1
      );
      if (maxAnsWords > wordLimit) {
        wordLimit = Math.min(5, maxAnsWords);
      }
    }

    let options = q.options ?? [];
    if (q.type === "tfng" && options.length === 0) {
      options = ["TRUE", "FALSE", "NOT GIVEN"];
    } else if (q.type === "ynng" && options.length === 0) {
      options = ["YES", "NO", "NOT GIVEN"];
    }

    return {
      ...q,
      questionNumber: startingQuestionNumber + idx,
      passageNumber,
      options,
      wordLimit,
    };
  });

  return { passage, questions };
}

export function buildReadingPassagePrompts(params: {
  mode: ReadingMode;
  passageNumber: number;
  questionCount: number;
  startingQuestionNumber: number;
  theme?: string;
  drillType?: ReadingQuestionType;
  recentThemes: string[];
}): { systemPrompt: string; userPrompt: string } {
  const recentBlock =
    params.recentThemes.length > 0
      ? `Avoid repeating these recent Reading themes:\n${params.recentThemes
          .slice(0, 10)
          .map((t, i) => `${i + 1}. ${t}`)
          .join("\n")}`
      : "No prior reading tests yet.";

  const difficultyDesc =
    params.passageNumber === 1
      ? "Passage 1 difficulty (clear factual/descriptive academic text, ~700-850 words, 5-6 paragraphs labeled A-F)"
      : params.passageNumber === 2
        ? "Passage 2 difficulty (analytical research/process academic text, ~750-900 words, 5-6 paragraphs labeled A-F)"
        : "Passage 3 difficulty (nuanced argumentative academic essay with contrasting viewpoints, ~800-950 words, 5-7 paragraphs labeled A-G)";

  const questionDistribution =
    params.mode === "drill" && params.drillType
      ? `Create ${params.questionCount} questions ALL of type "${params.drillType}" (${READING_QUESTION_TYPE_LABELS[params.drillType]}).`
      : `Create ${params.questionCount} varied IELTS Academic Reading questions grouped naturally into 2-3 blocks using a realistic mix of:
- "tfng" (or "ynng" for Passage 3 viewpoints)
- "mcq" (4 options labeled "A. ...", "B. ...", "C. ...", "D. ...")
- "matching_headings" (only if appropriate; include extra distractor headings in "options" formatted like "i. ...", "ii. ...", and prompt like "Paragraph B")
- "matching_info" (which paragraph A..F contains specific information; "options": ["A", "B", ...])
- "summary_completion" (fill the blank ____ using exact verbatim word(s) from the passage; set "wordLimit": 1 or 2)
- "short_answer" (answer using exact verbatim word(s) from the passage; set "wordLimit": 2 or 3)`;

  return {
    systemPrompt: `You are an official Cambridge IELTS Academic Reading test author.
Create an authentic, engaging, factually coherent academic passage and completely unambiguous questions with exact verbatim evidence quotes.

Critical quality rules:
1. For "tfng" / "ynng":
   - TRUE/YES: explicitly supported by the passage (usually paraphrased).
   - FALSE/NO: directly contradicted by the passage.
   - NOT GIVEN: genuinely absent — NEVER confuse FALSE with NOT GIVEN! Set "evidenceQuote": "" for NOT GIVEN.
2. For "summary_completion" and "short_answer":
   - Every entry in "correctAnswers" MUST appear VERBATIM in the passage text and strictly obey "wordLimit" (word count <= wordLimit).
3. For every non-NOT-GIVEN question, copy "evidenceQuote" VERBATIM from the paragraph in "evidenceParagraph" so the UI can scroll and highlight it automatically.
4. Return ONLY valid JSON matching the exact schema.`,
    userPrompt: `Generate IELTS Academic Reading Passage ${params.passageNumber}.
Mode: ${params.mode}
Difficulty & Length: ${difficultyDesc}
Theme: ${params.theme || "Any engaging Academic IELTS theme"}
Starting Question Number: ${params.startingQuestionNumber}
${recentBlock}

${questionDistribution}

Return ONLY JSON with this exact shape:
{
  "theme": "concise theme name",
  "passage": {
    "passageNumber": ${params.passageNumber},
    "title": "Engaging academic title",
    "subtitle": "Optional 1-sentence subtitle",
    "paragraphs": [
      { "label": "A", "text": "..." },
      { "label": "B", "text": "..." }
    ]
  },
  "questions": [
    {
      "questionNumber": ${params.startingQuestionNumber},
      "passageNumber": ${params.passageNumber},
      "type": "tfng | ynng | mcq | matching_headings | matching_info | summary_completion | short_answer",
      "instruction": "e.g. Do the following statements agree with the information in the passage? Write TRUE, FALSE, or NOT GIVEN. (or 'Complete the summary using NO MORE THAN TWO WORDS from the passage.')",
      "prompt": "Question text or 'Paragraph B' or sentence with ____",
      "options": ["TRUE", "FALSE", "NOT GIVEN"],
      "wordLimit": null,
      "correctAnswers": ["TRUE"],
      "evidenceParagraph": "A",
      "evidenceQuote": "exact verbatim sentence or clause from Paragraph A",
      "explanation": "Clear explanation citing Paragraph A and why distractors are wrong."
    }
  ]
}`,
  };
}

export function buildReadingQuestionsFromCustomPassagePrompts(params: {
  title: string;
  theme: string;
  paragraphs: ReadingParagraph[];
  questionCount: number;
  drillType?: ReadingQuestionType;
}): { systemPrompt: string; userPrompt: string } {
  const passageText = params.paragraphs
    .map((p) => `[Paragraph ${p.label}]\n${p.text}`)
    .join("\n\n");

  const typeRule = params.drillType
    ? `Create ${params.questionCount} questions ALL of type "${params.drillType}".`
    : `Create ${params.questionCount} varied IELTS Academic Reading questions (mix of tfng/ynng, mcq, matching_info or matching_headings, and summary_completion/short_answer).`;

  return {
    systemPrompt: `You are an official Cambridge IELTS Academic Reading test author.
Given an existing passage, write unambiguous IELTS Academic Reading questions anchored strictly to the passage text.
Every completion answer MUST appear verbatim in the passage and obey wordLimit.
Every non-NOT-GIVEN question MUST include a verbatim evidenceQuote from the passage.
Return ONLY valid JSON.`,
    userPrompt: `Write IELTS Academic Reading questions for this passage:

Title: ${params.title}
Theme: ${params.theme}

Passage:
"""
${passageText}
"""

${typeRule}

Return ONLY JSON matching:
{
  "theme": "${params.theme}",
  "passage": {
    "passageNumber": 1,
    "title": "${params.title}",
    "subtitle": "",
    "paragraphs": ${JSON.stringify(params.paragraphs)}
  },
  "questions": [
    {
      "questionNumber": 1,
      "passageNumber": 1,
      "type": "tfng | ynng | mcq | matching_headings | matching_info | summary_completion | short_answer",
      "instruction": "...",
      "prompt": "...",
      "options": ["..."],
      "wordLimit": null,
      "correctAnswers": ["..."],
      "evidenceParagraph": "A",
      "evidenceQuote": "verbatim substring from passage",
      "explanation": "..."
    }
  ]
}`,
  };
}
