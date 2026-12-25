import { useRef, useState } from 'react';
import { CC0_SFX_SOURCES, CC0_URL, importLocalSfxPack, MAX_SFX_INDEX_BYTES, parseLocalSfxPack, type LocalSfxPack } from '../audio/sfxCatalog';
import { getLocale, useT } from '../i18n/locale';
import { autoTranscribeIngestSetting } from '../transcript/provider';
import './sfx-catalog.css';

interface Props { onImport: (file: File) => Promise<unknown>; }
export function SfxCatalogPanel({ onImport }: Props) {
  const t = useT();
  const indexRef = useRef<HTMLInputElement>(null);
  const filesRef = useRef<HTMLInputElement>(null);
  const busyRef = useRef(false);
  const [pack, setPack] = useState<LocalSfxPack | null>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [acknowledged, setAcknowledged] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const canImport = () => autoTranscribeIngestSetting() === 'off';

  const loadIndex = async (file: File | undefined) => {
    if (!file || busyRef.current) return;
    busyRef.current = true; setBusy(true);
    setPack(null); setFiles([]); setAcknowledged(false); setMessage('');
    try {
      if (file.size > MAX_SFX_INDEX_BYTES) throw new Error('Index too large');
      const parsed = parseLocalSfxPack(await file.text());
      setPack(parsed);
      setMessage(t('音效包索引已读取，尚未导入音频。'));
    } catch { setMessage(t('音效包索引无效，请检查格式、来源、CC0 和哈希。')); }
    finally { busyRef.current = false; setBusy(false); }
  };
  const importPack = async () => {
    if (!pack || !acknowledged || busyRef.current) return;
    if (!canImport()) { setMessage(t('请先在设置中关闭导入时自动转写，再导入非语音音效。')); return; }
    busyRef.current = true; setBusy(true); setMessage('');
    try {
      const result = await importLocalSfxPack(pack, files, acknowledged, canImport, onImport);
      setMessage(result.complete ? t('音效已导入素材库。') : t('音效包导入中断（已完成 {n} 个）；请检查素材库后再试。', { n: result.imported }));
      // Avoid a duplicate retry after even a partial ingest.
      setFiles([]); setAcknowledged(false);
    } catch { setMessage(t('未导入任何音频：文件、哈希或确认不匹配。')); }
    finally { busyRef.current = false; setBusy(false); }
  };
  return (
    <details className="cc-sfx-sources">
      <summary>{t('外部音效来源与本地音效包')}</summary>
      <p>{t('仅列出来源元数据，不含音频。请核对作者权利和来源页面；不会自动下载。')}</p>
      <p><a href={CC0_URL} target="_blank" rel="noopener noreferrer">CC0 1.0</a>{' · '}{t('来源页面声明，非权利保证')}</p>
      <ul className="cc-sfx-source-list">
        {CC0_SFX_SOURCES.map(source => <li key={source.id}>
          <a href={source.sourceUrl} target="_blank" rel="noopener noreferrer" dir="auto">{getLocale() === 'ar' ? source.titleAr : source.title}</a>
          <small dir="auto">{source.creator} · CC0 1.0</small>
        </li>)}
      </ul>
      <div className="cc-sfx-pack">
        <strong>{t('本地音效包')}</strong>
        <p>{t('导入 CC0 非音乐音效索引和本地文件，先验证 SHA-256；哈希不证明许可。请保留索引作为来源记录。')}</p>
        <input type="file" ref={indexRef} accept=".json,application/json" hidden
          onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; void loadIndex(file); }} />
        <button type="button" disabled={busy} onClick={() => indexRef.current?.click()}>{t('打开音效包索引 (.json)')}</button>
        {pack && <>
          <ul className="cc-sfx-source-list">
            {pack.entries.map(entry => <li key={entry.filename}><bdi>{entry.filename}</bdi>
              <small dir="auto">{entry.creator} · CC0 1.0 · {entry.sourceUrl}</small>
            </li>)}
          </ul>
          <input type="file" ref={filesRef} accept="audio/*,.wav,.mp3,.ogg,.flac,.m4a,.aac,.aiff,.aif,.opus" multiple hidden
            onChange={event => { setFiles(Array.from(event.target.files ?? [])); event.target.value = ''; setAcknowledged(false); setMessage(''); }} />
          <button type="button" disabled={busy} onClick={() => filesRef.current?.click()}>{t('选择索引中的本地音频')}</button>
          {!!files.length && <ul className="cc-sfx-source-list">{files.map(file => <li key={file.name}><bdi>{file.name}</bdi></li>)}</ul>}
          <label className="cc-sfx-ack"><input type="checkbox" checked={acknowledged} disabled={busy} onChange={e => setAcknowledged(e.target.checked)} />
            {t('我已核对来源和许可，并确认这些文件是非音乐音效。')}</label>
          <button type="button" disabled={busy || !acknowledged || files.length !== pack.entries.length} onClick={() => void importPack()}>{t('验证并导入素材库')}</button>
        </>}
        <p>{t('请先在设置中关闭导入时自动转写，再导入非语音音效。')}</p>
        {message && <div role="status">{message}</div>}
      </div>
    </details>
  );
}
