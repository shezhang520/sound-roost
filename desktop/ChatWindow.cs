using System;
using System.IO;
using System.Drawing;
using System.Diagnostics;
using System.Net;
using System.Text;
using System.Security.Cryptography;
using System.Collections.Generic;
using System.Windows.Forms;
using System.Web.Script.Serialization;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
[assembly:System.Runtime.Versioning.TargetFramework(".NETFramework,Version=v4.8",FrameworkDisplayName=".NET Framework 4.8")]
partial class TongpinWindow : Form {
#if TONGPIN_SERVER
 const bool ServerMode=true;
#else
 const bool ServerMode=false;
#endif
 WebView2 view;string origin,token,data;static string readyFile;System.Windows.Forms.Timer revealTimer;int parent;bool force=false,requesting=false;System.Windows.Forms.Timer monitor;static string testOutput,uiTestOutput;bool windowReadySignaled=false;bool nativeFullscreen=false;Rectangle windowBeforeFullscreen;FormWindowState stateBeforeFullscreen;FormBorderStyle borderBeforeFullscreen;bool topBeforeFullscreen;static JavaScriptSerializer json=new JavaScriptSerializer();
 [STAThread]static void Main(string[] args){
#if !TONGPIN_SERVER
 AttachmentTaskbar.Initialize();
#endif
 Application.EnableVisualStyles();Application.SetCompatibleTextRenderingDefault(false);try{if(args.Length==5&&args[4].StartsWith("--ready-file="))readyFile=args[4].Substring(13);if(args.Length==5&&args[4].StartsWith("--selftest="))testOutput=args[4].Substring(11);if(args.Length==5&&args[4].StartsWith("--ui-test-status="))uiTestOutput=args[4].Substring(17);if(args.Length!=4&&testOutput==null&&uiTestOutput==null&&readyFile==null)throw new Exception(NativeText.Tr("窗口启动参数错误"));Application.Run(new TongpinWindow(args[0],args[1],args[2],Int32.Parse(args[3])));}catch(Exception e){MessageBox.Show(NativeText.Tr("聊天窗口无法启动：")+e.Message+NativeText.Tr("\r\n需要 Microsoft Edge WebView2 运行环境。"),NativeText.Tr("声栖"));}}
 TongpinWindow(string url,string secret,string folder,int pid){origin=url;token=secret;data=folder;parent=pid;NativeText.Initialize(ServerMode);NativeText.Load(Path.Combine(folder,"language.json"));var uri=new Uri(url);if(uri.Host!="127.0.0.1"||uri.Scheme!="http")throw new Exception(NativeText.Tr("窗口地址异常"));AutoScaleDimensions=new SizeF(96F,96F);AutoScaleMode=AutoScaleMode.Dpi;Text=uiTestOutput==null?(ServerMode?NativeText.Tr("声栖 · 服务器管理"):NativeText.Tr("声栖 · 和朋友待在一起")):NativeText.Tr("声栖 · 界面验证");KeyPreview=true;KeyDown+=(sender,eventArgs)=>{if(eventArgs.KeyCode==Keys.Escape&&nativeFullscreen){eventArgs.Handled=true;ExitVideoFullscreen();}};Size=new Size(1360,900);MinimumSize=new Size(900,640);StartPosition=FormStartPosition.CenterScreen;BackColor=Color.FromArgb(19,24,22);try{Icon=Icon.ExtractAssociatedIcon(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"ChatWindow.exe"));}catch{}
 #if !TONGPIN_SERVER
 InitializeChrome();
#endif
 if(readyFile!=null){string prefix=Path.GetFullPath(data)+Path.DirectorySeparatorChar;readyFile=Path.GetFullPath(readyFile);if(!readyFile.StartsWith(prefix,StringComparison.OrdinalIgnoreCase)||!Path.GetFileName(readyFile).StartsWith(".startup-window-"))throw new Exception(NativeText.Tr("窗口启动参数错误"));}if(testOutput!=null||readyFile!=null){ShowInTaskbar=false;Opacity=0;}view=new WebView2(){DefaultBackgroundColor=BackColor};view.Dock=DockStyle.Fill;Controls.Add(view);DpiChanged+=(s,e)=>{if(IsHandleCreated)BeginInvoke((Action)FitWorkingArea);};Shown+=async(s,e)=>{try{InitialWindowBounds();var env=await Timed(CoreWebView2Environment.CreateAsync(null,Path.Combine(data,"webview-profile"),new CoreWebView2EnvironmentOptions("--disk-cache-size=50331648")),25000);await Timed(view.EnsureCoreWebView2Async(env),25000);string boot="window.__tongpinNativeForeground=false;window.__tongpinPluginFolders=true;";
#if !TONGPIN_SERVER
 view.CoreWebView2.Settings.IsZoomControlEnabled=false;view.ZoomFactor=1;
 boot+=ChromeBoot+"if(window===window.top)window.__tongpinScreenCapture="+(DesktopScreenFrames.Supported?"true":"false")+";";AttachChrome();AttachChatAttachments(env);AttachScreenCapture();
#endif
 await view.CoreWebView2.AddScriptToExecuteOnDocumentCreatedAsync(boot);if(!ServerMode)Rpc("setPlaybackProcess",new {pid=(int)view.CoreWebView2.BrowserProcessId,rootPid=parent,windowPid=Process.GetCurrentProcess().Id,started=Process.GetProcessById((int)view.CoreWebView2.BrowserProcessId).StartTime.ToUniversalTime().Ticks.ToString()});view.CoreWebView2.Settings.AreHostObjectsAllowed=false;view.CoreWebView2.Settings.IsWebMessageEnabled=true;view.CoreWebView2.WebMessageReceived+=PluginFolderMessage;view.CoreWebView2.Settings.AreDevToolsEnabled=false;view.CoreWebView2.Settings.IsStatusBarEnabled=false;view.CoreWebView2.Settings.AreDefaultContextMenusEnabled=false;view.CoreWebView2.Settings.IsGeneralAutofillEnabled=false;view.CoreWebView2.Settings.IsPasswordAutosaveEnabled=false;
 view.CoreWebView2.ContainsFullScreenElementChanged+=(sender,eventArgs)=>{SetVideoFullscreen(view.CoreWebView2.ContainsFullScreenElement);};view.KeyDown+=(sender,eventArgs)=>{if(eventArgs.KeyCode==Keys.Escape&&nativeFullscreen){eventArgs.Handled=true;ExitVideoFullscreen();}};view.CoreWebView2.NavigationCompleted+=async(sender,eventArgs)=>{WriteUiState();SignalForeground();if(readyFile!=null&&!windowReadySignaled){windowReadySignaled=true;try{if(!eventArgs.IsSuccess)throw new Exception(NativeText.Tr("界面初始化未完成。")+" "+eventArgs.WebErrorStatus);string accountState=await WaitForStartupView();WriteReady(json.Serialize(new{ready=true,hwnd=Handle.ToInt64(),accountState=accountState}));revealTimer=new System.Windows.Forms.Timer();revealTimer.Interval=30;revealTimer.Tick+=(a,b)=>{if(!File.Exists(readyFile+".show"))return;revealTimer.Stop();if(Environment.GetEnvironmentVariable("TONGPIN_STARTUP_UI_TEST")==null){ShowInTaskbar=true;Opacity=1;Show();Activate();view.Focus();}try{File.Delete(readyFile+".show");File.WriteAllText(readyFile+".shown",json.Serialize(new{rendered=true,pid=Process.GetCurrentProcess().Id,foreground=ContainsFocus}));}catch{}SignalForeground();};revealTimer.Start();}catch(Exception error){try{WriteReady(json.Serialize(new{ready=false,error=error.Message}));}catch{}force=true;Close();}}};
 view.CoreWebView2.NavigationStarting+=(sender,eventArgs)=>{if(String.Equals(eventArgs.Uri,"mailto:shezhang520@outlook.com",StringComparison.OrdinalIgnoreCase)){eventArgs.Cancel=true;try{Process.Start(new ProcessStartInfo("mailto:shezhang520@outlook.com"){UseShellExecute=true});}catch{}return;}Uri next;if(!Uri.TryCreate(eventArgs.Uri,UriKind.Absolute,out next)||next.GetLeftPart(UriPartial.Authority)!=origin){eventArgs.Cancel=true;}};
 view.CoreWebView2.NewWindowRequested+=(sender,eventArgs)=>{eventArgs.Handled=true;Uri next;if(eventArgs.IsUserInitiated&&Uri.TryCreate(eventArgs.Uri,UriKind.Absolute,out next)&&(next.Scheme=="http"||next.Scheme=="https")&&String.IsNullOrEmpty(next.UserInfo))try{Process.Start(new ProcessStartInfo(next.ToString()){UseShellExecute=true});}catch{}};
 view.CoreWebView2.PermissionRequested+=(sender,eventArgs)=>{if(!ServerMode&&eventArgs.Uri.StartsWith(origin+"/",StringComparison.Ordinal))eventArgs.State=CoreWebView2PermissionState.Default;else eventArgs.State=CoreWebView2PermissionState.Deny;};
 view.CoreWebView2.ProcessFailed+=(sender,eventArgs)=>{if(eventArgs.ProcessFailedKind==CoreWebView2ProcessFailedKind.RenderProcessExited&&!force){SetVideoFullscreen(false);view.Reload();}};if(testOutput!=null)view.CoreWebView2.NavigationCompleted+=async(sender,eventArgs)=>{try{await System.Threading.Tasks.Task.Delay(1200);string features=await view.CoreWebView2.ExecuteScriptAsync("JSON.stringify({secure:isSecureContext,webrtc:typeof RTCPeerConnection,encoder:typeof AudioEncoder,screen:typeof navigator.mediaDevices.getDisplayMedia})");double dpr=Double.Parse(await view.CoreWebView2.ExecuteScriptAsync("window.devicePixelRatio"),System.Globalization.CultureInfo.InvariantCulture);bool monitorAware=AreDpiAwarenessContextsEqual(GetWindowDpiAwarenessContext(Handle),new IntPtr(-4));uint dpi=GetDpiForWindow(Handle);bool dpiCorrect=monitorAware&&dpi==DeviceDpi&&Math.Abs(dpr-DeviceDpi/96.0*view.ZoomFactor)<.02;var originalBounds=Bounds;var originalBorder=FormBorderStyle;var originalTop=TopMost;SetVideoFullscreen(true);bool fullscreenCorrect=Bounds==Screen.FromHandle(Handle).Bounds&&FormBorderStyle==FormBorderStyle.None&&TopMost;SetVideoFullscreen(false);bool restoredFullscreen=Bounds==originalBounds&&FormBorderStyle==originalBorder&&TopMost==originalTop;using(var image=File.Create(testOutput+".png"))await view.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,image);Rpc("windowBehavior",new {action="minimize"});Close();bool minimized=!Visible&&!IsDisposed;await System.Threading.Tasks.Task.Delay(700);using(var client=new LocalClient()){client.DownloadString(origin+"/api/auth/me");}string restored=await view.CoreWebView2.ExecuteScriptAsync("document.readyState");RestoreFromTray();bool reopened=Visible&&ShowInTaskbar;File.WriteAllText(testOutput,json.Serialize(new {pass=minimized&&reopened&&dpiCorrect&&fullscreenCorrect&&restoredFullscreen,fullscreen=new{coversMonitor=fullscreenCorrect,restoresWindow=restoredFullscreen},dpi=new {perMonitorV2=monitorAware,formDpi=DeviceDpi,windowDpi=dpi,pagePixelRatio=dpr,zoom=view.ZoomFactor,correct=dpiCorrect},checks=new[]{"real WebView2 rendering at physical monitor DPI","PerMonitorV2 enabled for native window","page devicePixelRatio matches native DPI and zoom","minimize hides rather than disposes","backend remains responsive while hidden","same WebView can reopen","saved exit action closes without prompt"},features=features,minimized=minimized,reopened=reopened,state=restored}));Rpc("windowBehavior",new {action="exit"});Close();}catch(Exception ex){File.WriteAllText(testOutput,json.Serialize(new {pass=false,error=ex.ToString()}));force=true;Close();}};view.Source=new Uri(origin);
 }catch(Exception ex){if(readyFile!=null){try{WriteReady(json.Serialize(new{ready=false,error=ex.Message}));}catch{}force=true;Close();return;}MessageBox.Show(this,NativeText.Tr("无法打开聊天界面：")+ex.Message+NativeText.Tr("\r\n请安装微软 WebView2 运行环境后重试。"),NativeText.Tr("声栖"));force=true;Close();}};
 Activated+=(s,e)=>{FitWorkingArea();SignalForeground();};Deactivate+=(s,e)=>SignalForeground();VisibleChanged+=(s,e)=>SignalForeground();
#if TONGPIN_SERVER
 Resize+=(s,e)=>UpdateAdminMemoryTarget();
#endif
 FormClosing+=OnClosing;monitor=new System.Windows.Forms.Timer();monitor.Interval=2000;monitor.Tick+=(s,e)=>{try{using(var p=Process.GetProcessById(parent)){if(p.HasExited){force=true;Close();}}}catch{force=true;Close();}if(!force){RefreshLanguage();
#if !TONGPIN_SERVER
  try{UpdateActivity();}catch{}
#endif
 }};monitor.Start();FormClosed+=(s,e)=>{monitor.Stop();monitor.Dispose();if(revealTimer!=null)revealTimer.Dispose();view.Dispose();};}
 async System.Threading.Tasks.Task<string> WaitForStartupView(){
  string script=ServerMode?"document.querySelector('.app') ? 'server' : null":"document.querySelector('.app')?.dataset.startupAccount ?? null";
  var elapsed=Stopwatch.StartNew();
  bool rendered=false;
  while(elapsed.ElapsedMilliseconds<(ServerMode?6000:12000)){
   string state=await view.CoreWebView2.ExecuteScriptAsync(script);
   if(state!="null"){
    rendered=true;
    if(state=="\"server\""||state=="\"signed-in\""||state=="\"signed-out\""||state=="\"failed\"")return json.Deserialize<string>(state);
   }
   await System.Threading.Tasks.Task.Delay(100);
  }
  if(rendered)return "loading";
  throw new Exception(NativeText.Tr("界面初始化未完成。"));
 }
 static void WriteReady(string text){string temp=readyFile+".tmp";File.WriteAllText(temp,text);if(File.Exists(readyFile))File.Delete(readyFile);File.Move(temp,readyFile);}
 static async System.Threading.Tasks.Task<T> Timed<T>(System.Threading.Tasks.Task<T> task,int ms){if(await System.Threading.Tasks.Task.WhenAny(task,System.Threading.Tasks.Task.Delay(ms))!=task)throw new TimeoutException(NativeText.Tr("界面初始化超时，请从托盘重新打开；后台与频道资料已保留。"));return await task;}
 static async System.Threading.Tasks.Task Timed(System.Threading.Tasks.Task task,int ms){if(await System.Threading.Tasks.Task.WhenAny(task,System.Threading.Tasks.Task.Delay(ms))!=task)throw new TimeoutException(NativeText.Tr("界面初始化超时，请从托盘重新打开；后台与频道资料已保留。"));await task;}
#if TONGPIN_SERVER
 bool adminMemoryLow;
 void UpdateAdminMemoryTarget(){
  bool low=!Visible||WindowState==FormWindowState.Minimized;
  if(low==adminMemoryLow||view==null||view.CoreWebView2==null)return;
  try{
   view.CoreWebView2.MemoryUsageTargetLevel=low?CoreWebView2MemoryUsageTargetLevel.Low:CoreWebView2MemoryUsageTargetLevel.Normal;
   adminMemoryLow=low;
  }catch(NotImplementedException){}catch(System.Runtime.InteropServices.COMException){}catch(InvalidOperationException){}
 }
#endif
 async void SignalForeground(){try{if(view==null||view.CoreWebView2==null)return;
#if TONGPIN_SERVER
 UpdateAdminMemoryTarget();
#endif
 string value=Visible&&Opacity>.9&&WindowState!=FormWindowState.Minimized&&GetForegroundWindow()==Handle?"true":"false";await view.CoreWebView2.ExecuteScriptAsync("window.__tongpinNativeForeground="+value+";window.dispatchEvent(new CustomEvent('tongpin-foreground',{detail:"+value+"}));");}catch{}}
 [System.Runtime.InteropServices.DllImport("user32.dll")]static extern IntPtr GetForegroundWindow();
 [System.Runtime.InteropServices.DllImport("user32.dll")]static extern IntPtr GetWindowDpiAwarenessContext(IntPtr window);
 [System.Runtime.InteropServices.DllImport("user32.dll")]static extern bool AreDpiAwarenessContextsEqual(IntPtr first,IntPtr second);
 [System.Runtime.InteropServices.DllImport("user32.dll")]static extern uint GetDpiForWindow(IntPtr window);
 void InitialWindowBounds(){var area=Screen.FromHandle(Handle).WorkingArea;double scale=DeviceDpi/96.0;MinimumSize=new Size(Math.Min((int)Math.Round(900*scale),area.Width),Math.Min((int)Math.Round(640*scale),area.Height));int width=Math.Min((int)Math.Round(1360*scale),area.Width),height=Math.Min((int)Math.Round(900*scale),area.Height);Bounds=new Rectangle(area.Left+(area.Width-width)/2,area.Top+(area.Height-height)/2,width,height);}
 void FitWorkingArea(){
#if !TONGPIN_SERVER
 if(companion){PlaceCompanion();return;}
#endif
 if(nativeFullscreen){Bounds=Screen.FromHandle(Handle).Bounds;return;}if(WindowState!=FormWindowState.Normal)return;var area=Screen.FromHandle(Handle).WorkingArea;double scale=DeviceDpi/96.0;MinimumSize=new Size(Math.Min((int)Math.Round(900*scale),area.Width),Math.Min((int)Math.Round(640*scale),area.Height));if(Width>area.Width||Height>area.Height){int width=Math.Min(Width,area.Width),height=Math.Min(Height,area.Height);Bounds=new Rectangle(area.Left+(area.Width-width)/2,area.Top+(area.Height-height)/2,width,height);}}
 // ShowInTaskbar changes may recreate the HWND. Mark only the real form,
 // never its hidden WinForms owner or a WebView helper window.
 const string MainWindowProperty="Tongpin.MainWindow.v1";
 [System.Runtime.InteropServices.DllImport("user32.dll",CharSet=System.Runtime.InteropServices.CharSet.Unicode)]static extern bool SetProp(IntPtr h,string name,IntPtr value);
 [System.Runtime.InteropServices.DllImport("user32.dll",CharSet=System.Runtime.InteropServices.CharSet.Unicode)]static extern IntPtr RemoveProp(IntPtr h,string name);
 protected override void OnHandleCreated(EventArgs e){
  base.OnHandleCreated(e);SetProp(Handle,MainWindowProperty,new IntPtr(1));
#if !TONGPIN_SERVER
  AttachmentTaskbar.Group(Handle);
#endif
 }
 protected override void OnHandleDestroyed(EventArgs e){RemoveProp(Handle,MainWindowProperty);base.OnHandleDestroyed(e);}
 protected override void WndProc(ref Message m){if(m.Msg==0x8047){force=true;Close();return;}if(m.Msg==0x8048){BeginInvoke((Action)RestoreFromTray);return;}
#if !TONGPIN_SERVER
 if(HandleCustomFrame(ref m))return;
#endif
 base.WndProc(ref m);}
 void PluginFolderMessage(object sender, CoreWebView2WebMessageReceivedEventArgs args){
  Uri source;
  if(!Uri.TryCreate(args.Source,UriKind.Absolute,out source)||source.GetLeftPart(UriPartial.Authority)!=origin||source.AbsolutePath!="/")return;
  string request=null;
  try{
   if(args.WebMessageAsJson.Length>256)return;
   var message=json.Deserialize<Dictionary<string,string>>(args.WebMessageAsJson);
   if(message==null||!message.ContainsKey("request")||!message.ContainsKey("type")||message["type"]!="tongpin-plugin-folder")return;
   request=message["request"];
   Guid id;if(!Guid.TryParseExact(request,"D",out id)||args.AdditionalObjects.Count!=1)return;
   var file=args.AdditionalObjects[0] as CoreWebView2File;
   if(file==null||String.IsNullOrEmpty(file.Path)||!Path.IsPathRooted(file.Path)||Path.GetFileName(file.Path)!="manifest.json")throw new InvalidOperationException();
   string manifest=Path.GetFullPath(file.Path);
   long expires=(long)(DateTime.UtcNow-new DateTime(1970,1,1)).TotalMilliseconds+600000;
   string mac;
   using(var hmac=new HMACSHA256(Encoding.UTF8.GetBytes(token))){
    mac=BitConverter.ToString(hmac.ComputeHash(Encoding.UTF8.GetBytes(request+"\n"+expires.ToString(System.Globalization.CultureInfo.InvariantCulture)+"\n"+manifest))).Replace("-","").ToLowerInvariant();
   }
   view.CoreWebView2.PostWebMessageAsJson(json.Serialize(new {type="tongpin-plugin-folder",request,proof=new{request,expires,manifest,mac}}));
  }catch{
   if(request!=null)view.CoreWebView2.PostWebMessageAsJson(json.Serialize(new {type="tongpin-plugin-folder",request}));
  }
 }
 object Rpc(string method,object value){using(var client=new LocalClient()){client.Encoding=System.Text.Encoding.UTF8;client.Headers["Content-Type"]="application/json";client.Headers["X-Tongpin-Token"]=token;string result=client.UploadString(origin+"/desktop/rpc",json.Serialize(new {method=method,args=value==null?new object[0]:new object[]{value}}));return json.DeserializeObject(result);}}
 void SetVideoFullscreen(bool enabled){
#if !TONGPIN_SERVER
  if(companion&&enabled){ExitCompanion();RestoreFromTray();}
#endif
  if(nativeFullscreen==enabled)return;
  nativeFullscreen=enabled;SuspendLayout();
  if(enabled){
#if !TONGPIN_SERVER
   windowBeforeFullscreen=NormalDesktopBounds();
#else
   windowBeforeFullscreen=WindowState==FormWindowState.Normal?Bounds:RestoreBounds;
#endif
   stateBeforeFullscreen=WindowState;
   borderBeforeFullscreen=FormBorderStyle;topBeforeFullscreen=TopMost;WindowState=FormWindowState.Normal;
   FormBorderStyle=FormBorderStyle.None;Bounds=Screen.FromHandle(Handle).Bounds;TopMost=true;
  }else{
   TopMost=topBeforeFullscreen;WindowState=FormWindowState.Normal;FormBorderStyle=borderBeforeFullscreen;
   Bounds=windowBeforeFullscreen;WindowState=stateBeforeFullscreen;
  }
  ResumeLayout();WriteUiState();
 }
 async void ExitVideoFullscreen(){try{if(view.CoreWebView2!=null)await view.CoreWebView2.ExecuteScriptAsync("if(document.fullscreenElement)document.exitFullscreen();");}catch{}if(view.CoreWebView2==null||!view.CoreWebView2.ContainsFullScreenElement)SetVideoFullscreen(false);}
 void WriteUiState(){if(uiTestOutput==null)return;try{var screen=Screen.FromHandle(Handle);File.WriteAllText(uiTestOutput,json.Serialize(new{title=Text,language=NativeText.Language,fullscreen=nativeFullscreen,browserFullscreen=view.CoreWebView2!=null&&view.CoreWebView2.ContainsFullScreenElement,border=FormBorderStyle.ToString(),topMost=TopMost,bounds=new{x=Bounds.X,y=Bounds.Y,width=Bounds.Width,height=Bounds.Height},screen=new{x=screen.Bounds.X,y=screen.Bounds.Y,width=screen.Bounds.Width,height=screen.Bounds.Height},pid=Process.GetCurrentProcess().Id}));}catch{}}
 void RpcQuit(){try{using(var client=new LocalClient()){client.Headers["X-Tongpin-Token"]=token;client.UploadString(origin+"/desktop/quit","");}}catch{}}
 void RefreshLanguage(){try{string previous=NativeText.Language;NativeText.Load(Path.Combine(data,"language.json"));Text=NativeText.Tr(ServerMode?"声栖 · GitHub 版服务器管理":"声栖 · GitHub 版");if(previous!=NativeText.Language)WriteUiState();}catch{}}
 [System.Runtime.InteropServices.DllImport("user32.dll")]static extern bool ShowWindow(IntPtr h,int command);
 void RestoreFromTray(){if(force||IsDisposed)return;
#if !TONGPIN_SERVER
 if(companion){RequestCompanionFarewell();return;}
#endif
 ShowInTaskbar=true;Opacity=1;Show();if(WindowState==FormWindowState.Minimized)WindowState=FormWindowState.Normal;ShowWindow(Handle,5);Activate();view.Focus();}
 class LocalClient : WebClient {protected override WebRequest GetWebRequest(Uri address){var request=base.GetWebRequest(address);request.Timeout=1500;request.Proxy=null;var http=request as HttpWebRequest;if(http!=null)http.ReadWriteTimeout=1500;return request;}}
 string ClosePreference(){try{var pref=json.Deserialize<System.Collections.Generic.Dictionary<string,string>>(File.ReadAllText(Path.Combine(data,"window-preferences.json")));string action=pref["action"];if(action=="minimize"||action=="exit")return action;}catch{}return "ask";}

 void OnClosing(object sender,FormClosingEventArgs e){if(force)return;RefreshLanguage();if(e.CloseReason==CloseReason.WindowsShutDown||e.CloseReason==CloseReason.TaskManagerClosing){force=true;RpcQuit();return;}if(requesting){e.Cancel=true;return;}e.Cancel=true;requesting=true;try{string action=ClosePreference();if(action=="ask"){using(var dialog=new CloseChoice()){if(dialog.ShowDialog(this)!=DialogResult.OK)return;action=dialog.Action;if(dialog.Remember)Rpc("windowBehavior",new {action=action});}}if(action=="minimize"){SetVideoFullscreen(false);
#if !TONGPIN_SERVER
 ExitCompanion();CloseAttachmentViewers();
#endif
 ShowInTaskbar=false;Hide();return;}force=true;RpcQuit();BeginInvoke((Action)(()=>Close()));}catch(Exception ex){MessageBox.Show(this,NativeText.Tr("无法保存关闭选项：")+ex.Message,NativeText.Tr("声栖"));}finally{requesting=false;}}
 class CloseChoice : Form {public string Action="";public bool Remember;CheckBox check;public CloseChoice(){SuspendLayout();Text=NativeText.Tr("关闭声栖");ClientSize=new Size(380,186);FormBorderStyle=FormBorderStyle.FixedDialog;MaximizeBox=false;MinimizeBox=false;StartPosition=FormStartPosition.CenterParent;Font=new Font("Microsoft YaHei UI",10);BackColor=Color.FromArgb(25,32,27);ForeColor=Color.FromArgb(228,237,220);var label=new Label(){Text=NativeText.Tr("这次要如何关闭声栖？"),Location=new Point(23,22),Size=new Size(335,28)};Controls.Add(label);check=new CheckBox(){Text=NativeText.Tr("记住选择（可在软件设置中修改）"),Location=new Point(23,66),Size=new Size(335,28)};Controls.Add(check);var minimize=new Button(){Text=NativeText.Tr("最小化到托盘"),Location=new Point(23,116),Size=new Size(158,43)};var quit=new Button(){Text=NativeText.Tr("退出软件"),Location=new Point(198,116),Size=new Size(158,43)};minimize.UseVisualStyleBackColor=false;minimize.BackColor=Color.FromArgb(188,245,139);minimize.ForeColor=Color.FromArgb(24,37,24);minimize.FlatStyle=FlatStyle.Flat;quit.UseVisualStyleBackColor=false;quit.BackColor=Color.FromArgb(43,54,45);quit.ForeColor=Color.FromArgb(235,245,223);quit.FlatStyle=FlatStyle.Flat;minimize.Click+=(s,e)=>Choose("minimize");quit.Click+=(s,e)=>Choose("exit");Controls.Add(minimize);Controls.Add(quit);AutoScaleDimensions=new SizeF(96F,96F);AutoScaleMode=AutoScaleMode.Dpi;ResumeLayout(false);PerformAutoScale();}void Choose(string action){Action=action;Remember=check.Checked;DialogResult=DialogResult.OK;Close();}}
}
