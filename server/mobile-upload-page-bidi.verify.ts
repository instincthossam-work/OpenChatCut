// The phone-upload page lists files as "name · status". A file name is Latin or
// Arabic, the status word is Arabic, and the separator between them is neutral:
// inside a right-to-left page the neutral takes the paragraph direction and the
// name can paint on the wrong side of the status. The page isolates the name.
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MobileUploadService } from './mobile-upload-service';

const tempDir = await mkdtemp(join(tmpdir(), 'openchatcut-mobile-page-'));
const service = new MobileUploadService({
  bindHost: '127.0.0.1',
  addresses: () => ['127.0.0.1'],
  uploadDirectory: () => tempDir,
  maxBytes: 64,
  sessionTtlMs: 2_000,
});

try {
  const arabic = await service.createSession('ar');
  const page = await (await fetch(arabic.urls[0]!)).text();

  assert.match(page, /<html lang="ar" dir="rtl">/, 'the Arabic page declares its language and direction');
  assert.match(page, /iso=s=>/, 'the page has one isolation helper');
  assert.match(page, /LRI='\\u2066'/, 'the helper uses the left-to-right isolate mark');
  for (const row of [
    /el\.textContent=iso\(name\)\+' · '\+COPY\.waiting/,
    /el\.textContent=iso\(file\.name\)\+' · '\+Math\.round\(/,
    /el\.textContent=iso\(file\.name\)\+' · '\+COPY\.sent/,
    /el\.textContent=iso\(file\.name\)\+' · '\+COPY\.failed/,
    /el\.textContent=iso\(file\.name\)\+' · '\+COPY\.interrupted/,
  ]) {
    assert.match(page, row, `every status row isolates the file name: ${row}`);
  }
  assert.doesNotMatch(page, /textContent=file\.name\+/, 'no status row writes the bare file name');

  const english = await service.createSession('en');
  const englishPage = await (await fetch(english.urls[0]!)).text();
  assert.match(englishPage, /<html lang="en" dir="ltr">/, 'the English page stays left to right');
} finally {
  await service.stop();
  await rm(tempDir, { recursive: true, force: true });
}

console.log('mobile-upload-page-bidi.verify: the phone page isolates the file name in every status row');
