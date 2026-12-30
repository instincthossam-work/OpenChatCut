// Progress / outcome / voice-acknowledgement panels of the Script → Video wizard.
import { isolateAuto, isolateLtr } from '../i18n/bidi';
import { tCount } from '../i18n/count';
import { useEffect, useState } from 'react';
import { requestOpenSettings } from '../app/settingsRequest';
import { Icon } from '../components/icons';
import { useT } from '../i18n/locale';
import { displaySurfaceError } from '../i18n/surfaceError';
import { EDGE_SETTINGS_ROUTE } from './browserDeps';
import type { ScriptToVideoErrorCode } from './orchestrator';
import type { ScriptToVideoStage, ScriptToVideoWarning } from './types';
import type { ScriptToVideoRunState } from './useScriptToVideoRun';

const STAGE_LABEL: Record<ScriptToVideoStage, string> = {
  preflight: '正在检查可用服务…',
  script: '正在撰写脚本…',
  voice: '正在生成配音（第 {n}/{total} 段）…',
  visuals: '正在准备画面（第 {n}/{total} 段）…',
  captions: '正在生成字幕…',
  assemble: '正在组装时间线…',
  done: '完成',
};

const WARNING_LABEL: Record<ScriptToVideoWarning, string> = {
  llm_unavailable_used_verbatim: '没有可用的语言模型，已直接把输入文字作为旁白。',
  llm_reply_unparsed_used_text: '模型回复不是有效的 JSON，已改用回复文字作为旁白。',
  voice_disabled_estimated_timing: '未生成配音，字幕使用估算的时间。',
  voice_failed_estimated_timing: '部分配音生成失败，相关字幕使用估算的时间。',
  stock_unavailable: '未配置素材库密钥（Pexels/Pixabay），已改用其他画面来源。',
  image_unavailable: '没有可用的图片生成服务，已改用其他画面来源。',
  stock_scene_fallback: '部分场景没有找到合适的素材，已改用备用画面。',
  image_scene_fallback: '部分场景的图片生成失败，已改用备用画面。',
  bgm_unavailable: '没有可用的背景音乐。',
};

const ERROR_LABEL: Partial<Record<ScriptToVideoErrorCode, string>> = {
  cancelled: '已取消生成。',
  empty_topic: '请先输入主题。',
  no_scenes: '脚本没有可用的场景。',
  voice_not_acknowledged: '尚未确认 Edge TTS 风险提示。请打开 设置 → 配音 → Edge TTS 勾选确认，或关闭配音继续。',
};

/** Missing Edge acknowledgement: say so, link to Settings, offer the silent fallback. */
export function VoiceAckNotice({ silent, onSilentChange, onClose, disabled }: {
  silent: boolean; onSilentChange: (silent: boolean) => void; onClose: () => void; disabled: boolean;
}) {
  const t = useT();
  return <div className="cc-s2v-warn" role="alert">
    <span>{t('配音使用免费的 Edge TTS（非官方接口），需要先在设置中确认风险提示。')}</span>
    <div className="cc-genimg-hint">
      <button type="button" onClick={() => { onClose(); requestOpenSettings(EDGE_SETTINGS_ROUTE); }}>
        <Icon name="sliders" size={13} />{t('打开 Edge TTS 设置')}
      </button>
    </div>
    <label className="cc-genimg-check">
      <input type="checkbox" checked={silent} disabled={disabled} onChange={(event) => onSilentChange(event.target.checked)} />
      <span>{t('不使用配音继续（字幕按估算时间）')}</span>
    </label>
  </div>;
}

export function RunProgress({ state }: { state: ScriptToVideoRunState }) {
  const t = useT();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (state.phase !== 'running') return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [state.phase]);
  if (state.phase !== 'running') return null;
  const { progress } = state;
  const seconds = Math.max(0, Math.round((now - state.startedAt) / 1000));
  return <div className="cc-genimg-progress" role="status" aria-live="polite">
    <div className="cc-genimg-bar"><span style={{ width: `${Math.max(4, Math.min(100, Math.round(progress.fraction * 100)))}%` }} /></div>
    <span>{t(STAGE_LABEL[progress.stage], { n: progress.current ?? 0, total: progress.total ?? 0 })} · {t('已用时 {s} 秒', { s: seconds })}</span>
    <small>{t('生成期间可以关闭此窗口，生成会在后台继续。')}</small>
  </div>;
}

export function RunOutcome({ state, onClose }: { state: ScriptToVideoRunState; onClose: () => void }) {
  const t = useT();
  if (state.phase === 'done') {
    const { result } = state;
    return <div className="cc-genimg-done" role="status">
      <span>{tCount('已在新序列「{name}」中生成 {n} 个场景（{s} 秒）。', result.plan.scenes.length, { name: isolateAuto(result.name), s: isolateLtr(String(result.durationSeconds)) })}</span>
      <span className="cc-s2v-caps">{t('画面：素材 {stock} · 图片 {image} · 卡片 {offline}', result.visuals)}</span>
      {result.warnings.length > 0 && <ul className="cc-s2v-warnings">
        {result.warnings.map((warning) => <li key={warning}>{t(WARNING_LABEL[warning])}</li>)}
      </ul>}
    </div>;
  }
  if (state.phase !== 'error') return null;
  const known = state.code ? ERROR_LABEL[state.code] : undefined;
  return <div className="cc-genimg-error" role="alert">
    <span>{known ? t(known) : displaySurfaceError(state.message, t, '生成失败，请重试')}</span>
    {state.code === 'voice_not_acknowledged' && <div className="cc-genimg-hint">
      <button type="button" onClick={() => { onClose(); requestOpenSettings(EDGE_SETTINGS_ROUTE); }}>
        <Icon name="sliders" size={13} />{t('打开 Edge TTS 设置')}
      </button>
    </div>}
  </div>;
}
