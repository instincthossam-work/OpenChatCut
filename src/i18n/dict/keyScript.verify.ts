// Dictionary keys are the Chinese originals: t('保存') looks up the Chinese text.
// A key in any other script still works for the language that carries it, but it
// breaks the convention in two ways — a new locale has to open on that foreign
// key, and check-i18n cannot see it, because that gate only looks for
// unregistered Chinese literals.
//
// StudioPanel.tsx shipped these that way: 32 at first, then 9 more when the
// motion-video work landed. They are not this check's problem to fix (that is a
// re-keying job), so they are baselined here: the list may only shrink. A new
// key in a non-Chinese script fails.
import assert from 'node:assert/strict';
import { AR } from './ar/index';
import { EN } from './en/index';

const CHINESE_KEY = /[\u3400-\u4dbf\u4e00-\u9fff]/;

/** Studio keys still keyed by their Arabic text. Remove a line when it is re-keyed. */
const BASELINE = new Set([
  'الاستوديو', 'صورة', 'فيديو', 'صوت', 'إظهار المدفوع', 'الموديلات', 'اشتراك', 'مجاني', 'مدفوع',
  'بريستات سينمائية', 'صِف ما تريد توليده', 'الوصف', 'جارٍ التوليد…', 'توليد',
  'تمت الإضافة إلى مجموعة الوسائط', 'بدأ التوليد، ستظهر النتيجة في مجموعة الوسائط',
  'لا يوجد مسار مجاني أو بالاشتراك لهذا النوع بعد', 'افتح الاستوديو من داخل المحرر لتوليد الفيديو والصوت',
  'موسيقى', 'بريستات تسويقية', 'مزامنة الشفاه: لا يوجد مزوّد مربوط بعد، ولن نصرف على Higgsfield',
  'اختر صورة من مجموعة الوسائط وسيُصنع منها فيديو بحركة كاميرا محليًا، من غير أي تكلفة', 'الصورة المصدر',
  'لا توجد صور في مجموعة الوسائط بعد — ولّد صورة أولًا أو استورد واحدة', 'حركة الكاميرا', 'اقتراب',
  'ابتعاد', 'تحريك لليسار', 'تحريك لليمين', 'أبعاد الفيديو', 'المدة بالثواني',
  'اختر صورة أو أكثر بالترتيب، وسيُصنع منها فيديو بحركة كاميرا وانتقالات ناعمة محليًا، من غير أي تكلفة',
  'صور المشاهد (بالترتيب)', '{n} مشهد مختار', 'الصوت المصاحب (اختياري)', 'بدون صوت',
  'سيُضبط الصوت على طول الفيديو (يُقص أو يُكمَّل بصمت)', 'مدة كل صورة بالثواني',
  'ترجمة المشهد {n} (اختياري)', 'ستُحرق الترجمة على الفيديو نفسه', 'أفهم ذلك / I understand',
]);



// A key in Arabic letters anywhere, and no Chinese in it. ({n} مشهد مختار is
// one of them: the placeholder comes first, so a prefix test would miss it.)
function foreignKeys(dict: Record<string, string>): string[] {
  return Object.keys(dict).filter((key) => /[\u0600-\u06FF]/.test(key) && !CHINESE_KEY.test(key));
}

const enForeign = foreignKeys(EN as Record<string, string>);
const arForeign = foreignKeys(AR as Record<string, string>);

const unexpected = enForeign.filter((key) => !BASELINE.has(key));
assert.deepEqual(unexpected, [], `new non-Chinese dictionary key(s): ${unexpected.join(', ')}`);

// The baseline may only shrink: report how many are left so a re-keying pass can
// see its progress, and fail if a baselined key is gone without the list shrinking.
const stale = [...BASELINE].filter((key) => !enForeign.includes(key));
assert.deepEqual(stale, [], `baseline entries no longer in the dictionary — drop them from BASELINE: ${stale.join(', ')}`);

assert.deepEqual(arForeign.sort(), enForeign.sort(), 'the same keys are keyed in Arabic in both dictionaries');

console.log(`keyScript.verify: ${enForeign.length} baselined non-Chinese keys, no new ones, ${Object.keys(EN).length} keys total`);
