// HyperFrames broadcast pieces: lt-neon-border (arc-of-light lower third) and
// news-ticker (live label + headline ribbon + scrolling crawl).
import { PRELUDE, color, number, select, side, template, text } from './runtime.mjs';

export const BROADCAST = [
  template({
    hf: 'lt-neon-border', hfType: 'block', id: 'hf-lt-neon-border', category: 'lower-thirds', seconds: 4.8,
    name: 'شريط تعريف بإطار نيون — Neon Border',
    desc: 'لوحة اسم داكنة يدور حول حوافها قوسان من الضوء ويقفزان من زاوية لأخرى مع توهج ناعم متعدد الطبقات.',
    schema: [
      text('name', 'الاسم', 'Dr. Maya Chen'),
      text('role', 'الصفة', 'Host · Neuroscientist'),
      color('accent', 'لون النيون', '#cc9149'),
      select('movement', 'نمط الحركة', 'step', [
        { label: 'قفز بين الزوايا', value: 'step' },
        { label: 'انزلاق ناعم', value: 'glide' },
      ]),
      number('speed', 'السرعة (زاوية/ثانية)', 1.6, 0.2, 6, 0.1),
      number('cornerRadius', 'استدارة الزوايا', 26, 0, 90, 1),
      number('thickness', 'سماكة الخط', 5, 1, 16, 1),
      number('arcLength', 'طول القوس %', 22, 2, 100, 1),
      number('glow', 'شدة التوهج', 1, 0, 2, 0.1),
      side(),
    ],
    code: String.raw`const HfLtNeonBorder = ({ item }) => {
${PRELUDE}
  const name = str(p.name, 'Dr. Maya Chen');
  const role = str(p.role, 'Host · Neuroscientist');
  const accent = hex(p.accent, '#cc9149');
  const hot = hexMix('#ffffff', accent, 0.78);
  const R = sideRight(p.side, name);
  const Wp = 820, Hp = 210;
  const r = clamp(num(p.cornerRadius, 26), 0, Math.min(Wp, Hp) / 2);
  const thick = clamp(num(p.thickness, 5), 1, 16);
  const glow = clamp(num(p.glow, 1), 0, 2);
  const beat = 1 / clamp(num(p.speed, 1.6), 0.2, 6);
  const arcFrac = clamp(num(p.arcLength, 22) / 100, 0.02, 1);
  const ease = p.movement === 'glide' ? Easing.bezier(0.65, 0, 0.35, 1) : Easing.bezier(0.72, 0.16, 0.18, 1.05);
  const SW = Wp - 2 * r, SH = Hp - 2 * r, AC = Math.PI * r / 2;
  const P = 2 * SW + 2 * SH + 4 * AC;
  const C = [SW + AC / 2, SW + SH + 1.5 * AC, 2 * SW + SH + 2.5 * AC, 2 * SW + 2 * SH + 3.5 * AC];
  const cp = (k) => C[((k % 4) + 4) % 4] + Math.floor(k / 4) * P;
  const headAt = (time) => {
    const total = time / beat, k = Math.floor(total), u = total - k;
    return cp(k) + (cp(k + 1) - cp(k)) * ease(u);
  };
  const d = 'M ' + r + ' 0 H ' + (Wp - r) + ' A ' + r + ' ' + r + ' 0 0 1 ' + Wp + ' ' + r + ' V ' + (Hp - r) + ' A ' + r + ' ' + r + ' 0 0 1 ' + (Wp - r) + ' ' + Hp + ' H ' + r + ' A ' + r + ' ' + r + ' 0 0 1 0 ' + (Hp - r) + ' V ' + r + ' A ' + r + ' ' + r + ' 0 0 1 ' + r + ' 0 Z';
  const glowLen = arcFrac * P, coreLen = 0.34 * glowLen;
  const segs = (head, len, count, pow) => Array.from({ length: count }, (_, i) => {
    const step = len / count;
    const start = (((head - (i + 1) * step) % P) + P) % P;
    return { i, dash: step + ' ' + (P - step), off: -start, op: Math.pow(1 - i / count, pow) };
  });
  const heads = [headAt(t), headAt(t + 2 * beat)];
  const layer = (key, blur, spread, op, stroke, core) => (
    <g key={key} style={{ filter: blur ? 'blur(' + blur + 'px)' : 'none' }} opacity={Math.min(1, op * glow)}>
      {heads.map((head, a) => segs(head, core ? coreLen : glowLen, core ? 26 : 20, core ? 1.4 : 2.6).map((s) => (
        <path key={a + '-' + s.i} d={d} fill="none" stroke={stroke} strokeWidth={Math.max(0.5, thick + 2 * spread * 36 * glow)} strokeDasharray={s.dash} strokeDashoffset={s.off} strokeLinecap={s.i === 0 ? 'round' : 'butt'} opacity={s.op} />
      )))}
    </g>
  );
  const xo = D - 4.8;
  const wIn = tw(0.08, 0.55, EZ.p3o), wOut = tw(4.36 + xo, 0.36, EZ.p2i);
  const nIn = tw(0.3, 0.5, EZ.p3o), nOut = tw(4.3 + xo, 0.32, EZ.p2i);
  const rIn = tw(0.44, 0.5, EZ.p3o), rOut = tw(4.24 + xo, 0.3, EZ.p2i);
  const fontFamily = 'Inter, Cairo, Segoe UI, Arial, system-ui, sans-serif';
  return (
    <AbsoluteFill style={{ pointerEvents: 'none' }}>
      <div style={{ position: 'absolute', [R ? 'right' : 'left']: 50, bottom: 56, width: 1120, height: 510, transformOrigin: R ? '100% 100%' : '0% 100%', opacity: k01(mix(wIn, 0, wOut)), transform: 'scale(' + mix(mix(0.965, 1, wIn), 0.985, wOut) + ')', fontFamily }}>
        <svg width={1120} height={510} viewBox="0 0 1120 510" style={{ position: 'absolute', inset: 0, overflow: 'visible' }}>
          <g transform="translate(150,150)">
            {layer('g30', 30, 1, 0.18, accent, false)}
            {layer('g15', 15, 0.6, 0.3, accent, false)}
            {layer('g8', 8, 0.3, 0.5, accent, false)}
            <path d={d} fill="rgba(9,11,15,0.78)" />
            <path d={d} fill="none" stroke={accent} strokeWidth={thick} strokeOpacity={0.14} />
            {layer('c4', 4, 0.05, 0.9, hot, true)}
            {layer('c0', 0, -0.012, 1, '#ffffff', true)}
          </g>
        </svg>
        <div style={{ position: 'absolute', left: 150, top: 150, width: Wp, height: Hp, boxSizing: 'border-box', display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: R ? 'flex-end' : 'flex-start', gap: 14, padding: '0 52px', visibility: t >= 4.76 + xo ? 'hidden' : 'visible' }}>
          <div style={{ fontSize: 54, fontWeight: 700, color: '#ffffff', lineHeight: isRtl(name) ? 1.3 : 1, letterSpacing: lsp(name, '-0.015em'), whiteSpace: 'nowrap', textShadow: '0 2px 20px rgba(0,0,0,0.75)', opacity: k01(mix(nIn, 0, nOut)), transform: 'translateY(' + mix(mix(18, 0, nIn), -14, nOut) + 'px)', ...bidi(name) }}>{name}</div>
          <div style={{ fontSize: 25, fontWeight: 400, color: '#d5dae3', lineHeight: 1.2, letterSpacing: lsp(role, '0.06em'), textTransform: caps(role), whiteSpace: 'nowrap', textShadow: '0 2px 16px rgba(0,0,0,0.75)', opacity: k01(mix(rIn, 0, rOut)), transform: 'translateY(' + mix(mix(12, 0, rIn), -10, rOut) + 'px)', ...bidi(role) }}>{role}</div>
        </div>
      </div>
    </AbsoluteFill>
  );
};`,
  }),
  template({
    hf: 'news-ticker', hfType: 'block', id: 'hf-news-ticker', category: 'infographics', seconds: 7,
    name: 'شريط أخبار مباشر — News Ticker',
    desc: 'شريط إخباري تلفزيوني فاخر: شارة مباشر نابضة، عنوان رئيسي يُكشف بالمسح، ساعة، وشريط أخبار متحرك بفواصل وأرقام بارزة.',
    schema: [
      text('liveLabel', 'شارة البث', 'Live'),
      text('deskLabel', 'اسم المكتب', 'Global Desk'),
      text('headline', 'العنوان الرئيسي', 'AI video tools move from prototype to production'),
      text('highlight', 'كلمة مميزة في العنوان', 'prototype'),
      text('time', 'الوقت', '09:41 UTC'),
      text('label', 'تسمية الشريط', 'Breaking'),
      text('items', 'الأخبار (افصل بـ | وضع الأرقام بين [ ])', 'Creator teams shorten launch cycles by [38%] | Rendering queues clear in under [2 min] | New catalog blocks trending across product demos | Studio editors adopt HTML-first motion systems'),
      color('accent', 'لون القناة', '#e11d2e'),
      color('highlightColor', 'لون الكلمة المميزة', '#ff4455'),
    ],
    code: String.raw`const HfNewsTicker = ({ item }) => {
${PRELUDE}
  const live = str(p.liveLabel, 'Live');
  const desk = str(p.deskLabel, 'Global Desk');
  const headline = str(p.headline, 'AI video tools move from prototype to production');
  const hl = str(p.highlight, 'prototype').trim();
  const label = str(p.label, 'Breaking');
  const accent = hex(p.accent, '#e11d2e');
  const at = hl ? headline.toLowerCase().indexOf(hl.toLowerCase()) : -1;
  const parts = at < 0 ? [headline, '', ''] : [headline.slice(0, at), headline.slice(at, at + hl.length), headline.slice(at + hl.length)];
  const raw = str(p.items, '').split('|').map((s) => s.trim()).filter(Boolean);
  const items = raw.length ? raw : ['Creator teams shorten launch cycles by [38%]'];
  // Each row mirrors on its own text: the top row (live badge, headline, time
  // pill) follows the headline, the crawl row (label, crawl) follows the items.
  const RH = isRtl(headline);
  const RT = isRtl(items.join(' '));
  const speed = 2380 / 6.05;
  const crawlX = 1260 - speed * Math.max(0, t - 0.62);
  const count = Math.max(6, Math.ceil((1260 + speed * D) / 520) + 1);
  const track = Array.from({ length: count }, (_, i) => items[i % items.length]);
  const xo = D - 7;
  const shellIn = tw(0, 0.52, EZ.p4o), shellOut = tw(6.62 + xo, 0.34, EZ.p3i);
  const bIn = tw(0.08, 0.42, EZ.p3o), hIn = tw(0.18, 0.62, EZ.p3o);
  const tIn = tw(0.5, 0.32, EZ.p2o), lIn = tw(0.55, 0.28, EZ.p2o);
  const flashX = mix(mix(0, 2040, tw(0.34, 0.86, EZ.p2io)), 4080, tw(3.42, 0.72, EZ.p2io));
  const legs = t > 0.58 && t < 5.62 ? (t - 0.58) / 0.42 : 0;
  const leg = Math.floor(legs), u = EZ.sio(legs - leg);
  const pulse = legs > 0 ? (leg % 2 === 0 ? u : 1 - u) : 0;
  const fontFamily = 'Inter, Cairo, Segoe UI, Arial, system-ui, sans-serif';
  const chip = (s) => s.split(/(\[[^\]]*\])/).filter(Boolean).map((seg, i) => seg.charAt(0) === '[' && seg.charAt(seg.length - 1) === ']'
    ? <span key={i} style={{ padding: '4px 8px', borderRadius: 8, background: '#063344', color: '#c8f8ff', fontWeight: 850, fontVariantNumeric: 'tabular-nums' }}>{seg.slice(1, -1)}</span>
    : <span key={i}>{seg}</span>);
  return (
    <AbsoluteFill style={{ pointerEvents: 'none', color: '#f8fafc', fontFamily }}>
      <div style={{ position: 'absolute', left: 96, right: 96, bottom: 72, height: 216, filter: 'drop-shadow(0 28px 44px rgba(0,0,0,0.32))', opacity: k01(mix(shellIn, 0, shellOut)), transform: 'translateY(' + mix(mix(260, 0, shellIn), 170, shellOut) + 'px)' }}>
        <div style={{ position: 'absolute', inset: 0, overflow: 'hidden', borderRadius: 28, border: '1px solid rgba(255,255,255,0.18)', background: 'linear-gradient(180deg, rgba(21,31,48,0.96), rgba(7,13,24,0.98)), linear-gradient(' + (RH ? 270 : 90) + 'deg, ' + alpha(accent, 0.72) + ', transparent 38%)' }}>
          <div style={{ position: 'absolute', inset: 0, opacity: 0.72, background: 'radial-gradient(circle at ' + (RH ? 86 : 14) + '% 0%, rgba(255,255,255,0.2), transparent 26%), linear-gradient(110deg, transparent 0 42%, rgba(255,255,255,0.06) 42% 43%, transparent 43% 100%)' }} />
          <div style={{ position: 'absolute', top: 0, bottom: 0, left: -260, width: 210, zIndex: 3, background: 'linear-gradient(90deg, transparent, rgba(255,255,255,0.18), transparent)', transform: 'translateX(' + flashX + 'px) skewX(-16deg)' }} />
          <div style={{ position: 'relative', height: 126, display: 'flex', flexDirection: RH ? 'row-reverse' : 'row' }}>
            <div style={{ width: 294, flexShrink: 0, display: 'flex', flexDirection: RH ? 'row-reverse' : 'row', alignItems: 'center', justifyContent: 'center', gap: 16, background: 'linear-gradient(135deg, ' + accent + ', ' + hexMix(accent, '#000000', 0.7) + ')', boxShadow: 'inset ' + (RH ? 1 : -1) + 'px 0 0 rgba(255,255,255,0.16)', opacity: bIn, transform: 'translateX(' + mix(RH ? 80 : -80, 0, bIn) + 'px)' }}>
              <div style={{ width: 18, height: 18, borderRadius: 999, background: '#ffffff', transform: 'scale(' + (1 + 0.32 * pulse) + ')', boxShadow: '0 0 0 ' + 18 * pulse + 'px rgba(255,255,255,' + 0.55 * (1 - pulse) + ')' }} />
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <div style={{ fontSize: 22, fontWeight: 900, letterSpacing: lsp(live, '0.16em'), lineHeight: 1, textTransform: caps(live), ...bidi(live) }}>{live}</div>
                <div style={{ fontSize: 15, fontWeight: 700, letterSpacing: lsp(desk, '0.22em'), textTransform: caps(desk), ...bidi(desk) }}>{desk}</div>
              </div>
            </div>
            <div style={{ flex: 1, display: 'flex', direction: RH ? 'rtl' : 'ltr', alignItems: 'center', overflow: 'hidden', padding: RH ? '0 44px 0 250px' : '0 250px 0 44px' }}>
              <div style={{ fontSize: 48, fontWeight: 850, lineHeight: RH ? 1.3 : 1.02, whiteSpace: 'nowrap', textShadow: '0 2px 14px rgba(0,0,0,0.34)', opacity: hIn, transform: 'translateY(' + mix(26, 0, hIn) + 'px)', clipPath: RH ? 'inset(0 0 0 ' + 100 * (1 - hIn) + '%)' : 'inset(0 ' + 100 * (1 - hIn) + '% 0 0)', ...bidi(headline) }}>
                {parts[0]}<span style={{ color: hex(p.highlightColor, '#ff4455') }}>{parts[1]}</span>{parts[2]}
              </div>
            </div>
            <div style={{ position: 'absolute', top: 25, [RH ? 'left' : 'right']: 38, padding: '10px 16px', border: '1px solid rgba(255,255,255,0.18)', borderRadius: 999, background: 'rgba(255,255,255,0.08)', color: 'rgba(255,255,255,0.74)', fontSize: 18, fontWeight: 700, lineHeight: 1, letterSpacing: '0.08em', fontVariantNumeric: 'tabular-nums', opacity: tIn, transform: 'translateY(' + mix(-10, 0, tIn) + 'px)' }}>{str(p.time, '09:41 UTC')}</div>
          </div>
          <div style={{ position: 'relative', height: 90, display: 'flex', flexDirection: RT ? 'row-reverse' : 'row', borderTop: '1px solid rgba(255,255,255,0.11)', background: 'rgba(2,6,13,0.58)' }}>
            <div style={{ width: 294, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: hexMix(accent, '#000000', 0.42), [RT ? 'borderLeft' : 'borderRight']: '1px solid rgba(255,255,255,0.14)', fontSize: 24, fontWeight: 900, letterSpacing: lsp(label, '0.14em'), textTransform: caps(label), opacity: lIn, transform: 'translateY(' + mix(18, 0, lIn) + 'px)', ...bidi(label) }}>{label}</div>
            <div style={{ position: 'relative', flex: 1, overflow: 'hidden', background: '#050b15' }}>
              <div style={{ position: 'absolute', top: 0, height: '100%', [RT ? 'right' : 'left']: 34, display: 'flex', flexDirection: RT ? 'row-reverse' : 'row', alignItems: 'center', gap: 34, whiteSpace: 'nowrap', transform: 'translateX(' + (RT ? -1 : 1) * crawlX + 'px)' }}>
                {track.map((s, i) => (
                  <span key={i} style={{ display: 'inline-flex', alignItems: 'center', gap: 14, padding: '13px 18px', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 999, background: '#08111f', color: '#ffffff', fontSize: 31, fontWeight: 650, lineHeight: 1, ...bidi(s) }}>
                    <span style={{ width: 9, height: 9, borderRadius: 999, background: accent, boxShadow: '0 0 22px ' + alpha(accent, 0.75), flexShrink: 0 }} />
                    {chip(s)}
                  </span>
                ))}
              </div>
              <div style={{ position: 'absolute', top: 0, bottom: 0, left: 0, width: 90, zIndex: 2, background: 'linear-gradient(90deg, #050b15, transparent)' }} />
              <div style={{ position: 'absolute', top: 0, bottom: 0, right: 0, width: 90, zIndex: 2, background: 'linear-gradient(270deg, #050b15, transparent)' }} />
            </div>
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
};`,
  }),
];
