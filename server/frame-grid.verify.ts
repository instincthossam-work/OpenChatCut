// Frame-grid label font: the shared resolver behind fontFile() at runtime
// and the server-preflight font-file check. A configured override that is
// not an existing file is silently ignored at runtime, so `invalid` here
// must mean exactly that, and `effective` must be the font actually used.
// Real temp files only; system candidates are injected so nothing depends
// on the host's installed fonts.
// npx tsx server/frame-grid.verify.ts
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  FONT_FILE_ENV,
  PIL_STAMP_SCRIPT,
  SYSTEM_FONT_CANDIDATES,
  pilStampFontCandidates,
  resolveFontFileEnv,
} from './frame-grid.ts';

const root = await mkdtemp(join(tmpdir(), 'openchatcut-frame-grid-verify-'));

try {
  const overrideFont = join(root, 'override.ttf');
  const systemFont = join(root, 'system.ttf');
  const secondSystemFont = join(root, 'second-system.ttf');
  const missingFont = join(root, 'missing.ttf');
  const fontDir = join(root, 'font-dir');
  await writeFile(overrideFont, 'not a real font, existence is what matters');
  await writeFile(systemFont, 'system');
  await writeFile(secondSystemFont, 'second system');
  await mkdir(fontDir, { recursive: true });

  const withSystem = { systemCandidates: [missingFont, systemFont, secondSystemFont] };
  const noSystem = { systemCandidates: [missingFont] };

  // --- unset / blank: first existing system candidate wins -----------------
  const unset = resolveFontFileEnv({}, withSystem);
  assert.equal(unset.state, 'unset', 'missing env is unset');
  assert.equal(unset.effective, systemFont, 'first existing system candidate is effective');
  assert.equal(unset.source, 'system');
  assert.equal(unset.requested, undefined, 'unset carries no requested value');

  for (const blank of ['', '   ', '\t\n']) {
    const resolved = resolveFontFileEnv({ [FONT_FILE_ENV]: blank }, withSystem);
    assert.equal(resolved.state, 'unset', `blank env ${JSON.stringify(blank)} counts as unset`);
    assert.equal(resolved.effective, systemFont, 'blank env falls to the system font');
  }

  const unsetNoFont = resolveFontFileEnv({}, noSystem);
  assert.equal(unsetNoFont.state, 'unset');
  assert.equal(unsetNoFont.effective, null, 'no override and no system font: effective null');
  assert.equal(unsetNoFont.source, null);

  const unsetEmptyCandidates = resolveFontFileEnv({}, { systemCandidates: [] });
  assert.equal(unsetEmptyCandidates.effective, null, 'empty candidate list: effective null');

  // --- valid override beats the system candidates ---------------------------
  const valid = resolveFontFileEnv({ [FONT_FILE_ENV]: overrideFont }, withSystem);
  assert.equal(valid.state, 'valid', 'existing file override is valid');
  assert.equal(valid.effective, overrideFont, 'valid override is the effective font');
  assert.equal(valid.source, 'override');

  const validNoSystem = resolveFontFileEnv({ [FONT_FILE_ENV]: overrideFont }, noSystem);
  assert.equal(validNoSystem.state, 'valid', 'valid override needs no system font');
  assert.equal(validNoSystem.effective, overrideFont);

  // --- invalid override: silently ignored, system font takes over -----------
  const invalid = resolveFontFileEnv({ [FONT_FILE_ENV]: missingFont }, withSystem);
  assert.equal(invalid.state, 'invalid', 'nonexistent override path is invalid');
  assert.equal(invalid.requested, missingFont, 'invalid carries the raw requested value');
  assert.equal(invalid.effective, systemFont, 'invalid override falls through to system font');
  assert.equal(invalid.source, 'system');

  const invalidNoFont = resolveFontFileEnv({ [FONT_FILE_ENV]: missingFont }, noSystem);
  assert.equal(invalidNoFont.state, 'invalid');
  assert.equal(invalidNoFont.effective, null, 'invalid override and no system font: null');
  assert.equal(invalidNoFont.source, null);

  const directory = resolveFontFileEnv({ [FONT_FILE_ENV]: fontDir }, withSystem);
  assert.equal(directory.state, 'invalid', 'a directory is not a font file');
  assert.equal(directory.effective, systemFont, 'directory override falls through to system');

  // No trimming (historical behaviour): a padded real path never matched a
  // file and was silently ignored, so it must still report invalid.
  const padded = resolveFontFileEnv({ [FONT_FILE_ENV]: ` ${overrideFont} ` }, withSystem);
  assert.equal(padded.state, 'invalid', 'padded override path is invalid (no trim)');
  assert.equal(padded.effective, systemFont, 'padded override falls through to system');

  // --- default candidate order ----------------------------------------------
  // Historical order preserved (a machine with DejaVu keeps resolving it);
  // the Noto pair is appended for the fonts-noto-core-only Docker image,
  // Arabic before the general face.
  const indexOf = (path: string): number => {
    const index = SYSTEM_FONT_CANDIDATES.indexOf(path);
    assert.ok(index >= 0, `candidate present: ${path}`);
    return index;
  };
  assert.ok(
    indexOf('/System/Library/Fonts/Supplemental/Arial Unicode.ttf')
      < indexOf('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'),
    'macOS candidates still come before Linux ones',
  );
  assert.ok(
    indexOf('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf')
      < indexOf('/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf'),
    'DejaVu still before Liberation',
  );
  assert.ok(
    indexOf('/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf')
      < indexOf('/usr/share/fonts/truetype/noto/NotoSansArabic-Regular.ttf'),
    'Noto appended after the historical Linux candidates',
  );
  assert.ok(
    indexOf('/usr/share/fonts/truetype/noto/NotoSansArabic-Regular.ttf')
      < indexOf('/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf'),
    'Noto Arabic before general Noto Sans',
  );

  // --- PIL stamp candidates ---------------------------------------------------
  // The PIL backend must honour the same resolution as drawtext: a valid
  // override first, then every system candidate (incl. Liberation/Noto,
  // which the old hardcoded PIL list lacked), duplicates dropped.
  assert.deepEqual(
    pilStampFontCandidates({ [FONT_FILE_ENV]: overrideFont }, withSystem),
    [overrideFont, missingFont, systemFont, secondSystemFont],
    'valid override leads the PIL candidates, system list follows in order',
  );
  assert.deepEqual(
    pilStampFontCandidates({}, withSystem),
    [systemFont, missingFont, secondSystemFont],
    'unset: effective system font first, rest of the list kept as fallback',
  );
  assert.deepEqual(
    pilStampFontCandidates({ [FONT_FILE_ENV]: missingFont }, withSystem),
    [systemFont, missingFont, secondSystemFont],
    'invalid override never reaches PIL; system resolution leads',
  );
  assert.deepEqual(
    pilStampFontCandidates({}, noSystem),
    [missingFont],
    'no resolvable font: raw candidates still offered to Pillow',
  );
  assert.deepEqual(
    pilStampFontCandidates({ [FONT_FILE_ENV]: systemFont }, withSystem),
    [systemFont, missingFont, secondSystemFont],
    'override equal to a system candidate is not duplicated',
  );
  const defaultPil = pilStampFontCandidates({});
  for (const candidate of SYSTEM_FONT_CANDIDATES) {
    assert.ok(defaultPil.includes(candidate), `PIL candidates include ${candidate}`);
  }
  assert.ok(
    PIL_STAMP_SCRIPT.includes('json.loads(sys.argv[4])'),
    'PIL script reads candidates from argv, not a hardcoded list',
  );
  assert.ok(
    !PIL_STAMP_SCRIPT.includes('DejaVuSans.ttf'),
    'PIL script carries no hardcoded font paths',
  );

  console.log('frame-grid.verify: all checks passed ✓');
} finally {
  await rm(root, { recursive: true, force: true });
}
