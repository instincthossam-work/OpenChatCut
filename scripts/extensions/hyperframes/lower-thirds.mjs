// HyperFrames lower-third blocks (registry/blocks/lt-*), re-implemented as
// frame-driven Remotion components. Upstream exits are anchored to the 4.8 s
// block length; here they are anchored to the clip end (xo = D - 4.8) so a
// stretched clip still holds before leaving. `side` mirrors the layout for RTL.
import { PRELUDE, color, side, template, text } from './runtime.mjs';

const SANS = 'Montserrat, Inter, Cairo, Segoe UI, Arial, system-ui, sans-serif';

export const LOWER_THIRDS = [
  template({
    hf: 'lt-kicker-name', hfType: 'block', id: 'hf-lt-kicker-name', category: 'lower-thirds', seconds: 4.8,
    name: 'شريط تعريف بشارة علوية — Kicker Name',
    desc: 'شريط تعريف بلا خلفية: شارة ملونة تسقط من الأعلى، اسم عريض يرتد للأعلى، وخط سفلي يُرسم تحته. مناسب للحلقات والمقابلات.',
    schema: [
      text('kicker', 'الشارة العلوية', 'Episode 47'),
      text('name', 'الاسم', 'Maya Chen'),
      color('accent', 'لون الشارة والخط', '#46e5b7'),
      color('kickerText', 'لون نص الشارة', '#141518'),
      color('nameColor', 'لون الاسم', '#ffffff'),
      side(),
    ],
    code: String.raw`const HfLtKickerName = ({ item }) => {
${PRELUDE}
  const kicker = str(p.kicker, 'Episode 47');
  const name = str(p.name, 'Maya Chen');
  const accent = hex(p.accent, '#46e5b7');
  const R = sideRight(p.side, name);
  const xo = D - 4.8;
  const kIn = tw(0.1, 0.42, EZ.bo(2)), kOut = tw(4.32 + xo, 0.3, EZ.p2i);
  const nIn = tw(0.32, 0.45, EZ.bo(1.5)), nOut = tw(4.3 + xo, 0.32, EZ.p2i);
  const line = mix(tw(0.5, 0.5, EZ.p4o), 0, tw(4.25 + xo, 0.3, EZ.p2i));
  const fontFamily = 'Archivo Black, Inter, Cairo, Segoe UI, Arial, system-ui, sans-serif';
  const monoFontFamily = 'Space Mono, Cairo, ui-monospace, monospace, Segoe UI, Arial';
  return (
    <AbsoluteFill style={{ pointerEvents: 'none' }}>
      <div style={{ position: 'absolute', bottom: 122, [R ? 'right' : 'left']: 130, display: 'flex', flexDirection: 'column', alignItems: R ? 'flex-end' : 'flex-start', gap: 14, visibility: t >= 4.75 + xo ? 'hidden' : 'visible' }}>
        <div style={{ overflow: 'hidden' }}>
          <span style={{ display: 'inline-block', fontFamily: monoFontFamily, fontSize: 22, fontWeight: 700, color: hex(p.kickerText, '#141518'), background: accent, padding: '6px 14px', letterSpacing: lsp(kicker, '0.1em'), textTransform: caps(kicker), whiteSpace: 'nowrap', transform: 'translateY(' + mix(mix(-40, 0, kIn), -40, kOut) + 'px)', ...bidi(kicker) }}>{kicker}</span>
        </div>
        <div style={{ fontFamily, fontSize: 70, fontWeight: 400, color: hex(p.nameColor, '#ffffff'), lineHeight: isRtl(name) ? 1.3 : 0.98, letterSpacing: lsp(name, '-0.015em'), textTransform: caps(name), whiteSpace: 'nowrap', textShadow: '0 2px 22px rgba(0,0,0,0.5)', opacity: k01(mix(nIn, 0, nOut)), transform: 'translateY(' + mix(mix(34, 0, nIn), -16, nOut) + 'px)', ...bidi(name) }}>{name}</div>
        <div style={{ height: 5, width: '100%', background: accent, borderRadius: 3, transformOrigin: R ? '100% 50%' : '0% 50%', transform: 'scaleX(' + line + ')' }} />
      </div>
    </AbsoluteFill>
  );
};`,
  }),
  template({
    hf: 'lt-clean-bar', hfType: 'block', id: 'hf-lt-clean-bar', category: 'lower-thirds', seconds: 4.8,
    name: 'بطاقة تعريف بيضاء — Clean Bar',
    desc: 'بطاقة بيضاء بسيطة للبودكاست والمقابلات: لسان ملوّن، اسم وصفة، ودخول بمسح قناعي من الجانب.',
    schema: [
      text('name', 'الاسم', 'Dr. Maya Chen'),
      text('role', 'الصفة', 'Host · Neuroscientist'),
      color('accent', 'لون اللسان', '#ff5a36'),
      color('cardColor', 'لون البطاقة', '#ffffff'),
      color('nameColor', 'لون الاسم', '#0f1115'),
      color('roleColor', 'لون الصفة', '#5a6170'),
      side(),
    ],
    code: String.raw`const HfLtCleanBar = ({ item }) => {
${PRELUDE}
  const name = str(p.name, 'Dr. Maya Chen');
  const role = str(p.role, 'Host · Neuroscientist');
  const R = sideRight(p.side, name);
  const xo = D - 4.8;
  const wipe = 100 * (1 - tw(0.1, 0.55, EZ.p3o));
  const out = tw(4.3 + xo, 0.35, EZ.p2i);
  const tab = tw(0.28, 0.45, EZ.p2o);
  const nIn = tw(0.34, 0.5, EZ.p3o), rIn = tw(0.44, 0.5, EZ.p3o);
  const fontFamily = '${SANS}';
  return (
    <AbsoluteFill style={{ pointerEvents: 'none' }}>
      <div style={{ position: 'absolute', bottom: 110, [R ? 'right' : 'left']: 120, display: 'flex', flexDirection: R ? 'row-reverse' : 'row', alignItems: 'stretch', borderRadius: 16, overflow: 'hidden', boxShadow: '0 14px 44px rgba(15,17,21,0.18)', clipPath: R ? 'inset(0 0 0 ' + wipe + '%)' : 'inset(0 ' + wipe + '% 0 0)', opacity: 1 - out, transform: 'translateY(' + 18 * out + 'px)', visibility: t >= 4.75 + xo ? 'hidden' : 'visible', fontFamily }}>
        <div style={{ width: 12, flexShrink: 0, background: hex(p.accent, '#ff5a36'), transformOrigin: '50% 0%', transform: 'scaleY(' + tab + ')' }} />
        <div style={{ background: hex(p.cardColor, '#ffffff'), padding: R ? '22px 30px 24px 40px' : '22px 40px 24px 30px', display: 'flex', flexDirection: 'column', alignItems: R ? 'flex-end' : 'flex-start', gap: 7 }}>
          <div style={{ fontSize: 52, fontWeight: 700, color: hex(p.nameColor, '#0f1115'), lineHeight: 1.06, letterSpacing: lsp(name, '-0.015em'), whiteSpace: 'nowrap', opacity: nIn, transform: 'translateY(' + mix(22, 0, nIn) + 'px)', ...bidi(name) }}>{name}</div>
          <div style={{ fontSize: 27, fontWeight: 400, color: hex(p.roleColor, '#5a6170'), lineHeight: 1.2, letterSpacing: lsp(role, '0.01em'), whiteSpace: 'nowrap', opacity: rIn, transform: 'translateY(' + mix(22, 0, rIn) + 'px)', ...bidi(role) }}>{role}</div>
        </div>
      </div>
    </AbsoluteFill>
  );
};`,
  }),
  template({
    hf: 'lt-soft-pill', hfType: 'block', id: 'hf-lt-soft-pill', category: 'lower-thirds', seconds: 4.8,
    name: 'كبسولة تعريف ناعمة — Soft Pill',
    desc: 'كبسولة بيضاء مستديرة مع نقطة حالة ملونة، تكبر بارتداد خفيف من زاويتها ثم يستقر الاسم والصفة.',
    schema: [
      text('name', 'الاسم', 'Dr. Maya Chen'),
      text('role', 'الصفة', 'Host · Neuroscientist'),
      color('accent', 'لون النقطة', '#ff5a36'),
      color('pillColor', 'لون الكبسولة', '#ffffff'),
      color('nameColor', 'لون الاسم', '#0f1115'),
      color('roleColor', 'لون الصفة', '#5a6170'),
      side(),
    ],
    code: String.raw`const HfLtSoftPill = ({ item }) => {
${PRELUDE}
  const name = str(p.name, 'Dr. Maya Chen');
  const role = str(p.role, 'Host · Neuroscientist');
  const R = sideRight(p.side, name);
  const sx = R ? -1 : 1;
  const xo = D - 4.8;
  const pin = tw(0.1, 0.55, EZ.bo(1.7)), pout = tw(4.3 + xo, 0.35, EZ.p2i);
  const dot = tw(0.4, 0.4, EZ.bo(3));
  const nIn = tw(0.42, 0.45, EZ.p3o), rIn = tw(0.5, 0.45, EZ.p3o);
  const fontFamily = '${SANS}';
  return (
    <AbsoluteFill style={{ pointerEvents: 'none' }}>
      <div style={{ position: 'absolute', bottom: 120, [R ? 'right' : 'left']: 120, visibility: t >= 4.75 + xo ? 'hidden' : 'visible', fontFamily }}>
        <div style={{ display: 'flex', flexDirection: R ? 'row-reverse' : 'row', alignItems: 'center', gap: 22, background: hex(p.pillColor, '#ffffff'), borderRadius: 999, padding: R ? '20px 26px 20px 40px' : '20px 40px 20px 26px', boxShadow: '0 16px 46px rgba(15,17,21,0.2)', transformOrigin: R ? '100% 100%' : '0% 100%', opacity: k01(mix(pin, 0, pout)), transform: 'translateY(' + mix(mix(18, 0, pin), 14, pout) + 'px) scale(' + mix(mix(0.88, 1, pin), 0.94, pout) + ')' }}>
          <div style={{ width: 18, height: 18, borderRadius: '50%', flexShrink: 0, background: hex(p.accent, '#ff5a36'), transform: 'scale(' + Math.max(0, dot) + ')' }} />
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: R ? 'flex-end' : 'flex-start', gap: 4 }}>
            <div style={{ fontSize: 46, fontWeight: 700, color: hex(p.nameColor, '#0f1115'), lineHeight: 1.04, letterSpacing: lsp(name, '-0.015em'), whiteSpace: 'nowrap', opacity: nIn, transform: 'translateX(' + sx * mix(-10, 0, nIn) + 'px)', ...bidi(name) }}>{name}</div>
            <div style={{ fontSize: 25, fontWeight: 400, color: hex(p.roleColor, '#5a6170'), lineHeight: 1.2, letterSpacing: lsp(role, '0.01em'), whiteSpace: 'nowrap', opacity: rIn, transform: 'translateX(' + sx * mix(-10, 0, rIn) + 'px)', ...bidi(role) }}>{role}</div>
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
};`,
  }),
  template({
    hf: 'lt-mask-reveal', hfType: 'block', id: 'hf-lt-mask-reveal', category: 'lower-thirds', seconds: 4.8,
    name: 'كشف الاسم بشريط ضوئي — Mask Reveal',
    desc: 'شريط تعريف بلا خلفية: خط ملوّن يعبر الاسم ويكشفه بقناع، ثم تظهر الصفة صاعدة. مثالي فوق اللقطات.',
    schema: [
      text('name', 'الاسم', 'Dr. Maya Chen'),
      text('role', 'الصفة', 'Host · Neuroscientist'),
      color('accent', 'لون الشريط العابر', '#ffd23f'),
      color('nameColor', 'لون الاسم', '#ffffff'),
      color('roleColor', 'لون الصفة', '#e7eaf0'),
      side(),
    ],
    code: String.raw`const HfLtMaskReveal = ({ item }) => {
${PRELUDE}
  const name = str(p.name, 'Dr. Maya Chen');
  const role = str(p.role, 'Host · Neuroscientist');
  const R = sideRight(p.side, name);
  const xo = D - 4.8;
  const reveal = 100 * (1 - tw(0.16, 0.5, EZ.p2io));
  const unwipe = 100 * tw(4.3 + xo, 0.4, EZ.p2i);
  const clipPath = R ? 'inset(0 ' + unwipe + '% 0 ' + reveal + '%)' : 'inset(0 ' + reveal + '% 0 ' + unwipe + '%)';
  const sweepX = 100 * tw(0.12, 0.55, EZ.p2io);
  const sweepOp = mix(tw(0.1, 0.12), 0, tw(0.6, 0.15));
  const rIn = tw(0.55, 0.5, EZ.p3o), rOut = tw(4.25 + xo, 0.3, EZ.p2i);
  const fontFamily = '${SANS}';
  return (
    <AbsoluteFill style={{ pointerEvents: 'none' }}>
      <div style={{ position: 'absolute', bottom: 122, [R ? 'right' : 'left']: 130, display: 'flex', flexDirection: 'column', alignItems: R ? 'flex-end' : 'flex-start', gap: 14, visibility: t >= 4.75 + xo ? 'hidden' : 'visible', fontFamily }}>
        <div style={{ position: 'relative', overflow: 'hidden', padding: '2px 0' }}>
          <div style={{ fontSize: 72, fontWeight: 900, color: hex(p.nameColor, '#ffffff'), lineHeight: isRtl(name) ? 1.3 : 0.98, letterSpacing: lsp(name, '-0.02em'), whiteSpace: 'nowrap', textShadow: '0 2px 22px rgba(0,0,0,0.45)', clipPath, ...bidi(name) }}>{name}</div>
          <div style={{ position: 'absolute', top: 0, bottom: 0, [R ? 'right' : 'left']: sweepX + '%', width: 8, background: hex(p.accent, '#ffd23f'), opacity: sweepOp }} />
        </div>
        <div style={{ fontSize: 28, fontWeight: 500, color: hex(p.roleColor, '#e7eaf0'), lineHeight: 1.2, letterSpacing: lsp(role, '0.02em'), whiteSpace: 'nowrap', textShadow: '0 2px 16px rgba(0,0,0,0.45)', opacity: k01(mix(rIn, 0, rOut)), transform: 'translateY(' + mix(14, 0, rIn) + 'px)', ...bidi(role) }}>{role}</div>
      </div>
    </AbsoluteFill>
  );
};`,
  }),
  template({
    hf: 'lt-color-block', hfType: 'block', id: 'hf-lt-color-block', category: 'lower-thirds', seconds: 4.8,
    name: 'كتلة لونية حماسية — Color Block',
    desc: 'شريط عالي الطاقة: كتلة لونية تنزلق من الجانب بتجاوز بسيط، واسم عريض مكثّف مع صفة بخط أحادي المسافة.',
    schema: [
      text('name', 'الاسم', 'Dr. Maya Chen'),
      text('role', 'الصفة', 'Host · Neuroscientist'),
      color('accent', 'لون الكتلة', '#2756ff'),
      color('nameColor', 'لون الاسم', '#ffffff'),
      side(),
    ],
    code: String.raw`const HfLtColorBlock = ({ item }) => {
${PRELUDE}
  const name = str(p.name, 'Dr. Maya Chen');
  const role = str(p.role, 'Host · Neuroscientist');
  const accent = hex(p.accent, '#2756ff');
  const R = sideRight(p.side, name);
  const sx = R ? -1 : 1;
  const xo = D - 4.8;
  const bIn = tw(0.1, 0.5, EZ.bo(1.4)), bOut = tw(4.3 + xo, 0.35, EZ.p2i);
  const nIn = tw(0.3, 0.42, EZ.p3o), rIn = tw(0.4, 0.42, EZ.p3o);
  const fontFamily = 'Anton, Oswald, Cairo, Segoe UI, Arial, system-ui, sans-serif';
  const monoFontFamily = 'Space Mono, Cairo, ui-monospace, monospace, Segoe UI, Arial';
  return (
    <AbsoluteFill style={{ pointerEvents: 'none' }}>
      <div style={{ position: 'absolute', bottom: 116, [R ? 'right' : 'left']: 120, visibility: t >= 4.75 + xo ? 'hidden' : 'visible' }}>
        <div style={{ display: 'inline-flex', flexDirection: 'column', alignItems: R ? 'flex-end' : 'flex-start', gap: 8, background: accent, padding: R ? '20px 32px 24px 36px' : '20px 36px 24px 32px', boxShadow: '0 16px 44px ' + alpha(accent, 0.34), opacity: k01(mix(bIn, 0, bOut)), transform: 'translateX(' + sx * mix(mix(-80, 0, bIn), -60, bOut) + 'px)' }}>
          <div style={{ fontFamily, fontSize: 84, fontWeight: 400, color: hex(p.nameColor, '#ffffff'), lineHeight: isRtl(name) ? 1.25 : 0.86, letterSpacing: lsp(name, '0.01em'), textTransform: caps(name), whiteSpace: 'nowrap', opacity: nIn, transform: 'translateY(' + mix(24, 0, nIn) + 'px)', ...bidi(name) }}>{name}</div>
          <div style={{ fontFamily: monoFontFamily, fontSize: 24, color: 'rgba(255,255,255,0.86)', lineHeight: 1.2, letterSpacing: lsp(role, '0.05em'), whiteSpace: 'nowrap', opacity: rIn, transform: 'translateY(' + mix(18, 0, rIn) + 'px)', ...bidi(role) }}>{role}</div>
        </div>
      </div>
    </AbsoluteFill>
  );
};`,
  }),
];
