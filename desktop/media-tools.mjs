import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';

export class MediaTools {
  async cached() {
    if (this.checkedAt && Date.now()-this.checkedAt < 30000) return this.binary;
    this.probe ??= this.check().then(binary => {
      this.checkedAt=Date.now();
      this.binary=binary;
      return binary;
    }).finally(() => { this.probe=null; });
    return this.probe;
  }

  async check() {
    const name=process.platform==='win32'?'ffmpeg.exe':'ffmpeg';
    const search=(process.env.PATH||'').split(path.delimiter).map(directory=>directory.replace(/^"|"$/g,''));
    for(const directory of search.filter(directory=>path.isAbsolute(directory))){
      const binary=path.join(directory,name);
      if(!(await fs.stat(binary).catch(()=>null))?.isFile())continue;
      const valid=await new Promise(resolve=>execFile(binary,['-version'],{
        encoding:'utf8',timeout:3000,maxBuffer:128*1024,windowsHide:true,
      },(error,output)=>resolve(!error&&/^ffmpeg version\b/.test(output||''))));
      if(valid)return binary;
    }
    return null;
  }

  async get() {
    const binary=await this.cached();
    if (!binary) throw Error('当前系统未找到 FFmpeg。请安装并加入 PATH 后重试。');
    return binary;
  }
}
