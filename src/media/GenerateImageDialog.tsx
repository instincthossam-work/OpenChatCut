import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { capabilityProviderChoices } from '../agent/capabilities';
import { Icon } from '../components/icons';
import type { MediaAsset } from '../editor/types';
import { requestOpenSettings } from '../app/settingsRequest';
import { displayGenerationError } from '../generate/generationError';
import { fetchAgyImageRoute, type AgyImageRouteStatus } from '../generate/image';
import { useT } from '../i18n/locale';
import { isolateLtr, isolateRatios } from '../i18n/bidi';
import { tCount } from '../i18n/count';
import type { ImageGeneration } from './useImageGeneration';
import './generate-image.css';

const ASPECTS = [
  ['9:16', '9:16 竖屏（短视频）'], ['16:9', '16:9 横屏'], ['1:1', '1:1 方形'],
  ['3:4', '3:4 竖版'], ['4:3', '4:3 横版'], ['2:3', '2:3 竖版'], ['3:2', '3:2 横版'],
] as const;
const AGY_LABEL = 'Antigravity (Google AI Pro)';

interface GenerateImageDialogProps {
  generation: ImageGeneration;
  selectedAssets: MediaAsset[];
  onClose: () => void;
}

interface RouteOption { label: string; arg: string }

/** Provider choices: configured vendors (capabilities) plus agy when the server says it is ready. */
function useImageRoutes() {
  const [agy, setAgy] = useState<AgyImageRouteStatus | null | undefined>(undefined);
  useEffect(() => {
    let active = true;
    void fetchAgyImageRoute().then((status) => { if (active) setAgy(status); });
    return () => { active = false; };
  }, []);
  return useMemo(() => {
    const choices = capabilityProviderChoices('image');
    const options: RouteOption[] = [...choices.options];
    if (agy?.ready && !options.some((option) => option.arg === 'agy')) options.push({ label: AGY_LABEL, arg: 'agy' });
    const preferred = choices.preferred && options.some((option) => option.arg === choices.preferred)
      ? choices.preferred
      : options.find((option) => option.arg === 'agy')?.arg ?? options[0]?.arg;
    return { loading: agy === undefined, agy: agy ?? null, options, preferred };
  }, [agy]);
}

/** Why agy cannot run right now (Chinese i18n key), or null when it is ready / unknown. */
function agyProblem(agy: AgyImageRouteStatus | null): string | null {
  if (!agy) return null;
  if (!agy.installed) return '未检测到 Antigravity CLI（agy）。安装后用 Google AI Pro 账号登录，即可免密钥生成图片。';
  if (!agy.loggedIn) return 'Antigravity CLI 尚未登录。请在终端运行 agy 并登录 Google 账号。';
  if (!agy.riskAcknowledged) return '尚未确认 Antigravity 风险提示。请打开 设置 → Antigravity，阅读并勾选风险确认。';
  return null;
}

const SETTINGS_HINT = '打开 设置 → Antigravity，勾选风险确认并登录 agy；或在 设置 中为图片生成添加 API 密钥。';
const ANTIGRAVITY_SETTINGS_PAGE = 'llm/antigravity';

/** Hint plus a button that closes this dialog and opens Settings on the Antigravity page. */
function SettingsHint({ onClose }: { onClose: () => void }) {
  const t = useT();
  return <div className="cc-genimg-hint">
    <small>{t(SETTINGS_HINT)}</small>
    <button type="button" onClick={() => { onClose(); requestOpenSettings(ANTIGRAVITY_SETTINGS_PAGE); }}>
      <Icon name="sliders" size={13} />{t('打开 Antigravity 设置')}
    </button>
  </div>;
}

/** Localized message for a known failure (Chinese i18n key) and whether Settings can fix it. */
function knownError(code: string | undefined, message: string): { key: string; settings: boolean } | null {
  if (code === 'cancelled') return { key: '已取消生成。', settings: false };
  if (code === 'timeout') return { key: '生成超时，请稍后重试。', settings: false };
  if (code === 'no_image') return { key: 'Antigravity 没有生成图片，请换个描述再试一次。', settings: false };
  if (code === 'not_logged_in') return { key: 'Antigravity CLI 尚未登录。请在终端运行 agy 并登录 Google 账号。', settings: true };
  if (code === 'cli_missing') return { key: '未检测到 Antigravity CLI（agy）。安装后用 Google AI Pro 账号登录，即可免密钥生成图片。', settings: true };
  if (/risk not acknowledged/i.test(message)) return { key: '尚未确认 Antigravity 风险提示。请打开 设置 → Antigravity，阅读并勾选风险确认。', settings: true };
  if (/not configured/i.test(message)) return { key: '没有可用的图片生成服务。', settings: true };
  return null;
}

function Progress({ generation }: { generation: ImageGeneration }) {
  const t = useT();
  const { state } = generation;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (state.phase !== 'running') return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [state.phase]);
  if (state.phase !== 'running') return null;
  const seconds = Math.max(0, Math.round((now - state.startedAt) / 1000));
  return <div className="cc-genimg-progress" role="status" aria-live="polite">
    <div className="cc-genimg-bar"><span style={{ width: `${Math.max(4, Math.min(100, state.progress))}%` }} /></div>
    <span>{t('正在生成… 已用时 {s} 秒', { s: isolateLtr(String(seconds)) })}{state.step ? ` · ${isolateLtr(state.step)}` : ''}</span>
    <small>{t('通过 Antigravity 生成通常需要约 1 分钟，关闭此窗口不会中断生成。')}</small>
  </div>;
}

function Outcome({ generation, onClose }: { generation: ImageGeneration; onClose: () => void }) {
  const t = useT();
  const { state } = generation;
  if (state.phase === 'done') {
    return <div className="cc-genimg-done">
      <span>{tCount('已将 {n} 张图片加入媒体池（用时 {s} 秒）', state.images.length, { s: isolateLtr(String(Math.round(state.elapsedMs / 1000))) })}</span>
      <div className="cc-genimg-thumbs">{state.images.map((image) => <img key={image.path} src={image.path} alt={image.name} />)}</div>
    </div>;
  }
  if (state.phase !== 'error') return null;
  const known = knownError(state.code, state.message);
  return <div className="cc-genimg-error" role="alert">
    <span>{known ? t(known.key) : displayGenerationError(state.message, t)}</span>
    {known?.settings && <SettingsHint onClose={onClose} />}
  </div>;
}

export function GenerateImageDialog({ generation, selectedAssets, onClose }: GenerateImageDialogProps) {
  const t = useT();
  const routes = useImageRoutes();
  const [model, setModel] = useState<string>('');
  const [prompt, setPrompt] = useState('');
  const [aspectRatio, setAspectRatio] = useState('9:16');
  const [count, setCount] = useState(1);
  const references = selectedAssets.filter((asset) => asset.kind === 'image' && asset.src.startsWith('/media/uploads/'));
  const [useReferences, setUseReferences] = useState(false);
  const selectedModel = model || routes.preferred || '';
  const running = generation.state.phase === 'running';
  const problem = selectedModel === 'agy' || !routes.options.length ? agyProblem(routes.agy) : null;
  const noRoute = !routes.loading && !routes.options.length;
  const canSubmit = !running && !noRoute && Boolean(prompt.trim()) && Boolean(selectedModel) && !problem;

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') { event.preventDefault(); onClose(); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const submit = () => {
    if (!canSubmit) return;
    const text = prompt.trim();
    void generation.start({
      model: selectedModel, prompt: text, aspectRatio, count,
      name: `AI · ${text.replace(/\s+/g, ' ').slice(0, 32)}`,
      referencePaths: useReferences ? references.map((asset) => asset.src) : [],
    });
  };

  const dialog = <div className="cc-modal-backdrop" role="dialog" aria-modal="true" aria-label={t('生成图片')} onClick={onClose}>
    <div className="cc-genimg-dialog" onClick={(event) => event.stopPropagation()}>
      <header>
        <div><strong>{t('生成图片')}</strong><span>{t('用文字描述画面，生成的图片会自动加入媒体池')}</span></div>
        <button type="button" aria-label={t('关闭')} onClick={onClose}><Icon name="x" size={18} /></button>
      </header>
      <div className="cc-genimg-body">
        {routes.loading && <div className="cc-genimg-note">{t('正在检查可用的图片生成服务…')}</div>}
        {noRoute && <div className="cc-genimg-error" role="alert">
          <span>{t(agyProblem(routes.agy) ?? '没有可用的图片生成服务。')}</span>
          <SettingsHint onClose={onClose} />
        </div>}
        {!noRoute && problem && <div className="cc-genimg-error" role="alert"><span>{t(problem)}</span><SettingsHint onClose={onClose} /></div>}
        {routes.options.length > 1 && <label className="cc-genimg-field">{t('生成服务')}
          <select value={selectedModel} disabled={running} onChange={(event) => setModel(event.target.value)}>
            {routes.options.map((option) => <option key={option.arg} value={option.arg}>{option.label}</option>)}
          </select>
        </label>}
        <label className="cc-genimg-field">{t('画面描述')}
          <textarea dir="auto" rows={4} value={prompt} disabled={running} autoFocus maxLength={4000}
            placeholder={t('例如：开罗日落时的天际线，顶部留出标题空间')}
            onChange={(event) => setPrompt(event.target.value)}
            onKeyDown={(event) => { if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) { event.preventDefault(); submit(); } }} />
        </label>
        <div className="cc-genimg-row">
          <label className="cc-genimg-field">{t('画幅')}
            <select value={aspectRatio} disabled={running} onChange={(event) => setAspectRatio(event.target.value)}>
              {ASPECTS.map(([value, label]) => <option key={value} value={value}>{isolateRatios(t(label))}</option>)}
            </select>
          </label>
          <label className="cc-genimg-field">{t('数量')}
            <select value={count} disabled={running} onChange={(event) => setCount(Number(event.target.value))}>
              {[1, 2, 3, 4].map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>
        </div>
        <label className={`cc-genimg-check${references.length ? '' : ' disabled'}`}>
          <input type="checkbox" checked={useReferences && references.length > 0} disabled={running || !references.length}
            onChange={(event) => setUseReferences(event.target.checked)} />
          <span>{references.length
            ? tCount('使用所选的 {n} 张图片作为参考（编辑）', references.length)
            : t('先在媒体池中选中图片，可将其作为参考进行编辑')}</span>
        </label>
        <Progress generation={generation} />
        <Outcome generation={generation} onClose={onClose} />
      </div>
      <footer>
        <span>{selectedModel === 'agy' ? t('使用 Google AI Pro 订阅额度；提示词和参考图会发送给 Google。输出为 JPEG，不支持透明背景。') : t('使用已配置的图片生成服务。')}</span>
        {running
          ? <button type="button" className="cc-genimg-secondary" onClick={() => void generation.cancel()}>{t('取消生成')}</button>
          : <button type="button" className="cc-genimg-primary" disabled={!canSubmit} onClick={submit}><Icon name="sparkles" size={14} />{t('生成')}</button>}
      </footer>
    </div>
  </div>;
  return typeof document === 'undefined' ? dialog : createPortal(dialog, document.body);
}
