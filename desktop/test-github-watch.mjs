import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { test } from 'node:test';
import { isCommercialVideoHost, missingWatchPageSource, restrictedWatchSource, unsupportedWatchSource } from '../lib/watch-policy.mjs';
import { watchErrorMessage } from '../lib/watch-errors.mjs';
import { discoverVideo, rewritePlaylist } from './watch-media.mjs';
import { sharedVideo } from './watch-sources.mjs';

function source(body, type, finalURL) {
  return async () => {
    const stream = Readable.from([Buffer.from(body)]);
    stream.headers = { 'content-type': type };
    stream.robotURL = finalURL;
    return stream;
  };
}

test('commercial platform pages, short links and media hosts are refused before fetching', async () => {
  for (const url of [
    'https://www.bilibili.com/video/BV12nxX6fEha', 'https://b23.tv/example',
    'https://www.youtube.com/watch?v=01234567890', 'https://youtu.be/01234567890',
    'https://r1.googlevideo.com/videoplayback', 'https://v.qq.com./movie.mp4',
    'https://www.netflix.com/watch/123',
  ]) {
    let calls = 0;
    await assert.rejects(discoverVideo(url, { fetcher: () => { calls++; } }), { message: restrictedWatchSource });
    assert.equal(calls, 0);
  }
  assert.equal(isCommercialVideoHost('youtube.com.example.org'), false);
});

test('pages without a declared media source, commercial redirects and HLS commercial segments are refused', async () => {
  const origin = 'https://example.org/source';
  await assert.rejects(discoverVideo(origin, { fetcher: source('<p>没有可播放视频</p>', 'text/html') }), { message: missingWatchPageSource });
  assert.equal(watchErrorMessage(missingWatchPageSource),missingWatchPageSource);
  assert.equal(watchErrorMessage(restrictedWatchSource),restrictedWatchSource);
  await assert.rejects(discoverVideo(origin, { fetcher: source('1234ftyp', 'video/mp4', 'https://bilivideo.cn/video.mp4') }), { message: restrictedWatchSource });
  assert.throws(() => rewritePlaylist('#EXTM3U\nhttps://r1.googlevideo.com/p.ts', origin, url => url), { message: restrictedWatchSource });
});

test('ordinary HTTPS pages resolve declared media and publish the verified direct URL',async()=>{
  const page='https://example.org/watch';
  const media='https://example.org/files/clip.mp4?a=1&b=2';
  const requests=[];
  const fetcher=async(url,options)=>{
    requests.push(url);
    assert.deepEqual(options.headers,{'Accept-Encoding':'identity'});
    if(url===page)return source(`<base href="/files/">
       <template><video src="/hidden.mp4"></video></template>
       <script>const example='<video src="/script.mp4">';</script>
       <video><source src="clip.mp4?a=1&amp;b=2"></video>`, 'text/html')(url);
    assert.equal(url,media);
    return source('1234ftyp', 'video/mp4')(url);
  };
  assert.deepEqual(await discoverVideo(page,{fetcher}),{url:media,source:media,referer:media,kind:'mp4',title:''});
  assert.deepEqual(requests,[page,media]);
});

test('page metadata supports HLS and page candidates retain the commercial platform boundary',async()=>{
  const page='https://example.org/talk';
  const media='https://example.org/video/index.m3u8';
  const calls=[];
  const fetcher=async url=>{
    calls.push(url);
    if(url===page)return source(`<meta property="og:video" content="https://www.netflix.com/watch/123">
      <meta property="og:video:secure_url" content="${media}">`,'text/html')(url);
    return source('#EXTM3U\nclip.ts','application/vnd.apple.mpegurl')(url);
  };
  assert.equal((await discoverVideo(page,{fetcher})).kind,'hls');
  assert.deepEqual(calls,[page,media]);
  await assert.rejects(discoverVideo(page,{fetcher:async url=>url===page?
    source(`<video src="${media}">`,'text/html')(url):
    source('1234ftyp','video/mp4','https://nflxvideo.net/clip.mp4')(url)}),{message:missingWatchPageSource});
});

test('page scripts that explicitly set a standard video source are recognized',async()=>{
  const page='https://example.org/watch',clip='https://example.org/clip.mp4';
  const html=`<video id="player"></video><script>
    const player=document.getElementById('player');
    setTimeout(()=>{ player.src='/clip.mp4'; },100);
    const analytics='https://example.org/ad.mp4';
  </script>`;
  const probes=[];
  const fetcher=async url=>{
   probes.push(url);
   return (url===page?source(html,'text/html'):source('1234ftyp','video/mp4'))(url);
  };
  assert.equal((await discoverVideo(page,{fetcher})).url,clip);
  assert.deepEqual(probes,[page,clip]);
});

test('lazy video tags, VideoObject and explicit HLS.js sources work without executing scripts',async()=>{
  const page='https://example.org/watch',media='https://example.org/public.m3u8';
  const manifest=source('#EXTM3U\nsegment.ts','application/vnd.apple.mpegurl');
  for(const html of [
   '<video><source data-src="/public.m3u8"></video>',
   '<script type="application/ld+json">{"@graph":[{"@type":"VideoObject","contentUrl":"/public.m3u8"}]}</script>',
   '<video></video><script>const video=document.querySelector("video"), hls=new Hls(); hls.loadSource("/public.m3u8"); hls.attachMedia(video);</script>',
  ]){
   const probe=async url=>url===page?source(html,'text/html')(url):manifest(url);
   assert.equal((await discoverVideo(page,{fetcher:probe})).url,media);
  }
  const opaque='<script>const player={url:"https://example.org/private.mp4"}; runPlayer(player)</script>';
  const calls=[];
  await assert.rejects(discoverVideo(page,{fetcher:async url=>{calls.push(url);return source(opaque,'text/html')(url)}}),{message:missingWatchPageSource});
  assert.deepEqual(calls,[page]);
});

test('loaded-page discovery is tried for ordinary HTML and validates returned video URLs',async()=>{
  const page='https://example.org/watch',media='https://example.org/public.mp4';
  const calls=[];
  const fetcher=async url=>{
   calls.push(url);
   return url===page?source('<video></video>','text/html')(url):source('1234ftyp','video/mp4')(url);
  };
  let opened=0;
  const loadedPage=async url=>{
   assert.equal(url,page);opened++;
   return ['blob:https://example.org/player','https://nflxvideo.net/movie.mp4',media];
  };
  assert.equal((await discoverVideo(page,{fetcher,loadedPage})).source,media);
  assert.equal((await discoverVideo(media,{fetcher,loadedPage})).source,media);
  await assert.rejects(discoverVideo('https://www.bilibili.com/video/BV1B7411m7LV/',{fetcher,loadedPage}),{message:restrictedWatchSource});
  assert.equal(opened,1);
  assert.deepEqual(calls,[page,media,media]);
});

test('authorized direct MP4 and HLS, and local room relay descriptors remain available', async () => {
  const url = 'https://example.org/clip';
  assert.equal((await discoverVideo(url, { fetcher: source('1234ftyp', 'video/mp4') })).kind, 'mp4');
  assert.equal((await discoverVideo(url, { fetcher: source('#EXTM3U\nclip.ts', 'application/vnd.apple.mpegurl') })).kind, 'hls');
  const relay = { kind: 'relay', root: '0'.repeat(32), source: 'https://watch-relay.invalid/local/' + '0'.repeat(32), mediaKind: 'mp4' };
  assert.equal(sharedVideo(relay).source, relay.source);
  assert.throws(() => sharedVideo({ ...relay, source: 'https://bilibili.com/video/example' }), { message: restrictedWatchSource });
  assert.throws(() => sharedVideo({ ...relay, kind: 'bilibili-dash' }), { message: unsupportedWatchSource });
});
