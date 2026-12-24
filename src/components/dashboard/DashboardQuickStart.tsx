import { useT } from '../../i18n/locale';
import { Icon } from '../icons';

// A pristine writable workspace includes a seeded example project. Keep the
// quick-start useful for either an empty or a small workspace without guessing
// whether the sole project's translated name identifies the example.
export function shouldShowDashboardQuickStart(projectCount: number): boolean {
  return projectCount <= 1;
}

export function DashboardQuickStart({ onNew, onImport, busy }: {
  onNew: () => void;
  onImport: () => void;
  busy: boolean;
}) {
  const t = useT();
  return (
    <section className="cc-dashboard-quickstart" aria-labelledby="cc-dashboard-quickstart-title">
      <div className="cc-dashboard-quickstart-inner">
        <div className="cc-dashboard-quickstart-copy">
          <div className="cc-dashboard-quickstart-kicker"><Icon name="film" size={18} /> OpenChatCut</div>
          <h2 id="cc-dashboard-quickstart-title">{t('开始制作视频工程')}</h2>
          <p>{t('新建工程即可手动剪辑。需要对话式剪辑时，再配置 AI 模型。')}</p>
          <div className="cc-dashboard-quickstart-actions">
            <button type="button" className="cc-dashboard-primary" onClick={onNew}>
              <Icon name="plus" size={18} /> {t('新建工程')}
            </button>
            <button type="button" className="cc-dashboard-secondary" onClick={onImport} disabled={busy}>
              <Icon name="upload" size={16} /> <span>{t('打开已保存的工程')} <bdi>(.ccproj)</bdi></span>
            </button>
          </div>
        </div>
        <div className="cc-dashboard-quickstart-art" aria-hidden="true">
          <div className="cc-dashboard-art-preview"><Icon name="play" size={25} /></div>
          <div className="cc-dashboard-art-ruler" />
          <div className="cc-dashboard-art-tracks"><span /><span /><span /></div>
          <div className="cc-dashboard-art-tracks cc-dashboard-art-tracks-second"><span /><span /></div>
          <div className="cc-dashboard-art-playhead" />
        </div>
      </div>
    </section>
  );
}
