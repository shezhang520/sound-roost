import path from'node:path';import{mkdirSync,existsSync,readFileSync,writeFileSync,lstatSync,readdirSync}from'node:fs';import{randomUUID}from'node:crypto';
import{atomicJSON}from'../desktop/storage-location.mjs';
export class LinuxLocation{
 constructor(root){this.root=path.join(root,'pindao');this.base=root;mkdirSync(this.root,{recursive:true,mode:0o700});if(lstatSync(this.root).isSymbolicLink())throw Error('频道资料目录不能是链接');const marker=path.join(this.root,'.tongpin-storage.json');if(!existsSync(marker)&&readdirSync(this.root).length)throw Error('pindao 已有未知资料，请使用完整同频资料目录');if(!existsSync(marker))atomicJSON(marker,{owner:'linux:'+randomUUID(),version:1});this.dbFile=path.join(this.root,'index.sqlite')}
 info(){return{root:this.root,base:this.base,restartRequired:false}}
 configure(){throw Error('请在服务资料迁移中同时迁移 mainserver、pindao、plugins 三个目录')}
}
