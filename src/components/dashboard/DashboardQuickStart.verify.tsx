import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { ensureLocaleDict, setLocale } from '../../i18n/locale';
import { DashboardQuickStart, shouldShowDashboardQuickStart } from './DashboardQuickStart';

assert.equal(shouldShowDashboardQuickStart(0), true);
assert.equal(shouldShowDashboardQuickStart(1), true);
assert.equal(shouldShowDashboardQuickStart(2), false);

const render = (busy: boolean) => renderToStaticMarkup(
  <DashboardQuickStart onNew={() => undefined} onImport={() => undefined} busy={busy} />,
);
await ensureLocaleDict('en');
setLocale('en');
const english = render(false);
assert.match(english, /Start a video project/);
assert.match(english, /edit manually/);
assert.match(english, /New Project/);
assert.match(english, /Open saved project/);
assert.match(english, /<bdi>\(\.ccproj\)<\/bdi>/);
assert.match(english, /aria-labelledby="cc-dashboard-quickstart-title"/);
assert.match(english, /aria-hidden="true"/);
assert.equal((english.match(/<button type="button"/g) ?? []).length, 2);
assert.doesNotMatch(english, /disabled=""/);

await ensureLocaleDict('ar');
setLocale('ar');
const arabic = render(true);
assert.match(arabic, /ابدأ مشروع فيديو/);
assert.match(arabic, /مشروع جديد/);
assert.match(arabic, /افتح مشروعًا محفوظًا/);
assert.match(arabic, /class="cc-dashboard-secondary" disabled=""/);
assert.doesNotMatch(arabic, /Start a video project/);

console.log('DashboardQuickStart.verify: English/Arabic first-run guidance and disabled import state');
