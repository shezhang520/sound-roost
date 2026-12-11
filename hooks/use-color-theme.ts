import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {applyColorTheme,colorThemeStorageKey,defaultColorTheme,isColorTheme,readColorTheme} from '../lib/color-theme.mjs';

type ThemeWindow=Window&{__tongpinColorTheme?:string;tongpin?:{colorTheme?:(value:{theme:string})=>Promise<{theme:string}>}};
const useBeforePaint=typeof window==='undefined'?useEffect:useLayoutEffect;

export function useColorTheme(report:(message:string)=>void){
 const [theme,setTheme]=useState(defaultColorTheme),saving=useRef(Promise.resolve());
 useBeforePaint(()=>{
  const desktop=window as ThemeWindow;
  const restore=()=>setTheme(applyColorTheme(readColorTheme(desktop.__tongpinColorTheme)));
  const onStorage=(event:StorageEvent)=>{
   if(event.key!==colorThemeStorageKey)return;
   setTheme(applyColorTheme(event.newValue));
  };
  restore();
  window.addEventListener('tongpin-desktop-bridge-ready',restore);
  window.addEventListener('storage',onStorage);
  return()=>{
   window.removeEventListener('tongpin-desktop-bridge-ready',restore);
   window.removeEventListener('storage',onStorage);
  };
 },[]);
 function choose(value:string){
  if(!isColorTheme(value)||theme===value)return;
  const desktop=window as ThemeWindow;
  setTheme(applyColorTheme(value));
  desktop.__tongpinColorTheme=value;
  try{localStorage.setItem(colorThemeStorageKey,value)}catch{}
  const save=desktop.tongpin?.colorTheme;
  if(save)saving.current=saving.current.then(async()=>{await save({theme:value})}).catch(error=>report(error.message));
 }
 return {theme,choose};
}
