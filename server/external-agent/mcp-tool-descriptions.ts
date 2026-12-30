import type { Tool } from '@modelcontextprotocol/sdk/types.js';
import { uiLocale, type UiLocale } from '../ui-locale.ts';

// MCP tool descriptions are read by the external agent and shown in its
// client's tool list, so the MCP-specific wording follows the interface
// language (UI_LOCALE), like the MCP prompts. The editor tools' own
// descriptions stay in their canonical English: they are model instructions
// shared verbatim with the built-in agent. What is localized here is only
// the text authored for the MCP surface itself — the control tools, the
// edit-session lifecycle tools, the offline overrides, the scope suffixes
// appended to every editor tool, and the injected id properties.
//
// Translation happens at catalog display time by exact match, so stored
// schemas and tool logic never change; zh/en (and it/ru) keep the original
// English byte-identical, since that is what those locales see today.

const ARABIC_DESCRIPTIONS: Readonly<Record<string, string>> = {
  // Control tools (mcp-controls.ts).
  'Show connected OpenChatCut editors, this transport session binding, and capability status.':
    'اعرض محرّرات OpenChatCut المتصلة، وربط جلسة النقل هذه، وحالة القدرات.',
  'List OpenChatCut projects, newest first.':
    'اعرض مشاريع OpenChatCut، الأحدث أولًا.',
  'Create an empty OpenChatCut project with one active timeline and one video track.':
    'أنشئ مشروع OpenChatCut فارغًا بخط زمني نشط واحد ومسار فيديو واحد.',
  'Permanently bind this MCP transport to a live browser editor, or to an existing stored project through the offline fallback.':
    'اربط وسيلة نقل MCP هذه نهائيًا بمحرّر متصفح حي، أو بمشروع مخزّن موجود عبر البديل دون اتصال.',
  'Return the OpenChatCut editor URL for this session project or an explicitly named project.':
    'أعد رابط محرّر OpenChatCut لمشروع هذه الجلسة أو لمشروع مُسمّى صراحةً.',
  // Edit-session lifecycle tools (src/agent/external-tool-shape.ts).
  'List edit sessions for the bound project, including recovery metadata for drafts whose MCP owner disconnected.':
    'اعرض جلسات التحرير للمشروع المربوط، بما فيها بيانات استرداد المسودات التي انقطع مالك MCP الخاص بها.',
  'Resume or discard an orphaned edit session. Resume is allowed only when its checkpoint still matches the live project revision.':
    'استأنف جلسة تحرير يتيمة أو تخلّص منها. الاستئناف مسموح فقط عندما تطابق نقطة حفظها مراجعة المشروع الحي الحالية.',
  'Start an isolated OpenChatCut edit draft. Manual mode waits for proposal review; auto mode applies only the staged proposal at review_edit_session. Real-project tools always require separate confirmation.':
    'ابدأ مسودة تحرير OpenChatCut معزولة. الوضع اليدوي ينتظر مراجعة المقترح؛ والوضع التلقائي يطبّق المقترح المُجهّز فقط عند review_edit_session. أدوات المشروع الحقيقي تتطلب دائمًا تأكيدًا منفصلًا.',
  'Read session status: drafting/awaiting_review or terminal applied/rejected/cancelled/stale/failed.':
    'اقرأ حالة الجلسة: drafting/awaiting_review أو حالة نهائية applied/rejected/cancelled/stale/failed.',
  'Finish drafting. Manual sessions show a review card; auto sessions immediately apply all staged proposal edits. This does not approve real-project tools.':
    'أنهِ الصياغة. الجلسات اليدوية تعرض بطاقة مراجعة؛ والجلسات التلقائية تطبّق فورًا كل تعديلات المقترح المُجهّزة. هذا لا يوافق على أدوات المشروع الحقيقي.',
  'Cancel a draft or pending review without changing the live OpenChatCut project.':
    'ألغِ مسودة أو مراجعة معلّقة دون تغيير مشروع OpenChatCut الحي.',
  // Offline overrides (offline-tools.ts).
  'Start an offline server draft. approvalMode must be auto; open the editor URL for manual approval.':
    'ابدأ مسودة خادم دون اتصال. يجب أن يكون approvalMode بقيمة auto؛ افتح رابط المحرّر للموافقة اليدوية.',
  'Atomically commit the complete offline draft and return terminal status applied, or write nothing.':
    'ثبّت مسودة دون الاتصال كاملةً ذرّيًا وأعد الحالة النهائية applied، أو لا تكتب شيئًا.',
  'Edit built-in caption template, style, layout, text, source, and language data. preset_* actions require the browser editor.':
    'حرّر بيانات قالب الترجمة المدمجة وأسلوبها وتخطيطها ونصها ومصدرها ولغتها. إجراءات preset_* تتطلب محرّر المتصفح.',
  // Injected / session property descriptions.
  'Session id returned by begin_edit_session. All editor tools run against this draft.':
    'معرّف الجلسة الذي أعاده begin_edit_session. كل أدوات المحرّر تعمل على هذه المسودة.',
  'OpenChatCut project id. It must match the project bound to this MCP transport session.':
    'معرّف مشروع OpenChatCut. يجب أن يطابق المشروع المربوط بجلسة نقل MCP هذه.',
  'Display name shown on the review card, such as Codex or Claude.':
    'اسم العرض الظاهر على بطاقة المراجعة، مثل Codex أو Claude.',
  'manual (default) requires proposal approval in OpenChatCut; auto applies the reviewed draft only and never bypasses real-tool confirmation.':
    'القيمة manual (الافتراضية) تتطلب موافقة على المقترح في OpenChatCut؛ وauto تطبّق المسودة المراجعة فقط ولا تتجاوز أبدًا تأكيد الأدوات الحقيقية.',
  'When true, reuse an owned active draft or adopt an unchanged orphaned draft. Rejects drafts owned or being recovered by another transport.':
    'عند true، أعد استخدام مسودة نشطة مملوكة أو تبنَّ مسودة يتيمة لم تتغير. يرفض المسودات المملوكة لوسيلة نقل أخرى أو التي تستردها.',
  'Short human-readable summary of the staged edit.':
    'ملخص قصير مقروء للتعديل المُجهّز.',
};

// Scope suffixes externalDraftSchemas/externalRealSchemas append to every
// editor tool description; replaced at the end of the description only.
const ARABIC_SUFFIXES: readonly (readonly [string, string])[] = [
  [
    ' Reads the edit-session draft; pass editSessionId.',
    ' يقرأ مسودة جلسة التحرير؛ مرّر editSessionId.',
  ],
  [
    ' Edits the edit-session draft; pass editSessionId.',
    ' يحرّر مسودة جلسة التحرير؛ مرّر editSessionId.',
  ],
  [
    ' Read and ProjectDoc actions use the edit-session draft; owned-library writes act on live local data and require one-shot OpenChatCut confirmation. Pass editSessionId.',
    ' إجراءات القراءة وProjectDoc تستخدم مسودة جلسة التحرير؛ وكتابات المكتبة المملوكة تعمل على البيانات المحلية الحية وتتطلب تأكيد OpenChatCut لمرة واحدة. مرّر editSessionId.',
  ],
  [
    ' Acts on the live project. Every invocation needs a one-shot OpenChatCut confirmation bound to this session/run, tool, and exact argument digest; changed arguments require a new confirmation. Pass editSessionId.',
    ' يعمل على المشروع الحي. كل استدعاء يحتاج تأكيد OpenChatCut لمرة واحدة مرتبطًا بهذه الجلسة/التشغيل والأداة وبصمة الوسائط الدقيقة؛ وتغيير الوسائط يتطلب تأكيدًا جديدًا. مرّر editSessionId.',
  ],
];

function localizeDescription(description: string | undefined): string | undefined {
  if (!description) return description;
  const exact = ARABIC_DESCRIPTIONS[description];
  if (exact) return exact;
  for (const [english, arabic] of ARABIC_SUFFIXES) {
    if (description.endsWith(english)) {
      return description.slice(0, -english.length) + arabic;
    }
  }
  return description;
}

type PropertySchema = { description?: unknown; [key: string]: unknown };

function localizeProperties(
  properties: Record<string, object> | undefined,
): Record<string, object> | undefined {
  if (!properties) return properties;
  let changed = false;
  const next: Record<string, object> = {};
  for (const [name, schema] of Object.entries(properties)) {
    const property = schema as PropertySchema;
    const description = typeof property.description === 'string'
      ? localizeDescription(property.description)
      : property.description;
    if (description !== property.description) {
      changed = true;
      next[name] = { ...property, description };
    } else {
      next[name] = schema;
    }
  }
  return changed ? next : properties;
}

/** Arabic MCP-surface wording for one catalog tool; other locales unchanged. */
export function localizeMcpTool(tool: Tool, locale: UiLocale = uiLocale()): Tool {
  if (locale !== 'ar') return tool;
  const description = localizeDescription(tool.description);
  const properties = localizeProperties(tool.inputSchema.properties);
  if (description === tool.description && properties === tool.inputSchema.properties) {
    return tool;
  }
  return {
    ...tool,
    description,
    inputSchema: { ...tool.inputSchema, properties },
  };
}
