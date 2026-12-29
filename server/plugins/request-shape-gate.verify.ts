import assert from 'node:assert/strict';
import type { IncomingMessage } from 'node:http';
import { requestShapeAllowed } from './request-shape-gate';
import { externalMcpToken } from '../editor-auth';

function req(overrides: Record<string, unknown> = {}): IncomingMessage {
  return {
    method: 'POST',
    url: '/api/keys',
    socket: { remoteAddress: '127.0.0.1' },
    headers: {
      host: '127.0.0.1:5199',
      origin: 'http://127.0.0.1:5199',
      'sec-fetch-site': 'same-origin',
    },
    ...overrides,
  } as unknown as IncomingMessage;
}

const ok = req();
assert.equal(requestShapeAllowed(ok), true, 'same-origin loopback write allowed');

const readOnly = req({ method: 'GET' });
assert.equal(requestShapeAllowed(readOnly), true, 'reads always allowed');

const crossSite = req({ headers: { ...ok.headers, 'sec-fetch-site': 'cross-site' } });
assert.equal(requestShapeAllowed(crossSite), false, 'cross-site write blocked');

const noOrigin = req({ headers: { host: '127.0.0.1:5199', 'sec-fetch-site': 'same-origin' } });
assert.equal(requestShapeAllowed(noOrigin), false, 'write without origin blocked');

const foreignOrigin = req({
  headers: { host: '127.0.0.1:5199', origin: 'http://evil.example', 'sec-fetch-site': 'same-origin' },
});
assert.equal(requestShapeAllowed(foreignOrigin), false, 'foreign origin blocked');

const nonLoopback = req({ socket: { remoteAddress: '10.0.0.5' } });
assert.equal(requestShapeAllowed(nonLoopback), false, 'non-loopback socket blocked');

const bearer = req({ url: '/api/external-mcp/mcp', headers: { authorization: 'Bearer abc' } });
assert.equal(requestShapeAllowed(bearer), false, 'an arbitrary bearer token does not bypass the origin gate');

const scopedElsewhere = req({ headers: { authorization: `Bearer ${externalMcpToken()}` } });
assert.equal(requestShapeAllowed(scopedElsewhere), false, 'the MCP token is scoped to its endpoint');

const externalMcp = req({
  url: '/api/external-mcp/mcp',
  headers: { authorization: `Bearer ${externalMcpToken()}` },
});
assert.equal(requestShapeAllowed(externalMcp), true, 'the exact MCP token reaches its own endpoint');

// ── the shape of a write, beyond the Origin ──
// Fetch Metadata is the second half of the same-origin proof: a page cannot
// forge it, so a write that omits it is a native client, not the editor.
const noFetchMetadata = req({ headers: { host: '127.0.0.1:5199', origin: 'http://127.0.0.1:5199' } });
assert.equal(requestShapeAllowed(noFetchMetadata), false, 'a write without Fetch Metadata is blocked');

const otherPort = req({ headers: { ...ok.headers, origin: 'http://127.0.0.1:9999' } });
assert.equal(requestShapeAllowed(otherPort), false, 'an origin on another port is another origin');

const mappedPeer = req({ socket: { remoteAddress: '::ffff:192.168.1.20' } });
assert.equal(requestShapeAllowed(mappedPeer), false, 'an IPv4-mapped LAN peer is still a LAN peer');

assert.equal(requestShapeAllowed(req({ method: 'HEAD' })), true, 'HEAD is a read');
assert.equal(requestShapeAllowed(req({ method: 'OPTIONS' })), true, 'OPTIONS is a read');

// ── the MCP bypass is one exact pathname ──
const trailingSlash = req({ url: '/api/external-mcp/mcp/', headers: { authorization: `Bearer ${externalMcpToken()}` } });
assert.equal(requestShapeAllowed(trailingSlash), false, 'the MCP bypass does not extend to a trailing slash');

const withQuery = req({ url: '/api/external-mcp/mcp?session=1', headers: { authorization: `Bearer ${externalMcpToken()}` } });
assert.equal(requestShapeAllowed(withQuery), true, 'a query string leaves the MCP pathname intact');

// ── the handoff upload slot is the only other credential ──
// Its route verifies the single-use token itself, so the shape gate lets the
// request through — and only when the token is a query parameter on /upload.
const handoff = req({ url: '/upload?handoff=abc', headers: { host: '127.0.0.1:5199' } });
assert.equal(requestShapeAllowed(handoff), true, 'a handoff upload slot reaches its own route without an Origin');

const plainUpload = req({ url: '/upload', headers: { host: '127.0.0.1:5199' } });
assert.equal(requestShapeAllowed(plainUpload), false, 'a plain upload POST still needs the browser shape');

const handoffInPath = req({ url: '/upload/handoff=abc', headers: { host: '127.0.0.1:5199' } });
assert.equal(requestShapeAllowed(handoffInPath), false, 'the handoff token must be a query parameter');

console.log('request-shape-gate.verify: ok');
