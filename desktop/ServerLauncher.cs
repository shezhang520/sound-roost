using System;
using System.IO;
using System.IO.Compression;
using System.Drawing;
using System.Diagnostics;
using System.Windows.Forms;
using System.Threading;
using System.Reflection;
using System.Web.Script.Serialization;
using System.Collections.Generic;
using System.Net;
using Microsoft.Win32;
[assembly:AssemblyTitle("声栖 · GitHub 版独立服务器")]
[assembly:AssemblyProduct("声栖")]
[assembly:AssemblyVersion("0.7.0.0")]
[assembly:AssemblyFileVersion("0.7.0.0")]
class TongpinServerLauncher : Form {
 const string BuildId="PAYLOAD_HASH";
 Label status;static string startupUiTestOutput;StartupAnimation boot;System.Windows.Forms.Timer openingTimer;string windowReadyFile;

 volatile bool startupComplete;
 bool failureShown;
 static string startupTestOutput;static bool keepTestRunning;
 NotifyIcon tray;
 WinJob job,windowJob;
 Process engine;
 string url,token,root,dataPath,statusFile,runtimePath;
 bool closing=false,quitting=false;Process serverWindow;
 static Mutex mutex;static EventWaitHandle openRequest;System.Windows.Forms.Timer reopenTimer;int windowRetries=0;IntPtr managedWindowHandle=IntPtr.Zero;
 [STAThread] static void Main(string[] args){if(args.Length>0&&args[0].StartsWith("--ui-start-test=")){startupUiTestOutput=args[0].Substring(16);Environment.SetEnvironmentVariable("TONGPIN_STARTUP_UI_TEST","1");}if(args.Length>0&&args[0].StartsWith("--verify-runtime=")){try{StartupAnimation.VerifyRuntime(args[0].Substring(17));Environment.Exit(0);}catch{Environment.Exit(23);}return;}if(args.Length>0&&args[0].StartsWith("--service-test=")){startupTestOutput=args[0].Substring(15);keepTestRunning=true;}if(args.Length>0&&args[0].StartsWith("--startup-test="))startupTestOutput=args[0].Substring(15);if(args.Length>0&&args[0].StartsWith("--selftest=")){SelfTest(args[0].Substring(11));return;}
  bool created;
  mutex=new Mutex(true,"Local\\GardenerSoundRoostDedicatedServerV040"+((startupTestOutput==null&&startupUiTestOutput==null)?"":"-test-"+Guid.NewGuid().ToString("N")),out created);
  Application.EnableVisualStyles();Application.SetCompatibleTextRenderingDefault(false);
  if(!created){try{using(var signal=EventWaitHandle.OpenExisting("Local\\GardenerSoundRoostOpenServer")){signal.Set();return;}}catch{}MessageBox.Show(NativeText.Tr("声栖已在运行（可能是旧版）。请先退出任务栏中的启动器，再打开新版。"),NativeText.Tr("声栖"));return;}
  openRequest=new EventWaitHandle(false,EventResetMode.AutoReset,"Local\\GardenerSoundRoostOpenServer"+((startupTestOutput==null&&startupUiTestOutput==null)?"":"-test-"+Process.GetCurrentProcess().Id));
  Application.Run(new TongpinServerLauncher());
  mutex.ReleaseMutex();
 }
 TongpinServerLauncher(){NativeText.Initialize(true);
  Text=NativeText.Tr("声栖 · 独立服务器");AutoScaleDimensions=new SizeF(96,96);AutoScaleMode=AutoScaleMode.Dpi;ClientSize=new Size(510,300);FormBorderStyle=FormBorderStyle.None;MaximizeBox=false;StartPosition=FormStartPosition.CenterScreen;
  BackColor=Color.FromArgb(23,29,24);ForeColor=Color.FromArgb(225,237,213);Font=new Font("Microsoft YaHei UI",9);
  try{Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);}catch{}
  status=new Label();status.Text=NativeText.Tr("正在准备频道资料…");boot=new StartupAnimation();boot.StatusText=status.Text;Controls.Add(boot);
  tray=new NotifyIcon();tray.Icon=Icon??SystemIcons.Application;tray.Text=NativeText.Tr("声栖 · 独立服务器");var menu=new ContextMenuStrip();menu.Items.Add(NativeText.Tr("打开服务器管理"),null,(sender,e)=>OpenChat());menu.Items.Add(NativeText.Tr("退出独立服务器"),null,(sender,e)=>Close());tray.ContextMenuStrip=menu;tray.DoubleClick+=(sender,e)=>OpenChat();var languageTimer=new System.Windows.Forms.Timer();languageTimer.Interval=2000;languageTimer.Tick+=(sender,e)=>{NativeText.Initialize(true);Text=NativeText.Tr("声栖 · 独立服务器");tray.Text=Text;menu.Items[0].Text=NativeText.Tr("打开服务器管理");menu.Items[1].Text=NativeText.Tr("退出独立服务器");};languageTimer.Start();FormClosed+=(sender,e)=>languageTimer.Dispose();
  if(startupTestOutput!=null||startupUiTestOutput!=null){ShowInTaskbar=false;Opacity=0;}
  reopenTimer=new System.Windows.Forms.Timer();reopenTimer.Interval=300;reopenTimer.Tick+=(sender,e)=>{if(openRequest!=null&&openRequest.WaitOne(0)&&startupComplete)OpenChat();};reopenTimer.Start();FormClosed+=(sender,e)=>{reopenTimer.Dispose();if(openRequest!=null)openRequest.Dispose();};
  Shown+=(sender,e)=>ThreadPool.QueueUserWorkItem(Setup);FormClosing+=(sender,e)=>Stop();
 }
 void FinishStartup(){if(closing)return;startupComplete=true;tray.Visible=true;if(startupTestOutput!=null){Hide();boot.StopAnimation();if(keepTestRunning){File.WriteAllText(startupTestOutput,new JavaScriptSerializer().Serialize(new {url=url,token=token,pid=Process.GetCurrentProcess().Id}));return;}try{using(WebClient client=new WebClient()){client.Encoding=System.Text.Encoding.UTF8;client.Headers["Content-Type"]="application/json";client.Headers["X-Tongpin-Token"]=token;string response=client.UploadString(url+"/desktop/rpc","{\"method\":\"serverStatus\",\"args\":[]}");File.WriteAllText(startupTestOutput,new JavaScriptSerializer().Serialize(new {pass=true,phase="ready",loadingHidden=!Visible,trayVisible=tray.Visible,backendAlive=engine!=null&&!engine.HasExited,status=new JavaScriptSerializer().DeserializeObject(response)}));}BeginInvoke((Action)(()=>Close()));}catch(Exception ex){StartupFailure(ex);}return;}OpenChat();}
 void StartupFailure(Exception error){if(closing||failureShown)return;failureShown=true;bool alive=false;try{alive=engine!=null&&!engine.HasExited;}catch{}startupComplete=alive&&!String.IsNullOrEmpty(url);Log(error.ToString());if(startupTestOutput!=null){File.WriteAllText(startupTestOutput,new JavaScriptSerializer().Serialize(new {pass=false,phase="failed",error=error.Message}));Close();return;}tray.Visible=startupComplete;ShowInTaskbar=true;Opacity=1;Show();boot.Failed=true;boot.StatusText=NativeText.Tr("启动未完成：")+error.Message;boot.StopAnimation();if(!StartupRepair.OfferHelp(this,error))MessageBox.Show(error.Message+NativeText.Tr("\r\n\r\n日志位置：")+Path.Combine(root??Path.GetTempPath(),"app.log"),NativeText.Tr("声栖启动失败"),MessageBoxButtons.OK,MessageBoxIcon.Error);}

 FileStream runtimeLease;
 void Setup(object state){
  try{
   string home=Environment.GetEnvironmentVariable("TONGPIN_HOME");
   root=String.IsNullOrEmpty(home)?Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"GardenerSoundRoostServer"):home;
   dataPath=String.IsNullOrEmpty(home)?Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),"GardenerSoundRoostServer"):Path.Combine(home,"data");
   Directory.CreateDirectory(root);Directory.CreateDirectory(dataPath);
   WindowsEnvironment.Check();Log("Windows kernel: "+WindowsEnvironment.ActualVersion());
   string runtime=Path.Combine(root,"runtime-0.7.0"),ready=Path.Combine(runtime,".ready");
   if(!StartupRepair.VerifyExisting(runtime,ready,BuildId,SetStatus)){
    SetStatus(NativeText.Tr("首次启动，正在解压内置运行环境…"));
    Directory.CreateDirectory(runtime);
    using(Stream input=Assembly.GetExecutingAssembly().GetManifestResourceStream("Tongpin.Payload"))
    using(ZipArchive archive=new ZipArchive(input,ZipArchiveMode.Read)){
     string prefix=Path.GetFullPath(runtime)+Path.DirectorySeparatorChar;
     foreach(ZipArchiveEntry entry in archive.Entries){
      string dest=Path.GetFullPath(Path.Combine(runtime,entry.FullName));
      if(!dest.StartsWith(prefix,StringComparison.OrdinalIgnoreCase))throw new Exception(NativeText.Tr("运行资源路径无效"));
      if(entry.FullName.EndsWith("/")){Directory.CreateDirectory(dest);continue;}
      Directory.CreateDirectory(Path.GetDirectoryName(dest));
      using(Stream source=entry.Open())using(FileStream output=File.Create(dest))source.CopyTo(output);
     }
    }
    SetStatus(NativeText.Tr("正在自检运行文件…"));StartupAnimation.VerifyRuntime(runtime);
    File.WriteAllText(ready,BuildId);
   }
   if(startupTestOutput==null)StartupRepair.Ensure(runtime,SetStatus,()=>closing);
   if(closing)return;
   runtimeLease=File.Open(Path.Combine(runtime,".in-use"),FileMode.OpenOrCreate,FileAccess.ReadWrite,FileShare.Read);runtimePath=runtime;statusFile=Path.Combine(root,"status-"+Guid.NewGuid().ToString("N")+".json");
   ProcessStartInfo start=new ProcessStartInfo(Path.Combine(runtime,"node.exe"),"--max-old-space-size=128 \""+Path.Combine(runtime,"server.cjs")+"\" --status=\""+statusFile+"\"");
   start.WorkingDirectory=runtime;start.UseShellExecute=false;start.CreateNoWindow=true;start.RedirectStandardOutput=true;start.RedirectStandardError=true;start.StandardOutputEncoding=System.Text.Encoding.UTF8;start.StandardErrorEncoding=System.Text.Encoding.UTF8;
   start.EnvironmentVariables["UV_THREADPOOL_SIZE"]=Math.Min(16,Math.Max(4,Environment.ProcessorCount*2)).ToString();
   start.EnvironmentVariables["TONGPIN_DATA"]=dataPath;start.EnvironmentVariables["TONGPIN_EXE_DIR"]=String.IsNullOrEmpty(home)?Path.GetDirectoryName(Application.ExecutablePath):"";start.EnvironmentVariables["TONGPIN_PARENT_PID"]=Process.GetCurrentProcess().Id.ToString();
   engine=new Process();engine.StartInfo=start;
   engine.OutputDataReceived+=(s,e)=>{Log(e.Data);if(e.Data=="TONGPIN_QUIT_READY"&&!closing){quitting=true;try{BeginInvoke((Action)(()=>Close()));}catch{}}if(e.Data=="TONGPIN_RESTART_READY"&&!closing)try{BeginInvoke((Action)RestartApp);}catch{}};engine.ErrorDataReceived+=(s,e)=>Log(e.Data);
   if(closing){try{if(engine!=null&&!engine.HasExited)engine.Kill();}catch{}return;}
   engine.EnableRaisingEvents=true;engine.Exited+=(sender,e)=>{if(!closing&&!quitting&&IsHandleCreated)try{BeginInvoke((Action)(()=>{if(startupComplete)StartupFailure(new Exception(NativeText.Tr("后台服务已退出，请查看日志中的具体原因。")));}));}catch{}};engine.Start();job=new WinJob(engine);engine.BeginOutputReadLine();engine.BeginErrorReadLine();
   for(int i=0;i<36000;i++){if(IsServiceReady(statusFile))break;UpdateBootStatus(statusFile);if(engine.HasExited)throw new Exception(NativeText.Tr("声栖服务未能启动，请查看 ")+Path.Combine(root,"app.log"));if(closing){try{if(engine!=null&&!engine.HasExited)engine.Kill();}catch{}return;}Thread.Sleep(100);}
   if(!IsServiceReady(statusFile))throw new Exception(NativeText.Tr("频道资料准备超时，请查看日志。"));
   Dictionary<string,object> info=new JavaScriptSerializer().Deserialize<Dictionary<string,object>>(WindowsEnvironment.ReadStartupStatus(statusFile));
   url=(string)info["url"];token=(string)info["token"];Uri parsed=new Uri(url);
   if(parsed.Host!="127.0.0.1"||parsed.Scheme!="http")throw new Exception(NativeText.Tr("本地服务地址异常"));
   if(closing){try{if(engine!=null&&!engine.HasExited)engine.Kill();}catch{}return;}
   BeginInvoke((Action)FinishStartup);
  }catch(Exception ex){if(!closing&&!quitting&&IsHandleCreated)try{BeginInvoke((Action)(()=>StartupFailure(ex)));}catch{}}
 }
 static bool IsServiceReady(string file){try{return File.Exists(file)&&new JavaScriptSerializer().Deserialize<Dictionary<string,object>>(WindowsEnvironment.ReadStartupStatus(file)).ContainsKey("url");}catch{return false;}}
 void UpdateBootStatus(string file){try{var value=new JavaScriptSerializer().Deserialize<Dictionary<string,object>>(WindowsEnvironment.ReadStartupStatus(file));if(value.ContainsKey("message"))SetStatus((string)value["message"]);}catch{}}
 [System.Runtime.InteropServices.DllImport("user32.dll")]static extern bool PostMessage(IntPtr window,uint message,IntPtr w,IntPtr l);
 void RestartApp(){try{var helper=Path.Combine(runtimePath,"NativeShell.exe");var args="--restart "+Process.GetCurrentProcess().Id+" "+QuoteRestart(Application.ExecutablePath)+(startupTestOutput==null?"":" "+QuoteRestart((keepTestRunning?"--service-test=":"--startup-test=")+startupTestOutput+".restarted"));var start=new ProcessStartInfo(helper,args);start.UseShellExecute=false;start.CreateNoWindow=true;Process.Start(start);if(startupTestOutput==null){var window=FindWindow(null,NativeText.Tr("声栖 · 服务器管理"));if(window!=IntPtr.Zero)PostMessage(window,0x10,IntPtr.Zero,IntPtr.Zero);}Close();}catch(Exception error){StartupFailure(error);}}
 static string QuoteRestart(string value){if(value.Contains("\"")||value.Contains("\r")||value.Contains("\n"))throw new Exception(NativeText.Tr("程序路径无效"));return "\""+value+"\"";}
 void SetStatus(string value){if(!closing&&IsHandleCreated)BeginInvoke((Action)(()=>{status.Text=NativeText.Tr(value);boot.StatusText=status.Text;}));}
 void Log(string value){if(String.IsNullOrEmpty(value)||root==null)return;try{string f=Path.Combine(root,"app.log");if(File.Exists(f)&&new FileInfo(f).Length>512000)File.WriteAllText(f,"");File.AppendAllText(f,DateTime.Now.ToString("s")+" "+value+Environment.NewLine);}catch{}}
 [System.Runtime.InteropServices.DllImport("user32.dll",CharSet=System.Runtime.InteropServices.CharSet.Unicode)]static extern IntPtr FindWindow(string cls,string title);
 [System.Runtime.InteropServices.DllImport("user32.dll")]static extern bool ShowWindow(IntPtr window,int command);
 [System.Runtime.InteropServices.DllImport("user32.dll")]static extern bool SetForegroundWindow(IntPtr window);
 [System.Runtime.InteropServices.DllImport("user32.dll")]static extern bool IsWindow(IntPtr window);
 [System.Runtime.InteropServices.DllImport("user32.dll")]static extern int GetWindowLong(IntPtr window,int index);
 delegate bool EnumWindowProc(IntPtr hwnd,IntPtr param);
 [System.Runtime.InteropServices.DllImport("user32.dll")]static extern bool EnumWindows(EnumWindowProc callback,IntPtr param);
 [System.Runtime.InteropServices.DllImport("user32.dll")]static extern uint GetWindowThreadProcessId(IntPtr hwnd,out uint pid);
 [System.Runtime.InteropServices.DllImport("user32.dll",CharSet=System.Runtime.InteropServices.CharSet.Unicode)]static extern IntPtr GetProp(IntPtr h,string name);
 [System.Runtime.InteropServices.DllImport("user32.dll")]static extern bool AllowSetForegroundWindow(int pid);
 IntPtr OwnWindow(){if(serverWindow==null)return IntPtr.Zero;try{if(serverWindow.HasExited)return IntPtr.Zero;uint owned;if(managedWindowHandle!=IntPtr.Zero&&IsWindow(managedWindowHandle)&&GetProp(managedWindowHandle,"Tongpin.MainWindow.v1")!=IntPtr.Zero){GetWindowThreadProcessId(managedWindowHandle,out owned);if(owned==(uint)serverWindow.Id)return managedWindowHandle;}IntPtr result=IntPtr.Zero;EnumWindows((hwnd,param)=>{uint pid;GetWindowThreadProcessId(hwnd,out pid);if(pid==(uint)serverWindow.Id&&GetProp(hwnd,"Tongpin.MainWindow.v1")!=IntPtr.Zero){result=hwnd;return false;}return true;},IntPtr.Zero);return result;}catch{return IntPtr.Zero;}}
 void WatchWindow(Process child){
  if(openingTimer!=null)openingTimer.Dispose();var watcher=new System.Windows.Forms.Timer();openingTimer=watcher;watcher.Interval=30;DateTime fade=DateTime.MinValue;DateTime started=DateTime.UtcNow;string readyFile=windowReadyFile;
  watcher.Tick+=(sender,e)=>{if(closing){watcher.Dispose();return;}try{
   if(child.HasExited){watcher.Dispose();if(windowRetries++<1){Log("UI child exited before ready; retrying once: "+child.ExitCode);OpenChat(true);return;}StartupFailure(new Exception(NativeText.Tr("聊天窗口无法启动：")));return;}
   if((DateTime.UtcNow-started).TotalSeconds>75){watcher.Dispose();try{if(!child.HasExited)child.Kill();}catch{}StartupFailure(new TimeoutException(NativeText.Tr("界面初始化超时，请从托盘重新打开；后台与频道资料已保留。")));return;}if(readyFile==null||!File.Exists(readyFile)||boot.Elapsed<1800)return;
   var ready=new JavaScriptSerializer().Deserialize<Dictionary<string,object>>(File.ReadAllText(readyFile));if(!ready.ContainsKey("ready")||!Object.Equals(ready["ready"],true)){watcher.Dispose();StartupFailure(new Exception(ready.ContainsKey("error")?(string)ready["error"]:NativeText.Tr("界面初始化未完成。")));return;}
   if(ready.ContainsKey("hwnd"))managedWindowHandle=new IntPtr(Convert.ToInt64(ready["hwnd"]));if(fade==DateTime.MinValue){fade=DateTime.UtcNow;if(startupUiTestOutput==null)TopMost=true;File.WriteAllText(readyFile+".show","ready");}
   double left=1-(DateTime.UtcNow-fade).TotalMilliseconds/180;Opacity=startupUiTestOutput==null?Math.Max(0,left):0;
   if(left<=0&&File.Exists(readyFile+".shown")){watcher.Dispose();Hide();TopMost=false;Opacity=startupUiTestOutput==null?1:0;boot.StopAnimation();if(startupUiTestOutput!=null)File.WriteAllText(startupUiTestOutput,new JavaScriptSerializer().Serialize(new{pass=true,url=url,token=token,pid=Process.GetCurrentProcess().Id,uiPid=child.Id,readyFile=readyFile,elapsed=boot.Elapsed,loadingHidden=!Visible}));try{File.Delete(readyFile);File.Delete(readyFile+".shown");}catch{}}
  }catch(Exception error){watcher.Dispose();StartupFailure(error);}};watcher.Start();
 }
 void OpenChat(bool retry=false){
  if(String.IsNullOrEmpty(url))return;
  IntPtr existing=OwnWindow();if(existing!=IntPtr.Zero){AllowSetForegroundWindow(serverWindow.Id);PostMessage(existing,0x8048,IntPtr.Zero,IntPtr.Zero);SetForegroundWindow(existing);return;}
  try{
   if(serverWindow!=null&&!serverWindow.HasExited)return;
   if(!retry)windowRetries=0;failureShown=false;if(boot.Failed)boot.RestartAnimation();if(!Visible){boot.RestartAnimation();boot.StatusText=NativeText.Tr("自检完成，正在打开界面…");if(startupUiTestOutput==null)Opacity=1;Show();}
   var start=new ProcessStartInfo(Path.Combine(runtimePath,"ServerWindow.exe"),QuoteRestart(url)+" "+QuoteRestart(token)+" "+QuoteRestart(dataPath)+" "+Process.GetCurrentProcess().Id);start.UseShellExecute=false;start.CreateNoWindow=true;start.WindowStyle=ProcessWindowStyle.Normal;start.WorkingDirectory=runtimePath;bool transition=Visible;if(transition){windowReadyFile=Path.Combine(dataPath,".startup-window-"+Guid.NewGuid().ToString("N")+".json");start.Arguments+=" "+QuoteRestart("--ready-file="+windowReadyFile);}managedWindowHandle=IntPtr.Zero;serverWindow=Process.Start(start);if(windowJob!=null)windowJob.Dispose();windowJob=new WinJob(serverWindow);if(transition)WatchWindow(serverWindow);
  }catch(Exception ex){MessageBox.Show(NativeText.Tr("请在 Edge 或 Chrome 中打开：")+url+"\r\n"+ex.Message,NativeText.Tr("声栖"));}
 }
 void Stop(){
  if(closing)return;closing=true;var managedWindow=OwnWindow();if(managedWindow!=IntPtr.Zero)PostMessage(managedWindow,0x8047,IntPtr.Zero,IntPtr.Zero);if(tray!=null){tray.Visible=false;tray.Dispose();}
  if(engine!=null){try{if(!engine.HasExited){if(!String.IsNullOrEmpty(url)&&!String.IsNullOrEmpty(token)){HttpWebRequest request=(HttpWebRequest)WebRequest.Create(url+"/desktop/quit");request.Method="POST";request.Headers["X-Tongpin-Token"]=token;request.ContentLength=0;request.Timeout=1200;using(WebResponse response=request.GetResponse()){} }if(!engine.WaitForExit(2500))engine.Kill();}}catch{try{if(!engine.HasExited)engine.Kill();}catch{}}}
  if(openingTimer!=null)openingTimer.Dispose();try{if(windowReadyFile!=null){File.Delete(windowReadyFile);File.Delete(windowReadyFile+".show");File.Delete(windowReadyFile+".shown");}}catch{}if(boot!=null)boot.StopAnimation();try{if(serverWindow!=null&&!serverWindow.HasExited&&!serverWindow.WaitForExit(1500))serverWindow.Kill();}catch{}if(windowJob!=null)windowJob.Dispose();if(job!=null)job.Dispose();if(runtimeLease!=null)runtimeLease.Dispose();
  try{if(statusFile!=null&&File.Exists(statusFile))File.Delete(statusFile);}catch{}
 }

 static void SelfTest(string output){
  Process p=null;try{
   string home=Environment.GetEnvironmentVariable("TONGPIN_HOME")??Path.Combine(Path.GetTempPath(),"TongpinTest");
   Directory.CreateDirectory(home);string runtime=Path.Combine(home,"runtime");Directory.CreateDirectory(runtime);
   using(Stream input=Assembly.GetExecutingAssembly().GetManifestResourceStream("Tongpin.Payload"))
   using(ZipArchive zip=new ZipArchive(input,ZipArchiveMode.Read)){
    foreach(ZipArchiveEntry entry in zip.Entries){
     if(entry.FullName.EndsWith("/"))continue;
     string dest=Path.GetFullPath(Path.Combine(runtime,entry.FullName));if(!dest.StartsWith(Path.GetFullPath(runtime)+Path.DirectorySeparatorChar,StringComparison.OrdinalIgnoreCase))throw new Exception("Bad resource path");
     Directory.CreateDirectory(Path.GetDirectoryName(dest));using(Stream src=entry.Open())using(Stream dst=File.Create(dest))src.CopyTo(dst);
    }
   }
   if(!File.Exists(Path.Combine(runtime,"public","admin.js")))throw new Exception("Server management UI missing");
   CheckProcessCleanup(runtime,home);
   string state=Path.Combine(home,"state.json");ProcessStartInfo start=new ProcessStartInfo(Path.Combine(runtime,"node.exe"),"--max-old-space-size=128 \""+Path.Combine(runtime,"server.cjs")+"\" --status=\""+state+"\"");
   start.WorkingDirectory=runtime;start.UseShellExecute=false;start.CreateNoWindow=true;start.EnvironmentVariables["TONGPIN_NATIVE_WINDOW"]="1";start.EnvironmentVariables["TONGPIN_DATA"]=Path.Combine(home,"data");
   start.EnvironmentVariables["UV_THREADPOOL_SIZE"]=Math.Min(16,Math.Max(4,Environment.ProcessorCount*2)).ToString();
   p=Process.Start(start);
   for(int i=0;i<120&&!IsServiceReady(state);i++){if(p.HasExited)throw new Exception("Service exited");Thread.Sleep(100);}
   Dictionary<string,object> data=new JavaScriptSerializer().Deserialize<Dictionary<string,object>>(WindowsEnvironment.ReadStartupStatus(state));
   string address=(string)data["url"],secret=(string)data["token"];
   using(WebClient client=new WebClient()){client.Encoding=System.Text.Encoding.UTF8;
    string page=client.DownloadString(address),me=client.DownloadString(address+"/api/auth/me");
    client.Headers["Content-Type"]="application/json";client.Headers["X-Tongpin-Token"]=secret;
    string info=client.UploadString(address+"/desktop/rpc","{\"method\":\"info\",\"args\":[]}");
    if(!page.Contains("admin.js")||!info.Contains("\"serverHosted\":true")||!info.Contains("\"version\":\"0.7.0\""))throw new Exception("Server verification failed");
    var probe=new System.Net.Sockets.TcpListener(IPAddress.Loopback,0);probe.Start();int selectedPort=((IPEndPoint)probe.LocalEndpoint).Port;probe.Stop();
    client.Headers["Content-Type"]="application/json";client.Headers["X-Tongpin-Token"]=secret;
    client.UploadString(address+"/desktop/rpc","{\"method\":\"serverConfigure\",\"args\":[{\"address\":\"127.0.0.1\",\"port\":"+selectedPort+",\"externalPort\":"+selectedPort+"}]}");
    client.Headers["Content-Type"]="application/json";client.Headers["X-Tongpin-Token"]=secret;
    string created=client.UploadString(address+"/desktop/rpc","{\"method\":\"serverCreate\",\"args\":[{\"name\":\"EXE self-test room\"}]}");
    if(!created.Contains("TP1-")&&!created.Contains("TP3-"))throw new Exception("Invitation code verification failed");
    var createdData=new JavaScriptSerializer().Deserialize<Dictionary<string,object>>(created);var roomData=(Dictionary<string,object>)createdData["room"];
    client.Headers["Content-Type"]="application/json";client.Headers["X-Tongpin-Token"]=secret;
    client.UploadString(address+"/desktop/rpc","{\"method\":\"serverManage\",\"args\":[{\"id\":\""+(string)roomData["id"]+"\",\"action\":\"delete\"}]}");
    client.Headers["Content-Type"]="application/json";client.Headers["X-Tongpin-Token"]=secret;client.UploadString(address+"/desktop/quit","{}");
   }
   if(!p.WaitForExit(4000))throw new Exception("Shutdown timed out");
   File.WriteAllText(output,"{\"pass\":true,\"checks\":[\"EXE payload extraction\",\"bundled service\",\"server administration\",\"version 0.7.0\",\"page and API\",\"server endpoint and invitation code\",\"child process cleanup\",\"clean shutdown\"]}");
  }catch(Exception ex){File.WriteAllText(output,new JavaScriptSerializer().Serialize(new {pass=false,error=ex.ToString()}));}
  finally{try{if(p!=null&&!p.HasExited)p.Kill();}catch{}}
 }


 static void CheckProcessCleanup(string runtime,string home){
  string script=Path.Combine(home,"cleanup-check.cjs"),state=Path.Combine(home,"cleanup-child.txt");
  File.WriteAllText(script,"const cp=require('node:child_process').spawn(process.execPath,['-e','setInterval(()=>{},1000)'],{stdio:'ignore'});require('node:fs').writeFileSync(process.argv[2],String(cp.pid));setInterval(()=>{},1000);");
  Process parent=null;WinJob group=null;int child=0;
  try{var info=new ProcessStartInfo(Path.Combine(runtime,"node.exe"),"\""+script+"\" \""+state+"\"");info.UseShellExecute=false;info.CreateNoWindow=true;parent=Process.Start(info);group=new WinJob(parent);if(!group.Enabled)throw new Exception("Process group assignment failed");for(int i=0;i<60&&!File.Exists(state);i++)Thread.Sleep(50);if(!File.Exists(state))throw new Exception("Cleanup fixture did not start");child=Int32.Parse(File.ReadAllText(state));group.Dispose();if(!parent.WaitForExit(3000))throw new Exception("Parent cleanup failed");for(int i=0;i<60;i++){try{using(Process active=Process.GetProcessById(child)){if(active.HasExited)return;}}catch(ArgumentException){return;}Thread.Sleep(50);}throw new Exception("Child process cleanup failed");}
  finally{if(group!=null)group.Dispose();try{if(parent!=null&&!parent.HasExited)parent.Kill();}catch{}try{if(child>0)Process.GetProcessById(child).Kill();}catch{}}
 }
 sealed class WinJob : IDisposable{
  IntPtr handle;
  [System.Runtime.InteropServices.DllImport("kernel32.dll",CharSet=System.Runtime.InteropServices.CharSet.Unicode)]static extern IntPtr CreateJobObject(IntPtr attr,string name);
  [System.Runtime.InteropServices.DllImport("kernel32.dll")]static extern bool SetInformationJobObject(IntPtr job,int type,IntPtr info,uint size);
  [System.Runtime.InteropServices.DllImport("kernel32.dll")]static extern bool AssignProcessToJobObject(IntPtr job,IntPtr process);
  [System.Runtime.InteropServices.DllImport("kernel32.dll")]static extern bool CloseHandle(IntPtr handle);
  [System.Runtime.InteropServices.StructLayout(System.Runtime.InteropServices.LayoutKind.Sequential)]struct Basic{public long ProcessTime,JobTime;public uint Flags;public UIntPtr Min,Max;public uint Active;public UIntPtr Affinity;public uint Priority,Scheduling;}
  [System.Runtime.InteropServices.StructLayout(System.Runtime.InteropServices.LayoutKind.Sequential)]struct Io{public ulong A,B,C,D,E,F;}
  [System.Runtime.InteropServices.StructLayout(System.Runtime.InteropServices.LayoutKind.Sequential)]struct Extended{public Basic Basic;public Io Io;public UIntPtr ProcessMemory,JobMemory,PeakProcess,PeakJob;}
  public bool Enabled{get{return handle!=IntPtr.Zero;}}
  public WinJob(Process process){handle=CreateJobObject(IntPtr.Zero,null);if(handle==IntPtr.Zero)return;Extended info=new Extended();info.Basic.Flags=0x2000;int size=System.Runtime.InteropServices.Marshal.SizeOf(info);IntPtr pointer=System.Runtime.InteropServices.Marshal.AllocHGlobal(size);try{System.Runtime.InteropServices.Marshal.StructureToPtr(info,pointer,false);if(!SetInformationJobObject(handle,9,pointer,(uint)size)||!AssignProcessToJobObject(handle,process.Handle)){CloseHandle(handle);handle=IntPtr.Zero;}}finally{System.Runtime.InteropServices.Marshal.FreeHGlobal(pointer);}}
  public void Dispose(){if(handle!=IntPtr.Zero){CloseHandle(handle);handle=IntPtr.Zero;}}
 }

}



