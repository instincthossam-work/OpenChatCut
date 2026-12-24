import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { TimelineEditModesView } from './TimelineEditModes';
import type { EditMode } from './timelineUtil';
import EN from '../../i18n/dict/en/timeline';
import AR from '../../i18n/dict/ar/timeline';

const modes: EditMode[] = ['selection', 'trim', 'slip', 'rate-stretch', 'blade', 'pen'];
const labels = {
  en: ['Select', 'Ripple trim', 'Slip', 'Rate stretch', 'Blade', 'Pen'],
  ar: ['تحديد', 'تقليم تموّجي', 'انزلاق', 'تمديد السرعة', 'شفرة', 'قلم'],
};
for (const [locale, dict] of [['en', EN], ['ar', AR]] as const) {
  for (const [index, mode] of modes.entries()) {
    const html = renderToStaticMarkup(<TimelineEditModesView
      mode={mode}
      onChange={() => undefined}
      translate={(key) => dict[key] ?? key}
    />);
    const active = [...html.matchAll(/<button[^>]*aria-label="([^"]+)"[^>]*aria-pressed="true"/g)];
    assert.equal(active.length, 1, `${locale}/${mode}: one active mode`);
    assert.equal(active[0]?.[1], labels[locale][index]);
    assert.equal([...html.matchAll(/aria-pressed="false"/g)].length, 5);
    assert.match(html, new RegExp(`role="status"[^>]*><span[^>]*>${labels[locale][index]}</span>`));
    assert.equal([...html.matchAll(/aria-description=/g)].length, 6);
  }
}
console.log('TimelineEditModes.verify: all six modes have one pressed button and localized status in English and Arabic');
