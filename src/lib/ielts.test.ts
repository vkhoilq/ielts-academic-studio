import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { resolveAnnotations } from "./annotations.ts";
import {
  createReadAloudAttempt,
  createReadingAttempt,
  createReadingTest,
  createSpeakingSession,
  createSubmissionWithEvaluation,
  createTopic,
  deleteReadAloudAttemptById,
  deleteReadingAttemptById,
  deleteSpeakingSessionById,
  deleteSubmissionById,
  getReadAloudAttemptById,
  getReadingAttemptDetailById,
  getSpeakingSessionDetailById,
  getSubmissionDetailById,
  listReadAloudAttempts,
  listReadingAttempts,
  listSpeakingSessions,
  listSubmissions,
  saveSpeakingEvaluation,
  saveSpeakingTurn,
} from "./db.ts";
import {
  advanceKaraokeCursor,
  alignSpokenToArticlePrefix,
  extractArticleFromHtml,
  isPrivateIpAddress,
} from "./read-aloud.ts";
import {
  calculateReadingBand,
  gradeReadingSubmission,
  parseCustomPassageParagraphs,
} from "./reading.ts";
import {
  analyzeSpokenMetrics,
  calculateOverallBand,
  countWords,
  snapHalfBand,
} from "./ielts.ts";
import { encodePcmToWav } from "./wav.ts";
import {
  buildDeepgramUrl,
  extractMessageContentFromChatBody,
  getLlmConfigSummary,
  resolveSpeechProvider,
} from "./llm.ts";

test("IELTS band rounding follows official .25 and .75 rules", () => {
  assert.equal(snapHalfBand(6.24), 6.0);
  assert.equal(snapHalfBand(6.25), 6.5);
  assert.equal(snapHalfBand(6.74), 6.5);
  assert.equal(snapHalfBand(6.75), 7.0);
  assert.equal(snapHalfBand(11), 9.0);
  assert.equal(snapHalfBand(-1), 0.0);

  // Average = 6.25 -> rounds up to 6.5
  assert.equal(calculateOverallBand([6.0, 6.5, 6.5, 6.0]), 6.5);
  // Average = 6.75 -> rounds up to 7.0
  assert.equal(calculateOverallBand([6.5, 7.0, 7.0, 6.5]), 7.0);
  // Average = 6.125 -> rounds down to 6.0
  assert.equal(calculateOverallBand([6.0, 6.0, 6.5, 6.0]), 6.0);
  // Average = 6.625 -> rounds down to 6.5
  assert.equal(calculateOverallBand([6.5, 6.5, 7.0, 6.5]), 6.5);
});

test("countWords and analyzeSpokenMetrics compute WPM and fillers accurately", () => {
  assert.equal(countWords(""), 0);
  assert.equal(countWords("   \n\t "), 0);
  assert.equal(countWords("One two   three\nfour."), 4);

  const transcript =
    "Um, I actually enjoy reading in the evening, you know, because it helps me unwind after work.";
  // 17 words in 10 seconds = 102 WPM; fillers: "Um", "actually", "you know" -> 3
  const metrics = analyzeSpokenMetrics(transcript, 10);
  assert.equal(metrics.wordCount, 17);
  assert.equal(metrics.wpm, 102);
  assert.equal(metrics.fillerCount, 3);
  assert.equal(metrics.fillerBreakdown["um"], 1);
  assert.equal(metrics.fillerBreakdown["actually"], 1);
  assert.equal(metrics.fillerBreakdown["you know"], 1);
});

test("resolveAnnotations matches exact, whitespace-normalized, and smart-quote text", () => {
  const essay =
    "Many people believe that\n  technology improves   education. However, students’ focus may decline.";

  const result = resolveAnnotations(essay, [
    {
      quote: "technology improves education.",
      category: "strength",
      issue: "Clear clause.",
      suggestion: "Keep this direct phrasing.",
      ruleOrTip: "Concise subject-verb-object structure.",
    },
    {
      quote: "students' focus may decline.",
      category: "vocabulary",
      issue: "Good academic register.",
      suggestion: "Could also say 'students' attention spans'.",
      ruleOrTip: "Use precise noun phrases.",
    },
    {
      quote: "completely missing quote",
      category: "grammar",
      issue: "Fallback check.",
      suggestion: "Should appear in unmatched.",
      ruleOrTip: "Always keep unmatched notes.",
    },
  ]);

  assert.equal(result.spans.length, 2);
  assert.equal(result.unmatched.length, 1);
  assert.equal(result.unmatched[0].annotation.quote, "completely missing quote");
  assert.equal(
    essay.slice(result.spans[0].start, result.spans[0].end),
    "technology improves   education."
  );
  assert.equal(
    essay.slice(result.spans[1].start, result.spans[1].end),
    "students’ focus may decline."
  );
});

test("SQLite Writing CRUD roundtrip creates topic, submission, evaluation, and deletes cleanly", () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "ielts-db-test-"));
  const dbFile = path.join(tempDir, "test.db");
  process.env.SQLITE_DB_PATH = dbFile;

  const topic = createTopic({
    taskType: "task2",
    questionType: "Opinion (Agree / Disagree)",
    theme: "Education",
    promptText: "Some people think universities should be free for all students.",
    chartSpec: null,
    isCustom: false,
  });

  const { submissionId } = createSubmissionWithEvaluation({
    topicId: topic.id,
    essayText: "Free university education can promote social mobility across society.",
    wordCount: 10,
    durationSeconds: 320,
    examMode: true,
    modelName: "test-model",
    overallBand: 7.0,
    taTrBand: 7.0,
    ccBand: 7.0,
    lrBand: 7.0,
    graBand: 7.0,
    evaluationPayload: {
      taskAchievementOrResponse: {
        band: 7.0,
        summary: "Clear stance.",
        whyThisScore: "Addresses prompt clearly.",
        toUnlockNextBand: "Extend with concrete evidence.",
        strengths: ["Direct thesis"],
        weaknesses: ["Needs more depth"],
      },
      coherenceAndCohesion: {
        band: 7.0,
        summary: "Logical flow.",
        whyThisScore: "Clear progression.",
        toUnlockNextBand: "Use subtler referencing.",
        strengths: [],
        weaknesses: [],
      },
      lexicalResource: {
        band: 7.0,
        summary: "Good collocations.",
        whyThisScore: "Uses 'social mobility'.",
        toUnlockNextBand: "Broaden academic lexis.",
        strengths: [],
        weaknesses: [],
      },
      grammaticalRangeAndAccuracy: {
        band: 7.0,
        summary: "Accurate sentence.",
        whyThisScore: "Error-free.",
        toUnlockNextBand: "Add complex clauses.",
        strengths: [],
        weaknesses: [],
      },
      examinerOverview: "Solid Band 7.0 sample.",
      annotations: [],
      paragraphRewrites: [],
      vocabularyUpgrades: [],
      topPriorities: ["Develop body paragraphs fully."],
    },
  });

  const detail = getSubmissionDetailById(submissionId);
  assert.ok(detail);
  assert.equal(detail.evaluation.overallBand, 7.0);
  assert.equal(detail.submission.attemptNumber, 1);

  const list = listSubmissions({ taskType: "task2" });
  assert.ok(list.some((item) => item.id === submissionId));

  assert.equal(deleteSubmissionById(submissionId), true);
  assert.equal(getSubmissionDetailById(submissionId), null);

  fs.rmSync(tempDir, { recursive: true, force: true });
});

test("SQLite Speaking CRUD roundtrip supports retakes, turns, evaluation, and audio cleanup", () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "ielts-speaking-test-"));
  process.env.SQLITE_DB_PATH = path.join(tempDir, "test.db");
  process.env.SPEAKING_AUDIO_DIR = path.join(tempDir, "audio");

  const plan = {
    theme: "Travel & Places",
    part1Intro: "Let's talk about travel.",
    part1Questions: ["Do you enjoy travelling?"],
    cueCard: {
      topicTitle: "Describe a memorable journey you took.",
      instructions: "You should say:",
      bulletPoints: ["where you went", "who you went with", "what happened", "and explain why it was memorable"],
      followUpLeadIn: "Would you go back?",
    },
    part3Questions: ["How has tourism changed in your country?"],
  };

  const session1 = createSpeakingSession({
    mode: "full",
    theme: plan.theme,
    cueCard: plan.cueCard,
    questionsPlan: plan,
  });

  const audioDir1 = path.join(process.env.SPEAKING_AUDIO_DIR, session1.id);
  fs.mkdirSync(audioDir1, { recursive: true });
  const clipPath = path.join(audioDir1, "turn-0.webm");
  fs.writeFileSync(clipPath, Buffer.from("fake-audio"));

  saveSpeakingTurn({
    sessionId: session1.id,
    part: 1,
    turnIndex: 0,
    questionText: "Do you enjoy travelling?",
    userNotes: "",
    transcriptText: "Yes, I really love exploring coastal towns whenever I get time off.",
    audioPath: clipPath,
    durationSeconds: 10,
    wordCount: 12,
    wpm: 72,
    fillerCount: 0,
  });

  saveSpeakingEvaluation({
    sessionId: session1.id,
    modelName: "test-model",
    overallBand: 7.0,
    fcBand: 7.0,
    lrBand: 7.0,
    graBand: 7.0,
    prBand: 7.0,
    pronunciationBasis: "transcript_inferred",
    payload: {
      fluencyAndCoherence: {
        band: 7.0,
        summary: "Smooth response.",
        whyThisScore: "Clear expansion.",
        toUnlockNextBand: "Extend with a contrast.",
        strengths: [],
        weaknesses: [],
      },
      lexicalResource: {
        band: 7.0,
        summary: "Natural phrasing.",
        whyThisScore: "Good collocation 'coastal towns'.",
        toUnlockNextBand: "Add idiomatic phrasing.",
        strengths: [],
        weaknesses: [],
      },
      grammaticalRangeAndAccuracy: {
        band: 7.0,
        summary: "Accurate complex clause.",
        whyThisScore: "Error-free.",
        toUnlockNextBand: "Vary sentence openers.",
        strengths: [],
        weaknesses: [],
      },
      pronunciation: {
        band: 7.0,
        summary: "Inferred from fluency.",
        whyThisScore: "Steady pacing.",
        toUnlockNextBand: "Use audio model for direct scoring.",
        strengths: [],
        weaknesses: [],
      },
      examinerOverview: "Good start.",
      annotations: [],
      turnUpgrades: [],
      vocabularyUpgrades: [],
      topPriorities: ["Elaborate further in Part 1."],
    },
  });

  // Retake linked to session1
  const session2 = createSpeakingSession({
    mode: session1.mode,
    theme: session1.theme,
    cueCard: session1.cueCard,
    questionsPlan: session1.questionsPlan,
    parentSessionId: session1.id,
  });

  assert.equal(session2.attemptNumber, 2);
  assert.equal(session2.rootSessionId, session1.id);

  const detail1 = getSpeakingSessionDetailById(session1.id);
  assert.ok(detail1);
  assert.equal(detail1.attempts.length, 2);
  assert.equal(detail1.evaluation?.overallBand, 7.0);

  const list = listSpeakingSessions({ mode: "full" });
  assert.equal(list.length, 2);

  assert.equal(deleteSpeakingSessionById(session1.id), true);
  assert.equal(fs.existsSync(audioDir1), false);
  assert.equal(getSpeakingSessionDetailById(session1.id), null);

  fs.rmSync(tempDir, { recursive: true, force: true });
});

test("encodePcmToWav writes a valid 16kHz 16-bit mono RIFF/WAVE header", () => {
  const samples = new Float32Array([0, 0.5, -0.5, 1, -1]);
  const wav = encodePcmToWav(samples, 16000);
  assert.equal(wav.length, 44 + samples.length * 2);
  assert.equal(String.fromCharCode(...wav.slice(0, 4)), "RIFF");
  assert.equal(String.fromCharCode(...wav.slice(8, 12)), "WAVE");
  assert.equal(String.fromCharCode(...wav.slice(12, 16)), "fmt ");
  assert.equal(String.fromCharCode(...wav.slice(36, 40)), "data");
});

test("extractMessageContentFromChatBody parses both JSON completions and SSE chunk streams", () => {
  const standardJson = JSON.stringify({
    choices: [{ message: { content: '{"ok":true}' } }],
  });
  assert.equal(extractMessageContentFromChatBody(standardJson), '{"ok":true}');

  const sseStream = [
    'data: {"id":"1","object":"chat.completion.chunk","choices":[{"index":0,"delta":{"role":"assistant"}}]}',
    "",
    'data: {"id":"1","object":"chat.completion.chunk","choices":[{"index":0,"delta":{"content":"```json\\n{\\"heard\\": "}}]}',
    "",
    'data: {"id":"1","object":"chat.completion.chunk","choices":[{"index":0,"delta":{"content":"\\"hello\\"}\\n```"}}]}',
    "",
    "data: [DONE]",
  ].join("\n");
  assert.equal(
    extractMessageContentFromChatBody(sseStream),
    '```json\n{"heard": "hello"}\n```'
  );
});

test("Deepgram provider detection and URL normalization handle defaults cleanly", () => {
  assert.equal(
    resolveSpeechProvider({
      explicitProvider: "deepgram",
      deepgramModelPrefixes: ["nova-"],
    }),
    "deepgram"
  );
  assert.equal(
    resolveSpeechProvider({
      model: "nova-3",
      deepgramModelPrefixes: ["nova-"],
    }),
    "deepgram"
  );
  assert.equal(
    resolveSpeechProvider({
      baseURL: "https://api.deepgram.com/v1",
      deepgramModelPrefixes: ["aura-"],
    }),
    "deepgram"
  );
  assert.equal(
    resolveSpeechProvider({
      model: "whisper-1",
      deepgramModelPrefixes: ["nova-"],
    }),
    "openai"
  );

  assert.equal(
    buildDeepgramUrl("https://api.deepgram.com", "/v1/listen"),
    "https://api.deepgram.com/v1/listen"
  );
  assert.equal(
    buildDeepgramUrl("https://api.deepgram.com/v1/", "/v1/speak"),
    "https://api.deepgram.com/v1/speak"
  );

  const prev = {
    STT_PROVIDER: process.env.STT_PROVIDER,
    STT_API_KEY: process.env.STT_API_KEY,
    STT_MODEL: process.env.STT_MODEL,
    STT_BASE_URL: process.env.STT_BASE_URL,
    TTS_PROVIDER: process.env.TTS_PROVIDER,
    TTS_API_KEY: process.env.TTS_API_KEY,
    TTS_MODEL: process.env.TTS_MODEL,
    TTS_BASE_URL: process.env.TTS_BASE_URL,
  };
  try {
    delete process.env.STT_BASE_URL;
    delete process.env.STT_MODEL;
    delete process.env.TTS_BASE_URL;
    delete process.env.TTS_MODEL;
    process.env.STT_PROVIDER = "deepgram";
    process.env.STT_API_KEY = "dg-test-key";
    process.env.TTS_PROVIDER = "deepgram";
    process.env.TTS_API_KEY = "dg-test-key";

    const summary = getLlmConfigSummary();
    assert.equal(summary.stt.provider, "deepgram");
    assert.equal(summary.stt.baseUrlHost, "api.deepgram.com");
    assert.equal(summary.stt.model, "nova-3");
    assert.equal(summary.stt.configured, true);

    assert.equal(summary.tts.provider, "deepgram");
    assert.equal(summary.tts.baseUrlHost, "api.deepgram.com");
    assert.equal(summary.tts.model, "aura-2-thalia-en");
    assert.equal(summary.tts.configured, true);
  } finally {
    for (const [k, v] of Object.entries(prev)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
});

test("Academic Reading band table and deterministic grading handle aliases and word limits", () => {
  assert.equal(calculateReadingBand(40, 40), 9.0);
  assert.equal(calculateReadingBand(35, 40), 8.0);
  assert.equal(calculateReadingBand(30, 40), 7.0);
  assert.equal(calculateReadingBand(23, 40), 6.0);
  assert.equal(calculateReadingBand(0, 40), 0);
  // Scaled 10/13 -> 31/40 -> 7.0
  assert.equal(calculateReadingBand(10, 13), 7.0);

  const questions = [
    {
      questionNumber: 1,
      passageNumber: 1,
      type: "tfng" as const,
      instruction: "TFNG",
      prompt: "Claim 1",
      options: ["TRUE", "FALSE", "NOT GIVEN"],
      wordLimit: null,
      correctAnswers: ["NOT GIVEN"],
      evidenceParagraph: "",
      evidenceQuote: "",
      explanation: "Not mentioned.",
    },
    {
      questionNumber: 2,
      passageNumber: 1,
      type: "matching_headings" as const,
      instruction: "Headings",
      prompt: "Paragraph B",
      options: ["i. Early origins", "ii. Modern decline"],
      wordLimit: null,
      correctAnswers: ["ii. Modern decline"],
      evidenceParagraph: "B",
      evidenceQuote: "Decline started in 1990.",
      explanation: "Matches ii.",
    },
    {
      questionNumber: 3,
      passageNumber: 1,
      type: "summary_completion" as const,
      instruction: "NO MORE THAN TWO WORDS",
      prompt: "Rivers carry ____.",
      options: [],
      wordLimit: 2,
      correctAnswers: ["rich sediment"],
      evidenceParagraph: "A",
      evidenceQuote: "Rivers carry rich sediment downstream.",
      explanation: "Direct quote.",
    },
    {
      questionNumber: 4,
      passageNumber: 1,
      type: "summary_completion" as const,
      instruction: "NO MORE THAN TWO WORDS",
      prompt: "Built in ____.",
      options: [],
      wordLimit: 2,
      correctAnswers: ["stone"],
      evidenceParagraph: "A",
      evidenceQuote: "Built in stone.",
      explanation: "Direct quote.",
    },
  ];

  const graded = gradeReadingSubmission(questions, {
    "1": "ng", // alias for NOT GIVEN
    "2": "ii", // roman numeral prefix match
    "3": "RICH SEDIMENT", // case-insensitive
    "4": "very heavy stone", // exceeds wordLimit=2!
  });

  assert.equal(graded.rawScore, 3);
  assert.equal(graded.totalQuestions, 4);
  assert.equal(graded.results[0].isCorrect, true);
  assert.equal(graded.results[1].isCorrect, true);
  assert.equal(graded.results[2].isCorrect, true);
  assert.equal(graded.results[3].isCorrect, false);
  assert.equal(graded.results[3].wordLimitExceeded, true);
});

test("parseCustomPassageParagraphs and SQLite Reading CRUD roundtrip", () => {
  const paragraphs = parseCustomPassageParagraphs(
    "A. First paragraph has more than twenty characters easily.\n\nSecond paragraph also has enough characters to pass."
  );
  assert.equal(paragraphs.length, 2);
  assert.equal(paragraphs[0].label, "A");
  assert.equal(paragraphs[1].label, "B");

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "ielts-reading-test-"));
  process.env.SQLITE_DB_PATH = path.join(tempDir, "test.db");

  const testRec = createReadingTest({
    mode: "single",
    theme: "Urban Design",
    title: "Green Cities",
    isCustom: true,
    passages: [{ passageNumber: 1, title: "Green Cities", subtitle: "", paragraphs }],
    questions: [
      {
        questionNumber: 1,
        passageNumber: 1,
        type: "tfng",
        instruction: "TFNG",
        prompt: "First paragraph exists.",
        options: ["TRUE", "FALSE", "NOT GIVEN"],
        wordLimit: null,
        correctAnswers: ["TRUE"],
        evidenceParagraph: "A",
        evidenceQuote: "First paragraph has more than twenty characters easily.",
        explanation: "Explicitly stated.",
      },
    ],
  });

  const { attemptId } = createReadingAttempt({
    testId: testRec.id,
    answers: { "1": "TRUE" },
    highlights: [],
    rawScore: 1,
    totalQuestions: 1,
    estimatedBand: 9.0,
    breakdown: [
      {
        type: "tfng",
        label: "True / False / Not Given",
        correct: 1,
        total: 1,
        accuracyPct: 100,
      },
    ],
    results: [
      {
        questionNumber: 1,
        passageNumber: 1,
        type: "tfng",
        prompt: "First paragraph exists.",
        userAnswer: "TRUE",
        correctAnswers: ["TRUE"],
        isCorrect: true,
        wordLimitExceeded: false,
        evidenceParagraph: "A",
        evidenceQuote: "First paragraph has more than twenty characters easily.",
        explanation: "Explicitly stated.",
      },
    ],
    durationSeconds: 45,
  });

  const { attemptId: retakeId } = createReadingAttempt({
    testId: testRec.id,
    parentAttemptId: attemptId,
    answers: { "1": "FALSE" },
    highlights: [],
    rawScore: 0,
    totalQuestions: 1,
    estimatedBand: 0,
    breakdown: [],
    results: [],
    durationSeconds: 30,
  });

  const detail = getReadingAttemptDetailById(retakeId);
  assert.ok(detail);
  assert.equal(detail.attempt.attemptNumber, 2);
  assert.equal(detail.attempts.length, 2);

  const list = listReadingAttempts({ mode: "single" });
  assert.equal(list.length, 2);

  assert.equal(deleteReadingAttemptById(attemptId), true);
  assert.equal(deleteReadingAttemptById(retakeId), true);
  assert.equal(getReadingAttemptDetailById(retakeId), null);

  fs.rmSync(tempDir, { recursive: true, force: true });
});

test("extractArticleFromHtml strips noise and filters private SSRF IPs", () => {
  assert.equal(isPrivateIpAddress("127.0.0.1"), true);
  assert.equal(isPrivateIpAddress("192.168.100.223"), true);
  assert.equal(isPrivateIpAddress("10.0.0.1"), true);
  assert.equal(isPrivateIpAddress("::1"), true);
  assert.equal(isPrivateIpAddress("8.8.8.8"), false);

  const sampleHtml = `
    <html>
      <head><title>Ignored Title</title></head>
      <body>
        <nav><p>Home Politics World Sports Subscribe today for unlimited access.</p></nav>
        <article>
          <h1>Urban Forests Cool Busy Streets</h1>
          <p>Municipal planners are planting drought-tolerant native trees across commuter corridors to lower summer pavement temperatures.</p>
          <p>Early trials demonstrate measurable reductions in afternoon cooling electricity demand.</p>
          <p>All rights reserved. Cookie policy settings apply.</p>
        </article>
        <script>console.log("ignore me");</script>
      </body>
    </html>
  `;

  const extracted = extractArticleFromHtml(sampleHtml);
  assert.equal(extracted.title, "Urban Forests Cool Busy Streets");
  assert.equal(extracted.paragraphs.length, 2);
  assert.ok(extracted.paragraphs[0].includes("drought-tolerant native trees"));
  assert.ok(extracted.wordCount > 15);
});

test("advanceKaraokeCursor and alignSpokenToArticlePrefix support early cutoff and accuracy diffing", () => {
  const article =
    "Global cities are investing in coastal defenses to protect neighborhoods from rising tides. Many engineers favor restoring wetlands alongside concrete seawalls.";
  const norm = [
    "global",
    "cities",
    "are",
    "investing",
    "in",
    "coastal",
    "defenses",
    "to",
    "protect",
    "neighborhoods",
  ];

  const nextCursor = advanceKaraokeCursor(norm, 0, "global cities are costal");
  assert.equal(nextCursor, 3); // Stops after "are" when "coastal" -> "costal"

  const afterMatch = advanceKaraokeCursor(norm, nextCursor, "defenses to protect");
  assert.equal(afterMatch, 9);

  // Simulate reader stopping after sentence 1 ("rising tides.") with one misread word ("custom" vs "coastal")
  const transcript =
    "Global cities are investing in custom defenses to protect neighborhoods from rising tides.";
  const alignment = alignSpokenToArticlePrefix(article, transcript, 13);

  assert.equal(alignment.totalWordCount, 21);
  assert.equal(alignment.evaluatedUpToIndex, 13); // Sentence 2 was NOT penalized!
  assert.equal(alignment.matchedCount, 12);
  assert.equal(alignment.substitutedCount, 1);
  assert.equal(alignment.missedCount, 0);
  const subToken = alignment.tokens.find((t) => t.status === "substituted");
  assert.equal(subToken?.expectedDisplay, "coastal");
  assert.equal(subToken?.heardWord, "custom");
});

test("SQLite Read-Aloud CRUD saves, lists, retrieves, and cleans up audio on delete", () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "ielts-ra-test-"));
  process.env.SQLITE_DB_PATH = path.join(tempDir, "test.db");

  const audioFile = path.join(tempDir, "clip.wav");
  fs.writeFileSync(audioFile, "RIFFfake");

  const alignment = alignSpokenToArticlePrefix(
    "Clean water sustains urban ecosystems.",
    "Clean water sustains urban ecosystems."
  );

  const { id } = createReadAloudAttempt({
    title: "Water Sustainability",
    sourceUrl: "https://example.com/water",
    sourceDomain: "example.com",
    articleText: "Clean water sustains urban ecosystems.",
    paragraphs: ["Clean water sustains urban ecosystems."],
    evaluatedWordCount: 5,
    totalWordCount: 5,
    transcriptText: "Clean water sustains urban ecosystems.",
    audioPath: audioFile,
    durationSeconds: 4,
    wpm: 75,
    accuracyPercent: 100,
    overallScore: 92,
    pronunciationBand: 8.0,
    evaluationBasis: "audio_model",
    modelName: "gpt-4o-audio-preview",
    alignment,
    evaluation: {
      overallScore: 92,
      estimatedPronunciationBand: 8.0,
      intonationScore: 90,
      stressAndRhythmScore: 91,
      clarityAndArticulationScore: 94,
      overview: "Clear articulation and natural pausing.",
      intonationFeedback: {
        summary: "Steady falling cadence.",
        pausingAndChunking: "Clean clause chunking.",
        pitchAndEmphasis: "Good stress on sustains.",
        strengths: ["Crisp final consonants"],
        weaknesses: [],
      },
      pronunciationIssues: [],
      pacingNote: "Clear steady pace.",
      practiceDrills: ["Clean water sustains urban ecosystems."],
    },
  });

  const list = listReadAloudAttempts();
  assert.equal(list.attempts.length, 1);
  assert.equal(list.attempts[0].title, "Water Sustainability");

  const detail = getReadAloudAttemptById(id);
  assert.ok(detail);
  assert.equal(detail.attempt.accuracyPercent, 100);
  assert.equal(detail.attempt.evaluation.overallScore, 92);

  assert.equal(deleteReadAloudAttemptById(id), true);
  assert.equal(fs.existsSync(audioFile), false);
  assert.equal(getReadAloudAttemptById(id), null);

  fs.rmSync(tempDir, { recursive: true, force: true });
});
