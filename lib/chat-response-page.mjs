const encoder=new TextEncoder();
const pageBytes=1500000;

// The row limit alone cannot bound a page with repeated avatars and attachments.
// Keep a contiguous page so the existing event and history cursors remain valid.
export function chatResponsePage(rows){
 const page=[];
 let bytes=0;
 for(const row of rows){
  const size=encoder.encode(JSON.stringify(row)).byteLength+1;
  if(page.length&&bytes+size>pageBytes)break;
  page.push(row);
  bytes+=size;
 }
 return page;
}
