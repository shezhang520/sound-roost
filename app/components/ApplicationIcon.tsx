'use client';
import {tr as lt,getLanguage as uiLocale} from "../../lib/language.mjs";

import {useState} from 'react';import {AppWindow} from 'lucide-react';
export function ApplicationIcon({source}:{source:{icon?:string,name?:string}}){const[failed,setFailed]=useState(false);return source.icon?.startsWith('data:image/png;base64,')&&!failed?<img className="application-icon" src={source.icon} alt="" onError={()=>setFailed(true)}/>:<span className="application-icon fallback" aria-hidden="true"><AppWindow size={20}/></span>}
