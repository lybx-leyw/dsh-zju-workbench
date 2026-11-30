import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createStreamHandler } from '../../../packages/source/classroom/src/stream.js';

test('replay uses the shared egress and preserves HLS and byte-range requests', async () => {
  const requests = [];
  const host = 'https://video.cmc.zju.edu.cn';
  const server = createServer(createStreamHandler({
    fetch: () => assert.fail('replay must not use the live transport'),
    replayFetch: async (url, init) => {
      requests.push({ url, init });
      return url.endsWith('.m3u8')
        ? new Response('#EXTM3U\nseg.ts\n')
        : new Response('abcd', { status: 206, headers: { 'content-type': 'video/mp4', 'content-range': 'bytes 4-7/8' } });
    },
  }));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  const route = url => '/zw-live/replay?u=' + encodeURIComponent(url);
  try {
    const hls = await fetch(base + route(host + '/course/index.m3u8'));
    assert.equal(hls.status, 200);
    assert.match(await hls.text(), /replay[?]u=.*seg.ts/);
    const mp4 = await fetch(base + route('https://resource.cmc.zju.edu.cn/course/video.mp4'), { headers: { Range: 'bytes=4-7' } });
    assert.equal(mp4.status, 206);
    assert.equal(mp4.headers.get('content-range'), 'bytes 4-7/8');
    assert.equal(await mp4.text(), 'abcd');
    assert.equal(requests[1].init.headers.Range, 'bytes=4-7');
    assert.equal(requests[1].init.redirect, 'manual');
    const denied = await fetch(base + route('https://other.zju.edu.cn/video.mp4'));
    assert.equal(denied.status, 403);
    assert.equal(requests.length, 2);
  } finally { await new Promise(resolve => server.close(resolve)); }
});
