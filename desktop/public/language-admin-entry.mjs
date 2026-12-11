import {tr,getLanguage,setLanguage,initializeLanguage} from '../../lib/language.mjs';
window.tongpinI18n={tr,getLanguage,setLanguage};
const originalTitle=document.title,texts=[],attributes=[];const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);let node;
while(node=walker.nextNode()){if(node.parentElement?.closest('script,style,[translate="no"]'))continue;if(/[\u3400-\u9fff]/.test(node.data)){const match=node.data.match(/^(\s*)([\s\S]*?)(\s*)$/);texts.push({node,prefix:match[1],text:match[2],suffix:match[3]})}}
for(const el of document.querySelectorAll('[placeholder],[aria-label],[title]'))for(const key of['placeholder','aria-label','title']){const text=el.getAttribute(key);if(text&&/[\u3400-\u9fff]/.test(text))attributes.push({el,key,text})}
function render(){document.title=tr(originalTitle);for(const item of texts)if(item.node.isConnected)item.node.data=item.prefix+tr(item.text)+item.suffix;for(const item of attributes)item.el.setAttribute(item.key,tr(item.text));const select=document.getElementById('language-select');if(select)select.value=getLanguage()}
window.addEventListener('tongpin-language',render);initializeLanguage();render();
