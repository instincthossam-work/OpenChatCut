import * as React from 'react';
import { getLocale } from '../../i18n/locale';
import type { ChatPanelController } from './chatPanelController';
import { CAPABILITY_LABELS, formatCapabilityNames, missingCreativeCaps } from './capabilityBanner';

export function CapabilityBanner({ controller }: { controller: ChatPanelController }) {
  const { props, t } = controller;
  const [dismissed, setDismissed] = React.useState(false);
  const [expanded, setExpanded] = React.useState(false);
  const detailsId = React.useId();
  const missing = missingCreativeCaps();
  if (dismissed || !props.onOpenSettings || missing.length === 0) return null;
  const names = formatCapabilityNames(
    missing.map((key) => t(CAPABILITY_LABELS[key] ?? key)),
    getLocale(),
  );
  return <section className="cc-chat-capability-banner cc-chat-capability-compact"
    aria-label={t('AI 创作工具需要配置')}
    onKeyDown={(event) => {
      // Keep native button activation; the editor's global Space/Enter
      // shortcuts must not handle focused setup/disclosure/dismiss controls.
      if ((event.key === ' ' || event.key === 'Enter') && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey) event.stopPropagation();
    }}>
    <div className="cc-capability-compact-heading">
      <div className="cc-capability-compact-copy">
        <strong>{t('AI 创作工具需要配置')}</strong>
        <span>{t('仍可手动剪辑。')}</span>
      </div>
      <button type="button" className="cc-chat-capability-banner-close" aria-label={t('关闭')}
        onClick={() => setDismissed(true)}>×</button>
    </div>
    <div className="cc-capability-compact-actions">
      <button type="button" className="cc-capability-setup" onClick={() => props.onOpenSettings?.()}>
        {t('去设置配置')}
      </button>
      <button type="button" className="cc-capability-disclosure" aria-expanded={expanded}
        aria-controls={detailsId} onClick={() => setExpanded(value => !value)}>
        {t('查看未配置能力')}<span aria-hidden="true">{expanded ? '▴' : '▾'}</span>
      </button>
    </div>
    <div id={detailsId} className="cc-capability-compact-details" hidden={!expanded}>
      {t('以下能力未配置，相关功能暂不可用：')}{names}
    </div>
  </section>;
}
