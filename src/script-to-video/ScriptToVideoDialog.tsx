// Script → Video wizard: topic (Egyptian Arabic) → voiced, captioned sequence.
// Visual/caption choices are gated by the live capabilities from the preflight.
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { CAPTION_STYLE_BY_ID, ARABIC_CAPTION_TEMPLATES } from '../captions/styles';
import type { CaptionTemplate } from '../captions/types';
import { Icon } from '../components/icons';
import { useT } from '../i18n/locale';
import { isolateRatios } from '../i18n/bidi';
import { EDGE_ARABIC_VOICES, EDGE_DEFAULT_VOICE } from '../../shared/edge-tts-voices';
import { loadScriptToVideoPreflight, type ScriptToVideoPreflight } from './browserDeps';
import { RunOutcome, RunProgress, VoiceAckNotice } from './ScriptToVideoStatus';
import type { AspectPreset, VisualSource } from './types';
import type { ScriptToVideoRunHandle } from './useScriptToVideoRun';

const DURATIONS = [30, 60, 90] as const;
const ASPECTS: ReadonlyArray<readonly [AspectPreset, string]> = [
  ['9:16', '9:16 竖屏（短视频）'], ['16:9', '16:9 横屏'], ['1:1', '1:1 方形'],
];
const VISUALS: ReadonlyArray<readonly [VisualSource, string]> = [
  ['auto', '自动（素材库 → AI 图片 → 纯色卡片）'], ['stock', '素材库视频'], ['ai-image', 'AI 生成图片'], ['offline', '离线纯色卡片'],
];

export interface ScriptToVideoDialogProps {
  run: ScriptToVideoRunHandle;
  onClose: () => void;
  initialTopic?: string;
  /** Test seam: skip the network preflight. */
  preflight?: ScriptToVideoPreflight;
}

function visualAvailable(source: VisualSource, preflight: ScriptToVideoPreflight | null): boolean {
  if (!preflight) return source === 'auto' || source === 'offline';
  if (source === 'stock') return preflight.caps.stock;
  if (source === 'ai-image') return preflight.caps.image;
  return true;
}

export function ScriptToVideoDialog({ run, onClose, initialTopic, preflight: seededPreflight }: ScriptToVideoDialogProps) {
  const t = useT();
  const [preflight, setPreflight] = useState<ScriptToVideoPreflight | null>(seededPreflight ?? null);
  const [topic, setTopic] = useState(initialTopic ?? '');
  const [verbatim, setVerbatim] = useState(false);
  const [duration, setDuration] = useState<number>(60);
  const [aspect, setAspect] = useState<AspectPreset>('9:16');
  const [voice, setVoice] = useState(EDGE_DEFAULT_VOICE);
  const [visualSource, setVisualSource] = useState<VisualSource>('auto');
  const [captionStyle, setCaptionStyle] = useState<CaptionTemplate>('ar-karaoke');
  const [music, setMusic] = useState(true);
  const [silent, setSilent] = useState(false);
  const running = run.state.phase === 'running';

  useEffect(() => {
    if (seededPreflight) return;
    let active = true;
    void loadScriptToVideoPreflight().then((value) => { if (active) setPreflight(value); });
    return () => { active = false; };
  }, [seededPreflight]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') { event.preventDefault(); onClose(); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const voiceMissing = preflight !== null && !preflight.caps.edgeVoice;
  const canSubmit = !running && preflight !== null && Boolean(topic.trim()) && (!voiceMissing || silent);
  const submit = () => {
    if (!canSubmit || !preflight) return;
    void run.start({
      topic: topic.trim(), durationSeconds: duration, aspect, voice,
      visualSource: visualAvailable(visualSource, preflight) ? visualSource : 'auto',
      scriptMode: verbatim ? 'verbatim' : 'generate', captionTemplate: captionStyle,
      backgroundMusic: music, voiceover: !(voiceMissing && silent),
    }, preflight);
  };

  const dialog = <div className="cc-modal-backdrop" role="dialog" aria-modal="true" aria-label={t('从主题生成视频')} onClick={onClose}>
    <div className="cc-genimg-dialog cc-s2v-dialog" onClick={(event) => event.stopPropagation()}>
      <header>
        <div><strong>{t('从主题生成视频')}</strong><span>{t('输入主题，自动生成配音、字幕和画面，组装成新的序列')}</span></div>
        <button type="button" aria-label={t('关闭')} onClick={onClose}><Icon name="x" size={18} /></button>
      </header>
      <div className="cc-genimg-body">
        {!preflight && <div className="cc-genimg-note">{t('正在检查可用服务…')}</div>}
        {voiceMissing && <VoiceAckNotice silent={silent} onSilentChange={setSilent} onClose={onClose} disabled={running} />}
        <label className="cc-genimg-field">{verbatim ? t('旁白文字') : t('主题')}
          <textarea dir="auto" rows={4} value={topic} disabled={running} autoFocus maxLength={4000}
            placeholder={t('例如：ازاي تذاكر صح قبل الامتحان في أسبوع')}
            onChange={(event) => setTopic(event.target.value)}
            onKeyDown={(event) => { if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) { event.preventDefault(); submit(); } }} />
        </label>
        <label className="cc-genimg-check">
          <input type="checkbox" checked={verbatim} disabled={running} onChange={(event) => setVerbatim(event.target.checked)} />
          <span>{t('把输入的文字直接作为旁白（不调用模型）')}</span>
        </label>
        <div className="cc-s2v-row">
          <label className="cc-genimg-field">{t('时长')}
            <select value={duration} disabled={running} onChange={(event) => setDuration(Number(event.target.value))}>
              {DURATIONS.map((value) => <option key={value} value={value}>{t('约 {s} 秒', { s: value })}</option>)}
            </select>
          </label>
          <label className="cc-genimg-field">{t('画幅')}
            <select value={aspect} disabled={running} onChange={(event) => setAspect(event.target.value as AspectPreset)}>
              {ASPECTS.map(([value, label]) => <option key={value} value={value}>{isolateRatios(t(label))}</option>)}
            </select>
          </label>
          <label className="cc-genimg-field">{t('配音音色')}
            <select value={voice} disabled={running || (voiceMissing && silent)} onChange={(event) => setVoice(event.target.value)}>
              {EDGE_ARABIC_VOICES.map((option) => <option key={option.id} value={option.id}>{`${option.id} · ${t(option.gender === 'Male' ? '男声' : '女声')}`}</option>)}
            </select>
          </label>
        </div>
        <div className="cc-s2v-row">
          <label className="cc-genimg-field">{t('画面来源')}
            <select value={visualSource} disabled={running} onChange={(event) => setVisualSource(event.target.value as VisualSource)}>
              {VISUALS.map(([value, label]) => <option key={value} value={value} disabled={!visualAvailable(value, preflight)}>
                {visualAvailable(value, preflight) ? t(label) : `${t(label)} ${t('（未配置）')}`}
              </option>)}
            </select>
          </label>
          <label className="cc-genimg-field">{t('字幕样式')}
            <select value={captionStyle} disabled={running} onChange={(event) => setCaptionStyle(event.target.value as CaptionTemplate)}>
              {ARABIC_CAPTION_TEMPLATES.map((id) => <option key={id} value={id}>{CAPTION_STYLE_BY_ID[id]?.labelZh ?? id}</option>)}
            </select>
          </label>
        </div>
        <label className="cc-genimg-check">
          <input type="checkbox" checked={music} disabled={running} onChange={(event) => setMusic(event.target.checked)} />
          <span>{t('背景音乐（低音量）')}</span>
        </label>
        <RunProgress state={run.state} />
        <RunOutcome state={run.state} onClose={onClose} />
      </div>
      <footer>
        <span>{t('使用免费的 Edge TTS 配音与本地组装，无需付费 API 密钥。')}</span>
        {running
          ? <button type="button" className="cc-genimg-secondary" onClick={run.cancel}>{t('取消生成')}</button>
          : <button type="button" className="cc-genimg-primary" disabled={!canSubmit} onClick={submit}><Icon name="sparkles" size={14} />{t('生成视频')}</button>}
      </footer>
    </div>
  </div>;
  return typeof document === 'undefined' ? dialog : createPortal(dialog, document.body);
}
