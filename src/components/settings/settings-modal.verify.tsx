import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { SettingsModal, settingsTabTarget } from './SettingsModal';

const controls = ['first', 'middle', 'last'];
assert.equal(settingsTabTarget(controls, 'last', false), 'first');
assert.equal(settingsTabTarget(controls, 'first', true), 'last');
assert.equal(settingsTabTarget(controls, 'middle', true), undefined);
assert.equal(settingsTabTarget(controls, 'middle', false), undefined);
assert.equal(settingsTabTarget(controls, 'first', false), undefined);
assert.equal(settingsTabTarget(controls, 'last', true), undefined);
assert.equal(settingsTabTarget([], null, false), undefined);
assert.equal(settingsTabTarget(['only'], 'only', false), 'only');
assert.equal(settingsTabTarget(['only'], 'only', true), 'only');

for (const label of ['Settings · API Keys', 'الإعدادات · مفاتيح API']) {
  const markup = renderToStaticMarkup(
    <SettingsModal title={label} style={{}} onRequestClose={() => {}}>
      <button data-settings-initial-focus>Close</button>
    </SettingsModal>,
  );
  assert.ok(markup.startsWith('<dialog '), 'native modal, not only a visual overlay');
  assert.ok(markup.includes(`aria-label="${label}"`));
  assert.ok(markup.includes('aria-modal="true"'));
  assert.ok(markup.includes('data-settings-initial-focus'));
}

const modal = readFileSync(new URL('./SettingsModal.tsx', import.meta.url), 'utf8');
const settings = readFileSync(new URL('./SettingsDialog.tsx', import.meta.url), 'utf8');
assert.match(modal, /dialog\.showModal\(\)/, 'inert native top layer');
assert.match(modal, /onCancel=\{\(event\) => \{ event\.preventDefault\(\); onRequestClose\(\); \}\}/);
assert.match(modal, /event\.key === 'Escape' && event\.repeat/);
assert.match(modal, /opener\?\.isConnected/);
assert.match(settings, /<SettingsModal title=\{t\('设置 · API 密钥'\)\} style=\{overlay\} onRequestClose=\{requestClose\}>/);
assert.match(settings, /const \{ requestClose, warn \} = useCloseGuard\(dirty, onClose\)/);
assert.doesNotMatch(settings, /useEscape\(requestClose\)/, 'no duplicate global Escape handler');

console.log('settings-modal.verify: localized native modal, Tab boundary cases and close-guard wiring OK');
