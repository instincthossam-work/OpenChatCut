import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { CC0_SFX_SOURCES, CC0_URL, importLocalSfxPack, parseLocalSfxPack, verifyLocalSfxFiles } from './sfxCatalog';

const fixtureBytes = new TextEncoder().encode('Not playable audio: integrity-test bytes only');
const filename = 'fixture.wav';
const sha256 = createHash('sha256').update(fixtureBytes).digest('hex');
const entry = { kind: 'sfx', title: 'Synthetic metadata fixture', creator: 'Fixture author',
  sourceUrl: 'https://example.org/fixture', license: 'CC0-1.0', licenseUrl: CC0_URL, filename, sha256 };
const index = { format: 'openchatcut-sfx-pack@1', entries: [entry] };
const pack = parseLocalSfxPack(JSON.stringify(index));
const file = new File([fixtureBytes], filename, { type: 'audio/wav' });
assert.deepEqual(await verifyLocalSfxFiles(pack, [file]), [file]);
assert.equal(new Set(CC0_SFX_SOURCES.map(s => s.id)).size, CC0_SFX_SOURCES.length);
assert.ok(CC0_SFX_SOURCES.every(s => s.license === 'CC0-1.0' && s.licenseUrl === CC0_URL &&
  /^https:\/\/freesound\.org\/people\/[^/]+\/sounds\/\d+\/$/.test(s.sourceUrl) && s.creator && s.checkedAt));
for (const patch of [
  { kind: 'music' }, { license: 'CC-BY-NC-4.0' }, { licenseUrl: 'https://example.org/license' },
  { filename: '../fixture.wav' }, { filename: 'fixture.exe' }, { sha256: 'bad' },
  { sourceUrl: 'javascript:alert(1)' }, { sourceUrl: 'https://secret@example.org/' },
  { sourceUrl: 'https://example.org/?token=secret' }, { creator: '' },
]) assert.throws(() => parseLocalSfxPack(JSON.stringify({ ...index, entries: [{ ...entry, ...patch }] })));
assert.throws(() => parseLocalSfxPack(JSON.stringify({ ...index, entries: [entry, { ...entry, filename: 'FIXTURE.wav' }] })));
await assert.rejects(verifyLocalSfxFiles(pack, [new File(['other bytes'], filename, { type: 'audio/wav' })]));
await assert.rejects(verifyLocalSfxFiles(pack, [new File([fixtureBytes], 'wrong.wav')]));
await assert.rejects(verifyLocalSfxFiles(pack, [new File([fixtureBytes], filename, { type: 'image/png' })]));
await assert.rejects(verifyLocalSfxFiles(pack, []));
const calls: File[] = [];
const ingest = async (value: File) => { calls.push(value); };
await assert.rejects(importLocalSfxPack(pack, [file], false, () => true, ingest));
await assert.rejects(importLocalSfxPack(pack, [file], true, () => false, ingest));
await assert.rejects(importLocalSfxPack(pack, [new File(['wrong'], filename)], true, () => true, ingest));
assert.equal(calls.length, 0, 'no callback on invalid files, rights confirmation, or ingest setting');
assert.deepEqual(await importLocalSfxPack(pack, [file], true, () => true, ingest), { imported: 1, complete: true });
assert.deepEqual(calls, [file]);
assert.deepEqual(await importLocalSfxPack(pack, [file], true, () => true, async () => { throw Error('failed'); }), { imported: 0, complete: false });
console.log('sfxCatalog.verify: CC0 source metadata, strict local index, SHA-256 and rights-gated mocked ingest');
