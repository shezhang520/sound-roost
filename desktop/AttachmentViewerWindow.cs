using System;
using System.Collections.Generic;
using System.Collections.Specialized;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

partial class TongpinWindow {
 const string AttachmentPage="/attachment-window.html";
 const string AttachmentRoute="/desktop/attachment-viewer/";
 static readonly Regex ViewerKey=new Regex(@"^[A-Za-z0-9_-]{32}$",RegexOptions.Compiled);
 readonly Dictionary<bool,AttachmentWindow> attachmentWindows=new Dictionary<bool,AttachmentWindow>();
 CoreWebView2Environment attachmentEnvironment;

 class ViewerItem {
  public string id {get;set;}
  public string name {get;set;}
  public string url {get;set;}
  public bool image {get;set;}
 }
 class ViewerOpen {
  public string selected {get;set;}
  public ViewerItem[] items {get;set;}
 }

 void OpenAttachmentPreview(string payload){
  try{
   if(payload.Length>113000||attachmentEnvironment==null)return;
   var request=json.Deserialize<ViewerOpen>(payload);
   if(request==null||request.items==null||request.items.Length<1||request.items.Length>80)return;
   ViewerItem active=null;
   var seen=new HashSet<string>();
   foreach(var item in request.items){
    if(item==null||item.id==null||!AttachmentId.IsMatch(item.id)||!seen.Add(item.id)
        ||String.IsNullOrWhiteSpace(item.name)||item.name.Length>480||String.IsNullOrEmpty(item.url)
        ||!(item.url.StartsWith("/api/files/",StringComparison.Ordinal)||item.url.StartsWith("/desktop/friends/file?",StringComparison.Ordinal))
        ||AttachmentFromUri(origin+item.url)!=item.id)return;
    if(item.id==request.selected)active=item;
   }
   if(active==null)return;
   foreach(var item in request.items)if(item.image!=active.image)return;
   AttachmentWindow window;
   if(!attachmentWindows.TryGetValue(active.image,out window)){
    window=new AttachmentWindow(this,active.image);
    attachmentWindows[active.image]=window;
    window.FormClosed+=(s,e)=>attachmentWindows.Remove(active.image);
   }
   window.Open(request);
  }catch{AttachmentEvent(new{type="tongpin-chat-download",outcome="viewer-failed"});}
 }

 void CloseAttachmentViewers(){
  foreach(var window in new List<AttachmentWindow>(attachmentWindows.Values))window.Close();
  if(pinnedAttachment!=null)pinnedAttachment.Close();
 }

 HttpWebRequest AttachmentRequest(string route,string method){
  var request=(HttpWebRequest)WebRequest.Create(origin+route);
  request.Method=method;request.Proxy=null;request.AllowAutoRedirect=false;
  return request;
 }

 async Task<Dictionary<string,string>> AttachmentGrant(string pathName,object dataValue,CancellationToken signal){
  var request=AttachmentRequest(AttachmentRoute+pathName,"POST");
  request.Headers["X-Tongpin-Token"]=token;
  request.ContentType="application/json";
  var bytes=Encoding.UTF8.GetBytes(json.Serialize(dataValue));
  request.ContentLength=bytes.Length;
  using(signal.Register(()=>request.Abort())){
   using(var outgoing=await request.GetRequestStreamAsync())await outgoing.WriteAsync(bytes,0,bytes.Length,signal);
   using(var reply=await request.GetResponseAsync())
   using(var reader=new StreamReader(reply.GetResponseStream()))return json.Deserialize<Dictionary<string,string>>(await reader.ReadToEndAsync());
  }
 }

 sealed class AttachmentWindow : Form {
  [DllImport("dwmapi.dll",EntryPoint="DwmSetWindowAttribute")]static extern int SetDwmAttribute(IntPtr handle,int field,ref int value,int size);
  [DllImport("user32.dll")]static extern bool IsWindowVisible(IntPtr handle);
  static readonly Regex VideoExtension=new Regex(@"^\.(?:mp4|m4v|mov|webm|mkv|avi|flv|ts|m2ts|mts|mpg|mpeg|vob|wmv|asf|ogv|3gp)$",RegexOptions.IgnoreCase|RegexOptions.Compiled);
  readonly TongpinWindow parent;
  readonly WebView2 content;
  readonly string caption;
  readonly CancellationTokenSource lifetime=new CancellationTokenSource();
  ViewerOpen current;
  string key,editBlob,editName;
  bool ready,busy,fullscreen,normalTopMost;
  Rectangle normalBounds;
  FormWindowState normalState;

  public AttachmentWindow(TongpinWindow parent,bool image){
   this.parent=parent;
   caption=NativeText.Tr(image?"声栖图片查看器":"声栖视频播放器");
   Text=caption;
   ShowInTaskbar=true;Icon=parent.Icon;
   BackColor=Color.FromArgb(15,23,19);
   StartPosition=FormStartPosition.Manual;
   AutoScaleDimensions=new SizeF(96,96);AutoScaleMode=AutoScaleMode.Dpi;
   MinimumSize=new Size(480,390);
   var area=Screen.FromHandle(parent.Handle).WorkingArea;
   int width=Math.Min(image?940:1130,area.Width-32),height=Math.Min(image?700:740,area.Height-32);
   Bounds=new Rectangle(area.Left+(area.Width-width)/2,area.Top+(area.Height-height)/2,width,height);
   content=new WebView2{Dock=DockStyle.Fill,DefaultBackgroundColor=BackColor};
   Controls.Add(content);
   Shown+=async(s,e)=>await LoadWebView();
   FormClosed+=(s,e)=>{
    lifetime.Cancel();
    Release(key);
    content.Dispose();
   };
  }

  protected override void OnHandleCreated(EventArgs e){
   base.OnHandleCreated(e);
   AttachmentTaskbar.Group(Handle);
   try{int dark=1;if(SetDwmAttribute(Handle,20,ref dark,4)!=0)SetDwmAttribute(Handle,19,ref dark,4);}catch{}
  }

  async Task LoadWebView(){
   try{
    await content.EnsureCoreWebView2Async(parent.attachmentEnvironment);
    if(IsDisposed)return;
    var core=content.CoreWebView2;
    core.Settings.AreHostObjectsAllowed=false;
    core.Settings.IsWebMessageEnabled=true;
    core.Settings.AreDefaultContextMenusEnabled=false;
    core.Settings.AreDevToolsEnabled=false;
    core.Settings.IsStatusBarEnabled=false;
    core.Settings.IsZoomControlEnabled=false;
    core.Settings.IsGeneralAutofillEnabled=false;
    core.Settings.IsPasswordAutosaveEnabled=false;
    core.NavigationStarting+=(s,e)=>{e.Cancel=e.Uri!=parent.origin+AttachmentPage;};
    core.NavigationCompleted+=(s,e)=>{if(!e.IsSuccess&&!IsDisposed)ShowFailure();};
    core.NewWindowRequested+=(s,e)=>{e.Handled=true;};
    core.PermissionRequested+=(s,e)=>{e.State=CoreWebView2PermissionState.Deny;};
    core.DownloadStarting+=Download;
    core.WebMessageReceived+=Message;
    core.ContainsFullScreenElementChanged+=(s,e)=>Fullscreen(core.ContainsFullScreenElement);
    core.ProcessFailed+=(s,e)=>{if(!IsDisposed&&e.ProcessFailedKind==CoreWebView2ProcessFailedKind.RenderProcessExited)ShowFailure();};
    core.Navigate(parent.origin+AttachmentPage);
   }catch{if(!IsDisposed)ShowFailure();}
  }

  void ShowFailure(){
   MessageBox.Show(this,NativeText.Tr("无法打开附件预览，请从聊天中重试。"),caption,MessageBoxButtons.OK,MessageBoxIcon.Information);
   Close();
  }

  public async void Open(ViewerOpen request){
   current=request;
   if(WindowState==FormWindowState.Minimized)WindowState=FormWindowState.Normal;
   if(!Visible)Show();
   if(!IsWindowVisible(Handle))ShowWindow(Handle,5);
   Activate();
   editBlob=null;editName=null;
   Release(key);key=null;
   Post(new{type="loading"});
   try{
    Dictionary<string,string> grant;
    using(var deadline=CancellationTokenSource.CreateLinkedTokenSource(lifetime.Token)){
     deadline.CancelAfter(18000);
     grant=await parent.AttachmentGrant("open",request,deadline.Token);
    }
    string newKey;
    if(!grant.TryGetValue("key",out newKey)||!ViewerKey.IsMatch(newKey))throw new ArgumentException();
    if(IsDisposed||current!=request){Release(newKey);return;}
    key=newKey;SendFile();
   }catch{if(!IsDisposed&&current==request){current=null;Post(new{type="unavailable"});}}
  }

  async void Release(string previous){
   if(previous==null)return;
   using(var deadline=new CancellationTokenSource(4000))
    try{await parent.AttachmentGrant("close",new{key=previous},deadline.Token);}catch{}
  }

  string Route(string id){return AttachmentRoute+key+"/"+id+"/";}
  ViewerItem Find(string id){return key==null||current==null?null:Array.Find(current.items,item=>item.id==id);}
  void SendFile(){
   if(!ready)return;
   if(current==null){Post(new{type="unavailable"});return;}
   if(key==null){Post(new{type="loading"});return;}
   var result=new List<object>();
   foreach(var item in current.items){
    string route=Route(item.id),video=item.url.StartsWith("/api/files/",StringComparison.Ordinal)?"index.m3u8":"video";
    result.Add(new{id=item.id,name=item.name,image=item.image,url=route+"original",preview=route+"preview/"+(item.image?"image":video),thumb=route+"preview/thumb",actions=route,available=true});
   }
   SetTitle(Find(current.selected));
   Post(new {type="attachment",items=result,selected=current.selected});
  }

  void SetTitle(ViewerItem item){Text=item==null?caption:caption+" · "+item.name.Replace("\r"," ").Replace("\n"," ");}
  void Post(object message){
   if(!ready||IsDisposed||!IsHandleCreated)return;
   try{content.CoreWebView2.PostWebMessageAsJson(json.Serialize(message));}catch(InvalidOperationException){}
  }
  public void ReportDownload(string outcome,string id){Post(new{type="download-status",outcome,original=id!=null});}

  void Message(object sender,CoreWebView2WebMessageReceivedEventArgs e){
   if(e.Source!=parent.origin+AttachmentPage||e.WebMessageAsJson.Length>1200)return;
   Dictionary<string,string> values;
   try{values=json.Deserialize<Dictionary<string,string>>(e.WebMessageAsJson);}catch{return;}
   string action,id;
   if(values==null||!values.TryGetValue("action",out action))return;
   if(action=="ready"){ready=true;SendFile();return;}
   if(action=="close"){BeginInvoke((Action)Close);return;}
   if(action=="pin"){TopMost=!TopMost;Post(new{type="pin",enabled=TopMost});return;}
   if(!values.TryGetValue("id",out id))return;
   var item=Find(id);
   if(item==null)return;
   if(action=="selected"){SetTitle(item);return;}
   if(action=="system"||action=="copy-file")Stage(item,action=="copy-file");
   if(action=="save-edit"&&item.image){
    string value;
    if(!values.TryGetValue("url",out value)||!value.StartsWith("blob:"+parent.origin+"/",StringComparison.Ordinal)||
       !AttachmentId.IsMatch(value.Substring(("blob:"+parent.origin+"/").Length)))return;
    editBlob=value;editName=SafeFileName(NameWithoutExtension(item.name),"图片")+"-edit.png";
    Post(new{type="save-edit",url=value,name=editName});
   }
  }

  void Download(object sender,CoreWebView2DownloadStartingEventArgs e){
   var url=e.DownloadOperation.Uri;
   if(editBlob!=null&&url==editBlob){
    var name=editName;editBlob=null;editName=null;
    parent.SaveChatDownload(e,this,null,name);
    return;
   }
   if(key!=null&&current!=null)foreach(var item in current.items)
    if(url==parent.origin+Route(item.id)+"original"){parent.SaveChatDownload(e,this,item.id,null);return;}
   e.Cancel=true;e.Handled=true;
  }

  void Fullscreen(bool enable){
   if(fullscreen==enable||IsDisposed)return;
   fullscreen=enable;
   if(enable){
    var area=Screen.FromHandle(Handle).Bounds;
    normalState=WindowState;normalBounds=normalState==FormWindowState.Normal?Bounds:RestoreBounds;
    WindowState=FormWindowState.Normal;
    normalTopMost=TopMost;
    FormBorderStyle=FormBorderStyle.None;Bounds=area;TopMost=true;
   }else{
    TopMost=normalTopMost;
    FormBorderStyle=FormBorderStyle.Sizable;Bounds=normalBounds;WindowState=normalState;
   }
  }

  static string SafeFileName(string value,string fallback){
   var name=new StringBuilder();
   foreach(char c in value??""){
    if(name.Length>=110)break;
    name.Append(c<32||Array.IndexOf(Path.GetInvalidFileNameChars(),c)>=0?'_':c);
   }
   string safe=name.ToString().Trim(' ','.');
   if(safe.Length==0)return fallback;
   if(Regex.IsMatch(safe,@"^(?:CON|PRN|AUX|NUL|COM[0-9¹²³]|LPT[0-9¹²³])(?:\.|$)",RegexOptions.IgnoreCase))safe="_"+safe;
   return safe;
  }

  static string NameWithoutExtension(string value){
   int dot=value.LastIndexOf('.');
   return dot>0?value.Substring(0,dot):value;
  }

  async void Stage(ViewerItem item,bool copy){
   if(busy||copy&&item.image)return;
   int dot=item.name.LastIndexOf('.');
   string extension=item.image?".jpg":dot<0?"":item.name.Substring(dot);
   if(!item.image&&!VideoExtension.IsMatch(extension)){
    Post(new{type="notice",text="系统播放器不支持此附件类型。"});return;
   }
   string route=Route(item.id);
   busy=true;
   Post(new{type="native-busy",enabled=true});
   string directory=null,destination=null;
   bool keep=false;
   try{
    var root=Path.Combine(parent.data,"viewer-temp");
    Directory.CreateDirectory(root);
    if((File.GetAttributes(root)&FileAttributes.ReparsePoint)!=0)throw new IOException();
    directory=Path.Combine(root,Guid.NewGuid().ToString("N"));Directory.CreateDirectory(directory);
    destination=Path.Combine(directory,SafeFileName(NameWithoutExtension(item.name),"attachment")+extension.ToLowerInvariant());
    if(item.image){
     bool thumb=false;
     try{await StageFile(route+"preview/image",destination,true);}
     catch(WebException){if(lifetime.IsCancellationRequested)throw;thumb=true;}
     if(thumb)await StageFile(route+"preview/thumb",destination,true);
    }else await StageFile(route+"original",destination,false);
    if(IsDisposed||key==null||Route(item.id)!=route)return;
    if(copy){
     var files=new StringCollection();files.Add(destination);Clipboard.SetFileDropList(files);
     Post(new{type="notice",text="视频已复制到剪贴板。"});
    }else Process.Start(new ProcessStartInfo(destination){UseShellExecute=true});
    keep=true;
    // The system player or clipboard may still be using older copies.
    PruneStagedFiles(root);
   }catch{if(!IsDisposed)Post(new{type="notice",text="系统操作失败，请重试或另存为。"});}
   finally{
    if(!keep&&directory!=null)try{if(destination!=null)File.Delete(destination);Directory.Delete(directory);}catch{}
    busy=false;
    Post(new{type="native-busy",enabled=false});
   }
  }

  async Task StageFile(string route,string destination,bool image){
   var request=parent.AttachmentRequest(route,"GET");
   using(var time=CancellationTokenSource.CreateLinkedTokenSource(lifetime.Token)){
    time.CancelAfter(TimeSpan.FromMinutes(image?1:40));
    using(time.Token.Register(()=>request.Abort()))
    using(var reply=(HttpWebResponse)await request.GetResponseAsync())
    using(var stream=reply.GetResponseStream()){
     if(reply.StatusCode!=HttpStatusCode.OK||reply.ContentLength<=0||
        image&&(reply.ContentType!="image/jpeg"||reply.ContentLength>250000))throw new IOException();
     var drive=Path.GetPathRoot(destination);
     if(new DriveInfo(drive).AvailableFreeSpace<reply.ContentLength)throw new IOException();
     using(var output=new FileStream(destination,FileMode.CreateNew,FileAccess.Write,FileShare.None,65536,true)){
      var bytes=new byte[65536];
      long size=0;
      while(size<reply.ContentLength){
       int count=await stream.ReadAsync(bytes,0,(int)Math.Min(bytes.Length,reply.ContentLength-size),time.Token);
       if(count<=0)throw new IOException();
       await output.WriteAsync(bytes,0,count,time.Token);
       size+=count;
      }
      if((await stream.ReadAsync(bytes,0,1,time.Token))!=0)throw new IOException();
     }
    }
   }
  }

  public static void PruneStagedFiles(string root){
   try{
    if(!Directory.Exists(root)||(File.GetAttributes(root)&FileAttributes.ReparsePoint)!=0)return;
    foreach(var directory in Directory.EnumerateDirectories(root)){
     Guid id;
     if(!Guid.TryParseExact(Path.GetFileName(directory),"N",out id)||Directory.GetLastWriteTimeUtc(directory)>DateTime.UtcNow.AddDays(-1)
        ||(File.GetAttributes(directory)&FileAttributes.ReparsePoint)!=0)continue;
     foreach(var file in Directory.EnumerateFiles(directory))try{
      if((File.GetAttributes(file)&FileAttributes.ReparsePoint)==0)File.Delete(file);
     }catch{}
     try{Directory.Delete(directory);}catch{}
    }
   }catch{}
  }
 }
}
