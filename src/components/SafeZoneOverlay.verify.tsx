import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { SafeZoneOverlay } from './SafeZoneOverlay';
import { PLATFORM_PRESETS, platformPresetById } from '../export/platformPresets';

// Generic: 5%/10% frames only, no platform danger bands.
const markup = renderToStaticMarkup(<SafeZoneOverlay />);
assert.match(markup, /aria-hidden="true"/);
assert.equal((markup.match(/border:0\.5px dashed/g) ?? []).length, 2);
assert.match(markup, /inset:5%/);
assert.match(markup, /inset:10%/);
assert.doesNotMatch(markup, /data-safezone-band/);

// Platform danger zones: exact percentages, hard-coded from the catalog on
// purpose — breaking a safeArea fraction in platformPresets.ts (or the
// overlay's percent math) must fail here, not silently re-derive itself.
const EXPECTED: Record<string, { bottom: string; right: string; brand: string }> = {
  'youtube-shorts': { bottom: '18%', right: '12%', brand: 'YouTube Shorts' },
  'instagram-reels': { bottom: '22%', right: '14%', brand: 'Instagram Reels' },
  tiktok: { bottom: '20%', right: '14%', brand: 'TikTok' },
  'facebook-reels': { bottom: '20%', right: '12%', brand: 'Facebook Reels' },
  'whatsapp-status': { bottom: '12%', right: '4%', brand: 'WhatsApp Status' },
  linkedin: { bottom: '16%', right: '6%', brand: 'LinkedIn' },
  'snapchat-spotlight': { bottom: '18%', right: '12%', brand: 'Snapchat Spotlight' },
  'x-video': { bottom: '22%', right: '14%', brand: 'X (Twitter)' },
  threads: { bottom: '16%', right: '6%', brand: 'Threads' },
  kwai: { bottom: '20%', right: '14%', brand: 'Kwai' },
  pinterest: { bottom: '41%', right: '18%', brand: 'Pinterest' },
  telegram: { bottom: '8%', right: '4%', brand: 'Telegram' },
  likee: { bottom: '20%', right: '14%', brand: 'Likee' },
  'facebook-feed': { bottom: '8%', right: '4%', brand: 'Facebook' },
  youtube: { bottom: '8%', right: '4%', brand: 'YouTube' },
};
assert.equal(PLATFORM_PRESETS.length, 15);
for (const preset of PLATFORM_PRESETS) {
  const expected = EXPECTED[preset.id];
  assert.ok(expected, `no expected safe-area entry for ${preset.id}`);
  // Catalog fractions themselves must still match the pinned percentages.
  assert.equal(`${Number((preset.safeArea.bottom * 100).toFixed(2))}%`, expected.bottom, `${preset.id} bottom fraction`);
  assert.equal(`${Number((preset.safeArea.right * 100).toFixed(2))}%`, expected.right, `${preset.id} right fraction`);

  const html = renderToStaticMarkup(<SafeZoneOverlay platform={preset} />);
  assert.match(html, new RegExp(`data-safezone-band="bottom"[^>]*height:${expected.bottom}`), `${preset.id} bottom band`);
  assert.match(html, new RegExp(`data-safezone-band="right"[^>]*width:${expected.right}`), `${preset.id} right band`);
  assert.ok(html.includes(expected.brand), `${preset.id} label names the platform`);
  // Generic frames stay as the base under the platform bands.
  assert.match(html, /inset:5%/);
  assert.match(html, /inset:10%/);
  // Danger shading comes from the skin token, never a hard-coded hex.
  assert.ok(html.includes('var(--cc-danger)'), `${preset.id} uses theme.danger`);
  assert.doesNotMatch(html, /#e5484d/i);
}
assert.equal(platformPresetById('not-a-platform'), null);

// PreviewPanel wiring: catalog-driven selector, persisted choice sanitized
// back to generic, overlay receives the selected preset.
const panel = readFileSync(new URL('./PreviewPanel.tsx', import.meta.url), 'utf8');
assert.match(panel, /import \{ PLATFORM_PRESETS, platformPresetById \} from '\.\.\/export\/platformPresets'/);
assert.match(panel, /PLATFORM_PRESETS\.map/);
// Persisted choice lives in the shared platformSelection module (same key
// the preview always used, now also driving the export preset picker); the
// panel must go through it, never hard-code the key itself.
const selection = readFileSync(new URL('../export/platformSelection.ts', import.meta.url), 'utf8');
assert.match(selection, /cc\.safeZonePlatform\.v1/);
assert.match(panel, /loadPlatformSelection/);
assert.match(panel, /savePlatformSelection\(next\)/);
assert.doesNotMatch(panel, /cc\.safeZonePlatform\.v1/);
assert.match(panel, /<SafeZoneOverlay platform=\{safePlatform\} \/>/);

console.log('SafeZoneOverlay.verify: generic frames + 15 platform caption danger zones passed');
