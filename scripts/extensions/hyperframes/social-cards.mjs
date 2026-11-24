// HyperFrames social frames: social-proof-card (vertical app-store end card),
// testimonial-card (rating + quote + attribution) and x-follow-card (follower
// stat card). No avatars or logos are shipped: avatars are initials or plain
// shapes. Card internals mirror for RTL; handles stay Latin (LTR, isolated).
import { AR_PRELUDE, AR_SANS, PRELUDE, bool, color, number, numerals, side, template, text } from './runtime.mjs';

export const SOCIAL_CARDS = [
  template({
    hf: 'social-proof-card', hfType: 'component', id: 'hf-social-proof-card', category: 'call-to-action', seconds: 4, width: 1080, height: 1920,
    name: 'كارت ثقة ودعوة للتحميل — Social Proof Card',
    desc: 'كارت ختامي رأسي للريلز والتيك توك: اسم البراند، خمس نجوم بتنط ورا بعض، جملة إثبات، تلات مميزات بأيقونات، وزرار دعوة في الآخر.',
    schema: [
      text('brand', 'اسم البراند', 'صُنّاع'),
      text('proof', 'جملة الإثبات', 'أكتر من 12,000 صانع محتوى'),
      text('f1', 'الميزة الأولى (| = سطر جديد)', 'اكتب|سكريبتك بسهولة'),
      text('f2', 'الميزة التانية (| = سطر جديد)', 'صدّر|بجودة عالية'),
      text('f3', 'الميزة التالتة (| = سطر جديد)', 'امتلك|شغلك كله'),
      text('cta', 'نص الزرار', 'ابدأ ببلاش دلوقتي'),
      color('bgColor', 'لون الخلفية', '#f9f2e7'),
      color('textColor', 'لون النص', '#1c3a34'),
      color('accentColor', 'لون الأيقونات', '#185450'),
      color('ctaColor', 'لون الزرار', '#3ce6ac'),
    ],
    code: String.raw`const HfSocialProofCard = ({ item }) => {
${PRELUDE}${AR_PRELUDE}
  const cut = (v, d, max) => { const s = str(v, d).trim(); return Array.from(s || d).slice(0, max).join(''); };
  const brand = cut(p.brand, 'صُنّاع', 26), proof = cut(p.proof, 'أكتر من 12,000 صانع محتوى', 34), cta = cut(p.cta, 'ابدأ ببلاش دلوقتي', 30);
  const feats = [cut(p.f1, 'اكتب|سكريبتك بسهولة', 30), cut(p.f2, 'صدّر|بجودة عالية', 30), cut(p.f3, 'امتلك|شغلك كله', 30)];
  const bg = hex(p.bgColor, '#f9f2e7'), fg = hex(p.textColor, '#1c3a34'), acc = hex(p.accentColor, '#185450'), ctaBg = hex(p.ctaColor, '#3ce6ac');
  const rtl = isRtl(brand + proof + feats.join(''));
  const rise = (at, dur, dy) => { const k = tw(at, dur, EZ.p2o); return { opacity: k, transform: 'translateY(' + mix(dy * ch, 0, k) + 'px)' }; };
  const pop = (at, dur, from, s) => { const k = tw(at, dur, EZ.bo(s)); return { opacity: k01(tw(at, dur, EZ.p2o)), transform: 'scale(' + mix(from, 1, k) + ')' }; };
  const STAR = 'M12 0 L15 8.2 L23.4 8.2 L16.6 13.4 L19.2 21.8 L12 16.8 L4.8 21.8 L7.4 13.4 L0.6 8.2 L9 8.2 Z';
  const ICONS = [
    ['0 0 24 24', 'M3 17.2 V21 h3.8 L18 9.8 l-3.8-3.8 L3 17.2 Z M20.7 7.1 c0.4-0.4 0.4-1 0-1.4 l-2.4-2.4 c-0.4-0.4-1-0.4-1.4 0 l-1.8 1.8 3.8 3.8 1.8-1.8 Z'],
    ['0 0 24 22', 'M12 21 C12 21 1 14.4 1 7.6 C1 3.9 3.9 1 7.5 1 C9.4 1 11.1 1.9 12 3.3 C12.9 1.9 14.6 1 16.5 1 C20.1 1 23 3.9 23 7.6 C23 14.4 12 21 12 21 Z'],
    ['0 0 24 24', 'M12 2 C6.5 2 2 6.5 2 12 s4.5 10 10 10 c0.9 0 1.6-0.7 1.6-1.6 c0-0.4-0.2-0.8-0.4-1.1 c-0.3-0.3-0.4-0.7-0.4-1.1 c0-0.9 0.7-1.6 1.6-1.6 H16 c3.3 0 6-2.7 6-6 C22 6 17.5 2 12 2 Z M6.5 12 a1.5 1.5 0 1 1 0-3 a1.5 1.5 0 0 1 0 3 Z M9.5 8 a1.5 1.5 0 1 1 0-3 a1.5 1.5 0 0 1 0 3 Z M14.5 8 a1.5 1.5 0 1 1 0-3 a1.5 1.5 0 0 1 0 3 Z M17.5 12 a1.5 1.5 0 1 1 0-3 a1.5 1.5 0 0 1 0 3 Z'],
  ];
  const fontFamily = '${AR_SANS}';
  return (
    <AbsoluteFill style={{ pointerEvents: 'none', fontFamily, background: bg, color: fg, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 4.2 * ch, textAlign: 'center', direction: rtl ? 'rtl' : 'ltr' }}>
        <div style={{ fontWeight: 700, fontSize: Math.min(9 * cm, 7 * ch), lineHeight: 1.3, color: mixHex(fg, '#000000', 0.88), letterSpacing: lsp(brand, '-0.01em'), ...bidi(brand), ...rise(0.25, 0.4, 1.6) }}>{brand}</div>
        <div style={{ display: 'flex', gap: 1.6 * cm }}>
          {[0, 1, 2, 3, 4].map((i) => (
            <svg key={i} viewBox="0 0 24 23" style={{ width: 5.4 * cm, height: 5.2 * cm, ...pop(0.55 + i * 0.08, 0.3, 0.4, 2.4) }}><path d={STAR} fill="#f5b942" /></svg>
          ))}
        </div>
        <div style={{ fontWeight: 600, fontSize: Math.min(4.2 * cm, 3.4 * ch), lineHeight: 1.4, color: acc, ...bidi(proof), ...rise(1.05, 0.35, 1.2) }}>{proof}</div>
        <div style={{ display: 'flex', gap: 8 * cm, marginTop: ch }}>
          {feats.map((f, i) => (
            <div key={i} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1.6 * ch, ...rise(1.3 + i * 0.15, 0.4, 1.6) }}>
              <div style={{ width: 12 * cm, height: 12 * cm, borderRadius: '50%', background: acc, display: 'grid', placeItems: 'center' }}>
                <svg viewBox={ICONS[i][0]} style={{ width: '46%', height: '46%' }}><path d={ICONS[i][1]} fill={bg} fillRule="evenodd" /></svg>
              </div>
              <div style={{ fontSize: Math.min(3.4 * cm, 2.8 * ch), lineHeight: 1.45, color: mixHex(fg, acc, 0.6) }}>
                {f.split('|').map((line, l) => <div key={l} style={{ whiteSpace: 'nowrap', ...bidi(line) }}>{line}</div>)}
              </div>
            </div>
          ))}
        </div>
        <div style={{ marginTop: 2.4 * ch, padding: 2.4 * ch + 'px ' + 9 * cm + 'px', borderRadius: 100 * cm, background: ctaBg, color: '#0d3b2b', fontWeight: 700, fontSize: Math.min(4.6 * cm, 3.8 * ch), lineHeight: 1.3, whiteSpace: 'nowrap', ...bidi(cta), ...pop(1.95, 0.45, 0.85, 1.8) }}>{cta}</div>
      </div>
    </AbsoluteFill>
  );
};`,
  }),
  template({
    hf: 'testimonial-card', hfType: 'component', id: 'hf-testimonial-card', category: 'quote-cards', seconds: 4,
    name: 'كارت رأي عميل — Testimonial Card',
    desc: 'كارت رأي بتقييم نجوم يتملا بالكسر، والجملة بتطلع الأول، وبعدها الصورة بالحروف الأولى والاسم والحساب ورا بعض. الكارت بيتعكس للعربي.',
    schema: [
      text('quote', 'الرأي', 'البرنامج ده وفّر علينا نص وقت المونتاج.'),
      text('author', 'الاسم', 'منى عبد الرحمن'),
      text('handle', 'الحساب', '@mona.edits'),
      number('rating', 'التقييم من 5', 5, 0, 5, 0.1),
      side(),
      numerals(),
      bool('showBg', 'إظهار الخلفية', true),
      color('bgColor', 'لون الخلفية', '#070a12'),
      color('cardColor', 'لون الكارت', '#151c2c'),
      color('textColor', 'لون النص', '#f8fafc'),
    ],
    code: String.raw`const HfTestimonialCard = ({ item }) => {
${PRELUDE}${AR_PRELUDE}
  const quote = str(p.quote, 'البرنامج ده وفّر علينا نص وقت المونتاج.');
  const author = str(p.author, 'منى عبد الرحمن'), handle = str(p.handle, '@mona.edits');
  const rating = clamp(num(p.rating, 5), 0, 5);
  const R = sideRight(p.side, quote + author);
  const bg = hex(p.bgColor, '#070a12'), surface = hex(p.cardColor, '#151c2c'), fg = hex(p.textColor, '#f8fafc');
  const muted = mixHex(fg, surface, 0.64), border = mixHex(fg, surface, 0.18);
  const words = author.trim().split(/\s+/).filter(Boolean);
  const initials = !words.length ? '?' : isRtl(author) ? Array.from(words[0])[0] : words.slice(0, 2).map((w) => Array.from(w)[0].toUpperCase()).join('');
  const ratingText = digits((Number.isInteger(rating) ? String(rating) : rating.toFixed(1)) + ' / 5');
  const sc = D < 1.95 ? D / 1.95 : 1;
  const OUT = 0.45 * sc, OUT_START = 1.5 * sc + Math.max(0, D - 1.95 * sc);
  const proof = tw(0.12 * sc, 0.7 * sc, EZ.p2o);
  const attr = (i) => tw((0.82 + 0.06 * i) * sc, 0.56 * sc, EZ.p2o);
  const rise = (k, dy) => ({ opacity: k, transform: 'translateY(' + mix(dy, 0, k) + '%)' });
  const out = tw(OUT_START, OUT, EZ.p2i);
  const m = (v) => Math.min(v * cw, v * ch);
  const align = R ? 'right' : 'left';
  const fontFamily = '${AR_SANS}';
  return (
    <AbsoluteFill style={{ pointerEvents: 'none', fontFamily, color: fg, background: p.showBg === false ? 'transparent' : bg, display: 'grid', placeItems: 'center', padding: 6 * ch + 'px ' + 6 * cw + 'px' }}>
      <div data-hf-side={R ? 'right' : 'left'} style={{ width: Math.min(86 * cw, 128 * ch), display: 'grid', gap: m(4.6), padding: m(6.5), overflow: 'hidden', border: 0.16 * ch + 'px solid ' + border, borderRadius: 28, background: surface, boxShadow: '0 ' + 3 * ch + 'px ' + 8 * ch + 'px ' + alpha(bg, 0.68), direction: R ? 'rtl' : 'ltr', opacity: 1 - out }}>
        <div style={{ display: 'grid', gap: m(3.2), ...rise(proof, 18) }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: m(2), width: 'max-content', color: muted, fontSize: m(2.4), fontWeight: 650, lineHeight: 1 }}>
            <span style={{ position: 'relative', display: 'inline-block', fontSize: m(3.4), letterSpacing: '0.18em', lineHeight: 1, whiteSpace: 'nowrap', direction: 'ltr' }}>
              ★★★★★
              <span style={{ position: 'absolute', top: 0, bottom: 0, [R ? 'right' : 'left']: 0, width: rating * 20 + '%', overflow: 'hidden', color: fg }}>
                <span style={{ position: 'absolute', top: 0, [R ? 'right' : 'left']: 0 }}>★★★★★</span>
              </span>
            </span>
            <span style={{ direction: 'ltr', unicodeBidi: 'isolate', fontVariantNumeric: 'tabular-nums' }}>{ratingText}</span>
          </div>
          <div style={{ margin: 0, fontSize: m(5.2), fontWeight: 650, lineHeight: isRtl(quote) ? 1.6 : 1.23, letterSpacing: lsp(quote, '-0.025em'), textWrap: 'balance', textAlign: align, ...bidi(quote) }}>{quote}</div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'auto minmax(0, 1fr)', gridTemplateRows: 'auto auto', columnGap: m(2.7), rowGap: m(0.65), alignItems: 'center' }}>
          <div style={{ gridRow: '1 / span 2', width: m(8.4), aspectRatio: '1', borderRadius: '50%', display: 'grid', placeItems: 'center', border: 0.16 * ch + 'px solid ' + alpha(fg, 0.2), background: mixHex(fg, surface, 0.72), color: bg, fontSize: m(2.65), fontWeight: 780, letterSpacing: lsp(initials, '0.03em'), lineHeight: 1.2, ...bidi(initials), ...rise(attr(0), 34) }}>{initials}</div>
          <div style={{ alignSelf: 'end', fontSize: m(3.2), fontWeight: 700, lineHeight: isRtl(author) ? 1.35 : 1.08, textAlign: align, ...bidi(author), ...rise(attr(1), 34) }}>{author}</div>
          <div style={{ alignSelf: 'start', color: muted, fontSize: m(2.35), lineHeight: 1.15, textAlign: align, ...bidi(handle), ...rise(attr(2), 34) }}>{handle}</div>
        </div>
      </div>
    </AbsoluteFill>
  );
};`,
  }),
  template({
    hf: 'x-follow-card', hfType: 'component', id: 'hf-x-follow-card', category: 'social-ui', seconds: 5,
    name: 'كارت تابعنا بعدد المتابعين — Follow Card',
    desc: 'كارت متابعة داكن: صورة الحساب والاسم والحساب وزرار «تابعنا»، ورقم المتابعين بينط لفوق، وصف دواير المتابعين بيظهر ورا بعض. بيتعكس للعربي.',
    schema: [
      text('name', 'اسم الحساب', 'قناة صُنّاع'),
      text('handle', 'الحساب', '@sonnaa_eg'),
      text('bio', 'الوصف', 'تابعنا عشان تبقى أول واحد يعرف الجديد'),
      text('stat', 'عدد المتابعين', '30.6'),
      text('statLabel', 'كلمة بعد الرقم', 'ألف متابع'),
      text('followLabel', 'نص الزرار', 'تابعنا'),
      side(),
      numerals(),
      number('scale', 'الحجم %', 100, 40, 160, 5),
      color('cardColor', 'لون الكارت', '#0f172a'),
    ],
    code: String.raw`const HfXFollowCard = ({ item }) => {
${PRELUDE}${AR_PRELUDE}
  const name = str(p.name, 'قناة صُنّاع'), handle = str(p.handle, '@sonnaa_eg'), bio = str(p.bio, 'تابعنا عشان تبقى أول واحد يعرف الجديد');
  const stat = digits(str(p.stat, '30.6')), statLabel = str(p.statLabel, 'ألف متابع'), follow = str(p.followLabel, 'تابعنا');
  const R = sideRight(p.side, name + bio);
  const card = hex(p.cardColor, '#0f172a');
  const s = (Math.min(W / 1920, H / 1080) * 1.9 * clamp(num(p.scale, 100), 40, 160)) / 100;
  const st = tw(0.5, 0.46, EZ.bo(1.6));
  const av = (i) => tw(0.72 + 0.05 * i, 0.28, EZ.p2o);
  const fontFamily = '${AR_SANS}';
  return (
    <AbsoluteFill style={{ pointerEvents: 'none', fontFamily, display: 'grid', placeItems: 'center' }}>
      <div data-hf-side={R ? 'right' : 'left'} style={{ width: 700 * s, padding: 34 * s, borderRadius: 30 * s, background: card, color: '#ffffff', boxShadow: '0 ' + 28 * s + 'px ' + 80 * s + 'px rgba(15,23,42,0.2)', direction: R ? 'rtl' : 'ltr', textAlign: R ? 'right' : 'left' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 * s }}>
          <div style={{ width: 70 * s, height: 70 * s, flexShrink: 0, borderRadius: 22 * s, background: 'rgba(255,255,255,0.72)' }} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 36 * s, fontWeight: 700, lineHeight: isRtl(name) ? 1.35 : 1.1, letterSpacing: lsp(name, '-0.04em'), whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', ...bidi(name) }}>{name}</div>
            <div style={{ marginTop: 2 * s, fontSize: 18 * s, color: '#94a3b8', ...bidi(handle) }}>{handle}</div>
          </div>
          <div style={{ flexShrink: 0, padding: 10 * s + 'px ' + 24 * s + 'px', borderRadius: 999, background: '#ffffff', color: card, fontSize: 20 * s, fontWeight: 700, lineHeight: 1.3, letterSpacing: lsp(follow, '-0.01em'), ...bidi(follow) }}>{follow}</div>
        </div>
        <div style={{ marginTop: 18 * s, fontSize: 19 * s, lineHeight: 1.5, color: 'rgba(255,255,255,0.72)', ...bidi(bio) }}>{bio}</div>
        <div style={{ marginTop: 22 * s, display: 'flex', alignItems: 'baseline', gap: 14 * s, opacity: k01(st), transform: 'translateY(' + mix(28, 0, st) * s + 'px)' }}>
          <span style={{ fontSize: 82 * s, fontWeight: 900, lineHeight: 1.1, letterSpacing: lsp(stat, '-0.08em'), direction: 'ltr', unicodeBidi: 'isolate' }}>{stat}</span>
          {statLabel ? <span style={{ fontSize: 28 * s, fontWeight: 600, color: 'rgba(255,255,255,0.72)', ...bidi(statLabel) }}>{statLabel}</span> : null}
        </div>
        <div style={{ marginTop: 18 * s, display: 'flex', paddingInlineStart: 10 * s }}>
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <span key={i} style={{ width: 46 * s, height: 46 * s, borderRadius: 999, border: 3 * s + 'px solid ' + card, marginInlineStart: -10 * s, background: i === 0 ? 'rgba(255,255,255,0.72)' : 'rgba(255,255,255,0.45)', opacity: av(i), transform: 'translateY(' + mix(18, 0, av(i)) * s + 'px)' }} />
          ))}
        </div>
      </div>
    </AbsoluteFill>
  );
};`,
  }),
];
