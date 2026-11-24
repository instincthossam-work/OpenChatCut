// Arabic-aware WER/CER scoring for the local ASR benchmark (run-bench.ts).
//
// Both sides are normalised before scoring so spelling variants a viewer reads
// as the same word do not count as errors: tashkeel and tatweel are stripped,
// alef/hamza carriers are unified (أ إ آ ٱ → ا, ؤ → و, ئ → ي), ة → ه, ى → ي,
// Arabic-Indic digits become ASCII, punctuation becomes a space, Latin is
// lower-cased. Everything else (dialect spelling, digits vs number words,
// Latin vs Arabic script for loanwords) still counts.
//
// Scores are corpus-level (total edits / total reference tokens). One long
// hypothesis can be scored against several reference sentences: the edit path
// attributes each substitution/deletion to the reference token's sentence and
// each insertion to the sentence of the reference token before it.

const TASHKEEL = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06DC\u06DF-\u06E8\u06EA-\u06ED]/g;
const TATWEEL = /\u0640/g;
const ARABIC_INDIC_DIGITS = /[\u0660-\u0669\u06F0-\u06F9]/g;

export function normalizeArabicForScoring(text: string): string {
  return text
    .normalize('NFKC')
    .replace(TASHKEEL, '')
    .replace(TATWEEL, '')
    .replace(/[\u0623\u0625\u0622\u0671]/g, '\u0627')
    .replace(/\u0624/g, '\u0648')
    .replace(/\u0626/g, '\u064A')
    .replace(/\u0629/g, '\u0647')
    .replace(/\u0649/g, '\u064A')
    .replace(ARABIC_INDIC_DIGITS, (digit) => String((digit.codePointAt(0)! - 0x0660) % 0x90 % 10))
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function wordTokens(text: string): string[] {
  const normalized = normalizeArabicForScoring(text);
  return normalized ? normalized.split(' ') : [];
}

/** CER is over non-space characters so word-boundary drift is not double-counted. */
export function charTokens(text: string): string[] {
  return [...normalizeArabicForScoring(text).replace(/ /g, '')];
}

export interface GroupScore {
  readonly refLength: number;
  readonly errors: number;
}

export interface AlignmentScore {
  readonly refLength: number;
  readonly errors: number;
  readonly substitutions: number;
  readonly deletions: number;
  readonly insertions: number;
  /** errors / refLength (0 when the reference is empty and so is the hypothesis). */
  readonly rate: number;
  readonly groups: readonly GroupScore[];
}

export interface GroupedToken {
  readonly token: string;
  readonly group: number;
}

const OP_MATCH = 0;
const OP_SUB = 1;
const OP_DEL = 2;
const OP_INS = 3;

/** Levenshtein alignment of grouped reference tokens against hypothesis tokens. */
export function scoreTokens(
  reference: readonly GroupedToken[],
  hypothesis: readonly string[],
  groupCount: number,
): AlignmentScore {
  const n = reference.length;
  const m = hypothesis.length;
  const width = m + 1;
  const cost = new Uint32Array((n + 1) * width);
  const op = new Uint8Array((n + 1) * width);
  for (let j = 1; j <= m; j += 1) { cost[j] = j; op[j] = OP_INS; }
  for (let i = 1; i <= n; i += 1) {
    cost[i * width] = i;
    op[i * width] = OP_DEL;
    for (let j = 1; j <= m; j += 1) {
      const same = reference[i - 1]!.token === hypothesis[j - 1];
      const diagonal = cost[(i - 1) * width + j - 1]! + (same ? 0 : 1);
      const deletion = cost[(i - 1) * width + j]! + 1;
      const insertion = cost[i * width + j - 1]! + 1;
      let best = diagonal;
      let bestOp = same ? OP_MATCH : OP_SUB;
      if (deletion < best) { best = deletion; bestOp = OP_DEL; }
      if (insertion < best) { best = insertion; bestOp = OP_INS; }
      cost[i * width + j] = best;
      op[i * width + j] = bestOp;
    }
  }
  const errors = new Array<number>(groupCount).fill(0);
  const lengths = new Array<number>(groupCount).fill(0);
  for (const token of reference) lengths[token.group] += 1;
  let substitutions = 0;
  let deletions = 0;
  let insertions = 0;
  let i = n;
  let j = m;
  while (i > 0 || j > 0) {
    const current = op[i * width + j]!;
    if (i > 0 && j > 0 && (current === OP_MATCH || current === OP_SUB)) {
      if (current === OP_SUB) { substitutions += 1; errors[reference[i - 1]!.group] += 1; }
      i -= 1; j -= 1;
    } else if (i > 0 && (current === OP_DEL || j === 0)) {
      deletions += 1;
      errors[reference[i - 1]!.group] += 1;
      i -= 1;
    } else {
      insertions += 1;
      const anchor = reference[Math.max(0, i - 1)];
      if (anchor) errors[anchor.group] += 1;
      j -= 1;
    }
  }
  const total = substitutions + deletions + insertions;
  return {
    refLength: n,
    errors: total,
    substitutions,
    deletions,
    insertions,
    rate: n === 0 ? (m === 0 ? 0 : 1) : total / n,
    groups: lengths.map((refLength, group) => ({ refLength, errors: errors[group]! })),
  };
}

function grouped(sentences: readonly string[], split: (text: string) => string[]): GroupedToken[] {
  return sentences.flatMap((sentence, group) => split(sentence).map((token) => ({ token, group })));
}

export interface TranscriptScore {
  readonly wer: AlignmentScore;
  readonly cer: AlignmentScore;
}

/** Score one hypothesis (one clip or the whole long-form run) against its reference sentences. */
export function scoreTranscript(referenceSentences: readonly string[], hypothesis: string): TranscriptScore {
  const groups = referenceSentences.length;
  return {
    wer: scoreTokens(grouped(referenceSentences, wordTokens), wordTokens(hypothesis), groups),
    cer: scoreTokens(grouped(referenceSentences, charTokens), charTokens(hypothesis), groups),
  };
}
