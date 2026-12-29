// Plugin install errors are produced with Chinese templates inside the pure
// validator and the install pipeline (validate.ts / install.ts) and shown
// verbatim in the Extension Center and plugin-export status lines. Translate
// them at the display point — the internal text stays untouched for
// programmatic matching, like displayPersistError. Unknown messages fall
// back to t(message); everything else passes through.

type Translate = (key: string, params?: Record<string, string | number>) => string;

/** Every plugin error key displayPluginError can emit (dictionary keys). */
export const PLUGIN_ERROR_KEYS: readonly string[] = [
  '{at}: name 必须是 1..{max} 字符的字符串',
  '{at}: props 必须是 ≤{max} 项的数组',
  '{at}: 必须是对象',
  '{at}: key 非法({re})',
  '{at}: key 重复 {key}',
  '{at}: label 缺失',
  '{at}: default/min/max 必须是有限数且 min≤max',
  '{at}: step 必须 >0',
  '{at}: frag 缺失',
  '{at}: frag 超过 {kb}KB',
  '{at}: frag 必须引用 {token}',
  '{at}: thumb 必须是非空字符串',
  '{at}: thumb 超过 {kb}KB',
  '{at}: thumb 只允许 data:image/* 或 URL(/… | https://…)',
  '{at}: id 非法({re})',
  '{at}: desc 超长(≤{max})',
  '{at}: category 非法({re})',
  '{at}: code 缺失',
  '{at}: code 超过 {kb}KB',
  '{at}: code sandbox 拒绝：检测到「{reason}」',
  '{at}: {dim} 必须在 [16, 8192]',
  '{at}: durationInFrames 必须在 [1, 216000]',
  '{at}: props 必须是对象',
  '{at}: propSchema 必须是 ≤32 项的数组',
  '{at}: 需要 key/type 字符串',
  '{at}: options 必须是 ≤64 项的字符串或 {label,value} 数组',
  '{at}: defaultDurationFrames 必须在 [2, 300]',
  '{at}: passes 必须是 1..4 段的数组',
  '{at}: cube 与 frag 必须且只能提供一个',
  '{at}: cube 超过 {mb}MB',
  '{at}: cube 解析失败 — {message}',
  '{at}: envelope 与 shape 至少提供一个',
  '{at}: envelope 必须是 {min}..{max} 个点',
  '{at}: envelope 值必须在 [0, {max}]',
  '{at}: shape 非法',
  '{at}: magnification 必须在 [1, 16]',
  '{at}: {field} 必须在 [0, 1]',
  '{at}: {field} 必须在 [0, 300]',
  '{at}: 未知 type {type}',
  '{at}: id 重复 {id}',
  '插件包必须是 JSON 对象',
  'format 必须是 "{format}"(当前仅支持该版本;未知 format 拒装)',
  '包 id 非法({re})',
  'version 必须是 x.y.z',
  'author 超长',
  'description 超长',
  'items 必须是 1..{max} 条',
  'SHA-256 不匹配(期望 {expected}…,实得 {actual}…)',
  '不是合法 JSON',
  'WebGL 不可用,无法校验 shader:{message}',
  '「{name}」shader 编译失败:{message}',
  '「{name}」模板编译失败:{message}',
  '「{name}」.cube 上传失败:{message}',
  '注册失败:{message}',
  '写入本地失败:{message}',
  '下载失败:HTTP {status}',
  '下载失败(可能被 CORS 拦):{message}。可下载文件后用「选文件」安装',
];

const PATTERNS: readonly (readonly [RegExp, string, readonly string[]])[] = [
  [/^(.+?): name 必须是 1\.\.(\d+) 字符的字符串$/, '{at}: name 必须是 1..{max} 字符的字符串', ['at', 'max']],
  [/^(.+?): props 必须是 ≤(\d+) 项的数组$/, '{at}: props 必须是 ≤{max} 项的数组', ['at', 'max']],
  [/^(.+?): 必须是对象$/, '{at}: 必须是对象', ['at']],
  [/^(.+?): key 非法\((.+)\)$/, '{at}: key 非法({re})', ['at', 're']],
  [/^(.+?): key 重复 (.+)$/, '{at}: key 重复 {key}', ['at', 'key']],
  [/^(.+?): label 缺失$/, '{at}: label 缺失', ['at']],
  [/^(.+?): default\/min\/max 必须是有限数且 min≤max$/, '{at}: default/min/max 必须是有限数且 min≤max', ['at']],
  [/^(.+?): step 必须 >0$/, '{at}: step 必须 >0', ['at']],
  [/^(.+?): frag 缺失$/, '{at}: frag 缺失', ['at']],
  [/^(.+?): frag 超过 (\d+)KB$/, '{at}: frag 超过 {kb}KB', ['at', 'kb']],
  [/^(.+?): frag 必须引用 (.+)$/, '{at}: frag 必须引用 {token}', ['at', 'token']],
  [/^(.+?): thumb 必须是非空字符串$/, '{at}: thumb 必须是非空字符串', ['at']],
  [/^(.+?): thumb 超过 (\d+)KB$/, '{at}: thumb 超过 {kb}KB', ['at', 'kb']],
  [/^(.+?): thumb 只允许 data:image\/\* 或 URL\(\/… \| https:\/\/…\)$/, '{at}: thumb 只允许 data:image/* 或 URL(/… | https://…)', ['at']],
  [/^(.+?): id 非法\((.+)\)$/, '{at}: id 非法({re})', ['at', 're']],
  [/^(.+?): desc 超长\(≤(\d+)\)$/, '{at}: desc 超长(≤{max})', ['at', 'max']],
  [/^(.+?): category 非法\((.+)\)$/, '{at}: category 非法({re})', ['at', 're']],
  [/^(.+?): code 缺失$/, '{at}: code 缺失', ['at']],
  [/^(.+?): code 超过 (\d+)KB$/, '{at}: code 超过 {kb}KB', ['at', 'kb']],
  [/^(.+?): code sandbox 拒绝：检测到「(.+)」$/, '{at}: code sandbox 拒绝：检测到「{reason}」', ['at', 'reason']],
  [/^(.+?): (width|height) 必须在 \[16, 8192\]$/, '{at}: {dim} 必须在 [16, 8192]', ['at', 'dim']],
  [/^(.+?): durationInFrames 必须在 \[1, 216000\]$/, '{at}: durationInFrames 必须在 [1, 216000]', ['at']],
  [/^(.+?): props 必须是对象$/, '{at}: props 必须是对象', ['at']],
  [/^(.+?): propSchema 必须是 ≤32 项的数组$/, '{at}: propSchema 必须是 ≤32 项的数组', ['at']],
  [/^(.+?): 需要 key\/type 字符串$/, '{at}: 需要 key/type 字符串', ['at']],
  [/^(.+?): options 必须是 ≤64 项的字符串或 \{label,value\} 数组$/, '{at}: options 必须是 ≤64 项的字符串或 {label,value} 数组', ['at']],
  [/^(.+?): defaultDurationFrames 必须在 \[2, 300\]$/, '{at}: defaultDurationFrames 必须在 [2, 300]', ['at']],
  [/^(.+?): passes 必须是 1\.\.4 段的数组$/, '{at}: passes 必须是 1..4 段的数组', ['at']],
  [/^(.+?): cube 与 frag 必须且只能提供一个$/, '{at}: cube 与 frag 必须且只能提供一个', ['at']],
  [/^(.+?): cube 超过 (\d+)MB$/, '{at}: cube 超过 {mb}MB', ['at', 'mb']],
  [/^(.+?): cube 解析失败 — (.+)$/s, '{at}: cube 解析失败 — {message}', ['at', 'message']],
  [/^(.+?): envelope 与 shape 至少提供一个$/, '{at}: envelope 与 shape 至少提供一个', ['at']],
  [/^(.+?): envelope 必须是 (\d+)\.\.(\d+) 个点$/, '{at}: envelope 必须是 {min}..{max} 个点', ['at', 'min', 'max']],
  [/^(.+?): envelope 值必须在 \[0, ([\d.]+)\]$/, '{at}: envelope 值必须在 [0, {max}]', ['at', 'max']],
  [/^(.+?): shape 非法$/, '{at}: shape 非法', ['at']],
  [/^(.+?): magnification 必须在 \[1, 16\]$/, '{at}: magnification 必须在 [1, 16]', ['at']],
  [/^(.+?): (focalPointX|focalPointY) 必须在 \[0, 1\]$/, '{at}: {field} 必须在 [0, 1]', ['at', 'field']],
  [/^(.+?): (easeInFrames|easeOutFrames) 必须在 \[0, 300\]$/, '{at}: {field} 必须在 [0, 300]', ['at', 'field']],
  [/^(.+?): 未知 type (.+)$/, '{at}: 未知 type {type}', ['at', 'type']],
  [/^(.+?): id 重复 (.+)$/, '{at}: id 重复 {id}', ['at', 'id']],
  [/^format 必须是 "(.+)"\(当前仅支持该版本;未知 format 拒装\)$/, 'format 必须是 "{format}"(当前仅支持该版本;未知 format 拒装)', ['format']],
  [/^包 id 非法\((.+)\)$/, '包 id 非法({re})', ['re']],
  [/^items 必须是 1\.\.(\d+) 条$/, 'items 必须是 1..{max} 条', ['max']],
  [/^SHA-256 不匹配\(期望 (.+)…,实得 (.+)…\)$/, 'SHA-256 不匹配(期望 {expected}…,实得 {actual}…)', ['expected', 'actual']],
  [/^WebGL 不可用,无法校验 shader:(.+)$/s, 'WebGL 不可用,无法校验 shader:{message}', ['message']],
  [/^「(.+?)」shader 编译失败:(.+)$/s, '「{name}」shader 编译失败:{message}', ['name', 'message']],
  [/^「(.+?)」模板编译失败:(.+)$/s, '「{name}」模板编译失败:{message}', ['name', 'message']],
  [/^「(.+?)」\.cube 上传失败:(.+)$/s, '「{name}」.cube 上传失败:{message}', ['name', 'message']],
  [/^注册失败:(.+)$/s, '注册失败:{message}', ['message']],
  [/^写入本地失败:(.+)$/s, '写入本地失败:{message}', ['message']],
  [/^下载失败:HTTP (\d+)$/, '下载失败:HTTP {status}', ['status']],
  [/^下载失败\(可能被 CORS 拦\):(.+)。可下载文件后用「选文件」安装$/s, '下载失败(可能被 CORS 拦):{message}。可下载文件后用「选文件」安装', ['message']],
];

export function displayPluginError(message: string, t: Translate): string {
  for (const [pattern, key, params] of PATTERNS) {
    const match = pattern.exec(message);
    if (match) {
      const values: Record<string, string> = {};
      params.forEach((name, index) => { values[name] = match[index + 1]!; });
      return t(key, values);
    }
  }
  return t(message);
}
