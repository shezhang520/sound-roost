'use client';
import {tr as lt,getLanguage as uiLocale} from "../../lib/language.mjs";

import {useEffect,useState} from 'react';
import {getLanguage,initializeLanguage,setLanguage,subscribeLanguage,tr} from '../../lib/language.mjs';
export function useLanguage(){const[language,update]=useState('zh-CN');useEffect(()=>{const off=subscribeLanguage(()=>update(getLanguage()));initializeLanguage();update(getLanguage());return off},[]);return language}
export function LanguageSettings({onError}:{onError:(message:string)=>void}){const language=useLanguage(),[busy,setBusy]=useState(false);return <section className="language-settings"><label>{lt("软件语言")}<select aria-label={lt("软件语言")} value={language} disabled={busy} onChange={async e=>{setBusy(true);try{await setLanguage(e.target.value)}catch(error){onError((error as Error).message)}finally{setBusy(false)}}}><option value="zh-CN">{lt("简体中文")}</option><option value="en">English</option><option value="ja">{lt("日本語")}</option></select></label><small>{lt("立即应用并记住选择，无需重启。")}</small></section>}
