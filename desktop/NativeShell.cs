using System;using System.IO;using System.Text;using System.Diagnostics;using System.Threading;using System.Security.Cryptography;using System.Web.Script.Serialization;using System.Windows.Forms;using System.Runtime.InteropServices;
class NativeShell{
 [StructLayout(LayoutKind.Sequential)]struct INPUT{public uint type;public InputUnion data;}
 [StructLayout(LayoutKind.Explicit)]struct InputUnion{[FieldOffset(0)]public KEYBDINPUT keyboard;[FieldOffset(0)]public MOUSEINPUT mouse;}
 [StructLayout(LayoutKind.Sequential)]struct KEYBDINPUT{public ushort key,scan;public uint flags,time;public UIntPtr extra;}
 [StructLayout(LayoutKind.Sequential)]struct MOUSEINPUT{public int x,y;public uint mouseData,flags,time;public UIntPtr extra;}
 [DllImport("user32.dll",SetLastError=true)]static extern uint SendInput(uint count,INPUT[] inputs,int size);
 [DllImport("user32.dll")]static extern bool SetForegroundWindow(IntPtr hwnd);
 [DllImport("user32.dll")]static extern bool ShowWindow(IntPtr hwnd,int command);
 [DllImport("user32.dll")]static extern bool BringWindowToTop(IntPtr hwnd);
 [DllImport("user32.dll")]static extern IntPtr GetForegroundWindow();
 [DllImport("user32.dll",CharSet=CharSet.Unicode)]static extern IntPtr GetProp(IntPtr window,string name);
 sealed class DialogOwner:IWin32Window{public IntPtr Handle{get;private set;}public DialogOwner(IntPtr handle){Handle=handle;}}
 [DllImport("kernel32.dll")]static extern uint GetCurrentThreadId();
 [DllImport("user32.dll")]static extern uint GetWindowThreadProcessId(IntPtr window,IntPtr processId);
 [DllImport("user32.dll")]static extern bool AttachThreadInput(uint from,uint to,bool attach);
 static bool RaiseExplorer(IntPtr hwnd){
  ShowWindow(hwnd,9);
  if(SetForegroundWindow(hwnd))return true;
  uint current=GetCurrentThreadId(),foreground=GetWindowThreadProcessId(GetForegroundWindow(),IntPtr.Zero);
  bool attached=foreground!=0&&foreground!=current&&AttachThreadInput(current,foreground,true);
  try{BringWindowToTop(hwnd);return SetForegroundWindow(hwnd);}
  finally{if(attached)AttachThreadInput(current,foreground,false);}
 }
 [DllImport("shell32.dll",CharSet=CharSet.Unicode,ExactSpelling=true)]static extern int SHParseDisplayName(string name,IntPtr context,out IntPtr item,uint mask,out uint attributes);
 [DllImport("shell32.dll")]static extern int SHOpenFolderAndSelectItems(IntPtr item,uint count,IntPtr children,uint flags);
 static bool OpenFolder(string folder,string file=null){
  object shell=null;
  bool launched=false;
  if(file!=null){
   IntPtr item=IntPtr.Zero;
   uint attributes;
   try{
    Application.OleRequired();
    Marshal.ThrowExceptionForHR(SHParseDisplayName(file,IntPtr.Zero,out item,0,out attributes));
    Marshal.ThrowExceptionForHR(SHOpenFolderAndSelectItems(item,0,IntPtr.Zero,0));
    launched=true;
   }catch(COMException){}
   finally{if(item!=IntPtr.Zero)Marshal.FreeCoTaskMem(item);}
  }
  try{
   shell=Activator.CreateInstance(Type.GetTypeFromProgID("Shell.Application"));
   if(!launched){
    dynamic app=shell;
    app.Explore(folder);
    launched=true;
   }
  }catch{}
  try{
   for(int attempt=0;attempt<24;attempt++){
    if(!launched||file==null&&attempt==10){
     var explorer=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows),"explorer.exe");
     Process.Start(new ProcessStartInfo(explorer,Quote(folder)){UseShellExecute=true});
     launched=true;
    }
    if(shell==null)return false;
    dynamic app=shell;dynamic windows=app.Windows();
    foreach(dynamic window in windows){
     try{
      Uri uri;string url=window.LocationURL;
      if(Uri.TryCreate(url,UriKind.Absolute,out uri)&&uri.IsFile&&string.Equals(Path.GetFullPath(uri.LocalPath).TrimEnd('\\'),folder.TrimEnd('\\'),StringComparison.OrdinalIgnoreCase)){
       return RaiseExplorer(new IntPtr(Convert.ToInt64(window.HWND)));
      }
     }catch{}
    }
    Thread.Sleep(100);
   }
  }catch{if(!launched)throw;}finally{if(shell!=null&&Marshal.IsComObject(shell))Marshal.FinalReleaseComObject(shell);}
  return false;
 }
 static string Hash(string file){using(var stream=File.OpenRead(file))using(var hash=SHA256.Create())return BitConverter.ToString(hash.ComputeHash(stream)).Replace("-","").ToLowerInvariant();}
 static string Quote(string value){if(value.Contains("\"")||value.Contains("\r")||value.Contains("\n"))throw new Exception("Invalid path");return "\""+value+"\"";}
 [STAThread]static int Main(string[] args){Console.OutputEncoding=new UTF8Encoding(false);NativeText.Initialize(false);try{
   if(args.Length==2&&args[0]=="--reveal-file"){
   string file=Path.GetFullPath(args[1]);
   if(!Path.IsPathRooted(args[1])||!File.Exists(file))throw new IOException(NativeText.Tr("程序不存在"));
   OpenFolder(Path.GetDirectoryName(file),file);
   return 0;
  }
  if(args.Length==1&&args[0]=="--weather-location"){
    using(var watcher=new System.Device.Location.GeoCoordinateWatcher(System.Device.Location.GeoPositionAccuracy.Default)){
     var found=watcher.TryStart(true,TimeSpan.FromMilliseconds(2500));
     var point=watcher.Position.Location;
     if(!found||watcher.Permission!=System.Device.Location.GeoPositionPermission.Granted||point.IsUnknown||
        Double.IsNaN(point.HorizontalAccuracy)||point.HorizontalAccuracy>75000){
      Console.Write("{}");
     }else Console.Write(new JavaScriptSerializer().Serialize(new{latitude=Math.Round(point.Latitude,2),longitude=Math.Round(point.Longitude,2)}));
    }
    return 0;
   }
  if(args.Length==2&&args[0]=="--video-proxy"){var target=new Uri(args[1]);if(target.Scheme!="https"||!target.IsDefaultPort||target.UserInfo!="")throw new Exception("Invalid video URL");string host=target.Host;bool allowed=false;foreach(string domain in new[]{"bilibili.com","bilivideo.com","bilivideo.cn"})if(host==domain||host.EndsWith("."+domain,StringComparison.Ordinal))allowed=true;if(!allowed)throw new Exception("Unsupported video host");var settings=System.Net.WebRequest.GetSystemWebProxy();var proxy=settings.GetProxy(target);string value=proxy==null||proxy==target?"":proxy.GetLeftPart(UriPartial.Authority);Console.Write(new JavaScriptSerializer().Serialize(new{proxy=value}));return 0;}
  if(args.Length==3&&args[0]=="--prune-backups"){Console.Write(new JavaScriptSerializer().Serialize(RuntimeMaintenance.Backups(args[1],args[2]=="clean")));return 0;}
  if(args.Length>=4&&args.Length<=8&&args[0]=="--maintenance"){var protect=new string[args.Length-4];Array.Copy(args,4,protect,0,protect.Length);Console.Write(new JavaScriptSerializer().Serialize(RuntimeMaintenance.Run(args[1],args[2],args[3]=="clean",protect)));return 0;}
  if(args.Length==1&&args[0]=="--watch-file"){
   using(var dialog=new OpenFileDialog()){
    dialog.Title=NativeText.Tr("选择一起看的视频");
    dialog.Filter="Video files|*.mp4;*.m4v;*.mov;*.webm;*.mkv;*.avi;*.flv;*.ts;*.m2ts;*.mts;*.mpg;*.mpeg;*.vob;*.wmv;*.asf;*.ogv;*.3gp";
    dialog.CheckFileExists=true;dialog.Multiselect=false;
    var window=GetForegroundWindow();
    var choice=window!=IntPtr.Zero&&GetProp(window,"Tongpin.MainWindow.v1")!=IntPtr.Zero?dialog.ShowDialog(new DialogOwner(window)):dialog.ShowDialog();
    if(choice!=DialogResult.OK)Console.Write("{}");
    else Console.Write(new JavaScriptSerializer().Serialize(new {path=dialog.FileName}));
   }
   return 0;
  }
  if(args.Length==2&&args[0]=="--open-folder"){string folder=Path.GetFullPath(args[1]);if(!Path.IsPathRooted(args[1])||!Directory.Exists(folder))throw new Exception(NativeText.Tr("插件文件夹不存在，请重新打开机器人库后重试"));bool foreground=OpenFolder(folder);Console.Write(new JavaScriptSerializer().Serialize(new {ok=true,path=folder,foreground}));return 0;}
  if(args.Length==3&&args[0]=="--capture-page"){Uri link;if(!Uri.TryCreate(args[2],UriKind.Absolute,out link)||link.Scheme!="http"||link.Host!="127.0.0.1"||link.AbsolutePath!="/capture-tab"||!System.Text.RegularExpressions.Regex.IsMatch(link.Fragment,"^#[a-f0-9]{48}$"))throw new Exception(NativeText.Tr("采集页面地址无效"));if(args[1]=="edge"){Process.Start(new ProcessStartInfo("microsoft-edge:"+link.ToString()){UseShellExecute=true});}else if(args[1]=="chrome"){string[] choices={Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),@"Google\Chrome\Application\chrome.exe"),Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),@"Google\Chrome\Application\chrome.exe"),Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86),@"Google\Chrome\Application\chrome.exe")};string chrome=Array.Find(choices,File.Exists);if(chrome==null)throw new Exception(NativeText.Tr("请安装 Chrome 或选择 Edge"));Process.Start(new ProcessStartInfo(chrome,Quote(link.ToString())){UseShellExecute=false});}else throw new Exception(NativeText.Tr("浏览器无效"));return 0;}
  if(args.Length==2&&args[0]=="--inspect"){var info=FileVersionInfo.GetVersionInfo(args[1]);Console.Write(new JavaScriptSerializer().Serialize(new {version=info.FileVersion,product=info.ProductName,description=info.FileDescription}));return 0;}
  if(args.Length>=3&&args.Length<=4&&args[0]=="--rename-version"){
   string original=Path.GetFullPath(args[2]),restart=args.Length==4?args[3]:null;
   try{using(var parent=Process.GetProcessById(Int32.Parse(args[1]))){if(!parent.WaitForExit(30000))throw new Exception("Application has not exited");}}catch(ArgumentException){}
   string target=original;bool failed=false;try{target=VersionedInstall.Normalize(original,restart!=null);}catch(Exception error){failed=true;try{File.WriteAllText(Path.Combine(Path.GetDirectoryName(original),"update-name-error.txt"),error.ToString());}catch{}}
   var launch=new ProcessStartInfo(target,restart==null?"":Quote(restart));launch.UseShellExecute=false;launch.WorkingDirectory=Path.GetDirectoryName(target);if(failed)launch.EnvironmentVariables["TONGPIN_SKIP_NAME_NORMALIZE"]="1";Process.Start(launch);return 0;
  }
  if(args.Length==2&&args[0]=="--pick-folder"){Application.EnableVisualStyles();using(var dialog=new FolderBrowserDialog()){dialog.Description=NativeText.Tr("选择资料保存位置");dialog.ShowNewFolderButton=true;if(Directory.Exists(args[1]))dialog.SelectedPath=args[1];var result=dialog.ShowDialog();Console.Write(new JavaScriptSerializer().Serialize(new {canceled=result!=DialogResult.OK,path=result==DialogResult.OK?dialog.SelectedPath:null}));return 0;}}
  if(args.Length>=3&&args[0]=="--restart"){string file=Path.GetFullPath(args[2]);if(!File.Exists(file))throw new Exception(NativeText.Tr("程序不存在"));try{using(var parent=Process.GetProcessById(Int32.Parse(args[1]))){if(!parent.WaitForExit(30000))throw new Exception(NativeText.Tr("旧程序尚未退出"));}}catch(ArgumentException){}Process.Start(new ProcessStartInfo(file,args.Length>3?Quote(args[3]):""){UseShellExecute=false,WorkingDirectory=Path.GetDirectoryName(file)});return 0;}
  if(args.Length==2&&args[0]=="--finish-update"){Console.Write(new JavaScriptSerializer().Serialize(RuntimeMaintenance.Backups(args[1],true,true)));return 0;}
  if(args.Length==1&&args[0]=="--emoji"){var keys=new INPUT[4];ushort[] codes={0x5b,0xbe,0xbe,0x5b};for(int i=0;i<4;i++){keys[i].type=1;keys[i].data.keyboard=new KEYBDINPUT{key=codes[i],flags=i<2?0u:2u};}if(SendInput(4,keys,Marshal.SizeOf(typeof(INPUT)))!=4)throw new Exception(NativeText.Tr("无法打开系统表情面板，请按 Win + ."));return 0;}
  if(args.Length<5||args[0]!="--install")throw new Exception("Invalid update request");int parentID=Int32.Parse(args[1]);string executable=Path.GetFullPath(args[2]),download=Path.GetFullPath(args[3]),expected=args[4];string test=args.Length==6?args[5]:null;
  if(!System.Text.RegularExpressions.Regex.IsMatch(expected,"^[a-f0-9]{64}$")||Hash(download)!=expected)throw new Exception(NativeText.Tr("更新安装包校验失败，原程序保持不变。"));
  try{using(var parent=Process.GetProcessById(parentID)){if(!parent.WaitForExit(30000))throw new Exception(NativeText.Tr("旧客户端仍在运行，请退出后重试更新。"));}}catch(ArgumentException){}
  executable=VersionedInstall.Install(executable,download,expected,test!=null);
  var start=new ProcessStartInfo(executable,test==null?"":"--launcher-test="+Quote(test));start.WorkingDirectory=Path.GetDirectoryName(executable);start.UseShellExecute=false;Process.Start(start);return 0;
 }catch(Exception error){if(args.Length>0&&(args[0]=="--open-folder"||args[0]=="--watch-file"||args[0]=="--maintenance"||args[0]=="--prune-backups"||args[0]=="--finish-update")){Console.Error.Write(error.Message);return 1;}try{File.WriteAllText(Path.Combine(Path.GetDirectoryName(args.Length>=4?args[3]:Application.ExecutablePath),"update-error.txt"),error.ToString());}catch{}if(args.Length<6)MessageBox.Show(error.Message,NativeText.Tr("声栖更新未完成"),MessageBoxButtons.OK,MessageBoxIcon.Error);return 1;}}
}

// Version labels come from the verified PE metadata, never a server-supplied filename.
static class VersionedInstall{
 static string HashFile(string file){using(var input=File.OpenRead(file))using(var hash=SHA256.Create())return BitConverter.ToString(hash.ComputeHash(input)).Replace("-","").ToLowerInvariant();}
 static string Destination(string original,string binary){var info=FileVersionInfo.GetVersionInfo(binary);if(info.ProductName!="声栖"||info.FileDescription==null||!info.FileDescription.Contains("客户端"))throw new Exception("Invalid Tongpin client");Version version;if(!Version.TryParse(info.FileVersion,out version))throw new Exception("Invalid update version");string name=Path.GetFileName(original);var match=System.Text.RegularExpressions.Regex.Match(name,@"^(声栖|Tongpin)([-_ ]+)([0-9]+(?:\.[0-9]+){1,3})(.*\.exe)$",System.Text.RegularExpressions.RegexOptions.IgnoreCase);if(!match.Success)return original;return Path.Combine(Path.GetDirectoryName(original),match.Groups[1].Value+match.Groups[2].Value+version.ToString(3)+match.Groups[4].Value);}
 static string Backup(string target){return target+".previous-"+DateTime.Now.ToString("yyyyMMddHHmmss")+"-"+Guid.NewGuid().ToString("N").Substring(0,6);}
 static void Regular(string file){if(!File.Exists(file)||(File.GetAttributes(file)&FileAttributes.ReparsePoint)!=0)throw new Exception("Invalid executable path");}
 public static string Install(string original,string download,string expected,bool test){Regular(original);Regular(download);if(HashFile(download)!=expected)throw new Exception("Update checksum mismatch");string target=Destination(original,download),temp=target+".new-"+Guid.NewGuid().ToString("N"),backup=Backup(target);bool created=false;
  try{File.Copy(download,temp,false);if(HashFile(temp)!=expected)throw new Exception("Update copy checksum mismatch");if(String.Equals(target,original,StringComparison.OrdinalIgnoreCase)){File.Replace(temp,original,backup,true);return original;}
   if(File.Exists(target)){Regular(target);if(HashFile(target)!=expected)throw new Exception("新版文件名已被其他文件占用，请先移动同名文件再更新。");}
   else{File.Move(temp,target);created=true;}
   try{File.Move(original,backup);}catch{if(created)File.Delete(target);throw;}
   Shortcuts(original,target,test);return target;
  }finally{if(File.Exists(temp))File.Delete(temp);}
 }
 public static string Normalize(string original,bool test){Regular(original);string target=Destination(original,original);if(String.Equals(original,target,StringComparison.OrdinalIgnoreCase))return original;if(File.Exists(target)){Regular(target);if(HashFile(target)!=HashFile(original))throw new Exception("新版文件名已被其他文件占用");File.Move(original,Backup(target));}else File.Move(original,target);Shortcuts(original,target,test);return target;}
 static void Shortcuts(string original,string target,bool test){
  // Carry old-version backups forward so the existing storage cleaner can still find them.
  try{string prefix=Path.GetFileName(original)+".previous-";foreach(string file in Directory.GetFiles(Path.GetDirectoryName(original),"*.previous-*")){string name=Path.GetFileName(file);if(!name.StartsWith(prefix,StringComparison.OrdinalIgnoreCase)||(File.GetAttributes(file)&FileAttributes.ReparsePoint)!=0)continue;string suffix=name.Substring(prefix.Length);if(!System.Text.RegularExpressions.Regex.IsMatch(suffix,"^[0-9]{14}-[a-f0-9]{6}$"))continue;var info=FileVersionInfo.GetVersionInfo(file);string renamed=target+".previous-"+suffix;if(info.ProductName=="声栖"&&info.FileDescription!=null&&info.FileDescription.Contains("客户端")&&!File.Exists(renamed))File.Move(file,renamed);}}catch{}
  object shell=null;try{shell=Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));var roots=new System.Collections.Generic.HashSet<string>(StringComparer.OrdinalIgnoreCase);roots.Add(Path.GetDirectoryName(original));if(!test){roots.Add(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory));roots.Add(Environment.GetFolderPath(Environment.SpecialFolder.Programs));roots.Add(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),@"Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar"));}foreach(string root in roots)FixFolder(shell,root,original,target,0,!test&&String.Equals(root,Environment.GetFolderPath(Environment.SpecialFolder.Programs),StringComparison.OrdinalIgnoreCase)?5:0);}catch{}finally{if(shell!=null&&Marshal.IsComObject(shell))Marshal.FinalReleaseComObject(shell);}}
 static void FixFolder(object shell,string folder,string original,string target,int depth,int maxDepth){try{if(!Directory.Exists(folder)||(File.GetAttributes(folder)&FileAttributes.ReparsePoint)!=0)return;foreach(string file in Directory.GetFiles(folder,"*.lnk")){object item=null;try{if((File.GetAttributes(file)&FileAttributes.ReparsePoint)!=0)continue;dynamic app=shell;item=app.CreateShortcut(file);dynamic link=item;string old=link.TargetPath;if(String.IsNullOrEmpty(old)||!String.Equals(Path.GetFullPath(old),original,StringComparison.OrdinalIgnoreCase))continue;link.TargetPath=target;string icon=link.IconLocation;if(!String.IsNullOrEmpty(icon)&&icon.StartsWith(original+",",StringComparison.OrdinalIgnoreCase))link.IconLocation=target+icon.Substring(original.Length);link.Save();string name=Path.GetFileNameWithoutExtension(file);if(String.Equals(name,Path.GetFileNameWithoutExtension(original),StringComparison.OrdinalIgnoreCase)){string renamed=Path.Combine(folder,Path.GetFileNameWithoutExtension(target)+".lnk");if(!File.Exists(renamed))File.Move(file,renamed);}}catch{}finally{if(item!=null&&Marshal.IsComObject(item))Marshal.FinalReleaseComObject(item);}}
   if(depth<maxDepth)foreach(string child in Directory.GetDirectories(folder))FixFolder(shell,child,original,target,depth+1,maxDepth);
  }catch{}}
}

// Only versioned payload directories next to this executing helper are eligible.
static class RuntimeMaintenance {
 static bool VersionName(string name){return System.Text.RegularExpressions.Regex.IsMatch(name,"^runtime-[0-9]+\\.[0-9]+\\.[0-9]+$");}
 static bool SafeTree(string directory){if((File.GetAttributes(directory)&FileAttributes.ReparsePoint)!=0)return false;foreach(string item in Directory.EnumerateFileSystemEntries(directory)){if((File.GetAttributes(item)&FileAttributes.ReparsePoint)!=0)return false;if(Directory.Exists(item)&&!SafeTree(item))return false;}return true;}
 static long Size(string directory){long total=0;foreach(string file in Directory.EnumerateFiles(directory))total+=new FileInfo(file).Length;foreach(string child in Directory.EnumerateDirectories(directory))total+=Size(child);return total;}
 public static object Backups(string value,bool clean,bool confirmed=false){
  string executable=Path.GetFullPath(value),root=Path.GetDirectoryName(executable);var info=FileVersionInfo.GetVersionInfo(executable);if(info.ProductName!="声栖"||info.FileDescription==null||!info.FileDescription.Contains("客户端"))throw new Exception("Invalid client executable");
  var files=new System.Collections.Generic.List<string>();foreach(string file in Directory.GetFiles(root)){string name=Path.GetFileName(file),prefix=Path.GetFileName(executable)+".previous-";if(name.StartsWith(prefix,StringComparison.OrdinalIgnoreCase)&&System.Text.RegularExpressions.Regex.IsMatch(name.Substring(prefix.Length),"^[0-9]{14}-[a-f0-9]{6}$")&&(File.GetAttributes(file)&FileAttributes.ReparsePoint)==0){var candidate=FileVersionInfo.GetVersionInfo(file);if(candidate.ProductName=="声栖"&&candidate.FileDescription!=null&&candidate.FileDescription.Contains("客户端"))files.Add(file);}}
  files.Sort(StringComparer.OrdinalIgnoreCase);files.Reverse();long bytes=0,freed=0;for(int i=confirmed?0:1;i<files.Count;i++){long size=new FileInfo(files[i]).Length;bytes+=size;if(clean)try{File.Delete(files[i]);freed+=size;}catch{}}
  return new {bytes=bytes,freed=freed,count=Math.Max(0,files.Count-(confirmed?0:1)),keepsOneBackup=!confirmed};
 }
 public static object Run(string value,string current,bool clean,string[] protectedPaths){
  string root=Path.GetFullPath(value),live=Path.GetFullPath(Path.Combine(root,current));
  if(!VersionName(current)||!String.Equals(Path.GetFullPath(AppDomain.CurrentDomain.BaseDirectory).TrimEnd(Path.DirectorySeparatorChar),live.TrimEnd(Path.DirectorySeparatorChar),StringComparison.OrdinalIgnoreCase)||(File.GetAttributes(root)&FileAttributes.ReparsePoint)!=0)throw new Exception("Invalid maintenance root");
  var items=new System.Collections.Generic.List<object>();var candidates=new System.Collections.Generic.List<string>();long bytes=0,reclaimable=0,freed=0;Version currentVersion=new Version(current.Substring(8)),previous=null;
  foreach(string dir in Directory.GetDirectories(root)){string name=Path.GetFileName(dir);if(VersionName(name)){Version ver=new Version(name.Substring(8));if(ver<currentVersion&&(previous==null||ver>previous))previous=ver;}}
  var running=new System.Collections.Generic.List<string>();bool processCheck=true;
  foreach(Process process in Process.GetProcesses()){using(process){try{string name=process.ProcessName;if(name=="node"||name=="ChatWindow"||name=="ServerWindow"||name=="RobotWindow"||name=="NativeShell"){string executable=process.MainModule.FileName;if(executable!=null)running.Add(Path.GetFullPath(executable));}}catch{processCheck=false;}}}
  foreach(string retired in Directory.GetDirectories(root)){string retiredName=Path.GetFileName(retired);if(!System.Text.RegularExpressions.Regex.IsMatch(retiredName,"^\\.retired-runtime-[0-9]+\\.[0-9]+\\.[0-9]+-[a-f0-9]{32}$")||!SafeTree(retired))continue;bool busy=!processCheck;foreach(string saved in protectedPaths){string protectedPath=Path.GetFullPath(saved);if(String.Equals(protectedPath,retired,StringComparison.OrdinalIgnoreCase)||protectedPath.StartsWith(retired+Path.DirectorySeparatorChar,StringComparison.OrdinalIgnoreCase))busy=true;}foreach(string executable in running)if(executable.StartsWith(retired+Path.DirectorySeparatorChar,StringComparison.OrdinalIgnoreCase))busy=true;long size=Size(retired);bytes+=size;if(!busy){reclaimable+=size;if(clean)try{Directory.Delete(retired,true);freed+=size;}catch{}}items.Add(new {name=retiredName,bytes=size,status=busy?"in-use":Directory.Exists(retired)?"old":"removed"});}
  foreach(string dir in Directory.GetDirectories(root)){
   string name=Path.GetFileName(dir);if(!VersionName(name))continue;string target=Path.GetFullPath(dir);
   if(!target.StartsWith(root+Path.DirectorySeparatorChar,StringComparison.OrdinalIgnoreCase)||!SafeTree(target))continue;
   string ready=Path.Combine(target,".ready");if(!File.Exists(ready)||!System.Text.RegularExpressions.Regex.IsMatch(File.ReadAllText(ready),"^[a-fA-F0-9]{64}$")||!File.Exists(Path.Combine(target,"node.exe"))||(!File.Exists(Path.Combine(target,"host.cjs"))&&!File.Exists(Path.Combine(target,"server.cjs"))))continue;
   long size=Size(target);bytes+=size;Version version=new Version(name.Substring(8));bool active=false;foreach(string executable in running)if(executable.StartsWith(target+Path.DirectorySeparatorChar,StringComparison.OrdinalIgnoreCase))active=true;
   bool personal=false;foreach(string saved in protectedPaths){string protectedPath=Path.GetFullPath(saved);if(String.Equals(protectedPath,target,StringComparison.OrdinalIgnoreCase)||protectedPath.StartsWith(target+Path.DirectorySeparatorChar,StringComparison.OrdinalIgnoreCase))personal=true;}foreach(string marker in new string[]{"pingduanfile","Mainserver","tongpin.sqlite","tongpin.db","host-key.pem","session.dpapi"})if(Directory.Exists(Path.Combine(target,marker))||File.Exists(Path.Combine(target,marker)))personal=true;
   bool eligible=!personal&&version<currentVersion&&(previous==null||version!=previous)&&processCheck&&!active;string status=String.Equals(name,current,StringComparison.OrdinalIgnoreCase)?"current":personal?"user-data":active?"in-use":!eligible?"kept":"old";
   if(eligible){try{if(File.Exists(Path.Combine(target,".in-use")))using(var lease=File.Open(Path.Combine(target,".in-use"),FileMode.Open,FileAccess.ReadWrite,FileShare.None)){}reclaimable+=size;if(clean){string retired=Path.Combine(root,".retired-"+name+"-"+Guid.NewGuid().ToString("N"));Directory.Move(target,retired);Directory.Delete(retired,true);freed+=size;status="removed";}}catch{status="in-use";}}
   items.Add(new {name=name,bytes=size,status=status});
  }
  return new {bytes=bytes,reclaimable=reclaimable,freed=freed,items=items,keepsPreviousVersion=true,processCheck=processCheck};
 }
}
