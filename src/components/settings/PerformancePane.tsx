// Settings → 界面 → 性能: the detected device tier, the tier's recommended
// defaults, and per-setting overrides. Values apply immediately and live in
// this browser profile (src/device/performanceStore.ts); "recommended" means
// "no override", so a later tier change keeps following the device.
import { useEffect, useState, type ChangeEvent } from 'react';
import { theme } from '../../theme';
import { useT } from '../../i18n/locale';
import { isolateAuto, isolateLtr } from '../../i18n/bidi';
import { tCount } from '../../i18n/count';
import type { DeviceTier } from '../../device/deviceTier';
import {
  MAX_BACKGROUND_CONCURRENCY,
  MIN_BACKGROUND_CONCURRENCY,
  type PerformanceSettings,
  type PreviewProxyProfile,
  type TimelineDetail,
} from '../../device/performanceDefaults';
import { resetPerformanceToRecommended, setPerformanceOverride } from '../../device/performanceStore';
import { usePerformanceSnapshot } from '../../device/usePerformance';
import type { SettingsVendorPage } from './settingsFields';
import { fieldCardBox, fieldHead, fieldHint, pageNote, pane, select, testBtn } from './settingsVendorPane.styles';
import { Icon } from '../icons';
import { nextResetConfirm } from '../../ui/resetConfirm';

export const PERFORMANCE_SETTINGS_PAGE = 'display/performance';

type Translate = ReturnType<typeof useT>;

function tierLabel(t: Translate, tier: DeviceTier): string {
  return tier === 'low' ? t('低配') : tier === 'high' ? t('高配') : t('中配');
}

function proxyLabel(t: Translate, profile: PreviewProxyProfile): string {
  return profile === 'lite' ? t('轻量：1080p 及以上素材生成 720p 代理') : t('标准：仅高于 1080p 的素材生成代理');
}

function detailLabel(t: Translate, detail: TimelineDetail): string {
  return detail === 'low' ? t('精简（波形更稀疏）') : t('标准');
}

const RECOMMENDED = '';
const CONCURRENCY_VALUES = Array.from(
  { length: MAX_BACKGROUND_CONCURRENCY - MIN_BACKGROUND_CONCURRENCY + 1 },
  (_, index) => MIN_BACKGROUND_CONCURRENCY + index,
);

function OverrideSelect<K extends keyof PerformanceSettings>({ label, note, setting, value, recommendedLabel, options }: {
  label: string;
  note: string;
  setting: K;
  value: PerformanceSettings[K] | undefined;
  recommendedLabel: string;
  options: readonly { value: PerformanceSettings[K]; label: string }[];
}) {
  const t = useT();
  const onChange = (event: ChangeEvent<HTMLSelectElement>) => {
    const raw = event.target.value;
    const picked = options.find((option) => String(option.value) === raw);
    setPerformanceOverride(setting, picked?.value);
  };
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
      <span style={fieldHead}>{label}</span>
      <select value={value === undefined ? RECOMMENDED : String(value)} onChange={onChange} style={select}>
        <option value={RECOMMENDED}>{t('推荐（{value}）', { value: recommendedLabel })}</option>
        {options.map((option) => (
          <option key={String(option.value)} value={String(option.value)}>{option.label}</option>
        ))}
      </select>
      <span style={fieldHint}>{note}</span>
    </label>
  );
}

export function PerformancePane({ page, hint }: { page: SettingsVendorPage; hint: string }) {
  const t = useT();
  const snapshot = usePerformanceSnapshot();
  const { detected, tier, recommended, overrides } = snapshot;
  // The device facts are values, not prose: a GPU name and a memory figure keep
  // their own order inside the Arabic line, and the separators between them stay
  // in the reading order of the sentence.
  const facts = [
    detected?.gpuName ? isolateAuto(detected.gpuName) : '',
    detected?.logicalCores ? tCount('{n} 线程', detected.logicalCores) : '',
    detected?.memoryGb ? t('{n} GB 内存', { n: isolateLtr(String(detected.memoryGb)) }) : '',
    detected ? (detected.source === 'desktop' ? t('来自桌面版硬件检测') : t('来自浏览器检测')) : t('检测中…'),
  ].filter(Boolean).join(' · ');
  const hasOverrides = Object.keys(overrides).length > 0;
  const [resetArmed, setResetArmed] = useState(false);
  useEffect(() => {
    if (!resetArmed) return;
    const timer = window.setTimeout(() => setResetArmed(false), 5000);
    return () => window.clearTimeout(timer);
  }, [resetArmed]);
  // Changing any override disarms a pending reset.
  useEffect(() => { setResetArmed(false); }, [overrides]);
  return (
    <div style={pane}>
      <div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {page.icon && <Icon name={page.icon} size={18} />}
          <b style={{ fontSize: 13 }}>{t(page.title)}</b>
        </div>
        <div style={{ fontSize: 11.5, color: theme.textDim, marginTop: 3, paddingInlineStart: 26 }}>{t(hint)}</div>
      </div>
      <section style={fieldCardBox}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 12.5 }}>
              {t('设备等级：{tier}', { tier: tierLabel(t, tier) })}
            </div>
            <div style={{ ...pageNote, marginTop: 2 }}>{facts}</div>
          </div>
          <button type="button" disabled={!hasOverrides}
            onClick={() => { const next = nextResetConfirm(resetArmed); setResetArmed(next.armed); if (next.shouldReset) resetPerformanceToRecommended(); }}
            style={{ ...testBtn, cursor: hasOverrides ? 'pointer' : 'default', opacity: hasOverrides ? 1 : 0.5, ...(resetArmed ? { color: '#e5484d', borderColor: '#e5484d' } : {}) }}>
            {resetArmed ? t('确认恢复推荐设置') : t('恢复推荐设置')}
          </button>
        </div>
        {page.note && <div style={{ ...pageNote, marginTop: 9 }}>{t(page.note)}</div>}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 9, marginTop: 11 }}>
          <OverrideSelect
            label={t('预览代理')}
            note={t('只影响使用代理的预览；预览画质选为「高清」时始终播放原始素材。')}
            setting="previewProxyProfile"
            value={overrides.previewProxyProfile}
            recommendedLabel={proxyLabel(t, recommended.previewProxyProfile)}
            options={(['standard', 'lite'] as const).map((value) => ({ value, label: proxyLabel(t, value) }))}
          />
          <OverrideSelect
            label={t('时间线波形细节')}
            note={t('精简模式每 4 像素绘制一根波形柱，减轻长时间线的绘制负担。')}
            setting="timelineDetail"
            value={overrides.timelineDetail}
            recommendedLabel={detailLabel(t, recommended.timelineDetail)}
            options={(['standard', 'low'] as const).map((value) => ({ value, label: detailLabel(t, value) }))}
          />
          <OverrideSelect
            label={t('后台分析并发数')}
            note={t('同时进行的项目缩略图渲染与响度分析数量。语义索引与音乐分析始终逐个进行。')}
            setting="backgroundConcurrency"
            value={overrides.backgroundConcurrency}
            recommendedLabel={String(recommended.backgroundConcurrency)}
            options={CONCURRENCY_VALUES.map((value) => ({ value, label: String(value) }))}
          />
        </div>
      </section>
    </div>
  );
}
