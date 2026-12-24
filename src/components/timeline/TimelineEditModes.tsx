import { Icon, type IconName } from '../icons';
import { useT } from '../../i18n/locale';
import type { EditMode } from './timelineUtil';

interface ModeOption {
  mode: EditMode;
  icon: IconName;
  label: string;
  tip: string;
}

const modeGroupLabel = (t: ReturnType<typeof useT>) => t('编辑工具');

function modeOptions(t: ReturnType<typeof useT>, mode: EditMode): ModeOption[] {
  return [
    { mode: 'selection', icon: 'cursor', label: t('选择工具'), tip: t('选择模式 (V)：拖动移动 / 裁剪首尾') },
    { mode: 'trim', icon: 'trim', label: t('修剪工具'), tip: t('修剪模式 (N)：裁剪片段边缘，后续片段自动跟随合缝（波纹）') },
    { mode: 'slip', icon: 'swap', label: t('滑移工具'), tip: t('滑移模式 (U)：保持时间线位置和时长，仅拖动源素材区间') },
    { mode: 'rate-stretch', icon: 'rateStretch', label: t('比率拉伸工具'), tip: mode === 'rate-stretch'
      ? t('退出比率拉伸，返回选择模式')
      : t('比率拉伸：拖动片段首尾，保持源区间并改变播放速度') },
    { mode: 'blade', icon: 'blade', label: t('刀片工具'), tip: t('刀片模式 (B)：点击片段在该处切分') },
    { mode: 'pen', icon: 'pencil', label: t('钢笔工具'), tip: t('钢笔模式 (P)：在选中片段上点击绘制关键帧（视觉片段=透明度，音频片段=音量；纵向=值，拖点改帧/值，右键删点）') },
  ];
}

export function TimelineEditModesView({ mode, onChange, translate }: {
  mode: EditMode;
  onChange: (mode: EditMode) => void;
  translate: ReturnType<typeof useT>;
}) {
  const options = modeOptions(translate, mode);
  const current = options.find((option) => option.mode === mode)!;
  return (
    <div className="cc-timeline-edit-modes" role="group" aria-label={modeGroupLabel(translate)}>
      {options.map((option) => (
        <button type="button" key={option.mode}
          className="cc-timeline-mode-button cc-tip"
          data-tip={option.tip}
          aria-label={option.label}
          aria-description={option.tip}
          aria-pressed={mode === option.mode}
          onKeyDown={(event) => {
            // The timeline's window shortcut dispatcher handles Space/Enter as
            // playback/split. On a focused native mode button those keys should
            // activate the button instead; do not cancel native activation.
            if ((event.key === ' ' || event.key === 'Enter') &&
              !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) event.stopPropagation();
          }}
          onClick={() => onChange(option.mode)}>
          <Icon name={option.icon} size={16} />
        </button>
      ))}
      <span className="cc-timeline-mode-status" role="status" title={current.tip}>
        <span className="cc-timeline-mode-status-name">{current.label}</span>
      </span>
    </div>
  );
}

export function TimelineEditModes(props: { mode: EditMode; onChange: (mode: EditMode) => void }) {
  return <TimelineEditModesView {...props} translate={useT()} />;
}
