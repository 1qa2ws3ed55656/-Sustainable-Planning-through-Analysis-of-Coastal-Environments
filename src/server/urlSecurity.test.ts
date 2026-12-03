import assert from 'node:assert/strict';
import test from 'node:test';
import { isPrivateIpAddress, isSafeExternalUrl } from './urlSecurity.ts';

test('blocks private IPv4-mapped IPv6 addresses in either notation', () => {
  assert.equal(isPrivateIpAddress('::ffff:127.0.0.1'), true);
  assert.equal(isPrivateIpAddress('::ffff:7f00:1'), true);
  assert.equal(isSafeExternalUrl('http://[::ffff:127.0.0.1]/wms'), false);
  assert.equal(isSafeExternalUrl('http://[::ffff:7f00:1]/wms'), false);
});

test('keeps public IPv4-mapped IPv6 endpoints available', () => {
  assert.equal(isPrivateIpAddress('::ffff:8.8.8.8'), false);
  assert.equal(isSafeExternalUrl('https://[::ffff:808:808]/wms'), true);
});

test('rejects local hosts and non-HTTP protocols', () => {
  assert.equal(isSafeExternalUrl('http://localhost/wms'), false);
  assert.equal(isSafeExternalUrl('http://service.internal/wms'), false);
  assert.equal(isSafeExternalUrl('file:///etc/passwd'), false);
});
