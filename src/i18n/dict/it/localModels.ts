// IT: Settings → 本地模型 (local model pages). settings.ts is at the file-size
// ceiling, so entries for these pages land here.
export default {
  '下载 / 管理本地模型': 'Scarica / gestisci modelli locali',
  '补全': 'Completa',
  '桌面引擎已就绪；补全浏览器引擎文件，供桌面推理失败时回退':
    'Il motore desktop è pronto. Scarica anche i file del motore del browser, come ripiego se l’inferenza desktop non riesce.',
  // Settings → 界面 → 性能 (PerformancePane.tsx, device tier defaults)
  '性能': 'Prestazioni',
  '推荐值根据本机硬件自动选择；你改过的项会一直保留，直到点击「恢复推荐设置」。修改立即生效，只保存在本机。':
    'I valori consigliati sono scelti in base all’hardware di questo dispositivo. Ciò che modifichi resta finché non fai clic su «Ripristina valori consigliati». Le modifiche hanno effetto subito e restano solo su questo dispositivo.',
  '低配': 'Base',
  '中配': 'Intermedio',
  '高配': 'Avanzato',
  '设备等级：{tier}': 'Livello del dispositivo: {tier}',
  '{n} 线程': '{n} thread',
  '{n} GB 内存': '{n} GB di RAM',
  '来自桌面版硬件检测': 'dal profilo hardware dell’app desktop',
  '来自浏览器检测': 'rilevato dal browser',
  '检测中…': 'Rilevamento…',
  '恢复推荐设置': 'Ripristina valori consigliati',
  '推荐（{value}）': 'Consigliato ({value})',
  '预览代理': 'Proxy di anteprima',
  '轻量：1080p 及以上素材生成 720p 代理': 'Leggero: proxy a 720p per media da 1080p in su',
  '标准：仅高于 1080p 的素材生成代理': 'Standard: proxy solo per media oltre 1080p',
  '只影响使用代理的预览；预览画质选为「高清」时始终播放原始素材。':
    'Riguarda solo le anteprime che usano proxy; con la qualità di anteprima su «Alta qualità» viene sempre riprodotto il file originale.',
  '时间线波形细节': 'Dettaglio della forma d’onda nella timeline',
  '标准': 'Standard',
  '精简（波形更稀疏）': 'Ridotto (forma d’onda più rada)',
  '精简模式每 4 像素绘制一根波形柱，减轻长时间线的绘制负担。':
    'Ridotto disegna una barra della forma d’onda ogni 4 pixel e alleggerisce il disegno delle timeline lunghe.',
  '后台分析并发数': 'Analisi in background in parallelo',
  '同时进行的项目缩略图渲染与响度分析数量。语义索引与音乐分析始终逐个进行。':
    'Quante miniature di progetto e analisi del volume vengono eseguite insieme. Indicizzazione semantica e analisi musicale vanno sempre una alla volta.',
} as Record<string, string>;
