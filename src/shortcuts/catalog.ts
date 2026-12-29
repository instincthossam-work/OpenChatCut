// Default keyboard preset with 56 actions. The UI can show Chinese via labelZh
// and Arabic via labelAr (kept in the catalog: several labelZh keys collide
// with dictionary entries of a different meaning, e.g. 复制 = duplicate).

export type ShortcutGroup =
  | 'ai'
  | 'edit'
  | 'markers'
  | 'navigation'
  | 'playback'
  | 'view';

export interface ShortcutAction {
  id: string;
  label: string;
  labelZh: string;
  labelAr: string;
  group: ShortcutGroup;
  /** Human-readable bindings such as "Mod + Alt + V / Mod + Shift + B". */
  keys: string;
  /** If true, ignore when focus is in input/textarea/contenteditable (default true). */
  disabledWhenTyping?: boolean;
}

export const SHORTCUT_GROUPS: { id: ShortcutGroup; label: string; labelZh: string; labelAr: string }[] = [
  { id: 'playback', label: 'Playback', labelZh: '播放', labelAr: 'التشغيل' },
  { id: 'edit', label: 'Edit', labelZh: '编辑', labelAr: 'التحرير' },
  { id: 'navigation', label: 'Navigation', labelZh: '导航', labelAr: 'التنقّل' },
  { id: 'markers', label: 'Markers', labelZh: '标记', labelAr: 'العلامات' },
  { id: 'view', label: 'View', labelZh: '视图', labelAr: 'العرض' },
  { id: 'ai', label: 'AI', labelZh: 'AI', labelAr: 'الذكاء الاصطناعي' },
];

/** Canonical 56 actions — source of truth for help UI + matcher. */
export const SHORTCUT_CATALOG: ShortcutAction[] = [
  { id: 'play-pause', label: 'Play / Pause', labelZh: '播放/暂停', labelAr: 'تشغيل / إيقاف مؤقت', group: 'playback', keys: 'Space' },
  { id: 'seek-back', label: 'Previous frame', labelZh: '上一帧', labelAr: 'الإطار السابق', group: 'playback', keys: '←' },
  { id: 'seek-fwd', label: 'Next frame', labelZh: '下一帧', labelAr: 'الإطار التالي', group: 'playback', keys: '→' },
  { id: 'seek-back-sec', label: 'Step back 1 second', labelZh: '后退 1 秒', labelAr: 'الرجوع ثانية واحدة', group: 'playback', keys: 'Shift + ←' },
  { id: 'seek-fwd-sec', label: 'Step forward 1 second', labelZh: '前进 1 秒', labelAr: 'التقدّم ثانية واحدة', group: 'playback', keys: 'Shift + →' },
  { id: 'shuttle-back', label: 'Shuttle backward', labelZh: '倒放梭 (J)', labelAr: 'التشغيل العكسي', group: 'playback', keys: 'J' },
  { id: 'shuttle-fwd', label: 'Shuttle forward', labelZh: '正放梭 (L)', labelAr: 'التشغيل الأمامي', group: 'playback', keys: 'L' },
  { id: 'shuttle-pause', label: 'Shuttle pause', labelZh: '梭暂停 (K)', labelAr: 'إيقاف التشغيل المتدرّج', group: 'playback', keys: 'K' },
  { id: 'shuttle-jog-back', label: 'Jog back one frame', labelZh: '点退一帧 (K+J)', labelAr: 'الرجوع إطارًا واحدًا', group: 'playback', keys: 'K + J' },
  { id: 'shuttle-jog-fwd', label: 'Jog forward one frame', labelZh: '点进一帧 (K+L)', labelAr: 'التقدّم إطارًا واحدًا', group: 'playback', keys: 'K + L' },

  { id: 'undo', label: 'Undo', labelZh: '撤销', labelAr: 'تراجع', group: 'edit', keys: 'Mod + Z' },
  { id: 'redo', label: 'Redo', labelZh: '重做', labelAr: 'إعادة', group: 'edit', keys: 'Mod + Shift + Z / Mod + Y' },
  { id: 'copy', label: 'Copy', labelZh: '复制', labelAr: 'نسخ', group: 'edit', keys: 'Mod + C' },
  { id: 'cut', label: 'Cut', labelZh: '剪切', labelAr: 'قص', group: 'edit', keys: 'Mod + X' },
  { id: 'paste', label: 'Paste', labelZh: '粘贴', labelAr: 'لصق', group: 'edit', keys: 'Mod + V' },
  { id: 'paste-effects', label: 'Paste Effects', labelZh: '粘贴效果', labelAr: 'لصق المؤثرات', group: 'edit', keys: 'Mod + Alt + V / Mod + Shift + B' },
  { id: 'duplicate', label: 'Duplicate', labelZh: '复制片段', labelAr: 'تكرار المقطع', group: 'edit', keys: 'Mod + D' },
  { id: 'delete', label: 'Delete', labelZh: '删除', labelAr: 'حذف', group: 'edit', keys: 'Backspace / Delete' },
  { id: 'split', label: 'Split', labelZh: '切分', labelAr: 'تقسيم عند رأس التشغيل', group: 'edit', keys: 'C / Enter' },
  { id: 'interaction-mode-selection', label: 'Selection Mode', labelZh: '选择模式', labelAr: 'وضع التحديد', group: 'edit', keys: 'V' },
  { id: 'interaction-mode-trim', label: 'Trim Edit Mode', labelZh: '修剪模式', labelAr: 'وضع التشذيب', group: 'edit', keys: 'N' },
  { id: 'interaction-mode-slip', label: 'Slip Edit Mode', labelZh: '滑移模式', labelAr: 'وضع الانزلاق', group: 'edit', keys: 'U' },
  { id: 'interaction-mode-blade', label: 'Blade Edit Mode', labelZh: '刀片模式', labelAr: 'وضع الشفرة', group: 'edit', keys: 'B' },
  { id: 'interaction-mode-pen', label: 'Pen Edit Mode', labelZh: '钢笔模式', labelAr: 'وضع القلم', group: 'edit', keys: 'P' },
  { id: 'nudge-left', label: 'Nudge left 1 / 5 frames', labelZh: '左移 1/5 帧', labelAr: 'تحريك لليسار 1 / 5 إطارات', group: 'edit', keys: 'E / Shift + E' },
  { id: 'nudge-right', label: 'Nudge right 1 / 5 frames', labelZh: '右移 1/5 帧', labelAr: 'تحريك لليمين 1 / 5 إطارات', group: 'edit', keys: 'R / Shift + R' },
  { id: 'trim-start', label: 'Trim start', labelZh: '裁到入点', labelAr: 'تشذيب البداية', group: 'edit', keys: 'Q' },
  { id: 'trim-end', label: 'Trim end', labelZh: '裁到出点', labelAr: 'تشذيب النهاية', group: 'edit', keys: 'W' },
  // disabled when typing so ⌘A still selects text in chat/inspector inputs
  { id: 'select-all', label: 'Select all', labelZh: '全选', labelAr: 'تحديد الكل', group: 'edit', keys: 'Mod + A' },
  { id: 'select-after', label: 'Select clips forward', labelZh: '向后选片段', labelAr: 'تحديد المقاطع التالية', group: 'edit', keys: 'Y' },
  { id: 'move-up', label: 'Move clip up', labelZh: '片段上移轨', labelAr: 'نقل المقطع لمسار أعلى', group: 'edit', keys: 'Alt + ↑' },
  { id: 'move-down', label: 'Move clip down', labelZh: '片段下移轨', labelAr: 'نقل المقطع لمسار أسفل', group: 'edit', keys: 'Alt + ↓' },
  { id: 'move-left-boundary', label: 'Move left to boundary', labelZh: '左贴边', labelAr: 'إلصاق بالحدّ الأيسر', group: 'edit', keys: 'Ctrl + E' },
  { id: 'move-right-boundary', label: 'Move right to boundary', labelZh: '右贴边', labelAr: 'إلصاق بالحدّ الأيمن', group: 'edit', keys: 'Ctrl + R' },
  { id: 'save-version', label: 'Save version', labelZh: '保存版本', labelAr: 'حفظ نسخة', group: 'edit', keys: 'Mod + S' },

  { id: 'prev-edit', label: 'Previous edit', labelZh: '上一剪辑点', labelAr: 'نقطة القصّ السابقة', group: 'navigation', keys: '↑' },
  { id: 'next-edit', label: 'Next edit', labelZh: '下一剪辑点', labelAr: 'نقطة القصّ التالية', group: 'navigation', keys: '↓' },
  { id: 'zone-in', label: 'Mark in', labelZh: '入点', labelAr: 'تعيين نقطة البداية', group: 'navigation', keys: 'I' },
  { id: 'zone-out', label: 'Mark out', labelZh: '出点', labelAr: 'تعيين نقطة النهاية', group: 'navigation', keys: 'O' },
  { id: 'zone-clear', label: 'Clear marks', labelZh: '清除入出点', labelAr: 'مسح نقطتي البداية والنهاية', group: 'navigation', keys: 'X' },
  { id: 'zone-clip', label: 'Mark clip at playhead', labelZh: '按片段打入出点', labelAr: 'تعيين النطاق حسب المقطع عند رأس التشغيل', group: 'navigation', keys: '/' },
  { id: 'zone-selection', label: 'Mark selection', labelZh: '按选区打入出点', labelAr: 'تعيين النطاق حسب التحديد', group: 'navigation', keys: '' },

  { id: 'marker-add', label: 'Add marker', labelZh: '添加标记', labelAr: 'إضافة علامة', group: 'markers', keys: 'M' },
  { id: 'marker-shortcut-add-and-open', label: 'Add marker and open dialog', labelZh: '添加并编辑标记', labelAr: 'إضافة علامة وفتح محرّرها', group: 'markers', keys: 'Mod + M' },
  { id: 'marker-modify-at-playhead', label: 'Modify marker at playhead', labelZh: '编辑播放头标记', labelAr: 'تحرير العلامة عند رأس التشغيل', group: 'markers', keys: 'Shift + M' },
  { id: 'marker-delete-at-playhead', label: 'Delete marker at playhead', labelZh: '删除播放头标记', labelAr: 'حذف العلامة عند رأس التشغيل', group: 'markers', keys: 'Alt + M' },
  { id: 'marker-prev', label: 'Previous marker', labelZh: '上一标记', labelAr: 'العلامة السابقة', group: 'markers', keys: 'Shift + ↑' },
  { id: 'marker-next', label: 'Next marker', labelZh: '下一标记', labelAr: 'العلامة التالية', group: 'markers', keys: 'Shift + ↓' },

  { id: 'snapping', label: 'Snapping', labelZh: '吸附', labelAr: 'الالتصاق المغناطيسي', group: 'view', keys: 'S' },
  { id: 'selection-mode', label: 'Selection mode', labelZh: '选择模式 (Alt)', labelAr: 'وضع التحديد (Alt)', group: 'view', keys: 'Alt + S' },
  { id: 'zoom-in', label: 'Timeline zoom in', labelZh: '时间线放大', labelAr: 'تكبير الخط الزمني', group: 'view', keys: 'Mod + = / Mod + +' },
  { id: 'zoom-out', label: 'Timeline zoom out', labelZh: '时间线缩小', labelAr: 'تصغير الخط الزمني', group: 'view', keys: 'Mod + -' },
  { id: 'zoom-fit', label: 'Zoom timeline to fit', labelZh: '适配视图', labelAr: 'ملاءمة الخط الزمني للعرض', group: 'view', keys: 'Shift + Z' },
  { id: 'fullscreen', label: 'Fullscreen preview', labelZh: '全屏', labelAr: 'معاينة بملء الشاشة', group: 'view', keys: '`' },
  { id: 'keyboard-shortcuts', label: 'Keyboard shortcuts', labelZh: '快捷键列表', labelAr: 'اختصارات لوحة المفاتيح', group: 'view', keys: 'Mod + Alt + K', disabledWhenTyping: false },

  { id: 'ask-ai', label: 'Add to AI chat', labelZh: '聚焦 AI 对话', labelAr: 'إضافة إلى محادثة الذكاء الاصطناعي', group: 'ai', keys: 'Tab' },
];

export const SHORTCUT_BY_ID = Object.fromEntries(
  SHORTCUT_CATALOG.map((a) => [a.id, a]),
) as Record<string, ShortcutAction>;
