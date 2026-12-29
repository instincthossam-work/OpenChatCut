// Persist/save errors are thrown with Chinese messages inside the storage
// layer (project package import/export, shared project library, media blob
// staging). Those messages bubble verbatim into dashboard notes and other
// UI surfaces, so translate them at the display point — the internal text
// stays untouched for programmatic matching, like displayVersionName.
// Unknown messages fall back to t(message) — dictionary-known text (e.g.
// design-recipe errors) still localizes, everything else passes through.

type Translate = (key: string, params?: Record<string, string | number>) => string;

/** Every persist error key displayPersistError can emit (dictionary keys). */
export const PERSIST_ERROR_KEYS: readonly string[] = [
  '不是合法的 JSON 文件',
  '文件内容不是对象',
  '格式不识别(需要 {format})',
  '缺工程名',
  '工程数据(doc)校验不通过',
  '工程包缺媒体清单',
  '工程包媒体条目校验不通过',
  '工程不存在或已损坏',
  '工程包媒体 src 重复: {src}',
  '工程包媒体大小不匹配: {name}',
  '工程包媒体安全名称冲突: {src}',
  '工程包解析失败，临时媒体清理也失败',
  '工程包 manifest 不是对象',
  '工程包媒体临时清单缺失',
  '工程发布失败，媒体回滚或临时清理也失败',
  '工程包媒体 base64 数据损坏',
  '工程包记录超过单行上限',
  '工程包媒体记录不是对象',
  '工程包媒体记录未结束',
  '工程包媒体分片顺序错误',
  '工程包媒体大小超限: {name}',
  '工程包媒体结束记录不匹配',
  '工程包含未知记录',
  '工程包缺 manifest',
  '工程包媒体记录被截断',
  '工程包记录不是合法 JSON',
  '媒体导入临时命名空间无效',
  '无法分配隔离的工程包媒体名称',
  '工程包媒体 src 无效',
  '工程包媒体大小无效',
  '工程包媒体临时存储空间不足',
  '工程包媒体真实键回滚未完整完成',
  '工程包媒体发布标识清理未完整完成',
  '工程包 server 媒体路径无效: {src}',
  '工程包媒体提交清理未完整完成',
  '工程包媒体回滚或清理未完整完成',
  '工程包媒体发布清单无效: {src}',
  '工程包媒体临时条目缺失: {src}',
  '工程包媒体目标已被不同内容占用: {src}',
  '工程包媒体临时条目哈希不匹配: {src}',
  '工程包 server 媒体目标已被不同内容占用: {src}',
  '工程包 server 媒体目标竞争冲突: {src}',
  '工程包 server 媒体 rollback token 不匹配: {src}',
  '工程包媒体未按安全 src 发布: {src}',
  '工程包媒体发布失败，回滚或清理未完整完成',
  '当前环境不支持安全的媒体哈希',
  '无法确认媒体目标是否已存在: {src}',
  '无法确认媒体目标是否已存在 ({status}): {src}',
  '现有媒体目标大小无效: {src}',
  '工程包媒体 src 无法生成 server 路径: {src}',
  '工程包提案记录校验不通过',
  '工程包提案记录转换失败',
  '工程编辑权尚未注册，工程未保存',
  '工程已被其他编辑器更新，请手动刷新页面后重试',
  '共享工程库为只读模式（未连接编辑器会话），修改未同步',
  '共享工程库只读（编辑器会话失效），修改未同步',
  '共享工程数据库暂时不可用，工程未删除',
  '共享工程库为只读模式（未连接编辑器会话），工程未删除',
  '共享工程库只读（编辑器会话失效），工程未删除',
  '离线恢复副本尚未保存，原始离线修改仍保留在本机',
  '共享工程库为只读模式（未连接编辑器会话），Agent 上下文未清理',
];

const EXACT: ReadonlySet<string> = new Set([
  '不是合法的 JSON 文件',
  '文件内容不是对象',
  '缺工程名',
  '工程数据(doc)校验不通过',
  '工程包缺媒体清单',
  '工程包媒体条目校验不通过',
  '工程不存在或已损坏',
  '工程包解析失败，临时媒体清理也失败',
  '工程包 manifest 不是对象',
  '工程包媒体临时清单缺失',
  '工程发布失败，媒体回滚或临时清理也失败',
  '工程包媒体 base64 数据损坏',
  '工程包记录超过单行上限',
  '工程包媒体记录不是对象',
  '工程包媒体记录未结束',
  '工程包媒体分片顺序错误',
  '工程包媒体结束记录不匹配',
  '工程包含未知记录',
  '工程包缺 manifest',
  '工程包媒体记录被截断',
  '工程包记录不是合法 JSON',
  '媒体导入临时命名空间无效',
  '无法分配隔离的工程包媒体名称',
  '工程包媒体 src 无效',
  '工程包媒体大小无效',
  '工程包媒体临时存储空间不足',
  '工程包媒体真实键回滚未完整完成',
  '工程包媒体发布标识清理未完整完成',
  '工程包媒体提交清理未完整完成',
  '工程包媒体回滚或清理未完整完成',
  '工程包媒体发布失败，回滚或清理未完整完成',
  '当前环境不支持安全的媒体哈希',
  '工程包提案记录校验不通过',
  '工程包提案记录转换失败',
  '工程编辑权尚未注册，工程未保存',
  '工程已被其他编辑器更新，请手动刷新页面后重试',
  '共享工程库为只读模式（未连接编辑器会话），修改未同步',
  '共享工程库只读（编辑器会话失效），修改未同步',
  '共享工程数据库暂时不可用，工程未删除',
  '共享工程库为只读模式（未连接编辑器会话），工程未删除',
  '共享工程库只读（编辑器会话失效），工程未删除',
  '离线恢复副本尚未保存，原始离线修改仍保留在本机',
  '共享工程库为只读模式（未连接编辑器会话），Agent 上下文未清理',
]);

// Parameterized messages: [pattern, dictionary key, capture names in order].
const PATTERNS: readonly (readonly [RegExp, string, readonly string[]])[] = [
  [/^格式不识别\(需要\ (.+)\)$/, '格式不识别(需要 {format})', ['format']],
  [/^工程包媒体\ src\ 重复:\ (.+?)$/, '工程包媒体 src 重复: {src}', ['src']],
  [/^工程包媒体大小不匹配:\ (.+?)$/, '工程包媒体大小不匹配: {name}', ['name']],
  [/^工程包媒体安全名称冲突:\ (.+?)$/, '工程包媒体安全名称冲突: {src}', ['src']],
  [/^工程包媒体大小超限:\ (.+?)$/, '工程包媒体大小超限: {name}', ['name']],
  [/^工程包\ server\ 媒体路径无效:\ (.+?)$/, '工程包 server 媒体路径无效: {src}', ['src']],
  [/^工程包媒体发布清单无效:\ (.+?)$/, '工程包媒体发布清单无效: {src}', ['src']],
  [/^工程包媒体临时条目缺失:\ (.+?)$/, '工程包媒体临时条目缺失: {src}', ['src']],
  [/^工程包媒体目标已被不同内容占用:\ (.+?)$/, '工程包媒体目标已被不同内容占用: {src}', ['src']],
  [/^工程包媒体临时条目哈希不匹配:\ (.+?)$/, '工程包媒体临时条目哈希不匹配: {src}', ['src']],
  [/^工程包\ server\ 媒体目标已被不同内容占用:\ (.+?)$/, '工程包 server 媒体目标已被不同内容占用: {src}', ['src']],
  [/^工程包\ server\ 媒体目标竞争冲突:\ (.+?)$/, '工程包 server 媒体目标竞争冲突: {src}', ['src']],
  [/^工程包\ server\ 媒体\ rollback\ token\ 不匹配:\ (.+?)$/, '工程包 server 媒体 rollback token 不匹配: {src}', ['src']],
  [/^工程包媒体未按安全\ src\ 发布:\ (.+?)$/, '工程包媒体未按安全 src 发布: {src}', ['src']],
  [/^无法确认媒体目标是否已存在:\ (.+?)$/, '无法确认媒体目标是否已存在: {src}', ['src']],
  [/^无法确认媒体目标是否已存在\ \((\d+)\):\ (.+?)$/, '无法确认媒体目标是否已存在 ({status}): {src}', ['status', 'src']],
  [/^现有媒体目标大小无效:\ (.+?)$/, '现有媒体目标大小无效: {src}', ['src']],
  [/^工程包媒体\ src\ 无法生成\ server\ 路径:\ (.+?)$/, '工程包媒体 src 无法生成 server 路径: {src}', ['src']],
];

/** Localize a persist-layer error message for display; pass others through. */
export function displayPersistError(message: string, t: Translate): string {
  if (EXACT.has(message)) return t(message);
  for (const [pattern, key, names] of PATTERNS) {
    const match = message.match(pattern);
    if (match) {
      const params: Record<string, string> = {};
      names.forEach((name, index) => { params[name] = match[index + 1]!; });
      return t(key, params);
    }
  }
  return t(message);
}
