import fs from "node:fs";
import path from "node:path";
import OpenAI, { toFile } from "openai";
import type { ZodType } from "zod";

export type SpeechProvider = "openai" | "deepgram";

export interface ServiceEndpointSummary {
  configured: boolean;
  baseUrlHost: string;
  model: string;
  provider?: SpeechProvider;
}

export interface LlmConfigSummary {
  configured: boolean;
  baseUrlHost: string;
  model: string;
  topicModel: string;
  stt: ServiceEndpointSummary;
  tts: ServiceEndpointSummary & { voice: string };
  audioEval: ServiceEndpointSummary & { mode: "transcript" | "multimodal_audio" };
}

function getHost(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

function isKeySet(val: string | undefined): boolean {
  const clean = val?.trim() ?? "";
  return clean.length > 0 && !clean.startsWith("your-");
}

export function resolveSpeechProvider(params: {
  explicitProvider?: string;
  baseURL?: string;
  model?: string;
  deepgramModelPrefixes: string[];
}): SpeechProvider {
  const explicit = params.explicitProvider?.trim().toLowerCase();
  if (explicit === "deepgram") return "deepgram";
  if (explicit === "openai") return "openai";

  const base = params.baseURL?.trim().toLowerCase() || "";
  if (base.includes("deepgram.com")) return "deepgram";

  const model = params.model?.trim().toLowerCase() || "";
  if (params.deepgramModelPrefixes.some((prefix) => model.startsWith(prefix))) {
    return "deepgram";
  }

  return "openai";
}

export function buildDeepgramUrl(baseURL: string, endpointPath: string): string {
  const cleanBase = baseURL.replace(/\/+$/, "").replace(/\/v1$/, "");
  const cleanPath = endpointPath.startsWith("/")
    ? endpointPath
    : `/${endpointPath}`;
  return `${cleanBase}${cleanPath}`;
}

function getSttSettings(): {
  provider: SpeechProvider;
  apiKey: string | undefined;
  baseURL: string;
  model: string;
} {
  const provider = resolveSpeechProvider({
    explicitProvider: process.env.STT_PROVIDER,
    baseURL: process.env.STT_BASE_URL,
    model: process.env.STT_MODEL,
    deepgramModelPrefixes: ["nova-", "flux"],
  });
  const baseURL =
    process.env.STT_BASE_URL?.trim() ||
    (provider === "deepgram"
      ? "https://api.deepgram.com"
      : "https://api.openai.com/v1");
  const model =
    process.env.STT_MODEL?.trim() ||
    (provider === "deepgram" ? "nova-3" : "whisper-1");
  return {
    provider,
    apiKey: process.env.STT_API_KEY?.trim(),
    baseURL,
    model,
  };
}

function getTtsSettings(): {
  provider: SpeechProvider;
  apiKey: string | undefined;
  baseURL: string;
  model: string;
  voice: string;
} {
  const provider = resolveSpeechProvider({
    explicitProvider: process.env.TTS_PROVIDER,
    baseURL: process.env.TTS_BASE_URL,
    model: process.env.TTS_MODEL,
    deepgramModelPrefixes: ["aura-"],
  });
  const baseURL =
    process.env.TTS_BASE_URL?.trim() ||
    (provider === "deepgram"
      ? "https://api.deepgram.com"
      : "https://api.openai.com/v1");
  const model =
    process.env.TTS_MODEL?.trim() ||
    (provider === "deepgram" ? "aura-2-thalia-en" : "gpt-4o-mini-tts");
  const voice =
    process.env.TTS_VOICE?.trim() ||
    (provider === "deepgram" ? model : "alloy");
  return {
    provider,
    apiKey: process.env.TTS_API_KEY?.trim(),
    baseURL,
    model,
    voice,
  };
}

export function getLlmConfigSummary(): LlmConfigSummary {
  const apiKey = process.env.OPENAI_API_KEY;
  const baseUrl =
    process.env.OPENAI_BASE_URL?.trim() || "https://api.openai.com/v1";
  const model = process.env.OPENAI_MODEL?.trim() || "gpt-4o-mini";
  const topicModel = process.env.OPENAI_TOPIC_MODEL?.trim() || model;

  const stt = getSttSettings();
  const tts = getTtsSettings();

  const audioEvalMode =
    process.env.SPEAKING_EVAL_MODE?.trim() === "multimodal_audio"
      ? "multimodal_audio"
      : "transcript";
  const audioEvalBase =
    process.env.AUDIO_EVAL_BASE_URL?.trim() || "https://api.openai.com/v1";
  const audioEvalModel =
    process.env.AUDIO_EVAL_MODEL?.trim() || "gpt-4o-audio-preview";

  return {
    configured: isKeySet(apiKey),
    baseUrlHost: getHost(baseUrl),
    model,
    topicModel,
    stt: {
      configured: isKeySet(stt.apiKey),
      baseUrlHost: getHost(stt.baseURL),
      model: stt.model,
      provider: stt.provider,
    },
    tts: {
      configured: isKeySet(tts.apiKey),
      baseUrlHost: getHost(tts.baseURL),
      model: tts.model,
      voice: tts.voice,
      provider: tts.provider,
    },
    audioEval: {
      configured:
        audioEvalMode === "multimodal_audio" &&
        isKeySet(process.env.AUDIO_EVAL_API_KEY),
      baseUrlHost: getHost(audioEvalBase),
      model: audioEvalModel,
      mode: audioEvalMode,
    },
  };
}

function getTextClient(): { client: OpenAI; defaultModel: string } {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  const baseURL =
    process.env.OPENAI_BASE_URL?.trim() || "https://api.openai.com/v1";
  const defaultModel = process.env.OPENAI_MODEL?.trim() || "gpt-4o-mini";

  if (!isKeySet(apiKey)) {
    throw new Error(
      "OPENAI_API_KEY is not configured. Add it to .env.local and restart the server."
    );
  }

  return {
    client: new OpenAI({ apiKey, baseURL }),
    defaultModel,
  };
}

function extractJsonText(raw: string): string {
  const trimmed = raw.trim();
  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fencedMatch?.[1]) {
    return fencedMatch[1].trim();
  }
  const firstBrace = trimmed.indexOf("{");
  const lastBrace = trimmed.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

function parseAndValidateJson<T>(rawContent: string, schema: ZodType<T>): T {
  if (!rawContent) {
    throw new Error("The LLM endpoint returned an empty response.");
  }

  let parsedUnknown: unknown;
  try {
    parsedUnknown = JSON.parse(extractJsonText(rawContent));
  } catch {
    throw new Error(
      `Failed to parse JSON from model response. Preview: ${rawContent.slice(
        0,
        240
      )}`
    );
  }

  const result = schema.safeParse(parsedUnknown);
  if (!result.success) {
    throw new Error(
      `Model JSON failed schema validation: ${result.error.issues
        .map((i) => `${i.path.join(".")}: ${i.message}`)
        .join("; ")}`
    );
  }

  return result.data;
}

function readContentPart(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((part) =>
        part &&
        typeof part === "object" &&
        "text" in part &&
        typeof part.text === "string"
          ? part.text
          : ""
      )
      .join("");
  }
  return "";
}

/**
 * Extracts assistant message text from either a standard Chat Completions JSON
 * payload or an SSE `data: ...` chunk stream (for proxies that always stream).
 */
export function extractMessageContentFromChatBody(rawBody: string): string {
  const trimmed = rawBody.trim();
  if (!trimmed) return "";

  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    try {
      const parsed = JSON.parse(trimmed) as {
        choices?: Array<{ message?: { content?: unknown } }>;
      };
      return readContentPart(parsed?.choices?.[0]?.message?.content);
    } catch {
      return trimmed;
    }
  }

  const lines = trimmed.split(/\r?\n/);
  let hasSseData = false;
  let assembled = "";

  for (const line of lines) {
    if (!line.startsWith("data:")) continue;
    hasSseData = true;
    const payload = line.slice(5).trim();
    if (!payload || payload === "[DONE]") continue;
    try {
      const chunk = JSON.parse(payload) as {
        choices?: Array<{
          delta?: { content?: unknown };
          message?: { content?: unknown };
        }>;
      };
      const choice = chunk?.choices?.[0];
      assembled += readContentPart(
        choice?.delta?.content ?? choice?.message?.content
      );
    } catch {
      // Ignore non-JSON SSE lines
    }
  }

  return hasSseData ? assembled : trimmed;
}

async function runJsonCompletion(params: {
  client: OpenAI;
  model: string;
  messages: OpenAI.Chat.ChatCompletionMessageParam[];
  temperature: number;
}): Promise<string> {
  const execute = async (useJsonFormat: boolean): Promise<string> => {
    const rawResponse = await params.client.chat.completions
      .create({
        model: params.model,
        messages: params.messages,
        temperature: params.temperature,
        stream: false,
        ...(useJsonFormat
          ? { response_format: { type: "json_object" as const } }
          : {}),
      })
      .asResponse();

    const bodyText = await rawResponse.text();
    return extractMessageContentFromChatBody(bodyText);
  };

  try {
    return await execute(true);
  } catch (err) {
    // Some OpenAI-compatible servers don't support `response_format: json_object`
    const status = (err as { status?: number })?.status;
    if (status === 400 || status === 422) {
      return await execute(false);
    }
    throw err;
  }
}

export async function callStructuredJson<T>(params: {
  systemPrompt: string;
  userPrompt: string;
  schema: ZodType<T>;
  modelOverride?: string;
  temperature?: number;
}): Promise<{ data: T; modelUsed: string }> {
  const { client, defaultModel } = getTextClient();
  const modelUsed = params.modelOverride || defaultModel;
  const temperature = params.temperature ?? 0.4;

  const rawContent = await runJsonCompletion({
    client,
    model: modelUsed,
    temperature,
    messages: [
      { role: "system", content: params.systemPrompt },
      { role: "user", content: params.userPrompt },
    ],
  });

  return {
    data: parseAndValidateJson(rawContent, params.schema),
    modelUsed,
  };
}

export async function transcribeAudioFile(params: {
  filePath: string;
  mimeType: string;
  promptHint?: string;
}): Promise<{ text: string; durationSeconds?: number; modelUsed: string }> {
  const { provider, apiKey, baseURL, model } = getSttSettings();

  if (!isKeySet(apiKey)) {
    throw new Error("STT_API_KEY is not configured.");
  }

  const fileBuffer = fs.readFileSync(params.filePath);

  if (provider === "deepgram") {
    const query = new URLSearchParams({
      model,
      language: "en",
      smart_format: "true",
      filler_words: "true",
    });
    const url = `${buildDeepgramUrl(baseURL, "/v1/listen")}?${query.toString()}`;
    const res = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Token ${apiKey}`,
        "Content-Type": params.mimeType || "audio/wav",
      },
      body: new Uint8Array(fileBuffer),
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => "");
      throw new Error(
        `Deepgram STT failed (HTTP ${res.status}): ${errBody.slice(0, 240)}`
      );
    }

    const data = (await res.json()) as {
      metadata?: { duration?: number };
      results?: {
        channels?: Array<{
          alternatives?: Array<{ transcript?: string }>;
        }>;
      };
    };
    const text =
      data.results?.channels?.[0]?.alternatives?.[0]?.transcript?.trim() ?? "";
    const duration = data.metadata?.duration;
    return {
      text,
      durationSeconds:
        typeof duration === "number" ? Math.round(duration) : undefined,
      modelUsed: model,
    };
  }

  const client = new OpenAI({ apiKey, baseURL });
  const filename = path.basename(params.filePath);
  const audioFile = await toFile(fileBuffer, filename, {
    type: params.mimeType || "audio/webm",
  });

  try {
    const res = await client.audio.transcriptions.create({
      file: audioFile,
      model,
      language: "en",
      prompt: params.promptHint,
      response_format: "verbose_json",
    });
    const typed = res as unknown as { text?: string; duration?: number };
    return {
      text: (typed.text ?? "").trim(),
      durationSeconds:
        typeof typed.duration === "number"
          ? Math.round(typed.duration)
          : undefined,
      modelUsed: model,
    };
  } catch (err) {
    const status = (err as { status?: number })?.status;
    if (status === 400 || status === 422) {
      // Models like gpt-4o-transcribe only support `json` or `text` response_format
      const fallbackFile = await toFile(fileBuffer, filename, {
        type: params.mimeType || "audio/webm",
      });
      const fallback = await client.audio.transcriptions.create({
        file: fallbackFile,
        model,
        language: "en",
        prompt: params.promptHint,
        response_format: "json",
      });
      return {
        text: (fallback.text ?? "").trim(),
        modelUsed: model,
      };
    }
    throw err;
  }
}

export async function synthesizeSpeechBuffer(params: {
  text: string;
}): Promise<{ audio: Buffer; contentType: string; modelUsed: string }> {
  const { provider, apiKey, baseURL, model, voice } = getTtsSettings();

  if (!isKeySet(apiKey)) {
    throw new Error("TTS_API_KEY is not configured.");
  }

  if (provider === "deepgram") {
    const query = new URLSearchParams({
      model,
      encoding: "mp3",
    });
    const url = `${buildDeepgramUrl(baseURL, "/v1/speak")}?${query.toString()}`;
    const res = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Token ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ text: params.text }),
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => "");
      throw new Error(
        `Deepgram TTS failed (HTTP ${res.status}): ${errBody.slice(0, 240)}`
      );
    }

    const arrayBuffer = await res.arrayBuffer();
    return {
      audio: Buffer.from(arrayBuffer),
      contentType: res.headers.get("content-type") || "audio/mpeg",
      modelUsed: model,
    };
  }

  const client = new OpenAI({ apiKey, baseURL });
  const response = await client.audio.speech.create({
    model,
    voice: voice as "alloy",
    input: params.text,
    response_format: "mp3",
  });

  const arrayBuffer = await response.arrayBuffer();
  return {
    audio: Buffer.from(arrayBuffer),
    contentType: "audio/mpeg",
    modelUsed: model,
  };
}

export async function callMultimodalAudioEvaluation<T>(params: {
  systemPrompt: string;
  userPrompt: string;
  audioClips: Array<{ label: string; filePath: string }>;
  schema: ZodType<T>;
  temperature?: number;
}): Promise<{ data: T; modelUsed: string }> {
  const apiKey = process.env.AUDIO_EVAL_API_KEY?.trim();
  const baseURL =
    process.env.AUDIO_EVAL_BASE_URL?.trim() || "https://api.openai.com/v1";
  const model = process.env.AUDIO_EVAL_MODEL?.trim() || "gpt-4o-audio-preview";

  if (!isKeySet(apiKey)) {
    throw new Error("AUDIO_EVAL_API_KEY is not configured.");
  }

  const client = new OpenAI({ apiKey, baseURL });

  const contentParts: Array<
    | { type: "text"; text: string }
    | { type: "input_audio"; input_audio: { data: string; format: "wav" | "mp3" } }
  > = [{ type: "text", text: params.userPrompt }];

  let attachedCount = 0;
  for (const clip of params.audioClips) {
    if (!fs.existsSync(clip.filePath)) continue;
    const ext = path.extname(clip.filePath).replace(".", "").toLowerCase();
    if (ext !== "wav" && ext !== "mp3") continue;
    const base64 = fs.readFileSync(clip.filePath).toString("base64");
    contentParts.push({ type: "text", text: `Audio clip for ${clip.label}:` });
    contentParts.push({
      type: "input_audio",
      input_audio: { data: base64, format: ext },
    });
    attachedCount += 1;
  }

  if (attachedCount === 0) {
    throw new Error(
      "No compatible WAV/MP3 audio clips found for multimodal audio evaluation."
    );
  }

  const rawContent = await runJsonCompletion({
    client,
    model,
    temperature: params.temperature ?? 0.2,
    messages: [
      { role: "system", content: params.systemPrompt },
      {
        role: "user",
        content: contentParts as unknown as OpenAI.Chat.ChatCompletionUserMessageParam["content"],
      },
    ],
  });

  return {
    data: parseAndValidateJson(rawContent, params.schema),
    modelUsed: model,
  };
}
