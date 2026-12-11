export const bilibiliEmbedError = '请粘贴 B 站普通视频的完整链接或 BV 号。';
export const bilibiliStartDelay = 2500;
export const bilibiliMaxSeconds = 604800;
export const bilibiliShortHost = 'b23.tv';
export const bilibiliPageHosts = ['www.bilibili.com','bilibili.com','m.bilibili.com'];

export function bilibiliShortURL(value) {
 try {
  const url = new URL(value);
  if (url.protocol === 'https:' && url.hostname === bilibiliShortHost && !url.port && !url.username && !url.password && /^\/[0-9A-Za-z]{1,24}\/?$/.test(url.pathname)) {
   return url.origin + url.pathname;
  }
 } catch {}
 return null;
}

export function bilibiliVideo(value) {
 const input = String(value ?? '').trim();
 const idPattern = /^(BV[0-9A-Za-z]{10}|av[1-9]\d{0,15})$/;
 let id = input, part = '1';
 if (!idPattern.test(id)) {
  let url;
  try { url = new URL(input); } catch { return null; }
  if (url.protocol !== 'https:' || url.port || url.username || url.password) return null;
  if (url.hostname === 'player.bilibili.com' && url.pathname === '/player.html') {
   const aid = url.searchParams.get('aid');
   id = url.searchParams.get('bvid') || (aid ? 'av'+aid : '');
  } else if (bilibiliPageHosts.includes(url.hostname)) {
   id = /^\/video\/([^/]+)\/?$/.exec(url.pathname)?.[1];
  } else return null;
  part = url.searchParams.get('p') ?? '1';
 }
 if (!idPattern.test(id || '') || !/^[1-9]\d{0,3}$/.test(part)) return null;
 const url = new URL('https://www.bilibili.com/video/' + id + '/');
 if (part !== '1') url.searchParams.set('p', part);
 return {id, part, url:url.href};
}

export function bilibiliRoomSeconds(watch, now) {
 const elapsed = watch.playing ? Math.max(0, now - (watch.startsAt ?? watch.changed)) / 1000 : 0;
 return Math.min(bilibiliMaxSeconds, Math.max(0, watch.seconds + elapsed));
}

export function bilibiliPlayerURL(video, seconds, playing) {
 const url = new URL('https://player.bilibili.com/player.html');
 url.searchParams.set(video.id.startsWith('BV') ? 'bvid' : 'aid', video.id.startsWith('BV') ? video.id : video.id.slice(2));
 url.searchParams.set('p', video.part);
 url.searchParams.set('t', String(Math.floor(seconds)));
 url.searchParams.set('autoplay', playing ? '1' : '0');
 return url.href;
}
