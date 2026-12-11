export function detectLanguage(value){const tag=String(value||'').toLowerCase().replaceAll('_','-');return tag==='zh'||tag.startsWith('zh-')?'zh-CN':tag==='ja'||tag.startsWith('ja-')?'ja':'en'}
