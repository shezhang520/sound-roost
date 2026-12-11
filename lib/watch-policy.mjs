const commercialDomains = [
  'bilibili.com', 'bilibili.tv', 'biliintl.com', 'b23.tv', 'bilibili.co', 'bili2233.cn', 'bili22.cn', 'bili33.cn', 'acg.tv', 'bilivideo.com', 'bilivideo.cn', 'hdslb.com',
  'youtube.com', 'youtu.be', 'yt.be', 'youtube.googleapis.com', 'youtube-nocookie.com', 'youtubeeducation.com', 'googlevideo.com', 'ytimg.com',
  'netflix.com', 'nflxvideo.net', 'disneyplus.com', 'bamgrid.com', 'hulu.com', 'huluim.com', 'max.com',
  'primevideo.com', 'amazonvideo.com', 'twitch.tv', 'ttvnw.net', 'vimeo.com', 'vimeocdn.com',
  'iqiyi.com', 'iq.com', 'qiyi.com', 'qiyipic.com', 'youku.com', 'ykimg.com', 'v.qq.com', 'wetv.vip',
  'video.qq.com', 'mgtv.com', 'le.com', 'ixigua.com', 'douyin.com', 'tiktok.com', 'dailymotion.com',
  'nicovideo.jp', 'abema.tv', 'crunchyroll.com', 'peacocktv.com', 'paramountplus.com', 'tv.apple.com',
];

export const unsupportedWatchSource = '该视频无法解析。请选择你有权共享的本地视频或 HTTPS 媒体直链。';
export const restrictedWatchSource = '该视频平台的链接无法解析。请使用平台的官方播放器。';
export const missingWatchPageSource = '该网页没有找到可播放的视频来源。请粘贴你有权共享的视频直链，或选择本地视频。';

export function isCommercialVideoHost(hostname) {
  const host = hostname.toLowerCase().replace(/\.+$/, '');
  return commercialDomains.some(domain => host === domain || host.endsWith('.' + domain));
}

export function assertWatchHost(hostname) {
  if (isCommercialVideoHost(hostname)) {
    throw Object.assign(new Error(restrictedWatchSource), { status: 400 });
  }
  return true;
}

export function watchAddress(value,{allowLocalMarker=true}={}) {
  let url;
  try { url=new URL(value); } catch {
    throw Object.assign(Error(unsupportedWatchSource),{status:400});
  }
  assertWatchHost(url.hostname);
  const host=url.hostname.toLowerCase().replace(/\.+$/, '');
  const localMarker=host==='watch-relay.invalid'&&/^\/local\/[0-9a-f]{32}$/.test(url.pathname)&&!url.search;
  if(url.protocol!=='https:'||url.href.length>8000||url.port||url.username||url.password||
    (host==='watch-relay.invalid'&&!(allowLocalMarker&&localMarker))||
    /^(localhost|.*\.localhost|.*\.local|.*\.internal)$/i.test(host)){
    throw Object.assign(Error(unsupportedWatchSource),{status:400});
  }
  url.hash='';
  return url;
}
