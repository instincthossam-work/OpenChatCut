// Editor auth boundary: the privileged local endpoints (media uploads, model
// packs, the external-agent bridge) are guarded by three request facts — a
// loopback socket, a local Host header, and an Origin that matches it. These
// assertions pin the rules that stop a rebound DNS name or a foreign page from
// reading the media library or driving the bridge, and they pin the fail-closed
// direction: a request missing any fact is refused, never allowed by default.
import assert from 'node:assert/strict';
import type { IncomingMessage } from 'node:http';
import {
  configuredEditorOrigin,
  editorCredentialAuthorized,
  externalMcpAuthorized,
  headerValue,
  trustedEditorRequest,
} from './editor-auth.ts';
import { isLoopbackAddress } from './loopback-address.ts';

interface RequestShape {
  remoteAddress?: string;
  host?: string | undefined;
  origin?: string | undefined;
  authorization?: string | undefined;
}

function request(shape: RequestShape = {}): IncomingMessage {
  const headers: Record<string, string> = {};
  if (shape.host !== undefined) headers.host = shape.host;
  if (shape.origin !== undefined) headers.origin = shape.origin;
  if (shape.authorization !== undefined) headers.authorization = shape.authorization;
  return { headers, socket: { remoteAddress: shape.remoteAddress ?? '127.0.0.1' } } as unknown as IncomingMessage;
}

const ENV_EDITOR_URL = 'OPENCHATCUT_EDITOR_URL';
const ENV_MCP_TOKEN = 'OPENCHATCUT_MCP_TOKEN';
const savedEditorUrl = process.env[ENV_EDITOR_URL];
const savedToken = process.env[ENV_MCP_TOKEN];

try {
  delete process.env[ENV_EDITOR_URL];

  // socket address
  assert.equal(isLoopbackAddress('127.0.0.1'), true);
  assert.equal(isLoopbackAddress('127.0.0.5'), true, 'the whole 127/8 block is loopback');
  assert.equal(isLoopbackAddress('::1'), true);
  assert.equal(isLoopbackAddress('::ffff:127.0.0.1'), true, 'dual-stack sockets report the mapped form');
  assert.equal(isLoopbackAddress('::FFFF:127.0.0.1'), true, 'the mapped prefix is case-insensitive');
  assert.equal(isLoopbackAddress('10.0.0.1'), false);
  assert.equal(isLoopbackAddress('::ffff:10.0.0.1'), false, 'a mapped public address is not loopback');
  assert.equal(isLoopbackAddress('::ffff:127.0.0.1.evil'), false);
  assert.equal(isLoopbackAddress('localhost'), false, 'a name is not an address');
  assert.equal(isLoopbackAddress(undefined), false);

  // the happy path
  assert.equal(trustedEditorRequest(request({ host: '127.0.0.1:5173' }), false), true);
  assert.equal(trustedEditorRequest(request({ host: 'localhost:5173' }), false), true);
  assert.equal(trustedEditorRequest(request({ host: '[::1]:5173' }), false), true);
  assert.equal(
    trustedEditorRequest(request({ host: '127.0.0.1:5173', origin: 'http://127.0.0.1:5173' }), true),
    true,
    'an origin that matches the host authorizes the credentialed shape',
  );

  // fail closed on the socket
  assert.equal(
    trustedEditorRequest(request({ remoteAddress: '192.168.1.20', host: '127.0.0.1:5173' }), false),
    false,
    'a LAN peer cannot borrow a local Host header',
  );
  assert.equal(
    trustedEditorRequest(request({ remoteAddress: '::ffff:192.168.1.20', host: 'localhost:5173' }), false),
    false,
  );

  // fail closed on the Host header (DNS rebinding)
  assert.equal(trustedEditorRequest(request({ host: 'evil.example:5173' }), false), false, 'a rebound name resolves to loopback but still carries its own Host');
  assert.equal(trustedEditorRequest(request({ host: 'localhost.evil.example' }), false), false);
  assert.equal(trustedEditorRequest(request({ host: undefined }), false), false, 'HTTP/1.0 without Host is refused');
  assert.equal(trustedEditorRequest(request({ host: '' }), false), false);
  assert.equal(trustedEditorRequest(request({ host: '127.0.0.1:5173/x' }), false), false);
  assert.equal(trustedEditorRequest(request({ host: 'user@127.0.0.1:5173' }), false), false);
  assert.equal(trustedEditorRequest(request({ host: '127.0.0.1:5173, evil.example' }), false), false, 'a folded header value is refused');
  assert.equal(trustedEditorRequest(request({ host: '127.0.0.1:5173 evil' }), false), false);

  // Origin rules
  assert.equal(trustedEditorRequest(request({ host: '127.0.0.1:5173' }), true), false, 'requireOrigin refuses an Origin-less request');
  assert.equal(
    trustedEditorRequest(request({ host: '127.0.0.1:5173', origin: 'http://evil.example' }), false),
    false,
    'a foreign page cannot call the local endpoints',
  );
  assert.equal(
    trustedEditorRequest(request({ host: '127.0.0.1:5173', origin: 'http://localhost:5173' }), false),
    false,
    'a different loopback origin is a different origin',
  );
  assert.equal(trustedEditorRequest(request({ host: '127.0.0.1:5173', origin: 'null' }), false), false);
  assert.equal(trustedEditorRequest(request({ host: '127.0.0.1:5173', origin: 'not a url' }), false), false);
  assert.equal(
    trustedEditorRequest(request({ host: '127.0.0.1:5173', origin: 'http://127.0.0.1:5173/' }), false),
    false,
    'a trailing slash is not the serialized origin',
  );

  // a configured editor origin replaces the loopback-name list
  process.env[ENV_EDITOR_URL] = 'https://editor.example/app';
  assert.equal(configuredEditorOrigin(), 'https://editor.example');
  assert.equal(
    trustedEditorRequest(request({ host: 'editor.example', origin: 'https://editor.example' }), true),
    true,
    'the configured origin is honored',
  );
  assert.equal(trustedEditorRequest(request({ host: '127.0.0.1:5173' }), false), false, 'the local names stop being accepted once an origin is configured');
  process.env[ENV_EDITOR_URL] = 'ftp://editor.example';
  assert.equal(configuredEditorOrigin(), null, 'a non-HTTP origin is refused');
  assert.equal(trustedEditorRequest(request({ host: 'editor.example' }), false), false, 'a broken configuration fails closed');
  process.env[ENV_EDITOR_URL] = 'https://user:pass@editor.example';
  assert.equal(configuredEditorOrigin(), null, 'credentials in the configured origin are refused');
  process.env[ENV_EDITOR_URL] = '::::';
  assert.equal(configuredEditorOrigin(), null);

  // the credential wrapper is the same rule, named for its callers
  delete process.env[ENV_EDITOR_URL];
  assert.equal(editorCredentialAuthorized(request({ host: '127.0.0.1:5173' }), false), true);
  assert.equal(editorCredentialAuthorized(request({ host: '127.0.0.1:5173' }), true), false);

  // headerValue reads only a single string header
  assert.equal(headerValue(request({ host: 'localhost:1' }), 'host'), 'localhost:1');
  assert.equal(headerValue(request({ host: undefined }), 'host'), null);
  assert.equal(headerValue({ headers: { host: ['a', 'b'] }, socket: {} } as unknown as IncomingMessage, 'host'), null, 'a repeated header is not a usable value');

  // the external-agent bearer token
  const token = 'A'.repeat(43);
  process.env[ENV_MCP_TOKEN] = token;
  assert.equal(externalMcpAuthorized(request({ authorization: `Bearer ${token}` })), true);
  assert.equal(externalMcpAuthorized(request({})), false, 'no header, no access');
  assert.equal(externalMcpAuthorized(request({ authorization: token })), false, 'the scheme is required');
  assert.equal(externalMcpAuthorized(request({ authorization: `bearer ${token}` })), false, 'the scheme is case-sensitive');
  assert.equal(externalMcpAuthorized(request({ authorization: `Bearer ${token.slice(1)}` })), false, 'a shorter token is not accepted');
  assert.equal(externalMcpAuthorized(request({ authorization: `Bearer ${token}A` })), false, 'a longer token is not accepted');
  assert.equal(externalMcpAuthorized(request({ authorization: `Bearer ${'B'.repeat(43)}` })), false);
  process.env[ENV_MCP_TOKEN] = `  ${token}  `;
  assert.equal(externalMcpAuthorized(request({ authorization: `Bearer ${token}` })), true, 'the env token is trimmed');

  console.log('editor-auth.verify: ok');
} finally {
  if (savedEditorUrl === undefined) delete process.env[ENV_EDITOR_URL];
  else process.env[ENV_EDITOR_URL] = savedEditorUrl;
  if (savedToken === undefined) delete process.env[ENV_MCP_TOKEN];
  else process.env[ENV_MCP_TOKEN] = savedToken;
}
