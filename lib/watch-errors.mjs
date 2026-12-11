export function watchErrorMessage(value){
 const message=String(value||'').replace(/[\r\n]+/g,' ').trim();
 // Keep known product diagnostics; never render raw network URLs/tokens or HTML.
 if(/^(该网页|该视频|视频|一起看|请粘贴 B 站普通视频)/.test(message)&&!/[<>]|https?:\/\//i.test(message))return message.slice(0,300);
 return '视频加载失败，请重试；仍失败时可使用屏幕共享';
}
