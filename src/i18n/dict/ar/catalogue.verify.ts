// A catalogue string is translated by rendering it through the dictionary, so a
// catalogue entry with no Arabic value shows the source language to the user.
// That is how the skills panel came to open with a Chinese card in an Arabic
// interface, and how the sound library still describes its effects in Chinese.
//
// This reads the catalogues directly: the skills metadata must be complete, and
// the sound library is held at the count it has today until the audio area is
// opened up for translation, so a new effect cannot arrive untranslated.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const dictDir = new URL('./', import.meta.url);
const root = new URL('../../../../', import.meta.url);
const ENTRY = /^\s*'((?:[^'\\]|\\.)+)':\s*'((?:[^'\\]|\\.)*)',?\s*$/;
const CJK = /[\u4e00-\u9fff]/;

const arabic = new Set<string>();
for (const name of readdirSync(dictDir)) {
  if (!name.endsWith('.ts') || /\.verify\.ts$/.test(name) || name === 'index.ts') continue;
  readFileSync(new URL(name, dictDir), 'utf8').split('\n').forEach((line) => {
    const match = ENTRY.exec(line);
    if (match) arabic.add(match[1] ?? '');
  });
}

function missing(file: string, pattern: RegExp): string[] {
  const out: string[] = [];
  readFileSync(new URL(file, root), 'utf8').split('\n').forEach((line, index) => {
    for (const match of line.matchAll(pattern)) {
      const text = match[1] ?? '';
      if (CJK.test(text) && !arabic.has(text)) out.push(`${file}:${index + 1} ${JSON.stringify(text.slice(0, 40))}`);
    }
  });
  return out;
}

const skills = missing('src/agent/skills/skills-catalog.ts', /summary: '((?:[^'\\]|\\.)+)'/g);
assert.deepEqual(skills, [], `Every skill summary needs an Arabic value:\n${skills.join('\n')}`);

// The sound library's descriptions are translated now (main shipped the Arabic
// names and descriptions). The count stays pinned at zero so a new effect cannot
// arrive untranslated.
const SOUND_MISSING = 0;
const sounds = missing('src/audio/soundLibrary.ts', /desc: '((?:[^'\\]|\\.)+)'/g);
assert.ok(
  sounds.length <= SOUND_MISSING,
  `The sound library has ${sounds.length} untranslated descriptions, up from ${SOUND_MISSING}:\n${sounds.slice(0, 5).join('\n')}`,
);

console.log(`catalogue.verify: skills complete, sound library at ${sounds.length}/${SOUND_MISSING} untranslated descriptions`);
