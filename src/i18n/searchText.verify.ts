import assert from 'node:assert/strict';
import { foldArabic, matchesSearch, searchFold, collationLocale } from './searchText';

// The same word, spelled the four ways a keyboard produces it.
for (const spelling of ['أحمد', 'احمد', 'آحمد', 'إحمد', 'ٱحمد']) {
  assert.equal(searchFold(spelling), 'احمد', `alef variants fold together: ${spelling}`);
}

// Vowel marks and tatweel are written, not typed.
assert.equal(searchFold('مُحَمَّد'), 'محمد', 'harakat drop out');
assert.equal(searchFold('محـــمد'), 'محمد', 'tatweel drops out');

// The two letters Arabic speakers already treat as one when searching.
assert.equal(searchFold('مصطفى'), searchFold('مصطفي'), 'alef maqsura matches ya');
assert.equal(searchFold('مدرسة'), searchFold('مدرسه'), 'ta marbuta matches ha');

// Arabic-Indic and Eastern Arabic digits are the digits a phone keypad inserts.
assert.equal(searchFold('٣ ملفات'), '3ملفات', 'Arabic-Indic digits become ASCII');
assert.equal(searchFold('۳ فایل'), '3فایل', 'Eastern Arabic digits become ASCII');

// Punctuation and spacing never decide a match.
assert.equal(searchFold('تقرير-2026.mp4'), 'تقرير2026mp4');
assert.ok(matchesSearch('تقرير-2026.mp4', 'تقرير 2026'), 'a spaced query matches a hyphenated name');
assert.ok(matchesSearch('أحمد.png', 'احمد'), 'a plain-alef query matches a hamza name');
assert.ok(matchesSearch('IMG_4821.HEIC', 'img 4821'), 'a spaced query matches an underscored name');
assert.ok(matchesSearch('Москва.mp4', 'москва'), 'Cyrillic keeps its letters and loses its case');
assert.ok(matchesSearch('你好世界.mp4', '你好'), 'Chinese keeps matching itself');
assert.ok(matchesSearch('anything', ''), 'an empty query matches everything');
assert.ok(!matchesSearch('أحمد.png', 'محمود'), 'an unrelated query does not match');

// Folding is idempotent: a folded string folds to itself.
assert.equal(searchFold(searchFold('مُصْطَفَى ٣')), searchFold('مُصْطَفَى ٣'));

// The name sort follows the interface language instead of a fixed collation.
assert.equal(collationLocale('ar'), 'ar');
assert.equal(collationLocale('zh'), 'zh-CN');
assert.equal(collationLocale('en'), 'en');

console.log('searchText.verify: Arabic variants, marks, digits and separators all fold to one query');
