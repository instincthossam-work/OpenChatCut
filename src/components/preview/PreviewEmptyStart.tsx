import { useId } from 'react';
import { useT } from '../../i18n/locale';
import { Icon } from '../icons';

/** One real, keyboard-accessible entry into the existing media picker. */
export function PreviewEmptyStart({ busy, onChoose }: { busy: boolean; onChoose: () => void }) {
  const t = useT();
  const helpId = useId();
  const title = busy ? t('正在导入媒体…') : t('添加第一个视频');
  return (
    <button type="button" className="cc-preview-empty cc-preview-empty--first-edit"
      disabled={busy} aria-busy={busy} aria-label={title}
      aria-describedby={busy ? undefined : helpId} onClick={onChoose}>
      <span className="cc-preview-empty-symbol" aria-hidden="true"><Icon name="upload" size={23} /></span>
      <strong>{title}</strong>
      {!busy && <span id={helpId} className="cc-preview-empty-hint">{t('选择视频、图片或音频，也可以拖到这里。')}</span>}
    </button>
  );
}
