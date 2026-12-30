// Core-path end-to-end verify: import a generated media file -> edit timeline
// state -> save project -> reopen -> planExport + media materialization -> render -> ffprobe.
// Run with: npm run verify:core-path-e2e
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import type { TimelineState } from '../src/editor/types.ts';

// The runtime profile (project store, uploads, keystore) resolves when the
// server modules load, so the isolated data dir must be pinned BEFORE those
// imports. Setting HOME afterwards left this verify writing into the real
// profile store, where a previously deleted 'core-e2e' project id made
// setStoredEntry silently drop the save (deleted-project registry).
const workRoot = mkdtempSync(join(tmpdir(), 'occ-core-e2e-'));
process.env.OPENCHATCUT_DATA_DIR = join(workRoot, 'data');

const { seedKeystore } = await import('./keystore.ts');
const { ffmpegBin, ffprobeBin } = await import('./media-binaries.ts');
const { importAgentPaths } = await import('./local-path-import.ts');
const { canonicalCurrentUploadDirectory } = await import('./directory-watch-import.ts');
const { mediaReferenceManifestPath } = await import('./media-references.ts');
const { planExport } = await import('./plugins/export-plan.ts');
const { acceptExportSubmission } = await import('./plugins/export-submission.ts');
const { renderExportPlan, setUploadsDirProvider } = await import('./plugins/export-rendering.ts');
const { uploadDir: currentUploadDir } = await import('./media-dir.ts');
const { reduce } = await import('../src/editor/reduce.ts');
const { activeEditorState } = await import('../src/editor/projectTypes.ts');
const { docFromTimeline, migrateProjectDoc } = await import('../src/persist/projectStore.ts');

const run = promisify(execFile);
const previousHome = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE };
process.env.HOME = workRoot;
process.env.USERPROFILE = workRoot;
const cleanup = new Set<string>();

try {
  // 1. Generate a real 2s test clip (video + tone) with the bundled ffmpeg.
  const sourcePath = join(workRoot, 'core-e2e-source.mp4');
  await run(ffmpegBin(), [
    '-y', '-f', 'lavfi', '-i', 'testsrc2=size=320x180:rate=30:duration=2',
    '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', sourcePath,
  ]);

  // 2. Import it through the agent local-path import (core import path).
  seedKeystore({ AGENT_IMPORT_ROOTS: workRoot });
  const imported = await importAgentPaths({
    paths: [sourcePath], projectId: 'core-e2e', knownHashes: [],
  });
  assert.equal(imported.errors.length, 0, `import errors: ${JSON.stringify(imported.errors)}`);
  assert.equal(imported.imported.length, 1, 'exactly one file imported');
  const asset = imported.imported[0]!;
  assert.equal(asset.kind, 'video', 'mp4 lands as video');
  const uploadDir = await canonicalCurrentUploadDirectory();
  cleanup.add(mediaReferenceManifestPath(uploadDir, asset.storedName));

  // 3. Build + edit timeline state through the real reducer (add, then split).
  const empty: TimelineState = {
    fps: 30, width: 320, height: 180, selectedId: null,
    trackOrder: ['V1', 'A1'],
    tracks: { V1: { kind: 'video' }, A1: { kind: 'audio' } },
    items: [],
  };
  // Empty timeline export must refuse clearly, not render 1s of black.
  assert.throws(() => planExport({ state: empty }), /timeline is empty/);

  let state = reduce(empty, {
    type: 'add', startFrame: 0,
    item: {
      id: 'core-clip', track: 'V1', kind: 'video', name: asset.name,
      src: asset.src, durationInFrames: 60, width: 320, height: 180,
    },
  });
  state = reduce(state, { type: 'split', id: 'core-clip', atFrame: 30, newId: 'core-clip-b' });
  assert.equal(state.items.length, 2, 'split produced two clips');
  assert.equal(
    state.items.reduce((end, it) => Math.max(end, it.startFrame + it.durationInFrames), 0),
    60, 'edited timeline is still 60 frames (2s)',
  );

  // 4. Save the project to the server project store and reopen it.
  const doc = docFromTimeline(state, 'core-e2e');
  const { setStoredEntry, getStoredEntry } = await import('./plugins/project-store.ts');
  await setStoredEntry('project:core-e2e', doc);
  const stored = await getStoredEntry('project:core-e2e');
  assert.equal(stored.found, true, 'saved project is found on reopen');
  const reopened = migrateProjectDoc(stored.found ? stored.value : null);
  assert.ok(reopened, 'reopened project migrates to a valid ProjectDoc');
  const reopenedState = activeEditorState(reopened);
  assert.equal(reopenedState.items.length, 2, 'reopened timeline keeps both edited clips');
  assert.equal(reopenedState.items[0]?.src, asset.src, 'reopened clip keeps imported media src');

  // 5. Export through the real server path, no manual media copy:
  // acceptExportSubmission = planExport + materializeServerExportMedia
  // (export-media-plan preflight + export-reference-materialization symlink
  // exposure of the agent-import reference), then renderExportPlan renders
  // the materialized snapshot exactly like the export job routes do.
  setUploadsDirProvider(currentUploadDir);
  let exportedPath = '';
  const submission = await acceptExportSubmission({
    state: reopenedState,
    project: reopened,
    timelineId: reopened.activeTimelineId,
    codec: 'h264',
    name: 'core-e2e-export',
  });
  try {
    assert.equal(submission.plan.media.ext, 'mp4', 'planExport chose mp4');
    assert.equal(submission.plan.totalFrames, 60, 'planExport sees the edited 60-frame timeline');
    assert.ok(
      submission.materializedPaths.length > 0,
      'export-reference-materialization exposed the imported reference (no manual copy)',
    );
    const materializedSrc = submission.plan.state.items[0]?.src ?? '';
    assert.match(
      materializedSrc,
      /^\/media\/uploads\/export-references\//,
      `materialized snapshot rewrites clip src to the exposed reference (got ${materializedSrc})`,
    );
    exportedPath = join(workRoot, submission.plan.filename);
    await renderExportPlan(submission.plan, exportedPath, () => undefined);
    assert.ok((await stat(exportedPath)).size > 0, 'export produced a non-empty file');
  } finally {
    await submission.cleanup();
  }

  // 6. ffprobe-validate the export: codec, dimensions, duration.
  const { stdout } = await run(ffprobeBin(), [
    '-v', 'error', '-select_streams', 'v:0',
    '-show_entries', 'stream=codec_name,width,height',
    '-show_entries', 'format=duration', '-of', 'json', exportedPath,
  ]);
  const probe = JSON.parse(stdout) as {
    streams: Array<{ codec_name: string; width: number; height: number }>;
    format: { duration: string };
  };
  assert.equal(probe.streams[0]?.codec_name, 'h264', 'export is h264');
  assert.equal(probe.streams[0]?.width, 320, 'export width matches timeline');
  assert.equal(probe.streams[0]?.height, 180, 'export height matches timeline');
  const duration = Number(probe.format.duration);
  assert.ok(duration > 1.5 && duration < 2.6, `export duration ~2s (got ${duration})`);

  console.log(`core-path-e2e.verify: import -> edit -> save -> reopen -> export -> ffprobe passed (${duration.toFixed(2)}s h264 320x180)`);
} finally {
  for (const path of cleanup) await rm(path, { force: true }).catch(() => undefined);
  seedKeystore({ AGENT_IMPORT_ROOTS: '' });
  for (const [key, value] of Object.entries(previousHome)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  await rm(workRoot, { recursive: true, force: true }).catch(() => undefined);
}
