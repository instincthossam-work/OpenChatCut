import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { ensureLocaleDict, setLocale } from '../../i18n/locale';
import { DashboardQuickStart } from './DashboardQuickStart';

const render = (busy: boolean) => renderToStaticMarkup(
  <DashboardQuickStart onNew={() => undefined} onImport={() => undefined} busy={busy} />,
);
await ensureLocaleDict('en');
setLocale('en');
const english = render(false);
assert.match(english, /Start your first video/);
assert.match(english, /edit manually/);
assert.match(english, /New Project/);
assert.match(english, /Import Project/);
assert.match(english, /aria-labelledby="cc-dashboard-quickstart-title"/);
assert.match(english, /aria-hidden="true"/);
assert.equal((english.match(/<button type="button"/g) ?? []).length, 2);
assert.doesNotMatch(english, /disabled=""/);

await ensureLocaleDict('ar');
setLocale('ar');
const arabic = render(true);
assert.match(arabic, /ابدأ فيديوك الأول/);
assert.match(arabic, /مشروع جديد/);
assert.match(arabic, /استيراد مشروع/);
assert.match(arabic, /class="cc-dashboard-secondary" disabled=""/);
assert.doesNotMatch(arabic, /Start your first video/);

console.log('DashboardQuickStart.verify: English/Arabic first-run guidance and disabled import state');
