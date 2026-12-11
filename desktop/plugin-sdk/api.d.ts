/** Tongpin 1.0 API v1. Editor reference; executable code belongs in main.js.
 * Copyright (C) 2026 shezhang520. GPL-3.0-only. No warranty. */
type PluginAccess='view'|'request'|'control'|'configure';
interface PanelAction {contextId:string;action:string;payload:any;actor:{id:string;name:string;access:PluginAccess};room:{id:string}}
type PluginFile = {name:string;url:string;data?:never}|{name:string;data:string;url?:never};
interface SentFile {id:string;name:string;size:number;image:boolean}
interface FileApi {send(file:PluginFile):Promise<SentFile>;sendImage(file:PluginFile):Promise<SentFile>}
interface TongpinTrack {title:string;url:string;source?:string;headers?:Record<string,string>;data?:unknown}
interface TongpinMessage {id:number;text:string;user:{id:string;name:string;role:string};room:{id:string}}
declare const tongpin: Readonly<{
 version:'tongpin-plugin-api-v1';
 on(event:'message',handler:(event:TongpinMessage)=>unknown|Promise<unknown>):void;
 on(event:'panelAction',handler:(event:PanelAction)=>unknown|Promise<unknown>):void;
 on(event:'start'|'trackEnd'|'resolveAudio'|'settingsAction',handler:(event:any)=>unknown|Promise<unknown>):void;
 settings:{get():Promise<Record<string,string|boolean>>;save(values:Record<string,string|boolean>,contextId:string):Promise<{ok:boolean}>;publish(view:{status?:string;qrText?:string}):Promise<{ok:boolean}>};
 services:{bind(name:string):Promise<{connected:boolean}>;command(name:string,messageId:string|number):Promise<{ok:boolean}>;status(name:string):Promise<Record<string,unknown>>};
 connector:{request(operation:string,payload:unknown,contextId:string):Promise<any>};
 debug:{log(text:string):Promise<{enabled:boolean}>};
 files:FileApi;
 context():Promise<{api:string;room:{id:string;name:string};plugin:Record<string,unknown>}>;
 assets:{read(name:string):Promise<string>};
 chat:{send(text:string):Promise<{ok:boolean;muted?:boolean}>;sendFile(file:PluginFile):Promise<SentFile>;sendImage(file:PluginFile):Promise<SentFile>};
 storage:{get(key:string):Promise<any>;set(key:string,value:unknown):Promise<{ok:boolean}>};
 net:{request(options:{url:string;method?:'GET'|'POST';headers?:Record<string,string>;body?:string}):Promise<{status:number;url:string;text:string;headers:{'content-type':string;'set-cookie':string[]}}>};
 audio:{enqueue(track:TongpinTrack):Promise<{title:string;queued:number}>;stop():Promise<{ok:boolean}>;skip():Promise<{ok:boolean}>;queue():Promise<{current:TongpinTrack|null;queue:TongpinTrack[];playing:boolean}>};
}>;
/** Only inside the plugin-owned HTML page. */
declare const tongpinPanel:Readonly<{invoke(action:string,payload?:unknown):Promise<any>}>;
