import { useMemo, useState } from 'react';
import {
  CINEMA_PRESETS, MARKETING_PRESETS, applyCinemaPresets, applyMarketingPresets,
  badgeFor, defaultStudioEntry, studioEntries, type StudioEntry, type StudioKind,
} from '../../shared/studio-catalog';
import type { MediaAsset, TimelineState } from '../editor/types';
import { postImageGeneration, requestImage } from '../generate/image';
import type { MobileUploadRecord } from '../media/mobileUploadApi';
import { submitVideo } from '../generate/video';
import { submitVoice } from '../generate/voice';
import { submitMusic } from '../generate/music';
import { useT } from '../i18n/locale';

const KINDS: { kind: StudioKind; labelKey: string }[] = [
  { kind: 'image', labelKey: 'صورة' },
  { kind: 'video', labelKey: 'فيديو' },
  { kind: 'voice', labelKey: 'صوت' },
  { kind: 'music', labelKey: 'موسيقى' },
];

/**
 * Studio shell (phase 1): unified catalog over existing providers with
 * source/cost badges. Paid API entries stay hidden until explicitly enabled.
 * Results flow back through the existing generate paths into the media pool.
 */
export function StudioPanel({ state, onAssets, onImportGenerated }: {
  state?: TimelineState;
  onAssets?: (assets: MediaAsset[]) => void;
  onImportGenerated?: (record: MobileUploadRecord) => Promise<void>;
}) {
  const t = useT();
  const [kind, setKind] = useState<StudioKind>('image');
  const [paidEnabled, setPaidEnabled] = useState(false);
  const [selectedId, setSelectedId] = useState<string | undefined>(() => defaultStudioEntry('image')?.id);
  const [prompt, setPrompt] = useState('');
  const [presets, setPresets] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const entries = useMemo(() => studioEntries({ kind, paidEnabled }), [kind, paidEnabled]);
  const selected: StudioEntry | undefined =
    entries.find((e) => e.id === selectedId) ?? defaultStudioEntry(kind, paidEnabled);

  const switchKind = (next: StudioKind) => {
    setKind(next);
    setSelectedId(defaultStudioEntry(next, paidEnabled)?.id);
  };

  const generate = async () => {
    if (!selected || !prompt.trim() || busy) return;
    setBusy(true); setMessage('');
    const finalPrompt = applyMarketingPresets(applyCinemaPresets(prompt, presets), presets);
    try {
      if (selected.kind === 'image' && !state && onImportGenerated) {
        const outcome = await postImageGeneration({
          model: selected.route, falModel: selected.falModel,
          prompt: finalPrompt, name: prompt.slice(0, 60),
        });
        if (outcome.kind === 'paths') {
          for (const path of outcome.paths) {
            await onImportGenerated({ id: path, name: prompt.slice(0, 60), mime: 'image/jpeg', bytes: 0, path, createdAt: Date.now() });
          }
          setMessage(t('تمت الإضافة إلى مجموعة الوسائط'));
        } else setMessage(t('بدأ التوليد، ستظهر النتيجة في مجموعة الوسائط'));
      } else if (selected.kind === 'image' && state) {
        const outcome = await requestImage({
          model: selected.route as never, falModel: selected.falModel,
          prompt: finalPrompt, name: prompt.slice(0, 60),
        }, state);
        if (outcome.kind === 'assets') { onAssets?.(outcome.assets); setMessage(t('تمت الإضافة إلى مجموعة الوسائط')); }
        else setMessage(t('بدأ التوليد، ستظهر النتيجة في مجموعة الوسائط'));
      } else if (!state) {
        setMessage(t('افتح الاستوديو من داخل المحرر لتوليد الفيديو والصوت'));
      } else if (selected.kind === 'video') {
        await submitVideo({
          model: selected.route as never, falModel: selected.falModel,
          prompt: finalPrompt, name: prompt.slice(0, 60),
        }, state);
        setMessage(t('بدأ التوليد، ستظهر النتيجة في مجموعة الوسائط'));
      } else if (selected.kind === 'music') {
        await submitMusic({
          provider: selected.route as never, prompt: finalPrompt, name: prompt.slice(0, 60),
        }, state);
        setMessage(t('بدأ التوليد، ستظهر النتيجة في مجموعة الوسائط'));
      } else {
        const asset = await submitVoice({
          provider: selected.route as never, voiceId: '', text: prompt,
        } as never, state);
        onAssets?.([asset]); setMessage(t('تمت الإضافة إلى مجموعة الوسائط'));
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    } finally { setBusy(false); }
  };

  return (
    <section aria-label={t('الاستوديو')} style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: 12 }}>
      <header style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
        <b>{t('الاستوديو')}</b>
        {KINDS.map(({ kind: k, labelKey }) => (
          <button key={k} type="button" onClick={() => switchKind(k)}
            aria-pressed={kind === k} style={{ fontWeight: kind === k ? 700 : 400 }}>
            {t(labelKey)}
          </button>
        ))}
        <label style={{ marginInlineStart: 'auto', fontSize: 12 }}>
          <input type="checkbox" checked={paidEnabled}
            onChange={(e) => setPaidEnabled(e.target.checked)} /> {t('إظهار المدفوع')}
        </label>
      </header>

      <div role="listbox" aria-label={t('الموديلات')} style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 220, overflowY: 'auto' }}>
        {entries.map((e) => (
          <button key={e.id} type="button" role="option" aria-selected={selected?.id === e.id}
            onClick={() => setSelectedId(e.id)}
            style={{ display: 'flex', gap: 8, alignItems: 'center', textAlign: 'start', fontWeight: selected?.id === e.id ? 700 : 400 }}>
            <span>{e.label}</span>
            <small>{e.provider}</small>
            <small data-source={e.source} style={{ marginInlineStart: 'auto' }}>{t(badgeFor(e).labelKey)}</small>
          </button>
        ))}
        {entries.length === 0 && <small>{t('لا يوجد مسار مجاني أو بالاشتراك لهذا النوع بعد')}</small>}
      </div>

      {(kind === 'image' || kind === 'video') && (
        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }} aria-label={t('بريستات سينمائية')}>
          {CINEMA_PRESETS.map((p) => (
            <button key={p.id} type="button" aria-pressed={presets.includes(p.id)}
              onClick={() => setPresets((cur) => cur.includes(p.id) ? cur.filter((x) => x !== p.id) : [...cur, p.id])}
              style={{ fontSize: 12, fontWeight: presets.includes(p.id) ? 700 : 400 }}>
              {p.labelAr}
            </button>
          ))}
        </div>
      )}

      {(kind === 'image' || kind === 'video') && (
        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }} aria-label={t('بريستات تسويقية')}>
          {MARKETING_PRESETS.map((p) => (
            <button key={p.id} type="button" aria-pressed={presets.includes(p.id)}
              onClick={() => setPresets((cur) => cur.includes(p.id) ? cur.filter((x) => x !== p.id) : [...cur, p.id])}
              style={{ fontSize: 12, fontWeight: presets.includes(p.id) ? 700 : 400 }}>
              {p.labelAr}
            </button>
          ))}
        </div>
      )}

      <small>{t('مزامنة الشفاه: لا يوجد مزوّد مربوط بعد، ولن نصرف على Higgsfield')}</small>

      <textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} rows={3}
        placeholder={t('صِف ما تريد توليده')} aria-label={t('الوصف')} />
      <button type="button" disabled={busy || !selected || !prompt.trim()} onClick={() => void generate()}>
        {busy ? t('جارٍ التوليد…') : t('توليد')}
      </button>
      {message && <small role="status">{message}</small>}
    </section>
  );
}
