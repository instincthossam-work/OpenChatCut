// A toast carries whatever the action reported: a translated sentence, a file
// name, an error from the system. One fixed direction would lay half of them out
// wrongly, so the message follows its own first strong character.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('./AppToastHost.tsx', import.meta.url), 'utf8');

assert.match(
  source,
  /<span dir="auto" style=\{\{ flex: 1 \}\}>\{toast\.msg\}<\/span>/,
  'a toast message follows its own text',
);

console.log('appToastDirection.verify: a toast message follows its own text');
