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
import { submitMotionVideo, type MotionKind, type MotionRatio } from '../generate/motion';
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
  const [motionImages, setMotionImages] = useState<string[]>([]);
  const [motionAudio, setMotionAudio] = useState('');
  const [motionKind, setMotionKind] = useState<MotionKind>('zoom-in');
  const [motionRatio, setMotionRatio] = useState<MotionRatio>('9:16');
  const [motionSeconds, setMotionSeconds] = useState(5);
  const [motionCaptions, setMotionCaptions] = useState<Record<string, string>>({});
  const [motionSceneKinds, setMotionSceneKinds] = useState<Record<string, MotionKind | ''>>({});
  const [motionSceneSeconds, setMotionSceneSeconds] = useState<Record<string, number | ''>>({});
  const [motionScript, setMotionScript] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const entries = useMemo(() => studioEntries({ kind, paidEnabled }), [kind, paidEnabled]);
  const selected: StudioEntry | undefined =
    entries.find((e) => e.id === selectedId) ?? defaultStudioEntry(kind, paidEnabled);

  const switchKind = (next: StudioKind) => {
    setKind(next);
    setSelectedId(defaultStudioEntry(next, paidEnabled)?.id);
  };

  const isMotion = selected?.route === 'motion-local';
  const poolImages = (state?.assets ?? []).filter((a) => a.kind === 'image');
  const poolAudio = (state?.assets ?? []).filter((a) => a.kind === 'audio');
  const toggleMotionImage = (src: string) => setMotionImages((cur) =>
    cur.includes(src) ? cur.filter((s) => s !== src) : [...cur, src].slice(0, 12));
  const motionTotal = motionImages.length === 0 ? 0
    : motionImages.reduce((sum, src) => sum + (motionSceneSeconds[src] || motionSeconds), 0)
      - (motionImages.length - 1) * 0.5;
  // Paste a script (one line per scene, or sentences) and spread it over
  // the selected scenes as burned captions, in order.
  const distributeScript = () => {
    const lines = motionScript.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const parts = lines.length > 1 ? lines
      : (lines[0] ?? '').split(/(?<=[.؟!؛])\s+/).map((l) => l.trim()).filter(Boolean);
    if (parts.length === 0 || motionImages.length === 0) return;
    setMotionCaptions((cur) => {
      const next = { ...cur };
      motionImages.forEach((src, i) => { if (parts[i]) next[src] = parts[i].slice(0, 280); });
      return next;
    });
  };

  const generate = async () => {
    if (!selected || busy) return;
    if (isMotion ? motionImages.length === 0 : !prompt.trim()) return;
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
      } else if (isMotion) {
        const asset = await submitMotionVideo({
          scenes: motionImages.map((src) => ({
            src, caption: motionCaptions[src]?.trim() || undefined,
            motion: motionSceneKinds[src] || undefined,
            durationSeconds: motionSceneSeconds[src] || undefined,
          })),
          audioSrc: motionAudio || undefined,
          name: prompt.trim().slice(0, 60) || undefined,
          durationSeconds: motionSeconds, motion: motionKind, ratio: motionRatio,
        }, state);
        onAssets?.([asset]); setMessage(t('تمت الإضافة إلى مجموعة الوسائط'));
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

      {isMotion && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <small>{t('اختر صورة أو أكثر بالترتيب، وسيُصنع منها فيديو بحركة كاميرا وانتقالات ناعمة محليًا، من غير أي تكلفة')}</small>
          <div role="group" aria-label={t('صور المشاهد (بالترتيب)')}
            style={{ display: 'flex', flexDirection: 'column', gap: 2, maxHeight: 140, overflowY: 'auto' }}>
            {poolImages.map((a) => {
              const order = motionImages.indexOf(a.src);
              return (
                <div key={a.id} style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                  <label style={{ fontSize: 12, display: 'flex', gap: 6, alignItems: 'center' }}>
                    <input type="checkbox" checked={order >= 0} onChange={() => toggleMotionImage(a.src)} />
                    <span>{a.name}</span>
                    {order >= 0 && <b>{order + 1}</b>}
                  </label>
                  {order >= 0 && (
                    <>
                      <input type="text" maxLength={280} value={motionCaptions[a.src] ?? ''}
                        onChange={(e) => setMotionCaptions((cur) => ({ ...cur, [a.src]: e.target.value }))}
                        placeholder={t('ترجمة المشهد {n} (اختياري)', { n: order + 1 })}
                        aria-label={t('ترجمة المشهد {n} (اختياري)', { n: order + 1 })}
                        style={{ fontSize: 12, marginInlineStart: 22 }} />
                      <div style={{ display: 'flex', gap: 4, marginInlineStart: 22 }}>
                        <select value={motionSceneKinds[a.src] ?? ''}
                          onChange={(e) => setMotionSceneKinds((cur) => ({ ...cur, [a.src]: e.target.value as MotionKind | '' }))}
                          aria-label={t('حركة المشهد {n}', { n: order + 1 })} style={{ fontSize: 12 }}>
                          <option value="">{t('الحركة العامة')}</option>
                          <option value="zoom-in">{t('اقتراب')}</option>
                          <option value="zoom-out">{t('ابتعاد')}</option>
                          <option value="pan-left">{t('تحريك لليسار')}</option>
                          <option value="pan-right">{t('تحريك لليمين')}</option>
                        </select>
                        <label style={{ fontSize: 12 }}>
                          {t('مدة المشهد {n} بالثواني', { n: order + 1 })}
                          <input type="number" min={1} max={30} placeholder={String(motionSeconds)}
                            value={motionSceneSeconds[a.src] ?? ''}
                            onChange={(e) => setMotionSceneSeconds((cur) => ({
                              ...cur,
                              [a.src]: e.target.value === '' ? ''
                                : Math.min(30, Math.max(1, Number(e.target.value) || motionSeconds)),
                            }))}
                            style={{ width: 52, marginInlineStart: 4, fontSize: 12 }} />
                        </label>
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>
          {poolImages.length === 0 && <small>{t('لا توجد صور في مجموعة الوسائط بعد — ولّد صورة أولًا أو استورد واحدة')}</small>}
          {motionImages.length > 0 && <small>{t('{n} مشهد مختار', { n: motionImages.length })} — {t('ستُحرق الترجمة على الفيديو نفسه')} — {t('الطول الكلي تقريبًا {n} ثانية', { n: motionTotal })}</small>}
          {motionImages.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <textarea value={motionScript} onChange={(e) => setMotionScript(e.target.value)} rows={3}
                placeholder={t('الصق السكريبت هنا، سطر لكل مشهد')}
                aria-label={t('الصق السكريبت هنا، سطر لكل مشهد')} style={{ fontSize: 12 }} />
              <button type="button" disabled={!motionScript.trim()} onClick={distributeScript}
                style={{ fontSize: 12, alignSelf: 'flex-start' }}>
                {t('وزّع السكريبت على المشاهد')}
              </button>
            </div>
          )}
          <select value={motionAudio} onChange={(e) => setMotionAudio(e.target.value)}
            aria-label={t('الصوت المصاحب (اختياري)')}>
            <option value="">{t('بدون صوت')}</option>
            {poolAudio.map((a) => <option key={a.id} value={a.src}>{a.name}</option>)}
          </select>
          {motionAudio && <small>{t('سيُضبط الصوت على طول الفيديو (يُقص أو يُكمَّل بصمت)')}</small>}
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <select value={motionKind} onChange={(e) => setMotionKind(e.target.value as MotionKind)}
              aria-label={t('حركة الكاميرا')}>
              <option value="zoom-in">{t('اقتراب')}</option>
              <option value="zoom-out">{t('ابتعاد')}</option>
              <option value="pan-left">{t('تحريك لليسار')}</option>
              <option value="pan-right">{t('تحريك لليمين')}</option>
            </select>
            <select value={motionRatio} onChange={(e) => setMotionRatio(e.target.value as MotionRatio)}
              aria-label={t('أبعاد الفيديو')}>
              <option value="9:16">9:16</option>
              <option value="16:9">16:9</option>
              <option value="1:1">1:1</option>
            </select>
            <label style={{ fontSize: 12 }}>
              {t(motionImages.length > 1 ? 'مدة كل صورة بالثواني' : 'المدة بالثواني')}
              <input type="number" min={1} max={30} value={motionSeconds}
                onChange={(e) => setMotionSeconds(Math.min(30, Math.max(1, Number(e.target.value) || 5)))}
                style={{ width: 56, marginInlineStart: 4 }} />
            </label>
          </div>
        </div>
      )}

      <small>{t('مزامنة الشفاه: لا يوجد مزوّد مربوط بعد، ولن نصرف على Higgsfield')}</small>

      <textarea dir="auto" value={prompt} onChange={(e) => setPrompt(e.target.value)} rows={3}
        placeholder={t('صِف ما تريد توليده')} aria-label={t('الوصف')} />
      <button type="button" disabled={busy || !selected || (isMotion ? motionImages.length === 0 : !prompt.trim())} onClick={() => void generate()}>
        {busy ? t('جارٍ التوليد…') : t('توليد')}
      </button>
      {message && <small role="status">{message}</small>}
    </section>
  );
}
