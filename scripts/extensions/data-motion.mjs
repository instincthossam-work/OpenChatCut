// Motion graphics templates (Remotion, no-import `({ item }) => …` sandbox form).
// Original MIT-licensed works written for OpenChatCut, except mg-camcorder-hud
// (HyperFrames derivative, Apache-2.0 — see the note on that entry). build-extension-packs.mjs
// emits them as assets/extensions/packs/motion-pack.json and as the built-in
// assets/templates/arabic-motion-templates.json.

export const MOTION_TEMPLATES = [
  // Substantially derived from HyperFrames registry/blocks/camcorder-hud
  // (https://github.com/heygen-com/hyperframes, commit 1428f87, Copyright 2026
  // HeyGen, Inc., Apache-2.0): same four-corner REC dot / battery / date /
  // frame-driven counter layout. Modified: re-implemented as Remotion React, with
  // viewfinder brackets, crosshair, quality badge and battery-percent added.
  // Attribution and license text: assets/extensions/LICENSES.md and
  // assets/extensions/LICENSE-Apache-2.0-HyperFrames.txt.
  {
    id: 'mg-camcorder-hud',
    name: 'شاشة كاميرا كلاسيكية — Camcorder HUD',
    desc: 'مؤثر كاميرا تصوير احترافي مع مؤشر تسجيل وامض، بطارية، عداد زمني، ومؤشرات زوايا الكاميرا',
    category: 'talking-head-overlays',
    width: 1920,
    height: 1080,
    durationInFrames: 300,
    props: {
      recLabel: 'REC',
      badgeText: '4K 60FPS',
      dateText: '2026.10.30',
      batteryPercent: 88,
      accentColor: '#ff3344',
      textColor: '#ffffff',
    },
    propSchema: [
      { key: 'recLabel', type: 'text', defaultValue: 'REC', label: 'نص التسجيل' },
      { key: 'badgeText', type: 'text', defaultValue: '4K 60FPS', label: 'جودة الكاميرا' },
      { key: 'dateText', type: 'text', defaultValue: '2026.10.30', label: 'التاريخ' },
      { key: 'batteryPercent', type: 'number', defaultValue: 88, label: 'نسبة البطارية', min: 10, max: 100 },
      { key: 'accentColor', type: 'color', defaultValue: '#ff3344', label: 'لون مؤشر التسجيل' },
      { key: 'textColor', type: 'color', defaultValue: '#ffffff', label: 'لون النصوص' },
    ],
    code: `const MgCamcorderHud = ({ item }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = item.props || {};
  const textColor = p.textColor || '#ffffff';
  const accentColor = p.accentColor || '#ff3344';
  const recLabel = String(p.recLabel || 'REC');
  const badgeText = String(p.badgeText || '4K 60FPS');
  const dateText = String(p.dateText || '2026.10.30');
  const battery = Math.min(100, Math.max(10, Number(p.batteryPercent) || 88));
  // Letter spacing breaks Arabic letter joining; keep it for Latin labels only.
  const rtl = (s) => /[\\u0590-\\u08ff\\ufb1d-\\ufdff\\ufe70-\\ufeff]/.test(String(s));

  // Blinking REC dot (every 30 frames)
  const blink = Math.floor(frame / (fps * 0.5)) % 2 === 0;

  // Realtime timecode based on current frame
  const totalSeconds = Math.floor(frame / fps);
  const framesMod = frame % fps;
  const hours = String(Math.floor(totalSeconds / 3600)).padStart(2, '0');
  const minutes = String(Math.floor((totalSeconds % 3600) / 60)).padStart(2, '0');
  const seconds = String(totalSeconds % 60).padStart(2, '0');
  const framesStr = String(framesMod).padStart(2, '0');
  const timecode = hours + ':' + minutes + ':' + seconds + ':' + framesStr;

  const bracketStyle = {
    position: 'absolute',
    width: 60,
    height: 60,
    borderColor: 'rgba(255,255,255,0.7)',
    borderStyle: 'solid',
    pointerEvents: 'none',
  };

  return React.createElement(AbsoluteFill, {
    style: {
      padding: '48px 64px',
      color: textColor,
      // Space Mono keeps the Latin HUD monospaced; Cairo (bundled) shapes Arabic labels before any system font.
      fontFamily: 'Space Mono, Cairo, ui-monospace, monospace, system-ui, sans-serif',
      boxSizing: 'border-box',
      pointerEvents: 'none',
    }
  },
    // Top Left: REC + Blinking Dot
    React.createElement('div', {
      style: {
        position: 'absolute',
        top: 48,
        left: 64,
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        fontWeight: 800,
        fontSize: 28,
        letterSpacing: rtl(recLabel) ? 0 : 2,
        textShadow: '0 2px 8px rgba(0,0,0,0.8)',
      }
    },
      React.createElement('div', {
        style: {
          width: 18,
          height: 18,
          borderRadius: '50%',
          backgroundColor: accentColor,
          opacity: blink ? 1 : 0.2,
          boxShadow: blink ? '0 0 14px ' + accentColor : 'none',
        }
      }),
      React.createElement('span', null, recLabel)
    ),

    // Top Right: Battery + Quality Badge
    React.createElement('div', {
      style: {
        position: 'absolute',
        top: 48,
        right: 64,
        display: 'flex',
        alignItems: 'center',
        gap: 16,
        fontSize: 22,
        fontWeight: 700,
        textShadow: '0 2px 8px rgba(0,0,0,0.8)',
      }
    },
      React.createElement('div', {
        style: {
          padding: '4px 12px',
          border: '1.5px solid rgba(255,255,255,0.8)',
          borderRadius: 4,
          fontSize: 18,
          background: 'rgba(0,0,0,0.4)',
        }
      }, badgeText),
      React.createElement('div', {
        style: {
          display: 'flex',
          alignItems: 'center',
          gap: 6,
        }
      },
        React.createElement('span', null, battery + '%'),
        React.createElement('div', {
          style: {
            width: 38,
            height: 18,
            border: '2px solid rgba(255,255,255,0.8)',
            borderRadius: 3,
            padding: 2,
            position: 'relative',
          }
        },
          React.createElement('div', {
            style: {
              width: battery + '%',
              height: '100%',
              backgroundColor: battery > 20 ? '#10b981' : '#ef4444',
              borderRadius: 1,
            }
          }),
          React.createElement('div', {
            style: {
              position: 'absolute',
              right: -5,
              top: 4,
              width: 3,
              height: 7,
              backgroundColor: 'rgba(255,255,255,0.8)',
              borderRadius: '0 1px 1px 0',
            }
          })
        )
      )
    ),

    // Four Corner Viewfinder Brackets
    React.createElement('div', { style: Object.assign({}, bracketStyle, { top: 40, left: 40, borderWidth: '3px 0 0 3px' }) }),
    React.createElement('div', { style: Object.assign({}, bracketStyle, { top: 40, right: 40, borderWidth: '3px 3px 0 0' }) }),
    React.createElement('div', { style: Object.assign({}, bracketStyle, { bottom: 40, left: 40, borderWidth: '0 0 3px 3px' }) }),
    React.createElement('div', { style: Object.assign({}, bracketStyle, { bottom: 40, right: 40, borderWidth: '0 3px 3px 0' }) }),

    // Center Crosshairs
    React.createElement('div', {
      style: {
        position: 'absolute',
        top: '50%',
        left: '50%',
        transform: 'translate(-50%, -50%)',
        width: 32,
        height: 32,
        opacity: 0.45,
      }
    },
      React.createElement('div', { style: { position: 'absolute', top: 15, left: 0, width: 32, height: 2, background: '#fff' } }),
      React.createElement('div', { style: { position: 'absolute', top: 0, left: 15, width: 2, height: 32, background: '#fff' } })
    ),

    // Bottom Left: Date & Time
    React.createElement('div', {
      style: {
        position: 'absolute',
        bottom: 48,
        left: 64,
        fontSize: 24,
        fontWeight: 700,
        letterSpacing: rtl(dateText) ? 0 : 2,
        textShadow: '0 2px 8px rgba(0,0,0,0.8)',
      }
    }, dateText),

    // Bottom Right: Ticking Timecode
    React.createElement('div', {
      style: {
        position: 'absolute',
        bottom: 48,
        right: 64,
        fontSize: 26,
        fontWeight: 800,
        letterSpacing: 2,
        textShadow: '0 2px 8px rgba(0,0,0,0.8)',
      }
    }, timecode)
  );
};`,
  },
  {
    id: 'mg-kinetic-slam',
    name: 'عنوان إيقاعي حماسي — Kinetic Slam Title',
    desc: 'عنوان نصي متفجر يدخل بحركة اندفاع ارتدادية عالية الطاقة، ممتاز لبدايات الريلز والشورتس الفيروسية',
    category: 'title-cards',
    width: 1920,
    height: 1080,
    durationInFrames: 180,
    props: {
      headline: 'سر النجاح في صناعة المحتوى',
      subtext: '3 خطوات عملية ستغير مسارك بالكامل',
      accentColor: '#38bdf8',
      textColor: '#ffffff',
      fontSize: 84,
    },
    propSchema: [
      { key: 'headline', type: 'text', defaultValue: 'سر النجاح في صناعة المحتوى', label: 'العنوان الرئيسي' },
      { key: 'subtext', type: 'text', defaultValue: '3 خطوات عملية ستغير مسارك بالكامل', label: 'النص الفرعي' },
      { key: 'accentColor', type: 'color', defaultValue: '#38bdf8', label: 'لون التمييز' },
      { key: 'textColor', type: 'color', defaultValue: '#ffffff', label: 'لون النص' },
      { key: 'fontSize', type: 'number', defaultValue: 84, label: 'حجم الخط', min: 48, max: 140 },
    ],
    code: `const MgKineticSlam = ({ item }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = item.props || {};
  const headline = String(p.headline || 'سر النجاح في صناعة المحتوى');
  const subtext = String(p.subtext || '3 خطوات عملية ستغير مسارك بالكامل');
  const accentColor = p.accentColor || '#38bdf8';
  const textColor = p.textColor || '#ffffff';
  const fontSize = Number(p.fontSize) || 84;
  // Base direction follows the text, so "3 خطوات" / "!" sit on the RTL end.
  const rtl = (s) => /[\\u0590-\\u08ff\\ufb1d-\\ufdff\\ufe70-\\ufeff]/.test(String(s));
  const bidi = (s) => ({ direction: rtl(s) ? 'rtl' : 'ltr', unicodeBidi: 'plaintext' });

  // Spring slam physics
  const slam = spring({
    frame,
    fps,
    config: { damping: 11, mass: 0.7, stiffness: 180 },
  });

  const scale = interpolate(slam, [0, 1], [2.2, 1]);
  const opacity = interpolate(slam, [0, 0.4, 1], [0, 1, 1]);
  
  // Subtext delayed slide up
  const subSlide = spring({
    frame: frame - 12,
    fps,
    config: { damping: 14, mass: 0.6, stiffness: 140 },
  });
  const subY = interpolate(subSlide, [0, 1], [40, 0]);
  const subOpacity = interpolate(subSlide, [0, 1], [0, 1]);

  return React.createElement(AbsoluteFill, {
    style: {
      display: 'flex',
      flexDirection: 'column',
      justifyContent: 'center',
      alignItems: 'center',
      padding: '0 80px',
      textAlign: 'center',
      fontFamily: 'Cairo, Segoe UI, Arial, sans-serif',
      boxSizing: 'border-box',
    }
  },
    // Main Headline Container
    React.createElement('div', {
      style: Object.assign({
        transform: 'scale(' + scale + ')',
        opacity: opacity,
        fontSize: fontSize,
        fontWeight: 900,
        color: textColor,
        lineHeight: 1.25,
        letterSpacing: rtl(headline) ? 0 : '-0.5px',
        maxWidth: '92%',
      }, bidi(headline))
    },
      // The shadow is a filter, not text-shadow: with background-clip:text a
      // text-shadow lets the gradient paint through the blur as a hard-edged box.
      React.createElement('span', {
        style: {
          background: 'linear-gradient(135deg, ' + textColor + ' 60%, ' + accentColor + ')',
          WebkitBackgroundClip: 'text',
          WebkitTextFillColor: 'transparent',
          display: 'inline-block',
          // The gradient only paints inside this box: pad it (net-zero via margin)
          // so Arabic dots below the baseline and hamza above stay filled.
          padding: '0.15em 0.08em 0.35em',
          margin: '-0.15em -0.08em -0.35em',
          filter: 'drop-shadow(0 8px 24px rgba(0,0,0,0.6)) drop-shadow(0 2px 8px rgba(0,0,0,0.45))',
        }
      }, headline)
    ),

    // Subtext Tagline
    subtext ? React.createElement('div', {
      style: Object.assign({
        transform: 'translateY(' + subY + 'px)',
        opacity: Math.max(0, subOpacity),
        marginTop: 28,
        fontSize: Math.round(fontSize * 0.44),
        fontWeight: 700,
        color: accentColor,
        background: 'rgba(15, 23, 42, 0.75)',
        backdropFilter: 'blur(16px)',
        border: '1px solid rgba(255, 255, 255, 0.12)',
        borderRadius: 999,
        padding: '12px 36px',
        boxShadow: '0 8px 24px rgba(0,0,0,0.4)',
      }, bidi(subtext))
    }, subtext) : null
  );
};`,
  },
  {
    id: 'mg-cyber-lower-third',
    name: 'شريط تعريفي نيون — Cyber Lower Third',
    desc: 'شريط هوية احترافي بستايل تقني حديث مع توهج نيون وألوان قابلة للتخصيص الكامل',
    category: 'lower-thirds',
    width: 1920,
    height: 1080,
    durationInFrames: 210,
    props: {
      nameText: 'م. حسام الدين',
      roleText: 'خبير الذكاء الاصطناعي وصناعة المحتوى',
      neonColor: '#06b6d4',
      bgDark: 'rgba(8, 14, 26, 0.88)',
    },
    propSchema: [
      { key: 'nameText', type: 'text', defaultValue: 'م. حسام الدين', label: 'الاسم الرئيسي' },
      { key: 'roleText', type: 'text', defaultValue: 'خبير الذكاء الاصطناعي وصناعة المحتوى', label: 'الصفة أو الحساب' },
      { key: 'neonColor', type: 'color', defaultValue: '#06b6d4', label: 'لون النيون' },
    ],
    code: `const MgCyberLowerThird = ({ item }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = item.props || {};
  const nameText = String(p.nameText || 'م. حسام الدين');
  const roleText = String(p.roleText || 'خبير الذكاء الاصطناعي وصناعة المحتوى');
  const neon = p.neonColor || '#06b6d4';
  const bg = p.bgDark || 'rgba(8, 14, 26, 0.88)';
  const rtl = (s) => /[\\u0590-\\u08ff\\ufb1d-\\ufdff\\ufe70-\\ufeff]/.test(String(s));
  const bidi = (s) => ({ direction: rtl(s) ? 'rtl' : 'ltr', unicodeBidi: 'plaintext' });

  const entrance = spring({
    frame,
    fps,
    config: { damping: 13, mass: 0.6, stiffness: 140 },
  });

  // Arabic names mirror the whole bar: anchored right, sliding in from the right,
  // neon edge and square corner on the left, beam growing leftwards.
  const R = rtl(nameText);
  const slideX = interpolate(entrance, [0, 1], [R ? 100 : -100, 0]);
  const barWidth = interpolate(entrance, [0, 1], [0, 100]);
  const opacity = interpolate(entrance, [0, 0.5, 1], [0, 1, 1]);
  const thinEdge = '1px solid rgba(255,255,255,0.08)';
  const neonEdge = '4px solid ' + neon;

  return React.createElement(AbsoluteFill, {
    style: {
      display: 'flex',
      flexDirection: 'column',
      justifyContent: 'flex-end',
      direction: R ? 'rtl' : 'ltr',
      padding: '0 80px 80px 80px',
      fontFamily: 'Cairo, Segoe UI, Arial, sans-serif',
      boxSizing: 'border-box',
      pointerEvents: 'none',
    }
  },
    React.createElement('div', {
      style: {
        transform: 'translateX(' + slideX + 'px)',
        opacity: opacity,
        display: 'inline-flex',
        flexDirection: 'column',
        alignItems: 'flex-start',
        position: 'relative',
        maxWidth: 720,
      }
    },
      // Glow pill
      React.createElement('div', {
        style: {
          background: bg,
          backdropFilter: 'blur(20px)',
          borderRight: R ? thinEdge : neonEdge,
          borderTop: '1px solid rgba(255,255,255,0.15)',
          borderBottom: '1px solid rgba(255,255,255,0.1)',
          borderLeft: R ? neonEdge : thinEdge,
          borderRadius: R ? '0 12px 12px 12px' : '12px 0 12px 12px',
          padding: '16px 28px',
          boxShadow: '0 12px 36px rgba(0,0,0,0.6), 0 0 24px ' + neon + '44',
        }
      },
        // Name
        React.createElement('div', {
          style: Object.assign({
            fontSize: 34,
            fontWeight: 800,
            color: '#ffffff',
            lineHeight: 1.2,
            textShadow: '0 2px 8px rgba(0,0,0,0.7)',
          }, bidi(nameText))
        }, nameText),
        // Role
        React.createElement('div', {
          style: Object.assign({
            fontSize: 20,
            fontWeight: 600,
            color: neon,
            marginTop: 6,
            letterSpacing: rtl(roleText) ? 0 : '0.3px',
          }, bidi(roleText))
        }, roleText)
      ),
      // Animated underline beam
      React.createElement('div', {
        style: {
          height: 3,
          width: barWidth + '%',
          background: 'linear-gradient(' + (R ? '270deg' : '90deg') + ', ' + neon + ', transparent)',
          boxShadow: '0 0 10px ' + neon,
          marginTop: 4,
          borderRadius: 2,
        }
      })
    )
  );
};`,
  },
  {
    id: 'mg-social-subscribe',
    name: 'شريط اشتراك ومتابعة — Social Subscribe Bar',
    desc: 'بطاقة تفاعلية لمطالبة المشاهدين بالمتابعة والاشتراك مع جرس تنبيهات متحرك',
    category: 'call-to-action',
    width: 1920,
    height: 1080,
    durationInFrames: 240,
    props: {
      channelName: 'قناة صانع المحتوى',
      handleText: '@CreatorStudio',
      buttonText: 'اشتراك',
      subscribedText: 'مشترك ✓',
      accentColor: '#ef4444',
    },
    propSchema: [
      { key: 'channelName', type: 'text', defaultValue: 'قناة صانع المحتوى', label: 'اسم القناة' },
      { key: 'handleText', type: 'text', defaultValue: '@CreatorStudio', label: 'المعرف' },
      { key: 'buttonText', type: 'text', defaultValue: 'اشتراك', label: 'نص الزر قبل النقر' },
      { key: 'subscribedText', type: 'text', defaultValue: 'مشترك ✓', label: 'نص الزر بعد النقر' },
      { key: 'accentColor', type: 'color', defaultValue: '#ef4444', label: 'لون الزر' },
    ],
    code: `const MgSocialSubscribe = ({ item }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = item.props || {};
  const channel = String(p.channelName || 'قناة صانع المحتوى');
  const handle = String(p.handleText || '@CreatorStudio');
  const btnText = String(p.buttonText || 'اشتراك');
  const doneText = String(p.subscribedText || 'مشترك ✓');
  const accent = p.accentColor || '#ef4444';
  const rtl = (s) => /[\\u0590-\\u08ff\\ufb1d-\\ufdff\\ufe70-\\ufeff]/.test(String(s));
  const bidi = (s) => ({ direction: rtl(s) ? 'rtl' : 'ltr', unicodeBidi: 'plaintext' });

  const pop = spring({
    frame,
    fps,
    config: { damping: 12, mass: 0.5, stiffness: 150 },
  });

  const scale = interpolate(pop, [0, 1], [0.8, 1]);
  const opacity = interpolate(pop, [0, 1], [0, 1]);

  // Click trigger at frame 60
  const isClicked = frame >= 60;
  const clickPop = spring({
    frame: frame - 60,
    fps,
    config: { damping: 10, mass: 0.4, stiffness: 220 },
  });
  const btnScale = isClicked ? interpolate(clickPop, [0, 0.4, 1], [1, 0.88, 1]) : 1;

  // Bell ring after click
  const bellSwing = isClicked ? Math.sin((frame - 60) * 0.45) * Math.max(0, 1 - (frame - 60) / 40) * 16 : 0;

  // An Arabic channel reads right-to-left: avatar on the right, bell on the left,
  // and the name/handle column aligned to the right; Latin keeps the LTR row.
  const R = rtl(channel);
  const textAlign = R ? 'right' : 'left';

  return React.createElement(AbsoluteFill, {
    style: {
      display: 'flex',
      justifyContent: 'flex-end',
      alignItems: 'center',
      paddingBottom: 72,
      fontFamily: 'Cairo, Segoe UI, Arial, sans-serif',
      boxSizing: 'border-box',
      pointerEvents: 'none',
    }
  },
    React.createElement('div', {
      style: {
        transform: 'scale(' + scale + ')',
        opacity: opacity,
        direction: R ? 'rtl' : 'ltr',
        display: 'flex',
        alignItems: 'center',
        gap: 24,
        background: 'rgba(15, 23, 42, 0.92)',
        backdropFilter: 'blur(20px)',
        border: '1.5px solid rgba(255, 255, 255, 0.16)',
        borderRadius: 999,
        padding: R ? '14px 22px 14px 28px' : '14px 28px 14px 22px',
        boxShadow: '0 16px 40px rgba(0,0,0,0.5)',
      }
    },
      // Avatar placeholder
      React.createElement('div', {
        style: {
          width: 56,
          height: 56,
          borderRadius: '50%',
          background: 'linear-gradient(135deg, ' + accent + ', #f97316)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: '#fff',
          fontWeight: 800,
          fontSize: 24,
          boxShadow: '0 4px 12px ' + accent + '66',
        }
      }, channel.slice(0, 1) || '★'),

      // Text Info
      React.createElement('div', {
        style: {
          display: 'flex',
          flexDirection: 'column',
          textAlign: textAlign,
        }
      },
        React.createElement('div', {
          style: Object.assign({
            fontSize: 22,
            fontWeight: 800,
            color: '#ffffff',
            lineHeight: 1.2,
          }, bidi(channel), { textAlign: textAlign })
        }, channel),
        React.createElement('div', {
          style: Object.assign({
            fontSize: 16,
            fontWeight: 600,
            color: 'rgba(255, 255, 255, 0.6)',
            marginTop: 3,
          }, bidi(handle), { textAlign: textAlign })
        }, handle)
      ),

      // Subscribe Button
      React.createElement('div', {
        style: Object.assign({
          transform: 'scale(' + btnScale + ')',
          background: isClicked ? 'rgba(255,255,255,0.18)' : accent,
          color: '#ffffff',
          fontWeight: 800,
          fontSize: 18,
          padding: '10px 24px',
          borderRadius: 999,
          boxShadow: isClicked ? 'none' : '0 4px 14px ' + accent + '77',
        }, bidi(isClicked ? doneText : btnText))
      }, isClicked ? doneText : btnText),

      // Bell Icon
      React.createElement('div', {
        style: {
          transform: 'rotate(' + bellSwing + 'deg)',
          fontSize: 26,
          color: isClicked ? '#fbbf24' : 'rgba(255,255,255,0.6)',
        }
      }, '🔔')
    )
  );
};`,
  },
  {
    id: 'mg-breaking-news-bar',
    name: 'شريط خبر عاجل — Breaking News Banner',
    desc: 'شريط إخباري متحرك بأسلوب القنوات التلفزيونية العالمية مع وميض عاجل وشريط نص متحرك',
    category: 'infographics',
    width: 1920,
    height: 1080,
    durationInFrames: 270,
    props: {
      badgeText: 'عاجل',
      headlineText: 'تحديثات حصرية: إطلاق أقوى نموذج مونتاج ذكي مخصص لصناع المحتوى العرب',
      accentColor: '#dc2626',
    },
    propSchema: [
      { key: 'badgeText', type: 'text', defaultValue: 'عاجل', label: 'شارة الخبر' },
      { key: 'headlineText', type: 'text', defaultValue: 'تحديثات حصرية: إطلاق أقوى نموذج مونتاج ذكي مخصص لصناع المحتوى العرب', label: 'نص الخبر' },
      { key: 'accentColor', type: 'color', defaultValue: '#dc2626', label: 'لون الشارة' },
    ],
    code: `const MgBreakingNewsBar = ({ item }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = item.props || {};
  const badge = String(p.badgeText || 'عاجل');
  const headline = String(p.headlineText || 'تحديثات حصرية: إطلاق أقوى نموذج مونتاج ذكي');
  const accent = p.accentColor || '#dc2626';
  const rtl = (s) => /[\\u0590-\\u08ff\\ufb1d-\\ufdff\\ufe70-\\ufeff]/.test(String(s));
  // An Arabic bar reads right-to-left: badge on the right, and an over-long
  // headline is clipped at its end (left) instead of losing its first words.
  const barDirection = rtl(headline) ? 'rtl' : 'ltr';

  const entrance = spring({
    frame,
    fps,
    config: { damping: 14, mass: 0.6, stiffness: 130 },
  });
  const barY = interpolate(entrance, [0, 1], [100, 0]);
  const opacity = interpolate(entrance, [0, 0.4, 1], [0, 1, 1]);

  // Subtle pulse on badge
  const pulse = Math.sin(frame * 0.12) * 0.08 + 1;

  return React.createElement(AbsoluteFill, {
    style: {
      display: 'flex',
      flexDirection: 'column',
      justifyContent: 'flex-end',
      fontFamily: 'Cairo, Segoe UI, Arial, sans-serif',
      boxSizing: 'border-box',
      pointerEvents: 'none',
      padding: '0 0 48px 0',
    }
  },
    React.createElement('div', {
      style: {
        transform: 'translateY(' + barY + 'px)',
        opacity: opacity,
        width: '100%',
        direction: barDirection,
        display: 'flex',
        alignItems: 'stretch',
        height: 68,
        background: 'rgba(10, 12, 18, 0.94)',
        borderTop: '2px solid rgba(255, 255, 255, 0.2)',
        boxShadow: '0 -8px 28px rgba(0,0,0,0.6)',
      }
    },
      // Red Breaking Badge
      React.createElement('div', {
        style: {
          background: accent,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '0 36px',
          color: '#ffffff',
          fontWeight: 900,
          fontSize: 26,
          letterSpacing: rtl(badge) ? 0 : '1px',
          unicodeBidi: 'plaintext',
          transform: 'scale(' + pulse + ')',
          transformOrigin: 'center',
          boxShadow: '0 0 20px ' + accent + '88',
        }
      }, badge),

      // Scrolling or Static Headline
      React.createElement('div', {
        style: {
          flex: 1,
          display: 'flex',
          alignItems: 'center',
          padding: '0 32px',
          color: '#ffffff',
          fontWeight: 700,
          fontSize: 24,
          overflow: 'hidden',
          whiteSpace: 'nowrap',
          textOverflow: 'ellipsis',
          unicodeBidi: 'plaintext',
        }
      }, headline)
    )
  );
};`,
  },
  {
    id: 'mg-rating-card',
    name: 'بطاقة التقييم والآراء — 5-Star Review Card',
    desc: 'عرض جذاب لتقييم 5 نجوم مع نص رأي العميل، مثالي لفيديوهات الإعلانات والترويج للمنتجات',
    category: 'quote-cards',
    width: 1920,
    height: 1080,
    durationInFrames: 210,
    props: {
      quote: 'هذا البرنامج اختصر علي ساعات عمل في المونتاج اليومي!',
      author: 'محمد علي — يوتيوبر تقني',
      starsCount: 5,
      starColor: '#f59e0b',
    },
    propSchema: [
      { key: 'quote', type: 'text', defaultValue: 'هذا البرنامج اختصر علي ساعات عمل في المونتاج اليومي!', label: 'نص الرأي' },
      { key: 'author', type: 'text', defaultValue: 'محمد علي — يوتيوبر تقني', label: 'صاحب الرأي' },
      { key: 'starsCount', type: 'number', defaultValue: 5, label: 'عدد النجوم', min: 1, max: 5 },
      { key: 'starColor', type: 'color', defaultValue: '#f59e0b', label: 'لون النجوم' },
    ],
    code: `const MgRatingCard = ({ item }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = item.props || {};
  const quote = String(p.quote || 'هذا البرنامج اختصر علي ساعات عمل في المونتاج اليومي!');
  const author = String(p.author || 'محمد علي — يوتيوبر تقني');
  const count = Math.min(5, Math.max(1, Number(p.starsCount) || 5));
  const starColor = p.starColor || '#f59e0b';
  const rtl = (s) => /[\\u0590-\\u08ff\\ufb1d-\\ufdff\\ufe70-\\ufeff]/.test(String(s));
  const bidi = (s) => ({ direction: rtl(s) ? 'rtl' : 'ltr', unicodeBidi: 'plaintext' });

  const cardPop = spring({
    frame,
    fps,
    config: { damping: 13, mass: 0.6, stiffness: 140 },
  });
  const scale = interpolate(cardPop, [0, 1], [0.85, 1]);
  const opacity = interpolate(cardPop, [0, 1], [0, 1]);

  return React.createElement(AbsoluteFill, {
    style: {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      fontFamily: 'Cairo, Segoe UI, Arial, sans-serif',
      boxSizing: 'border-box',
      pointerEvents: 'none',
      padding: '0 60px',
    }
  },
    React.createElement('div', {
      style: {
        transform: 'scale(' + scale + ')',
        opacity: opacity,
        maxWidth: 780,
        background: 'rgba(15, 23, 42, 0.9)',
        backdropFilter: 'blur(20px)',
        border: '1.5px solid rgba(255, 255, 255, 0.15)',
        borderRadius: 24,
        padding: '36px 44px',
        boxShadow: '0 20px 48px rgba(0,0,0,0.5)',
        textAlign: 'center',
      }
    },
      // Stars row
      React.createElement('div', {
        style: {
          display: 'flex',
          justifyContent: 'center',
          gap: 10,
          fontSize: 36,
          color: starColor,
          marginBottom: 20,
        }
      },
        Array.from({ length: 5 }).map((_, i) => {
          const starSpring = spring({
            frame: frame - (i * 4),
            fps,
            config: { damping: 10, stiffness: 200 },
          });
          const starScale = i < count ? interpolate(starSpring, [0, 1], [0, 1]) : 1;
          const starOpacity = i < count ? interpolate(starSpring, [0, 1], [0, 1]) : 0.2;
          return React.createElement('span', {
            key: i,
            style: {
              transform: 'scale(' + Math.max(0, starScale) + ')',
              opacity: starOpacity,
              display: 'inline-block',
            }
          }, '★');
        })
      ),

      // Quote Text
      React.createElement('div', {
        style: Object.assign({
          fontSize: 28,
          fontWeight: 700,
          color: '#ffffff',
          lineHeight: 1.4,
          marginBottom: 16,
        }, bidi(quote), { textAlign: 'center' })
      }, '« ' + quote + ' »'),

      // Author
      React.createElement('div', {
        style: Object.assign({
          fontSize: 18,
          fontWeight: 600,
          color: starColor,
        }, bidi(author), { textAlign: 'center' })
      }, author)
    )
  );
};`,
  },
];
