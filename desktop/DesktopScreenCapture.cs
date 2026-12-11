using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;

partial class TongpinWindow {
 [StructLayout(LayoutKind.Sequential)] struct CaptureRect {public int Left,Top,Right,Bottom;}
 delegate bool CaptureWindowVisitor(IntPtr window,IntPtr state);
 [DllImport("user32.dll",EntryPoint="EnumWindows")] static extern bool CaptureEnumWindows(CaptureWindowVisitor visit,IntPtr state);
 [DllImport("user32.dll",EntryPoint="IsWindow")] static extern bool CaptureIsWindow(IntPtr window);
 [DllImport("user32.dll",EntryPoint="IsWindowVisible")] static extern bool CaptureVisible(IntPtr window);
 [DllImport("user32.dll",EntryPoint="IsIconic")] static extern bool CaptureIconic(IntPtr window);
 [DllImport("user32.dll",EntryPoint="GetWindowThreadProcessId")] static extern uint CaptureThread(IntPtr window,out uint pid);
 [DllImport("user32.dll",EntryPoint="GetWindowTextW",CharSet=CharSet.Unicode)] static extern int CaptureTitle(IntPtr window,StringBuilder text,int size);
 [DllImport("user32.dll",EntryPoint="GetWindowRect")] static extern bool CaptureBounds(IntPtr window,out CaptureRect rect);
 static string CaptureField(Dictionary<string,object> data,string name) {
  object value;
  return data.TryGetValue(name,out value)?Convert.ToString(value,CultureInfo.InvariantCulture)??"":"";
 }

 sealed class ScreenChoice {
  public readonly string Id=Guid.NewGuid().ToString("D");
  public string Title,Application,Program,Icon,Device;
  public IntPtr Handle;
  public uint Process;
  public long Started;
  public bool DetailsLoaded;
  public Rectangle Bounds;
  public bool Monitor {get{return Device!=null;}}
  public string Label {get{return Monitor?Title:"window:"+Handle.ToInt64().ToString(CultureInfo.InvariantCulture)+":0";}}
  public object Description {get{return new {id=Id,title=Title,application=Application,program=Program,icon=Icon,surface=Monitor?"monitor":"window",width=Bounds.Width,height=Bounds.Height,minimized=!Monitor&&CaptureIconic(Handle)};}}
 }

 sealed class ScreenStream : IDisposable {
  readonly TongpinWindow owner;
  readonly object gate=new object();
  readonly CoreWebView2SharedBuffer buffer;
  readonly IntPtr shared;
  readonly int maximum;
  int limit;
  readonly Stopwatch clock=Stopwatch.StartNew();
  DesktopScreenFrames capture;
  int pending;
  volatile bool disposed;
  public readonly string Id;
  public readonly ScreenChoice Choice;
  public ScreenStream(TongpinWindow owner,string id,int height,bool adaptive,ScreenChoice choice,int frameRate=30) {
   this.owner=owner;Id=id;limit=height;maximum=adaptive?2160:height;Choice=choice;
   buffer=owner.view.CoreWebView2.Environment.CreateSharedBuffer((ulong)maximum*(ulong)maximum*8);
   try {
    shared=buffer.Buffer;
    capture=new DesktopScreenFrames(choice.Handle,choice.Monitor,frameRate,()=>ScreenChoiceAlive(choice,true),()=>!disposed&&(choice.Monitor||!CaptureIconic(choice.Handle))&&Volatile.Read(ref pending)==0,CopyFrame,
     error=>owner.QueueScreenMessage(()=>owner.EndScreenStream(this,true,error)));
    owner.view.CoreWebView2.PostSharedBufferToScript(buffer,CoreWebView2SharedBufferAccess.ReadOnly,
     json.Serialize(new {type="tongpin-screen-buffer",id}));
   } catch {Dispose();throw;}
  }
  public void Start(){capture.Start();}
  public void SetQuality(int height){if(height<=maximum)Volatile.Write(ref limit,height);}
  public void SetFrameRate(int value){if(capture!=null)capture.SetFrameRate(value);}
  public void Consumed(){Volatile.Write(ref pending,0);}

  unsafe void CopyFrame(IntPtr data,int stride,int width,int height) {
   if(Interlocked.Exchange(ref pending,1)!=0)return;
   var target=Volatile.Read(ref limit);
   var scale=Math.Min(1,Math.Min(target/(double)height,2.0*target/width));
   int w=Math.Max(1,(int)(width*scale)),h=Math.Max(1,(int)(height*scale));
   lock(gate){
    if(disposed)return;
    var destination=(byte*)shared.ToPointer();
    var pixels=(byte*)data.ToPointer();
    for(int y=0;y<h;y++){
     var row=pixels+(y*height/h)*stride;
     var output=destination+y*w*4;
     if(w==width)Buffer.MemoryCopy(row,output,w*4,w*4);
     else {
      double step=width/(double)w;
      for(int x=0;x<w;x++)((uint*)output)[x]=((uint*)row)[(int)(x*step)];
     }
    }
   }
   long timestamp=clock.ElapsedTicks*1000000/Stopwatch.Frequency;
   owner.QueueScreenMessage(()=>{
    if(owner.screenStream==this)owner.SendScreenMessage(new {type="tongpin-screen-frame",id=Id,width=w,height=h,timestamp});
   });
  }

  public void Dispose() {
   lock(gate){
    if(disposed)return;
    disposed=true;
    buffer.Dispose();
   }
   if(capture!=null){capture.Dispose();capture=null;}
  }
 }

 readonly SemaphoreSlim screenPreviews=new SemaphoreSlim(2);
 readonly Dictionary<string,ScreenChoice> screenChoices=new Dictionary<string,ScreenChoice>();
 string screenPicker;
 ScreenStream screenStream;
 bool screenStarting;
 [StructLayout(LayoutKind.Sequential)] struct CapturePoint {public int X,Y;}
 [StructLayout(LayoutKind.Sequential)] struct CapturePlacement {public int Length,Flags,Show;public CapturePoint Min,Max;public CaptureRect Normal;}
 [DllImport("user32.dll")] static extern bool GetWindowPlacement(IntPtr window,ref CapturePlacement placement);
 [DllImport("user32.dll")] static extern bool ShowWindowAsync(IntPtr window,int command);
 [DllImport("user32.dll",EntryPoint="MonitorFromPoint")] static extern IntPtr CaptureMonitorFromPoint(CapturePoint point,uint options);
 [DllImport("user32.dll")] static extern bool PrintWindow(IntPtr window,IntPtr destination,uint flags);
 [DllImport("user32.dll")] static extern bool IsHungAppWindow(IntPtr window);
 [DllImport("user32.dll",EntryPoint="GetWindowLongW")] static extern int CaptureWindowStyle(IntPtr window,int index);
 [DllImport("user32.dll",EntryPoint="GetWindow")] static extern IntPtr CaptureOwner(IntPtr window,uint command);
 [DllImport("dwmapi.dll",EntryPoint="DwmGetWindowAttribute")] static extern int CaptureCloaked(IntPtr window,int attribute,out int value,int size);
 [DllImport("user32.dll")] static extern bool GetWindowDisplayAffinity(IntPtr window,out uint affinity);

 void AttachScreenCapture() {
  view.CoreWebView2.WebMessageReceived+=ScreenCaptureMessage;
  view.CoreWebView2.NavigationStarting+=(sender,args)=>ClearScreenCapture();
  FormClosed+=(sender,args)=>ClearScreenCapture();
 }

 async void ScreenCaptureMessage(object sender,CoreWebView2WebMessageReceivedEventArgs args) {
  Uri sourceOrigin;
  if(!Uri.TryCreate(args.Source,UriKind.Absolute,out sourceOrigin)||sourceOrigin.GetLeftPart(UriPartial.Authority)!=origin||
     sourceOrigin.AbsolutePath!="/"||args.WebMessageAsJson.Length>2048)return;
  Dictionary<string,object> input;
  try{input=json.Deserialize<Dictionary<string,object>>(args.WebMessageAsJson);}catch{return;}
  if(input==null||CaptureField(input,"type")!="tongpin-screen")return;
  var id=CaptureField(input,"id");
  var request=CaptureField(input,"request");
  Guid parsed;
  if(!Guid.TryParseExact(id,"D",out parsed))return;
  try {
   switch(CaptureField(input,"action")){
    case "list":
     if(!DesktopScreenFrames.Supported)throw new InvalidOperationException("此 Windows 版本不支持声栖选源");
     screenPicker=id;screenChoices.Clear();
     int self=Process.GetCurrentProcess().Id,browser=(int)view.CoreWebView2.BrowserProcessId;
     var choices=await Task.Run(()=>GetScreenChoices(self,browser,false));
     if(screenPicker!=id)return;
     foreach(var choice in choices)screenChoices[choice.Id]=choice;
     var description=choices.ConvertAll(choice=>choice.Description);
     ReplyScreen(request,true,new {sources=description},null);
     break;
    case "details":
     var details=RequireScreenChoice(id,CaptureField(input,"source"));
     await screenPreviews.WaitAsync();
     try{
      if(screenPicker!=id)return;
      await Task.Run(()=>EnrichScreenChoice(details));
      if(screenPicker==id)ReplyScreen(request,true,new {source=details.Description},null);
     }finally{screenPreviews.Release();}
     break;
    case "thumbnail":
     var preview=RequireScreenChoice(id,CaptureField(input,"source"));
     await screenPreviews.WaitAsync();
     try{
      if(screenPicker!=id)return;
      var image=await Task.Run(()=>ScreenThumbnail(preview));
      if(screenPicker==id)ReplyScreen(request,true,new {image},null);
     }finally{screenPreviews.Release();}
     break;
    case "cancel":
     if(screenPicker==id){screenPicker=null;screenChoices.Clear();}
     break;
    case "start":
     if(screenStarting||screenStream!=null)throw new InvalidOperationException("已有共享正在运行");
     var source=RequireScreenChoice(CaptureField(input,"picker"),CaptureField(input,"source"));
     screenStarting=true;
     try{
     await RestoreScreenChoice(source);
     if(RequireScreenChoice(CaptureField(input,"picker"),source.Id)!=source)throw new InvalidOperationException("所选窗口或屏幕已更改，请刷新列表");
     int quality;
     if(!Int32.TryParse(CaptureField(input,"quality"),out quality)||quality!=480&&quality!=720&&quality!=1080&&quality!=1440&&quality!=2160)
      quality=720;
     var connection=new ScreenStream(this,id,quality,CaptureField(input,"adaptiveQuality")=="True",source,ScreenFrameRate(input));
     screenStream=connection;
     try{connection.Start();}
     catch{EndScreenStream(connection,false,null);throw;}
     ReplyScreen(request,true,new {label=source.Label,surface=source.Monitor?"monitor":"window",title=source.Title},null);
     }finally{screenStarting=false;}
     break;
    case "consumed":
     if(screenStream!=null&&screenStream.Id==id)screenStream.Consumed();
     break;
    case "quality":
     int height;
     if(screenStream!=null&&screenStream.Id==id&&Int32.TryParse(CaptureField(input,"height"),out height)&&
        (height==480||height==720||height==1080||height==1440||height==2160))screenStream.SetQuality(height);
     break;
    case "frame-rate":
     if(screenStream!=null&&screenStream.Id==id)screenStream.SetFrameRate(ScreenFrameRate(input));
     break;
    case "stop":
     if(screenStream!=null&&screenStream.Id==id)EndScreenStream(screenStream,false,null);
     break;
   }
  }catch(Exception error){if(request.Length>0)ReplyScreen(request,false,null,error.Message);}
 }

 static int ScreenFrameRate(Dictionary<string,object> input){
  int rate;
  return Int32.TryParse(CaptureField(input,"frameRate"),out rate)&&(rate==15||rate==24||rate==30||rate==60||rate==120)?rate:30;
 }

 void ReplyScreen(string request,bool ok,object value,string error) {
  SendScreenMessage(new {type="tongpin-screen-reply",request,ok,value,error});
 }
 void SendScreenMessage(object payload) {
  if(IsDisposed||view==null||view.CoreWebView2==null)return;
  try{view.CoreWebView2.PostWebMessageAsJson(json.Serialize(payload));}catch(InvalidOperationException){}
 }
 void QueueScreenMessage(Action action){try{if(IsHandleCreated)BeginInvoke(action);}catch(InvalidOperationException){}}
 void ClearScreenCapture(){
  screenPicker=null;screenChoices.Clear();
  if(screenStream!=null)EndScreenStream(screenStream,false,null);
 }
 void EndScreenStream(ScreenStream capture,bool report,string error){
  if(screenStream==capture)screenStream=null;
  else return;
  capture.Dispose();
  if(report)SendScreenMessage(new {type="tongpin-screen-ended",id=capture.Id,error});
 }

 ScreenChoice RequireScreenChoice(string picker,string id){
  ScreenChoice choice;
  if(screenPicker!=picker||!screenChoices.TryGetValue(id,out choice)||!ScreenChoiceAlive(choice,true))
   throw new InvalidOperationException("所选窗口或屏幕已更改，请刷新列表");
  return choice;
 }
 static bool ScreenChoiceAlive(ScreenChoice choice,bool includeMinimized=false){
  if(choice.Monitor){
   foreach(var screen in Screen.AllScreens)if(screen.DeviceName==choice.Device&&screen.Bounds==choice.Bounds&&ScreenHandle(screen.Bounds)==choice.Handle)return true;
   return false;
  }
  uint current;CaptureThread(choice.Handle,out current);
  if(current!=choice.Process||!CaptureWindowAvailable(choice.Handle,includeMinimized))return false;
  try{using(var process=Process.GetProcessById((int)current))return process.StartTime.ToUniversalTime().Ticks==choice.Started;}
  catch{return false;}
 }
 static IntPtr ScreenHandle(Rectangle bounds){
  return CaptureMonitorFromPoint(new CapturePoint{X=bounds.Left+bounds.Width/2,Y=bounds.Top+bounds.Height/2},0);
 }
 static bool CaptureWindowAvailable(IntPtr window,bool includeMinimized=false){
  if(!CaptureIsWindow(window)||!CaptureVisible(window)||!includeMinimized&&CaptureIconic(window))return false;
  int cloaked;uint affinity;
  if(CaptureCloaked(window,14,out cloaked,4)==0&&cloaked!=0||GetWindowDisplayAffinity(window,out affinity)&&affinity!=0)return false;
  var style=CaptureWindowStyle(window,-20);
  return (style&0x80)==0&&(CaptureOwner(window,4)==IntPtr.Zero||(style&0x40000)!=0);
 }
 static List<ScreenChoice> GetScreenChoices(int self,int browser,bool includeIcons=true){
  var choices=new List<ScreenChoice>();
  var screens=new List<Screen>(Screen.AllScreens);
  screens.Sort((a,b)=>a.Primary==b.Primary?a.Bounds.Left.CompareTo(b.Bounds.Left):a.Primary?-1:1);
  var icons=new Dictionary<string,string>(StringComparer.OrdinalIgnoreCase);
  for(int i=0;i<screens.Count;i++){
   var screen=screens[i];var handle=ScreenHandle(screen.Bounds);
   if(handle!=IntPtr.Zero)choices.Add(new ScreenChoice {Handle=handle,Device=screen.DeviceName,Title="屏幕 "+(i+1),Bounds=screen.Bounds});
  }
  CaptureEnumWindows((window,state)=>{
   if(choices.Count>=128)return false;
   if(!CaptureWindowAvailable(window,true))return true;
   uint pid;CaptureThread(window,out pid);
   if(pid==0||pid==self||pid==browser)return true;
   var title=new StringBuilder(256);CaptureTitle(window,title,title.Capacity);
   if(String.IsNullOrWhiteSpace(title.ToString()))return true;
   CaptureRect rect;
   if(CaptureIconic(window)){
    var placement=new CapturePlacement{Length=Marshal.SizeOf(typeof(CapturePlacement))};
    if(!GetWindowPlacement(window,ref placement))return true;
    rect=placement.Normal;
   }else if(!CaptureBounds(window,out rect))return true;
   if(rect.Right-rect.Left<48||rect.Bottom-rect.Top<48)return true;
   try{
    using(var process=Process.GetProcessById((int)pid)){
     string program=process.ProcessName,application=program,exe=null;
     if(program.Equals("msedgewebview2",StringComparison.OrdinalIgnoreCase)||program=="ShellExperienceHost"||program=="LockApp")return true;
     if(includeIcons)try{
      exe=process.MainModule.FileName;var name=FileVersionInfo.GetVersionInfo(exe).FileDescription;
      if(!String.IsNullOrWhiteSpace(name))application=name;
     }catch{}
     string icon=null;
     if(includeIcons&&exe!=null&&!icons.TryGetValue(exe,out icon))icons[exe]=icon=ScreenApplicationIcon(exe);
     choices.Add(new ScreenChoice{Title=title.ToString(),Application=application,Program=program,Icon=icon,Handle=window,
      Process=pid,Started=process.StartTime.ToUniversalTime().Ticks,Bounds=Rectangle.FromLTRB(rect.Left,rect.Top,rect.Right,rect.Bottom)});
    }
   }catch{}
   return true;
  },IntPtr.Zero);
  return choices;
 }
 static void EnrichScreenChoice(ScreenChoice choice){
  if(choice.Monitor||choice.DetailsLoaded||!ScreenChoiceAlive(choice,true))return;
  try{
   using(var process=Process.GetProcessById((int)choice.Process)){
    string exe=process.MainModule.FileName;
    var name=FileVersionInfo.GetVersionInfo(exe).FileDescription;
    if(!String.IsNullOrWhiteSpace(name))choice.Application=name;
    choice.Icon=ScreenApplicationIcon(exe);
   }
  }catch{}
  choice.DetailsLoaded=true;
 }
 static async Task RestoreScreenChoice(ScreenChoice choice){
  if(choice.Monitor)return;
  if(!ScreenChoiceAlive(choice,true))throw new InvalidOperationException("所选窗口或屏幕已更改，请刷新列表");
  if(CaptureIconic(choice.Handle)){
   ShowWindowAsync(choice.Handle,9);
   var elapsed=Stopwatch.StartNew();
   while(CaptureIconic(choice.Handle)&&elapsed.ElapsedMilliseconds<1800)await Task.Delay(30);
  }
  CaptureRect bounds;
  if(!ScreenChoiceAlive(choice)||!CaptureBounds(choice.Handle,out bounds))
   throw new InvalidOperationException("请先恢复所选应用窗口，再开始共享");
  choice.Bounds=Rectangle.FromLTRB(bounds.Left,bounds.Top,bounds.Right,bounds.Bottom);
 }
 static string ScreenApplicationIcon(string exe){
  try{
   using(var icon=Icon.ExtractAssociatedIcon(exe))
   using(var image=icon.ToBitmap())
   using(var stream=new MemoryStream()){
    image.Save(stream,ImageFormat.Png);
    return "data:image/png;base64,"+Convert.ToBase64String(stream.ToArray());
   }
  }catch{return null;}
 }
 static string ScreenThumbnail(ScreenChoice choice){
  if(!ScreenChoiceAlive(choice))return null;
  var bounds=choice.Bounds;
  if(bounds.Width>7680||bounds.Height>4320||!choice.Monitor&&IsHungAppWindow(choice.Handle))return null;
  try{
   using(var original=new Bitmap(bounds.Width,bounds.Height,PixelFormat.Format32bppRgb)){
    using(var graphics=Graphics.FromImage(original)){
     if(choice.Monitor)graphics.CopyFromScreen(bounds.Location,Point.Empty,bounds.Size,CopyPixelOperation.SourceCopy);
     else {
      var dc=graphics.GetHdc();
      try{if(!PrintWindow(choice.Handle,dc,2))return null;}
      finally{graphics.ReleaseHdc(dc);}
     }
    }
    var ratio=Math.Min(320.0/bounds.Width,180.0/bounds.Height);
    using(var thumbnail=new Bitmap(Math.Max(1,(int)(bounds.Width*ratio)),Math.Max(1,(int)(bounds.Height*ratio))))
    using(var graphics=Graphics.FromImage(thumbnail))
    using(var image=new MemoryStream()){
     graphics.InterpolationMode=InterpolationMode.HighQualityBilinear;
     graphics.DrawImage(original,0,0,thumbnail.Width,thumbnail.Height);
     thumbnail.Save(image,ImageFormat.Jpeg);
     return "data:image/jpeg;base64,"+Convert.ToBase64String(image.ToArray());
    }
   }
  }catch{return null;}
 }
}
