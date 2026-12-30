import { localized, type UiLocale } from '../ui-locale.ts';
import type { McpToolExposureMode } from './mcp-tool-exposure.ts';

// Server instructions are shown by the external agent client, so they follow
// the interface language like the MCP prompts. The English wording is the
// original for every locale today; zh/en/it/ru keep it byte-identical and
// only ar gets the Arabic variant.
export function mcpServerInstructions(
  skillBaseline: string,
  exposureMode: McpToolExposureMode,
  locale?: UiLocale,
): string {
  const line = (en: string, ar: string): string => localized({ zh: en, en, ar }, locale);
  return [
    line(
      `OpenChatCut external skill baseline: ${skillBaseline}. Update with npx skills update openchatcut when the installed skill is older.`,
      `خط أساس مهارة OpenChatCut الخارجية: ${skillBaseline}. حدّث بـ npx skills update openchatcut عندما تكون المهارة المثبتة أقدم.`,
    ),
    line(
      'Bind this MCP transport with target_project before editing. A connected browser is preferred; an existing stored project can use the offline fallback when no browser owns it.',
      'اربط وسيلة نقل MCP هذه بـ target_project قبل التحرير. محرّر متصفح متصل مفضّل؛ والمشروع المخزّن الموجود يمكنه استخدام البديل دون اتصال عندما لا يملكه متصفح.',
    ),
    line(
      'If a browser editor refresh makes the binding stale, keep this MCP transport and call target_project with the same project id. The old draft is not automatically adopted; recover it explicitly or start a new edit session.',
      'إذا جعل تحديث محرّر المتصفح الربط قديمًا، احتفظ بوسيلة نقل MCP هذه واستدعِ target_project بنفس معرّف المشروع. المسودة القديمة لا تُتبنّى تلقائيًا؛ استردها صراحةً أو ابدأ جلسة تحرير جديدة.',
    ),
    line(
      'The target response and openchatcut_status report bindingMode. Offline bindings expose only server-direct data tools and require approvalMode="auto".',
      'استجابة target وopenchatcut_status تُبلّغان عن bindingMode. روابط دون الاتصال تعرض أدوات بيانات الخادم المباشرة فقط وتتطلب approvalMode="auto".',
    ),
    exposureMode === 'progressive'
      ? line(
        'This client negotiated progressive tool exposure. Call ToolSearch for list_edit_sessions and recover_edit_session before browser session recovery; tools/list_changed is sent when the visible set grows.',
        'تفاوض هذا العميل على كشف تدريجي للأدوات. استدعِ ToolSearch من أجل list_edit_sessions وrecover_edit_session قبل استرداد جلسة المتصفح؛ وتُرسل tools/list_changed عندما تنمو المجموعة الظاهرة.',
      )
      : line(
        'This client uses the compatibility tool surface. All currently available tools are listed.',
        'يستخدم هذا العميل سطح الأدوات التوافقي. كل الأدوات المتاحة حاليًا معروضة.',
      ),
    line(
      'Call begin_edit_session first, pass editSessionId to every editor tool, then call review_edit_session. Do not claim success until status is applied.',
      'استدعِ begin_edit_session أولًا، ومرّر editSessionId إلى كل أداة محرّر، ثم استدعِ review_edit_session. لا تدّعِ النجاح حتى تكون الحالة applied.',
    ),
    line(
      'Manual approval and visual/canvas inspection, generation, upload, network, preset, render, and export tools require opening the returned editorUrl.',
      'الموافقة اليدوية وفحص المرئي/الكانفس وأدوات التوليد والرفع والشبكة والإعدادات المسبقة والتصيير والتصدير تتطلب فتح editorUrl المُعاد.',
    ),
    line(
      'Offline review atomically commits the complete draft. A browser takeover or stored-project change makes the session stale with no partial edit.',
      'مراجعة دون الاتصال تثبّت المسودة كاملةً ذرّيًا. استحواذ المتصفح أو تغيير المشروع المخزّن يجعل الجلسة قديمة دون تعديل جزئي.',
    ),
    line(
      'If the original MCP owner disconnects, call list_edit_sessions and recover_edit_session. Terminal stale, cancelled, or failed sessions cannot be reused; start a new edit session.',
      'إذا انقطع مالك MCP الأصلي، استدعِ list_edit_sessions وrecover_edit_session. الجلسات النهائية القديمة أو الملغاة أو الفاشلة لا يمكن إعادة استخدامها؛ ابدأ جلسة تحرير جديدة.',
    ),
  ].join(' ');
}
