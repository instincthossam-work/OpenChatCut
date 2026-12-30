// MCP prompt descriptions/text follow the interface language: zh stays the
// original wording, ar/en carry no raw Chinese, and every declared argument
// (topic/track/mood/format) actually reaches the prompt text.
import assert from 'node:assert/strict';
import { getMcpPrompt, listMcpPrompts } from './mcp-prompts.ts';

const CJK = /[\u3400-\u9fff]/;

const zh = listMcpPrompts('zh');
assert.equal(zh.length, 6);
assert.equal(zh[0]!.description, '把当前工程剪成节奏紧凑的竖屏短视频（钩子、推进、高潮、收尾）。');
assert.equal(zh[0]!.arguments![0]!.description, '主题/重点（可选）');

for (const locale of ['ar', 'en'] as const) {
  for (const prompt of listMcpPrompts(locale)) {
    assert.ok(!CJK.test(prompt.description ?? ''), `${locale} description has CJK: ${prompt.name}`);
    for (const arg of prompt.arguments ?? []) {
      assert.ok(!CJK.test(arg.description ?? ''), `${locale} argument has CJK: ${prompt.name}.${arg.name}`);
    }
    const { description, text } = getMcpPrompt(prompt.name, { topic: 'x' }, locale);
    assert.ok(!CJK.test(description), `${locale} get description has CJK: ${prompt.name}`);
    assert.ok(!CJK.test(text), `${locale} text has CJK: ${prompt.name}: ${text}`);
    assert.ok(!/\{(topic|track|format)\}/.test(text), `${locale} placeholder left: ${prompt.name}: ${text}`);
  }
}

// Arabic defaults and argument plumbing.
assert.ok(getMcpPrompt('create-short-video', {}, 'ar').text.includes('الوسائط الحالية'));
assert.ok(getMcpPrompt('create-short-video', { topic: 'إطلاق المنتج' }, 'ar').text.includes('إطلاق المنتج'));
assert.ok(getMcpPrompt('transcribe-and-caption', {}, 'ar').text.includes('A1'));
assert.ok(getMcpPrompt('transcribe-and-caption', { track: 'V2' }, 'ar').text.includes('V2'));
assert.ok(getMcpPrompt('generate-script', { topic: 'الذكاء الاصطناعي' }, 'ar').text.includes('الذكاء الاصطناعي'));

// mood reaches the music prompt (it used to substitute {topic} instead and
// leak the "current media" default into the music text).
const music = getMcpPrompt('add-background-music', { mood: 'هادئة' }, 'ar').text;
assert.ok(music.includes('هادئة'), music);
assert.ok(!music.includes('الوسائط الحالية'), music);
assert.equal(
  getMcpPrompt('add-background-music', { mood: 'calm' }, 'zh').text,
  '请为当前时间线选择并放置合适的背景音乐，标准化到约 -14 LUFS，并确保不与口播冲突。（氛围：calm）',
);

// format reaches the export prompt (it used to be ignored entirely).
assert.ok(getMcpPrompt('export-project', { format: 'prores' }, 'ar').text.includes('prores'));
assert.ok(getMcpPrompt('export-project', {}, 'zh').text.includes('（默认 MP4）'));

assert.throws(() => getMcpPrompt('nope', {}, 'ar'), /Unknown prompt/);

console.log('mcp-prompts.verify ok: 6 prompts localized zh/en/ar, arguments plumbed');
