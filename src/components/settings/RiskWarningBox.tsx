import { useState } from 'react';
import { theme, themeAlpha } from '../../theme';
import { Icon } from '../icons';
import { useT } from '../../i18n/locale';

export const RISK_WARNING_AR = 'تنبيه: ربط اشتراكك الشخصي (Google AI Pro / ChatGPT) بهذا البرنامج عبر أداة سطر الأوامر قد يخالف شروط استخدام مزوّد الخدمة، وقد يؤدي إلى تقييد حسابك أو إيقافه. الاستخدام على مسؤوليتك الشخصية بالكامل.';
export const RISK_WARNING_EN = 'Warning: connecting your personal subscription (Google AI Pro / ChatGPT) to this app through its command-line tool may violate the provider\'s terms of service and can lead to your account being restricted or suspended. Use entirely at your own risk.';

export function RiskWarningBox({
  acknowledged,
  onToggleAcknowledge,
  warningAr = RISK_WARNING_AR,
  warningEn = RISK_WARNING_EN,
}: {
  readonly acknowledged: boolean;
  readonly onToggleAcknowledge: (checked: boolean) => void | Promise<void>;
  /** Provider-specific warning copy; defaults to the subscription-CLI warning. */
  readonly warningAr?: string;
  readonly warningEn?: string;
}) {
  const t = useT();
  const [busy, setBusy] = useState(false);

  const handleChange = async (checked: boolean) => {
    setBusy(true);
    try {
      await onToggleAcknowledge(checked);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      style={{
        padding: '10px 12px',
        borderRadius: 4,
        border: `1px solid ${acknowledged ? theme.border : theme.danger}`,
        background: acknowledged ? themeAlpha.ink(0.02) : 'rgba(230, 80, 80, 0.08)',
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: acknowledged ? theme.textDim : theme.danger, fontWeight: 600, fontSize: 11.5 }}>
        <Icon name="info" size={14} />
        <span>{t('风险提示 · Risk Warning')}</span>
      </div>
      <p
        dir="rtl"
        style={{
          margin: 0,
          fontSize: 11,
          lineHeight: 1.6,
          color: theme.text,
          fontFamily: 'system-ui, -apple-system, Segoe UI, Tahoma, sans-serif',
        }}
      >
        {warningAr}
      </p>
      <p
        dir="ltr"
        style={{
          margin: 0,
          fontSize: 10.5,
          lineHeight: 1.5,
          color: theme.textDim,
        }}
      >
        {warningEn}
      </p>
      <label
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 7,
          cursor: busy ? 'default' : 'pointer',
          marginTop: 2,
          userSelect: 'none',
          fontSize: 11,
          fontWeight: 600,
          color: acknowledged ? theme.success : theme.text,
        }}
      >
        <input
          type="checkbox"
          checked={acknowledged}
          disabled={busy}
          onChange={(e) => { void handleChange(e.target.checked); }}
          style={{ cursor: busy ? 'default' : 'pointer' }}
        />
        <span>{t('أفهم ذلك / I understand')}</span>
      </label>
    </div>
  );
}
