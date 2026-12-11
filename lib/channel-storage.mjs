export const MiB=1024*1024;
export const GiB=1024*MiB;
export const DEFAULT_FILE_QUOTA=2*GiB;
export const MAX_FILE_QUOTA=2048*GiB;

export function requireFileQuota(bytes) {
 if(!Number.isSafeInteger(bytes)||bytes<MiB||bytes>MAX_FILE_QUOTA)
  throw Object.assign(Error('群文件容量须在 1 MB 到 2048 GB 之间'),{status:400});
 return bytes;
}

export function fileQuotaFromForm(value,unit){
 const amount=Number(value);
 return requireFileQuota(amount*(unit==='GB'?GiB:MiB));
}

export const DEFAULT_UPLOAD_KBPS=512;
export function requireUploadRate(value){
 if(!Number.isInteger(value)||value<64||value>102400)
  throw Object.assign(Error('成员上传限速须在 64 到 102400 KB/s 之间'),{status:400});
 return value;
}
