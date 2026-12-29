// New projects get a generated name shown on cards, in the editor title and as
// the default export filename: it must follow the UI language, not always be Chinese.
import assert from 'node:assert/strict';
import { randomProjectName } from './projectName';
import { randomProjectName as reexported } from './projectStore';

const CJK = /[\u3400-\u9fff]/;
const seeds = [0, 0.25, 0.5, 0.75, 0.999];

for (const locale of ['en', 'it', 'ru'] as const) {
  for (const seed of seeds) {
    const name = randomProjectName(locale, () => seed);
    assert.ok(!CJK.test(name), `${locale} project names must not be Chinese: ${name}`);
    assert.match(name, /^[A-Z][a-z]+ [A-Z][a-z]+$/, `${locale} project names are "Adjective Noun": ${name}`);
  }
}
for (const seed of seeds) {
  const name = randomProjectName('zh', () => seed);
  assert.ok(CJK.test(name) && name.length === 4, `zh keeps the four-character Chinese names: ${name}`);
}
for (const seed of seeds) {
  const name = randomProjectName('ar', () => seed);
  assert.ok(!CJK.test(name), `ar project names must not be Chinese: ${name}`);
  assert.match(name, /^[\u0600-\u06FF]+ [\u0600-\u06FF]+$/, `ar project names are Arabic "Noun Adjective": ${name}`);
}
assert.equal(reexported, randomProjectName, 'projectStore keeps exporting the generator');
assert.ok(randomProjectName('en').length > 0, 'the default random source still produces a name');

console.log('projectName.verify: generated project names follow the UI language');
