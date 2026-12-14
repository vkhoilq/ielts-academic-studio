/**
 * Encodes mono Float32 PCM samples (-1..1) into a standard 16-bit signed PCM WAV buffer.
 */
export function encodePcmToWav(
  samples: Float32Array,
  sampleRate = 16000
): Uint8Array {
  const numChannels = 1;
  const bitsPerSample = 16;
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const dataSize = samples.length * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeStr(36, "data");
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(
      offset,
      clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff,
      true
    );
    offset += 2;
  }

  return new Uint8Array(buffer);
}

/**
 * Decodes a browser-recorded audio Blob (e.g., WebM/Opus or MP4) and resamples
 * it to 16kHz mono 16-bit PCM WAV so OpenAI, Gemini, and Whisper all accept it.
 * Falls back to the original Blob if decoding fails.
 */
export async function convertBlobToWavWithDuration(
  blob: Blob,
  targetSampleRate = 16000
): Promise<{ blob: Blob; durationSeconds?: number }> {
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  const OfflineCtx =
    window.OfflineAudioContext ||
    (
      window as unknown as {
        webkitOfflineAudioContext?: typeof OfflineAudioContext;
      }
    ).webkitOfflineAudioContext;

  if (!AudioCtx) {
    return { blob };
  }

  let audioCtx: AudioContext | null = null;
  try {
    audioCtx = new AudioCtx();
    const arrayBuffer = await blob.arrayBuffer();
    const decoded = await audioCtx.decodeAudioData(arrayBuffer);
    const durationSeconds = Math.max(1, Math.round(decoded.duration));

    if (blob.type.toLowerCase().includes("wav") || !OfflineCtx) {
      return { blob, durationSeconds };
    }

    const frameCount = Math.max(
      1,
      Math.ceil(decoded.duration * targetSampleRate)
    );
    const offline = new OfflineCtx(1, frameCount, targetSampleRate);
    const source = offline.createBufferSource();
    source.buffer = decoded;
    source.connect(offline.destination);
    source.start(0);

    const rendered = await offline.startRendering();
    const channelData = rendered.getChannelData(0);
    const wavBytes = encodePcmToWav(channelData, targetSampleRate);
    const copy = new Uint8Array(wavBytes.byteLength);
    copy.set(wavBytes);
    return {
      blob: new Blob([copy.buffer], { type: "audio/wav" }),
      durationSeconds,
    };
  } catch {
    return { blob };
  } finally {
    if (audioCtx) {
      audioCtx.close().catch(() => {});
    }
  }
}

export async function convertBlobToWav(
  blob: Blob,
  targetSampleRate = 16000
): Promise<Blob> {
  const res = await convertBlobToWavWithDuration(blob, targetSampleRate);
  return res.blob;
}
