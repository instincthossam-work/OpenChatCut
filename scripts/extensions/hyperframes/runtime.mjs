// Shared pieces for the HyperFrames → OpenChatCut port.
//
// Every template is a sandboxed `const Name = ({ item }) => …` component (see
// src/template-host.ts): no imports, only the injected Remotion globals. The
// PRELUDE below is pasted at the top of each component body so the per-template
// code can express HyperFrames' GSAP timelines as pure functions of the frame.
//
// GSAP ease → Remotion Easing mapping used throughout:
//   power1 = quad, power2 = cubic, power3 = poly(4), power4 = poly(5),
//   sine.inOut = inOut(sin), expo.out = out(exp), back.out(s) = out(back(s)).
// A GSAP `tl.to(target, { v }, at)` chain becomes `v = mix(v, to, tw(at, dur, ease))`,
// which is exact for the non-overlapping tweens HyperFrames uses.

export const FPS = 30;

// Font stacks: the first family is a catalog font the editor already loads for
// MG code (src/fonts/googleFontCatalog.ts); it has no Arabic glyphs, so Cairo —
// bundled offline with the editor (assets/fonts/cairo, src/fonts/localFonts.ts) —
// follows it and shapes Arabic identically in preview and on every render host.
// 'Segoe UI', Arial and system-ui stay as last-resort fallbacks the export font
// gate treats as always-available. No font files are shipped by the packs.
export const PRELUDE = String.raw`
  const frame = useCurrentFrame();
  const vc = useVideoConfig();
  const fps = vc.fps || 30;
  const t = frame / fps;
  const D = Math.max(1, vc.durationInFrames || 1) / fps;
  const p = (item && item.props) || {};
  const W = (item && item.width) || vc.width || 1920;
  const H = (item && item.height) || vc.height || 1080;
  const cw = W / 100;
  const ch = H / 100;
  const cm = Math.min(W, H) / 100;
  const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
  const k01 = (x) => clamp(x, 0, 1);
  const mix = (a, b, k) => a + (b - a) * k;
  const EZ = {
    none: (x) => x,
    p1o: Easing.out(Easing.quad), p1i: Easing.in(Easing.quad),
    p2o: Easing.out(Easing.cubic), p2i: Easing.in(Easing.cubic), p2io: Easing.inOut(Easing.cubic),
    p3o: Easing.out(Easing.poly(4)), p3i: Easing.in(Easing.poly(4)),
    p4o: Easing.out(Easing.poly(5)), p4i: Easing.in(Easing.poly(5)),
    sio: Easing.inOut(Easing.sin), xo: Easing.out(Easing.exp),
    bo: (s) => Easing.out(Easing.back(s === undefined ? 1.70158 : s)),
  };
  const tw = (start, dur, ease) => {
    const x = dur > 0 ? k01((t - start) / dur) : (t >= start ? 1 : 0);
    return (ease || EZ.none)(x);
  };
  const yoyo = (start, half, ease) => {
    if (half <= 0 || t <= start || t >= start + half * 2) return 0;
    const u = (t - start) / half;
    return (ease || EZ.none)(u <= 1 ? u : 2 - u);
  };
  const str = (v, d) => (v === undefined || v === null ? d : String(v));
  const num = (v, d) => {
    const n = Number(v);
    return v === '' || v === null || v === undefined || !Number.isFinite(n) ? d : n;
  };
  const pick = (v, list, d) => (list.indexOf(v) >= 0 ? v : d);
  const hex = (v, d) => (typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v) ? v : d);
  const rgbOf = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  const hexMix = (a, b, w) => {
    const x = rgbOf(a), y = rgbOf(b);
    return 'rgb(' + x.map((v, i) => Math.round(v * w + y[i] * (1 - w))).join(',') + ')';
  };
  const alpha = (c, a) => 'rgba(' + rgbOf(c).join(',') + ',' + a + ')';
  const RTL_RE = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/;
  const dirOf = (s) => {
    const m = String(s).match(/[A-Za-z\u00c0-\u024f\u0370-\u03ff\u0400-\u04ff\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/);
    return m && RTL_RE.test(m[0]) ? 'rtl' : 'ltr';
  };
  const isRtl = (s) => dirOf(s) === 'rtl';
  const bidi = (s) => ({ direction: dirOf(s), unicodeBidi: 'plaintext' });
  const lsp = (s, v) => (RTL_RE.test(String(s)) ? 0 : v);
  const caps = (s) => (RTL_RE.test(String(s)) ? 'none' : 'uppercase');
  const sideRight = (v, s) => (v === 'right' ? true : v === 'left' ? false : isRtl(s));
  const HF_ACCENT = { green: '#71f5a7', blue: '#61a8ff', violet: '#c5a3ff' };
`;

// ── propSchema builders (labels are Arabic, like the existing motion pack) ──
export const text = (key, label, defaultValue) => ({ key, type: 'text', defaultValue, label });
export const color = (key, label, defaultValue) => ({ key, type: 'color', defaultValue, label });
export const bool = (key, label, defaultValue) => ({ key, type: 'boolean', defaultValue, label });
export const number = (key, label, defaultValue, min, max, step) => ({
  key, type: 'number', defaultValue, label, min, max, ...(step !== undefined ? { step } : {}),
});
export const select = (key, label, defaultValue, options) => ({ key, type: 'select', defaultValue, label, options });

export const ACCENT_OPTIONS = [
  { label: 'أخضر', value: 'green' },
  { label: 'أزرق', value: 'blue' },
  { label: 'بنفسجي', value: 'violet' },
];
export const EXIT_OPTIONS = [
  { label: 'بدون خروج', value: 'none' },
  { label: 'تلاشٍ', value: 'fade' },
  { label: 'صعود مع تلاشٍ', value: 'up' },
];
export const SIDE_OPTIONS = [
  { label: 'تلقائي حسب اتجاه النص', value: 'auto' },
  { label: 'يسار', value: 'left' },
  { label: 'يمين', value: 'right' },
];
export const SCHEME_OPTIONS = [
  { label: 'داكن (نص فاتح)', value: 'dark' },
  { label: 'فاتح (نص داكن)', value: 'light' },
];

// ── Batch 2 (Arabic-first) additions ──
// Batch 2 stacks lead with Cairo (bundled offline) so Arabic never waits on a web
// font; the Latin catalog face follows for handles and numbers.
export const AR_SANS = 'Cairo, Inter, Segoe UI, Arial, system-ui, sans-serif';
export const AR_MONO = 'Cairo, Space Mono, ui-monospace, monospace, Segoe UI, Arial';

// Pasted after PRELUDE in batch 2 templates: Arabic-Indic numerals on request
// (`numerals: 'arabic'`), Arabic-Indic input digits accepted, and hex mixing.
export const AR_PRELUDE = String.raw`
  const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
  const arabicDigits = p.numerals === 'arabic';
  const digits = (s) => (arabicDigits
    ? String(s).replace(/[0-9]/g, (d) => AR_DIGITS[Number(d)]).replace(/([٠-٩])([.,])(?=[٠-٩])/g, (m, d, sep) => d + (sep === '.' ? '٫' : '٬')).replace(/%/g, '٪')
    : String(s));
  const latinDigits = (s) => String(s).replace(/[٠-٩]/g, (d) => String(AR_DIGITS.indexOf(d))).replace(/٫/g, '.').replace(/٬/g, ',');
  const hexOf = (rgb) => '#' + rgb.map((v) => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('');
  const mixHex = (a, b, w) => hexOf(rgbOf(a).map((v, i) => v * w + rgbOf(b)[i] * (1 - w)));
`;

export const NUMERAL_OPTIONS = [
  { label: 'لاتينية 123', value: 'latin' },
  { label: 'عربية ١٢٣', value: 'arabic' },
];
export const numerals = () => select('numerals', 'شكل الأرقام', 'latin', NUMERAL_OPTIONS);

export const accent = (defaultValue = 'green') => select('accent', 'لون التمييز', defaultValue, ACCENT_OPTIONS);
export const exit = () => select('exit', 'حركة الخروج', 'none', EXIT_OPTIONS);
export const side = () => select('side', 'جهة الشريط', 'auto', SIDE_OPTIONS);

/**
 * One ported template. `hf` is the HyperFrames registry item name, `seconds` its
 * upstream duration; props are derived from the schema defaults so the two can
 * never drift.
 */
export function template({ hf, hfType, id, name, desc, category, seconds, width = 1920, height = 1080, schema, code }) {
  return {
    hf,
    hfType,
    id,
    name,
    desc,
    category,
    width,
    height,
    durationInFrames: Math.round(seconds * FPS),
    props: Object.fromEntries(schema.map((spec) => [spec.key, spec.defaultValue])),
    propSchema: schema,
    code,
  };
}
