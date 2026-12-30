// Free Edge TTS settings page: the endpoint is unofficial, so the risk warning
// must be accepted before the provider (and its test button) does anything.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { theme } from '../../theme';
import { isolateLtr } from '../../i18n/bidi';
import { tCount } from '../../i18n/count';
import { useT } from '../../i18n/locale';
import { EDGE_DEFAULT_VOICE } from '../../../shared/edge-tts-voices';
import { VendorIcon } from './vendorIcons';
import { RiskWarningBox } from './RiskWarningBox';
import { modelValue, vendorConfigured, type SettingsVendorPage } from './settingsSchema';
import { fieldCardBox, ON, pageNote, pane, testBtn, testMsg, testRow, WARN } from './settingsVendorPane.styles';
import type { FieldCtx } from './settingsVendorPane';
import { displaySettingsError } from './settingsError';

export const EDGE_RISK_WARNING_AR = 'تنبيه: محرك Edge TTS المجاني يستخدم خدمة «القراءة بصوت عالٍ» في متصفح Microsoft Edge عبر واجهة غير رسمية وغير موثّقة. هذا الاستخدام قد يخالف شروط خدمة Microsoft، وقد تتوقف الخدمة أو تُحظر في أي وقت دون إشعار، والنص الذي تحوّله إلى صوت يُرسَل إلى خوادم Microsoft. الاستخدام على مسؤوليتك الشخصية بالكامل.';
export const EDGE_RISK_WARNING_EN = 'Warning: the free Edge TTS engine uses the Microsoft Edge "Read Aloud" service through an unofficial, undocumented endpoint. This may violate Microsoft\'s terms of service, the service can stop working or be blocked at any time without notice, and the text you synthesize is sent to Microsoft servers. Use entirely at your own risk.';

interface PreviewResult { ok: boolean; message: string }

export function EdgeTtsVendorPane({ page, hint, ctx, children }: {
  readonly page: SettingsVendorPage;
  readonly hint: string;
  readonly ctx: FieldCtx;
  readonly children: ReactNode;
}) {
  const t = useT();
  const acknowledged = ctx.status?.models?.EDGE_TTS_RISK_ACK === '1';
  const on = vendorConfigured(ctx.status, page);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<PreviewResult | null>(null);
  const audioUrl = useRef<string | null>(null);
  useEffect(() => () => { if (audioUrl.current) URL.revokeObjectURL(audioUrl.current); }, []);

  const toggleAcknowledge = async (checked: boolean) => {
    await fetch('/api/keys', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ EDGE_TTS_RISK_ACK: checked ? '1' : '0' }),
    });
    await ctx.refreshStatus();
  };

  const preview = async (): Promise<void> => {
    setBusy(true); setResult(null);
    try {
      const voiceId = (ctx.values.EDGE_TTS_VOICE ?? modelValue(ctx.status, 'EDGE_TTS_VOICE')).trim() || EDGE_DEFAULT_VOICE;
      const response = await fetch('/generate/voice-preview/edge', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ voiceId }),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null) as { error?: string } | null;
        setResult({ ok: false, message: body?.error ? displaySettingsError(body.error, t) : t('试听失败 ({n})', { n: response.status }) });
        return;
      }
      const blob = await response.blob();
      if (audioUrl.current) URL.revokeObjectURL(audioUrl.current);
      audioUrl.current = URL.createObjectURL(blob);
      void new Audio(audioUrl.current).play().catch(() => undefined);
      const words = Number(response.headers.get('X-Edge-Word-Count') ?? 0);
      setResult({ ok: true, message: tCount('试听成功 · {voice} · {n} 个词时间戳', words, { voice: isolateLtr(voiceId) }) });
    } catch (error) {
      setResult({ ok: false, message: displaySettingsError(error instanceof Error ? error.message : String(error), t) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={pane}>
      <div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <VendorIcon vendor={page.vendor} size={18} />
          <b style={{ fontSize: 13 }}>{t(page.title)}</b>
          <span style={{ fontSize: 11, color: on ? ON : theme.textDim }}>{acknowledged ? t('已就绪') : t('需确认提示')}</span>
        </div>
        <div style={{ fontSize: 11.5, color: theme.textDim, marginTop: 3, paddingInlineStart: 26 }}>{t(hint)}</div>
      </div>
      <RiskWarningBox acknowledged={acknowledged} onToggleAcknowledge={toggleAcknowledge}
        warningAr={EDGE_RISK_WARNING_AR} warningEn={EDGE_RISK_WARNING_EN} />
      <section style={fieldCardBox}>
        {page.note && <div style={pageNote}>{t(page.note)}</div>}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 7, marginTop: page.note ? 9 : 0 }}>
          {children}
        </div>
      </section>
      <div style={testRow}>
        <button type="button" onClick={() => { void preview(); }} disabled={busy || !acknowledged}
          style={{ ...testBtn, opacity: busy || !acknowledged ? 0.6 : 1, cursor: busy || !acknowledged ? 'default' : 'pointer' }}>
          {busy ? t('试听中…') : t('试听音色')}
        </button>
        {result ? (
          <span style={{ ...testMsg, color: result.ok ? ON : WARN }} title={result.message}>
            {result.ok ? '✓ ' : '✗ '}{result.message}
          </span>
        ) : !busy && (
          <span style={{ ...testMsg, color: theme.textDim }}>
            {acknowledged ? t('用当前音色合成一句阿拉伯语示例并播放（会连接微软服务器）') : t('请先确认上方的风险提示')}
          </span>
        )}
      </div>
    </div>
  );
}
