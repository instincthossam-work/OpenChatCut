// Static sandbox rules for code-backed (MG) templates — the single source of truth.
//
// Pure: no React / Remotion / Babel imports, so the same rules run at three
// boundaries without dragging the renderer along:
//   - install time: src/plugins/validate.ts (checkItem for `mg-template`), which
//     every file / URL / registry install and every stored-pack read goes through;
//   - the server pack store (server/plugins/extension-store.ts PUT);
//   - compile time: src/template-host.ts (prepareTemplate), before Babel/eval.
//
// The blocklist targets usage patterns, not bare words in comments. It is
// hardening, not a VM boundary — see the note at the top of template-host.ts.

/** [pattern, human-readable reason] — matched against the comment-stripped code. */
export const TEMPLATE_FORBIDDEN: ReadonlyArray<readonly [RegExp, string]> = [
  [/\bimport\s*[({]/, 'dynamic import()'],
  [/(^|[^.\w])import\s+[\w{*"']/m, 'import statement'],
  [/\brequire\s*\(/, 'require()'],
  [/\beval\b/, 'eval (any form)'],
  [/\barguments\b/, 'arguments'],
  [/\bnew\s+Function\b/, 'new Function'],
  [/\.\s*constructor\b/, '.constructor (escape vector)'],
  [/\bwindow\s*[.[]/, 'window access'],
  [/\bdocument\s*[.[]/, 'document access'],
  [/\bglobalThis\b/, 'globalThis'],
  [/\bfetch\s*\(/, 'fetch()'],
  [/\bnew\s+(XMLHttpRequest|WebSocket|EventSource|Worker)\b/, 'network/worker'],
  [/\b(localStorage|sessionStorage|indexedDB)\s*[.[]/, 'storage access'],
  [/\.\s*cookie\b/, 'cookie access'],
  [/\bimportScripts\b/, 'importScripts'],
  [/\b(setTimeout|setInterval)\s*\(/, 'timers'],
  [/while\s*\(\s*true\s*\)/, 'infinite loop while(true)'],
  [/for\s*\(\s*;\s*;\s*\)/, 'infinite loop for(;;)'],
  [/\bdebugger\b/, 'debugger'],
];

// Strip comments so prose like "video window." doesn't trip the blocklist.
// (Only used for the security scan — the original code is what actually runs.)
function stripComments(code: string): string {
  return code.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/[^\n]*/g, ' ');
}

/** The first rule the code breaks, as a human-readable reason, or null when it passes. */
export function templateViolation(code: string): string | null {
  const scan = stripComments(code);
  for (const [re, reason] of TEMPLATE_FORBIDDEN) {
    if (re.test(scan)) return reason;
  }
  return null;
}

/** Message used by every boundary that rejects template code. */
export const templateRejection = (reason: string): string => `sandbox 拒绝：检测到「${reason}」`;

/** Throwing form, used right before compilation. */
export function validateTemplate(code: string): void {
  const reason = templateViolation(code);
  if (reason) throw new Error(templateRejection(reason));
}
