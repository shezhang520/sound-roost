export const companionSkinFormat='tongpin-desktop-pet-v4';
export const weatherAnimationKinds=/** @type {const} */ ([
 'sun','moon','partly','partly-night','cloud','fog','rime','drizzle','rain','freezing-rain','sleet','snow','storm','hail','wind',
]);
export const weatherFrameSize=128;
export const weatherAnimationLimit=96*1024;
export const weatherAnimationFile=kind=>`weather-${kind}.png`;
export const missingWeatherAnimation='缺少天气动画 {0}，请按制作指南补齐';
export const invalidWeatherAnimation='天气动画 {0} 需要是 512 × 128 的透明 PNG，不超过 96 KiB';
export const requiredSkinFiles='皮肤文件夹需要 skin.json、sprite.png 和 idle-extra.png';
