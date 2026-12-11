using System;
using System.IO;
using System.Linq;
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
[assembly:AssemblyTitle("声栖 · GitHub 版客户端")]
[assembly:AssemblyProduct("声栖")]
[assembly:AssemblyVersion("0.7.0.0")]
[assembly:AssemblyFileVersion("0.7.0.0")]
class TongpinLauncher : Form {
 const string BuildId="PAYLOAD_HASH";
 Label status;static string startupUiTestOutput;StartupAnimation boot;System.Windows.Forms.Timer openingTimer;string windowReadyFile;
 string runtimePath;
 static string launcherTestOutput;
 bool startupComplete;
 bool failureShown;
 NotifyIcon tray;
 WinJob job,windowJob;
 Process engine,chatWindow;
 string url,token,root,dataPath,statusFile;
 bool closing=false;
 static Mutex mutex;static EventWaitHandle openRequest,uninstallRequest;System.Windows.Forms.Timer reopenTimer;int windowRetries=0;IntPtr managedWindowHandle=IntPtr.Zero;
 [STAThread] static void Main(string[] args){if(args.Length>0&&args[0].StartsWith("--ui-start-test=")){startupUiTestOutput=args[0].Substring(16);Environment.SetEnvironmentVariable("TONGPIN_STARTUP_UI_TEST","1");}if(args.Length>0&&args[0].StartsWith("--verify-runtime=")){try{StartupAnimation.VerifyRuntime(args[0].Substring(17));Environment.Exit(0);}catch{Environment.Exit(23);}return;}if(args.Length>0&&args[0].StartsWith("--launcher-test="))launcherTestOutput=args[0].Substring(16);if(args.Length>0&&args[0].StartsWith("--selftest=")){SelfTest(args[0].Substring(11));return;}
  AttachmentTaskbar.Initialize();
  if(args.Length==1)StoreInvite(args[0]);
  bool created;
  mutex=new Mutex(true,"Local\\GardenerSoundRoostHostLauncherV040"+((launcherTestOutput==null&&startupUiTestOutput==null)?"":"-test-"+Guid.NewGuid().ToString("N")),out created);
  Application.EnableVisualStyles();Application.SetCompatibleTextRenderingDefault(false);
  if(!created){try{using(var signal=EventWaitHandle.OpenExisting("Local\\GardenerSoundRoostOpenClient")){signal.Set();return;}}catch{}MessageBox.Show(NativeText.Tr("声栖已在运行（可能是旧版）。请先退出任务栏中的启动器，再打开新版。"),NativeText.Tr("声栖"));return;}
  openRequest=new EventWaitHandle(false,EventResetMode.AutoReset,"Local\\GardenerSoundRoostOpenClient"+((launcherTestOutput==null&&startupUiTestOutput==null)?"":"-test-"+Process.GetCurrentProcess().Id));
  if(launcherTestOutput==null&&startupUiTestOutput==null)uninstallRequest=new EventWaitHandle(false,EventResetMode.AutoReset,@"Local\GardenerSoundRoostCloseForUninstall");
  Application.Run(new TongpinLauncher());
  if(uninstallRequest!=null)uninstallRequest.Dispose();
  mutex.ReleaseMutex();
 }
 static void StoreInvite(string argument){
  var match=System.Text.RegularExpressions.Regex.Match(argument??"",@"\Asoundroost://join(?:/|\?invite=)(TP[45]-[LPS]-[a-z0-9_-]{30,520})/?\z",System.Text.RegularExpressions.RegexOptions.IgnoreCase);
  if(!match.Success)return;
  try{
   string home=Environment.GetEnvironmentVariable("TONGPIN_HOME");
   string folder=String.IsNullOrEmpty(home)?Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),"GardenerSoundRoost"):Path.Combine(home,"data");
   Directory.CreateDirectory(folder);
   string file=Path.Combine(folder,"pending-invite.txt"),temp=file+"."+Guid.NewGuid().ToString("N");
   File.WriteAllText(temp,match.Groups[1].Value,new System.Text.UTF8Encoding(false));
   try{if(File.Exists(file))File.Replace(temp,file,null);else File.Move(temp,file);}finally{if(File.Exists(temp))File.Delete(temp);}
  }catch{}
 }
 static void RegisterInviteProtocol(){
  if(launcherTestOutput!=null||startupUiTestOutput!=null||!String.IsNullOrEmpty(Environment.GetEnvironmentVariable("TONGPIN_HOME")))return;
  try{using(var key=Microsoft.Win32.Registry.CurrentUser.CreateSubKey(@"Software\Classes\soundroost")){
   key.SetValue("","URL:Sound Roost invitation");key.SetValue("URL Protocol","");
   using(var command=key.CreateSubKey(@"shell\open\command"))command.SetValue("",QuoteRestart(Application.ExecutablePath)+" \"%1\"");
  }}catch{}
 }
 TongpinLauncher(){NativeText.Initialize(false);
  Text=NativeText.Tr("声栖 · 客户端");AutoScaleDimensions=new SizeF(96,96);AutoScaleMode=AutoScaleMode.Dpi;ClientSize=new Size(510,300);FormBorderStyle=FormBorderStyle.None;MaximizeBox=false;StartPosition=FormStartPosition.CenterScreen;
  BackColor=Color.FromArgb(23,29,24);ForeColor=Color.FromArgb(225,237,213);Font=new Font("Microsoft YaHei UI",9);
  try{Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);}catch{}
  status=new Label();status.Text=NativeText.Tr("正在准备频道资料…");boot=new StartupAnimation();boot.StatusText=status.Text;Controls.Add(boot);
  tray=new NotifyIcon();tray.Icon=Icon??SystemIcons.Application;tray.Text=NativeText.Tr("声栖 · 客户端");var menu=new ContextMenuStrip();menu.Items.Add(NativeText.Tr("打开聊天"),null,(sender,e)=>OpenChat());menu.Items.Add(NativeText.Tr("退出客户端"),null,(sender,e)=>Close());tray.ContextMenuStrip=menu;tray.DoubleClick+=(sender,e)=>OpenChat();var languageTimer=new System.Windows.Forms.Timer();languageTimer.Interval=2000;languageTimer.Tick+=(sender,e)=>{NativeText.Initialize(false);Text=NativeText.Tr("声栖 · 客户端");tray.Text=Text;menu.Items[0].Text=NativeText.Tr("打开聊天");menu.Items[1].Text=NativeText.Tr("退出客户端");};languageTimer.Start();FormClosed+=(sender,e)=>languageTimer.Dispose();
  if(launcherTestOutput!=null||startupUiTestOutput!=null){ShowInTaskbar=false;Opacity=0;}
  reopenTimer=new System.Windows.Forms.Timer();reopenTimer.Interval=300;reopenTimer.Tick+=(sender,e)=>{if(uninstallRequest!=null&&uninstallRequest.WaitOne(0)){Close();return;}if(openRequest!=null&&openRequest.WaitOne(0)&&startupComplete)OpenChat();};reopenTimer.Start();FormClosed+=(sender,e)=>{reopenTimer.Dispose();if(openRequest!=null)openRequest.Dispose();};
  Shown+=(sender,e)=>ThreadPool.QueueUserWorkItem(Setup);FormClosing+=(sender,e)=>Stop();
 }
 void FinishStartup(){if(closing)return;startupComplete=true;tray.Visible=true;if(launcherTestOutput!=null){Hide();boot.StopAnimation();File.WriteAllText(launcherTestOutput,new JavaScriptSerializer().Serialize(new {url=url,token=token,pid=Process.GetCurrentProcess().Id,version=Assembly.GetExecutingAssembly().GetName().Version.ToString(),loadingHidden=!Visible}));return;}OpenChat();}
 void OpenUninstaller(){
  try{
   string source=Path.Combine(runtimePath,"Uninstall.exe"),folder=Path.GetDirectoryName(Application.ExecutablePath),helper=Path.Combine(folder,"Uninstall.exe");
   if(!File.Exists(helper)||!File.ReadAllBytes(source).SequenceEqual(File.ReadAllBytes(helper)))File.Copy(source,helper,true);
   Process.Start(new ProcessStartInfo(helper,"--client "+QuoteRestart(Application.ExecutablePath)){UseShellExecute=false});
  }catch(Exception error){MessageBox.Show(error.Message,"声栖卸载",MessageBoxButtons.OK,MessageBoxIcon.Error);}
 }
 void StartupFailure(Exception error){if(closing||failureShown)return;failureShown=true;Log(error.ToString());if(launcherTestOutput!=null){File.WriteAllText(launcherTestOutput,new JavaScriptSerializer().Serialize(new {error=error.Message}));Close();return;}tray.Visible=startupComplete;ShowInTaskbar=true;Opacity=1;Show();boot.Failed=true;boot.StatusText=NativeText.Tr("启动失败：")+error.Message;boot.StopAnimation();if(!StartupRepair.OfferHelp(this,error))MessageBox.Show(error.Message,NativeText.Tr("声栖启动失败"),MessageBoxButtons.OK,MessageBoxIcon.Error);}

 FileStream runtimeLease;
 void Setup(object state){
  try{
   string home=Environment.GetEnvironmentVariable("TONGPIN_HOME");
   root=String.IsNullOrEmpty(home)?Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"GardenerSoundRoost"):home;
   dataPath=String.IsNullOrEmpty(home)?Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),"GardenerSoundRoost"):Path.Combine(home,"data");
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
   if(NormalizeVersionName(runtime))return;
   if(launcherTestOutput==null)StartupRepair.Ensure(runtime,SetStatus,()=>closing);
   if(closing)return;
   runtimeLease=File.Open(Path.Combine(runtime,".in-use"),FileMode.OpenOrCreate,FileAccess.ReadWrite,FileShare.Read);runtimePath=runtime;
   RegisterInviteProtocol();
   statusFile=Path.Combine(root,"status-"+Guid.NewGuid().ToString("N")+".json");
   ProcessStartInfo start=new ProcessStartInfo(Path.Combine(runtime,"node.exe"),"--max-old-space-size=128 \""+Path.Combine(runtime,"host.cjs")+"\" --status=\""+statusFile+"\"");
   start.WorkingDirectory=runtime;start.UseShellExecute=false;start.EnvironmentVariables["TONGPIN_SYSTEM_LANGUAGE"]=NativeText.SystemLanguage();start.CreateNoWindow=true;start.RedirectStandardOutput=true;start.RedirectStandardError=true;start.StandardOutputEncoding=System.Text.Encoding.UTF8;start.StandardErrorEncoding=System.Text.Encoding.UTF8;
   start.EnvironmentVariables["TONGPIN_EXECUTABLE"]=Application.ExecutablePath;start.EnvironmentVariables["TONGPIN_NATIVE_WINDOW"]="1";start.EnvironmentVariables["TONGPIN_DATA"]=dataPath;start.EnvironmentVariables["TONGPIN_PARENT_PID"]=Process.GetCurrentProcess().Id.ToString();
   engine=new Process();engine.StartInfo=start;
   engine.OutputDataReceived+=(s,e)=>{Log(e.Data);if(e.Data=="TONGPIN_RESTART_READY"&&!closing)try{BeginInvoke((Action)RestartApp);}catch{}if(e.Data=="TONGPIN_UPDATE_READY"&&!closing)try{BeginInvoke((Action)ApplyUpdate);}catch{}if(e.Data=="TONGPIN_UNINSTALL_OPEN"&&!closing)try{BeginInvoke((Action)OpenUninstaller);}catch{}};engine.ErrorDataReceived+=(s,e)=>Log(e.Data);
   if(closing){try{if(engine!=null&&!engine.HasExited)engine.Kill();}catch{}return;}
   engine.EnableRaisingEvents=true;engine.Exited+=(sender,e)=>{if(!closing&&IsHandleCreated)try{BeginInvoke((Action)(()=>{if(startupComplete){if(engine.ExitCode==0)Close();else StartupFailure(new Exception(NativeText.Tr("客户端后台已退出，请查看日志。")));}}));}catch{}};engine.Start();job=new WinJob(engine);engine.BeginOutputReadLine();engine.BeginErrorReadLine();
   for(int i=0;i<36000;i++){if(IsServiceReady(statusFile))break;UpdateBootStatus(statusFile);if(engine.HasExited)throw new Exception(NativeText.Tr("声栖服务未能启动，请查看 ")+Path.Combine(root,"app.log"));if(closing){try{if(engine!=null&&!engine.HasExited)engine.Kill();}catch{}return;}Thread.Sleep(100);}
   if(!IsServiceReady(statusFile))throw new Exception(NativeText.Tr("频道资料准备超时，请查看日志。"));
   Dictionary<string,object> info=new JavaScriptSerializer().Deserialize<Dictionary<string,object>>(WindowsEnvironment.ReadStartupStatus(statusFile));
   url=(string)info["url"];token=(string)info["token"];Uri parsed=new Uri(url);
   if(parsed.Host!="127.0.0.1"||parsed.Scheme!="http")throw new Exception(NativeText.Tr("本地服务地址异常"));
   if(closing){try{if(engine!=null&&!engine.HasExited)engine.Kill();}catch{}return;}
   BeginInvoke((Action)FinishStartup);
  }catch(Exception ex){if(!closing)try{BeginInvoke((Action)(()=>StartupFailure(ex)));}catch{}}
 }
 bool NormalizeVersionName(string runtime){
  if(Environment.GetEnvironmentVariable("TONGPIN_SKIP_NAME_NORMALIZE")=="1")return false;
  var match=System.Text.RegularExpressions.Regex.Match(Path.GetFileName(Application.ExecutablePath),@"^(声栖|Tongpin)([-_ ]+)([0-9]+(?:\.[0-9]+){1,3})(.*\.exe)$",System.Text.RegularExpressions.RegexOptions.IgnoreCase);
  if(!match.Success||match.Groups[3].Value==Assembly.GetExecutingAssembly().GetName().Version.ToString(3))return false;
  string restart=launcherTestOutput!=null?"--launcher-test="+launcherTestOutput:startupUiTestOutput!=null?"--ui-start-test="+startupUiTestOutput:null;
  var start=new ProcessStartInfo(Path.Combine(runtime,"NativeShell.exe"),"--rename-version "+Process.GetCurrentProcess().Id+" "+QuoteRestart(Application.ExecutablePath)+(restart==null?"":" "+QuoteRestart(restart)));start.UseShellExecute=false;start.CreateNoWindow=true;Process.Start(start);BeginInvoke((Action)(()=>Close()));return true;
 }
 static bool IsServiceReady(string file){try{return File.Exists(file)&&new JavaScriptSerializer().Deserialize<Dictionary<string,object>>(WindowsEnvironment.ReadStartupStatus(file)).ContainsKey("url");}catch{return false;}}
 void UpdateBootStatus(string file){try{var value=new JavaScriptSerializer().Deserialize<Dictionary<string,object>>(WindowsEnvironment.ReadStartupStatus(file));if(value.ContainsKey("message"))SetStatus((string)value["message"]);}catch{}}
 void RestartApp(){try{var helper=Path.Combine(runtimePath,"NativeShell.exe");var args="--restart "+Process.GetCurrentProcess().Id+" "+QuoteRestart(Application.ExecutablePath)+(launcherTestOutput==null?"":" "+QuoteRestart("--launcher-test="+launcherTestOutput+".restarted"));var start=new ProcessStartInfo(helper,args);start.UseShellExecute=false;start.EnvironmentVariables["TONGPIN_SYSTEM_LANGUAGE"]=NativeText.SystemLanguage();start.CreateNoWindow=true;Process.Start(start);Close();}catch(Exception error){StartupFailure(error);}}
 static string QuoteRestart(string value){if(value.Contains("\"")||value.Contains("\r")||value.Contains("\n"))throw new Exception(NativeText.Tr("程序路径无效"));return "\""+value+"\"";}
 void SetStatus(string value){if(!closing&&IsHandleCreated)BeginInvoke((Action)(()=>{status.Text=NativeText.Tr(value);boot.StatusText=status.Text;}));}
 void Log(string value){if(String.IsNullOrEmpty(value)||root==null)return;try{string f=Path.Combine(root,"app.log");if(File.Exists(f)&&new FileInfo(f).Length>512000)File.WriteAllText(f,"");File.AppendAllText(f,DateTime.Now.ToString("s")+" "+value+Environment.NewLine);}catch{}}
 [System.Runtime.InteropServices.DllImport("user32.dll",CharSet=System.Runtime.InteropServices.CharSet.Unicode)]static extern IntPtr FindWindow(string cls,string title);
 [System.Runtime.InteropServices.DllImport("user32.dll")]static extern bool ShowWindow(IntPtr window,int command);
 [System.Runtime.InteropServices.DllImport("user32.dll")]static extern bool SetForegroundWindow(IntPtr window);
 [System.Runtime.InteropServices.DllImport("user32.dll")]static extern bool IsWindow(IntPtr window);
 [System.Runtime.InteropServices.DllImport("user32.dll")]static extern int GetWindowLong(IntPtr window,int index);
 delegate bool WindowVisitor(IntPtr hwnd,IntPtr param);
 [System.Runtime.InteropServices.DllImport("user32.dll")]static extern bool EnumWindows(WindowVisitor callback,IntPtr param);
 [System.Runtime.InteropServices.DllImport("user32.dll")]static extern uint GetWindowThreadProcessId(IntPtr hwnd,out uint pid);
 [System.Runtime.InteropServices.DllImport("user32.dll",CharSet=System.Runtime.InteropServices.CharSet.Unicode)]static extern IntPtr GetProp(IntPtr h,string name);
 [System.Runtime.InteropServices.DllImport("user32.dll")]static extern bool AllowSetForegroundWindow(int pid);
 IntPtr FindChatWindow(){if(chatWindow==null)return IntPtr.Zero;try{if(chatWindow.HasExited)return IntPtr.Zero;uint owned;if(managedWindowHandle!=IntPtr.Zero&&IsWindow(managedWindowHandle)&&GetProp(managedWindowHandle,"Tongpin.MainWindow.v1")!=IntPtr.Zero){GetWindowThreadProcessId(managedWindowHandle,out owned);if(owned==(uint)chatWindow.Id)return managedWindowHandle;}IntPtr result=IntPtr.Zero;EnumWindows((hwnd,param)=>{uint pid;GetWindowThreadProcessId(hwnd,out pid);if(pid==(uint)chatWindow.Id&&GetProp(hwnd,"Tongpin.MainWindow.v1")!=IntPtr.Zero){result=hwnd;return false;}return true;},IntPtr.Zero);return result;}catch{return IntPtr.Zero;}}
 void WatchWindow(Process child){
  if(openingTimer!=null)openingTimer.Dispose();var watcher=new System.Windows.Forms.Timer();openingTimer=watcher;watcher.Interval=30;DateTime fade=DateTime.MinValue;DateTime started=DateTime.UtcNow;string readyFile=windowReadyFile;
  watcher.Tick+=(sender,e)=>{if(closing){watcher.Dispose();return;}try{
   if(child.HasExited){watcher.Dispose();if(windowRetries++<1){Log("UI child exited before ready; retrying once: "+child.ExitCode);OpenChat(true);return;}StartupFailure(new Exception(NativeText.Tr("聊天窗口无法启动：")));return;}
   if((DateTime.UtcNow-started).TotalSeconds>75){watcher.Dispose();try{if(!child.HasExited)child.Kill();}catch{}StartupFailure(new TimeoutException(NativeText.Tr("界面初始化超时，请从托盘重新打开；后台与频道资料已保留。")));return;}if(readyFile==null||!File.Exists(readyFile)||boot.Elapsed<1800)return;
   var ready=new JavaScriptSerializer().Deserialize<Dictionary<string,object>>(File.ReadAllText(readyFile));if(!ready.ContainsKey("ready")||!Object.Equals(ready["ready"],true)){watcher.Dispose();StartupFailure(new Exception(ready.ContainsKey("error")?(string)ready["error"]:NativeText.Tr("界面初始化未完成。")));return;}
   if(ready.ContainsKey("hwnd"))managedWindowHandle=new IntPtr(Convert.ToInt64(ready["hwnd"]));if(fade==DateTime.MinValue){fade=DateTime.UtcNow;if(startupUiTestOutput==null)TopMost=true;File.WriteAllText(readyFile+".show","ready");}
   double left=1-(DateTime.UtcNow-fade).TotalMilliseconds/180;Opacity=startupUiTestOutput==null?Math.Max(0,left):0;
   if(left<=0&&File.Exists(readyFile+".shown")){watcher.Dispose();Hide();FinishUpdateCleanup();TopMost=false;Opacity=startupUiTestOutput==null?1:0;boot.StopAnimation();if(startupUiTestOutput!=null)File.WriteAllText(startupUiTestOutput,new JavaScriptSerializer().Serialize(new{pass=true,url=url,token=token,pid=Process.GetCurrentProcess().Id,uiPid=child.Id,readyFile=readyFile,elapsed=boot.Elapsed,loadingHidden=!Visible,accountState=ready.ContainsKey("accountState")?ready["accountState"]:null}));try{File.Delete(readyFile);File.Delete(readyFile+".shown");}catch{}}
  }catch(Exception error){watcher.Dispose();StartupFailure(error);}};watcher.Start();
 }
 bool updateCleanupStarted;
 void FinishUpdateCleanup(){if(updateCleanupStarted)return;updateCleanupStarted=true;try{var start=new ProcessStartInfo(Path.Combine(runtimePath,"NativeShell.exe"),"--finish-update "+QuoteArgument(Application.ExecutablePath));start.UseShellExecute=false;start.CreateNoWindow=true;start.WindowStyle=ProcessWindowStyle.Hidden;using(var cleanup=Process.Start(start)){} }catch(Exception error){Log("Update backup cleanup deferred: "+error.Message);}}
 void OpenChat(bool retry=false){
  if(String.IsNullOrEmpty(url))return;
  IntPtr existing=FindChatWindow();if(existing!=IntPtr.Zero){AllowSetForegroundWindow(chatWindow.Id);PostMessage(existing,0x8048,IntPtr.Zero,IntPtr.Zero);SetForegroundWindow(existing);return;}
  try{
   if(chatWindow!=null&&!chatWindow.HasExited)return;
   if(!retry)windowRetries=0;failureShown=false;if(boot.Failed)boot.RestartAnimation();if(!Visible){boot.RestartAnimation();if(startupUiTestOutput==null)Opacity=1;Show();}boot.StatusText=NativeText.Tr("自检完成，正在载入账号…");
   var start=new ProcessStartInfo(Path.Combine(runtimePath,"ChatWindow.exe"),QuoteArgument(url)+" "+QuoteArgument(token)+" "+QuoteArgument(dataPath)+" "+Process.GetCurrentProcess().Id);start.UseShellExecute=false;start.EnvironmentVariables["TONGPIN_SYSTEM_LANGUAGE"]=NativeText.SystemLanguage();start.CreateNoWindow=true;start.WindowStyle=ProcessWindowStyle.Normal;start.WorkingDirectory=runtimePath;bool transition=Visible;if(transition){windowReadyFile=Path.Combine(dataPath,".startup-window-"+Guid.NewGuid().ToString("N")+".json");start.Arguments+=" "+QuoteArgument("--ready-file="+windowReadyFile);}managedWindowHandle=IntPtr.Zero;chatWindow=Process.Start(start);if(windowJob!=null)windowJob.Dispose();windowJob=new WinJob(chatWindow);if(transition)WatchWindow(chatWindow);
  }catch(Exception ex){boot.Failed=true;boot.StopAnimation();MessageBox.Show(NativeText.Tr("请在 Edge 或 Chrome 中打开：")+url+"\r\n"+ex.Message,NativeText.Tr("声栖"));}
 }
 static string QuoteArgument(string value){if(value.Contains("\"")||value.Contains("\r")||value.Contains("\n"))throw new Exception(NativeText.Tr("无效的更新路径"));return "\""+value+"\"";}
 [System.Runtime.InteropServices.DllImport("user32.dll")]static extern bool PostMessage(IntPtr window,uint message,IntPtr w,IntPtr l);
 void ApplyUpdate(){try{var data=new JavaScriptSerializer().Deserialize<Dictionary<string,object>>(File.ReadAllText(statusFile+".update"));string file=Path.GetFullPath((string)data["path"]),expected=(string)data["sha256"];string prefix=Path.GetFullPath(Path.Combine(dataPath,"updates"))+Path.DirectorySeparatorChar;if(!file.StartsWith(prefix,StringComparison.OrdinalIgnoreCase)||!file.EndsWith(".exe",StringComparison.OrdinalIgnoreCase)||!System.Text.RegularExpressions.Regex.IsMatch(expected,"^[a-f0-9]{64}$"))throw new Exception(NativeText.Tr("更新文件路径无效"));using(var input=File.OpenRead(file))using(var hash=System.Security.Cryptography.SHA256.Create()){string actual=BitConverter.ToString(hash.ComputeHash(input)).Replace("-","").ToLowerInvariant();if(actual!=expected)throw new Exception(NativeText.Tr("更新文件校验失败"));}string args="--install "+Process.GetCurrentProcess().Id+" "+QuoteArgument(Application.ExecutablePath)+" "+QuoteArgument(file)+" "+expected+(launcherTestOutput==null?"":" "+QuoteArgument(launcherTestOutput+".updated"));var start=new ProcessStartInfo(Path.Combine(runtimePath,"NativeShell.exe"),args);start.UseShellExecute=false;start.EnvironmentVariables["TONGPIN_SYSTEM_LANGUAGE"]=NativeText.SystemLanguage();start.CreateNoWindow=true;Process.Start(start);if(launcherTestOutput==null){IntPtr window=FindChatWindow();if(window!=IntPtr.Zero){PostMessage(window,0x8047,IntPtr.Zero,IntPtr.Zero);for(int i=0;i<20&&FindChatWindow()!=IntPtr.Zero;i++)Thread.Sleep(50);}}Close();}catch(Exception error){StartupFailure(error);}}
 void Stop(){
  if(closing)return;closing=true;IntPtr chat=launcherTestOutput==null?FindChatWindow():IntPtr.Zero;if(chat!=IntPtr.Zero)PostMessage(chat,0x8047,IntPtr.Zero,IntPtr.Zero);if(tray!=null){tray.Visible=false;tray.Dispose();}
  if(engine!=null){try{if(!engine.HasExited){if(!String.IsNullOrEmpty(url)&&!String.IsNullOrEmpty(token)){HttpWebRequest request=(HttpWebRequest)WebRequest.Create(url+"/desktop/quit");request.Method="POST";request.Headers["X-Tongpin-Token"]=token;request.ContentLength=0;request.Timeout=1200;using(WebResponse response=request.GetResponse()){} }if(!engine.WaitForExit(2500))engine.Kill();}}catch{try{if(!engine.HasExited)engine.Kill();}catch{}}}
  if(openingTimer!=null)openingTimer.Dispose();try{if(windowReadyFile!=null){File.Delete(windowReadyFile);File.Delete(windowReadyFile+".show");File.Delete(windowReadyFile+".shown");}}catch{}if(boot!=null)boot.StopAnimation();try{if(chatWindow!=null&&!chatWindow.HasExited&&!chatWindow.WaitForExit(1500))chatWindow.Kill();}catch{}if(windowJob!=null)windowJob.Dispose();if(job!=null)job.Dispose();if(runtimeLease!=null)runtimeLease.Dispose();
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
   if(!File.Exists(Path.Combine(runtime,"AccountVault.exe")))throw new Exception("Session protection component missing");
   if(File.Exists(Path.Combine(runtime,"cloudflared.exe")))throw new Exception("Public release must omit the tunnel executable");
   if(!File.Exists(Path.Combine(runtime,"ProcessAudio.exe")))throw new Exception("Application audio component missing");
   CheckProcessCleanup(runtime,home);
   string state=Path.Combine(home,"state.json");ProcessStartInfo start=new ProcessStartInfo(Path.Combine(runtime,"node.exe"),"--max-old-space-size=128 \""+Path.Combine(runtime,"host.cjs")+"\" --status=\""+state+"\"");
   start.WorkingDirectory=runtime;start.UseShellExecute=false;start.EnvironmentVariables["TONGPIN_SYSTEM_LANGUAGE"]=NativeText.SystemLanguage();start.CreateNoWindow=true;start.EnvironmentVariables["TONGPIN_NATIVE_WINDOW"]="1";start.EnvironmentVariables["TONGPIN_DATA"]=Path.Combine(home,"data");
   p=Process.Start(start);
   for(int i=0;i<120&&!IsServiceReady(state);i++){if(p.HasExited)throw new Exception("Service exited");Thread.Sleep(100);}
   Dictionary<string,object> data=new JavaScriptSerializer().Deserialize<Dictionary<string,object>>(WindowsEnvironment.ReadStartupStatus(state));
   string address=(string)data["url"],secret=(string)data["token"];
   using(WebClient client=new WebClient()){client.Encoding=System.Text.Encoding.UTF8;
    string page=client.DownloadString(address),me=client.DownloadString(address+"/api/auth/me");
    client.Headers["Content-Type"]="application/json";client.Headers["X-Tongpin-Token"]=secret;
    string info=client.UploadString(address+"/desktop/rpc","{\"method\":\"info\",\"args\":[]}");
    if(!page.Contains("desktop-bridge.js")||!me.Contains("\"user\":null")||!info.Contains("\"port\":")||!info.Contains("\"version\":\"0.7.0\""))throw new Exception("HTTP verification failed");
    client.Headers["Content-Type"]="application/json";client.Headers["X-Tongpin-Token"]=secret;
    string sources=client.UploadString(address+"/desktop/rpc","{\"method\":\"listMusicSources\",\"args\":[]}");
    if(!sources.Contains("\"supported\""))throw new Exception("Native audio helper verification failed");
    var probe=new System.Net.Sockets.TcpListener(IPAddress.Loopback,0);probe.Start();int selectedPort=((IPEndPoint)probe.LocalEndpoint).Port;probe.Stop();
    client.Headers["Content-Type"]="application/json";client.Headers["X-Tongpin-Token"]=secret;
    string ports=client.UploadString(address+"/desktop/rpc","{\"method\":\"changePorts\",\"args\":[{\"port\":"+selectedPort+",\"externalPort\":60001}]}");
    if(!ports.Contains("\"port\":"+selectedPort)||!ports.Contains("\"externalPort\":60001"))throw new Exception("Custom port verification failed");
    client.Headers["Content-Type"]="application/json";client.Headers["X-Tongpin-Token"]=secret;client.UploadString(address+"/desktop/quit","{}");
   }
   if(!p.WaitForExit(4000))throw new Exception("Shutdown timed out");
   File.WriteAllText(output,"{\"pass\":true,\"checks\":[\"EXE payload extraction\",\"bundled service\",\"native audio helper\",\"version 0.7.0\",\"page and API\",\"custom listening and external ports\",\"child process cleanup\",\"clean shutdown\"]}");
  }catch(Exception ex){File.WriteAllText(output,new JavaScriptSerializer().Serialize(new {pass=false,error=ex.ToString()}));}
  finally{try{if(p!=null&&!p.HasExited)p.Kill();}catch{}}
 }


 static void CheckProcessCleanup(string runtime,string home){
  string script=Path.Combine(home,"cleanup-check.cjs"),state=Path.Combine(home,"cleanup-child.txt");
  File.WriteAllText(script,"const cp=require('node:child_process').spawn(process.execPath,['-e','setInterval(()=>{},1000)'],{stdio:'ignore'});require('node:fs').writeFileSync(process.argv[2],String(cp.pid));setInterval(()=>{},1000);");
  Process parent=null;WinJob group=null;int child=0;
  try{var info=new ProcessStartInfo(Path.Combine(runtime,"node.exe"),"\""+script+"\" \""+state+"\"");info.UseShellExecute=false;info.EnvironmentVariables["TONGPIN_SYSTEM_LANGUAGE"]=NativeText.SystemLanguage();info.CreateNoWindow=true;parent=Process.Start(info);group=new WinJob(parent);if(!group.Enabled)throw new Exception("Process group assignment failed");for(int i=0;i<60&&!File.Exists(state);i++)Thread.Sleep(50);if(!File.Exists(state))throw new Exception("Cleanup fixture did not start");child=Int32.Parse(File.ReadAllText(state));group.Dispose();if(!parent.WaitForExit(3000))throw new Exception("Parent cleanup failed");for(int i=0;i<60;i++){try{using(Process active=Process.GetProcessById(child)){if(active.HasExited)return;}}catch(ArgumentException){return;}Thread.Sleep(50);}throw new Exception("Child process cleanup failed");}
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


