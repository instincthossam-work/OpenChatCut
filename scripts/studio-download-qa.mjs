import assert from 'node:assert/strict';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export async function verifyStudioDownloads(ctx) {
  const { evaluate, eventually, clickPoint, send, report, screenshot, profile, downloadDir, resetChooser, getChooser } = ctx;
  const findPoint = async (selector, text) => evaluate(`(() => {
    const nodes = [...document.querySelectorAll(${JSON.stringify(selector)})];
    const el = nodes.find(n => (!${JSON.stringify(text ?? '')} || n.textContent.trim() === ${JSON.stringify(text ?? '')}) && !n.disabled && n.getClientRects().length);
    if (!el) return null;
    el.scrollIntoView({block:'center',inline:'nearest'});
    const r = el.getBoundingClientRect();
    const x=r.x+r.width/2,y=r.y+r.height/2,hit=document.elementFromPoint(x,y);
    return r.width && r.height && hit && el.contains(hit) ? {x,y} : null;
  })()`);
  const press = async (selector, text, label=selector) => {
    const p = await eventually(() => findPoint(selector, text), label, 15000);
    await clickPoint(p);
  };
  await press('.cc-main-tabs button:nth-child(1)', undefined, 'Media tab');
  await press('button[aria-label="الاستوديو"]', undefined, 'Studio actual toolbar button');
  const studio='section[aria-label="الاستوديو"]';
  await press(studio+' header button:nth-of-type(2)', undefined, 'Studio video category');
  const option = await eventually(() => evaluate(`(() => {
    const el=[...document.querySelectorAll(${JSON.stringify(studio+' [role="option"]')})].find(n=>n.textContent.includes('Local ffmpeg'));
    if(!el)return null;el.scrollIntoView({block:'center'});const r=el.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};
  })()`), 'local Motion video option', 15000);
  await clickPoint(option);

  const name='مشاهد 2026 AI';
  const draft={version:1,scenes:[
    {id:'fixture-a',src:'/media/qa/a.png',name:'a.png',caption:'الأولى 2026 AI',motion:'zoom-in',seconds:2},
    {id:'fixture-b',src:'/media/qa/b.png',name:'b.png',caption:'الثانية',motion:'zoom-in',seconds:4}
  ],audioSrc:'',musicSrc:'',musicVolume:20,motion:'zoom-in',ratio:'9:16',seconds:5,script:''};
  const fixture=join(profile,'studio-synthetic-draft.json');
  await writeFile(fixture, JSON.stringify({kind:'openchatcut.motion-draft',version:1,name,exportedAt:1,draft}));
  resetChooser();
  await press(studio+' button','استورد ملف مسودة','real JSON import picker');
  const opened=await eventually(getChooser,'Studio file chooser',10000);
  assert.ok(opened.backendNodeId);
  await send('DOM.setFileInputFiles',{files:[fixture],backendNodeId:opened.backendNodeId});
  await eventually(()=>evaluate(`!![...document.querySelectorAll(${JSON.stringify(studio+' button')})].find(n=>!n.disabled&&n.textContent.trim()==='صدّر ملف ترجمة SRT')`),'imported fixture has enabled SRT',15000);
  await press(studio+' input[aria-label="اسم المسودة (مثلًا: شورتس المنتج)"]',undefined,'draft name');
  assert.equal(await evaluate(`document.activeElement===document.querySelector(${JSON.stringify(studio+' input[aria-label="اسم المسودة (مثلًا: شورتس المنتج)"]')})`),true,'actual draft name input focused');
  await send('Input.insertText',{text:name});
  const displayedName=await evaluate(`document.querySelector(${JSON.stringify(studio+' input[aria-label="اسم المسودة (مثلًا: شورتس المنتج)"]')}).value`);
  assert.equal(displayedName,name,'typed draft name in real UI');
  report('Studio draft name entered: '+displayedName);

  const jsonPath=join(downloadDir,name+'.json'), libPath=join(downloadDir,'openchatcut-drafts.json');
  const srtPath=join(downloadDir,name+'.srt');
  const readWhenReady=async(file)=>{try{return await eventually(async()=>{const data=await readFile(file);return data.length?data:null;},'actual browser download '+file,30000);}catch(e){report('Download directory entries: '+JSON.stringify(await readdir(downloadDir)));throw e;}};
  await press(studio+' button','صدّر ملف مسودة','single JSON actual export');
  const single=JSON.parse((await readWhenReady(jsonPath)).toString('utf8'));
  assert.equal(single.kind,'openchatcut.motion-draft');assert.equal(single.name,name);
  assert.deepEqual(single.draft.scenes.map(s=>[s.caption,s.seconds]),[['الأولى 2026 AI',2],['الثانية',4]]);
  await press(studio+' button','صدّر كل المسودات','whole library actual export');
  const library=JSON.parse((await readWhenReady(libPath)).toString('utf8'));
  assert.equal(library.kind,'openchatcut.motion-draft-library');
  assert.ok(library.drafts.some(e=>e.name===name && e.draft.scenes.length===2));
  await press(studio+' button','صدّر ملف ترجمة SRT','SRT actual export');
  const raw=await readWhenReady(srtPath);
  assert.deepEqual([...raw.subarray(0,3)],[0xef,0xbb,0xbf]);
  assert.equal(new TextDecoder().decode(raw),
    '1\n00:00:00,000 --> 00:00:01,750\nالأولى 2026 AI\n\n2\n00:00:01,750 --> 00:00:05,500\nالثانية\n');
  await screenshot('studio-ar-srt-receipt.png');
  report('PASS actual Studio JSON import → named draft + whole library + Arabic SRT downloads. UTF-8 BOM retained, 1.750s handoff, 5.500s end; no generated assets.');
}
