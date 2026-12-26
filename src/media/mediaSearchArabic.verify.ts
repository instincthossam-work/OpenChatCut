import assert from 'node:assert/strict';
import type { MediaAsset } from '../editor/types';
import { sourceRevisionOf } from '../editor/mediaSourceRevision';
import { spokenMediaSearchHits } from './searchMedia';

const asset = (id: string, transcript: Array<{ text: string; start: number; end: number }>): MediaAsset => ({
  id,
  name: `${id}.mp4`,
  kind: 'video',
  src: `/media/uploads/${id}.mp4`,
  durationInFrames: 300,
  sourceRevision: 'rev-1',
  transcript,
});

// A transcript an Arabic speaker recorded, spelled with harakat and a hamza.
const arabic = asset('arabic', [
  { text: 'مَرْحَبًا', start: 1_000, end: 1_400 },
  { text: 'بِكُمْ', start: 1_400, end: 1_800 },
]);
const assets = [arabic];
const revision = sourceRevisionOf(arabic);

// The query a phone keyboard produces is rarely the exact spelling in the transcript.
for (const query of ['مرحبا', 'مَرْحَبًا', 'مَرحبا']) {
  const hits = spokenMediaSearchHits(query, assets);
  assert.equal(hits.length, 1, `a spoken Arabic query finds the phrase it heard: ${query}`);
  assert.equal(hits[0]?.assetId, 'arabic');
  assert.equal(hits[0]?.sourceRevision, revision);
  assert.deepEqual(
    { start: hits[0]?.sourceStartMs, end: hits[0]?.sourceEndMs },
    { start: 1_000, end: 1_400 },
    'the hit still points at the spoken word, not the whole transcript',
  );
}

// Two words spoken across cues are found by one query.
const joined = spokenMediaSearchHits('مرحبا بكم', assets);
assert.equal(joined.length, 1, 'a multi-word Arabic query spans the cue boundary');
assert.equal(joined[0]?.text, 'مَرْحَبًا' + 'بِكُمْ', 'the hit reports the words it matched');

// Folding is not fuzzy matching: a different word still misses.
assert.equal(spokenMediaSearchHits('وداعا', assets).length, 0, 'an unrelated Arabic query finds nothing');

// The Latin path this replaced must keep working.
const english = asset('english', [{ text: 'Hello', start: 0, end: 400 }, { text: 'world', start: 400, end: 800 }]);
assert.equal(spokenMediaSearchHits('hello world', [english]).length, 1, 'a Latin query still matches its transcript');

console.log('mediaSearchArabic.verify: Arabic spoken search folds spelling, keeps timing');
