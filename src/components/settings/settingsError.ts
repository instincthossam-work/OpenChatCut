// Settings/accounts failures are produced with English templates inside the
// server settings plugins (keys save, xAI OAuth, ASR/model-pack downloads,
// Edge TTS preview, account status/model probes) and the client settings
// panes, then shown verbatim in Settings. Translate them at the display
// point — the internal text stays untouched for programmatic matching, like
// displayGenerationError. Known exact messages and pattern keys go through
// t(); generation-shaped leftovers (Edge TTS preview validation) delegate to
// displayGenerationError; an unknown message that still contains Chinese
// collapses to a generic localized failure in locales whose dictionary
// translates that generic key (ar/en), while zh — where t() returns the
// Chinese key itself — keeps the original text verbatim. Already-localized
// server messages (Arabic from localized(), or a controller error the hooks
// already ran through t()) pass through unchanged, so account cards can map
// controller.error/status.error safely: status errors are English literals
// from the account plugins, controller errors are already localized.
import { displayGenerationError } from '../../generate/generationError';

type Translate = (key: string, params?: Record<string, string | number>) => string;

const GENERIC_KEY = '设置操作失败，请重试';
const CJK = /[\u3400-\u9fff]/;

/** Every settings error key displaySettingsError can emit (dictionary keys).
 *  The last four already exist via the generation-error dictionary section. */
export const SETTINGS_ERROR_KEYS: readonly string[] = [
  "设置操作失败，请重试",
  "Failed to fetch",
  "Load failed",
  "NetworkError when attempting to fetch resource.",
  "HTTP {status}",
  "clipboard unavailable",
  "The operation was aborted",
  "This operation was aborted",
  "The user aborted a request.",
  "Invalid model pack catalog response",
  "Invalid model pack download response",
  "MEDIA_DIR cannot be changed while an isolated development profile is active",
  "R2 settings cannot be changed while an isolated development profile is active",
  "invalid JSON body",
  "body must be a JSON object",
  "storage directory is pinned by {env} and cannot be changed from settings",
  "storage directory cannot be changed while an isolated development profile is active",
  "invalid storage directory",
  "invalid media directory",
  "必须是绝对路径（可用 ~/ 开头）",
  "目录不可写 · {detail}",
  "the SQLite project store cannot be relocated while it is open: moving a live database needs a quiesced snapshot, which this setting does not do",
  "method not allowed — use GET or POST",
  "invalid value for {name}: no newlines allowed",
  "filesystem error ({code}): {detail}",
  "Upload-Post is not configured: add the API key and profile name in Settings → Enhanced tools → Social publishing.",
  "Upload-Post rejected the API key",
  "Upload-Post did not identify the account behind the API key",
  "Upload-Post profile \"{profile}\" was not found",
  "Upload-Post request failed ({status})",
  "untrusted editor request",
  "refresh HTTP {status}",
  "refresh HTTP {status} · {code}",
  "refresh response missing access_token",
  "editor credential required",
  "content-type must be application/json",
  "unknown model {id}",
  "model {id} is downloading",
  "not found",
  "Not found",
  "cross-site requests are not allowed",
  "untrusted request origin",
  "Request body is too large",
  "Request body must be valid JSON",
  "{file} is not a file",
  "{file} has an unexpected size",
  "{file} failed SHA-256 verification",
  "{file} size mismatch: expected {expected}, got {actual}",
  "{file} SHA-256 mismatch: expected {expected}, got {actual}",
  "Pack verification failed after install",
  "Unknown model pack: {id}",
  "Model pack {id} is downloading",
  "Model download cancelled",
  "Model pack state reset",
  "Unable to install {path} or restore its previous directory",
  "invalid expected model size: {size}",
  "expected model SHA-256 requires a valid size and lowercase digest",
  "model download produced an invalid file ({size} bytes)",
  "model download failed integrity verification",
  "model download failed (curl exit {code}): {detail}",
  "range probe failed (curl exit {code})",
  "invalid content-range: {detail}",
  "remote model size mismatch: got {actual}, expected {expected}",
  "parallel download merge made no write progress",
  "parallel download size mismatch: got {actual}, expected {expected}",
  "Native ASR request canceled",
  "Terms of service risk not acknowledged for Edge TTS. Please review and acknowledge in Settings.",
  "unsupported Edge TTS voice: {voice}",
  "Edge TTS returned no audio: {detail}",
  "Edge TTS returned no audio (NoAudioReceived)",
  "Edge TTS failed: {detail}",
  "Edge TTS timed out after {ms} ms",
  "Edge TTS text must be at most {max} characters",
  "text is required",
  "Invalid model capability backend.",
  "Invalid model capability provider.",
  "Codex capabilities require the OpenAI provider.",
  "Claude Code capabilities require the Anthropic provider.",
  "Invalid model capability model ID.",
  "Invalid model reasoning efforts.",
  "Invalid model reasoning effort.",
  "Duplicate model reasoning effort.",
  "Invalid {name} capability.",
  "Invalid model capability record.",
  "Unknown model capability field.",
  "Invalid model context window.",
  "Invalid model input limit.",
  "Invalid model output limit.",
  "Model input limit exceeds its context window.",
  "Model output limit exceeds its context window.",
  "Invalid default reasoning effort.",
  "Disabled reasoning cannot declare efforts.",
  "Default reasoning effort is not supported.",
  "Empty model capability override.",
  "Model capability overrides are too large.",
  "Model capability overrides must be valid JSON.",
  "Invalid model capability override list.",
  "Duplicate model capability override.",
  "Google Antigravity CLI {version} or newer is required. Update agy and try again.",
  "GitHub Copilot CLI {version} or newer is required. Run `copilot update` and try again.",
  "Claude Code CLI {version} or newer is required. Update Claude Code and try again.",
  "OpenAI Codex {version} or newer is required. Update Codex and try again.",
  "Not authenticated. Run `agy` in a terminal to authenticate.",
  "Antigravity CLI (agy) is not installed.",
  "Antigravity CLI is unavailable.",
  "Unable to discover Antigravity models. Try again.",
  "Failed to discover Antigravity models: {detail}",
  "Not signed in. Run `copilot login` in a terminal.",
  "GitHub Copilot CLI is not installed. Install it with `npm i -g @github/copilot`.",
  "Copilot CLI is unavailable.",
  "Copilot CLI is unavailable. Restart OpenChatCut and try again.",
  "Unable to discover Copilot models. Try again.",
  "Copilot CLI failed to start.",
  "Copilot CLI not found. Install it (`brew install copilot` or `npm i -g @github/copilot`) or set OPENCHATCUT_COPILOT_PATH.",
  "Copilot {operation} timed out.",
  "Claude Code CLI is not installed.",
  "Claude Code CLI is unavailable.",
  "Could not read Claude Code sign-in status.",
  "OpenAI Codex CLI is not installed.",
  "Codex app-server is unavailable.",
  "Codex app-server is unavailable. Restart OpenChatCut and try again.",
  "Codex app-server is unavailable. Try again.",
  "Codex model discovery timed out. Try again after Codex finishes starting.",
  "Unable to discover Codex models. Try again.",
  "invalid model response",
  "range not satisfiable",
  "method not allowed — use GET or HEAD",
  "invalid or unavailable catalog model path",
  "model pack file is not installed and verified",
  "model file request failed",
  "{field} is invalid",
  "reasoningEffort is invalid",
  "invalid request body",
  "request body aborted",
  "body must be valid JSON",
  "tools are invalid",
  "tool names must be unique",
  "askOnly must be a boolean",
  "tool result is invalid",
  "requestId is already active",
  "unknown or completed requestId",
  "unknown or completed callId",
  "invalid host header",
  "mode must be chatgpt or chatgptDeviceCode",
  "Antigravity request failed.",
  "Copilot request failed.",
  "Claude Code request failed.",
  "Codex request failed.",
  "Antigravity CLI is not installed.",
  "body too large",
  "request body too large",
  "method not allowed",
  "method not allowed — use POST",
];

type Pattern = [RegExp, string, string[]];

// Ordered specific-first: compound shapes before the shorter tails they
// would otherwise be captured by.
const PATTERNS: Pattern[] = [
  [/^HTTP (.+)$/, 'HTTP {status}', ['status']],
  [/^storage directory is pinned by (.+?) and cannot be changed from settings$/, 'storage directory is pinned by {env} and cannot be changed from settings', ['env']],
  [/^目录不可写 · ([\s\S]+)$/, '目录不可写 · {detail}', ['detail']],
  [/^invalid value for (.+?): no newlines allowed$/, 'invalid value for {name}: no newlines allowed', ['name']],
  [/^Upload-Post profile "(.+?)" was not found$/, 'Upload-Post profile "{profile}" was not found', ['profile']],
  [/^Upload-Post request failed \((.+?)\)$/, 'Upload-Post request failed ({status})', ['status']],
  [/^refresh HTTP (.+?) · (.+)$/, 'refresh HTTP {status} · {code}', ['status', 'code']],
  [/^refresh HTTP (.+)$/, 'refresh HTTP {status}', ['status']],
  [/^unknown model (.+)$/, 'unknown model {id}', ['id']],
  [/^model (.+?) is downloading$/, 'model {id} is downloading', ['id']],
  [/^Unknown model pack: (.+)$/, 'Unknown model pack: {id}', ['id']],
  [/^Model pack (.+?) is downloading$/, 'Model pack {id} is downloading', ['id']],
  [/^Unable to install (.+?) or restore its previous directory$/, 'Unable to install {path} or restore its previous directory', ['path']],
  [/^(.+?) size mismatch: expected (.+?), got (.+)$/, '{file} size mismatch: expected {expected}, got {actual}', ['file', 'expected', 'actual']],
  [/^(.+?) SHA-256 mismatch: expected (.+?), got (.+)$/, '{file} SHA-256 mismatch: expected {expected}, got {actual}', ['file', 'expected', 'actual']],
  [/^(.+?) failed SHA-256 verification$/, '{file} failed SHA-256 verification', ['file']],
  [/^(.+?) has an unexpected size$/, '{file} has an unexpected size', ['file']],
  [/^(.+?) is not a file$/, '{file} is not a file', ['file']],
  [/^invalid expected model size: (.+)$/, 'invalid expected model size: {size}', ['size']],
  [/^model download produced an invalid file \((.+?) bytes\)$/, 'model download produced an invalid file ({size} bytes)', ['size']],
  [/^model download failed \(curl exit (.+?)\): ([\s\S]+)$/, 'model download failed (curl exit {code}): {detail}', ['code', 'detail']],
  [/^range probe failed \(curl exit (.+?)\)$/, 'range probe failed (curl exit {code})', ['code']],
  [/^invalid content-range: ([\s\S]+)$/, 'invalid content-range: {detail}', ['detail']],
  [/^remote model size mismatch: got (.+?), expected (.+)$/, 'remote model size mismatch: got {actual}, expected {expected}', ['actual', 'expected']],
  [/^parallel download size mismatch: got (.+?), expected (.+)$/, 'parallel download size mismatch: got {actual}, expected {expected}', ['actual', 'expected']],
  [/^unsupported Edge TTS voice: (.+)$/, 'unsupported Edge TTS voice: {voice}', ['voice']],
  [/^Edge TTS returned no audio: ([\s\S]+)$/, 'Edge TTS returned no audio: {detail}', ['detail']],
  [/^Edge TTS failed: ([\s\S]+)$/, 'Edge TTS failed: {detail}', ['detail']],
  [/^Edge TTS timed out after (.+?) ms$/, 'Edge TTS timed out after {ms} ms', ['ms']],
  [/^Edge TTS text must be at most (.+?) characters$/, 'Edge TTS text must be at most {max} characters', ['max']],
  [/^Invalid (.+?) capability\.$/, 'Invalid {name} capability.', ['name']],
  [/^Google Antigravity CLI (.+?) or newer is required\. Update agy and try again\.$/, 'Google Antigravity CLI {version} or newer is required. Update agy and try again.', ['version']],
  [/^GitHub Copilot CLI (.+?) or newer is required\. Run `copilot update` and try again\.$/, 'GitHub Copilot CLI {version} or newer is required. Run `copilot update` and try again.', ['version']],
  [/^Claude Code CLI (.+?) or newer is required\. Update Claude Code and try again\.$/, 'Claude Code CLI {version} or newer is required. Update Claude Code and try again.', ['version']],
  [/^OpenAI Codex (.+?) or newer is required\. Update Codex and try again\.$/, 'OpenAI Codex {version} or newer is required. Update Codex and try again.', ['version']],
  [/^Failed to discover Antigravity models: ([\s\S]+)$/, 'Failed to discover Antigravity models: {detail}', ['detail']],
  [/^Copilot (.+?) timed out\.$/, 'Copilot {operation} timed out.', ['operation']],
  [/^(.+?) is invalid$/, '{field} is invalid', ['field']],
  // Node fs failures (keystore/data-dir writes) surface as `EACCES: ...`.
  [/^(E[A-Z]{2,}): ([\s\S]+)$/, 'filesystem error ({code}): {detail}', ['code', 'detail']],
];

export function displaySettingsError(message: string, t: Translate): string {
  // Exact dictionary messages win over generic patterns.
  const exact = t(message);
  if (exact !== message) return exact;
  for (const [pattern, key, params] of PATTERNS) {
    const match = pattern.exec(message);
    if (match) {
      const values: Record<string, string> = {};
      params.forEach((name, index) => {
        values[name] = match[index + 1]!;
      });
      return t(key, values);
    }
  }
  if (CJK.test(message)) {
    const generic = t(GENERIC_KEY);
    if (generic !== GENERIC_KEY) return generic;
    return message;
  }
  // Edge TTS preview validation and other generation-shaped templates are
  // already covered by the generation mapper.
  return displayGenerationError(message, t);
}
