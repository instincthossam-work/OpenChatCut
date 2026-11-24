import type { MediaAsset } from '../editor/types';
import { useT } from '../i18n/locale';
import { startBackgroundRemoval } from '../background-removal/runBackgroundRemoval';
import { removalSourceKind } from '../background-removal/removalPlan';

/** Media-pool asset menu entry: cut the person out into a new alpha asset. */
export function RemoveBackgroundMenuButton({ asset, onDone }: { asset: MediaAsset; onDone: () => void }) {
  const t = useT();
  if (!removalSourceKind(asset.kind) || !asset.src) return null;
  return (
    <button
      type="button"
      title={t('本地离线人像抠像，生成带透明通道的新素材')}
      onClick={() => {
        startBackgroundRemoval({ src: asset.src, kind: asset.kind, name: asset.sourceFilename ?? asset.name });
        onDone();
      }}
    >
      {t('去除背景')}
    </button>
  );
}
