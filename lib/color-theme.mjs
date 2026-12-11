export const defaultColorTheme='tongpin';
export const colorThemes=[
 {id:'tongpin',name:'声栖绿'},
 {id:'ocean',name:'深海蓝'},
 {id:'violet',name:'雾紫'},
 {id:'mist',name:'灰青'},
 {id:'amber',name:'琥珀'},
 {id:'rose',name:'暮樱'},
 {id:'graphite',name:'石墨'},
];

export function isColorTheme(value){
 return colorThemes.some(({id})=>id===value);
}

export const colorThemeStorageKey='tp_color_theme';

export function applyColorTheme(value) {
 const theme=isColorTheme(value)?value:defaultColorTheme;
 if(typeof document!=='undefined'){
  const root=document.documentElement;
  if(theme===defaultColorTheme)delete root.dataset.colorTheme;
  else root.dataset.colorTheme=theme;
 }
 return theme;
}

export function readColorTheme(preferred) {
 if(isColorTheme(preferred))return preferred;
 try{
  const saved=localStorage.getItem(colorThemeStorageKey);
  if(isColorTheme(saved))return saved;
 }catch{}
 return defaultColorTheme;
}
