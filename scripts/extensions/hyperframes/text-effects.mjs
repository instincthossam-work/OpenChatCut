// HyperFrames character-level text effects: typewriter, scramble-reveal,
// split-flap-board. Arabic letters must stay joined, so RTL text is revealed as
// whole-string slices (typewriter), scrambled with Arabic stand-in letters in a
// single run (scramble), or laid out right-to-left with an Arabic flap drum.
import { PRELUDE, accent, bool, color, exit, number, select, template, text } from './runtime.mjs';

const MONO = 'Space Mono, Cairo, ui-monospace, monospace, Segoe UI, Arial';

export const TEXT_EFFECTS = [
  template({
    hf: 'typewriter', hfType: 'component', id: 'hf-typewriter', category: 'text-effects', seconds: 3,
    name: 'آلة كاتبة بمؤشر وامض — Typewriter',
    desc: 'كتابة النص حرفاً حرفاً على 28 خطوة مع مؤشر يومض بإيقاع ثابت. يعمل مع العربية من اليمين إلى اليسار.',
    schema: [
      text('text', 'النص', 'hyperframes add typewriter'),
      select('tone', 'لون النص', 'ink', [
        { label: 'حبر داكن', value: 'ink' },
        { label: 'ورقي فاتح', value: 'paper' },
        { label: 'لون التمييز', value: 'accent' },
      ]),
      select('caret', 'شكل المؤشر', 'line', [
        { label: 'خط', value: 'line' },
        { label: 'مربع', value: 'block' },
        { label: 'بدون', value: 'none' },
      ]),
      number('fontSize', 'حجم الخط', 42, 16, 160, 1),
      number('start', 'بداية الكتابة (ث)', 0.3, 0, 10, 0.1),
      bool('showBg', 'إظهار الخلفية', true),
      color('bgColor', 'لون الخلفية', '#fafafa'),
    ],
    code: String.raw`const HfTypewriter = ({ item }) => {
${PRELUDE}
  const textValue = str(p.text, 'hyperframes add typewriter') || 'hyperframes add typewriter';
  const tone = pick(p.tone, ['ink', 'paper', 'accent'], 'ink');
  const color = { ink: '#18181b', paper: '#fafafa', accent: '#34d399' }[tone];
  const caret = pick(p.caret, ['line', 'block', 'none'], 'line');
  const size = clamp(num(p.fontSize, 42), 16, 160);
  const start = Math.max(0, num(p.start, 0.3));
  const chars = Array.from(textValue);
  const progress = Math.floor(tw(start, 1.2) * 28) / 28;
  const shown = chars.slice(0, Math.round(chars.length * progress)).join('');
  const blinkT = t - (start + 0.2);
  const leg = blinkT > 0 && blinkT < 8 * 0.24 ? Math.floor(blinkT / 0.24) : -1;
  const u = leg >= 0 ? blinkT / 0.24 - leg : 0;
  const caretOpacity = leg < 0 ? 1 : mix(1, 0.2, leg % 2 === 0 ? u : 1 - u);
  const fontFamily = '${MONO}';
  const caretEl = caret === 'none' ? null : <i style={{ display: 'block', flexShrink: 0, width: caret === 'block' ? size * 0.52 : 3, height: size, borderRadius: 999, background: color, opacity: caretOpacity }} />;
  return (
    <AbsoluteFill style={{ pointerEvents: 'none', background: p.showBg === false ? 'transparent' : hex(p.bgColor, '#fafafa'), display: 'grid', placeItems: 'center' }}>
      <div style={{ position: 'relative', fontFamily, fontSize: size, fontWeight: 800, lineHeight: isRtl(textValue) ? 1.5 : 1, letterSpacing: lsp(textValue, '-0.04em'), color, whiteSpace: 'pre', ...bidi(textValue) }}>
        <span style={{ visibility: 'hidden', paddingInlineEnd: caretEl ? 4 + (caret === 'block' ? size * 0.52 : 3) : 0 }}>{textValue}</span>
        <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', gap: 4 }}>
          <span>{shown}</span>
          {caretEl}
        </div>
      </div>
    </AbsoluteFill>
  );
};`,
  }),
  template({
    hf: 'scramble-reveal', hfType: 'component', id: 'hf-scramble-reveal', category: 'text-effects', seconds: 3,
    name: 'كشف بأسلوب الهاكر — Scramble Reveal',
    desc: 'نص يتبدّل برموز عشوائية ثابتة البذرة ثم يثبت حرفاً بعد حرف من البداية إلى النهاية داخل نافذة طرفية. للنص العربي تُستخدم حروف عربية بديلة.',
    schema: [
      text('text', 'النص', 'HYPERFRAMES'),
      accent(),
      select('style', 'النمط', 'terminal', [
        { label: 'نافذة طرفية', value: 'terminal' },
        { label: 'نظيف بلا إطار', value: 'clean' },
      ]),
      exit(),
    ],
    code: String.raw`const HfScrambleReveal = ({ item }) => {
${PRELUDE}
  const textValue = str(p.text, 'HYPERFRAMES');
  const chars = Array.from(textValue);
  const len = Math.max(1, chars.length);
  const A = HF_ACCENT[pick(p.accent, ['green', 'blue', 'violet'], 'green')];
  const clean = p.style === 'clean';
  const exitMode = pick(p.exit, ['none', 'fade', 'up'], 'none');
  const s = D < 1.65 + (exitMode === 'none' ? 0 : 0.45) ? D / (1.65 + (exitMode === 'none' ? 0 : 0.45)) : 1;
  const IN = 1.65 * s, OUT = exitMode === 'none' ? 0 : 0.45 * s, ARRIVAL = 0.42 * s, LOCK_TAIL = 0.15 * s;
  const HOLD = Math.max(0, D - IN - OUT), OUT_START = IN + HOLD;
  const lastFrame = Math.max(1, Math.round(Math.max(0, IN - LOCK_TAIL) * 30));
  const firstLock = Math.min(lastFrame, Math.max(1, Math.round(0.2 * 30 * s)));
  const locks = chars.map((c, i) => (/\s/.test(c) ? 0 : Math.round(firstLock + (len <= 1 ? 1 : i / (len - 1)) * (lastFrame - firstLock))));
  const LATIN = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#$%&*+?<>';
  const ARABIC = 'ابتثجحخدذرزسشصضطظعغفقكلمنهوي';
  const target = Math.min(lastFrame, Math.floor(t * 30));
  let state = 0x27c0ffee;
  let row = textValue;
  for (let f = 0; f <= target; f += 1) {
    row = chars.map((c, i) => {
      if (/\s/.test(c) || f >= locks[i]) return c;
      state = (Math.imul(1664525, state) + 1013904223) >>> 0;
      const set = RTL_RE.test(c) ? ARABIC : LATIN;
      const g = set[state % set.length];
      return g === c ? set[(set.indexOf(g) + 1) % set.length] : g;
    }).join('');
  }
  const rtl = isRtl(textValue);
  const sx = rtl ? -1 : 1;
  const arrive = tw(0, ARRIVAL, EZ.p2o);
  const out = exitMode === 'none' ? 0 : tw(OUT_START, OUT, EZ.p2i);
  const x = sx * (mix(-4 * cw, 0, tw(0, ARRIVAL, EZ.p3o)) + (exitMode === 'up' ? 5 * cw * out : 0));
  const y = mix(2.4 * ch, 0, tw(0, ARRIVAL, EZ.sio)) - 0.55 * ch * yoyo(IN, Math.max(0, HOLD - 0.3) / 2, EZ.sio) + (exitMode === 'up' ? -3.5 * ch * tw(OUT_START, OUT, EZ.sio) : 0);
  // Upstream size, capped so the mono run (+ the ">_" prefix) fits inside the shell padding.
  const fit = ((clean ? 84 : 78) * cw) / (len * 0.66 + (clean ? 0 : 1.1));
  const fontSize = Math.min(Math.min(11, 118 / len) * cw, 24 * ch, fit);
  const fontFamily = '${MONO}';
  return (
    <AbsoluteFill style={{ pointerEvents: 'none', display: 'grid', placeItems: 'center', fontFamily, color: '#f8fafc' }}>
      <div style={{ width: 88 * cw, opacity: arrive * (1 - out), transform: 'translate(' + x + 'px,' + y + 'px)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', direction: rtl ? 'rtl' : 'ltr', minHeight: (clean ? 26 : 34) * ch, padding: clean ? 3 * ch + 'px ' + 2 * cw + 'px' : 5 * ch + 'px ' + 5 * cw + 'px', boxSizing: 'border-box', border: clean ? '0.16vmin solid transparent' : 0.16 * cm + 'px solid ' + hexMix(A, '#475569', 0.58), borderRadius: 2.4 * cm, background: clean ? 'transparent' : hexMix('#0b1016', A, 0.92), boxShadow: clean ? 'none' : '0 ' + 3.5 * ch + 'px ' + 10 * ch + 'px rgba(0,0,0,0.42), inset 0 0 ' + 4 * ch + 'px ' + alpha(A, 0.07) }}>
          {clean ? null : <span style={{ marginInlineEnd: 1.8 * cw, color: hexMix(A, '#ffffff', 0.78), fontSize: fontSize * 0.74, fontWeight: 700, lineHeight: 1, opacity: 0.78, direction: 'ltr' }}>{'>_'}</span>}
          <span style={{ color: A, fontSize, fontWeight: 780, lineHeight: rtl ? 1.4 : 1, letterSpacing: lsp(textValue, '0.055em'), whiteSpace: 'pre', overflow: 'hidden', textAlign: 'center', textShadow: '0 0 ' + 2.8 * ch + 'px ' + alpha(A, 0.34), ...bidi(textValue) }}>{row}</span>
        </div>
      </div>
    </AbsoluteFill>
  );
};`,
  }),
  template({
    hf: 'split-flap-board', hfType: 'block', id: 'hf-split-flap-board', category: 'text-effects', seconds: 3.5,
    name: 'لوحة مطار متقلبة — Split-Flap Board',
    desc: 'لوحة مغادرة ميكانيكية: كل خانة تقلب أحرفها بالتتابع حتى تصل إلى حرفها الهدف، فيظهر النص كشلال ميكانيكي. للنص العربي تُرتب الخانات من اليمين وتستخدم أبجدية عربية.',
    schema: [
      text('boardText', 'نص اللوحة', 'NOW BOARDING'),
      text('flapAlphabet', 'أبجدية القلب (للنص اللاتيني)', " ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.,'"),
      number('flipDuration', 'مدة القلبة (ث)', 0.09, 0.03, 1.2, 0.01),
      number('cellStagger', 'تأخير كل خانة (ث)', 0.05, 0, 0.5, 0.01),
      number('cellCount', 'عدد الخانات', 12, 1, 24, 1),
      color('glyphColor', 'لون الحروف', '#f4efe2'),
    ],
    code: String.raw`const HfSplitFlapBoard = ({ item }) => {
${PRELUDE}
  const n = Math.round(clamp(num(p.cellCount, 12), 1, 24));
  const raw = str(p.boardText, 'NOW BOARDING').toUpperCase();
  const rtl = isRtl(raw);
  const DEFAULT_A = " ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.,'";
  const userA = str(p.flapAlphabet, DEFAULT_A);
  const A = Array.from(rtl ? ' ابتثجحخدذرزسشصضطظعغفقكلمنهويةىءأإآؤئ0123456789.،' : userA.length >= 2 ? userA : DEFAULT_A);
  const N = A.length;
  const letters = Array.from(raw).slice(0, n);
  const lead = Math.floor((n - letters.length) / 2);
  const steps = Array.from({ length: n }, (_, i) => {
    const c = letters[i - lead];
    const k = c === undefined ? 0 : A.indexOf(c);
    return k < 0 ? 0 : k;
  });
  const flip = clamp(num(p.flipDuration, 0.09), 0.03, 1.2);
  const stagger = clamp(num(p.cellStagger, 0.05), 0, 0.5);
  const cwid = Math.min(130, Math.floor((1680 - (n - 1) * 10) / n));
  const chh = Math.round(cwid * 1.45);
  const glyph = hex(p.glyphColor, '#f4efe2');
  const fontFamily = 'ui-monospace, monospace, Segoe UI, Arial';
  const face = (top, bg, extra, content, lower) => (
    <div style={{ position: 'absolute', left: 0, width: '100%', height: '50%', top: top ? 0 : '50%', overflow: 'hidden', borderRadius: top ? '9px 9px 0 0' : '0 0 9px 9px', background: bg, ...extra }}>
      <span style={{ position: 'absolute', left: 0, width: '100%', height: chh, lineHeight: chh + 'px', top: lower ? -Math.round(chh / 2) : 0, fontSize: Math.round(cwid * 0.78), fontWeight: 700, color: glyph, whiteSpace: 'pre', textAlign: 'center' }}>{content}</span>
    </div>
  );
  const TOP = 'linear-gradient(180deg, #26272c, #1a1b1f)', BOT = 'linear-gradient(180deg, #191a1e, #232429)';
  return (
    <AbsoluteFill style={{ background: 'radial-gradient(120% 90% at 50% 42%, #23242a 0%, #121317 62%, #0a0a0c 100%), #0a0a0c', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ display: 'flex', direction: rtl ? 'rtl' : 'ltr', gap: 10, fontFamily }}>
        {steps.map((target, i) => {
          const local = t - i * stagger;
          const rawSteps = local <= 0 ? 0 : local / flip;
          let count = Math.floor(rawSteps), q = rawSteps - count;
          if (count >= target) { count = target; q = 0; }
          const outC = A[count % N], inC = A[(count + 1) % N];
          const flipping = count < target && q > 0;
          const theta = 180 * q * q;
          const shade = 1 - 0.5 * Math.sin(theta * Math.PI / 180);
          return (
            <div key={i} style={{ position: 'relative', width: cwid, height: chh, perspective: 900, borderRadius: 9, background: '#0c0c0e', boxShadow: '0 18px 34px rgba(0,0,0,.55), 0 0 0 1px rgba(255,255,255,.05)' }}>
              {face(true, TOP, {}, flipping ? inC : outC, false)}
              {face(false, BOT, {}, outC, true)}
              {flipping && theta < 90 ? face(true, TOP, { zIndex: 3, transformOrigin: '50% 100%', backfaceVisibility: 'hidden', transform: 'rotateX(' + -theta + 'deg)', filter: 'brightness(' + shade.toFixed(3) + ')' }, outC, false) : null}
              {flipping && theta >= 90 ? face(false, BOT, { zIndex: 3, transformOrigin: '50% 0%', backfaceVisibility: 'hidden', transform: 'rotateX(' + (180 - theta) + 'deg)', filter: 'brightness(' + shade.toFixed(3) + ')' }, inC, true) : null}
              <div style={{ position: 'absolute', left: 0, right: 0, top: '50%', height: 3, marginTop: -1.5, background: '#050506', zIndex: 4 }} />
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};`,
  }),
];
