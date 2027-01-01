import assert from 'node:assert/strict';
import { AR } from './dict/ar';
import { countPhrase, countedKeys, tCount } from './count';
import { setLocale } from './locale';

const clips = { zero: 'لا مقاطع', one: 'مقطع', two: 'مقطعان', few: 'مقاطع', many: 'مقطعًا', other: 'مقطع' };

// Every category, with the number only where Arabic reads it.
assert.equal(countPhrase(0, clips, 'ar'), 'لا مقاطع');
assert.equal(countPhrase(1, clips, 'ar'), 'مقطع');
assert.equal(countPhrase(2, clips, 'ar'), 'مقطعان');
assert.equal(countPhrase(3, clips, 'ar'), '3 مقاطع');
assert.equal(countPhrase(10, clips, 'ar'), '10 مقاطع');
assert.equal(countPhrase(11, clips, 'ar'), '11 مقطعًا');
assert.equal(countPhrase(99, clips, 'ar'), '99 مقطعًا');
assert.equal(countPhrase(100, clips, 'ar'), '100 مقطع');

// A form that carries its own wording is not prefixed again.
const selected = { zero: 'لم يُحدَّد أي مقطع', one: 'حُدّد مقطع واحد', two: 'حُدّد مقطعان', few: 'حُدّد {n} مقاطع', many: 'حُدّد {n} مقطعًا', other: 'حُدّد {n} مقطع' };
assert.equal(countPhrase(0, selected, 'ar'), 'لم يُحدَّد أي مقطع');
assert.equal(countPhrase(3, selected, 'ar'), 'حُدّد 3 مقاطع');
assert.equal(countPhrase(40, selected, 'ar'), 'حُدّد 40 مقطعًا');


// The {count} spelling of the placeholder is filled the same way.
const messages = { one: 'رسالة مصدر واحدة', two: 'رسالتا مصدر', few: '{count} رسائل مصدر', many: '{count} رسالة مصدر', other: '{count} رسالة مصدر' };
assert.equal(countPhrase(3, messages, 'ar'), '3 رسائل مصدر');
assert.equal(countPhrase(12, messages, 'ar'), '12 رسالة مصدر');

// The locale picks the category, not the wording: an English category table
// selects 'one' for 1 and 'other' for 3, and the form is filled the same way.
assert.equal(countPhrase(1, clips, 'en'), 'مقطع');
assert.equal(countPhrase(3, clips, 'en'), '3 مقطع');

// Every counted key must exist in the Arabic dictionary, or the forms are dead.
for (const key of countedKeys()) {
  assert.ok(key in AR, `Arabic dictionary is missing the counted key: ${key}`);
}

// The second batch: media, export and studio counts that used to print one
// dictionary form for every number. tCount is what the components call.
setLocale('ar');
const batch: Array<[string, Record<number, string>]> = [
  ['已跳过 {n} 个不支持的文件。', { 1: 'تُخطّي ملف واحد غير مدعوم.', 2: 'تُخطّي ملفان غير مدعومين.', 3: 'تُخطّي 3 ملفات غير مدعومة.', 11: 'تُخطّي 11 ملفًا غير مدعوم.' }],
  ['有 {n} 个素材无法解码，已跳过', { 1: 'تعذّر فك ترميز أصل واحد وتُخطّي.', 2: 'تعذّر فك ترميز أصلين وتُخطّيا.', 3: 'تعذّر فك ترميز 3 أصول وتُخطّيت.' }],
  ['已从文件夹按文件名重链 {n} 个素材', { 1: 'أُعيد ربط أصل واحد من المجلد بالاسم.', 2: 'أُعيد ربط أصلين من المجلد بالاسم.', 3: 'أُعيد ربط 3 أصول من المجلد بالاسم.' }],
  ['语义结果 {n} 个', { 1: 'نتيجة دلالية واحدة', 2: 'نتيجتان دلاليتان', 3: '3 نتائج دلالية', 11: '11 نتيجة دلالية' }],
  ['已用 {n} 次', { 1: 'استُخدم مرة واحدة', 2: 'استُخدم مرتين', 3: 'استُخدم 3 مرات' }],
  ['{n} 个透明 MOV 文件', { 1: 'ملف MOV شفاف واحد', 2: 'ملفا MOV شفافان', 3: '3 ملفات MOV شفافة' }],
  ['{n} 个有效跟踪点', { 1: 'نقطة تتبع صالحة واحدة', 2: 'نقطتا تتبع صالحتان', 3: '3 نقاط تتبع صالحة' }],
  ['已选 {n} 个场景', { 1: 'حُدّد مشهد واحد', 2: 'حُدّد مشهدان', 3: 'حُدّدت 3 مشاهد' }],
  ['已顺手清掉 {n} 份孤儿工程文档(测试残留)', { 1: 'نُظّف مستند مشروع يتيم واحد (بقايا اختبار)', 2: 'نُظّف مستندَا مشروع يتيمان (بقايا اختبار)', 3: 'نُظّفت 3 مستندات مشاريع يتيمة (بقايا اختبار)' }],
  ['{n} 个动态图层', { 1: 'طبقة متحركة واحدة', 2: 'طبقتان متحركتان', 3: '3 طبقات متحركة' }],
];
for (const [key, expected] of batch) {
  for (const [count, phrase] of Object.entries(expected)) {
    assert.equal(tCount(key, Number(count)), phrase, `${key} at ${count}`);
  }
}

// Third batch: timeline, transcript and media notices. Same rule - the count
// picks the Arabic form, and the dual is never a number in front of a plural.
const third: Array<[string, Record<number, string>]> = [
  ['删除（{n}）', { 1: 'حذف المقطع', 2: 'حذف المقطعين', 3: 'حذف 3 مقاطع', 11: 'حذف 11 مقطعًا' }],
  ['波纹删除（{n}）', { 1: 'حذف مموّج لمقطع واحد', 2: 'حذف مموّج لمقطعين', 3: 'حذف مموّج لـ 3 مقاطع' }],
  ['添加到 AI 对话框（{n}）', { 1: 'إضافة أصل واحد إلى محادثة الذكاء الاصطناعي', 2: 'إضافة أصلين إلى محادثة الذكاء الاصطناعي', 3: 'إضافة 3 أصول إلى محادثة الذكاء الاصطناعي' }],
  ['已应用效果（{n}）', { 1: 'طُبّق تأثير واحد', 2: 'طُبّق تأثيران', 3: 'طُبّقت 3 تأثيرات' }],
  ['特效×{n}', { 1: 'مؤثر واحد', 2: 'مؤثران', 3: '3 مؤثرات' }],
  [' · {n} 词', { 1: ' · كلمة واحدة', 2: ' · كلمتان', 3: ' · 3 كلمات' }],
  ['包含疑似背景音乐（已跳过 {n} 段）', { 1: 'يتضمن موسيقى خلفية محتملة (تُخطّيت فقرة واحدة)', 3: 'يتضمن موسيقى خلفية محتملة (تُخطّيت 3 فقرات)' }],
  ['文件夹导入不完整：仅检查前 {n} 个文件。', { 1: 'استيراد المجلد غير مكتمل: فُحص ملف واحد فقط.', 2: 'استيراد المجلد غير مكتمل: فُحص ملفان فقط.', 3: 'استيراد المجلد غير مكتمل: فُحصت أول 3 ملفات فقط.' }],
  ['有 {n} 个素材丢失或无法加载。选择文件夹搜索，或从行内重新链接。', { 1: 'أصل واحد مفقود أو تعذّر تحميله. اختر مجلدًا للبحث، أو أعد الربط من الصف.', 2: 'أصلان مفقودان أو تعذّر تحميلهما. اختر مجلدًا للبحث، أو أعد الربط من الصف.', 3: '3 أصول مفقودة أو تعذّر تحميلها. اختر مجلدًا للبحث، أو أعد الربط من الصف.' }],
];
for (const [key, expected] of third) {
  for (const [count, phrase] of Object.entries(expected)) {
    assert.equal(tCount(key, Number(count)), phrase, `${key} at ${count}`);
  }
}

// Fourth batch: export, settings, chat and studio counts.
const fourth: Array<[string, Record<number, string>]> = [
  ['已导入 {n} 个草稿到草稿库', { 1: 'استُوردت مسودة واحدة إلى مكتبة المسودات', 2: 'استُوردت مسودتان إلى مكتبة المسودات', 3: 'استُوردت 3 مسودات إلى مكتبة المسودات' }],
  ['已将自动校色应用到 {n} 个片段', { 1: 'طُبّق التصحيح اللوني التلقائي على مقطع واحد', 2: 'طُبّق التصحيح اللوني التلقائي على مقطعين', 3: 'طُبّق التصحيح اللوني التلقائي على 3 مقاطع' }],
  ['已连续执行 {n} 轮工具，先停一下确认方向。', { 1: 'نُفّذت جولة أدوات واحدة على التوالي. توقّف قليلًا لتأكيد الاتجاه.', 2: 'نُفّذت جولتا أدوات على التوالي. توقّف قليلًا لتأكيد الاتجاه.', 3: 'نُفّذت 3 جولات أدوات على التوالي. توقّف قليلًا لتأكيد الاتجاه.' }],
  ['相关文本 {n} 处', { 1: 'موضع نصي واحد', 2: 'موضعان نصيان', 3: '3 مواضع نصية' }],
  ['文件夹导入不完整：已跳过超出 {n} 层的内容。', { 1: 'استيراد المجلد غير مكتمل: تُخطّي المحتوى الأعمق من طبقة واحدة.', 2: 'استيراد المجلد غير مكتمل: تُخطّي المحتوى الأعمق من طبقتين.', 3: 'استيراد المجلد غير مكتمل: تُخطّي المحتوى الأعمق من 3 طبقات.' }],
  ['对 {n} 个片段按时间码、采集时钟或音频依次对齐', { 1: 'محاذاة مقطع واحد بالترتيب حسب التايم كود أو ساعة التصوير أو الصوت', 2: 'محاذاة مقطعين بالترتيب حسب التايم كود أو ساعة التصوير أو الصوت', 3: 'محاذاة 3 مقاطع بالترتيب حسب التايم كود أو ساعة التصوير أو الصوت' }],
  ['{n} 秒', { 1: 'ثانية واحدة', 2: 'ثانيتان', 3: '3 ثوانٍ', 11: '11 ثانية' }],
  ['{n} 线程', { 1: 'خيط واحد', 2: 'خيطان', 3: '3 خيوط' }],
  ['已保存到资源库({n} 条内容)，可在对应分类直接使用', { 1: 'حُفظ في المكتبة (عنصر واحد)، ويمكن استخدامه من تصنيفه.', 2: 'حُفظ في المكتبة (عنصران)، ويمكن استخدامهما من تصنيفهما.', 3: 'حُفظت 3 عناصر في المكتبة، ويمكن استخدامها من تصنيفاتها.' }],
];
for (const [key, expected] of fourth) {
  for (const [count, phrase] of Object.entries(expected)) {
    assert.equal(tCount(key, Number(count)), phrase, `${key} at ${count}`);
  }
}

// Fifth batch: the transcript panel's notices and the sound browser's hint.
const fifth: Array<[string, Record<number, string>]> = [
  [' · {n}词', { 1: ' · كلمة واحدة', 2: ' · كلمتان', 3: ' · 3 كلمات' }],
  [' · 去填充词 {n}', { 1: ' · حُذفت كلمة حشو واحدة', 2: ' · حُذفت كلمتا حشو', 3: ' · حُذفت 3 كلمات حشو' }],
  ['列出全部 {n} 段正文（默认只看当前段，避免列表过长）', { 1: 'عرض النص الكامل لفقرة واحدة (افتراضيًا تُعرض الفقرة الحالية فقط لتجنّب قائمة طويلة)', 2: 'عرض النص الكامل لفقرتين (افتراضيًا تُعرض الفقرة الحالية فقط لتجنّب قائمة طويلة)' }],
  ['字幕显示（画面有 {n} 个文字素材，无字幕轨数据；关闭会一并隐藏）', { 1: 'عرض الترجمة (يوجد عنصر نصي واحد على الشاشة بلا بيانات مسار ترجمة؛ الإيقاف يخفيه أيضًا)', 2: 'عرض الترجمة (يوجد عنصران نصيان على الشاشة بلا بيانات مسار ترجمة؛ الإيقاف يخفيهما أيضًا)', 3: 'عرض الترجمة (توجد 3 عناصر نصية على الشاشة بلا بيانات مسار ترجمة؛ الإيقاف يخفيها أيضًا)' }],
  ['单击试听 · 双击/点 + 或拖到时间线音轨 · 共 {n} 个音效', { 1: 'انقر للاستماع · انقر نقرًا مزدوجًا أو زر + أو اسحب إلى مسار الصوت · مؤثر صوتي واحد', 3: 'انقر للاستماع · انقر نقرًا مزدوجًا أو زر + أو اسحب إلى مسار الصوت · 3 مؤثرات صوتية' }],
];
for (const [key, expected] of fifth) {
  for (const [count, phrase] of Object.entries(expected)) {
    assert.equal(tCount(key, Number(count)), phrase, `${key} at ${count}`);
  }
}

assert.equal(tCount('项操作', 1), 'عملية واحدة');
assert.equal(tCount('项操作', 2), 'عمليتان');
assert.equal(tCount('项操作', 5), '5 عمليات');
console.log(`count.verify: ${countedKeys().length} counted Arabic keys ok`);

// Sixth batch: the studio's SRT import and the plugin export sections.
const sixth: Array<[string, Record<number, string>]> = [
  ['将导入 {n} 条字幕', { 1: 'سيُستورد سطر ترجمة واحد', 2: 'سيُستورد سطرا ترجمة', 3: 'ستُستورد 3 أسطر ترجمة' }],
  ['已导入 {n} 条字幕到场景', { 1: 'استُورد سطر ترجمة واحد إلى المشاهد', 2: 'استُورد سطرا ترجمة إلى المشاهد', 3: 'استُوردت 3 أسطر ترجمة إلى المشاهد' }],
  ['已导入 {n} 条字幕并按其时间调整场景时长', { 1: 'استُورد سطر ترجمة واحد وضُبطت مدة المشاهد على توقيته', 3: 'استُوردت 3 أسطر ترجمة وضُبطت مدة المشاهد على توقيتها' }],
  ['已将背景填充应用到 {n} 个片段', { 1: 'طُبّقت تعبئة الخلفية على مقطع واحد', 2: 'طُبّقت تعبئة الخلفية على مقطعين', 3: 'طُبّقت تعبئة الخلفية على 3 مقاطع' }],
  ['总时长约 {n} 秒', { 1: 'المدة الإجمالية نحو ثانية واحدة', 2: 'المدة الإجمالية نحو ثانيتين', 3: 'المدة الإجمالية نحو 3 ثوانٍ' }],
  ['音频时长约 {n} 秒', { 1: 'مدة الصوت نحو ثانية واحدة', 2: 'مدة الصوت نحو ثانيتين' }],
  ['自定义特效 · {n}', { 1: 'مؤثرات مخصصة · مؤثر واحد', 2: 'مؤثرات مخصصة · مؤثران', 3: 'مؤثرات مخصصة · 3 مؤثرات' }],
  ['自定义 LUT · {n}', { 1: 'LUT مخصص · ملف واحد', 2: 'LUT مخصص · ملفان' }],
  ['自定义转场 · {n}', { 1: 'انتقالات مخصصة · انتقال واحد', 3: 'انتقالات مخصصة · 3 انتقالات' }],
  ['时间线缩放 · {n}', { 1: 'تكبير الخط الزمني · تأثير واحد', 3: 'تكبير الخط الزمني · 3 تأثيرات' }],
  ['时间线 MG · {n}', { 1: 'MG الخط الزمني · عنصر واحد', 2: 'MG الخط الزمني · عنصران', 3: 'MG الخط الزمني · 3 عناصر' }],
];
for (const [key, expected] of sixth) {
  for (const [count, phrase] of Object.entries(expected)) {
    assert.equal(tCount(key, Number(count)), phrase, `${key} at ${count}`);
  }
}
console.log(`count.verify: ${countedKeys().length} counted Arabic keys ok`);

// Seventh batch: counted phrases that also carry a name, a list, a size or a
// detail. The extra placeholders are filled after the count.
setLocale('ar');
assert.equal(
  tCount('已导入「{name}」;缺 {n} 个素材({list})', 2, { name: 'مشروع أ', list: 'a.mp4' }),
  'استُورد «مشروع أ»؛ أصلان مفقودان (a.mp4)',
);
assert.equal(
  tCount('已导入「{name}」;缺 {n} 个素材({list})', 5, { name: 'مشروع أ', list: 'a.mp4' }),
  'استُورد «مشروع أ»؛ 5 أصول مفقودة (a.mp4)',
);
assert.equal(
  tCount('已导出「{name}」(含 {n} 个素材)', 1, { name: 'مشروع أ' }),
  'صُدّر «مشروع أ» (بأصل واحد)',
);
assert.equal(
  tCount('已导出「{name}」(含 {n} 个素材)', 3, { name: 'مشروع أ' }),
  'صُدّر «مشروع أ» (3 أصول)',
);
assert.equal(
  tCount('已预览 {n} 个片段，{failed} 个分析失败', 4, { failed: '2' }),
  'عوينت 4 مقاطع، وفشل تحليل 2',
);
assert.equal(
  tCount('已重链 {n} 个素材；未找到匹配的文件：{list}', 3, { list: 'x.mov' }),
  'أُعيد ربط 3 أصول؛ لم تُعثر على ملفات مطابقة: x.mov',
);
assert.equal(
  tCount('本轮有 {n} 个工具调用失败，模型已据此作答：{details}', 2, { details: 'boom' }),
  'فشل استدعاءا أداة في هذه الجولة، وأجاب النموذج بناءً عليهما: boom',
);
assert.equal(tCount('已连接 {n}/{total}', 2, { total: '5' }), 'متصل: اثنان من 5');
assert.equal(tCount('已选 {n} 个 · {size}', 1, { size: '2 MB' }), 'حُدّد أصل واحد · 2 MB');

// Outside Arabic the dictionary string keeps its own wording; both the count
// and the extra placeholders are filled into it, never left as braces.
setLocale('en');
const english = tCount('已导出「{name}」(含 {n} 个素材)', 3, { name: 'Demo' });
assert.ok(!english.includes('{'), `placeholders left unfilled: ${english}`);
assert.ok(english.includes('Demo') && english.includes('3'), english);
// Eighth batch: bare counts and counts that share their sentence with a method,
// an alias or a total.
setLocale('ar');
assert.equal(tCount('{n} 个', 1), 'واحد');
assert.equal(tCount('{n} 个', 3), '3 عناصر');
assert.equal(tCount('{n} 个', 11), '11 عنصرًا');
assert.equal(tCount('{n} / {total} 个', 1, { total: 5 }), 'واحد من 5');
assert.equal(tCount('{n} / {total} 个', 4, { total: 9 }), '4 من 9');
assert.equal(
  tCount('多机位组 · {n} 机位 · {method}', 2, { method: 'audio' }),
  'مجموعة كاميرات متعددة · كاميرتان · audio',
);
assert.equal(
  tCount('多机位组 · {n} 机位 · {method}', 3, { method: 'timecode' }),
  'مجموعة كاميرات متعددة · 3 كاميرات · timecode',
);
assert.equal(tCount('转写 {alias}（{n} 段）', 1, { alias: 'A1' }), 'تفريغ A1 (مقطع واحد)');
assert.equal(tCount('转写 {alias}（{n} 段）', 5, { alias: 'A1' }), 'تفريغ A1 (5 مقاطع)');
// Ninth batch: counts inside longer sentences - an export that lists what is not
// ready, an export that reports its item count, and an image run that reports its
// count with the seconds it took.
assert.equal(
  tCount('已导出 {file}({n} 条内容)——可直接上传资源网站', 2, { file: 'pack.json' }),
  'صُدّر pack.json (عنصران) — جاهز للرفع إلى موقع الموارد',
);
assert.equal(
  tCount('已将 {n} 张图片加入媒体池（用时 {s} 秒）', 3, { s: '7' }),
  'أُضيفت 3 صور إلى مجموعة الوسائط (7 ثانية)',
);
assert.equal(
  tCount('已将 {n} 张图片加入媒体池（用时 {s} 秒）', 1, { s: '2' }),
  'أُضيفت صورة واحدة إلى مجموعة الوسائط (2 ثانية)',
);
const notReady = tCount('导出素材未就绪：{n} 个素材仍是未完成的上传占位（可能因磁盘满或断网上传失败），请删除或重新导入这些素材：{list}', 2, { list: 'a.mp4' });
assert.ok(notReady.includes('مادتان') && notReady.endsWith('a.mp4'), notReady);
// Tenth batch: the script-to-video result and the voice preview's word count.
assert.equal(
  tCount('已在新序列「{name}」中生成 {n} 个场景（{s} 秒）。', 2, { name: 'Demo', s: '12' }),
  'أُنشئ مشهدان (12 ثانية) في التسلسل الجديد «Demo».',
);
assert.equal(
  tCount('已在新序列「{name}」中生成 {n} 个场景（{s} 秒）。', 5, { name: 'Demo', s: '30' }),
  'أُنشئت 5 مشاهد (30 ثانية) في التسلسل الجديد «Demo».',
);
assert.equal(
  tCount('试听成功 · {voice} · {n} 个词时间戳', 1, { voice: 'ar-EG-SalmaNeural' }),
  'نجحت المعاينة · ar-EG-SalmaNeural · توقيت كلمة واحدة',
);
// Eleventh batch: the export's failed dynamic layers.
assert.equal(
  tCount('{n} 个动态图层渲染失败，XML 已保留占位', 2),
  'فشل رسم طبقتين ديناميكيتين، وبقي العنصر النائب في XML',
);
assert.equal(
  tCount('{n} 个动态图层渲染失败，XML 已保留占位', 5),
  'فشل رسم 5 طبقات ديناميكية، وبقيت العناصر النائبة في XML',
);
// Twelfth batch: the delete confirmation, whose Arabic wording varies with the
// number of assets while the number of those in use is a figure in the clause.
assert.equal(
  tCount('将删除 {count} 个素材，并从所有时间线移除其中 {used} 个素材对应的片段。', 1, { used: '1' }),
  'سيُحذف أصل واحد، وستُزال من كل الخطوط الزمنية المقاطع المرتبطة بـ1 منها.',
);
assert.equal(
  tCount('将删除 {count} 个素材，并从所有时间线移除其中 {used} 个素材对应的片段。', 2, { used: '2' }),
  'سيُحذف أصلان، وستُزال من كل الخطوط الزمنية المقاطع المرتبطة بـ2 منهما.',
);
assert.equal(
  tCount('将删除 {count} 个素材，并从所有时间线移除其中 {used} 个素材对应的片段。', 5, { used: '3' }),
  'ستُحذف 5 أصول، وستُزال من كل الخطوط الزمنية المقاطع المرتبطة بـ3 منها.',
);
// Thirteenth batch: the pause compression line, whose seconds ride along.
assert.equal(
  tCount('已压缩 {count} 处长停顿到 {sec}s（约省 {saved}s）', 1, { sec: '0.8', saved: '1.2' }),
  'ضُغطت وقفة طويلة واحدة إلى 0.8ث (بتوفير نحو 1.2ث)',
);
assert.equal(
  tCount('已压缩 {count} 处长停顿到 {sec}s（约省 {saved}s）', 4, { sec: '1.5', saved: '6.0' }),
  'ضُغطت 4 وقفات طويلة إلى 1.5ث (بتوفير نحو 6.0ث)',
);
console.log(`count.verify: ${countedKeys().length} counted Arabic keys ok (with extra placeholders)`);
