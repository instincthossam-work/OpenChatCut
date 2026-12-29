// A malformed percent-escape must read as "no such path", not as a server
// error. Before decodeRequestPath the uploads and dist routes decoded inline,
// so `/%E0%A4%A` reached the router as a thrown URIError and came back a 500.
import assert from 'node:assert/strict';
import { decodeRequestPath, uploadNameFromPath } from './request-path.ts';

// ordinary paths survive decoding untouched
assert.equal(decodeRequestPath('/index.html'), '/index.html');
assert.equal(decodeRequestPath('/media/uploads/clip.mp4'), '/media/uploads/clip.mp4');
assert.equal(decodeRequestPath('/a%20b/c.mp4'), '/a b/c.mp4', 'an escape is decoded once');
assert.equal(decodeRequestPath('/%D8%B9%D8%B1%D8%A8%D9%8A.mp4'), '/عربي.mp4', 'Arabic names decode to their own characters');
assert.equal(decodeRequestPath('/a+b.mp4'), '/a+b.mp4', 'a plus is a plus in a path, not a space');
assert.equal(decodeRequestPath('/a%2Bb.mp4'), '/a+b.mp4');

// the query is not part of the path
assert.equal(decodeRequestPath('/index.html?v=2&x=%ZZ'), '/index.html', 'a malformed query does not poison the path');
assert.equal(decodeRequestPath('/media/uploads/a.mp4?download=1'), '/media/uploads/a.mp4');

// a missing url is the root
assert.equal(decodeRequestPath(undefined), '/');
assert.equal(decodeRequestPath(''), '/');

// malformed escapes are not paths
assert.equal(decodeRequestPath('/%E0%A4%A'), null, 'a truncated multi-byte escape');
assert.equal(decodeRequestPath('/%ZZ'), null);
assert.equal(decodeRequestPath('/%'), null, 'a bare percent');
assert.equal(decodeRequestPath('/media/uploads/%'), null);
assert.equal(decodeRequestPath('/a%2'), null);

// the uploads route's name is everything after the leading slashes
assert.equal(uploadNameFromPath('/a.mp4'), 'a.mp4');
assert.equal(uploadNameFromPath('///a.mp4'), 'a.mp4');
assert.equal(uploadNameFromPath('/'), '');
assert.equal(uploadNameFromPath(''), '');

// a traversal attempt still decodes; the name rule in server/media-dir.ts is
// what refuses it (isSafeUploadName rejects any path separator), so this pins
// only that decoding does not quietly swallow the attempt.
assert.equal(
  uploadNameFromPath(decodeRequestPath('/media/uploads/..%2F..%2Fetc%2Fpasswd') ?? ''),
  'media/uploads/../../etc/passwd',
  'the escape is decoded, not swallowed; isSafeUploadName in server/media-dir.ts refuses it for containing a separator',
);

console.log('request-path.verify: ok');
