// agent-import-roots-env.verify.ts — AGENT_IMPORT_ROOTS parsing keeps the
// exact runtime semantics (comma/newline split, trim, drop blanks) and
// classification flags relative entries and filesystem roots before any
// filesystem probe.
//   npx tsx server/agent-import-roots-env.verify.ts
import assert from 'node:assert/strict';
import { sep } from 'node:path';
import {
  AGENT_IMPORT_ROOTS_ENV,
  agentImportRootShape,
  parseAgentImportRoots,
  resolveAgentImportRootsEnv,
} from './agent-import-roots-env.ts';
import { KEY_NAMES } from './keystore-names.ts';

assert.equal(AGENT_IMPORT_ROOTS_ENV, 'AGENT_IMPORT_ROOTS');
assert.ok((KEY_NAMES as readonly string[]).includes(AGENT_IMPORT_ROOTS_ENV),
  'env seed reaches the keystore via KEY_NAMES');

// --- parsing: identical to the old parseAuthorizedRoots --------------------
assert.deepEqual(parseAgentImportRoots(''), []);
assert.deepEqual(parseAgentImportRoots('  , \n , '), []);
assert.deepEqual(parseAgentImportRoots('/data/media'), ['/data/media']);
assert.deepEqual(
  parseAgentImportRoots(' /data/media , /srv/stock\n/data/media '),
  ['/data/media', '/srv/stock', '/data/media'],
  'trimmed, blanks dropped, duplicates kept (runtime semantics)',
);

// --- shape ------------------------------------------------------------------
assert.equal(agentImportRootShape('media/stock'), 'relative');
assert.equal(agentImportRootShape('./media'), 'relative');
assert.equal(agentImportRootShape('~/media'), 'relative',
  'no ~/ expansion at runtime — a literal relative entry');
assert.equal(agentImportRootShape(sep), 'filesystem-root');
assert.equal(agentImportRootShape(`${sep}data${sep}media`), 'absolute');
assert.equal(agentImportRootShape(`${sep}data${sep}media${sep}`), 'absolute',
  'trailing separator still absolute, not root');

// --- env resolution -----------------------------------------------------------
assert.deepEqual(resolveAgentImportRootsEnv({}),
  { state: 'unset', entries: [], duplicates: [] });
assert.equal(resolveAgentImportRootsEnv({ AGENT_IMPORT_ROOTS: '  ' }).state, 'blank');
assert.equal(resolveAgentImportRootsEnv({ AGENT_IMPORT_ROOTS: ',,' }).state, 'blank',
  'separators only = no entries = blank');
const configured = resolveAgentImportRootsEnv({
  AGENT_IMPORT_ROOTS: '/data/media,/srv/stock,/data/media',
});
assert.equal(configured.state, 'configured');
assert.deepEqual(configured.entries, ['/data/media', '/srv/stock', '/data/media']);
assert.deepEqual(configured.duplicates, ['/data/media']);

console.log('agent-import-roots-env.verify: all checks passed ✓');
