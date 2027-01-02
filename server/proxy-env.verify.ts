// Outbound proxy env resolution: blank never shadows a valid value,
// invalid values are recorded and skipped, credentials never leak into
// the redacted form.
// npx tsx server/proxy-env.verify.ts
import assert from 'node:assert/strict';
import { isUsableProxyUrl, redactProxyUrl, resolveProxyEnv, resolveProxyUrlEnv } from './proxy-env.ts';

const unset = resolveProxyEnv({});
assert.equal(unset.state, 'unset');
assert.equal(unset.effective, '');
assert.deepEqual(unset.blankNames, []);
assert.deepEqual(unset.invalidNames, []);

// The bug this fixes: a blank HTTPS_PROXY (empty Coolify form field) used
// to shadow a valid HTTP_PROXY and silently disable the proxy.
const shadowed = resolveProxyEnv({
  HTTPS_PROXY: '',
  HTTP_PROXY: 'http://127.0.0.1:7890',
});
assert.equal(shadowed.state, 'configured');
assert.equal(shadowed.envName, 'HTTP_PROXY');
assert.equal(shadowed.effective, 'http://127.0.0.1:7890');
assert.deepEqual(shadowed.blankNames, ['HTTPS_PROXY']);

const whitespace = resolveProxyEnv({ HTTPS_PROXY: '   ', https_proxy: ' http://proxy.local:8080 ' });
assert.equal(whitespace.state, 'configured');
assert.equal(whitespace.envName, 'https_proxy');
assert.equal(whitespace.effective, 'http://proxy.local:8080', 'value is trimmed');
assert.deepEqual(whitespace.blankNames, ['HTTPS_PROXY']);

// Priority order is preserved when several are usable.
const priority = resolveProxyEnv({
  HTTP_PROXY: 'http://lower:1',
  HTTPS_PROXY: 'https://upper:2',
});
assert.equal(priority.envName, 'HTTPS_PROXY');
assert.equal(priority.effective, 'https://upper:2');

// Invalid winner falls through to a usable lower-priority value.
const fellThrough = resolveProxyEnv({
  HTTPS_PROXY: 'not a url',
  HTTP_PROXY: 'http://127.0.0.1:7890',
});
assert.equal(fellThrough.state, 'configured');
assert.equal(fellThrough.envName, 'HTTP_PROXY');
assert.deepEqual(fellThrough.invalidNames, ['HTTPS_PROXY']);

// Schemes the runtime cannot speak are invalid, not silently direct.
for (const raw of ['socks5://127.0.0.1:1080', 'ftp://proxy:21', '127.0.0.1:7890', 'http://']) {
  const resolution = resolveProxyEnv({ HTTPS_PROXY: raw });
  assert.equal(resolution.state, 'invalid', `${raw} must be invalid`);
  assert.equal(resolution.effective, '');
  assert.deepEqual(resolution.invalidNames, ['HTTPS_PROXY']);
  assert.equal(isUsableProxyUrl(raw), false);
}
assert.equal(isUsableProxyUrl('http://127.0.0.1:7890'), true);
assert.equal(isUsableProxyUrl('https://proxy.example.com'), true);

// Credentials never appear in the redacted form.
const withCreds = resolveProxyEnv({ HTTPS_PROXY: 'http://user:s3cret@proxy.example.com:8080' });
assert.equal(withCreds.state, 'configured');
assert.equal(withCreds.redacted, 'http://proxy.example.com:8080');
assert.ok(!withCreds.redacted?.includes('s3cret'));
assert.equal(redactProxyUrl('garbage'), '(رابط غير صالح)');

// PROXY_URL from the environment seeds the keystore and wins at runtime,
// so it is classified with the same usability rule; value never echoed.
assert.equal(resolveProxyUrlEnv({}).state, 'unset');
assert.equal(resolveProxyUrlEnv({ PROXY_URL: '  ' }).state, 'blank');
assert.equal(resolveProxyUrlEnv({ PROXY_URL: 'socks5://127.0.0.1:1080' }).state, 'invalid');
assert.equal(resolveProxyUrlEnv({ PROXY_URL: '127.0.0.1:7890' }).state, 'invalid');
const proxyUrlValid = resolveProxyUrlEnv({ PROXY_URL: ' http://user:s3cret@proxy.example.com:8080 ' });
assert.equal(proxyUrlValid.state, 'valid');
assert.equal(proxyUrlValid.redacted, 'http://proxy.example.com:8080');
assert.ok(!JSON.stringify(proxyUrlValid).includes('s3cret'));

console.log('proxy-env.verify: all checks passed ✓');
