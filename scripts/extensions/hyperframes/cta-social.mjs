// HyperFrames call-to-action and social overlays: cta-close (end-card action
// line + capsule button) and yt-comment-card (two typed-on viewer comments).
import { PRELUDE, accent, bool, color, exit, number, select, template, text } from './runtime.mjs';

const SANS = 'Inter, Cairo, Segoe UI, Arial, system-ui, sans-serif';

export const CTA_SOCIAL = [
  template({
    hf: 'cta-close', hfType: 'component', id: 'hf-cta-close', category: 'call-to-action', seconds: 3.5,
    name: 'خاتمة بدعوة للإجراء — CTA Close',
    desc: 'بطاقة ختامية: جملة دعوة كبيرة تهبط كلمة كلمة، ثم يقفز زر كبسولي تحتها بتجاوز واحد ويثبت كل شيء حتى القطع.',
    schema: [
      text('actionLine', 'جملة الدعوة', 'Make it happen'),
      text('buttonLabel', 'نص الزر', 'Start now'),
      accent(),
      exit(),
      bool('showBg', 'إظهار الخلفية', true),
      color('bgColor', 'لون الخلفية', '#0b0c0e'),
      color('textColor', 'لون النص', '#f8fafc'),
    ],
    code: String.raw`const HfCtaClose = ({ item }) => {
${PRELUDE}
  const line = str(p.actionLine, 'Make it happen').trim();
  const label = str(p.buttonLabel, 'Start now').trim();
  const words = line ? line.split(/\s+/) : [''];
  const bg = hex(p.bgColor, '#0b0c0e');
  const A = HF_ACCENT[pick(p.accent, ['green', 'blue', 'violet'], 'green')];
  const exitMode = pick(p.exit, ['none', 'fade', 'up'], 'none');
  const s = Math.min(1, D / (1.32 + (exitMode === 'none' ? 0 : 0.45)));
  const out = exitMode === 'none' ? 0 : tw(D - 0.45 * s, 0.45 * s, EZ.p2i);
  const btn = tw(0.72 * s, 0.6 * s, EZ.bo(1.5));
  const btnOp = tw(0.72 * s, 0.22 * s, EZ.p2o);
  const lineSize = Math.min(Math.min(24, 76 / (Math.max(1, Array.from(line).length) * 0.47)) * cw, 30 * ch);
  const btnSize = Math.min(Math.min(3.5, 50 / (Math.max(1, Array.from(label).length) * 0.5)) * cw, 6 * ch);
  const rtl = isRtl(line);
  const fontFamily = '${SANS}';
  return (
    <AbsoluteFill style={{ pointerEvents: 'none', fontFamily, color: hex(p.textColor, '#f8fafc'), background: p.showBg === false ? 'transparent' : bg, display: 'grid', placeItems: 'center' }}>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 7 * ch, maxWidth: 96 * cw, opacity: 1 - out, transform: 'translateY(' + (exitMode === 'up' ? -5 * ch * out : 0) + 'px)' }}>
        <h2 style={{ margin: 0, fontSize: lineSize, fontWeight: 600, lineHeight: rtl ? 1.4 : 1.02, letterSpacing: lsp(line, '-0.035em'), whiteSpace: 'nowrap', direction: rtl ? 'rtl' : 'ltr' }}>
          {words.map((w, i) => {
            const k = tw((0.06 + 0.1 * i) * s, 0.62 * s, EZ.p3o);
            return <span key={i}><span style={{ display: 'inline-block', opacity: k, transform: 'translateY(' + mix(8 * ch, 0, k) + 'px)' }}>{w}</span>{i < words.length - 1 ? ' ' : ''}</span>;
          })}
        </h2>
        <div style={{ padding: 2.9 * ch + 'px ' + 5 * cw + 'px', borderRadius: 999, background: A, color: bg, fontSize: btnSize, fontWeight: 600, lineHeight: 1, letterSpacing: lsp(label, '-0.01em'), opacity: btnOp, transform: 'translateY(' + mix(3 * ch, 0, btn) + 'px) scale(' + mix(0.85, 1, btn) + ')', ...bidi(label) }}>{label}</div>
      </div>
    </AbsoluteFill>
  );
};`,
  }),
  template({
    hf: 'yt-comment-card', hfType: 'block', id: 'hf-yt-comment-card', category: 'social-ui', seconds: 8,
    name: 'تعليقات المشاهدين — Comment Cards',
    desc: 'تعليقان يُكتبان فوق اللقطة: صورة رمزية بالأحرف الأولى تقفز، اسم المستخدم والوقت، كتابة التعليق حرفاً حرفاً، ثم صف الإعجابات والرد.',
    schema: [
      text('user1', 'المستخدم الأول', '@pixelwaves'),
      text('time1', 'وقت التعليق الأول', '2 days ago'),
      text('text1', 'التعليق الأول', 'Your videos are the best!'),
      number('likes1', 'إعجابات التعليق الأول', 47, 0, 1000000, 1),
      text('initials1', 'أحرف الصورة الأولى', 'PW'),
      number('hue1', 'لون الصورة الأولى (درجة)', 210, 0, 360, 1),
      text('user2', 'المستخدم الثاني', '@framerate'),
      text('time2', 'وقت التعليق الثاني', '1 day ago'),
      text('text2', 'التعليق الثاني (اتركه فارغاً لإخفائه)', 'That camera move at 0:12 though 🔥'),
      number('likes2', 'إعجابات التعليق الثاني', 12, 0, 1000000, 1),
      text('initials2', 'أحرف الصورة الثانية', 'FR'),
      number('hue2', 'لون الصورة الثانية (درجة)', 340, 0, 360, 1),
      text('replyLabel', 'نص زر الرد', 'REPLY'),
      select('scheme', 'نظام الألوان', 'overlay', [
        { label: 'فوق الفيديو (نص أبيض)', value: 'overlay' },
        { label: 'فاتح (نص داكن)', value: 'light' },
      ]),
      number('x', 'المسافة من الحافة (بكسل)', 140, 0, 1600, 10),
    ],
    code: String.raw`const HfYtCommentCard = ({ item }) => {
${PRELUDE}
  const light = p.scheme === 'light';
  const main = light ? '#1d1d1f' : '#ffffff', dim = light ? '#5a5a5f' : 'rgba(255,255,255,0.72)';
  const shadow = light ? 'none' : '0 2px 16px rgba(0,0,0,0.55)', shadowDim = light ? 'none' : '0 2px 12px rgba(0,0,0,0.5)';
  const reply = str(p.replyLabel, 'REPLY');
  const all = [
    { user: str(p.user1, '@pixelwaves'), time: str(p.time1, '2 days ago'), text: str(p.text1, 'Your videos are the best!'), likes: num(p.likes1, 47), initials: str(p.initials1, 'PW'), hue: num(p.hue1, 210) },
    { user: str(p.user2, '@framerate'), time: str(p.time2, '1 day ago'), text: str(p.text2, 'That camera move at 0:12 though 🔥'), likes: num(p.likes2, 12), initials: str(p.initials2, 'FR'), hue: num(p.hue2, 340) },
  ].filter((c) => c.text.trim());
  let cursor = 0.3;
  const cards = all.map((c) => {
    const chars = Array.from(c.text);
    const delay = Math.min(0.024, 2.2 / Math.max(1, chars.length));
    const card = { ...c, chars, avatarAt: cursor, metaAt: cursor + 0.12, typeAt: cursor + 0.4, delay };
    cursor += 0.4 + chars.length * delay + 0.15;
    card.rowAt = cursor;
    cursor += 0.5;
    return card;
  });
  const rtl = isRtl(all.map((c) => c.text).join(' '));
  const out = tw(D - 0.53, 0.48, EZ.p2i);
  const fontFamily = '${SANS}';
  return (
    <AbsoluteFill style={{ pointerEvents: 'none', fontFamily, visibility: t >= D - 0.02 ? 'hidden' : 'visible' }}>
      <div style={{ position: 'absolute', top: '50%', [rtl ? 'right' : 'left']: num(p.x, 140), display: 'flex', flexDirection: 'column', gap: 40, direction: rtl ? 'rtl' : 'ltr', opacity: 1 - out, transform: 'translateY(calc(-50% + ' + -18 * out + 'px))' }}>
        {cards.map((c, ci) => {
          const av = tw(c.avatarAt, 0.45, EZ.bo(1.6));
          const meta = tw(c.metaAt, 0.4, EZ.p2o);
          const shown = c.chars.filter((_, i) => t >= c.typeAt + i * c.delay).length;
          const row = tw(c.rowAt, 0.35, EZ.p2o);
          return (
            <div key={ci} style={{ display: 'flex', gap: 22, alignItems: 'flex-start' }}>
              <div style={{ width: 64, height: 64, flexShrink: 0, borderRadius: '50%', display: 'grid', placeItems: 'center', fontWeight: 700, fontSize: 26, color: '#ffffff', background: 'linear-gradient(135deg, hsl(' + c.hue + ',62%,52%), hsl(' + (c.hue + 40) + ',62%,42%))', boxShadow: '0 6px 20px rgba(0,0,0,0.35)', opacity: k01(av), transform: 'scale(' + mix(0.5, 1, av) + ')' }}>{c.initials}</div>
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 14, opacity: meta, transform: 'translateY(' + mix(10, 0, meta) + 'px)' }}>
                  <span style={{ fontWeight: 700, fontSize: 27, color: main, textShadow: shadow, ...bidi(c.user) }}>{c.user}</span>
                  <span style={{ fontWeight: 400, fontSize: 23, color: dim, textShadow: shadowDim, ...bidi(c.time) }}>{c.time}</span>
                </div>
                <div style={{ marginTop: 8, fontWeight: 500, fontSize: 34, lineHeight: rtl ? 1.55 : 1.35, letterSpacing: lsp(c.text, '-0.01em'), maxWidth: 860, color: main, textShadow: shadow, ...bidi(c.text) }}>
                  <span>{c.chars.slice(0, shown).join('')}</span><span style={{ color: 'transparent', textShadow: 'none' }}>{c.chars.slice(shown).join('')}</span>
                </div>
                <div style={{ marginTop: 12, display: 'flex', alignItems: 'center', gap: 10, fontWeight: 600, fontSize: 22, color: dim, textShadow: shadowDim, opacity: row }}>
                  <svg width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" style={{ transform: rtl ? 'scaleX(-1)' : undefined }}><path d="M7 11v9M7 11l3.2-6.4a2 2 0 0 1 3.6 1.2V9h4.6a2 2 0 0 1 2 2.4l-1.2 6a2 2 0 0 1-2 1.6H7M7 11H4a1 1 0 0 0-1 1v7a1 1 0 0 0 1 1h3" /></svg>
                  <span>{Math.round(c.likes).toLocaleString('en-US')}</span>
                  <span style={{ marginInlineStart: 18, letterSpacing: lsp(reply, '0.1em'), ...bidi(reply) }}>{reply}</span>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};`,
  }),
];
