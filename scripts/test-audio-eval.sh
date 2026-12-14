#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# Multimodal Audio Evaluation Smoke Test
# Matches the payload format in src/lib/llm.ts (callMultimodalAudioEvaluation)
#
# Usage:
#   ./scripts/test-audio-eval.sh
#   ./scripts/test-audio-eval.sh --audio ./audio_test.wav
#   ./scripts/test-audio-eval.sh --multi
#   AUDIO_EVAL_MODEL="gemini-2.5-flash" ./scripts/test-audio-eval.sh
# ==============================================================================
# --- Editable defaults (edit here, pass via env, or set in .env.local) --------
DEFAULT_BASE_URL="https://api.openai.com/v1"
DEFAULT_MODEL="gpt-4o-audio-preview"
SPEECH_TEXT="Honestly, I prefer reading science fiction before going to bed because it helps me unwind."
SYSTEM_PROMPT="You are an IELTS Speaking examiner. Listen to the audio and return ONLY valid JSON."
USER_PROMPT='Transcribe what the speaker said verbatim, and evaluate pronunciation (stress, clarity, pacing). Return JSON: {"heardText": "...", "pronunciationBand": 7.0, "pronunciationNotes": "..."}'
# ------------------------------------------------------------------------------

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

AUDIO_FILE=""
MULTI_CLIP=0

while [[ $# -gt 0 ]]; do
  case "$1" in
    --audio|-a)
      AUDIO_FILE="${2:-}"
      shift 2
      ;;
    --multi|-m)
      MULTI_CLIP=1
      shift
      ;;
    --help|-h)
      sed -n '3,14p' "$0"
      exit 0
      ;;
    *)
      echo "Unknown option: $1" >&2
      echo "Run $0 --help for usage." >&2
      exit 1
      ;;
  esac
done

# Load .env.local values only for variables not already set in the environment
ENV_FILE="${REPO_ROOT}/.env.local"
if [[ -f "${ENV_FILE}" ]]; then
  while IFS='=' read -r raw_key raw_val; do
    [[ -z "${raw_key}" || "${raw_key}" =~ ^[[:space:]]*# ]] && continue
    key="$(echo "${raw_key}" | xargs)"
    [[ "${key}" =~ ^[A-Za-z_][A-Za-z0-9_]*$ ]] || continue
    if [[ -z "${!key:-}" ]]; then
      val="${raw_val%$'\r'}"
      val="${val#\"}"
      val="${val%\"}"
      val="${val#\'}"
      val="${val%\'}"
      export "${key}=${val}"
    fi
  done < "${ENV_FILE}"
fi

BASE_URL="${AUDIO_EVAL_BASE_URL:-${DEFAULT_BASE_URL}}"
API_KEY="${AUDIO_EVAL_API_KEY:-}"
MODEL="${AUDIO_EVAL_MODEL:-${DEFAULT_MODEL}}"

if [[ -z "${API_KEY}" || "${API_KEY}" == your-* ]]; then
  echo "Error: AUDIO_EVAL_API_KEY is not set." >&2
  echo "Set it in .env.local or pass: AUDIO_EVAL_API_KEY=... $0" >&2
  exit 1
fi

TEMP_WAV=""
cleanup() {
  if [[ -n "${TEMP_WAV}" && -f "${TEMP_WAV}" ]]; then
    rm -f "${TEMP_WAV}"
  fi
}
trap cleanup EXIT

if [[ -z "${AUDIO_FILE}" ]]; then
  if ! command -v say >/dev/null 2>&1; then
    echo "Error: macOS 'say' command not found. Pass an existing WAV via --audio <file.wav>." >&2
    exit 1
  fi
  TEMP_WAV="$(mktemp /tmp/ielts-audio-eval-XXXXXX.wav)"
  echo "Generating 16kHz mono PCM WAV via macOS 'say'..."
  say -o "${TEMP_WAV}" --file-format=WAVE --data-format=LEI16@16000 "${SPEECH_TEXT}"
  AUDIO_FILE="${TEMP_WAV}"
elif [[ ! -f "${AUDIO_FILE}" ]]; then
  echo "Error: Audio file not found: ${AUDIO_FILE}" >&2
  exit 1
fi

EXT="${AUDIO_FILE##*.}"
FORMAT="$(echo "${EXT}" | tr '[:upper:]' '[:lower:]')"
if [[ "${FORMAT}" != "wav" && "${FORMAT}" != "mp3" ]]; then
  echo "Error: Unsupported format '.${FORMAT}'. input_audio requires 'wav' or 'mp3'." >&2
  exit 1
fi

ENDPOINT="${BASE_URL%/}/chat/completions"
echo "Endpoint : ${ENDPOINT}"
echo "Model    : ${MODEL}"
echo "Audio    : ${AUDIO_FILE} (${FORMAT}, multi=${MULTI_CLIP})"
echo

send_request() {
  local use_json_format="$1"
  local payload_file
  payload_file="$(mktemp /tmp/ielts-audio-payload-XXXXXX.json)"

  AUDIO_FILE="${AUDIO_FILE}" \
  FORMAT="${FORMAT}" \
  MODEL="${MODEL}" \
  SYSTEM_PROMPT="${SYSTEM_PROMPT}" \
  USER_PROMPT="${USER_PROMPT}" \
  MULTI_CLIP="${MULTI_CLIP}" \
  USE_JSON_FORMAT="${use_json_format}" \
  node -e '
    const fs = require("fs");
    const audioB64 = fs.readFileSync(process.env.AUDIO_FILE).toString("base64");
    const content = [
      { type: "text", text: process.env.USER_PROMPT },
      { type: "text", text: "Audio clip for TurnIndex 0 (Part 1):" },
      { type: "input_audio", input_audio: { data: audioB64, format: process.env.FORMAT } }
    ];
    if (process.env.MULTI_CLIP === "1") {
      content.push({ type: "text", text: "Audio clip for TurnIndex 1 (Part 3):" });
      content.push({ type: "input_audio", input_audio: { data: audioB64, format: process.env.FORMAT } });
    }
    const body = {
      model: process.env.MODEL,
      temperature: 0.2,
      stream: false,
      messages: [
        { role: "system", content: process.env.SYSTEM_PROMPT },
        { role: "user", content }
      ]
    };
    if (process.env.USE_JSON_FORMAT === "1") {
      body.response_format = { type: "json_object" };
    }
    process.stdout.write(JSON.stringify(body));
  ' > "${payload_file}"

  local resp_file http_code
  resp_file="$(mktemp /tmp/ielts-audio-resp-XXXXXX.json)"
  http_code="$(curl -sS -o "${resp_file}" -w "%{http_code}" "${ENDPOINT}" \
    -H "Authorization: Bearer ${API_KEY}" \
    -H "Content-Type: application/json" \
    --data-binary "@${payload_file}")"

  rm -f "${payload_file}"

  echo "HTTP ${http_code} (response_format=${use_json_format})"
  if [[ "${http_code}" == "400" || "${http_code}" == "422" ]] && [[ "${use_json_format}" == "1" ]]; then
    echo "Server returned ${http_code} with response_format=json_object; retrying without it (matching app fallback)..."
    cat "${resp_file}"
    echo
    rm -f "${resp_file}"
    return 42
  fi

  RESP_FILE="${resp_file}" node -e '
    const fs = require("fs");
    const raw = fs.readFileSync(process.env.RESP_FILE, "utf8");
    const trimmed = raw.trim();
    if (trimmed.startsWith("data:")) {
      let assembled = "";
      for (const line of trimmed.split(/\r?\n/)) {
        if (!line.startsWith("data:")) continue;
        const payload = line.slice(5).trim();
        if (!payload || payload === "[DONE]") continue;
        try {
          const chunk = JSON.parse(payload);
          const choice = chunk?.choices?.[0];
          const text = choice?.delta?.content ?? choice?.message?.content;
          if (typeof text === "string") assembled += text;
        } catch {}
      }
      console.log("--- Model Output (reassembled SSE) ---");
      console.log(assembled || raw);
      process.exit(0);
    }
    try {
      const data = JSON.parse(raw);
      const content = data?.choices?.[0]?.message?.content;
      if (typeof content === "string") {
        console.log("--- Model Output ---");
        console.log(content);
      } else {
        console.log(JSON.stringify(data, null, 2));
      }
    } catch {
      console.log(raw);
    }
  '
  rm -f "${resp_file}"

  [[ "${http_code}" -ge 200 && "${http_code}" -lt 300 ]]
}

set +e
send_request 1
status=$?
set -e

if [[ "${status}" -eq 42 ]]; then
  send_request 0
elif [[ "${status}" -ne 0 ]]; then
  exit "${status}"
fi
