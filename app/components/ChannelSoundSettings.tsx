'use client';
import {useState} from 'react';
import {tr as lt} from '../../lib/language.mjs';

export function ChannelSoundSettings({enabled,onChange,onError}:{enabled:boolean,onChange:(value:boolean)=>Promise<void>,onError:(s:string)=>void}){
 const[busy,setBusy]=useState(false);
 async function change(value:boolean){setBusy(true);try{await onChange(value)}catch(error){onError((error as Error).message)}finally{setBusy(false)}}
 return <section className="channel-sound-settings"><h3>{lt('频道提示音')}</h3><label className="check-label"><input type="checkbox" checked={enabled} disabled={busy} onChange={e=>void change(e.target.checked)}/>{lt('成员进入和离开频道时播放提示音')}</label><p>{lt('房主和管理员统一设置，自动保存并同步给频道成员。提示音跟随各自的接收音量和输出设备，关闭房间声音时静音。')}</p></section>
}
