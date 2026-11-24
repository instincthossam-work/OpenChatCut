// Per-language whisper.cpp decoding options for the desktop native-ASR worker.
//
// Pure, so the worker, its verification, and scripts/asr-bench share one
// definition of what the app sends to whisper-server / whisper-cli. Languages
// without an entry get no options at all: their server requests stay
// byte-identical to the whisper.cpp defaults, and the CLI fallback differs only
// by keeping timestamp decoding (no `-nt`, see keepTimestamps).
//
// Arabic (Egyptian creator speech especially) is the one tuned language. The
// numbers below come from scripts/asr-bench/run-bench.ts on an i7-7820HQ CPU;
// see that file for how to reproduce them.
import { whisperLanguage } from './native-asr-utils.ts';

export interface WhisperDecodeOptions {
  /** Initial prompt: spelling/vocabulary context for the first window. */
  readonly prompt?: string;
  /** Prepend the initial prompt to every window, not only the first. */
  readonly carryInitialPrompt?: boolean;
  /** >1 switches whisper.cpp to beam search. */
  readonly beamSize?: number;
  /** Greedy candidates per temperature-fallback step. */
  readonly bestOf?: number;
  /** Cap on previous-window text tokens used as context (0 = none). */
  readonly maxContext?: number;
  /** Temperature step for fallback decoding (0 disables fallback). */
  readonly temperatureInc?: number;
  /** Suppress non-speech tokens (music notes, brackets) in the output. */
  readonly suppressNonSpeech?: boolean;
  /**
   * Decode with timestamp tokens on the whisper-cli path (omit `-nt`); the
   * default for every language. `-nt` is not only a print flag: it switches
   * whisper.cpp to no-timestamp decoding, which seeks a whole 30 s window per
   * step and silently drops every sentence the model did not finish inside it
   * (5 of 15 sentences of the Egyptian benchmark's long-form file). Only an
   * explicit `false` (benchmarking the old behaviour) passes `-nt`.
   * whisper-server always decodes with timestamps, so this only changes the
   * CLI fallback.
   */
  readonly keepTimestamps?: boolean;
}

/**
 * Egyptian-colloquial context in the spelling creators caption with: dialect
 * forms (النهارده، دلوقتي، عايز، إزيكم) and English platform loanwords written
 * in Arabic script. It only sets register and orthography; it must never be
 * a phrase list the model could echo into silence, so it stays short prose.
 */
export const EGYPTIAN_ARABIC_PROMPT =
  'أهلا بيكم يا جماعة في فيديو جديد على القناة. إزيكم عاملين إيه؟ '
  + 'النهارده هنتكلم عن حاجة مهمة أوي، ودلوقتي عايز أقولكم حاجة. '
  + 'لو عجبكم الفيديو اعملوا لايك وشير واشتراك، وتابعونا على يوتيوب وتيك توك وإنستجرام وفيسبوك.';

// Search is left at each binary's default so neither path gets slower: the
// CLI already beam-searches (5), the server stays greedy (best_of 2). Forcing
// beam 5 on the server bought ~1-2 words per 132 for 1.4-2.5x its decode time
// on an i7-7820HQ, and its temperature-fallback sampling made those runs
// non-reproducible (28.8-31.1% WER on the same audio).
const ARABIC_DECODE: WhisperDecodeOptions = {
  keepTimestamps: true,
  prompt: EGYPTIAN_ARABIC_PROMPT,
};

const LANGUAGE_DECODE: Readonly<Record<string, WhisperDecodeOptions>> = {
  ar: ARABIC_DECODE,
};

/**
 * Decoding options for a request language. Only an explicit Arabic choice is
 * tuned: under auto-detect the spoken language is unknown, and an Arabic
 * prompt would push other speech towards Arabic.
 */
export function nativeAsrDecodeOptions(language: string | undefined): WhisperDecodeOptions {
  return LANGUAGE_DECODE[whisperLanguage(language)] ?? {};
}

function finiteInteger(value: number | undefined, min: number): number | undefined {
  return value !== undefined && Number.isInteger(value) && value >= min ? value : undefined;
}

/** whisper-server multipart fields (names from examples/server get_req_parameters). */
export function whisperServerDecodeFields(options: WhisperDecodeOptions): Array<[string, string]> {
  const fields: Array<[string, string]> = [];
  const prompt = options.prompt?.trim();
  if (prompt) fields.push(['prompt', prompt]);
  if (prompt && options.carryInitialPrompt) fields.push(['carry_initial_prompt', 'true']);
  const beam = finiteInteger(options.beamSize, 1);
  if (beam !== undefined) fields.push(['beam_size', String(beam)]);
  const bestOf = finiteInteger(options.bestOf, 1);
  if (bestOf !== undefined) fields.push(['best_of', String(bestOf)]);
  const maxContext = finiteInteger(options.maxContext, 0);
  if (maxContext !== undefined) fields.push(['max_context', String(maxContext)]);
  const inc = options.temperatureInc;
  if (inc !== undefined && Number.isFinite(inc) && inc >= 0 && inc <= 1) {
    fields.push(['temperature_inc', String(inc)]);
  }
  if (options.suppressNonSpeech) fields.push(['suppress_nst', 'true']);
  return fields;
}

/** The app's CPU thread count for whisper.cpp (server and CLI). */
export const NATIVE_ASR_THREADS = 8;

/** Spawn arguments of the persistent whisper-server. */
export function whisperServerArgs(ggmlPath: string, port: number, threads = NATIVE_ASR_THREADS): string[] {
  return ['-m', ggmlPath, '--host', '127.0.0.1', '--port', String(port), '-t', String(threads)];
}

/** whisper-cli fallback arguments; the JSON lands at `${wavPath}.json`. */
export function whisperCliArgs(
  ggmlPath: string,
  wavPath: string,
  language: string,
  useGpu: boolean,
  options: WhisperDecodeOptions,
  threads = NATIVE_ASR_THREADS,
): string[] {
  const args = [
    '-m', ggmlPath,
    '-f', wavPath,
    '-t', String(threads),
    '-l', language,
    '-ml', '20',
    '-sow',
    '-ojf',
    ...(options.keepTimestamps === false ? ['-nt'] : []),
    '-of', wavPath,
    ...whisperCliDecodeArgs(options),
  ];
  if (!useGpu) args.push('-ng');
  return args;
}

/** The /inference request the worker sends for one WAV file. */
export function whisperServerForm(audio: Blob, language: string, options: WhisperDecodeOptions): FormData {
  const form = new FormData();
  form.append('file', audio, 'input.wav');
  form.append('response_format', 'verbose_json');
  if (language !== 'auto') form.append('language', language);
  for (const [name, value] of whisperServerDecodeFields(options)) form.append(name, value);
  return form;
}

export interface WhisperServerVerboseJson {
  readonly segments?: readonly {
    readonly text?: string;
    readonly words?: readonly { word?: string; start?: number; end?: number }[];
  }[];
}

/** Segment texts of a verbose_json response, one line per segment. */
export function whisperServerText(json: WhisperServerVerboseJson): string {
  return (json.segments ?? [])
    .map((segment) => (segment.text ?? '').trim())
    .filter(Boolean)
    .join('\n');
}

/** The same options as whisper-cli flags (the worker's spawn fallback). */
export function whisperCliDecodeArgs(options: WhisperDecodeOptions): string[] {
  const args: string[] = [];
  const prompt = options.prompt?.trim();
  if (prompt) args.push('--prompt', prompt);
  if (prompt && options.carryInitialPrompt) args.push('--carry-initial-prompt');
  const beam = finiteInteger(options.beamSize, 1);
  if (beam !== undefined) args.push('-bs', String(beam));
  const bestOf = finiteInteger(options.bestOf, 1);
  if (bestOf !== undefined) args.push('-bo', String(bestOf));
  const maxContext = finiteInteger(options.maxContext, 0);
  if (maxContext !== undefined) args.push('-mc', String(maxContext));
  const inc = options.temperatureInc;
  if (inc !== undefined && Number.isFinite(inc) && inc >= 0 && inc <= 1) {
    if (inc === 0) args.push('-nf');
    else args.push('-tpi', String(inc));
  }
  if (options.suppressNonSpeech) args.push('-sns');
  return args;
}
