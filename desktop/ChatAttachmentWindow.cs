using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;

partial class TongpinWindow {
 static readonly Regex AttachmentId=new Regex(@"^[a-f0-9-]{36}$",RegexOptions.Compiled|RegexOptions.CultureInvariant);
 static readonly Regex ChannelDownload=new Regex(@"^/api/files/([a-f0-9-]{36})$",RegexOptions.Compiled|RegexOptions.CultureInvariant);
 sealed class AttachmentSource {
  public string Path{get;set;}
  public long Size{get;set;}
  public long Modified{get;set;}
 }
 Dictionary<string,AttachmentSource> attachmentSources=new Dictionary<string,AttachmentSource>();
 Dictionary<string,string> savedAttachments=new Dictionary<string,string>();
 Form pinnedAttachment;
 bool chooseDownloadInProgress,readingClipboardImage;
 string DownloadSettingsFile {get{return Path.Combine(data,"attachment-downloads.json");}}
 string SourceIndexFile {get{return Path.Combine(data,"attachment-sources.json");}}
 string DownloadIndexFile {get{return Path.Combine(data,"downloaded-attachments.json");}}
 string DefaultDownloadFolder {get{return Path.Combine(data,"Download");}}

 void AttachChatAttachments(CoreWebView2Environment environment){
  attachmentEnvironment=environment;
  var stagingFolder=Path.Combine(data,"viewer-temp");
  Task.Run(()=>AttachmentWindow.PruneStagedFiles(stagingFolder));
  try{savedAttachments=json.Deserialize<Dictionary<string,string>>(File.ReadAllText(DownloadIndexFile))??savedAttachments;}catch{}
  try{attachmentSources=json.Deserialize<Dictionary<string,AttachmentSource>>(File.ReadAllText(SourceIndexFile))??attachmentSources;}catch{}
  view.CoreWebView2.DownloadStarting+=ChatDownloadStarting;
  view.CoreWebView2.WebMessageReceived+=ChatAttachmentMessage;
  FormClosed+=(sender,args)=>CloseAttachmentViewers();
 }
 string AttachmentFromUri(string value){
  Uri url;
  if(!Uri.TryCreate(value,UriKind.Absolute,out url)||url.GetLeftPart(UriPartial.Authority)!=origin)return null;
  var channel=ChannelDownload.Match(url.AbsolutePath);
  if(channel.Success)return String.IsNullOrEmpty(url.Query)?channel.Groups[1].Value:null;
  if(url.AbsolutePath!="/desktop/friends/file")return null;
  foreach(var field in url.Query.TrimStart('?').Split('&'))if(field.StartsWith("id=",StringComparison.Ordinal)&&AttachmentId.IsMatch(field.Substring(3)))return field.Substring(3);
  return null;
 }
 string DownloadFolder(){
  try{
   var saved=json.Deserialize<Dictionary<string,string>>(File.ReadAllText(DownloadSettingsFile));
   string folder;
   if(saved!=null&&saved.TryGetValue("directory",out folder)&&Path.IsPathRooted(folder)&&Directory.Exists(folder))return folder;
  }catch{}
  return DefaultDownloadFolder;
 }
 void SaveAttachmentJson(string file,object value){
  var temporary=file+".tmp";
  try{File.WriteAllText(temporary,json.Serialize(value));if(File.Exists(file))File.Replace(temporary,file,null);else File.Move(temporary,file);}
  finally{try{File.Delete(temporary);}catch{}}
 }
 void AttachmentEvent(object value){
  if(IsDisposed||view==null||view.CoreWebView2==null||view.Source==null||view.Source.GetLeftPart(UriPartial.Authority)!=origin)return;
  try{view.CoreWebView2.PostWebMessageAsJson(json.Serialize(value));}catch(InvalidOperationException){}
 }
 void ChatDownloadStarting(object sender,CoreWebView2DownloadStartingEventArgs args){
  var id=AttachmentFromUri(args.DownloadOperation.Uri);
  if(id==null)return;
  SaveChatDownload(args,this,id,null);
 }
 void SaveChatDownload(CoreWebView2DownloadStartingEventArgs args,Form owner,string id,string editedName){
  var operation=args.DownloadOperation;
  Action<string> report=outcome=>{
   AttachmentEvent(new {type="tongpin-chat-download",outcome,id});
   var attachment=owner as AttachmentWindow;
   if(attachment!=null)attachment.ReportDownload(outcome,id);
  };
  var deferral=args.GetDeferral();args.Handled=true;
  if(chooseDownloadInProgress){args.Cancel=true;deferral.Complete();return;}
  chooseDownloadInProgress=true;
  BeginInvoke((Action)(()=>{
   try{
    var folder=DownloadFolder();
    Directory.CreateDirectory(folder);
    using(var dialog=new SaveFileDialog()){
     dialog.Title=NativeText.Tr("下载文件");dialog.InitialDirectory=folder;dialog.FileName=editedName??Path.GetFileName(args.ResultFilePath);
     dialog.Filter=NativeText.Tr("所有文件")+" (*.*)|*.*";dialog.OverwritePrompt=true;dialog.AddExtension=false;dialog.RestoreDirectory=true;
     if(owner.IsDisposed){args.Cancel=true;return;}
     if(!owner.Visible)owner.Show();
     owner.Activate();
     if(dialog.ShowDialog(owner)!=DialogResult.OK){args.Cancel=true;return;}
     var destination=dialog.FileName;
     args.ResultFilePath=destination;
     EventHandler<object> changed=null;
     changed=(a,b)=>{
      if(operation.State==CoreWebView2DownloadState.InProgress)return;
      operation.StateChanged-=changed;
      if(operation.State!=CoreWebView2DownloadState.Completed||!File.Exists(destination)){
       report("failed");return;
      }
      if(id!=null){
       savedAttachments.Remove(id);
       if(savedAttachments.Count>=600){using(var items=savedAttachments.Keys.GetEnumerator()){if(items.MoveNext())savedAttachments.Remove(items.Current);}}
       savedAttachments[id]=destination;
       try{SaveAttachmentJson(DownloadIndexFile,savedAttachments);}catch{}
      }
      RevealAttachment(destination);
      report("complete");
     };
     operation.StateChanged+=changed;
     report("started");
    }
   }catch{args.Cancel=true;report("failed");}
   finally{chooseDownloadInProgress=false;deferral.Complete();}
  }));
 }
 void RevealAttachment(string file){
  try{Process.Start(new ProcessStartInfo("explorer.exe","/select,\""+file+"\""){UseShellExecute=true});}catch{}
 }
 string OriginalAttachment(string id){
  AttachmentSource source;
  if(!attachmentSources.TryGetValue(id,out source)||source==null||String.IsNullOrEmpty(source.Path))return null;
  try{
   var file=new FileInfo(source.Path);
   if(file.Exists&&file.Length==source.Size&&file.LastWriteTimeUtc.Ticks==source.Modified)return file.FullName;
  }catch{}
  return null;
 }
 void AttachmentSourceStatus(string id){
  AttachmentEvent(new {type="tongpin-attachment-source",id,exists=OriginalAttachment(id)!=null});
 }
 void RememberAttachmentSource(CoreWebView2WebMessageReceivedEventArgs args,Dictionary<string,string> message,string id){
  try{
   if(args.AdditionalObjects.Count!=1)return;
   var original=args.AdditionalObjects[0] as CoreWebView2File;
   if(original==null||String.IsNullOrEmpty(original.Path)||!Path.IsPathRooted(original.Path))return;
   var file=new FileInfo(original.Path);
   string sizeText,modifiedText;long size,modified;
   if(!file.Exists||!message.TryGetValue("size",out sizeText)||!Int64.TryParse(sizeText,out size)
    ||size<0||size!=file.Length||!message.TryGetValue("modified",out modifiedText)||!Int64.TryParse(modifiedText,out modified))return;
   var milliseconds=(long)(file.LastWriteTimeUtc-new DateTime(1970,1,1,0,0,0,DateTimeKind.Utc)).TotalMilliseconds;
   if(Math.Abs((double)modified-milliseconds)>2000)return;
   attachmentSources[id]=new AttachmentSource{Path=file.FullName,Size=file.Length,Modified=file.LastWriteTimeUtc.Ticks};
   SaveAttachmentJson(SourceIndexFile,attachmentSources);
   AttachmentSourceStatus(id);
  }catch{}
 }
 async Task ReadAttachmentClipboard(string id){
  if(readingClipboardImage||!view.ContainsFocus)return;
  readingClipboardImage=true;
  try{
   byte[] png=null;
   var clipboard=Clipboard.GetDataObject();
   var direct=clipboard==null?null:clipboard.GetData("PNG",false);
   var stream=direct as MemoryStream;
   if(stream!=null&&stream.Length<=8*1024*1024)png=stream.ToArray();
   var bytes=direct as byte[];
   if(png==null&&bytes!=null&&bytes.Length<=8*1024*1024)png=bytes;
   if(png==null){
    Bitmap copy=null;
    using(var image=Clipboard.GetImage()){
     if(image!=null&&(long)image.Width*image.Height<=16000000)copy=new Bitmap(image);
    }
    if(copy!=null)png=await Task.Run(()=>{
     using(copy)using(var encoded=new MemoryStream()){
      copy.Save(encoded,System.Drawing.Imaging.ImageFormat.Png);
      return encoded.Length<=8*1024*1024?encoded.ToArray():null;
     }
    });
   }
   if(!IsDisposed&&view.ContainsFocus&&view.CoreWebView2!=null&&view.Source!=null&&view.Source.GetLeftPart(UriPartial.Authority)==origin){
    var serializer=new System.Web.Script.Serialization.JavaScriptSerializer{MaxJsonLength=12*1024*1024};
    view.CoreWebView2.PostWebMessageAsJson(serializer.Serialize(new{type="tongpin-attachment-clipboard",id,png=png==null?null:Convert.ToBase64String(png)}));
   }
  }catch{}
  finally{readingClipboardImage=false;}
 }
 void ChatAttachmentMessage(object sender,CoreWebView2WebMessageReceivedEventArgs args){
  Uri source;
  if(!Uri.TryCreate(args.Source,UriKind.Absolute,out source)||source.GetLeftPart(UriPartial.Authority)!=origin||source.AbsolutePath!="/")return;
  var raw=args.WebMessageAsJson;
  if(raw.Length>410000||!raw.StartsWith("{\"type\":\"tongpin-chat-attachment\"",StringComparison.Ordinal))return;
  Dictionary<string,string> message;
  try{message=json.Deserialize<Dictionary<string,string>>(raw);}catch{return;}
  string action;
  if(message==null||!message.TryGetValue("action",out action))return;
  if(action=="open"){string payload;if(message.TryGetValue("payload",out payload))BeginInvoke((Action)(()=>OpenAttachmentPreview(payload)));return;}
  if(action=="close-viewers"){CloseAttachmentViewers();return;}
  if(action=="pin"){
   string image;
   if(message.TryGetValue("image",out image))PinChatImage(image);
   return;
  }
  if(raw.Length>1024)return;
  if(action=="clipboard-image"){
   string id;if(message.TryGetValue("id",out id)&&AttachmentId.IsMatch(id)){var ignored=ReadAttachmentClipboard(id);}
   return;
  }
  if(action=="remember-source"||action=="source-status"||action=="reveal"){
   string id,file,own;
   if(!message.TryGetValue("id",out id)||!AttachmentId.IsMatch(id))return;
   if(action=="remember-source"){RememberAttachmentSource(args,message,id);return;}
   if(action=="source-status"){AttachmentSourceStatus(id);return;}
   var original=OriginalAttachment(id);
   if(original!=null)RevealAttachment(original);
   else if(savedAttachments.TryGetValue(id,out file)&&File.Exists(file))RevealAttachment(file);
   else AttachmentEvent(new {type="tongpin-chat-download",outcome=attachmentSources.ContainsKey(id)||message.TryGetValue("own",out own)&&own=="yes"?"source-missing":"not-found"});
   AttachmentSourceStatus(id);
   return;
  }
  if(action=="settings"||action=="choose-folder"||action=="default-folder")BeginInvoke((Action)(()=>{
   try{
    if(action=="choose-folder")using(var picker=new FolderBrowserDialog()){
     picker.Description=NativeText.Tr("选择下载文件夹");picker.SelectedPath=DownloadFolder();
     if(picker.ShowDialog(this)==DialogResult.OK)SaveAttachmentJson(DownloadSettingsFile,new {directory=picker.SelectedPath});
    }
    if(action=="default-folder")File.Delete(DownloadSettingsFile);
    var folder=DownloadFolder();
    AttachmentEvent(new {type="tongpin-chat-download-settings",path=folder,custom=folder!=DefaultDownloadFolder});
   }catch{AttachmentEvent(new {type="tongpin-chat-download-settings",error=NativeText.Tr("无法更改下载位置")});}
  }));
 }
 void PinChatImage(string value){
  if(value.Length>400000||!value.StartsWith("data:image/jpeg;base64,",StringComparison.Ordinal))return;
  try{
   Bitmap rendered;
   using(var input=new MemoryStream(Convert.FromBase64String(value.Substring(23))))
   using(var image=Image.FromStream(input,true,true)){
    if(image.Width>1600||image.Height>1600||image.RawFormat.Guid!=System.Drawing.Imaging.ImageFormat.Jpeg.Guid)return;
    rendered=new Bitmap(image);
   }
   if(pinnedAttachment!=null)pinnedAttachment.Close();
   var area=Screen.FromHandle(Handle).WorkingArea;
   var width=Math.Max(250,Math.Min(560,rendered.Width));
   var height=Math.Max(130,Math.Min(520,(int)Math.Round(width*rendered.Height/(double)rendered.Width)));
   var pin=new Form {Text=NativeText.Tr("声栖图片预览"),TopMost=true,ShowInTaskbar=false,FormBorderStyle=FormBorderStyle.SizableToolWindow,
    BackColor=Color.FromArgb(18,27,22),StartPosition=FormStartPosition.Manual,Location=new Point(area.Right-width-36,area.Top+42),ClientSize=new Size(width,height),MinimumSize=new Size(160,125),KeyPreview=true};
   pinnedAttachment=pin;
   pin.Controls.Add(new PictureBox {Dock=DockStyle.Fill,SizeMode=PictureBoxSizeMode.Zoom,Image=rendered});
   pin.KeyDown+=(s,e)=>{if(e.KeyCode==Keys.Escape)pin.Close();};
   pin.FormClosed+=(s,e)=>{rendered.Dispose();if(pinnedAttachment==pin)pinnedAttachment=null;};
   pin.Show();
  }catch{AttachmentEvent(new {type="tongpin-chat-download",outcome="pin-failed"});}
 }
}
