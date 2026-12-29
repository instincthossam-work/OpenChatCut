// Settings catalog strings (category/group/page titles, hints, notes, field
// labels/placeholders/options) render through t() at display time, including
// notes built by string concatenation — check-i18n only sees the fragments,
// so a concatenated note can miss the dictionaries entirely and show raw
// Chinese in the Arabic/English UI. Every catalog string with CJK must exist
// in EN + AR.
import assert from 'node:assert/strict';
import { SETTINGS_CATEGORIES } from './settingsSchema';
import { EN } from '../../i18n/dict/en';
import { AR } from '../../i18n/dict/ar';

const CJK = /[\u3400-\u9fff]/;
const keys = new Set<string>();
const add = (value: string | undefined) => {
  if (value && CJK.test(value)) keys.add(value);
};
for (const category of SETTINGS_CATEGORIES) {
  add(category.title);
  for (const group of category.groups) {
    add(group.title);
    add(group.hint);
    if (group.route) {
      add(group.route.label);
      add(group.route.placeholder);
      add(group.route.note);
      add(group.route.defaultLabel);
      for (const option of group.route.options ?? []) add(option.label);
    }
    for (const page of group.vendors) {
      add(page.title);
      add(page.note);
      add(page.noteAction?.label);
      for (const field of page.fields) {
        add(field.label);
        add(field.placeholder);
        add(field.note);
        add(field.defaultLabel);
        for (const option of field.options ?? []) add(option.label);
      }
    }
  }
}

for (const key of keys) {
  assert.ok(key in EN, `settings catalog missing EN translation: ${key}`);
  assert.ok(key in AR, `settings catalog missing AR translation: ${key}`);
  assert.ok(EN[key]!.trim().length > 0 && !CJK.test(EN[key]!), `EN not clean for: ${key}`);
  assert.ok(AR[key]!.trim().length > 0 && !CJK.test(AR[key]!), `AR not clean for: ${key}`);
}

console.log(`settingsCatalog.verify ok: ${keys.size} catalog strings translated EN+AR`);
