import { useEffect, useMemo, useState } from 'react';
import type { TimelineItem } from '../editor/types';
import { useT } from '../i18n/locale';
import { tCount } from '../i18n/count';
import type { TranscriptWord } from '../transcript/types';
import {
  appendManualCue, appendManualLane, isManualCaptionEntry,
  removeManualCue, removeManualLane, updateManualCue,
} from './manualCaptions';
import { nextManualLaneDeleteConfirm } from './manualLaneDeleteConfirm';
import { nextManualCueDeleteConfirm } from './manualCueDeleteConfirm';
import type { CaptionsData, CaptionSourceEntry } from './types';

/** Lane labels are stored as `手动字幕 N` at creation; show them localized. */
function manualLaneLabel(label: string | undefined, t: ReturnType<typeof useT>): string {
  const match = label?.match(/^手动字幕 (\d+)$/);
  if (match) return t('手动字幕 {n}', { n: match[1] });
  return label ?? t('手动字幕车道');
}

interface Props {
  captions: CaptionsData;
  items: TimelineItem[];
  onUpdate: (patch: Partial<CaptionsData>) => void;
  getPlayheadMs?: () => number;
  onSeekMs?: (ms: number) => void;
}

export function ManualCaptionEditor({ captions, items, onUpdate, getPlayheadMs, onSeekMs }: Props) {
  const t = useT();
  const lanes = useMemo(() => captions.sourceEntries?.filter(isManualCaptionEntry) ?? [], [captions.sourceEntries]);
  const [open, setOpen] = useState(lanes.length > 0);
  const [laneId, setLaneId] = useState(lanes[0]?.id ?? '');
  useEffect(() => {
    if (!lanes.some((lane) => lane.id === laneId)) setLaneId(lanes[0]?.id ?? '');
  }, [lanes, laneId]);
  const addLane = () => {
    const patch = appendManualLane(captions, items);
    const lane = patch.sourceEntries?.filter(isManualCaptionEntry).at(-1);
    onUpdate(patch);
    if (lane) setLaneId(lane.id);
    setOpen(true);
  };
  const lane = lanes.find((candidate) => candidate.id === laneId) ?? lanes[0];
  return (
    <div className="cc-cap-bilingual">
      <button type="button" className="cc-cap-bilingual-toggle" onClick={() => setOpen((value) => !value)} aria-expanded={open}>
        <span>{t('手动字幕')}{lanes.length ? tCount('（{n} 车道）', lanes.length) : ''}</span>
        <span className="cc-cap-hint">{open ? t('收起') : t('展开')}</span>
      </button>
      {open && <ManualLanePanel {...{ captions, lanes, lane, laneId, setLaneId, addLane, onUpdate, getPlayheadMs, onSeekMs }} />}
    </div>
  );
}

interface LanePanelProps extends Omit<Props, 'items'> {
  lanes: CaptionSourceEntry[];
  lane?: CaptionSourceEntry;
  laneId: string;
  setLaneId: (id: string) => void;
  addLane: () => void;
}

function ManualLanePanel(props: LanePanelProps) {
  const { captions, lanes, lane, laneId, setLaneId, addLane, onUpdate, getPlayheadMs, onSeekMs } = props;
  const t = useT();
  const [armedDeleteLaneId, setArmedDeleteLaneId] = useState<string | null>(null);
  useEffect(() => {
    if (!armedDeleteLaneId) return;
    const timer = window.setTimeout(() => setArmedDeleteLaneId(null), 5000);
    return () => window.clearTimeout(timer);
  }, [armedDeleteLaneId]);
  const deleteLane = () => {
    if (!lane) return;
    const next = nextManualLaneDeleteConfirm(armedDeleteLaneId, lane.id);
    setArmedDeleteLaneId(next.armedId);
    if (next.shouldDelete) onUpdate(removeManualLane(captions, lane.id));
  };
  const armed = lane != null && armedDeleteLaneId === lane.id;
  return (
    <div className="cc-cap-bilingual-body">
      <div className="cc-cap-manual-toolbar">
        {lanes.length > 0 && <select className="cc-cap-select" value={laneId} onChange={(event) => { setArmedDeleteLaneId(null); setLaneId(event.target.value); }}>
          {lanes.map((entry) => <option key={entry.id} value={entry.id}>{manualLaneLabel(entry.label, t)}</option>)}
        </select>}
        <button type="button" className="cc-cap-btn sm" onClick={addLane}>{t('新建车道')}</button>
        {lane && <button type="button" className={`cc-cap-btn sm ${armed ? 'danger' : 'ghost'}`} onClick={deleteLane}>{armed ? t('确认删除') : t('删除车道')}</button>}
      </div>
      {!lane && <p className="cc-cap-hint">{t('新建手动字幕车道后，可在播放头位置添加字幕，不需要先转写或调用 AI。')}</p>}
      {lane && <ManualCueList key={lane.id} {...{ captions, lane, onUpdate, getPlayheadMs, onSeekMs }} />}
    </div>
  );
}

function ManualCueList({ captions, lane, onUpdate, getPlayheadMs, onSeekMs }: Omit<Props, 'items'> & { lane: CaptionSourceEntry }) {
  const t = useT();
  const [text, setText] = useState('');
  const [armedDeleteCueId, setArmedDeleteCueId] = useState<string | null>(null);
  useEffect(() => {
    if (!armedDeleteCueId) return;
    const timer = window.setTimeout(() => setArmedDeleteCueId(null), 5000);
    return () => window.clearTimeout(timer);
  }, [armedDeleteCueId]);
  const [start, setStart] = useState(() => ((getPlayheadMs?.() ?? 0) / 1000).toFixed(1));
  const [duration, setDuration] = useState('3.0');
  const add = () => {
    const startMs = Number(start) * 1000;
    const patch = appendManualCue(captions, lane.id, text, startMs, startMs + Number(duration) * 1000);
    if (!patch) return;
    onUpdate(patch);
    setText('');
  };
  const syncPlayhead = () => setStart(((getPlayheadMs?.() ?? 0) / 1000).toFixed(1));
  return (
    <div className="cc-cap-manual-compose">
      <textarea dir="auto" className="cc-cap-input cc-cap-textarea" rows={2} value={text} onChange={(event) => setText(event.target.value)} placeholder={t('输入字幕文字')} />
      <div className="cc-cap-manual-controls">
        <label className="cc-cap-time-field"><span>{t('开始')}</span><input className="cc-cap-input" type="number" min="0" step="0.1" value={start} onChange={(event) => setStart(event.target.value)} /><span>s</span></label>
        <label className="cc-cap-time-field"><span>{t('时长')}</span><input className="cc-cap-input" type="number" min="0.1" step="0.1" value={duration} onChange={(event) => setDuration(event.target.value)} /><span>s</span></label>
        <button type="button" className="cc-cap-btn sm" onClick={syncPlayhead}>{t('取播放头')}</button>
        <button type="button" className="cc-cap-btn primary sm" disabled={!text.trim()} onClick={add}>{t('添加字幕')}</button>
      </div>
      <div className="cc-cap-manual-list">
        {(lane.words ?? []).map((cue, index) => {
          const cueKey = cue.id ?? `${lane.id}_${cue.start}_${cue.end}_${index}`;
          return <ManualCueRow key={cueKey} {...{ captions, lane, cue, index, onUpdate, onSeekMs }}
            deleteArmed={armedDeleteCueId === cueKey}
            onDelete={() => {
              const next = nextManualCueDeleteConfirm(armedDeleteCueId, cueKey);
              setArmedDeleteCueId(next.armedId);
              if (next.shouldDelete) onUpdate(removeManualCue(captions, lane.id, index));
            }} />;
        })}
      </div>
    </div>
  );
}

function ManualCueRow({ captions, lane, cue, index, onUpdate, onSeekMs, deleteArmed, onDelete }: Omit<Props, 'items' | 'getPlayheadMs'> & { lane: CaptionSourceEntry; cue: TranscriptWord; index: number; deleteArmed: boolean; onDelete: () => void }) {
  const t = useT();
  const [text, setText] = useState(cue.text);
  const [start, setStart] = useState((cue.start / 1000).toFixed(1));
  const [end, setEnd] = useState((cue.end / 1000).toFixed(1));
  const save = () => {
    const patch = updateManualCue(captions, lane.id, index, text, Number(start) * 1000, Number(end) * 1000);
    if (patch) onUpdate(patch);
  };
  return (
    <div className="cc-cap-manual-row">
      <input className="cc-cap-input" aria-label={t('开始秒数')} type="number" min="0" step="0.1" value={start} onChange={(event) => setStart(event.target.value)} onClick={() => onSeekMs?.(cue.start)} />
      <input className="cc-cap-input" aria-label={t('结束秒数')} type="number" min="0.1" step="0.1" value={end} onChange={(event) => setEnd(event.target.value)} />
      <input className="cc-cap-input cc-cap-manual-text" dir="auto" aria-label={t('字幕文字')} value={text} onChange={(event) => setText(event.target.value)} />
      <div className="cc-cap-manual-actions">
        <button type="button" className="cc-cap-btn sm" onClick={save}>{t('保存')}</button>
        <button type="button" className={`cc-cap-btn sm ${deleteArmed ? 'danger' : 'ghost'}`} onClick={onDelete}>{deleteArmed ? t('确认删除') : t('删除')}</button>
      </div>
    </div>
  );
}
