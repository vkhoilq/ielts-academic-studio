import Database from "better-sqlite3";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type {
  EvaluationPayload,
  PronunciationBasis,
  ReadAloudAttemptDetail,
  ReadAloudAttemptSummary,
  ReadAloudEvaluationPayload,
  ReadAloudWordAlignment,
  ReadingAttemptDetail,
  ReadingAttemptSummary,
  ReadingGradedResult,
  ReadingHighlight,
  ReadingMode,
  ReadingPassage,
  ReadingQuestion,
  ReadingTestRecord,
  ReadingTypeBreakdown,
  SpeakingCueCard,
  SpeakingEvaluationPayload,
  SpeakingMode,
  SpeakingPart,
  SpeakingPlan,
  SpeakingSessionDetail,
  SpeakingSessionRecord,
  SpeakingSessionSummary,
  SpeakingTurnRecord,
  SubmissionDetail,
  SubmissionSummary,
  Task1ChartSpec,
  TaskType,
  TopicRecord,
} from "./types";

const globalForDb = globalThis as unknown as {
  __ieltsSqliteDb?: Database.Database;
  __ieltsSqliteDbPath?: string;
};

function getDbPath(): string {
  return (
    process.env.SQLITE_DB_PATH || path.join(process.cwd(), "data", "ielts.db")
  );
}

export function getSpeakingAudioDir(): string {
  return (
    process.env.SPEAKING_AUDIO_DIR || path.join(process.cwd(), "data", "audio")
  );
}

function initSchema(db: Database.Database): void {
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");

  db.exec(`
    CREATE TABLE IF NOT EXISTS topics (
      id TEXT PRIMARY KEY,
      task_type TEXT NOT NULL CHECK(task_type IN ('task1', 'task2')),
      question_type TEXT NOT NULL,
      theme TEXT NOT NULL,
      prompt_text TEXT NOT NULL,
      chart_spec_json TEXT,
      is_custom INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS submissions (
      id TEXT PRIMARY KEY,
      topic_id TEXT NOT NULL REFERENCES topics(id) ON DELETE CASCADE,
      parent_submission_id TEXT REFERENCES submissions(id) ON DELETE SET NULL,
      attempt_number INTEGER NOT NULL DEFAULT 1,
      essay_text TEXT NOT NULL,
      word_count INTEGER NOT NULL,
      duration_seconds INTEGER NOT NULL DEFAULT 0,
      exam_mode INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS evaluations (
      id TEXT PRIMARY KEY,
      submission_id TEXT NOT NULL UNIQUE REFERENCES submissions(id) ON DELETE CASCADE,
      model_name TEXT NOT NULL,
      overall_band REAL NOT NULL,
      ta_tr_band REAL NOT NULL,
      cc_band REAL NOT NULL,
      lr_band REAL NOT NULL,
      gra_band REAL NOT NULL,
      result_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_topics_created_at ON topics(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_submissions_created_at ON submissions(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_submissions_topic_id ON submissions(topic_id);

    CREATE TABLE IF NOT EXISTS speaking_sessions (
      id TEXT PRIMARY KEY,
      root_session_id TEXT NOT NULL,
      parent_session_id TEXT REFERENCES speaking_sessions(id) ON DELETE SET NULL,
      attempt_number INTEGER NOT NULL DEFAULT 1,
      mode TEXT NOT NULL CHECK(mode IN ('full', 'part1', 'part2', 'part3')),
      theme TEXT NOT NULL,
      cue_card_json TEXT,
      questions_plan_json TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'in_progress' CHECK(status IN ('in_progress', 'completed')),
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS speaking_turns (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL REFERENCES speaking_sessions(id) ON DELETE CASCADE,
      part INTEGER NOT NULL CHECK(part IN (1, 2, 3)),
      turn_index INTEGER NOT NULL,
      question_text TEXT NOT NULL,
      user_notes TEXT NOT NULL DEFAULT '',
      transcript_text TEXT NOT NULL,
      audio_path TEXT,
      duration_seconds INTEGER NOT NULL DEFAULT 0,
      word_count INTEGER NOT NULL DEFAULT 0,
      wpm REAL NOT NULL DEFAULT 0,
      filler_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS speaking_evaluations (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL UNIQUE REFERENCES speaking_sessions(id) ON DELETE CASCADE,
      model_name TEXT NOT NULL,
      overall_band REAL NOT NULL,
      fc_band REAL NOT NULL,
      lr_band REAL NOT NULL,
      gra_band REAL NOT NULL,
      pr_band REAL NOT NULL,
      pronunciation_basis TEXT NOT NULL CHECK(pronunciation_basis IN ('audio_model', 'transcript_inferred')),
      result_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_speaking_sessions_created_at ON speaking_sessions(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_speaking_sessions_root_id ON speaking_sessions(root_session_id);
    CREATE INDEX IF NOT EXISTS idx_speaking_turns_session_id ON speaking_turns(session_id, turn_index ASC);

    CREATE TABLE IF NOT EXISTS reading_tests (
      id TEXT PRIMARY KEY,
      mode TEXT NOT NULL CHECK(mode IN ('full', 'single', 'drill')),
      theme TEXT NOT NULL,
      title TEXT NOT NULL,
      is_custom INTEGER NOT NULL DEFAULT 0,
      total_questions INTEGER NOT NULL,
      passages_json TEXT NOT NULL,
      questions_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS reading_attempts (
      id TEXT PRIMARY KEY,
      test_id TEXT NOT NULL REFERENCES reading_tests(id) ON DELETE CASCADE,
      root_attempt_id TEXT NOT NULL,
      parent_attempt_id TEXT REFERENCES reading_attempts(id) ON DELETE SET NULL,
      attempt_number INTEGER NOT NULL DEFAULT 1,
      answers_json TEXT NOT NULL,
      highlights_json TEXT NOT NULL,
      raw_score INTEGER NOT NULL,
      total_questions INTEGER NOT NULL,
      estimated_band REAL NOT NULL,
      breakdown_json TEXT NOT NULL,
      results_json TEXT NOT NULL,
      duration_seconds INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_reading_tests_created_at ON reading_tests(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_reading_attempts_created_at ON reading_attempts(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_reading_attempts_test_id ON reading_attempts(test_id);
    CREATE INDEX IF NOT EXISTS idx_reading_attempts_root_id ON reading_attempts(root_attempt_id);

    CREATE TABLE IF NOT EXISTS read_aloud_attempts (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      source_url TEXT,
      source_domain TEXT NOT NULL DEFAULT '',
      article_text TEXT NOT NULL,
      paragraphs_json TEXT NOT NULL,
      evaluated_word_count INTEGER NOT NULL DEFAULT 0,
      total_word_count INTEGER NOT NULL DEFAULT 0,
      transcript_text TEXT NOT NULL,
      audio_path TEXT,
      duration_seconds INTEGER NOT NULL DEFAULT 0,
      wpm REAL NOT NULL DEFAULT 0,
      accuracy_percent REAL NOT NULL DEFAULT 0,
      overall_score INTEGER NOT NULL DEFAULT 0,
      pronunciation_band REAL NOT NULL DEFAULT 0,
      evaluation_basis TEXT NOT NULL CHECK(evaluation_basis IN ('audio_model', 'transcript_inferred')),
      model_name TEXT NOT NULL,
      alignment_json TEXT NOT NULL,
      evaluation_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_read_aloud_attempts_created_at ON read_aloud_attempts(created_at DESC);
  `);
}

export function getDb(): Database.Database {
  const dbPath = getDbPath();
  if (!globalForDb.__ieltsSqliteDb || globalForDb.__ieltsSqliteDbPath !== dbPath) {
    if (globalForDb.__ieltsSqliteDb) {
      globalForDb.__ieltsSqliteDb.close();
    }
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    const db = new Database(dbPath);
    initSchema(db);
    globalForDb.__ieltsSqliteDb = db;
    globalForDb.__ieltsSqliteDbPath = dbPath;
  }
  return globalForDb.__ieltsSqliteDb;
}

interface TopicRow {
  id: string;
  task_type: TaskType;
  question_type: string;
  theme: string;
  prompt_text: string;
  chart_spec_json: string | null;
  is_custom: number;
  created_at: string;
}

function mapTopicRow(row: TopicRow): TopicRecord {
  return {
    id: row.id,
    taskType: row.task_type,
    questionType: row.question_type,
    theme: row.theme,
    promptText: row.prompt_text,
    chartSpec: row.chart_spec_json
      ? (JSON.parse(row.chart_spec_json) as Task1ChartSpec)
      : null,
    isCustom: Boolean(row.is_custom),
    createdAt: row.created_at,
  };
}

export function createTopic(input: {
  taskType: TaskType;
  questionType: string;
  theme: string;
  promptText: string;
  chartSpec: Task1ChartSpec | null;
  isCustom?: boolean;
}): TopicRecord {
  const db = getDb();
  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  const chartJson = input.chartSpec ? JSON.stringify(input.chartSpec) : null;

  db.prepare(
    `INSERT INTO topics (id, task_type, question_type, theme, prompt_text, chart_spec_json, is_custom, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    input.taskType,
    input.questionType,
    input.theme,
    input.promptText,
    chartJson,
    input.isCustom ? 1 : 0,
    createdAt
  );

  return {
    id,
    taskType: input.taskType,
    questionType: input.questionType,
    theme: input.theme,
    promptText: input.promptText,
    chartSpec: input.chartSpec,
    isCustom: Boolean(input.isCustom),
    createdAt,
  };
}

export function getTopicById(id: string): TopicRecord | null {
  const db = getDb();
  const row = db
    .prepare(`SELECT * FROM topics WHERE id = ?`)
    .get(id) as TopicRow | undefined;
  return row ? mapTopicRow(row) : null;
}

export function getRecentTopicPrompts(taskType: TaskType, limit = 10): string[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT prompt_text FROM topics WHERE task_type = ? ORDER BY created_at DESC LIMIT ?`
    )
    .all(taskType, limit) as Array<{ prompt_text: string }>;
  return rows.map((r) => r.prompt_text);
}

export function getNextAttemptNumber(topicId: string): number {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT COALESCE(MAX(attempt_number), 0) AS max_attempt FROM submissions WHERE topic_id = ?`
    )
    .get(topicId) as { max_attempt: number };
  return row.max_attempt + 1;
}

export function createSubmissionWithEvaluation(input: {
  topicId: string;
  parentSubmissionId?: string | null;
  essayText: string;
  wordCount: number;
  durationSeconds: number;
  examMode: boolean;
  modelName: string;
  overallBand: number;
  taTrBand: number;
  ccBand: number;
  lrBand: number;
  graBand: number;
  evaluationPayload: EvaluationPayload;
}): { submissionId: string; evaluationId: string } {
  const db = getDb();
  const submissionId = crypto.randomUUID();
  const evaluationId = crypto.randomUUID();
  const now = new Date().toISOString();

  const insertTx = db.transaction(() => {
    const attemptNumber = getNextAttemptNumber(input.topicId);

    db.prepare(
      `INSERT INTO submissions (id, topic_id, parent_submission_id, attempt_number, essay_text, word_count, duration_seconds, exam_mode, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      submissionId,
      input.topicId,
      input.parentSubmissionId ?? null,
      attemptNumber,
      input.essayText,
      input.wordCount,
      input.durationSeconds,
      input.examMode ? 1 : 0,
      now
    );

    db.prepare(
      `INSERT INTO evaluations (id, submission_id, model_name, overall_band, ta_tr_band, cc_band, lr_band, gra_band, result_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      evaluationId,
      submissionId,
      input.modelName,
      input.overallBand,
      input.taTrBand,
      input.ccBand,
      input.lrBand,
      input.graBand,
      JSON.stringify(input.evaluationPayload),
      now
    );
  });

  insertTx();
  return { submissionId, evaluationId };
}

export function listSubmissions(filters?: {
  taskType?: TaskType | "all";
  search?: string;
  limit?: number;
}): SubmissionSummary[] {
  const db = getDb();
  const conditions: string[] = [];
  const params: Array<string | number> = [];

  if (filters?.taskType && filters.taskType !== "all") {
    conditions.push("t.task_type = ?");
    params.push(filters.taskType);
  }

  if (filters?.search && filters.search.trim()) {
    const q = `%${filters.search.trim()}%`;
    conditions.push(
      "(t.prompt_text LIKE ? OR t.theme LIKE ? OR t.question_type LIKE ? OR s.essay_text LIKE ?)"
    );
    params.push(q, q, q, q);
  }

  const whereClause =
    conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
  const limit = filters?.limit ?? 100;
  params.push(limit);

  const rows = db
    .prepare(
      `SELECT
        s.id,
        s.topic_id,
        t.task_type,
        t.question_type,
        t.theme,
        t.prompt_text,
        s.attempt_number,
        s.word_count,
        s.duration_seconds,
        s.exam_mode,
        s.created_at,
        e.overall_band,
        e.ta_tr_band,
        e.cc_band,
        e.lr_band,
        e.gra_band,
        e.model_name
       FROM submissions s
       JOIN topics t ON t.id = s.topic_id
       JOIN evaluations e ON e.submission_id = s.id
       ${whereClause}
       ORDER BY s.created_at DESC
       LIMIT ?`
    )
    .all(...params) as Array<{
    id: string;
    topic_id: string;
    task_type: TaskType;
    question_type: string;
    theme: string;
    prompt_text: string;
    attempt_number: number;
    word_count: number;
    duration_seconds: number;
    exam_mode: number;
    created_at: string;
    overall_band: number;
    ta_tr_band: number;
    cc_band: number;
    lr_band: number;
    gra_band: number;
    model_name: string;
  }>;

  return rows.map((r) => ({
    id: r.id,
    topicId: r.topic_id,
    taskType: r.task_type,
    questionType: r.question_type,
    theme: r.theme,
    promptText: r.prompt_text,
    attemptNumber: r.attempt_number,
    wordCount: r.word_count,
    durationSeconds: r.duration_seconds,
    examMode: Boolean(r.exam_mode),
    createdAt: r.created_at,
    overallBand: r.overall_band,
    taTrBand: r.ta_tr_band,
    ccBand: r.cc_band,
    lrBand: r.lr_band,
    graBand: r.gra_band,
    modelName: r.model_name,
  }));
}

export function getSubmissionDetailById(id: string): SubmissionDetail | null {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT
        s.id AS s_id,
        s.topic_id AS s_topic_id,
        s.parent_submission_id AS s_parent_id,
        s.attempt_number AS s_attempt_number,
        s.essay_text AS s_essay_text,
        s.word_count AS s_word_count,
        s.duration_seconds AS s_duration_seconds,
        s.exam_mode AS s_exam_mode,
        s.created_at AS s_created_at,
        t.id AS t_id,
        t.task_type AS t_task_type,
        t.question_type AS t_question_type,
        t.theme AS t_theme,
        t.prompt_text AS t_prompt_text,
        t.chart_spec_json AS t_chart_spec_json,
        t.is_custom AS t_is_custom,
        t.created_at AS t_created_at,
        e.id AS e_id,
        e.model_name AS e_model_name,
        e.overall_band AS e_overall_band,
        e.ta_tr_band AS e_ta_tr_band,
        e.cc_band AS e_cc_band,
        e.lr_band AS e_lr_band,
        e.gra_band AS e_gra_band,
        e.result_json AS e_result_json,
        e.created_at AS e_created_at
       FROM submissions s
       JOIN topics t ON t.id = s.topic_id
       JOIN evaluations e ON e.submission_id = s.id
       WHERE s.id = ?`
    )
    .get(id) as
    | {
        s_id: string;
        s_topic_id: string;
        s_parent_id: string | null;
        s_attempt_number: number;
        s_essay_text: string;
        s_word_count: number;
        s_duration_seconds: number;
        s_exam_mode: number;
        s_created_at: string;
        t_id: string;
        t_task_type: TaskType;
        t_question_type: string;
        t_theme: string;
        t_prompt_text: string;
        t_chart_spec_json: string | null;
        t_is_custom: number;
        t_created_at: string;
        e_id: string;
        e_model_name: string;
        e_overall_band: number;
        e_ta_tr_band: number;
        e_cc_band: number;
        e_lr_band: number;
        e_gra_band: number;
        e_result_json: string;
        e_created_at: string;
      }
    | undefined;

  if (!row) return null;

  const attemptRows = db
    .prepare(
      `SELECT s.id, s.attempt_number, e.overall_band, s.word_count, s.created_at
       FROM submissions s
       JOIN evaluations e ON e.submission_id = s.id
       WHERE s.topic_id = ?
       ORDER BY s.attempt_number ASC`
    )
    .all(row.s_topic_id) as Array<{
    id: string;
    attempt_number: number;
    overall_band: number;
    word_count: number;
    created_at: string;
  }>;

  return {
    submission: {
      id: row.s_id,
      topicId: row.s_topic_id,
      parentSubmissionId: row.s_parent_id,
      attemptNumber: row.s_attempt_number,
      essayText: row.s_essay_text,
      wordCount: row.s_word_count,
      durationSeconds: row.s_duration_seconds,
      examMode: Boolean(row.s_exam_mode),
      createdAt: row.s_created_at,
    },
    topic: {
      id: row.t_id,
      taskType: row.t_task_type,
      questionType: row.t_question_type,
      theme: row.t_theme,
      promptText: row.t_prompt_text,
      chartSpec: row.t_chart_spec_json
        ? (JSON.parse(row.t_chart_spec_json) as Task1ChartSpec)
        : null,
      isCustom: Boolean(row.t_is_custom),
      createdAt: row.t_created_at,
    },
    evaluation: {
      id: row.e_id,
      modelName: row.e_model_name,
      overallBand: row.e_overall_band,
      taTrBand: row.e_ta_tr_band,
      ccBand: row.e_cc_band,
      lrBand: row.e_lr_band,
      graBand: row.e_gra_band,
      payload: JSON.parse(row.e_result_json) as EvaluationPayload,
      createdAt: row.e_created_at,
    },
    attempts: attemptRows.map((a) => ({
      id: a.id,
      attemptNumber: a.attempt_number,
      overallBand: a.overall_band,
      wordCount: a.word_count,
      createdAt: a.created_at,
    })),
  };
}

export function deleteSubmissionById(id: string): boolean {
  const db = getDb();
  const result = db.prepare(`DELETE FROM submissions WHERE id = ?`).run(id);
  return result.changes > 0;
}

// ==========================================
// IELTS Speaking Database Helpers
// ==========================================

interface SpeakingSessionRow {
  id: string;
  root_session_id: string;
  parent_session_id: string | null;
  attempt_number: number;
  mode: SpeakingMode;
  theme: string;
  cue_card_json: string | null;
  questions_plan_json: string;
  status: "in_progress" | "completed";
  created_at: string;
}

interface SpeakingTurnRow {
  id: string;
  session_id: string;
  part: SpeakingPart;
  turn_index: number;
  question_text: string;
  user_notes: string;
  transcript_text: string;
  audio_path: string | null;
  duration_seconds: number;
  word_count: number;
  wpm: number;
  filler_count: number;
  created_at: string;
}

function mapSpeakingSessionRow(row: SpeakingSessionRow): SpeakingSessionRecord {
  return {
    id: row.id,
    rootSessionId: row.root_session_id,
    parentSessionId: row.parent_session_id,
    attemptNumber: row.attempt_number,
    mode: row.mode,
    theme: row.theme,
    cueCard: row.cue_card_json
      ? (JSON.parse(row.cue_card_json) as SpeakingCueCard)
      : null,
    questionsPlan: JSON.parse(row.questions_plan_json) as SpeakingPlan,
    status: row.status,
    createdAt: row.created_at,
  };
}

function mapSpeakingTurnRow(row: SpeakingTurnRow): SpeakingTurnRecord {
  return {
    id: row.id,
    sessionId: row.session_id,
    part: row.part,
    turnIndex: row.turn_index,
    questionText: row.question_text,
    userNotes: row.user_notes,
    transcriptText: row.transcript_text,
    audioPath: row.audio_path,
    durationSeconds: row.duration_seconds,
    wordCount: row.word_count,
    wpm: row.wpm,
    fillerCount: row.filler_count,
    createdAt: row.created_at,
  };
}

export function getRecentSpeakingThemes(limit = 10): string[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT theme FROM speaking_sessions ORDER BY created_at DESC LIMIT ?`
    )
    .all(limit) as Array<{ theme: string }>;
  return rows.map((r) => r.theme);
}

export function createSpeakingSession(input: {
  mode: SpeakingMode;
  theme: string;
  cueCard: SpeakingCueCard | null;
  questionsPlan: SpeakingPlan;
  parentSessionId?: string | null;
}): SpeakingSessionRecord {
  const db = getDb();
  const id: string = crypto.randomUUID();
  const createdAt = new Date().toISOString();

  let rootSessionId: string = id;
  let attemptNumber = 1;

  if (input.parentSessionId) {
    const parent = db
      .prepare(
        `SELECT root_session_id FROM speaking_sessions WHERE id = ?`
      )
      .get(input.parentSessionId) as { root_session_id: string } | undefined;
    if (parent) {
      rootSessionId = parent.root_session_id;
      const maxRow = db
        .prepare(
          `SELECT COALESCE(MAX(attempt_number), 0) AS max_attempt FROM speaking_sessions WHERE root_session_id = ?`
        )
        .get(rootSessionId) as { max_attempt: number };
      attemptNumber = maxRow.max_attempt + 1;
    }
  }

  db.prepare(
    `INSERT INTO speaking_sessions
      (id, root_session_id, parent_session_id, attempt_number, mode, theme, cue_card_json, questions_plan_json, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'in_progress', ?)`
  ).run(
    id,
    rootSessionId,
    input.parentSessionId ?? null,
    attemptNumber,
    input.mode,
    input.theme,
    input.cueCard ? JSON.stringify(input.cueCard) : null,
    JSON.stringify(input.questionsPlan),
    createdAt
  );

  return {
    id,
    rootSessionId,
    parentSessionId: input.parentSessionId ?? null,
    attemptNumber,
    mode: input.mode,
    theme: input.theme,
    cueCard: input.cueCard,
    questionsPlan: input.questionsPlan,
    status: "in_progress",
    createdAt,
  };
}

export function getSpeakingSessionById(
  id: string
): SpeakingSessionRecord | null {
  const db = getDb();
  const row = db
    .prepare(`SELECT * FROM speaking_sessions WHERE id = ?`)
    .get(id) as SpeakingSessionRow | undefined;
  return row ? mapSpeakingSessionRow(row) : null;
}

export function saveSpeakingTurn(input: {
  id?: string;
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
}): SpeakingTurnRecord {
  const db = getDb();
  const id = input.id || crypto.randomUUID();
  const createdAt = new Date().toISOString();

  // Replace any prior recording for the same (sessionId, turnIndex) if user re-recorded
  const existing = db
    .prepare(
      `SELECT id, audio_path FROM speaking_turns WHERE session_id = ? AND turn_index = ?`
    )
    .get(input.sessionId, input.turnIndex) as
    | { id: string; audio_path: string | null }
    | undefined;

  if (existing) {
    if (existing.audio_path && existing.audio_path !== input.audioPath) {
      try {
        if (fs.existsSync(existing.audio_path)) {
          fs.unlinkSync(existing.audio_path);
        }
      } catch {
        // Ignore stale audio unlink errors
      }
    }
    db.prepare(`DELETE FROM speaking_turns WHERE id = ?`).run(existing.id);
  }

  db.prepare(
    `INSERT INTO speaking_turns
      (id, session_id, part, turn_index, question_text, user_notes, transcript_text, audio_path, duration_seconds, word_count, wpm, filler_count, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    input.sessionId,
    input.part,
    input.turnIndex,
    input.questionText,
    input.userNotes,
    input.transcriptText,
    input.audioPath,
    input.durationSeconds,
    input.wordCount,
    input.wpm,
    input.fillerCount,
    createdAt
  );

  return {
    id,
    sessionId: input.sessionId,
    part: input.part,
    turnIndex: input.turnIndex,
    questionText: input.questionText,
    userNotes: input.userNotes,
    transcriptText: input.transcriptText,
    audioPath: input.audioPath,
    durationSeconds: input.durationSeconds,
    wordCount: input.wordCount,
    wpm: input.wpm,
    fillerCount: input.fillerCount,
    createdAt,
  };
}

export function getSpeakingTurnById(id: string): SpeakingTurnRecord | null {
  const db = getDb();
  const row = db
    .prepare(`SELECT * FROM speaking_turns WHERE id = ?`)
    .get(id) as SpeakingTurnRow | undefined;
  return row ? mapSpeakingTurnRow(row) : null;
}

export function getSpeakingTurnsForSession(
  sessionId: string
): SpeakingTurnRecord[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT * FROM speaking_turns WHERE session_id = ? ORDER BY turn_index ASC`
    )
    .all(sessionId) as SpeakingTurnRow[];
  return rows.map(mapSpeakingTurnRow);
}

export function saveSpeakingEvaluation(input: {
  sessionId: string;
  modelName: string;
  overallBand: number;
  fcBand: number;
  lrBand: number;
  graBand: number;
  prBand: number;
  pronunciationBasis: PronunciationBasis;
  payload: SpeakingEvaluationPayload;
}): string {
  const db = getDb();
  const evaluationId = crypto.randomUUID();
  const now = new Date().toISOString();

  const tx = db.transaction(() => {
    db.prepare(`DELETE FROM speaking_evaluations WHERE session_id = ?`).run(
      input.sessionId
    );
    db.prepare(
      `INSERT INTO speaking_evaluations
        (id, session_id, model_name, overall_band, fc_band, lr_band, gra_band, pr_band, pronunciation_basis, result_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      evaluationId,
      input.sessionId,
      input.modelName,
      input.overallBand,
      input.fcBand,
      input.lrBand,
      input.graBand,
      input.prBand,
      input.pronunciationBasis,
      JSON.stringify(input.payload),
      now
    );
    db.prepare(
      `UPDATE speaking_sessions SET status = 'completed' WHERE id = ?`
    ).run(input.sessionId);
  });

  tx();
  return evaluationId;
}

export function listSpeakingSessions(filters?: {
  mode?: SpeakingMode | "all";
  search?: string;
  limit?: number;
}): SpeakingSessionSummary[] {
  const db = getDb();
  const conditions: string[] = [];
  const params: Array<string | number> = [];

  if (filters?.mode && filters.mode !== "all") {
    conditions.push("s.mode = ?");
    params.push(filters.mode);
  }

  if (filters?.search && filters.search.trim()) {
    const q = `%${filters.search.trim()}%`;
    conditions.push(
      "(s.theme LIKE ? OR s.cue_card_json LIKE ? OR s.questions_plan_json LIKE ?)"
    );
    params.push(q, q, q);
  }

  const whereClause =
    conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
  const limit = filters?.limit ?? 100;
  params.push(limit);

  const rows = db
    .prepare(
      `SELECT
        s.id,
        s.root_session_id,
        s.attempt_number,
        s.mode,
        s.theme,
        s.cue_card_json,
        s.questions_plan_json,
        s.status,
        s.created_at,
        e.overall_band,
        e.fc_band,
        e.lr_band,
        e.gra_band,
        e.pr_band,
        e.pronunciation_basis,
        e.model_name,
        COUNT(t.id) AS turn_count,
        COALESCE(SUM(t.duration_seconds), 0) AS total_duration_seconds,
        COALESCE(SUM(t.word_count), 0) AS total_words,
        COALESCE(SUM(t.filler_count), 0) AS total_fillers
       FROM speaking_sessions s
       LEFT JOIN speaking_evaluations e ON e.session_id = s.id
       LEFT JOIN speaking_turns t ON t.session_id = s.id
       ${whereClause}
       GROUP BY s.id
       ORDER BY s.created_at DESC
       LIMIT ?`
    )
    .all(...params) as Array<{
    id: string;
    root_session_id: string;
    attempt_number: number;
    mode: SpeakingMode;
    theme: string;
    cue_card_json: string | null;
    questions_plan_json: string;
    status: "in_progress" | "completed";
    created_at: string;
    overall_band: number | null;
    fc_band: number | null;
    lr_band: number | null;
    gra_band: number | null;
    pr_band: number | null;
    pronunciation_basis: PronunciationBasis | null;
    model_name: string | null;
    turn_count: number;
    total_duration_seconds: number;
    total_words: number;
    total_fillers: number;
  }>;

  return rows.map((r) => {
    const cueCard = r.cue_card_json
      ? (JSON.parse(r.cue_card_json) as SpeakingCueCard)
      : null;
    const plan = JSON.parse(r.questions_plan_json) as SpeakingPlan;
    const titlePreview =
      cueCard?.topicTitle ||
      plan.part1Questions[0] ||
      plan.part3Questions[0] ||
      r.theme;
    const avgWpm =
      r.total_duration_seconds > 0 && r.total_words > 0
        ? Math.round((r.total_words / r.total_duration_seconds) * 60)
        : 0;

    return {
      id: r.id,
      rootSessionId: r.root_session_id,
      attemptNumber: r.attempt_number,
      mode: r.mode,
      theme: r.theme,
      titlePreview,
      turnCount: r.turn_count,
      totalDurationSeconds: r.total_duration_seconds,
      avgWpm,
      totalFillers: r.total_fillers,
      status: r.status,
      createdAt: r.created_at,
      overallBand: r.overall_band,
      fcBand: r.fc_band,
      lrBand: r.lr_band,
      graBand: r.gra_band,
      prBand: r.pr_band,
      pronunciationBasis: r.pronunciation_basis,
      modelName: r.model_name,
    };
  });
}

export function getSpeakingSessionDetailById(
  id: string
): SpeakingSessionDetail | null {
  const db = getDb();
  const session = getSpeakingSessionById(id);
  if (!session) return null;

  const turns = getSpeakingTurnsForSession(id);

  const evalRow = db
    .prepare(`SELECT * FROM speaking_evaluations WHERE session_id = ?`)
    .get(id) as
    | {
        id: string;
        model_name: string;
        overall_band: number;
        fc_band: number;
        lr_band: number;
        gra_band: number;
        pr_band: number;
        pronunciation_basis: PronunciationBasis;
        result_json: string;
        created_at: string;
      }
    | undefined;

  const attemptRows = db
    .prepare(
      `SELECT
        s.id,
        s.attempt_number,
        s.created_at,
        e.overall_band,
        COALESCE(SUM(t.duration_seconds), 0) AS total_duration_seconds,
        COALESCE(SUM(t.word_count), 0) AS total_words
       FROM speaking_sessions s
       LEFT JOIN speaking_evaluations e ON e.session_id = s.id
       LEFT JOIN speaking_turns t ON t.session_id = s.id
       WHERE s.root_session_id = ?
       GROUP BY s.id
       ORDER BY s.attempt_number ASC`
    )
    .all(session.rootSessionId) as Array<{
    id: string;
    attempt_number: number;
    created_at: string;
    overall_band: number | null;
    total_duration_seconds: number;
    total_words: number;
  }>;

  return {
    session,
    turns,
    evaluation: evalRow
      ? {
          id: evalRow.id,
          modelName: evalRow.model_name,
          overallBand: evalRow.overall_band,
          fcBand: evalRow.fc_band,
          lrBand: evalRow.lr_band,
          graBand: evalRow.gra_band,
          prBand: evalRow.pr_band,
          pronunciationBasis: evalRow.pronunciation_basis,
          payload: JSON.parse(evalRow.result_json) as SpeakingEvaluationPayload,
          createdAt: evalRow.created_at,
        }
      : null,
    attempts: attemptRows.map((a) => ({
      id: a.id,
      attemptNumber: a.attempt_number,
      overallBand: a.overall_band,
      avgWpm:
        a.total_duration_seconds > 0 && a.total_words > 0
          ? Math.round((a.total_words / a.total_duration_seconds) * 60)
          : 0,
      createdAt: a.created_at,
    })),
  };
}

export function deleteSpeakingSessionById(id: string): boolean {
  const db = getDb();
  const result = db
    .prepare(`DELETE FROM speaking_sessions WHERE id = ?`)
    .run(id);

  if (result.changes > 0) {
    const audioDir = path.join(/*turbopackIgnore: true*/ getSpeakingAudioDir(), id);
    try {
      fs.rmSync(audioDir, { recursive: true, force: true });
    } catch {
      // Ignore cleanup errors
    }
    return true;
  }
  return false;
}

// ==========================================
// IELTS Academic Reading Database Helpers
// ==========================================

interface ReadingTestRow {
  id: string;
  mode: ReadingMode;
  theme: string;
  title: string;
  is_custom: number;
  total_questions: number;
  passages_json: string;
  questions_json: string;
  created_at: string;
}

function mapReadingTestRow(row: ReadingTestRow): ReadingTestRecord {
  const passages = JSON.parse(row.passages_json) as ReadingPassage[];
  const fullQuestions = JSON.parse(row.questions_json) as ReadingQuestion[];
  return {
    id: row.id,
    mode: row.mode,
    theme: row.theme,
    title: row.title,
    isCustom: Boolean(row.is_custom),
    totalQuestions: row.total_questions,
    passages,
    questions: fullQuestions.map((q) => ({
      questionNumber: q.questionNumber,
      passageNumber: q.passageNumber,
      type: q.type,
      instruction: q.instruction,
      prompt: q.prompt,
      options: q.options ?? [],
      wordLimit: q.wordLimit ?? null,
    })),
    fullQuestions,
    createdAt: row.created_at,
  };
}

export function getRecentReadingThemes(limit = 10): string[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT theme FROM reading_tests ORDER BY created_at DESC LIMIT ?`
    )
    .all(limit) as Array<{ theme: string }>;
  return rows.map((r) => r.theme);
}

export function createReadingTest(input: {
  mode: ReadingMode;
  theme: string;
  title: string;
  isCustom?: boolean;
  passages: ReadingPassage[];
  questions: ReadingQuestion[];
}): ReadingTestRecord {
  const db = getDb();
  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();

  db.prepare(
    `INSERT INTO reading_tests
      (id, mode, theme, title, is_custom, total_questions, passages_json, questions_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    input.mode,
    input.theme,
    input.title,
    input.isCustom ? 1 : 0,
    input.questions.length,
    JSON.stringify(input.passages),
    JSON.stringify(input.questions),
    createdAt
  );

  return getReadingTestById(id)!;
}

export function getReadingTestById(id: string): ReadingTestRecord | null {
  const db = getDb();
  const row = db
    .prepare(`SELECT * FROM reading_tests WHERE id = ?`)
    .get(id) as ReadingTestRow | undefined;
  return row ? mapReadingTestRow(row) : null;
}

export function createReadingAttempt(input: {
  testId: string;
  parentAttemptId?: string | null;
  answers: Record<string, string>;
  highlights: ReadingHighlight[];
  rawScore: number;
  totalQuestions: number;
  estimatedBand: number;
  breakdown: ReadingTypeBreakdown[];
  results: ReadingGradedResult[];
  durationSeconds: number;
}): { attemptId: string } {
  const db = getDb();
  const attemptId: string = crypto.randomUUID();
  const createdAt = new Date().toISOString();

  let rootAttemptId: string = attemptId;
  let attemptNumber = 1;

  if (input.parentAttemptId) {
    const parent = db
      .prepare(`SELECT root_attempt_id FROM reading_attempts WHERE id = ?`)
      .get(input.parentAttemptId) as { root_attempt_id: string } | undefined;
    if (parent) {
      rootAttemptId = parent.root_attempt_id;
    }
  }

  // Also count existing attempts on this testId if no parent was passed explicitly
  const maxRow = db
    .prepare(
      `SELECT COALESCE(MAX(attempt_number), 0) AS max_attempt, MIN(root_attempt_id) AS existing_root
       FROM reading_attempts WHERE test_id = ?`
    )
    .get(input.testId) as {
    max_attempt: number;
    existing_root: string | null;
  };
  if (maxRow.max_attempt > 0) {
    attemptNumber = maxRow.max_attempt + 1;
    if (!input.parentAttemptId && maxRow.existing_root) {
      rootAttemptId = maxRow.existing_root;
    }
  }

  db.prepare(
    `INSERT INTO reading_attempts
      (id, test_id, root_attempt_id, parent_attempt_id, attempt_number, answers_json, highlights_json, raw_score, total_questions, estimated_band, breakdown_json, results_json, duration_seconds, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    attemptId,
    input.testId,
    rootAttemptId,
    input.parentAttemptId ?? null,
    attemptNumber,
    JSON.stringify(input.answers),
    JSON.stringify(input.highlights),
    input.rawScore,
    input.totalQuestions,
    input.estimatedBand,
    JSON.stringify(input.breakdown),
    JSON.stringify(input.results),
    input.durationSeconds,
    createdAt
  );

  return { attemptId };
}

export function listReadingAttempts(filters?: {
  mode?: ReadingMode | "all";
  search?: string;
  limit?: number;
}): ReadingAttemptSummary[] {
  const db = getDb();
  const conditions: string[] = [];
  const params: Array<string | number> = [];

  if (filters?.mode && filters.mode !== "all") {
    conditions.push("t.mode = ?");
    params.push(filters.mode);
  }

  if (filters?.search && filters.search.trim()) {
    const q = `%${filters.search.trim()}%`;
    conditions.push("(t.title LIKE ? OR t.theme LIKE ?)");
    params.push(q, q);
  }

  const whereClause =
    conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
  const limit = filters?.limit ?? 100;
  params.push(limit);

  const rows = db
    .prepare(
      `SELECT
        a.id,
        a.test_id,
        a.root_attempt_id,
        a.attempt_number,
        a.raw_score,
        a.total_questions,
        a.estimated_band,
        a.breakdown_json,
        a.duration_seconds,
        a.created_at,
        t.mode,
        t.theme,
        t.title,
        t.is_custom
       FROM reading_attempts a
       JOIN reading_tests t ON t.id = a.test_id
       ${whereClause}
       ORDER BY a.created_at DESC
       LIMIT ?`
    )
    .all(...params) as Array<{
    id: string;
    test_id: string;
    root_attempt_id: string;
    attempt_number: number;
    raw_score: number;
    total_questions: number;
    estimated_band: number;
    breakdown_json: string;
    duration_seconds: number;
    created_at: string;
    mode: ReadingMode;
    theme: string;
    title: string;
    is_custom: number;
  }>;

  return rows.map((r) => ({
    id: r.id,
    testId: r.test_id,
    rootAttemptId: r.root_attempt_id,
    attemptNumber: r.attempt_number,
    mode: r.mode,
    theme: r.theme,
    title: r.title,
    isCustom: Boolean(r.is_custom),
    rawScore: r.raw_score,
    totalQuestions: r.total_questions,
    estimatedBand: r.estimated_band,
    durationSeconds: r.duration_seconds,
    breakdown: JSON.parse(r.breakdown_json) as ReadingTypeBreakdown[],
    createdAt: r.created_at,
  }));
}

export function getReadingAttemptDetailById(
  id: string
): ReadingAttemptDetail | null {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT
        a.*,
        t.id AS t_id,
        t.mode AS t_mode,
        t.theme AS t_theme,
        t.title AS t_title,
        t.is_custom AS t_is_custom,
        t.total_questions AS t_total_questions,
        t.passages_json AS t_passages_json,
        t.questions_json AS t_questions_json,
        t.created_at AS t_created_at
       FROM reading_attempts a
       JOIN reading_tests t ON t.id = a.test_id
       WHERE a.id = ?`
    )
    .get(id) as
    | ({
        id: string;
        test_id: string;
        root_attempt_id: string;
        parent_attempt_id: string | null;
        attempt_number: number;
        answers_json: string;
        highlights_json: string;
        raw_score: number;
        total_questions: number;
        estimated_band: number;
        breakdown_json: string;
        results_json: string;
        duration_seconds: number;
        created_at: string;
      } & {
        t_id: string;
        t_mode: ReadingMode;
        t_theme: string;
        t_title: string;
        t_is_custom: number;
        t_total_questions: number;
        t_passages_json: string;
        t_questions_json: string;
        t_created_at: string;
      })
    | undefined;

  if (!row) return null;

  const attemptRows = db
    .prepare(
      `SELECT id, attempt_number, raw_score, total_questions, estimated_band, created_at
       FROM reading_attempts
       WHERE test_id = ?
       ORDER BY attempt_number ASC`
    )
    .all(row.test_id) as Array<{
    id: string;
    attempt_number: number;
    raw_score: number;
    total_questions: number;
    estimated_band: number;
    created_at: string;
  }>;

  const test = mapReadingTestRow({
    id: row.t_id,
    mode: row.t_mode,
    theme: row.t_theme,
    title: row.t_title,
    is_custom: row.t_is_custom,
    total_questions: row.t_total_questions,
    passages_json: row.t_passages_json,
    questions_json: row.t_questions_json,
    created_at: row.t_created_at,
  });

  return {
    attempt: {
      id: row.id,
      testId: row.test_id,
      rootAttemptId: row.root_attempt_id,
      parentAttemptId: row.parent_attempt_id,
      attemptNumber: row.attempt_number,
      answers: JSON.parse(row.answers_json) as Record<string, string>,
      highlights: JSON.parse(row.highlights_json) as ReadingHighlight[],
      rawScore: row.raw_score,
      totalQuestions: row.total_questions,
      estimatedBand: row.estimated_band,
      durationSeconds: row.duration_seconds,
      breakdown: JSON.parse(row.breakdown_json) as ReadingTypeBreakdown[],
      results: JSON.parse(row.results_json) as ReadingGradedResult[],
      createdAt: row.created_at,
    },
    test,
    attempts: attemptRows.map((a) => ({
      id: a.id,
      attemptNumber: a.attempt_number,
      rawScore: a.raw_score,
      totalQuestions: a.total_questions,
      estimatedBand: a.estimated_band,
      createdAt: a.created_at,
    })),
  };
}

export function deleteReadingAttemptById(id: string): boolean {
  const db = getDb();
  const res = db.prepare(`DELETE FROM reading_attempts WHERE id = ?`).run(id);
  return res.changes > 0;
}

// ==========================================
// Speaking Read-Aloud Database Helpers
// ==========================================

export function createReadAloudAttempt(input: {
  id?: string;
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
}): { id: string } {
  const db = getDb();
  const id = input.id || crypto.randomUUID();
  const now = new Date().toISOString();

  db.prepare(
    `
    INSERT INTO read_aloud_attempts (
      id, title, source_url, source_domain, article_text, paragraphs_json,
      evaluated_word_count, total_word_count, transcript_text, audio_path,
      duration_seconds, wpm, accuracy_percent, overall_score, pronunciation_band,
      evaluation_basis, model_name, alignment_json, evaluation_json, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `
  ).run(
    id,
    input.title,
    input.sourceUrl,
    input.sourceDomain,
    input.articleText,
    JSON.stringify(input.paragraphs),
    input.evaluatedWordCount,
    input.totalWordCount,
    input.transcriptText,
    input.audioPath,
    input.durationSeconds,
    input.wpm,
    input.accuracyPercent,
    input.overallScore,
    input.pronunciationBand,
    input.evaluationBasis,
    input.modelName,
    JSON.stringify(input.alignment),
    JSON.stringify(input.evaluation),
    now
  );

  return { id };
}

export function listReadAloudAttempts(filters?: {
  search?: string;
  limit?: number;
}): {
  attempts: ReadAloudAttemptSummary[];
  stats: {
    totalAttempts: number;
    averageBand: number | null;
    averageAccuracy: number | null;
  };
} {
  const db = getDb();
  const conditions: string[] = [];
  const params: Array<string | number> = [];

  if (filters?.search && filters.search.trim()) {
    conditions.push(
      `(title LIKE ? OR source_domain LIKE ? OR article_text LIKE ?)`
    );
    const term = `%${filters.search.trim()}%`;
    params.push(term, term, term);
  }

  const whereClause =
    conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
  const limit = filters?.limit ?? 100;

  const rows = db
    .prepare(
      `
      SELECT
        id, title, source_url, source_domain, evaluated_word_count,
        total_word_count, duration_seconds, wpm, accuracy_percent,
        overall_score, pronunciation_band, evaluation_basis, model_name, created_at
      FROM read_aloud_attempts
      ${whereClause}
      ORDER BY created_at DESC
      LIMIT ?
      `
    )
    .all(...params, limit) as Array<{
    id: string;
    title: string;
    source_url: string | null;
    source_domain: string;
    evaluated_word_count: number;
    total_word_count: number;
    duration_seconds: number;
    wpm: number;
    accuracy_percent: number;
    overall_score: number;
    pronunciation_band: number;
    evaluation_basis: PronunciationBasis;
    model_name: string;
    created_at: string;
  }>;

  const statsRow = db
    .prepare(
      `
      SELECT
        COUNT(*) as total_attempts,
        AVG(pronunciation_band) as avg_band,
        AVG(accuracy_percent) as avg_accuracy
      FROM read_aloud_attempts
      `
    )
    .get() as {
    total_attempts: number;
    avg_band: number | null;
    avg_accuracy: number | null;
  };

  return {
    attempts: rows.map((r) => ({
      id: r.id,
      title: r.title,
      sourceUrl: r.source_url,
      sourceDomain: r.source_domain,
      evaluatedWordCount: r.evaluated_word_count,
      totalWordCount: r.total_word_count,
      durationSeconds: r.duration_seconds,
      wpm: r.wpm,
      accuracyPercent: r.accuracy_percent,
      overallScore: r.overall_score,
      pronunciationBand: r.pronunciation_band,
      evaluationBasis: r.evaluation_basis,
      modelName: r.model_name,
      createdAt: r.created_at,
    })),
    stats: {
      totalAttempts: statsRow.total_attempts ?? 0,
      averageBand:
        statsRow.avg_band !== null
          ? Math.round(statsRow.avg_band * 10) / 10
          : null,
      averageAccuracy:
        statsRow.avg_accuracy !== null
          ? Math.round(statsRow.avg_accuracy * 10) / 10
          : null,
    },
  };
}

export function getReadAloudAttemptById(
  id: string
): ReadAloudAttemptDetail | null {
  const db = getDb();
  const row = db
    .prepare(`SELECT * FROM read_aloud_attempts WHERE id = ?`)
    .get(id) as
    | {
        id: string;
        title: string;
        source_url: string | null;
        source_domain: string;
        article_text: string;
        paragraphs_json: string;
        evaluated_word_count: number;
        total_word_count: number;
        transcript_text: string;
        audio_path: string | null;
        duration_seconds: number;
        wpm: number;
        accuracy_percent: number;
        overall_score: number;
        pronunciation_band: number;
        evaluation_basis: PronunciationBasis;
        model_name: string;
        alignment_json: string;
        evaluation_json: string;
        created_at: string;
      }
    | undefined;

  if (!row) return null;

  return {
    attempt: {
      id: row.id,
      title: row.title,
      sourceUrl: row.source_url,
      sourceDomain: row.source_domain,
      articleText: row.article_text,
      paragraphs: JSON.parse(row.paragraphs_json) as string[],
      evaluatedWordCount: row.evaluated_word_count,
      totalWordCount: row.total_word_count,
      transcriptText: row.transcript_text,
      audioPath: row.audio_path,
      durationSeconds: row.duration_seconds,
      wpm: row.wpm,
      accuracyPercent: row.accuracy_percent,
      overallScore: row.overall_score,
      pronunciationBand: row.pronunciation_band,
      evaluationBasis: row.evaluation_basis,
      modelName: row.model_name,
      alignment: JSON.parse(row.alignment_json) as ReadAloudWordAlignment,
      evaluation: JSON.parse(row.evaluation_json) as ReadAloudEvaluationPayload,
      createdAt: row.created_at,
    },
  };
}

export function deleteReadAloudAttemptById(id: string): boolean {
  const db = getDb();
  const existing = db
    .prepare(`SELECT audio_path FROM read_aloud_attempts WHERE id = ?`)
    .get(id) as { audio_path: string | null } | undefined;

  const res = db
    .prepare(`DELETE FROM read_aloud_attempts WHERE id = ?`)
    .run(id);

  if (res.changes > 0) {
    if (existing?.audio_path) {
      try {
        fs.rmSync(existing.audio_path, { force: true });
      } catch {
        // Ignore file deletion failures
      }
    }
    return true;
  }
  return false;
}
