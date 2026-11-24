// 30 procedural color looks (LUTs) written from scratch for OpenChatCut.
// Each look uses WebGL2 (#version 300 es), u_input sampler, and an intensity prop (0..1).
// Preserves source alpha and properly handles premultiplied alpha.

function makeLutFrag(glslCore) {
  return `#version 300 es
precision highp float;
uniform sampler2D u_input;
uniform float u_intensity;
in vec2 v_texCoord;
out vec4 fragColor;
void main() {
  vec4 src = texture(u_input, v_texCoord);
  if (src.a <= 0.0001) {
    fragColor = vec4(0.0);
    return;
  }
  vec3 rgb = src.rgb / src.a;
  ${glslCore}
  vec3 outRgb = mix(src.rgb / src.a, graded, clamp(u_intensity, 0.0, 1.0));
  fragColor = vec4(clamp(outRgb, 0.0, 1.0) * src.a, src.a);
}
`;
}

export const COLOR_LOOKS = [
  {
    id: 'lut-teal-orange',
    name: 'تيل وبرتقالي سينمائي',
    desc: 'تدرج هوليوود الشهير بظلال فيروزية وإضاءات برتقالية دافئة — Cinematic Teal & Orange',
    props: [{ key: 'intensity', label: 'الشدة', default: 1.0, min: 0, max: 1, step: 0.01 }],
    frag: makeLutFrag(`
      float luma = dot(rgb, vec3(0.299, 0.587, 0.114));
      vec3 shadows = vec3(0.0, 0.45, 0.65) * (1.0 - luma);
      vec3 highlights = vec3(1.0, 0.6, 0.2) * luma;
      vec3 graded = mix(rgb, shadows + highlights, 0.55);
      graded = pow(graded, vec3(1.15));
    `),
  },
  {
    id: 'lut-cinematic-film',
    name: 'شريط سينمائي كلاسيكي',
    desc: 'تباين سينمائي غني مع ظلال عميقة ونعومة فائقة في درجات البشرة — Classic Cinematic Film',
    props: [{ key: 'intensity', label: 'الشدة', default: 1.0, min: 0, max: 1, step: 0.01 }],
    frag: makeLutFrag(`
      vec3 graded = rgb;
      graded = smoothstep(0.02, 0.98, graded);
      graded.r = pow(graded.r, 0.92);
      graded.b = pow(graded.b, 1.08);
      float gray = dot(graded, vec3(0.299, 0.587, 0.114));
      graded = mix(vec3(gray), graded, 1.15);
    `),
  },
  {
    id: 'lut-warm-sunset',
    name: 'غروب دافئ',
    desc: 'ألوان ذهبية ساحرة تعزز دفء ساعات الغروب والشفق — Warm Golden Sunset',
    props: [{ key: 'intensity', label: 'الشدة', default: 1.0, min: 0, max: 1, step: 0.01 }],
    frag: makeLutFrag(`
      vec3 graded = rgb * vec3(1.22, 1.04, 0.82);
      graded = pow(graded, vec3(0.95, 1.0, 1.12));
      float gray = dot(graded, vec3(0.299, 0.587, 0.114));
      graded = mix(vec3(gray), graded, 1.25);
    `),
  },
  {
    id: 'lut-cold-blue',
    name: 'شتاء أزرق بارد',
    desc: 'درجات باردة مستوحاة من الأجواء الإسكندنافية وأفلام الغموض — Nordic Cold Blue',
    props: [{ key: 'intensity', label: 'الشدة', default: 1.0, min: 0, max: 1, step: 0.01 }],
    frag: makeLutFrag(`
      vec3 graded = rgb * vec3(0.85, 0.96, 1.25);
      graded.b = pow(graded.b, 0.9);
      graded.r = pow(graded.r, 1.15);
      float gray = dot(graded, vec3(0.299, 0.587, 0.114));
      graded = mix(vec3(gray), graded, 0.9);
    `),
  },
  {
    id: 'lut-vintage-fade',
    name: 'فينتاج باهت كلاسيكي',
    desc: 'ألوان كلاسيكية باهتة مع رفع خفيف للسواد تحاكي صور السبعينات — 70s Vintage Film Fade',
    props: [{ key: 'intensity', label: 'الشدة', default: 1.0, min: 0, max: 1, step: 0.01 }],
    frag: makeLutFrag(`
      vec3 graded = rgb * 0.85 + 0.08;
      graded.r *= 1.1;
      graded.b *= 0.9;
      float gray = dot(graded, vec3(0.299, 0.587, 0.114));
      graded = mix(vec3(gray), graded, 0.8);
    `),
  },
  {
    id: 'lut-matte-black',
    name: 'أسود مطفي حديث',
    desc: 'مظهر عصري مخملي يقلل حدة السواد ويعطي نعومة للمشهد — Modern Matte Black',
    props: [{ key: 'intensity', label: 'الشدة', default: 1.0, min: 0, max: 1, step: 0.01 }],
    frag: makeLutFrag(`
      vec3 graded = rgb;
      graded = max(vec3(0.08), graded);
      graded = (graded - 0.08) / 0.92;
      graded = pow(graded, vec3(1.1));
      graded = graded * 0.9 + 0.08;
    `),
  },
  {
    id: 'lut-moody-drama',
    name: 'دراما غامضة',
    desc: 'تدرج داكن عميق للمشاهد الحزينة والتشويقية والقصصية — Moody Cinematic Drama',
    props: [{ key: 'intensity', label: 'الشدة', default: 1.0, min: 0, max: 1, step: 0.01 }],
    frag: makeLutFrag(`
      float luma = dot(rgb, vec3(0.299, 0.587, 0.114));
      vec3 graded = pow(rgb, vec3(1.35));
      graded.g *= 0.95;
      graded = mix(vec3(luma * 0.9), graded, 0.7);
    `),
  },
  {
    id: 'lut-desert-gold',
    name: 'ذهب الصحراء',
    desc: 'إشراقة ذهبية دافئة مستوحاة من كثبان ورمال الصحراء العربية — Arabian Desert Gold',
    props: [{ key: 'intensity', label: 'الشدة', default: 1.0, min: 0, max: 1, step: 0.01 }],
    frag: makeLutFrag(`
      vec3 graded = rgb;
      graded.r = pow(graded.r, 0.88) * 1.15;
      graded.g = pow(graded.g, 0.95) * 1.05;
      graded.b = pow(graded.b, 1.25) * 0.75;
      float gray = dot(graded, vec3(0.299, 0.587, 0.114));
      graded = mix(vec3(gray), graded, 1.2);
    `),
  },
  {
    id: 'lut-ramadan-night',
    name: 'ليالي رمضانية',
    desc: 'أجواء شرقية ساحرة بظلال كحلية ونفحات ذهبية وزمردية — Majestic Ramadan Night',
    props: [{ key: 'intensity', label: 'الشدة', default: 1.0, min: 0, max: 1, step: 0.01 }],
    frag: makeLutFrag(`
      float luma = dot(rgb, vec3(0.299, 0.587, 0.114));
      vec3 darkBlue = vec3(0.04, 0.12, 0.35);
      vec3 lanternGold = vec3(1.1, 0.85, 0.4);
      vec3 graded = mix(darkBlue, rgb * lanternGold, smoothstep(0.1, 0.85, luma));
      graded.g = mix(graded.g, graded.g * 1.1, smoothstep(0.3, 0.7, luma));
    `),
  },
  {
    id: 'lut-food-warm',
    name: 'مأكولات شهية ودافئة',
    desc: 'تعزيز شهي للألوان المشبعة للوجبات والأطباق والمطاعم — Vibrant Food Warmth',
    props: [{ key: 'intensity', label: 'الشدة', default: 1.0, min: 0, max: 1, step: 0.01 }],
    frag: makeLutFrag(`
      vec3 graded = rgb;
      graded.r = pow(graded.r, 0.9) * 1.12;
      graded.g = pow(graded.g, 0.95) * 1.06;
      graded.b = pow(graded.b, 1.05) * 0.95;
      float gray = dot(graded, vec3(0.299, 0.587, 0.114));
      graded = mix(vec3(gray), graded, 1.35);
      graded = smoothstep(0.0, 1.0, graded);
    `),
  },
  {
    id: 'lut-real-estate',
    name: 'عقارات مشرقة',
    desc: 'إضاءة نقية مفتوحة مع رفع الظلال وإبراز تفاصيل الديكور الداخلي — Bright Real Estate',
    props: [{ key: 'intensity', label: 'الشدة', default: 1.0, min: 0, max: 1, step: 0.01 }],
    frag: makeLutFrag(`
      vec3 graded = pow(rgb, vec3(0.85));
      graded = (graded - 0.05) * 1.08;
      float gray = dot(graded, vec3(0.299, 0.587, 0.114));
      graded = mix(vec3(gray), graded, 1.1);
    `),
  },
  {
    id: 'lut-clinic-clean',
    name: 'نقاء طبي ناصع',
    desc: 'درجات ألوان نقية وواضحة تناسب العيادات والمراكز الصحية والجمالية — Clinical Clean & Fresh',
    props: [{ key: 'intensity', label: 'الشدة', default: 1.0, min: 0, max: 1, step: 0.01 }],
    frag: makeLutFrag(`
      vec3 graded = rgb;
      graded = pow(graded, vec3(0.92));
      graded.b *= 1.08;
      graded.g *= 1.02;
      graded.r *= 0.98;
      float gray = dot(graded, vec3(0.299, 0.587, 0.114));
      graded = mix(vec3(gray), graded, 0.95);
    `),
  },
  {
    id: 'lut-fashion-pastel',
    name: 'باستيل الموضة الناعم',
    desc: 'ألوان فاتحة ناعمة لإعلانات الأزياء والمكياج والأناقة — Fashion Pastel Elegance',
    props: [{ key: 'intensity', label: 'الشدة', default: 1.0, min: 0, max: 1, step: 0.01 }],
    frag: makeLutFrag(`
      vec3 graded = rgb * 0.75 + 0.25;
      graded.r = pow(graded.r, 0.95);
      graded.g = pow(graded.g, 1.0);
      graded.b = pow(graded.b, 0.98);
      float gray = dot(graded, vec3(0.299, 0.587, 0.114));
      graded = mix(vec3(gray), graded, 0.85);
    `),
  },
  {
    id: 'lut-bw-high-contrast',
    name: 'أبيض وأسود عالي التباين',
    desc: 'تدرج درامي أحادي بظلال سوداء فاحمة وإضاءات فضية لامعة — High Contrast B&W Noir',
    props: [{ key: 'intensity', label: 'الشدة', default: 1.0, min: 0, max: 1, step: 0.01 }],
    frag: makeLutFrag(`
      float gray = dot(rgb, vec3(0.299, 0.587, 0.114));
      float c = smoothstep(0.1, 0.9, gray);
      vec3 graded = vec3(c);
    `),
  },
  {
    id: 'lut-bw-faded',
    name: 'أبيض وأسود كلاسيكي هادئ',
    desc: 'تدرج رمادي ناعم هادئ يحاكي المطبوعات الفضية القديمة — Muted Vintage Monochrome',
    props: [{ key: 'intensity', label: 'الشدة', default: 1.0, min: 0, max: 1, step: 0.01 }],
    frag: makeLutFrag(`
      float gray = dot(rgb, vec3(0.299, 0.587, 0.114));
      float c = gray * 0.8 + 0.1;
      vec3 graded = vec3(c * 1.02, c, c * 0.95);
    `),
  },
  {
    id: 'lut-cyberpunk-neon',
    name: 'سايبربانك نيون',
    desc: 'ألوان خيال علمي مستقبلية بتدرجات الوردي والبنفسجي والأزرق — Cyberpunk Neon City',
    props: [{ key: 'intensity', label: 'الشدة', default: 1.0, min: 0, max: 1, step: 0.01 }],
    frag: makeLutFrag(`
      vec3 graded = rgb;
      graded.r = pow(graded.r, 0.8) * 1.3;
      graded.g = pow(graded.g, 1.2) * 0.7;
      graded.b = pow(graded.b, 0.85) * 1.35;
      graded = smoothstep(0.05, 0.95, graded);
    `),
  },
  {
    id: 'lut-nature-emerald',
    name: 'طبيعة زمردية',
    desc: 'إبراز غني لخضرة الغابات والحدائق والمسطحات الطبيعية — Lush Nature Emerald',
    props: [{ key: 'intensity', label: 'الشدة', default: 1.0, min: 0, max: 1, step: 0.01 }],
    frag: makeLutFrag(`
      vec3 graded = rgb;
      graded.g = pow(graded.g, 0.88) * 1.2;
      graded.b = pow(graded.b, 1.1) * 0.9;
      float gray = dot(graded, vec3(0.299, 0.587, 0.114));
      graded = mix(vec3(gray), graded, 1.25);
    `),
  },
  {
    id: 'lut-autumn-amber',
    name: 'خريف كهرماني',
    desc: 'دفء أوراق الخريف المتساقطة بدرجات البرتقالي والكهرمان — Autumn Amber Forest',
    props: [{ key: 'intensity', label: 'الشدة', default: 1.0, min: 0, max: 1, step: 0.01 }],
    frag: makeLutFrag(`
      vec3 graded = rgb;
      graded.r = pow(graded.r, 0.85) * 1.25;
      graded.g = pow(graded.g, 0.95) * 1.05;
      graded.b = pow(graded.b, 1.35) * 0.7;
      float gray = dot(graded, vec3(0.299, 0.587, 0.114));
      graded = mix(vec3(gray), graded, 1.2);
    `),
  },
  {
    id: 'lut-urban-street',
    name: 'شوارع المدينة المعاصرة',
    desc: 'تباين حاد لألوان المدن والتصوير الميداني السريع — Gritty Urban Street',
    props: [{ key: 'intensity', label: 'الشدة', default: 1.0, min: 0, max: 1, step: 0.01 }],
    frag: makeLutFrag(`
      vec3 graded = pow(rgb, vec3(1.2));
      graded.b *= 0.92;
      float gray = dot(graded, vec3(0.299, 0.587, 0.114));
      graded = mix(vec3(gray), graded, 0.85);
      graded = smoothstep(0.03, 0.97, graded);
    `),
  },
  {
    id: 'lut-retro-synthwave',
    name: 'سينث ويف ثمانيناتي',
    desc: 'لوحة ألوان مستوحاة من ألعاب وأفلام الثمانينات الحيوية — 80s Retro Synthwave',
    props: [{ key: 'intensity', label: 'الشدة', default: 1.0, min: 0, max: 1, step: 0.01 }],
    frag: makeLutFrag(`
      vec3 graded = rgb;
      graded.r = pow(graded.r, 0.85) * 1.2;
      graded.b = pow(graded.b, 0.85) * 1.25;
      graded.g = pow(graded.g, 1.15) * 0.85;
      float gray = dot(graded, vec3(0.299, 0.587, 0.114));
      graded = mix(vec3(gray), graded, 1.3);
    `),
  },
  {
    id: 'lut-documentary-neutral',
    name: 'وثائقي متوازن',
    desc: 'تصحيح لوني واقعي دقيق بدرجات بشرة طبيعية ومريحة للعين — Natural Documentary Neutral',
    props: [{ key: 'intensity', label: 'الشدة', default: 1.0, min: 0, max: 1, step: 0.01 }],
    frag: makeLutFrag(`
      vec3 graded = rgb;
      graded = mix(graded, smoothstep(0.01, 0.99, graded), 0.5);
      float gray = dot(graded, vec3(0.299, 0.587, 0.114));
      graded = mix(vec3(gray), graded, 1.05);
    `),
  },
  {
    id: 'lut-coffee-sepia',
    name: 'قهوة كلاسيكية دافئة',
    desc: 'درجات بنية غنية مستوحاة من رغوة وحبوب القهوة المحمصة — Roasted Coffee Sepia',
    props: [{ key: 'intensity', label: 'الشدة', default: 1.0, min: 0, max: 1, step: 0.01 }],
    frag: makeLutFrag(`
      float gray = dot(rgb, vec3(0.299, 0.587, 0.114));
      vec3 sepia = vec3(gray * 1.15, gray * 0.95, gray * 0.72);
      vec3 graded = mix(rgb, sepia, 0.75);
    `),
  },
  {
    id: 'lut-infrared-monochrome',
    name: 'أشعة تحت حمراء أحادية',
    desc: 'محاكاة تصوير الأشعة تحت الحمراء مع توهج ناصع للأوراق — Wood Effect Infrared',
    props: [{ key: 'intensity', label: 'الشدة', default: 1.0, min: 0, max: 1, step: 0.01 }],
    frag: makeLutFrag(`
      float ir = rgb.g * 0.7 + rgb.r * 0.4 - rgb.b * 0.15;
      ir = clamp(ir, 0.0, 1.0);
      ir = pow(ir, 0.85);
      vec3 graded = vec3(ir);
    `),
  },
  {
    id: 'lut-bleach-bypass',
    name: 'تجاوز التبييض الفضي',
    desc: 'تقنية تحميض سينمائية تقلل التشبع وترفع التباين لأفلام الحركة — Bleach Bypass Silver',
    props: [{ key: 'intensity', label: 'الشدة', default: 1.0, min: 0, max: 1, step: 0.01 }],
    frag: makeLutFrag(`
      float luma = dot(rgb, vec3(0.299, 0.587, 0.114));
      vec3 blend = (luma < 0.5) ? (2.0 * rgb * luma) : (1.0 - 2.0 * (1.0 - rgb) * (1.0 - luma));
      vec3 graded = mix(rgb, blend, 0.65);
      graded = mix(vec3(luma), graded, 0.6);
    `),
  },
  {
    id: 'lut-pastel-dream',
    name: 'حلم وردي ناعم',
    desc: 'ألوان وردية وخوخية هادئة تعطي إحساساً خيالياً لطيفاً — Dreamy Peach Pastel',
    props: [{ key: 'intensity', label: 'الشدة', default: 1.0, min: 0, max: 1, step: 0.01 }],
    frag: makeLutFrag(`
      vec3 graded = rgb;
      graded.r = pow(graded.r, 0.9) * 1.15;
      graded.g = pow(graded.g, 0.96) * 1.02;
      graded.b = pow(graded.b, 1.05) * 1.08;
      graded = graded * 0.85 + 0.15;
    `),
  },
  {
    id: 'lut-golden-hour',
    name: 'الساعة الذهبية المشعة',
    desc: 'وهج شمس الأصيل المشرق على الوجوه والمناظر الطبيعية — Radiant Golden Hour',
    props: [{ key: 'intensity', label: 'الشدة', default: 1.0, min: 0, max: 1, step: 0.01 }],
    frag: makeLutFrag(`
      vec3 graded = rgb;
      graded.r = pow(graded.r, 0.88) * 1.25;
      graded.g = pow(graded.g, 0.92) * 1.08;
      graded.b = pow(graded.b, 1.2) * 0.8;
      float gray = dot(graded, vec3(0.299, 0.587, 0.114));
      graded = mix(vec3(gray), graded, 1.3);
    `),
  },
  {
    id: 'lut-forest-moss',
    name: 'طحالب الغابة الهادئة',
    desc: 'خضرة مطفية داكنة تناسب لقطات التخييم والمغامرات الجبلية — Muted Forest Moss',
    props: [{ key: 'intensity', label: 'الشدة', default: 1.0, min: 0, max: 1, step: 0.01 }],
    frag: makeLutFrag(`
      vec3 graded = rgb;
      graded.g = pow(graded.g, 0.9) * 1.05;
      graded.r = pow(graded.r, 1.08) * 0.95;
      graded.b = pow(graded.b, 1.15) * 0.88;
      float gray = dot(graded, vec3(0.299, 0.587, 0.114));
      graded = mix(vec3(gray), graded, 0.9);
    `),
  },
  {
    id: 'lut-sunset-violet',
    name: 'شفق بنفسجي',
    desc: 'تدرج مسائي يمزج بين زرقة الغسق وتوهج الأفق البنفسجي — Twilight Violet Glow',
    props: [{ key: 'intensity', label: 'الشدة', default: 1.0, min: 0, max: 1, step: 0.01 }],
    frag: makeLutFrag(`
      vec3 graded = rgb;
      graded.r = pow(graded.r, 0.92) * 1.15;
      graded.g = pow(graded.g, 1.1) * 0.88;
      graded.b = pow(graded.b, 0.88) * 1.3;
      float gray = dot(graded, vec3(0.299, 0.587, 0.114));
      graded = mix(vec3(gray), graded, 1.2);
    `),
  },
  {
    id: 'lut-polaroid-vintage',
    name: 'كاميرا بولارويد الفورية',
    desc: 'طابع صور البولارويد العفوية بظلال خضراء خفيفة ودفء ناعم — Instant Polaroid Film',
    props: [{ key: 'intensity', label: 'الشدة', default: 1.0, min: 0, max: 1, step: 0.01 }],
    frag: makeLutFrag(`
      vec3 graded = rgb;
      graded = pow(graded, vec3(0.9, 0.95, 1.05));
      graded = graded * 0.9 + vec3(0.05, 0.06, 0.02);
      float gray = dot(graded, vec3(0.299, 0.587, 0.114));
      graded = mix(vec3(gray), graded, 0.95);
    `),
  },
  {
    id: 'lut-hdr-punch',
    name: 'حيوية إتش دي آر',
    desc: 'تعزيز ديناميكي للمجال الضوئي والتباين النقطي في المشهد — Dynamic HDR Punch',
    props: [{ key: 'intensity', label: 'الشدة', default: 1.0, min: 0, max: 1, step: 0.01 }],
    frag: makeLutFrag(`
      vec3 graded = smoothstep(0.04, 0.96, rgb);
      graded = pow(graded, vec3(0.95));
      float gray = dot(graded, vec3(0.299, 0.587, 0.114));
      graded = mix(vec3(gray), graded, 1.3);
    `),
  },
];
