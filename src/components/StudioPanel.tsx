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
import { getLocale, useT } from '../i18n/locale';

const KINDS: { kind: StudioKind; labelKey: string }[] = [
  { kind: 'image', labelKey: '图片' },
  { kind: 'video', labelKey: '视频' },
  { kind: 'voice', labelKey: '音频' },
  { kind: 'music', labelKey: '音乐' },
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
          setMessage(t('已添加到素材池'));
        } else setMessage(t('已开始生成，结果将出现在素材池中'));
      } else if (selected.kind === 'image' && state) {
        const outcome = await requestImage({
          model: selected.route as never, falModel: selected.falModel,
          prompt: finalPrompt, name: prompt.slice(0, 60),
        }, state);
        if (outcome.kind === 'assets') { onAssets?.(outcome.assets); setMessage(t('已添加到素材池')); }
        else setMessage(t('已开始生成，结果将出现在素材池中'));
      } else if (!state) {
        setMessage(t('请在编辑器内打开工作室以生成视频和音频'));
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
        onAssets?.([asset]); setMessage(t('已添加到素材池'));
      } else if (selected.kind === 'video') {
        await submitVideo({
          model: selected.route as never, falModel: selected.falModel,
          prompt: finalPrompt, name: prompt.slice(0, 60),
        }, state);
        setMessage(t('已开始生成，结果将出现在素材池中'));
      } else if (selected.kind === 'music') {
        await submitMusic({
          provider: selected.route as never, prompt: finalPrompt, name: prompt.slice(0, 60),
        }, state);
        setMessage(t('已开始生成，结果将出现在素材池中'));
      } else {
        const asset = await submitVoice({
          provider: selected.route as never, voiceId: '', text: prompt,
        } as never, state);
        onAssets?.([asset]); setMessage(t('已添加到素材池'));
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    } finally { setBusy(false); }
  };

  return (
    <section aria-label={t('工作室')} style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: 12 }}>
      <header style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
        <b>{t('工作室')}</b>
        {KINDS.map(({ kind: k, labelKey }) => (
          <button key={k} type="button" onClick={() => switchKind(k)}
            aria-pressed={kind === k} style={{ fontWeight: kind === k ? 700 : 400 }}>
            {t(labelKey)}
          </button>
        ))}
        <label style={{ marginInlineStart: 'auto', fontSize: 12 }}>
          <input type="checkbox" checked={paidEnabled}
            onChange={(e) => setPaidEnabled(e.target.checked)} /> {t('显示付费项')}
        </label>
      </header>

      <div role="listbox" aria-label={t('模型列表')} style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 220, overflowY: 'auto' }}>
        {entries.map((e) => (
          <button key={e.id} type="button" role="option" aria-selected={selected?.id === e.id}
            onClick={() => setSelectedId(e.id)}
            style={{ display: 'flex', gap: 8, alignItems: 'center', textAlign: 'start', fontWeight: selected?.id === e.id ? 700 : 400 }}>
            <span><bdi>{t(e.label)}</bdi></span>
            <small>{e.provider}</small>
            <small data-source={e.source} style={{ marginInlineStart: 'auto' }}>{t(badgeFor(e).labelKey)}</small>
          </button>
        ))}
        {entries.length === 0 && <small>{t('此类型暂无免费或订阅路径')}</small>}
      </div>

      {(kind === 'image' || kind === 'video') && (
        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }} aria-label={t('电影预设')}>
          {CINEMA_PRESETS.map((p) => (
            <button key={p.id} type="button" aria-pressed={presets.includes(p.id)}
              onClick={() => setPresets((cur) => cur.includes(p.id) ? cur.filter((x) => x !== p.id) : [...cur, p.id])}
              style={{ fontSize: 12, fontWeight: presets.includes(p.id) ? 700 : 400 }}>
              {getLocale() === 'ar' ? p.labelAr : p.labelEn}
            </button>
          ))}
        </div>
      )}

      {(kind === 'image' || kind === 'video') && (
        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }} aria-label={t('营销预设')}>
          {MARKETING_PRESETS.map((p) => (
            <button key={p.id} type="button" aria-pressed={presets.includes(p.id)}
              onClick={() => setPresets((cur) => cur.includes(p.id) ? cur.filter((x) => x !== p.id) : [...cur, p.id])}
              style={{ fontSize: 12, fontWeight: presets.includes(p.id) ? 700 : 400 }}>
              {getLocale() === 'ar' ? p.labelAr : p.labelEn}
            </button>
          ))}
        </div>
      )}

      {isMotion && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <small>{t('选择一张或多张图片（按顺序），将在本地用相机运动和柔和转场制成视频，完全免费')}</small>
          <div role="group" aria-label={t('场景图片（按顺序）')}
            style={{ display: 'flex', flexDirection: 'column', gap: 2, maxHeight: 140, overflowY: 'auto' }}>
            {poolImages.map((a) => {
              const order = motionImages.indexOf(a.src);
              return (
                <div key={a.id} style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                  <label style={{ fontSize: 12, display: 'flex', gap: 6, alignItems: 'center' }}>
                    <input type="checkbox" checked={order >= 0} onChange={() => toggleMotionImage(a.src)} />
                    <span dir="auto" style={{ unicodeBidi: 'plaintext' }}><bdi>{a.name}</bdi></span>
                    {order >= 0 && <b>{order + 1}</b>}
                  </label>
                  {order >= 0 && (
                    <>
                      <input type="text" maxLength={280} value={motionCaptions[a.src] ?? ''}
                        onChange={(e) => setMotionCaptions((cur) => ({ ...cur, [a.src]: e.target.value }))}
                        placeholder={t('场景 {n} 字幕（可选）', { n: order + 1 })}
                        aria-label={t('场景 {n} 字幕（可选）', { n: order + 1 })}
                        style={{ fontSize: 12, marginInlineStart: 22 }} />
                      <div style={{ display: 'flex', gap: 4, marginInlineStart: 22 }}>
                        <select value={motionSceneKinds[a.src] ?? ''}
                          onChange={(e) => setMotionSceneKinds((cur) => ({ ...cur, [a.src]: e.target.value as MotionKind | '' }))}
                          aria-label={t('场景 {n} 运动', { n: order + 1 })} style={{ fontSize: 12 }}>
                          <option value="">{t('通用运动')}</option>
                          <option value="zoom-in">{t('推近')}</option>
                          <option value="zoom-out">{t('拉远')}</option>
                          <option value="pan-left">{t('向左平移')}</option>
                          <option value="pan-right">{t('向右平移')}</option>
                        </select>
                        <label style={{ fontSize: 12 }}>
                          {t('场景 {n} 时长（秒）', { n: order + 1 })}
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
          {poolImages.length === 0 && <small>{t('素材池中还没有图片——先生成或导入一张')}</small>}
          {motionImages.length > 0 && <small>{t('已选 {n} 个场景', { n: motionImages.length })} — {t('字幕将烧录到视频本身')} — {t('总时长约 {n} 秒', { n: motionTotal })}</small>}
          {motionImages.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <textarea dir="auto" value={motionScript} onChange={(e) => setMotionScript(e.target.value)} rows={3}
                placeholder={t('在此粘贴脚本，每行一个场景')}
                aria-label={t('在此粘贴脚本，每行一个场景')} style={{ fontSize: 12 }} />
              <button type="button" disabled={!motionScript.trim()} onClick={distributeScript}
                style={{ fontSize: 12, alignSelf: 'flex-start' }}>
                {t('将脚本分配到场景')}
              </button>
            </div>
          )}
          <select value={motionAudio} onChange={(e) => setMotionAudio(e.target.value)}
            aria-label={t('伴随音频（可选）')}>
            <option value="">{t('无音频')}</option>
            {poolAudio.map((a) => <option key={a.id} value={a.src}>{a.name}</option>)}
          </select>
          {motionAudio && <small>{t('音频将适配视频长度（裁剪或静音补齐）')}</small>}
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <select value={motionKind} onChange={(e) => setMotionKind(e.target.value as MotionKind)}
              aria-label={t('相机运动')}>
              <option value="zoom-in">{t('推近')}</option>
              <option value="zoom-out">{t('拉远')}</option>
              <option value="pan-left">{t('向左平移')}</option>
              <option value="pan-right">{t('向右平移')}</option>
            </select>
            <select value={motionRatio} onChange={(e) => setMotionRatio(e.target.value as MotionRatio)}
              aria-label={t('视频尺寸')}>
              <option value="9:16">9:16</option>
              <option value="16:9">16:9</option>
              <option value="1:1">1:1</option>
            </select>
            <label style={{ fontSize: 12 }}>
              {t(motionImages.length > 1 ? '每张图片时长（秒）' : '时长（秒）')}
              <input type="number" min={1} max={30} value={motionSeconds}
                onChange={(e) => setMotionSeconds(Math.min(30, Math.max(1, Number(e.target.value) || 5)))}
                style={{ width: 56, marginInlineStart: 4 }} />
            </label>
          </div>
        </div>
      )}

      <small>{t('口型同步：尚未连接任何服务，也不会在 Higgsfield 上花钱')}</small>

      <textarea dir="auto" value={prompt} onChange={(e) => setPrompt(e.target.value)} rows={3}
        placeholder={t('描述你想生成的内容')} aria-label={t('描述')} />
      <button type="button" disabled={busy || !selected || (isMotion ? motionImages.length === 0 : !prompt.trim())} onClick={() => void generate()}>
        {busy ? t('正在生成…') : t('生成')}
      </button>
      {message && <small role="status">{message}</small>}
    </section>
  );
}
