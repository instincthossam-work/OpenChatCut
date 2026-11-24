// EN dictionary (field fragmentation, key = Chinese original text). Data files are exempt from the upper limit of row count.
// src/generate/* errors thrown are already English (no entries needed); this file holds the
// media-pool "Generate image" dialog strings (src/media/GenerateImageDialog.tsx + toolbar).
export default {
  '生成图片': 'Generate image',
  '正在生成图片…': 'Generating image…',
  '生成图片（AI）…': 'Generate image (AI)…',
  '用文字描述画面，生成的图片会自动加入媒体池': 'Describe the picture; generated images are added to the media pool',
  '正在检查可用的图片生成服务…': 'Checking available image generation routes…',
  '没有可用的图片生成服务。': 'No image generation route is available.',
  '打开 设置 → Antigravity，勾选风险确认并登录 agy；或在 设置 中为图片生成添加 API 密钥。':
    'Open Settings → Antigravity, accept the risk warning and sign in to agy — or add an image API key in Settings.',
  '未检测到 Antigravity CLI（agy）。安装后用 Google AI Pro 账号登录，即可免密钥生成图片。':
    'Antigravity CLI (agy) was not found. Install it and sign in with your Google AI Pro account to generate images without an API key.',
  'Antigravity CLI 尚未登录。请在终端运行 agy 并登录 Google 账号。':
    'Antigravity CLI is not signed in. Run agy in a terminal and sign in with your Google account.',
  '尚未确认 Antigravity 风险提示。请打开 设置 → Antigravity，阅读并勾选风险确认。':
    'The Antigravity risk warning has not been accepted. Open Settings → Antigravity, read it and tick the acknowledgement.',
  '打开 Antigravity 设置': 'Open Antigravity settings',
  '生成服务': 'Route',
  '画面描述': 'Prompt',
  '例如：开罗日落时的天际线，顶部留出标题空间': 'e.g. Cairo skyline at sunset, empty space at the top for a title',
  '画幅': 'Aspect ratio',
  '数量': 'Count',
  '9:16 竖屏（短视频）': '9:16 vertical (Shorts / Reels)',
  '16:9 横屏': '16:9 landscape',
  '1:1 方形': '1:1 square',
  '3:4 竖版': '3:4 portrait',
  '4:3 横版': '4:3 landscape',
  '2:3 竖版': '2:3 portrait',
  '3:2 横版': '3:2 landscape',
  '使用所选的 {n} 张图片作为参考（编辑）': 'Use the {n} selected image(s) as reference (edit)',
  '先在媒体池中选中图片，可将其作为参考进行编辑': 'Select images in the media pool first to use them as an edit reference',
  '正在生成… 已用时 {s} 秒': 'Generating… {s} s elapsed',
  '通过 Antigravity 生成通常需要约 1 分钟，关闭此窗口不会中断生成。':
    'Antigravity usually takes about a minute. Closing this dialog does not stop the generation.',
  '已将 {n} 张图片加入媒体池（用时 {s} 秒）': 'Added {n} image(s) to the media pool ({s} s)',
  '已取消生成。': 'Generation cancelled.',
  '生成超时，请稍后重试。': 'Generation timed out. Please try again later.',
  'Antigravity 没有生成图片，请换个描述再试一次。': 'Antigravity did not produce an image. Try rephrasing the prompt.',
  '使用 Google AI Pro 订阅额度；提示词和参考图会发送给 Google。输出为 JPEG，不支持透明背景。':
    'Uses your Google AI Pro subscription quota; the prompt and references are sent to Google. Output is JPEG (no transparency).',
  '使用已配置的图片生成服务。': 'Uses the configured image generation provider.',
  '取消生成': 'Cancel generation',
  '生成': 'Generate',
} as Record<string, string>;
