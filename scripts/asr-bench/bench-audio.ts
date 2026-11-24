// Audio preparation for the local ASR benchmark: synthesize each sentence with
// the repo's Edge TTS provider (cached by text+voice under %TEMP%), then decode
// it to 16 kHz mono float PCM with the same FFmpeg extraction the desktop
// native-ASR worker uses, and write WAVs for whisper.cpp.
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { extractPcm } from '../../desktop/native-asr-pcm.ts';
import { NATIVE_ASR_SAMPLE_RATE, writeWav } from '../../desktop/native-asr-utils.ts';
import type { BenchSentence } from './egyptian-set.ts';

export const BENCH_DIR = join(tmpdir(), 'occ-asr-bench');
const SILENCE_SECONDS = 0.8;

export interface PreparedClip {
  readonly sentence: BenchSentence;
  readonly wavPath: string;
  readonly seconds: number;
}

export interface PreparedAudio {
  readonly clips: readonly PreparedClip[];
  /** Every clip back to back with SILENCE_SECONDS gaps: one realistic long-form file. */
  readonly longWavPath: string;
  readonly longSeconds: number;
}

function cacheKey(sentence: BenchSentence): string {
  return createHash('sha256').update(`${sentence.voice}\0${sentence.text}`).digest('hex').slice(0, 12);
}

/**
 * Edge TTS is gated on EDGE_TTS_RISK_ACK=1. The key is seeded into this
 * process's in-memory keystore only — seedKeystore never writes the user's
 * saved settings file — so the benchmark needs no change to Settings.
 */
async function synthesize(sentence: BenchSentence, mp3Path: string): Promise<void> {
  const { seedKeystore } = await import('../../server/keystore.ts');
  seedKeystore({ EDGE_TTS_RISK_ACK: '1' });
  const { synthesizeEdgeSpeech } = await import('../../server/plugins/voice-edge-provider.ts');
  const result = await synthesizeEdgeSpeech({ text: sentence.text, voice: sentence.voice });
  await writeFile(mp3Path, result.audio);
}

export async function prepareAudio(
  sentences: readonly BenchSentence[],
  ffmpegPath: string,
  resynthesize: boolean,
): Promise<PreparedAudio> {
  const ttsDir = join(BENCH_DIR, 'tts');
  await mkdir(ttsDir, { recursive: true });
  const clips: PreparedClip[] = [];
  const pieces: Float32Array[] = [];
  const gap = new Float32Array(Math.round(SILENCE_SECONDS * NATIVE_ASR_SAMPLE_RATE));
  pieces.push(gap);
  for (const sentence of sentences) {
    const base = join(ttsDir, `${sentence.id}-${cacheKey(sentence)}`);
    const mp3Path = `${base}.mp3`;
    if (resynthesize || !existsSync(mp3Path)) {
      process.stdout.write(`  tts ${sentence.id} (${sentence.voice})\n`);
      await synthesize(sentence, mp3Path);
    }
    const samples = await extractPcm(ffmpegPath, mp3Path, NATIVE_ASR_SAMPLE_RATE);
    const wavPath = `${base}.wav`;
    await writeWav(samples, wavPath);
    clips.push({ sentence, wavPath, seconds: samples.length / NATIVE_ASR_SAMPLE_RATE });
    pieces.push(samples, gap);
  }
  const total = pieces.reduce((sum, piece) => sum + piece.length, 0);
  const long = new Float32Array(total);
  let offset = 0;
  for (const piece of pieces) {
    long.set(piece, offset);
    offset += piece.length;
  }
  const longWavPath = join(BENCH_DIR, 'long-form.wav');
  await writeWav(long, longWavPath);
  return { clips, longWavPath, longSeconds: total / NATIVE_ASR_SAMPLE_RATE };
}
