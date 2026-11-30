import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { signReplayUrl } from '../../../packages/source/classroom/src/stream.js';

test('replay signature follows the player formula and keeps the path', () => {
  const url = 'https://resource.cmc.zju.edu.cn/play/2/newdefault/2026/11/13/abc.mp4';
  const stamped = signReplayUrl(url, '12345', '112', 1764000000);
  const path = new URL(url).pathname;
  const signature = createHash('md5').update(path + '12345' + '112' + 1764000000).digest('hex');
  assert.equal(stamped, url + '?t=12345-1764000000-' + signature);
  assert.equal(new URL(stamped).pathname, path);
  assert.match(signReplayUrl(url + '?x=1', '12345', '112', 1764000000), /\?x=1&t=12345-1764000000-/);
});
