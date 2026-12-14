import type { Task1ChartSpec, TaskType } from "./types";

export const TASK2_QUESTION_TYPES = [
  "Opinion (Agree / Disagree)",
  "Discussion (Both Views + Opinion)",
  "Advantages & Disadvantages",
  "Problem / Cause & Solution",
  "Two-Part Question",
] as const;

export const TASK1_CHART_TYPES = [
  "Line Graph",
  "Bar Chart",
  "Pie Chart",
  "Table",
] as const;

export const ACADEMIC_THEMES = [
  "Technology & AI",
  "Education & Research",
  "Environment & Energy",
  "Work & Economy",
  "Health & Lifestyle",
  "Cities, Transport & Society",
  "Culture, Media & Globalisation",
  "Government & Public Spending",
] as const;

/**
 * Snaps an arbitrary numeric score into a valid IELTS 0.0-9.0 half-band step.
 */
export function snapHalfBand(score: number): number {
  const clamped = Math.max(0, Math.min(9, score));
  return Math.floor(clamped * 2 + 0.5 + 1e-9) / 2;
}

/**
 * Official IELTS Writing Overall Band rounding:
 * Average of the 4 criteria rounded to the nearest 0.5 (.25 -> .5, .75 -> next integer).
 */
export function calculateOverallBand(scores: [number, number, number, number]): number {
  const snapped = scores.map(snapHalfBand);
  const avg = (snapped[0] + snapped[1] + snapped[2] + snapped[3]) / 4;
  return snapHalfBand(avg);
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

export function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function buildTopicGenerationPrompts(params: {
  taskType: TaskType;
  questionType?: string;
  theme?: string;
  recentPrompts: string[];
}): { systemPrompt: string; userPrompt: string } {
  const recentBlock =
    params.recentPrompts.length > 0
      ? `Avoid repeating or closely paraphrasing these recent prompts:\n${params.recentPrompts
          .slice(0, 10)
          .map((p, i) => `${i + 1}. ${p.slice(0, 180)}`)
          .join("\n")}`
      : "No prior prompts yet.";

  if (params.taskType === "task1") {
    const requestedType = params.questionType || "Any of: Line Graph, Bar Chart, Pie Chart, Table";
    const requestedTheme = params.theme || "Any realistic Academic IELTS data topic";
    return {
      systemPrompt: `You are an official Cambridge IELTS Academic Writing test writer.
Generate realistic, exam-authentic IELTS Academic Writing Task 1 prompts backed by clean structured data for rendering a chart or table.
Return ONLY valid JSON matching the requested schema. No markdown or extra prose.`,
      userPrompt: `Create ONE IELTS Academic Writing Task 1 prompt.
Preferences:
- Visual type: ${requestedType}
- Topic/Theme: ${requestedTheme}
${recentBlock}

Requirements:
1. "promptText" must read like an official IELTS Academic Task 1 instruction (e.g., describing what the chart/table shows + "Summarise the information by selecting and reporting the main features, and make comparisons where relevant.").
2. "chartSpec" MUST be populated with realistic, internally consistent data that rewards trend/comparison reporting:
   - "chartType": one of "bar" | "line" | "pie" | "table"
   - "categories": 4 to 7 clear x-axis labels (or row labels for tables, or slice labels for pie charts)
   - "series": 1 to 4 series, each with "values" array of exact same length as "categories"
   - For "pie" charts: either 1 series whose values sum to 100 (percent), or 2 series (e.g. 2010 vs 2025) each summing to 100 so comparisons are clear.
   - Include meaningful "title", "subtitle" (optional), "unit" (e.g. "%", "million tonnes", "USD"), "xAxisLabel", and "yAxisLabel".

Return JSON with this exact shape:
{
  "questionType": "Line Graph | Bar Chart | Pie Chart | Table",
  "theme": "short theme name",
  "promptText": "full IELTS prompt text",
  "chartSpec": {
    "chartType": "bar | line | pie | table",
    "title": "string",
    "subtitle": "string",
    "unit": "string",
    "xAxisLabel": "string",
    "yAxisLabel": "string",
    "categories": ["..."],
    "series": [{ "name": "...", "values": [10, 20] }]
  }
}`,
    };
  }

  const requestedType =
    params.questionType ||
    "Any of: Opinion (Agree / Disagree), Discussion (Both Views + Opinion), Advantages & Disadvantages, Problem / Cause & Solution, Two-Part Question";
  const requestedTheme = params.theme || "Any realistic Academic IELTS Writing Task 2 theme";

  return {
    systemPrompt: `You are an official Cambridge IELTS Academic Writing test writer.
Generate authentic, nuanced, thought-provoking IELTS Academic Writing Task 2 essay prompts.
Return ONLY valid JSON matching the requested schema. No markdown or extra prose.`,
    userPrompt: `Create ONE IELTS Academic Writing Task 2 prompt.
Preferences:
- Question type: ${requestedType}
- Theme: ${requestedTheme}
${recentBlock}

Requirements:
1. Write a clear, balanced 1-2 sentence context statement followed by the exact IELTS question prompt (e.g. "To what extent do you agree or disagree?", "Discuss both views and give your own opinion.", etc.).
2. Do NOT include "Write at least 250 words" inside promptText (the UI already displays exam instructions).
3. Set "chartSpec" to null.

Return JSON with this exact shape:
{
  "questionType": "string",
  "theme": "string",
  "promptText": "string",
  "chartSpec": null
}`,
  };
}

export function buildGradingPrompts(params: {
  taskType: TaskType;
  questionType: string;
  promptText: string;
  chartSpec: Task1ChartSpec | null;
  essayText: string;
  wordCount: number;
}): { systemPrompt: string; userPrompt: string } {
  const minWords = params.taskType === "task1" ? 150 : 250;
  const criterion1Name =
    params.taskType === "task1" ? "Task Achievement" : "Task Response";

  const chartContext =
    params.taskType === "task1" && params.chartSpec
      ? `\nUnderlying Chart/Table Data (verify every number/trend claim against this exact data):\n${JSON.stringify(
          params.chartSpec,
          null,
          2
        )}`
      : "";

  return {
    systemPrompt: `You are a strict, calibrated Senior IELTS Academic Writing Examiner and coach.
Evaluate the candidate's response faithfully against the official IELTS Academic Writing Band Descriptors (0.0 to 9.0 in 0.5 increments).

Calibration rules:
- Be honest and accurate — do NOT flatter or inflate scores. Band 6.5 means solid/competent with noticeable flaws; Band 7.0 requires clear overview/position, well-extended ideas, skillful cohesion without mechanical overuse, good lexical precision/collocation, and frequent error-free sentences; Band 8.0+ requires rare minor slips only.
- Word count penalty: minimum is ${minWords} words (candidate wrote ${params.wordCount} words). If meaningfully below ${minWords}, penalize ${criterion1Name} accordingly.
- For Academic Task 1, check specifically for a clear Overview paragraph, accurate data selection/comparisons, and zero hallucinated numbers.
- For Academic Task 2, check specifically for addressing ALL parts of the prompt, a clear consistent position, and well-developed (not merely listed) arguments.
- For "annotations", copy EVERY "quote" VERBATIM (exact characters, punctuation, casing) from the candidate's essay so the UI can highlight them inline. Provide 6 to 14 high-value annotations mixing grammar, vocabulary, coherence, AND 1-3 genuine strengths.
- For "paragraphRewrites", rewrite each paragraph of the candidate's essay to Band 8.0-8.5 quality while STRICTLY preserving the candidate's own stance, ideas, and examples.

Return ONLY valid JSON matching the exact schema requested.`,
    userPrompt: `Evaluate this IELTS Academic ${
      params.taskType === "task1" ? "Task 1" : "Task 2"
    } submission.

Question Type: ${params.questionType}
Minimum Word Count: ${minWords}
Candidate Word Count: ${params.wordCount}

Prompt:
"""
${params.promptText}
"""
${chartContext}

Candidate Essay:
"""
${params.essayText}
"""

Return ONLY valid JSON with this exact structure:
{
  "taskAchievementOrResponse": {
    "band": 6.5,
    "summary": "1-2 sentence overview of performance on ${criterion1Name}",
    "whyThisScore": "Specific explanation tied to official band descriptors (e.g. why 6.5 and not 7.0)",
    "toUnlockNextBand": "Concrete, actionable change needed to move up +0.5 or +1.0",
    "strengths": ["..."],
    "weaknesses": ["..."]
  },
  "coherenceAndCohesion": {
    "band": 6.5,
    "summary": "...",
    "whyThisScore": "...",
    "toUnlockNextBand": "...",
    "strengths": ["..."],
    "weaknesses": ["..."]
  },
  "lexicalResource": {
    "band": 6.5,
    "summary": "...",
    "whyThisScore": "...",
    "toUnlockNextBand": "...",
    "strengths": ["..."],
    "weaknesses": ["..."]
  },
  "grammaticalRangeAndAccuracy": {
    "band": 6.5,
    "summary": "...",
    "whyThisScore": "...",
    "toUnlockNextBand": "...",
    "strengths": ["..."],
    "weaknesses": ["..."]
  },
  "examinerOverview": "2-4 sentence overall diagnostic summary",
  "annotations": [
    {
      "quote": "EXACT verbatim substring from the Candidate Essay",
      "category": "grammar | vocabulary | coherence | strength",
      "issue": "What is wrong or notable here",
      "suggestion": "Improved phrasing (or why it works well for strength)",
      "ruleOrTip": "Short transferable IELTS rule or pattern"
    }
  ],
  "paragraphRewrites": [
    {
      "label": "Introduction | Body Paragraph 1 | Overview | Conclusion | etc.",
      "original": "Candidate's original paragraph",
      "upgradedBand8": "Band 8.0-8.5 rewrite keeping the candidate's ideas",
      "keyUpgrades": ["What improved (e.g., replaced 'big problem' with 'pressing structural challenge')"]
    }
  ],
  "vocabularyUpgrades": [
    {
      "used": "word/phrase candidate used",
      "better": "natural academic/Band 8 alternative",
      "context": "short example sentence tailored to this essay"
    }
  ],
  "topPriorities": [
    "Priority 1...",
    "Priority 2...",
    "Priority 3..."
  ]
}`,
  };
}

// ==========================================
// IELTS Speaking Helpers & Prompts
// ==========================================

export const SPEAKING_THEMES = [
  "Work, Study & Career",
  "Hometown, Home & Daily Life",
  "Technology & Media",
  "Travel, Culture & Places",
  "People, Mentors & Relationships",
  "Environment, Nature & Cities",
  "Hobbies, Skills & Learning",
  "Decisions, Events & Experiences",
] as const;

const FILLER_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: "um", regex: /\bumm+\b|\bum\b/gi },
  { label: "uh", regex: /\buhh+\b|\buh\b/gi },
  { label: "er/erm", regex: /\berm?\b/gi },
  { label: "you know", regex: /\byou know\b/gi },
  { label: "i mean", regex: /\bi mean\b/gi },
  { label: "kind of / sort of", regex: /\b(?:kind of|sort of)\b/gi },
  { label: "basically", regex: /\bbasically\b/gi },
  { label: "actually", regex: /\bactually\b/gi },
];

export interface SpokenMetrics {
  wordCount: number;
  wpm: number;
  fillerCount: number;
  fillerBreakdown: Record<string, number>;
}

export function analyzeSpokenMetrics(
  transcript: string,
  durationSeconds: number
): SpokenMetrics {
  const wordCount = countWords(transcript);
  const wpm =
    durationSeconds > 0 && wordCount > 0
      ? Math.round((wordCount / durationSeconds) * 60)
      : 0;

  let fillerCount = 0;
  const fillerBreakdown: Record<string, number> = {};

  for (const item of FILLER_PATTERNS) {
    const matches = transcript.match(item.regex);
    if (matches && matches.length > 0) {
      fillerCount += matches.length;
      fillerBreakdown[item.label] = matches.length;
    }
  }

  return {
    wordCount,
    wpm,
    fillerCount,
    fillerBreakdown,
  };
}

export function buildSpeakingSessionPrompts(params: {
  mode: "full" | "part1" | "part2" | "part3";
  theme?: string;
  recentThemes: string[];
}): { systemPrompt: string; userPrompt: string } {
  const recentBlock =
    params.recentThemes.length > 0
      ? `Avoid repeating these recent Speaking themes/topics:\n${params.recentThemes
          .slice(0, 10)
          .map((t, i) => `${i + 1}. ${t}`)
          .join("\n")}`
      : "No prior speaking sessions yet.";

  const partInstructions =
    params.mode === "full"
      ? `- "part1Questions": 4 natural Part 1 interview questions (2 warm-up personal questions + 2 topic questions).
- "cueCard": full Part 2 Cue Card ("topicTitle", "instructions": "You should say:", "bulletPoints": 4 concise bullet points ending with an "and explain..." bullet, "followUpLeadIn": 1 short rounding-off question).
- "part3Questions": 3 abstract analytical Part 3 questions thematically linked to the Part 2 cue card.`
      : params.mode === "part1"
        ? `- "part1Questions": 5 conversational Part 1 questions across 2 everyday sub-topics.
- "cueCard": null.
- "part3Questions": [].`
        : params.mode === "part2"
          ? `- "part1Questions": [].
- "cueCard": full Part 2 Cue Card ("topicTitle", "instructions": "You should say:", "bulletPoints": 4 concise bullet points, "followUpLeadIn": 1 short rounding-off question).
- "part3Questions": [].`
          : `- "part1Questions": [].
- "cueCard": { "topicTitle": "Short topic anchor for Part 3 context", "instructions": "Discussion Theme", "bulletPoints": ["Key angle 1", "Key angle 2"], "followUpLeadIn": "" }.
- "part3Questions": 4 deep, abstract IELTS Part 3 questions exploring societal, generational, or policy angles on the theme.`;

  return {
    systemPrompt: `You are an official Cambridge IELTS Speaking Examiner creating an authentic Speaking test script.
Return ONLY valid JSON matching the exact schema requested. No markdown or extra prose.`,
    userPrompt: `Create an IELTS Speaking practice session.
Mode: ${params.mode}
Preferred Theme: ${params.theme || "Any realistic IELTS Speaking theme"}
${recentBlock}

Requirements:
${partInstructions}
- Keep questions natural, spoken, concise, and exam-authentic (not robotic or overly academic).

Return ONLY JSON with this exact shape:
{
  "theme": "concise theme name",
  "part1Intro": "Short friendly examiner greeting (1 sentence)",
  "part1Questions": ["..."],
  "cueCard": {
    "topicTitle": "Describe a ...",
    "instructions": "You should say:",
    "bulletPoints": ["...", "...", "...", "..."],
    "followUpLeadIn": "..."
  },
  "part3Questions": ["..."]
}`,
  };
}

export function buildPart3FollowUpPrompts(params: {
  theme: string;
  lastQuestion: string;
  lastTranscript: string;
  existingQuestions: string[];
}): { systemPrompt: string; userPrompt: string } {
  return {
    systemPrompt: `You are an IELTS Speaking Examiner conducting Part 3 (Two-way Discussion).
Generate ONE natural, concise follow-up probing question directly reacting to the candidate's answer (asking "why", "how", for a comparison, or a future/societal implication).
Return ONLY valid JSON.`,
    userPrompt: `Theme: ${params.theme}
Previous Examiner Question: "${params.lastQuestion}"
Candidate's Spoken Answer:
"""
${params.lastTranscript}
"""

Already planned/asked questions (do not repeat):
${params.existingQuestions.map((q, i) => `${i + 1}. ${q}`).join("\n")}

Return ONLY JSON:
{
  "examinerReaction": "Brief 3-6 word natural acknowledgement (e.g. 'That's an interesting point.')",
  "followUpQuestion": "One concise Part 3 follow-up question"
}`,
  };
}

export function buildSpeakingGradingPrompts(params: {
  mode: "full" | "part1" | "part2" | "part3";
  theme: string;
  cueCardTitle: string | null;
  pronunciationBasis: "audio_model" | "transcript_inferred";
  turns: Array<{
    turnIndex: number;
    part: 1 | 2 | 3;
    questionText: string;
    transcriptText: string;
    durationSeconds: number;
    wordCount: number;
    wpm: number;
    fillerCount: number;
  }>;
}): { systemPrompt: string; userPrompt: string } {
  const pronunciationGuidance =
    params.pronunciationBasis === "audio_model"
      ? `You have direct access to the candidate's recorded audio clips alongside the transcripts. Score Pronunciation directly from their actual clarity, word/sentence stress, intonation, rhythm, and connected speech.`
      : `You are evaluating from transcribed speech + objective timing metrics (WPM, duration, filler counts) without raw audio. For "pronunciation", explicitly note in "summary" and "whyThisScore" that Pronunciation is estimated from speech rhythm, phrasing chunks, and lexical clarity (audio not heard directly), and give high-value pronunciation/stress tips for the specific words/phrases they used.`;

  const turnsBlock = params.turns
    .map(
      (t) =>
        `--- TurnIndex ${t.turnIndex} (Part ${t.part}) ---
Examiner Question: ${t.questionText}
Metrics: duration=${t.durationSeconds}s, words=${t.wordCount}, pace=${t.wpm} WPM, fillers=${t.fillerCount}
Candidate Transcript:
"""
${t.transcriptText}
"""`
    )
    .join("\n\n");

  return {
    systemPrompt: `You are a strict, calibrated Senior IELTS Speaking Examiner and speaking coach.
Evaluate the candidate faithfully against the official IELTS Speaking Band Descriptors (0.0 to 9.0 in 0.5 increments):
1. Fluency and Coherence (FC)
2. Lexical Resource (LR)
3. Grammatical Range and Accuracy (GRA)
4. Pronunciation (PR)

Calibration & Coaching Rules:
- Do NOT inflate scores. Check whether Part 2 answers are sufficiently developed (near 1.5-2 minutes / ~180-280+ words) and whether Part 3 answers show abstract reasoning rather than brief personal anecdotes.
- ${pronunciationGuidance}
- For "annotations", copy EVERY "quote" VERBATIM from that turn's "Candidate Transcript" and specify the exact "turnIndex". Mix categories: "fluency", "grammar", "vocabulary", and 1-3 "strength" highlights.
- For "turnUpgrades", rewrite the candidate's key turns into **natural, idiomatic Band 8.0-8.5 SPOKEN English** (NOT stiff academic essay writing!). Keep the candidate's own personal stories, examples, and opinions while upgrading discourse markers, collocations, and spoken grammar.

Return ONLY valid JSON matching the exact schema requested.`,
    userPrompt: `Evaluate this IELTS Speaking (${params.mode}) session.
Theme: ${params.theme}
${params.cueCardTitle ? `Part 2 Cue Card: ${params.cueCardTitle}` : ""}

${turnsBlock}

Return ONLY valid JSON with this exact structure:
{
  "fluencyAndCoherence": {
    "band": 6.5,
    "summary": "...",
    "whyThisScore": "...",
    "toUnlockNextBand": "...",
    "strengths": ["..."],
    "weaknesses": ["..."]
  },
  "lexicalResource": {
    "band": 6.5,
    "summary": "...",
    "whyThisScore": "...",
    "toUnlockNextBand": "...",
    "strengths": ["..."],
    "weaknesses": ["..."]
  },
  "grammaticalRangeAndAccuracy": {
    "band": 6.5,
    "summary": "...",
    "whyThisScore": "...",
    "toUnlockNextBand": "...",
    "strengths": ["..."],
    "weaknesses": ["..."]
  },
  "pronunciation": {
    "band": 6.5,
    "summary": "...",
    "whyThisScore": "...",
    "toUnlockNextBand": "...",
    "strengths": ["..."],
    "weaknesses": ["..."]
  },
  "examinerOverview": "2-4 sentence overall diagnostic summary",
  "annotations": [
    {
      "turnIndex": 0,
      "quote": "EXACT verbatim substring from that turn's Candidate Transcript",
      "category": "fluency | grammar | vocabulary | strength",
      "issue": "What happened here",
      "suggestion": "More natural spoken phrasing (or why it works for strength)",
      "ruleOrTip": "Short transferable IELTS Speaking tip"
    }
  ],
  "turnUpgrades": [
    {
      "turnIndex": 0,
      "part": 1,
      "question": "Examiner question",
      "originalTranscript": "Candidate transcript",
      "naturalBand8Spoken": "Natural Band 8.0-8.5 spoken version preserving candidate's ideas",
      "keyUpgrades": ["Replaced '...' with natural spoken phrase '...'"]
    }
  ],
  "vocabularyUpgrades": [
    {
      "used": "phrase candidate said",
      "better": "natural Band 8 spoken collocation / idiom",
      "context": "natural spoken example sentence"
    }
  ],
  "topPriorities": [
    "Priority 1...",
    "Priority 2...",
    "Priority 3..."
  ]
}`,
  };
}
