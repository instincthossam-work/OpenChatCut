// Local (offline whisper.cpp) Arabic ASR benchmark — Egyptian creator speech.
//
// NOT part of npm test: it needs the network once (Edge TTS synthesis, cached
// under %TEMP%/occ-asr-bench afterwards), the provisioned whisper.cpp binaries
// (npm run sync:whisper-cli), and downloaded GGML models.
//
// Run from the repo root:
//   npx tsx scripts/asr-bench/run-bench.ts
//   npx tsx scripts/asr-bench/run-bench.ts --models small,large-v3-turbo --configs before,app
//   npx tsx scripts/asr-bench/run-bench.ts --download large-v3-turbo   (GGML file only, sha256-verified)
// Options:
//   --models <tier,...>     catalog tiers (shared/asr-models.ts) with a downloaded GGML file    [small]
//   --configs <name,...>    decode configurations (CONFIGS below), or "all"                       [before,app]
//   --mode long|clips|both  long = every sentence in one file (realistic RTF); clips = one file each [long]
//   --backend auto|server|cli  auto = whisper-server, else the whisper-cli fallback (the worker's order) [auto]
//   --server-bin <path>     whisper-server to try instead of the bundled one
//   --threads N             whisper.cpp threads (the app uses 8)                                   [8]
//   --resynth               re-synthesize the TTS clips
//
// What runs is the app's desktop path: the bundled whisper.cpp binaries with the
// spawn arguments, /inference form and CLI flags of desktop/native-asr-worker.ts
// (all built by desktop/native-asr-decode.ts), on audio decoded by the worker's
// FFmpeg extraction. WER/CER use Arabic normalisation (arabic-wer.ts). RTF =
// wall time / audio duration (<1 is faster than real time; the CLI figure
// includes its per-file model load, as in the app).
import { existsSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  EGYPTIAN_ARABIC_PROMPT, nativeAsrDecodeOptions, type WhisperDecodeOptions,
} from '../../desktop/native-asr-decode.ts';
import { asrModelEntry } from '../../shared/asr-models.ts';
import { resolveGgmlPath } from '../../shared/asr-ggml-cache.ts';
import { ffmpegBin, whisperCliBin } from '../../server/media-binaries.ts';
import { modelCacheDir } from '../../server/plugins/hf-proxy.ts';
import { scoreTranscript, wordTokens, type TranscriptScore } from './arabic-wer.ts';
import { BENCH_DIR, prepareAudio, type PreparedAudio } from './bench-audio.ts';
import { cliBackend, defaultServerBinary, startServerBackend, type BenchBackend } from './bench-backends.ts';
import { EGYPTIAN_BENCH_SET } from './egyptian-set.ts';

interface BenchConfig {
  readonly language: string;
  readonly decode: WhisperDecodeOptions;
  readonly note: string;
}

const P = EGYPTIAN_ARABIC_PROMPT;
const BEAM5 = { beamSize: 5, bestOf: 5 } as const;
const GREEDY = { beamSize: 1, bestOf: 2 } as const;
// `ts` = keepTimestamps (no `-nt` on the CLI path; whisper-server always keeps them).
const TS = { keepTimestamps: true } as const;
const CONFIGS: Readonly<Record<string, BenchConfig>> = {
  before: { language: 'ar', decode: { keepTimestamps: false }, note: 'app before tuning, Arabic picked: binary defaults (server: greedy best_of 2; cli: beam 5, -nt)' },
  auto: { language: 'auto', decode: {}, note: 'language left on auto-detect, binary defaults' },
  greedy: { language: 'ar', decode: GREEDY, note: 'greedy, best_of 2' },
  'prompt-beam5': { language: 'ar', decode: { keepTimestamps: false, prompt: P, ...BEAM5 }, note: 'Egyptian prompt + beam 5 (cli keeps -nt)' },
  ts: { language: 'ar', decode: { ...TS }, note: 'timestamps kept, binary search defaults' },
  'ts-greedy': { language: 'ar', decode: { ...TS, ...GREEDY }, note: 'timestamps kept, greedy best_of 2' },
  'ts-beam5': { language: 'ar', decode: { ...TS, ...BEAM5 }, note: 'timestamps kept, beam 5' },
  'ts-prompt-greedy': { language: 'ar', decode: { ...TS, prompt: P, ...GREEDY }, note: 'timestamps kept, Egyptian prompt, greedy' },
  'ts-prompt-beam5': { language: 'ar', decode: { ...TS, prompt: P, ...BEAM5 }, note: 'timestamps kept, Egyptian prompt + beam 5' },
  'ts-prompt-carry-beam5': { language: 'ar', decode: { ...TS, prompt: P, carryInitialPrompt: true, ...BEAM5 }, note: 'timestamps kept, prompt on every window + beam 5' },
  'ts-beam5-mc0': { language: 'ar', decode: { ...TS, ...BEAM5, maxContext: 0 }, note: 'timestamps kept, beam 5, no text context (drops the prompt too)' },
  'ts-prompt-beam5-mc64': { language: 'ar', decode: { ...TS, prompt: P, ...BEAM5, maxContext: 64 }, note: 'timestamps kept, prompt + beam 5, context ≤64 tokens' },
  'ts-prompt-beam5-nofb': { language: 'ar', decode: { ...TS, prompt: P, ...BEAM5, temperatureInc: 0 }, note: 'timestamps kept, prompt + beam 5, no temperature fallback' },
  app: { language: 'ar', decode: nativeAsrDecodeOptions('ar'), note: 'what the app now sends for Arabic (nativeAsrDecodeOptions)' },
};

function argValue(name: string, fallback: string): string {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] ?? fallback : fallback;
}

/** GGML companion only (the desktop engine's file), through the app's verified downloader. */
async function downloadGgml(tier: string): Promise<void> {
  const entry = asrModelEntry(tier);
  const ggml = entry?.ggmlFile;
  if (!entry || !ggml) throw new Error(`no GGML file for tier ${tier}`);
  const { asrModelDownloads } = await import('../../server/plugins/asr-models.ts');
  const { downloadModelFile } = await import('../../server/plugins/hf-proxy.ts');
  const file = asrModelDownloads(entry, modelCacheDir()).find((item) => item.destination.endsWith(ggml.fileName))!;
  console.log(`downloading ${ggml.fileName} (${(file.sizeBytes / 1e6).toFixed(0)} MB) -> ${file.destination}`);
  await downloadModelFile(file.target, file.destination, { expectedBytes: file.sizeBytes, expectedSha256: file.sha256 });
  console.log('downloaded and sha256-verified');
}

interface RunResult {
  readonly model: string;
  readonly backend: string;
  readonly config: string;
  readonly mode: 'long' | 'clips';
  readonly score: TranscriptScore;
  readonly heldOutWer: number;
  readonly seenWer: number;
  readonly rtf: number;
  readonly hypotheses: readonly string[];
}

function pct(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

function subsetWer(score: TranscriptScore, pick: (index: number) => boolean): number {
  let errors = 0;
  let length = 0;
  score.wer.groups.forEach((group, index) => {
    if (!pick(index)) return;
    errors += group.errors;
    length += group.refLength;
  });
  return length ? errors / length : 0;
}

function mergeScores(scores: readonly TranscriptScore[]): TranscriptScore {
  const merge = (pick: (score: TranscriptScore) => TranscriptScore['wer']): TranscriptScore['wer'] => {
    const parts = scores.map(pick);
    const sum = (key: 'refLength' | 'errors' | 'substitutions' | 'deletions' | 'insertions') =>
      parts.reduce((total, part) => total + part[key], 0);
    const refLength = sum('refLength');
    return {
      refLength, errors: sum('errors'), substitutions: sum('substitutions'), deletions: sum('deletions'),
      insertions: sum('insertions'), rate: refLength ? sum('errors') / refLength : 0,
      groups: parts.flatMap((part) => part.groups),
    };
  };
  return { wer: merge((score) => score.wer), cer: merge((score) => score.cer) };
}

function report(result: RunResult): void {
  const { score } = result;
  console.log(`\n=== ${result.model} / ${result.backend} / ${result.config} / ${result.mode} — ${CONFIGS[result.config]!.note}`);
  EGYPTIAN_BENCH_SET.forEach((sentence, index) => {
    const wer = score.wer.groups[index]!;
    const cer = score.cer.groups[index]!;
    const line = `  ${sentence.id}${sentence.heldOut ? '*' : ' '} WER ${pct(wer.errors / wer.refLength).padStart(6)}  CER ${pct(cer.errors / cer.refLength).padStart(6)}`;
    console.log(result.mode === 'clips' ? `${line}  ${result.hypotheses[index]}` : line);
  });
  if (result.mode === 'long') console.log(`  hypothesis: ${result.hypotheses.join(' / ')}`);
  console.log(`  OVERALL WER ${pct(score.wer.rate)} (S${score.wer.substitutions} D${score.wer.deletions} I${score.wer.insertions} / ${score.wer.refLength})`
    + `  CER ${pct(score.cer.rate)}  held-out* WER ${pct(result.heldOutWer)}  other WER ${pct(result.seenWer)}  RTF ${result.rtf.toFixed(2)}`);
}

async function runConfig(
  backend: BenchBackend, model: string, name: string, mode: 'long' | 'clips', audio: PreparedAudio,
): Promise<RunResult> {
  const config = CONFIGS[name]!;
  const references = EGYPTIAN_BENCH_SET.map((sentence) => sentence.text);
  let hypotheses: string[];
  let ms = 0;
  let seconds: number;
  if (mode === 'long') {
    const run = await backend.transcribe(audio.longWavPath, config.language, config.decode);
    hypotheses = run.text.split('\n');
    ms = run.ms;
    seconds = audio.longSeconds;
  } else {
    hypotheses = [];
    for (const clip of audio.clips) {
      const run = await backend.transcribe(clip.wavPath, config.language, config.decode);
      hypotheses.push(run.text.replace(/\n/g, ' '));
      ms += run.ms;
    }
    seconds = audio.clips.reduce((sum, clip) => sum + clip.seconds, 0);
  }
  // Clips are scored one by one so a word cannot be credited to a neighbouring clip.
  const score = mode === 'long'
    ? scoreTranscript(references, hypotheses.join(' '))
    : mergeScores(references.map((reference, index) => scoreTranscript([reference], hypotheses[index] ?? '')));
  const heldOut = (index: number) => EGYPTIAN_BENCH_SET[index]!.heldOut;
  return {
    model, backend: backend.name, config: name, mode, score, hypotheses, rtf: ms / 1000 / seconds,
    heldOutWer: subsetWer(score, heldOut), seenWer: subsetWer(score, (index) => !heldOut(index)),
  };
}

async function openBackend(kind: string, ggmlPath: string, threads: number): Promise<BenchBackend> {
  const cli = whisperCliBin();
  if (kind !== 'cli') {
    const server = await startServerBackend(argValue('server-bin', defaultServerBinary(cli)), ggmlPath, threads, 180_000);
    if (server) return server;
    if (kind === 'server') throw new Error('whisper-server did not start');
    console.log('  whisper-server unavailable: using the whisper-cli fallback, as the worker does');
  }
  if (!existsSync(cli)) throw new Error(`whisper-cli missing at ${cli}; run npm run sync:whisper-cli`);
  return cliBackend(cli, ggmlPath, threads);
}

async function main(): Promise<void> {
  const download = argValue('download', '');
  if (download) {
    for (const tier of download.split(',')) await downloadGgml(tier.trim());
    return;
  }
  const models = argValue('models', 'small').split(',').map((tier) => tier.trim());
  const configArg = argValue('configs', 'before,app');
  const configs = configArg === 'all' ? Object.keys(CONFIGS) : configArg.split(',').map((name) => name.trim());
  const unknown = configs.filter((name) => !CONFIGS[name]);
  if (unknown.length) throw new Error(`unknown config(s): ${unknown.join(', ')}; known: ${Object.keys(CONFIGS).join(', ')}`);
  const modeArg = argValue('mode', 'long');
  const modes: Array<'long' | 'clips'> = modeArg === 'both' ? ['long', 'clips'] : [modeArg === 'clips' ? 'clips' : 'long'];
  const threads = Number(argValue('threads', '8'));
  const backendKind = argValue('backend', 'auto');

  const promptWords = new Set(wordTokens(EGYPTIAN_ARABIC_PROMPT));
  console.log(`preparing ${EGYPTIAN_BENCH_SET.length} sentences under ${BENCH_DIR}`);
  const audio = await prepareAudio(EGYPTIAN_BENCH_SET, ffmpegBin(), process.argv.includes('--resynth'));
  for (const clip of audio.clips) {
    const words = wordTokens(clip.sentence.text);
    const overlap = words.filter((word) => promptWords.has(word)).length;
    console.log(`  ${clip.sentence.id}${clip.sentence.heldOut ? '*' : ' '} ${clip.seconds.toFixed(1)}s  prompt-overlap ${overlap}/${words.length}  ${clip.sentence.text}`);
  }
  console.log(`long-form file ${audio.longSeconds.toFixed(1)}s; * = held-out (content words absent from the prompt)`);

  const results: RunResult[] = [];
  for (const tier of models) {
    const ggml = asrModelEntry(tier)?.ggmlFile;
    if (!ggml) throw new Error(`unknown tier ${tier}`);
    const ggmlPath = resolveGgmlPath(modelCacheDir(), ggml.fileName);
    if (!existsSync(ggmlPath)) {
      console.log(`\n[skip] ${tier}: ${ggmlPath} not downloaded (use --download ${tier})`);
      continue;
    }
    const backend = await openBackend(backendKind, ggmlPath, threads);
    console.log(`\n${tier}: ${ggml.fileName} via ${backend.name}, ${threads} threads`);
    try {
      for (const mode of modes) {
        for (const name of configs) {
          const result = await runConfig(backend, tier, name, mode, audio);
          report(result);
          results.push(result);
        }
      }
    } finally {
      backend.stop();
    }
  }
  console.log('\nsummary (model / backend / config / mode: WER, CER, held-out WER, RTF)');
  for (const result of results) {
    console.log(`  ${result.model.padEnd(15)} ${result.backend.padEnd(6)} ${result.config.padEnd(20)} ${result.mode.padEnd(5)} `
      + `WER ${pct(result.score.wer.rate).padStart(6)}  CER ${pct(result.score.cer.rate).padStart(6)}  `
      + `held-out ${pct(result.heldOutWer).padStart(6)}  RTF ${result.rtf.toFixed(2)}`);
  }
  const out = join(BENCH_DIR, `results-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
  await writeFile(out, JSON.stringify(results.map(({ score, ...rest }) => ({
    ...rest, wer: score.wer.rate, cer: score.cer.rate,
    perSentenceWer: score.wer.groups.map((group) => group.errors / group.refLength),
  })), null, 2));
  console.log(`results: ${out}`);
}

await main();
