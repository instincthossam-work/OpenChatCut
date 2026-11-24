// Pure scoring used by the local ASR benchmark: Arabic normalisation and the
// grouped edit-distance that yields corpus and per-sentence WER/CER.
import assert from 'node:assert/strict';
import {
  charTokens, normalizeArabicForScoring, scoreTokens, scoreTranscript, wordTokens,
} from './arabic-wer.ts';

// ── normalisation ──
assert.equal(normalizeArabicForScoring('مُحَمَّدٌ'), 'محمد', 'tashkeel stripped');
assert.equal(normalizeArabicForScoring('جمـــيل'), 'جميل', 'tatweel stripped');
assert.equal(normalizeArabicForScoring('أحمد إسلام آخر ٱلله'), 'احمد اسلام اخر الله', 'alef forms unified');
assert.equal(normalizeArabicForScoring('مؤمن قائد'), 'مومن قايد', 'hamza carriers unified');
assert.equal(normalizeArabicForScoring('القناة'), normalizeArabicForScoring('القناه'), 'ة/ه');
assert.equal(normalizeArabicForScoring('على'), normalizeArabicForScoring('علي'), 'ى/ي');
assert.equal(normalizeArabicForScoring('هو فين الشاحن؟ مش لاقيه، خالص!'), 'هو فين الشاحن مش لاقيه خالص', 'punctuation');
assert.equal(normalizeArabicForScoring('١٢٣ ۴۵ 67'), '123 45 67', 'Arabic-Indic digits');
assert.equal(normalizeArabicForScoring('  TikTok   Like '), 'tiktok like', 'Latin lower-cased, spaces collapsed');
assert.equal(normalizeArabicForScoring('ﻻ'), 'لا', 'presentation forms folded by NFKC');
assert.deepEqual(wordTokens(''), []);
assert.deepEqual(charTokens('يا جماعة'), ['ي', 'ا', 'ج', 'م', 'ا', 'ع', 'ه']);
assert.notEqual(normalizeArabicForScoring('النهارده'), normalizeArabicForScoring('النهاردة ده'), 'real differences survive');

// ── alignment counts ──
const ref = (words: string[], group = 0) => words.map((token) => ({ token, group }));
const exact = scoreTokens(ref(['a', 'b', 'c']), ['a', 'b', 'c'], 1);
assert.equal(exact.errors, 0);
assert.equal(exact.rate, 0);
const mixed = scoreTokens(ref(['a', 'b', 'c', 'd']), ['a', 'x', 'c', 'd', 'e'], 1);
assert.deepEqual([mixed.substitutions, mixed.deletions, mixed.insertions], [1, 0, 1]);
assert.equal(mixed.rate, 0.5);
const dropped = scoreTokens(ref(['a', 'b', 'c']), [], 1);
assert.deepEqual([dropped.deletions, dropped.rate], [3, 1]);
const hallucinated = scoreTokens([], ['x'], 1);
assert.equal(hallucinated.rate, 1, 'empty reference with output is a full error');
assert.equal(scoreTokens([], [], 1).rate, 0);

// ── per-sentence attribution of one long hypothesis ──
const long = scoreTranscript(
  ['النهارده هنتكلم عن تيك توك', 'اعمل لايك'],
  'أنه تدهمها هنتكلم عن تكتب اعمل لايك وشير',
);
assert.equal(long.wer.refLength, 7);
assert.deepEqual(long.wer.groups.map((group) => group.refLength), [5, 2]);
// sentence 1: النهارده→أنه (sub), +تدهمها (ins), تيك→تكتب (sub), -توك (del) = 4
// sentence 2: +وشير (ins after لايك) = 1
assert.deepEqual(long.wer.groups.map((group) => group.errors), [4, 1]);
assert.equal(long.wer.errors, 5);
assert.ok(long.cer.rate > 0 && long.cer.rate < long.wer.rate, 'CER is softer than WER on near-misses');
const leading = scoreTokens(ref(['a'], 0).concat(ref(['b'], 1)), ['x', 'a', 'b'], 2);
assert.deepEqual(leading.groups.map((group) => group.errors), [1, 0], 'a leading insertion belongs to the first sentence');

console.log('arabic-wer.verify: normalisation, edit counts and per-sentence attribution ok');
