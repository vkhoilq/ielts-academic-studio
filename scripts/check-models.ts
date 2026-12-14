import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { z } from "zod";
import {
  callMultimodalAudioEvaluation,
  callStructuredJson,
  getLlmConfigSummary,
  synthesizeSpeechBuffer,
  transcribeAudioFile,
} from "../src/lib/llm.ts";

type CheckKey = "text" | "topic" | "stt" | "tts" | "audio";
type CheckStatus = "PASS" | "WARN" | "FAIL" | "SKIP";

interface CheckResult {
  name: string;
  status: CheckStatus;
  detail: string;
  ms?: number;
}

const SAMPLE_SPEECH =
  "Honestly, I prefer reading science fiction before going to bed because it helps me unwind.";
const EXPECTED_KEYWORDS = ["science", "fiction", "bed", "unwind"];

function loadEnvFileIfPresent(filePath: string): void {
  if (!fs.existsSync(filePath)) return;
  const raw = fs.readFileSync(filePath, "utf8");
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIndex = trimmed.indexOf("=");
    if (eqIndex <= 0) continue;
    const key = trimmed.slice(0, eqIndex).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
    if (process.env[key] !== undefined) continue;
    let val = trimmed.slice(eqIndex + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    process.env[key] = val;
  }
}

function parseArgs(argv: string[]): {
  only: Set<CheckKey> | null;
  audioPath: string | null;
  multiAudio: boolean;
  saveTtsPath: string | null;
  help: boolean;
} {
  let only: Set<CheckKey> | null = null;
  let audioPath: string | null = null;
  let multiAudio = false;
  let saveTtsPath: string | null = null;
  let help = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") {
      help = true;
    } else if (arg === "--multi" || arg === "-m") {
      multiAudio = true;
    } else if (arg === "--only" && argv[i + 1]) {
      const items = argv[++i]
        .split(",")
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean) as CheckKey[];
      only = new Set(items);
    } else if ((arg === "--audio" || arg === "-a") && argv[i + 1]) {
      audioPath = argv[++i];
    } else if (arg === "--save-tts" && argv[i + 1]) {
      saveTtsPath = argv[++i];
    } else {
      throw new Error(`Unknown or incomplete option: ${arg}`);
    }
  }

  return { only, audioPath, multiAudio, saveTtsPath, help };
}

function createSampleWav(): string {
  const tempPath = path.join(
    os.tmpdir(),
    `ielts-check-models-${process.pid}-${Date.now()}.wav`
  );
  execFileSync("say", [
    "-o",
    tempPath,
    "--file-format=WAVE",
    "--data-format=LEI16@16000",
    SAMPLE_SPEECH,
  ]);
  return tempPath;
}

function containsExpectedSpeech(text: string): boolean {
  const lower = text.toLowerCase();
  const hits = EXPECTED_KEYWORDS.filter((kw) => lower.includes(kw));
  return hits.length >= 2;
}

function mimeFromPath(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".mp3") return "audio/mpeg";
  if (ext === ".m4a") return "audio/mp4";
  if (ext === ".webm") return "audio/webm";
  if (ext === ".ogg") return "audio/ogg";
  return "audio/wav";
}

function formatError(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err);
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log(
      [
        "Cross-check all IELTS Writing & Speaking model settings (.env.local / env).",
        "",
        "Usage:",
        "  npm run check:models",
        "  node scripts/check-models.ts [--only text,topic,stt,tts,audio] [--audio file.wav] [--multi] [--save-tts out.mp3]",
      ].join("\n")
    );
    return;
  }

  const repoRoot = path.resolve(import.meta.dirname, "..");
  loadEnvFileIfPresent(path.join(repoRoot, ".env.local"));
  loadEnvFileIfPresent(path.join(repoRoot, ".env"));

  const summary = getLlmConfigSummary();
  const shouldRun = (key: CheckKey) => !args.only || args.only.has(key);

  console.log("=== IELTS Studio Model Configuration ===");
  console.log(
    `Text LLM   : ${summary.configured ? "SET" : "UNSET"} | host=${summary.baseUrlHost} | model=${summary.model}`
  );
  console.log(
    `Topic LLM  : ${summary.configured ? "SET" : "UNSET"} | model=${summary.topicModel}`
  );
  console.log(
    `STT        : ${summary.stt.configured ? "SET" : "UNSET"} | provider=${summary.stt.provider} | host=${summary.stt.baseUrlHost} | model=${summary.stt.model}`
  );
  console.log(
    `TTS        : ${summary.tts.configured ? "SET" : "UNSET"} | provider=${summary.tts.provider} | host=${summary.tts.baseUrlHost} | model=${summary.tts.model} | voice=${summary.tts.voice}`
  );
  console.log(
    `Audio Eval : mode=${summary.audioEval.mode} | ${summary.audioEval.configured ? "SET" : "UNSET"} | host=${summary.audioEval.baseUrlHost} | model=${summary.audioEval.model}`
  );
  console.log("");

  const results: CheckResult[] = [];
  let generatedWav: string | null = null;

  const ensureAudioFile = (): { filePath: string; isGenerated: boolean } => {
    if (args.audioPath) {
      if (!fs.existsSync(args.audioPath)) {
        throw new Error(`Audio file not found: ${args.audioPath}`);
      }
      return { filePath: args.audioPath, isGenerated: false };
    }
    if (!generatedWav) {
      generatedWav = createSampleWav();
    }
    return { filePath: generatedWav, isGenerated: true };
  };

  try {
    // 1. Text LLM
    if (shouldRun("text")) {
      if (!summary.configured) {
        results.push({
          name: "Text LLM",
          status: "FAIL",
          detail: "OPENAI_API_KEY is not configured.",
        });
      } else {
        const t0 = Date.now();
        try {
          const res = await callStructuredJson({
            systemPrompt: "Return ONLY valid JSON.",
            userPrompt:
              'Return JSON matching {"ok": true, "reply": "ready"}.',
            schema: z.object({ ok: z.boolean(), reply: z.string() }),
            temperature: 0,
          });
          results.push({
            name: "Text LLM",
            status: res.data.ok ? "PASS" : "WARN",
            detail: `model=${res.modelUsed}, reply="${res.data.reply}"`,
            ms: Date.now() - t0,
          });
        } catch (err) {
          results.push({
            name: "Text LLM",
            status: "FAIL",
            detail: formatError(err),
            ms: Date.now() - t0,
          });
        }
      }
    }

    // 2. Topic LLM (if distinct from Text LLM or explicitly requested)
    if (
      shouldRun("topic") &&
      (summary.topicModel !== summary.model || args.only?.has("topic"))
    ) {
      if (!summary.configured) {
        results.push({
          name: "Topic LLM",
          status: "FAIL",
          detail: "OPENAI_API_KEY is not configured.",
        });
      } else {
        const t0 = Date.now();
        try {
          const res = await callStructuredJson({
            systemPrompt: "Return ONLY valid JSON.",
            userPrompt:
              'Return JSON matching {"topic": "Education", "ready": true}.',
            schema: z.object({ topic: z.string(), ready: z.boolean() }),
            modelOverride: summary.topicModel,
            temperature: 0,
          });
          results.push({
            name: "Topic LLM",
            status: res.data.ready ? "PASS" : "WARN",
            detail: `model=${res.modelUsed}, topic="${res.data.topic}"`,
            ms: Date.now() - t0,
          });
        } catch (err) {
          results.push({
            name: "Topic LLM",
            status: "FAIL",
            detail: formatError(err),
            ms: Date.now() - t0,
          });
        }
      }
    }

    // 3. Speech-to-Text
    if (shouldRun("stt")) {
      if (!summary.stt.configured) {
        results.push({
          name: "STT",
          status: "SKIP",
          detail: "STT_API_KEY not set (app will use browser Web Speech fallback).",
        });
      } else {
        const t0 = Date.now();
        try {
          const { filePath, isGenerated } = ensureAudioFile();
          const stt = await transcribeAudioFile({
            filePath,
            mimeType: mimeFromPath(filePath),
            promptHint: "IELTS Speaking practice test.",
          });
          if (!stt.text) {
            results.push({
              name: "STT",
              status: "FAIL",
              detail: `Returned empty transcript (model=${stt.modelUsed}).`,
              ms: Date.now() - t0,
            });
          } else if (isGenerated && !containsExpectedSpeech(stt.text)) {
            results.push({
              name: "STT",
              status: "WARN",
              detail: `model=${stt.modelUsed}, transcript="${stt.text}" (unexpected words)`,
              ms: Date.now() - t0,
            });
          } else {
            results.push({
              name: "STT",
              status: "PASS",
              detail: `provider=${summary.stt.provider}, model=${stt.modelUsed}, transcript="${stt.text}"`,
              ms: Date.now() - t0,
            });
          }
        } catch (err) {
          results.push({
            name: "STT",
            status: "FAIL",
            detail: formatError(err),
            ms: Date.now() - t0,
          });
        }
      }
    }

    // 4. Text-to-Speech
    if (shouldRun("tts")) {
      if (!summary.tts.configured) {
        results.push({
          name: "TTS",
          status: "SKIP",
          detail: "TTS_API_KEY not set (app will use browser speechSynthesis).",
        });
      } else {
        const t0 = Date.now();
        try {
          const tts = await synthesizeSpeechBuffer({
            text: "Welcome to the IELTS Speaking test. Could you tell me your full name?",
          });
          if (tts.audio.length < 500) {
            results.push({
              name: "TTS",
              status: "FAIL",
              detail: `Audio buffer suspiciously small (${tts.audio.length} bytes).`,
              ms: Date.now() - t0,
            });
          } else {
            if (args.saveTtsPath) {
              fs.writeFileSync(args.saveTtsPath, tts.audio);
            }
            results.push({
              name: "TTS",
              status: "PASS",
              detail: `provider=${summary.tts.provider}, model=${tts.modelUsed}, bytes=${tts.audio.length}, type=${tts.contentType}`,
              ms: Date.now() - t0,
            });
          }
        } catch (err) {
          results.push({
            name: "TTS",
            status: "FAIL",
            detail: formatError(err),
            ms: Date.now() - t0,
          });
        }
      }
    }

    // 5. Multimodal Audio Eval
    if (shouldRun("audio")) {
      if (summary.audioEval.mode !== "multimodal_audio") {
        results.push({
          name: "Audio Eval",
          status: "SKIP",
          detail:
            "SPEAKING_EVAL_MODE is transcript (Pronunciation inferred from WPM & transcript).",
        });
      } else if (!summary.audioEval.configured) {
        results.push({
          name: "Audio Eval",
          status: "FAIL",
          detail:
            "SPEAKING_EVAL_MODE=multimodal_audio is enabled, but AUDIO_EVAL_API_KEY is not set.",
        });
      } else {
        const t0 = Date.now();
        try {
          const { filePath, isGenerated } = ensureAudioFile();
          const clips = [{ label: "TurnIndex 0 (Part 1)", filePath }];
          if (args.multiAudio) {
            clips.push({ label: "TurnIndex 1 (Part 3)", filePath });
          }
          const res = await callMultimodalAudioEvaluation({
            systemPrompt:
              "You are an IELTS Speaking examiner. Listen to the audio and return ONLY valid JSON.",
            userPrompt:
              'Transcribe what the speaker said verbatim in "heardText", and give a pronunciation band in "pronunciationBand" (0-9). Return JSON: {"heardText": "...", "pronunciationBand": 7.5}',
            audioClips: clips,
            schema: z.object({
              heardText: z.string().min(1),
              pronunciationBand: z.number().min(0).max(9),
            }),
            temperature: 0.2,
          });

          if (isGenerated && !containsExpectedSpeech(res.data.heardText)) {
            results.push({
              name: "Audio Eval",
              status: "WARN",
              detail: `model=${res.modelUsed} did not match spoken words; heardText="${res.data.heardText}"`,
              ms: Date.now() - t0,
            });
          } else {
            results.push({
              name: "Audio Eval",
              status: "PASS",
              detail: `model=${res.modelUsed}, band=${res.data.pronunciationBand}, heardText="${res.data.heardText}"`,
              ms: Date.now() - t0,
            });
          }
        } catch (err) {
          results.push({
            name: "Audio Eval",
            status: "FAIL",
            detail: formatError(err),
            ms: Date.now() - t0,
          });
        }
      }
    }
  } finally {
    if (generatedWav && fs.existsSync(generatedWav)) {
      fs.rmSync(generatedWav, { force: true });
    }
  }

  console.log("=== Results ===");
  for (const r of results) {
    const timing = r.ms !== undefined ? ` (${r.ms}ms)` : "";
    console.log(`[${r.status}] ${r.name}${timing}: ${r.detail}`);
  }

  const failed = results.filter((r) => r.status === "FAIL").length;
  const warned = results.filter((r) => r.status === "WARN").length;
  const passed = results.filter((r) => r.status === "PASS").length;
  const skipped = results.filter((r) => r.status === "SKIP").length;

  console.log(
    `\nSummary: ${passed} passed, ${warned} warned, ${failed} failed, ${skipped} skipped.`
  );

  if (failed > 0) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error("Preflight check aborted:", formatError(err));
  process.exitCode = 1;
});
