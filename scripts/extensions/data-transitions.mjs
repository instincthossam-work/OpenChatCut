import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const vendorPath = path.resolve(__dirname, 'vendor/gl-transitions.json');
const vendorText = fs.readFileSync(vendorPath, 'utf8');
const rawData = JSON.parse(vendorText);

// Provenance of vendor/gl-transitions.json. It has the shape of the
// `gl-transitions.json` collection built by the upstream project, but the
// upstream commit / release it was taken from was not recorded when it was
// vendored, so it is stated as unknown rather than guessed. The file is pinned
// to LF (.gitattributes), so its sha256 is stable across checkouts.
export const GL_TRANSITIONS_SOURCE = {
  project: 'gl-transitions',
  repository: 'https://github.com/gl-transitions/gl-transitions',
  commit: null,
  vendoredOn: '2026-10-29',
  vendorFile: 'scripts/extensions/vendor/gl-transitions.json',
  copyright: 'Copyright (c) 2017-present gl-transitions contributors',
};

/** Facts about the vendored file itself, for LICENSES.md. */
export function glTransitionsProvenance() {
  const updated = rawData.map((t) => Date.parse(t.updatedAt)).filter(Number.isFinite);
  return {
    ...GL_TRANSITIONS_SOURCE,
    entries: rawData.length,
    sha256: crypto.createHash('sha256').update(vendorText, 'utf8').digest('hex'),
    latestUpdatedAt: updated.length ? new Date(Math.max(...updated)).toISOString().slice(0, 10) : 'unknown',
  };
}

// Permissive licenses allowed
const PERMISSIVE_LICENSES = new Set([
  'MIT',
  'BSD',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'BSD 2 Clause',
  'BSD 3 Clause',
  'Apache-2.0',
  'ISC',
  'Unlicense',
  'CC0-1.0',
]);

const ARABIC_TRANSITION_NAMES = {
  AdvancedMosaic: { name: 'موزاييك متقدم', desc: 'تفكك المشهد إلى كتل متداخلة ثم تتجمع وتتضح في المشهد التالي' },
  BlockDissolve: { name: 'تلاشي المربعات', desc: 'تلاشي تدريجي يتكون من مربعات رقمية ناعمة تتناغم مع الإيقاع' },
  BookFlip: { name: 'تقليب صفحات الكتاب', desc: 'محاكاة لتقليب صفحات مجلة أو كتاب فوتوغرافي أنيق' },
  Bounce: { name: 'ارتداد ديناميكي', desc: 'سقوط حر للمشهد الجديد مع ارتدادات مرنة واقعية قبل الثبات' },
  BowTieHorizontal: { name: 'ربطة عنق أفقية', desc: 'انقسام أفقي يتقاطع كربطة القوس الفاخرة' },
  BowTieVertical: { name: 'ربطة عنق رأسية', desc: 'انقسام رأسي على شكل فراشة أنيقة تكشف المشهد الجديد' },
  BowTieWithParameter: { name: 'ربطة عنق متغيرة', desc: 'انتقال فراشة مرن مع إمكانية ضبط زاوية التقاطع' },
  Box: { name: 'صندوق ثلاثي الأبعاد', desc: 'دوران مكعب هندسي ثلاثي الأبعاد يكشف المشهد القادم' },
  ButterflyWaveScrawler: { name: 'أمواج الفراشة المتموجة', desc: 'تموجات لونية انسيابية تحاكي رفرفة أجنحة الفراشات' },
  CircleCrop: { name: 'اقتطاع دائري', desc: 'دائرة تتسع تدريجياً من المركز لتكشف تفاصيل المشهد التالي' },
  ColourDistance: { name: 'تباعد لوني ذكي', desc: 'انتقال يعتمد على الفروق اللونية بين عناصر المشهدين' },
  CrazyParametricFun: { name: 'تموجات بارامترية', desc: 'أنماط هندسية معقدة ومتحركة تمنح الفيديو لمسة رقمية جريئة' },
  CrossZoom: { name: 'تقريب متقاطع سينمائي', desc: 'زووم سينمائي حركي قوي يربط المشهدين بسرعة وسلاسة' },
  DefocusBlur: { name: 'عزل بؤري سينمائي', desc: 'انتقال عبر إخراج العدسة من نطاق التركيز بأسلوب ناعم' },
  Directional: { name: 'انزلاق اتجاهي', desc: 'دفع المشهد باتجاه محدد بزاوية حركة مائلة منتظمة' },
  DirectionalScaled: { name: 'انزلاق متدرج الحجم', desc: 'حركة انزلاق متزامنة مع تصغير وتكبير نسبي للمشاهد' },
  DoomScreenTransition: { name: 'ذوبان ألعاب كلاسيكية', desc: 'ذوبان قطري ممتع مستوحى من ألعاب الأكشن التسعينية الكلاسيكية' },
  Dreamy: { name: 'انتقال حالم ساحر', desc: 'تموجات إشعاعية حالمة تذيب المشهد بنعومة وإحساس دافئ' },
  DreamyZoom: { name: 'زووم حالم دوار', desc: 'تكبير ناعم مصحوب بدوران هادئ للمشاهد العاطفية والموسيقية' },
  Drop_Zone_Flicker: { name: 'وميض منطقة الإسقاط', desc: 'تأثير إلكتروني متقطع مع ومضات ألوان سريعة وحيوية' },
  EdgeTransition: { name: 'انتقال الحواف المضيئة', desc: 'حواف حادة مضيئة تكتسح الإطار لتستبدل المشهد' },
  FilmBurn: { name: 'احتراق شريط الفيلم', desc: 'هالات ضوء برتقالية تحاكي احتراق الفيلم السينمائي القديم' },
  Fold: { name: 'طي الورق الهندسي', desc: 'طي المشهد من المنتصف كصفحة ورقية تكشف ما تحتها' },
  GlitchDisplace: { name: 'تشويش رقمي إزاحي', desc: 'خلل تقني سريع مع إزاحة قنوات الألوان الأفقية' },
  GlitchMemories: { name: 'تشويش الذكريات الرقمية', desc: 'خلل شاشة قديمة مع اهتزاز الخطوط وتداخل الإشارات' },
  GridFlip: { name: 'انقلاب الشبكة المتقطعة', desc: 'شبكة خلايا تدور عشوائياً كلوحات الإعلانات المتحركة' },
  HSVfade: { name: 'تلاشي طيفي ناعم', desc: 'تلاشي لوني متناغم يعتمد على التحول في فضاء الألوان الطبيعي' },
  HorizontalClose: { name: 'إغلاق أفقي مزدوج', desc: 'ستارة جانبية مزدوجة تغلق من الطرفين نحو المنتصف' },
  HorizontalOpen: { name: 'انفتاح أفقي من المركز', desc: 'ستارة أفقية تنفتح من المركز نحو الجانبين برقي' },
  InvertedPageCurl: { name: 'طي الورقة المعكوس', desc: 'انثناء زاوية الصفحة بشكل مقلوب ومتقن للمجلات' },
  LeftRight: { name: 'انزلاق جانبي متصل', desc: 'حركة مسح أفقية من اليسار إلى اليمين بنعومة وثبات' },
  LinearBlur: { name: 'تمويه خطي حركي', desc: 'تمويه موجه يماثل حركة الكاميرا السريعة بين اللقطات' },
  Mosaic: { name: 'فسيفساء رقمية متدرجة', desc: 'تجزئة المشهد إلى قطع فسيفسائية صغيرة تعيد ترتيب الصورة' },
  Overexposure: { name: 'إضاءة مفرطة خاطفة', desc: 'توهج ضوئي أبيض مشع يعيد تعريض اللقطة للانتقال السلس' },
  PolkaDotsCurtain: { name: 'ستارة نقاط البولكا', desc: 'دوائر نقطية متناسقة تتسع لتكشف المشهد القادم بتناسق جذاب' },
  PuzzleRight: { name: 'قطع أحجية متتابعة', desc: 'شرائح متتالية تنزلق من اليمين كقطع بازل مرتبة' },
  Radial: { name: 'مسح شعاعي دائري', desc: 'عقارب ساعة تدور لتمسح الكادر بحركة دائرية مستمرة' },
  Rectangle: { name: 'إطار مستطيل متسع', desc: 'مستطيل هندسي يتسع من الوسط حتى يملأ الشاشة' },
  RectangleCrop: { name: 'اقتطاع مستطيل حاد', desc: 'نافذة مستطيلة ذات أبعاد متناسقة تكشف المشهد الجديد' },
  Revolve_Left: { name: 'دوران محوري يساري', desc: 'دوران المشهد حول محور جانبي كالباب الدوار' },
  Rolls: { name: 'لفائف شريطية دوارة', desc: 'شرائط عمودية تلتف وتدور لتبديل محتوى الشاشة' },
  RotateScaleVanish: { name: 'دوران وتصغير متلاشي', desc: 'دوران المشهد مع تصغيره واختفائه في نقطة المركز' },
  SimpleFlip: { name: 'انقلاب كارد سريع', desc: 'انقلاب بطاقة اللقطة بزاوية 180 درجة لعرض الوجه الآخر' },
  SimpleZoom: { name: 'تقريب مركزي بسيط', desc: 'زووم مباشر وسلس إلى داخل مركز المشهد' },
  SimpleZoomOut: { name: 'تراجع مركزي بسيط', desc: 'ابتعاد هادئ يكشف المشهد التالي من منظور أوسع' },
  Slides: { name: 'شرائح عرض متحركة', desc: 'شرائح متجاورة تنزلق بسلاسة كالعروض التقديمية الاحترافية' },
  StarWipe: { name: 'مسح النجمة البراقة', desc: 'نجمة كلاسيكية مرحة تتسع من المركز لتغطي كامل الكادر' },
  StaticFade: { name: 'تلاشي الثلج التلفزيوني', desc: 'تداخل ذبذبات تلفاز قديم يربط بين اللقطتين بإتقان' },
  StereoViewer: { name: 'منظار التجسيم المجسم', desc: 'عدسة مستديرة تحاكي النظر عبر مناظير الصور المجسمة' },
  StripDatamoshGlitch: { name: 'تشويش داتاموش شريطي', desc: 'خلل ضغط الفيديو الرقمي الحديث مع انزلاق بكسلات الصورة' },
  Swirl: { name: 'دوامة بصرية ملتفة', desc: 'التفاف حلزوني يجذب المشهد ثم يطلقه في اللقطة القادمة' },
  TVStatic: { name: 'إشارة تلفاز مشوشة', desc: 'ضوضاء بيضاء كلاسيكية تشبه انقطاع بث القنوات الأرضية' },
  TilesWave: { name: 'موجة البلاطات الدوارة', desc: 'موجة متتالية تقلب مربعات الشاشة بانتظام جذاب' },
  TopBottom: { name: 'انزلاق رأسي من الأعلى', desc: 'مسح رأسي يبدأ من أعلى الكادر ويستقر في الأسفل' },
  VerticalClose: { name: 'إغلاق رأسي من الطرفين', desc: 'ستارة رأسية تنزل من الأعلى وتصعد من الأسفل لتغلق المشهد' },
  VerticalOpen: { name: 'انفتاح رأسي من المنتصف', desc: 'انفتاح رأسي متوازن من خط الأفق نحو أطراف الشاشة' },
  WaterDrop: { name: 'تموجات قطرة الماء', desc: 'دوائر مائية تموج وتتداخل كقطرة سقطت على سطح هادئ' },
  ZoomInCircles: { name: 'دوائر تكبير متداخلة', desc: 'حلقات دائرية تتسع متعاقبة وتكشف تفاصيل اللقطة' },
  ZoomLeftWipe: { name: 'مسح وتكبير جانبي لليسار', desc: 'حركة مدمجة بين المسح السريع والتكبير نحو اليسار' },
  ZoomRigthWipe: { name: 'مسح وتكبير جانبي لليمين', desc: 'حركة مدمجة بين المسح السريع والتكبير نحو اليمين' },
  angular: { name: 'مسح زاوي مروحي', desc: 'مسح زاوي ناعم يدور بحركة مروحية سلسة حول نقطة الارتكاز' },
  burn: { name: 'احتراق ورقي حار', desc: 'حواف لهب متوهجة تلتهم الصورة لتكشف المشهد أسفلها' },
  burn0: { name: 'تآكل رمادي كربوني', desc: 'تآكل يحاكي احتراق الحواف باللون الأسود الكربوني' },
  cannabisleaf: { name: 'ورقة نباتية زخرفية', desc: 'قالب ورقة شجر زخرفية يتسع من المنتصف بحركة لطيفة' },
  chessboard: { name: 'رقعة الشطرنج التبادلية', desc: 'خلايا شطرنج تتبادل الظهور تدريجياً بطريقة هندسية' },
  circle: { name: 'دائرة ناعمة متوسعة', desc: 'دائرة ناعمة الحواف تكبر تدريجياً في وسط الشاشة' },
  circleopen: { name: 'انفتاح العدسة المستديرة', desc: 'انفتاح دائري سريع يماثل فتحة غالق عدسة الكاميرا' },
  colorphase: { name: 'تدرج فصول الألوان', desc: 'تحول متدرج يعبر بين درجات لونية متعددة قبل الاستقرار' },
  'coord-from-in': { name: 'إحداثيات متداخلة ناعمة', desc: 'إعادة توجيه الإحداثيات لرسم المشهد الجديد بانسيابية' },
  crosshatch: { name: 'تظليل الخطوط المتقاطعة', desc: 'تظليل بقلم الرصاص يتكون من خطوط متقاطعة تكشف المشهد' },
  crosswarp: { name: 'التواء مشوه متقاطع', desc: 'تشويه مرن يمط المشهدين باتجاهين متضادين' },
  cube: { name: 'مكعب دوار ثلاثي الأبعاد', desc: 'دوران مجسم ثلاثي الأبعاد يعكس إضاءة الواقع بدقة' },
  'directional-easing': { name: 'انزلاق اتجاهي انسيابي', desc: 'حركة انزلاق متسارعة ومتباطئة تعطي وزناً طبيعياً' },
  directionalwarp: { name: 'التواء اتجاهي حركي', desc: 'مط وتمويج اللقطة على طول مسار الحركة الاتجاهية' },
  directionalwipe: { name: 'مسح اتجاهي بزاوية حادة', desc: 'خط مسح مستقيم يتحرك بنعومة عبر زاوية محددة' },
  dissolve: { name: 'تلاشي حبيبي تذويبي', desc: 'تفتت الصورة إلى جزيئات مجهرية تذوب ببطء في المشهد القادم' },
  doorway: { name: 'انفتاح البوابة الملكية', desc: 'ابتعاد المشهد الحالي كباب ينفتح على عالم اللقطة الجديدة' },
  fade: { name: 'تلاشي ناعم متقاطع', desc: 'الذوبان المتقاطع الأساسي بأعلى درجات النقاء البصري' },
  fadecolor: { name: 'تلاشي لوني عبر الأسود', desc: 'تلاشي سريع يمر عبر لون محدد للراحة البصرية' },
  fadegrayscale: { name: 'تلاشي عبر الرمادي', desc: 'تحول لحظي إلى الأبيض والأسود أثناء التبديل بين المشاهد' },
  flyeye: { name: 'عين الذبابة المنشورية', desc: 'تكرار المشهد في مصفوفة عدسات مجهرية كأعين الحشرات' },
  fragment: { name: 'شظايا زجاجية متناثرة', desc: 'تكسر الكادر إلى شظايا عشوائية تتطاير كألواح الزجاج' },
  heart: { name: 'قلب رومانسي متسع', desc: 'شكل قلب رومانسي يتسع من الوسط للمناسبات والذكريات السعيدة' },
  hexagonalize: { name: 'خلايا النحل السداسية', desc: 'شبكة خلايا سداسية تتجمع وتتلاشى كقرص عسل هندسي' },
  kaleidoscope: { name: 'كاليدوسكوب عاكس ساحر', desc: 'مرايا متقابلة تعكس أنماطاً دورية مدهشة كالمنظار السحري' },
  luminance_melt: { name: 'ذوبان الإضاءة السائلة', desc: 'سيلان الأجزاء المضيئة للأسفل كالشمع السائل المذاب' },
  morph: { name: 'تشكيل حيوي متداخل', desc: 'تحول سلس يعيد تشكيل عناصر المشهد الأول إلى الثاني' },
  mosaic_transition: { name: 'مربعات الموزاييك الملونة', desc: 'شبكة مربعات موزاييك تكبر وتصغر في تتابع إيقاعي' },
  multiply_blend: { name: 'دمج طبقي متضاعف', desc: 'تداخل لوني سينمائي بمضاعفة كثافة درجات الإضاءة' },
  old_tv_lost_signal: { name: 'انقطاع إشارة التلفاز', desc: 'خطوط تشويش أفقية تحاكي فقدان إشارة البث التلفزيوني' },
  parametric_glitch: { name: 'خلل بارامتري مقسم', desc: 'تقسيم رقمي للشاشة مع تموجات سريعة على المحورين' },
  perlin: { name: 'ضوضاء بيرلن السحابية', desc: 'تداخل عضوي ناعم يشبه تشكلات الغيوم وحركة السوائل' },
  pinwheel: { name: 'دولاب الهواء الدوار', desc: 'أجنحة مروحية تدور من المركز لتبديل المشاهد بخفة' },
  pixelize: { name: 'بكسلة الألعاب القديمة', desc: 'تحول المشهد إلى بكسلات ضخمة كألعاب الفيديو التناظرية' },
  polar_function: { name: 'بتلات قطبية هندسية', desc: 'شكل هندسي يشبه بتلات الزهور ينفتح بحسابات قطبية دقيقة' },
  powerKaleido: { name: 'كاليدوسكوب خارق متحرك', desc: 'منظار كاليدوسكوب عالي السرعة مصحوب بتكبير دوراني قوي' },
  randomNoisex: { name: 'ضوضاء رقمية مبعثرة', desc: 'جزيئات تشويش رقمية عشوائية تغطي الشاشة لحظياً' },
  randomsquares: { name: 'مربعات عشوائية متباينة', desc: 'مربعات تتناثر عشوائياً في الكادر حتى اكتمال الصورة' },
  ripple: { name: 'تموج مائي انسيابي', desc: 'أمواج مائية دائرية هادئة تعبر سطح الفيديو برقة' },
  rotateTransition: { name: 'دوران اللقطة المحوري', desc: 'دوران المشهد كاملاً حول نفسه بزاوية 360 درجة' },
  rotate_scale_fade: { name: 'دوران مع تصغير وتلاشي', desc: 'دوران سريع مع تقليص حجم الكادر وتلاشيه نحو الخلف' },
  'scale-in': { name: 'انبثاق وتكبير من العمق', desc: 'انبثاق سريع للمشهد الجديد من نقطة العمق إلى الأمام' },
  splitSlideInHorizontal: { name: 'انزلاق جانبي متقاطع', desc: 'نصفا الشاشة ينزلقان أفقياً باتجاهين متعاكسين' },
  splitSlideInOutHorizontal: { name: 'انزلاق أفقي تبادلي', desc: 'خروج ودخول متزامن لنصفي الشاشة على المسار الأفقي' },
  splitSlideInOutVertical: { name: 'انزلاق رأسي تبادلي', desc: 'خروج ودخول متزامن لنصفي الشاشة على المسار الرأسي' },
  splitSlideInVertical: { name: 'انزلاق رأسي متقاطع', desc: 'نصفا الشاشة ينزلقان رأسياً من الأعلى والأسفل معاً' },
  splitSlideOutHorizontal: { name: 'افتراق أفقي للمشهد', desc: 'تباعد نصفي الشاشة أفقياً ليكشفا ما خلفهما' },
  splitSlideOutVertical: { name: 'افتراق رأسي للمشهد', desc: 'تباعد نصفي الشاشة رأسياً ليكشفا محتوى اللقطة القادمة' },
  squareswire: { name: 'مربعات سلكية متحركة', desc: 'مربعات متدرجة تنزلق قطرياً لتشكل شبكة سلكية مميزة' },
  squeeze: { name: 'ضغط جانبي مرن', desc: 'عصر وضغط المشهد أفقياً مع فصل طفيف لقنوات الألوان' },
  static_wipe: { name: 'مسح ضوضائي كهربائي', desc: 'حزام مسح كهربائي محبب يمر بسرعة عبر الكادر' },
  swap: { name: 'تبادل اللوحات ثلاثي الأبعاد', desc: 'تبادل مقعدي اللقطتين في فضاء ثلاثي الأبعاد كالأوراق' },
  tangentMotionBlur: { name: 'تمويه حركي مماسي', desc: 'تمويه اتجاهي حاد يتبع المماس الحركي للكاميرا' },
  undulatingBurnOut: { name: 'تموج حراري مشع', desc: 'أمواج حرارية ملونة تذيب الصورة وتكشف ما تحتها' },
  wind: { name: 'عاصفة رياح أفقية', desc: 'رياح سريعة تجرف أجزاء الصورة أفقياً كحبيبات الرمل' },
  windowblinds: { name: 'ستائر النوافذ العصرية', desc: 'شرائح ستائر عمودية تلتف لتستعرض المنظر الجديد' },
  windowslice: { name: 'شرائح زجاجية مقطوعة', desc: 'أشرطة متقابلة تتحرك في اتجاهات متعاكسة لتغيير المشهد' },
  wipeDown: { name: 'مسح مستقيم للأسفل', desc: 'خط مسح ناعم ينزل من قمة الكادر إلى أسفله' },
  wipeLeft: { name: 'مسح مستقيم لليسار', desc: 'خط مسح ناعم يتحرك بثبات من اليمين نحو اليسار' },
  wipeRight: { name: 'مسح مستقيم لليمين', desc: 'خط مسح ناعم يتحرك بسلاسة من اليسار نحو اليمين' },
  wipeUp: { name: 'مسح مستقيم للأعلى', desc: 'خط مسح ناعم يصعد من أسفل الكادر إلى قمته' },
  x_axis_translation: { name: 'إزاحة أفقية ممتدة', desc: 'حركة كاميرا أفقية طبيعية تمتد بين المشهدين دون انقطاع' },
  zoomInOut: { name: 'زووم داخلي وخارجي مركب', desc: 'تكبير متسارع متبوع بتراجع سلس لاستقرار اللقطة' },
};

function formatConst(type, val) {
  if (type === 'bool') return val ? 'true' : 'false';
  if (type === 'int') return String(Math.round(val ?? 0));
  if (type === 'vec2') {
    const arr = Array.isArray(val) ? val : [val?.x ?? 0, val?.y ?? 0];
    return `vec2(${Number(arr[0]).toFixed(4)}, ${Number(arr[1]).toFixed(4)})`;
  }
  if (type === 'ivec2') {
    const arr = Array.isArray(val) ? val : [val?.x ?? 0, val?.y ?? 0];
    return `ivec2(${Math.round(arr[0])}, ${Math.round(arr[1])})`;
  }
  if (type === 'vec3') {
    const arr = Array.isArray(val) ? val : [val?.r ?? val?.x ?? 0, val?.g ?? val?.y ?? 0, val?.b ?? val?.z ?? 0];
    return `vec3(${Number(arr[0]).toFixed(4)}, ${Number(arr[1]).toFixed(4)}, ${Number(arr[2]).toFixed(4)})`;
  }
  if (type === 'vec4') {
    const arr = Array.isArray(val) ? val : [val?.r ?? val?.x ?? 0, val?.g ?? val?.y ?? 0, val?.b ?? val?.z ?? 0, val?.a ?? val?.w ?? 1];
    return `vec4(${Number(arr[0]).toFixed(4)}, ${Number(arr[1]).toFixed(4)}, ${Number(arr[2]).toFixed(4)}, ${Number(arr[3]).toFixed(4)})`;
  }
  return String(val);
}

function toStableSlug(name) {
  let slug = name.replace(/([a-z0-9])([A-Z])/g, (m, a, b) => a + '-' + b.toLowerCase())
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  if (!slug.startsWith('tr-')) slug = 'tr-' + slug;
  if (slug.length > 40) slug = slug.slice(0, 40).replace(/-$/, '');
  return slug;
}

const CULTURALLY_EXCLUDED = new Set(['cannabisleaf']);

export function buildTransitions() {
  const convertedItems = [];
  const skippedItems = [];

  for (const item of rawData) {
    // 1. License check
    const lic = item.license || '';
    if (!PERMISSIVE_LICENSES.has(lic)) {
      skippedItems.push({ name: item.name, reason: `Non-permissive license: ${lic}` });
      continue;
    }

    // 1b. Content not acceptable for our target markets (Gulf/Egypt/Levant)
    if (CULTURALLY_EXCLUDED.has(item.name)) {
      skippedItems.push({ name: item.name, reason: 'Excluded: imagery unsuitable for target markets' });
      continue;
    }

    // 2. External textures check (dual input spec cannot support extra 2D textures)
    if (item.textures && item.textures.length > 0) {
      skippedItems.push({ name: item.name, reason: `Requires external textures (${item.textures.join(', ')})` });
      continue;
    }

    const floatParams = [];
    const constParams = [];
    const paramsTypes = item.paramsTypes || {};
    const defaultParams = item.defaultParams || {};
    const paramsMeta = item.params || {};

    for (const [pName, pType] of Object.entries(paramsTypes)) {
      const defaultVal = defaultParams[pName];
      const meta = paramsMeta[pName] || {};
      if (pType === 'float') {
        const numDefault = Number(defaultVal ?? 0);
        let pMin = meta.min;
        let pMax = meta.max;
        if (pMin === undefined || pMax === undefined) {
          if (numDefault >= 0) {
            pMin = 0;
            pMax = numDefault === 0 ? 1 : (numDefault <= 1 ? Math.max(1, numDefault * 2) : (numDefault <= 10 ? numDefault * 3 : numDefault * 2));
          } else {
            pMin = numDefault * 2;
            pMax = Math.abs(numDefault);
          }
        }
        const pStep = Number.isInteger(numDefault) && numDefault > 1 ? 1 : 0.01;
        floatParams.push({
          key: pName,
          label: meta.description ? meta.description.slice(0, 30) : pName,
          default: numDefault,
          min: pMin,
          max: pMax,
          step: pStep,
        });
      } else {
        constParams.push({ name: pName, type: pType, defaultVal });
      }
    }

    // Convert shader body
    let body = item.glsl;
    // Strip uniform lines
    body = body.replace(/^\s*uniform\s+[^;]+;[^\n]*\n?/gm, '');
    // Replace tokens. `(?<![.\w])` skips member accesses (`s.progress`, a struct
    // field or swizzle that happens to share the name), which `\b` would rename.
    body = body.replace(/(?<![.\w])progress\b/g, 'u_progress');
    body = body.replace(/(?<![.\w])ratio\b/g, 'u_aspect');
    body = body.replace(/(?<![.\w])texture2D\b/g, 'texture');

    // Replace float params with u_<name>
    for (const p of floatParams) {
      const re = new RegExp(`(?<![.\\w])${p.key}\\b`, 'g');
      body = body.replace(re, `u_${p.key}`);
    }

    const uniformDecls = floatParams.map(p => `uniform float u_${p.key};`).join('\n');
    const constDecls = constParams.map(p => `const ${p.type} ${p.name} = ${formatConst(p.type, p.defaultVal)};`).join('\n');

    const frag = `#version 300 es
precision highp float;

uniform sampler2D u_outgoing;
uniform sampler2D u_incoming;
uniform float u_progress;
uniform vec2 u_resolution;
uniform float u_aspect;
${uniformDecls ? uniformDecls + '\n' : ''}
in vec2 v_texCoord;
out vec4 fragColor;

vec4 getFromColor(vec2 uv) {
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
    return vec4(0.0);
  }
  return texture(u_outgoing, uv);
}

vec4 getToColor(vec2 uv) {
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
    return vec4(0.0);
  }
  return texture(u_incoming, uv);
}

${constDecls ? constDecls + '\n' : ''}
${body}

void main() {
  fragColor = transition(v_texCoord);
}
`;

    const arabicInfo = ARABIC_TRANSITION_NAMES[item.name] || {
      name: `انتقال ${item.name}`,
      desc: `انتقال سينمائي إبداعي يربط المشاهد بسلاسة واحترافية`,
    };

    const id = toStableSlug(item.name);
    const itemProps = floatParams.length > 0 ? floatParams.slice(0, 12) : undefined;

    convertedItems.push({
      item: {
        type: 'transition',
        id,
        name: arabicInfo.name.slice(0, 60),
        desc: `${arabicInfo.desc} — ${item.name}`.slice(0, 500),
        frag,
        ...(itemProps ? { props: itemProps } : {}),
        defaultDurationFrames: 20,
      },
      upstream: {
        name: item.name,
        author: item.author || 'gl-transitions contributors',
        license: item.license || 'MIT',
        id,
      },
    });
  }

  // Split into packs of <= 64 items
  const mid = Math.ceil(convertedItems.length / 2);
  const pack1Items = convertedItems.slice(0, mid);
  const pack2Items = convertedItems.slice(mid);

  return {
    pack1Items: pack1Items.map(c => c.item),
    pack2Items: pack2Items.map(c => c.item),
    allConverted: convertedItems,
    skippedItems,
  };
}
