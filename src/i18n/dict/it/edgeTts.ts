// IT dictionary — free Edge TTS provider settings page (key = Chinese original text).
const overrides: Record<string, string> = {
  'Edge TTS（免费）': 'Edge TTS (gratuito)',
  'Edge TTS（免费 · 非官方接口）': 'Edge TTS (gratuito · endpoint non ufficiale)',
  '微软 Edge「朗读」免费语音，埃及阿拉伯语效果好；同时保存逐词时间轴（words.json），字幕无需再转写。无需 API Key，但必须先确认风险提示。':
    'Voci gratuite "Leggi ad alta voce" di Microsoft Edge, ottime per l\'arabo egiziano. I tempi di ogni parola vengono salvati accanto all\'audio (words.json), quindi i sottotitoli non richiedono trascrizione. Non serve una chiave API, ma devi prima accettare l\'avviso di rischio.',
  '默认音色': 'Voce predefinita',
  '建议列表为阿拉伯语音色（ar-EG 为埃及口音）；也可以填写其它 Edge 语音 ID，如 en-US-AriaNeural。':
    'I suggerimenti sono voci arabe (ar-EG è l\'accento egiziano); puoi anche inserire qualsiasi altro ID voce di Edge, ad esempio en-US-AriaNeural.',
  '试听音色': 'Ascolta la voce',
  '试听中…': 'Ascolto in corso…',
  '试听失败 ({n})': 'Ascolto non riuscito ({n})',
  '试听成功 · {voice} · {n} 个词时间戳': 'Ascolto riuscito · {voice} · {n} tempi delle parole',
  '用当前音色合成一句阿拉伯语示例并播放（会连接微软服务器）': 'Sintetizza e riproduce una breve frase araba con la voce attuale (si collega ai server Microsoft)',
};

export default overrides;
