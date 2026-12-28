import { z } from "zod";

export const TaskTypeSchema = z.enum(["task1", "task2"]);
export type TaskType = z.infer<typeof TaskTypeSchema>;

export const ChartTypeSchema = z.enum(["bar", "line", "pie", "table"]);
export type ChartType = z.infer<typeof ChartTypeSchema>;

export const Task1ChartSeriesSchema = z.object({
  name: z.string().min(1),
  values: z.array(z.number()).min(1),
});

export const Task1ChartSpecSchema = z.object({
  chartType: ChartTypeSchema,
  title: z.string().min(1),
  subtitle: z.string().optional().default(""),
  unit: z.string().optional().default(""),
  xAxisLabel: z.string().optional().default(""),
  yAxisLabel: z.string().optional().default(""),
  categories: z.array(z.string().min(1)).min(2),
  series: z.array(Task1ChartSeriesSchema).min(1),
});

export type Task1ChartSpec = z.infer<typeof Task1ChartSpecSchema>;

export const GeneratedTopicSchema = z.object({
  questionType: z.string().min(1),
  theme: z.string().min(1),
  promptText: z.string().min(20),
  chartSpec: Task1ChartSpecSchema.nullable().optional(),
});

export type GeneratedTopicPayload = z.infer<typeof GeneratedTopicSchema>;

export interface TopicRecord {
  id: string;
  taskType: TaskType;
  questionType: string;
  theme: string;
  promptText: string;
  chartSpec: Task1ChartSpec | null;
  isCustom: boolean;
  createdAt: string;
}

export const AnnotationCategorySchema = z.enum([
  "grammar",
  "vocabulary",
  "coherence",
  "strength",
]);
export type AnnotationCategory = z.infer<typeof AnnotationCategorySchema>;

export const AnnotationItemSchema = z.object({
  quote: z.string().min(1),
  category: AnnotationCategorySchema,
  issue: z.string().min(1),
  suggestion: z.string().min(1),
  ruleOrTip: z.string().min(1),
});
export type AnnotationItem = z.infer<typeof AnnotationItemSchema>;

export const ParagraphRewriteSchema = z.object({
  label: z.string().min(1),
  original: z.string().min(1),
  upgradedBand8: z.string().min(1),
  keyUpgrades: z.array(z.string()).default([]),
});
export type ParagraphRewrite = z.infer<typeof ParagraphRewriteSchema>;

export const VocabularyUpgradeSchema = z.object({
  used: z.string().min(1),
  better: z.string().min(1),
  context: z.string().min(1),
});
export type VocabularyUpgrade = z.infer<typeof VocabularyUpgradeSchema>;

export const CriterionFeedbackSchema = z.object({
  band: z.number().min(0).max(9),
  summary: z.string().min(1),
  whyThisScore: z.string().min(1),
  toUnlockNextBand: z.string().min(1),
  strengths: z.array(z.string()).default([]),
  weaknesses: z.array(z.string()).default([]),
});
export type CriterionFeedback = z.infer<typeof CriterionFeedbackSchema>;

export const EvaluationPayloadSchema = z.object({
  taskAchievementOrResponse: CriterionFeedbackSchema,
  coherenceAndCohesion: CriterionFeedbackSchema,
  lexicalResource: CriterionFeedbackSchema,
  grammaticalRangeAndAccuracy: CriterionFeedbackSchema,
  examinerOverview: z.string().min(1),
  annotations: z.array(AnnotationItemSchema).default([]),
  paragraphRewrites: z.array(ParagraphRewriteSchema).default([]),
  vocabularyUpgrades: z.array(VocabularyUpgradeSchema).default([]),
  topPriorities: z.array(z.string()).min(1).max(7),
});
export type EvaluationPayload = z.infer<typeof EvaluationPayloadSchema>;

export interface SubmissionSummary {
  id: string;
  topicId: string;
  taskType: TaskType;
  questionType: string;
  theme: string;
  promptText: string;
  attemptNumber: number;
  wordCount: number;
  durationSeconds: number;
  examMode: boolean;
  createdAt: string;
  overallBand: number;
  taTrBand: number;
  ccBand: number;
  lrBand: number;
  graBand: number;
  modelName: string;
}

export interface SubmissionDetail {
  submission: {
    id: string;
    topicId: string;
    parentSubmissionId: string | null;
    attemptNumber: number;
    essayText: string;
    wordCount: number;
    durationSeconds: number;
    examMode: boolean;
    createdAt: string;
  };
  topic: TopicRecord;
  evaluation: {
    id: string;
    modelName: string;
    overallBand: number;
    taTrBand: number;
    ccBand: number;
    lrBand: number;
    graBand: number;
    payload: EvaluationPayload;
    createdAt: string;
  };
  attempts: Array<{
    id: string;
    attemptNumber: number;
    overallBand: number;
    wordCount: number;
    createdAt: string;
  }>;
}

// ==========================================
// IELTS Speaking Types & Schemas
// ==========================================

export const SpeakingModeSchema = z.enum(["full", "part1", "part2", "part3"]);
export type SpeakingMode = z.infer<typeof SpeakingModeSchema>;

export const SpeakingPartSchema = z.union([
  z.literal(1),
  z.literal(2),
  z.literal(3),
]);
export type SpeakingPart = z.infer<typeof SpeakingPartSchema>;

export const SpeakingCueCardSchema = z.object({
  topicTitle: z.string().min(3),
  instructions: z.string().min(5),
  bulletPoints: z.array(z.string().min(2)).min(2).max(5),
  followUpLeadIn: z.string().optional().default(""),
});
export type SpeakingCueCard = z.infer<typeof SpeakingCueCardSchema>;

export const SpeakingPlanSchema = z.object({
  theme: z.string().min(1),
  part1Intro: z.string().optional().default(""),
  part1Questions: z.array(z.string().min(5)).default([]),
  cueCard: SpeakingCueCardSchema.nullable().optional().default(null),
  part3Questions: z.array(z.string().min(5)).default([]),
});
export type SpeakingPlan = z.infer<typeof SpeakingPlanSchema>;

export const SpeakingFollowUpSchema = z.object({
  examinerReaction: z.string().optional().default(""),
  followUpQuestion: z.string().min(5),
});
export type SpeakingFollowUp = z.infer<typeof SpeakingFollowUpSchema>;

export const SpeakingAnnotationCategorySchema = z.enum([
  "fluency",
  "grammar",
  "vocabulary",
  "strength",
]);
export type SpeakingAnnotationCategory = z.infer<
  typeof SpeakingAnnotationCategorySchema
>;

export const SpeakingAnnotationItemSchema = z.object({
  turnIndex: z.number().int().min(0),
  quote: z.string().min(1),
  category: SpeakingAnnotationCategorySchema,
  issue: z.string().min(1),
  suggestion: z.string().min(1),
  ruleOrTip: z.string().min(1),
});
export type SpeakingAnnotationItem = z.infer<
  typeof SpeakingAnnotationItemSchema
>;

export const SpeakingTurnUpgradeSchema = z.object({
  turnIndex: z.number().int().min(0),
  part: SpeakingPartSchema,
  question: z.string().min(1),
  originalTranscript: z.string().min(1),
  naturalBand8Spoken: z.string().min(1),
  keyUpgrades: z.array(z.string()).default([]),
});
export type SpeakingTurnUpgrade = z.infer<typeof SpeakingTurnUpgradeSchema>;

export const PronunciationBasisSchema = z.enum([
  "audio_model",
  "transcript_inferred",
]);
export type PronunciationBasis = z.infer<typeof PronunciationBasisSchema>;

export const SpeakingEvaluationPayloadSchema = z.object({
  fluencyAndCoherence: CriterionFeedbackSchema,
  lexicalResource: CriterionFeedbackSchema,
  grammaticalRangeAndAccuracy: CriterionFeedbackSchema,
  pronunciation: CriterionFeedbackSchema,
  examinerOverview: z.string().min(1),
  annotations: z.array(SpeakingAnnotationItemSchema).default([]),
  turnUpgrades: z.array(SpeakingTurnUpgradeSchema).default([]),
  vocabularyUpgrades: z.array(VocabularyUpgradeSchema).default([]),
  topPriorities: z.array(z.string()).min(1).max(7),
});
export type SpeakingEvaluationPayload = z.infer<
  typeof SpeakingEvaluationPayloadSchema
>;

export interface SpeakingTurnRecord {
  id: string;
  sessionId: string;
  part: SpeakingPart;
  turnIndex: number;
  questionText: string;
  userNotes: string;
  transcriptText: string;
  audioPath: string | null;
  durationSeconds: number;
  wordCount: number;
  wpm: number;
  fillerCount: number;
  createdAt: string;
}

export interface SpeakingSessionRecord {
  id: string;
  rootSessionId: string;
  parentSessionId: string | null;
  attemptNumber: number;
  mode: SpeakingMode;
  theme: string;
  cueCard: SpeakingCueCard | null;
  questionsPlan: SpeakingPlan;
  status: "in_progress" | "completed";
  createdAt: string;
}

export interface SpeakingSessionSummary {
  id: string;
  rootSessionId: string;
  attemptNumber: number;
  mode: SpeakingMode;
  theme: string;
  titlePreview: string;
  turnCount: number;
  totalDurationSeconds: number;
  avgWpm: number;
  totalFillers: number;
  status: "in_progress" | "completed";
  createdAt: string;
  overallBand: number | null;
  fcBand: number | null;
  lrBand: number | null;
  graBand: number | null;
  prBand: number | null;
  pronunciationBasis: PronunciationBasis | null;
  modelName: string | null;
}

export interface SpeakingSessionDetail {
  session: SpeakingSessionRecord;
  turns: SpeakingTurnRecord[];
  evaluation: {
    id: string;
    modelName: string;
    overallBand: number;
    fcBand: number;
    lrBand: number;
    graBand: number;
    prBand: number;
    pronunciationBasis: PronunciationBasis;
    payload: SpeakingEvaluationPayload;
    createdAt: string;
  } | null;
  attempts: Array<{
    id: string;
    attemptNumber: number;
    overallBand: number | null;
    avgWpm: number;
    createdAt: string;
  }>;
}

// ==========================================
// IELTS Academic Reading Types & Schemas
// ==========================================

export const ReadingModeSchema = z.enum(["full", "single", "drill"]);
export type ReadingMode = z.infer<typeof ReadingModeSchema>;

export const ReadingQuestionTypeSchema = z.enum([
  "tfng",
  "ynng",
  "mcq",
  "matching_headings",
  "matching_info",
  "summary_completion",
  "short_answer",
]);
export type ReadingQuestionType = z.infer<typeof ReadingQuestionTypeSchema>;

export const ReadingParagraphSchema = z.object({
  label: z.string().min(1),
  text: z.string().min(20),
});
export type ReadingParagraph = z.infer<typeof ReadingParagraphSchema>;

export const ReadingPassageSchema = z.object({
  passageNumber: z.number().int().min(1).max(3).default(1),
  title: z.string().min(3),
  subtitle: z.string().optional().default(""),
  paragraphs: z.array(ReadingParagraphSchema).min(2),
});
export type ReadingPassage = z.infer<typeof ReadingPassageSchema>;

export const ReadingQuestionSchema = z.object({
  questionNumber: z.number().int().min(1),
  passageNumber: z.number().int().min(1).max(3).default(1),
  type: ReadingQuestionTypeSchema,
  instruction: z.string().min(3),
  prompt: z.string().min(3),
  options: z.array(z.string()).optional().default([]),
  wordLimit: z.number().int().min(1).max(5).nullable().optional().default(null),
  correctAnswers: z.array(z.string().min(1)).min(1),
  evidenceParagraph: z.string().optional().default(""),
  evidenceQuote: z.string().optional().default(""),
  explanation: z.string().min(3),
});
export type ReadingQuestion = z.infer<typeof ReadingQuestionSchema>;

export const ReadingPassageBundleSchema = z.object({
  theme: z.string().min(1),
  passage: ReadingPassageSchema,
  questions: z.array(ReadingQuestionSchema).min(3),
});
export type ReadingPassageBundle = z.infer<typeof ReadingPassageBundleSchema>;

export const ReadingHighlightSchema = z.object({
  id: z.string().min(1),
  passageNumber: z.number().int().min(1).max(3),
  paragraphLabel: z.string().min(1),
  quote: z.string().min(1),
  color: z.enum(["yellow", "green", "pink"]),
});
export type ReadingHighlight = z.infer<typeof ReadingHighlightSchema>;

export interface ReadingPublicQuestion {
  questionNumber: number;
  passageNumber: number;
  type: ReadingQuestionType;
  instruction: string;
  prompt: string;
  options: string[];
  wordLimit: number | null;
}

export interface ReadingTestPublic {
  id: string;
  mode: ReadingMode;
  theme: string;
  title: string;
  isCustom: boolean;
  totalQuestions: number;
  passages: ReadingPassage[];
  questions: ReadingPublicQuestion[];
  createdAt: string;
}

export interface ReadingTestRecord extends ReadingTestPublic {
  fullQuestions: ReadingQuestion[];
}

export interface ReadingGradedResult {
  questionNumber: number;
  passageNumber: number;
  type: ReadingQuestionType;
  prompt: string;
  userAnswer: string;
  correctAnswers: string[];
  isCorrect: boolean;
  wordLimitExceeded: boolean;
  evidenceParagraph: string;
  evidenceQuote: string;
  explanation: string;
}

export interface ReadingTypeBreakdown {
  type: ReadingQuestionType;
  label: string;
  correct: number;
  total: number;
  accuracyPct: number;
}

export interface ReadingAttemptSummary {
  id: string;
  testId: string;
  rootAttemptId: string;
  attemptNumber: number;
  mode: ReadingMode;
  theme: string;
  title: string;
  isCustom: boolean;
  rawScore: number;
  totalQuestions: number;
  estimatedBand: number;
  durationSeconds: number;
  breakdown: ReadingTypeBreakdown[];
  createdAt: string;
}

export interface ReadingAttemptDetail {
  attempt: {
    id: string;
    testId: string;
    rootAttemptId: string;
    parentAttemptId: string | null;
    attemptNumber: number;
    answers: Record<string, string>;
    highlights: ReadingHighlight[];
    rawScore: number;
    totalQuestions: number;
    estimatedBand: number;
    durationSeconds: number;
    breakdown: ReadingTypeBreakdown[];
    results: ReadingGradedResult[];
    createdAt: string;
  };
  test: ReadingTestRecord;
  attempts: Array<{
    id: string;
    attemptNumber: number;
    rawScore: number;
    totalQuestions: number;
    estimatedBand: number;
    createdAt: string;
  }>;
}

// ==========================================
// Speaking Read-Aloud (Newspaper Shadowing)
// ==========================================

export type ReadAloudWordStatus =
  | "matched"
  | "substituted"
  | "missed"
  | "extra";

export interface ReadAloudWordToken {
  id: string;
  expectedIndex: number | null;
  paragraphIndex: number | null;
  expectedDisplay: string;
  status: ReadAloudWordStatus;
  heardWord?: string;
}

export interface ReadAloudWordAlignment {
  totalWordCount: number;
  evaluatedUpToIndex: number; // 1-based count of reference words evaluated
  matchedCount: number;
  substitutedCount: number;
  missedCount: number;
  extraCount: number;
  accuracyPercent: number;
  tokens: ReadAloudWordToken[];
}

export const ReadAloudPronunciationIssueSchema = z.object({
  expectedWord: z.string().min(1),
  heardOrObserved: z.string().min(1),
  issueType: z.enum([
    "mispronunciation",
    "word_stress",
    "ending_sound",
    "intonation",
    "pacing",
    "skipped_or_inserted",
  ]),
  phoneticTip: z.string().min(1),
  practiceSentence: z.string().min(1),
});
export type ReadAloudPronunciationIssue = z.infer<
  typeof ReadAloudPronunciationIssueSchema
>;

export const ReadAloudIntonationFeedbackSchema = z.object({
  summary: z.string().min(1),
  pausingAndChunking: z.string().min(1),
  pitchAndEmphasis: z.string().min(1),
  strengths: z.array(z.string()).default([]),
  weaknesses: z.array(z.string()).default([]),
});
export type ReadAloudIntonationFeedback = z.infer<
  typeof ReadAloudIntonationFeedbackSchema
>;

export const ReadAloudEvaluationPayloadSchema = z.object({
  overallScore: z.number().min(0).max(100),
  estimatedPronunciationBand: z.number().min(0).max(9),
  intonationScore: z.number().min(0).max(100),
  stressAndRhythmScore: z.number().min(0).max(100),
  clarityAndArticulationScore: z.number().min(0).max(100),
  overview: z.string().min(1),
  intonationFeedback: ReadAloudIntonationFeedbackSchema,
  pronunciationIssues: z.array(ReadAloudPronunciationIssueSchema).default([]),
  pacingNote: z.string().min(1),
  practiceDrills: z.array(z.string()).min(1).max(6),
});
export type ReadAloudEvaluationPayload = z.infer<
  typeof ReadAloudEvaluationPayloadSchema
>;

export interface ReadAloudAttemptSummary {
  id: string;
  title: string;
  sourceUrl: string | null;
  sourceDomain: string;
  evaluatedWordCount: number;
  totalWordCount: number;
  durationSeconds: number;
  wpm: number;
  accuracyPercent: number;
  overallScore: number;
  pronunciationBand: number;
  evaluationBasis: PronunciationBasis;
  modelName: string;
  createdAt: string;
}

export interface ReadAloudAttemptDetail {
  attempt: {
    id: string;
    title: string;
    sourceUrl: string | null;
    sourceDomain: string;
    articleText: string;
    paragraphs: string[];
    evaluatedWordCount: number;
    totalWordCount: number;
    transcriptText: string;
    audioPath: string | null;
    durationSeconds: number;
    wpm: number;
    accuracyPercent: number;
    overallScore: number;
    pronunciationBand: number;
    evaluationBasis: PronunciationBasis;
    modelName: string;
    alignment: ReadAloudWordAlignment;
    evaluation: ReadAloudEvaluationPayload;
    createdAt: string;
  };
}
