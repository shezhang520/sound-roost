import {gunzip,brotliDecompress,inflate} from 'node:zlib';
import {promisify} from 'node:util';
const decompress={gzip:promisify(gunzip),br:promisify(brotliDecompress),deflate:promisify(inflate)};
export const PLUGIN_RESPONSE_LIMIT=8*1024*1024;
export async function readPluginBytes(response){let size=0;const chunks=[];for await(const c of response){size+=c.length;if(size>PLUGIN_RESPONSE_LIMIT){response.destroy();throw Error('插件网络响应超过8MB')}chunks.push(c)}const data=Buffer.concat(chunks),decode=decompress[response.headers['content-encoding']];if(!decode)return data;try{return await decode(data,{maxOutputLength:PLUGIN_RESPONSE_LIMIT})}catch(e){if(e.code==='ERR_BUFFER_TOO_LARGE')throw Error('插件网络响应解压后超过8MB');throw Error('插件网络响应解压失败')}}

export async function readPluginResponse(response){return (await readPluginBytes(response)).toString('utf8')}
