using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;

sealed class DesktopActivity {
 const int ExStyle=-20,ToolWindow=0x80,AppWindow=0x40000,Owner=4;
 const int Cloaked=14;
 const uint QueryLimitedInformation=0x1000;
 delegate bool VisitWindow(IntPtr window,IntPtr ignored);
 [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
 [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr window,uint flags);
 [DllImport("user32.dll")] static extern bool EnumWindows(VisitWindow callback,IntPtr state);
 [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr parent,VisitWindow callback,IntPtr state);
 [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr window);
 [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr window,int relation);
 [DllImport("user32.dll",EntryPoint="GetWindowLongPtrW")] static extern IntPtr GetWindowLongPtr(IntPtr window,int index);
 [DllImport("user32.dll")] static extern int GetWindowThreadProcessId(IntPtr window,out int pid);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern int GetWindowText(IntPtr window,StringBuilder value,int max);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr window,StringBuilder value,int max);
 [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr window,int attribute,out int value,int length);
 [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(uint access,bool inherit,int pid);
 [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
 [DllImport("kernel32.dll",CharSet=CharSet.Unicode)] static extern bool QueryFullProcessImageName(IntPtr handle,uint flags,StringBuilder file,ref int size);
 [DllImport("kernel32.dll")] static extern bool GetProcessTimes(IntPtr handle,out long created,out long exited,out long kernel,out long user);
 [DllImport("user32.dll",EntryPoint="SendMessageTimeoutW")] static extern IntPtr WindowMessage(IntPtr window,uint message,IntPtr wParam,IntPtr lParam,uint flags,uint timeout,out IntPtr result);
 [DllImport("user32.dll",EntryPoint="GetClassLongPtrW")] static extern IntPtr WindowClassValue(IntPtr window,int field);
 [DllImport("shell32.dll",CharSet=CharSet.Unicode)] static extern uint ExtractIconEx(string file,int index,out IntPtr large,IntPtr small,uint count);
 [DllImport("user32.dll")] static extern bool DestroyIcon(IntPtr icon);

 sealed class AppEntry {
  public readonly int pid;
  public readonly IntPtr window;
  public readonly string name,file,gameId;
  public readonly bool isGame;
  public bool iconRead;
  public string icon;
  public AppEntry(int process,IntPtr handle,string label,string path,string game,bool launcherGame=false){
   pid=process;window=handle;name=label;file=path;gameId=game;isGame=game!=null||launcherGame;
  }
 }
 readonly Dictionary<int,AppEntry> options=new Dictionary<int,AppEntry>();
 readonly Dictionary<string,string> fileIcons=new Dictionary<string,string>(StringComparer.OrdinalIgnoreCase);
 readonly SteamActivity steam=new SteamActivity();
 readonly int ownPid;
 static readonly HashSet<string> systemApps=new HashSet<string>(StringComparer.OrdinalIgnoreCase){
  "ShellExperienceHost","StartMenuExperienceHost","SearchHost","SearchApp","LockApp",
  "TextInputHost","msedgewebview2","ChatWindow","ServerWindow","VideoSiteWindow","NativeShell",
  "steamwebhelper","GameOverlayUI","steamservice","tgp_daemon","WeGameLauncher","rail","rail_render"
 };
 static readonly Regex PrivateWindowTitles=new Regex(@"^(msedge|chrome|firefox|brave|opera|opera_gx|vivaldi|waterfox|librewolf|arc|tor|chromium|iexplore|notepad|notepad\+\+|winword|excel|powerpnt|onenote|outlook|olk|code|code - insiders|devenv|windowsterminal|powershell|pwsh|cmd|teams|ms-teams|qq|qqnt|wechat|weixin|discord|slack|acrobat|acrord32)$",RegexOptions.IgnoreCase);
 static readonly Regex EngineName=new Regex(@"^(unity(\s+player)?|unreal\s+engine(?:\s+\d+)?|godot(?:\s+engine)?|.+-(?:win64|windows|win32)-(?:shipping|development)|game|launcher|bootstrapper)$",RegexOptions.IgnoreCase);
 static readonly Regex SteamLauncher=new Regex(@"^(Steam|Steam Big Picture Mode|Steam Overlay|WeGame|腾讯游戏平台)$",RegexOptions.IgnoreCase);
 AppEntry selected;
 bool manual;
 IntPtr waitForNewFocus,observedFocus;
 string lastName,lastMode,lastId,lastIcon;
 Task<object> pending=Task.FromResult<object>(null);

 public DesktopActivity(){
  using(var process=Process.GetCurrentProcess())ownPid=process.Id;
 }
 public Task<object> QueueUpdate(IntPtr own,int browserPid,bool list,string selection,bool automatic){
  if(!list&&!pending.IsCompleted)return Task.FromResult<object>(null);
  pending=pending.ContinueWith(previous=>{
   if(automatic)Automatic();
   if(selection!=null)Select(selection,own,browserPid);
   return Update(own,browserPid,list);
  },TaskScheduler.Default);
  return pending;
 }

 void Automatic(){selected=null;manual=false;waitForNewFocus=observedFocus=IntPtr.Zero;}
 void Select(string id,IntPtr own,int browserPid){
  int pid;
  AppEntry entry;
  if(Int32.TryParse(id,out pid)&&options.TryGetValue(pid,out entry)&&HasWindow(entry,own,browserPid)){
   selected=entry;
   manual=true;
  }
 }
 object Update(IntPtr own,int browserPid,bool list){
  var foreground=GetForegroundWindow();
  var root=GetAncestor(foreground,3);if(root!=IntPtr.Zero)foreground=root;
  if(selected!=null&&!HasWindow(selected,own,browserPid)){
   var previous=selected;
   bool wasManual=manual;
   Automatic();
   if(previous.gameId!=null)selected=FindSteamGame(previous.gameId,own,browserPid);
   if(selected!=null)manual=wasManual;
   else if(wasManual)waitForNewFocus=foreground;
  }
  if(foreground!=waitForNewFocus&&(foreground!=observedFocus||list&&selected==null)){
   waitForNewFocus=IntPtr.Zero;
   observedFocus=foreground;
   if(selected==null||!manual&&!selected.isGame&&foreground!=selected.window){
    var active=ReadApp(foreground,own,browserPid);
    if(selected==null||active!=null&&active.isGame)selected=active;
   }
  }
  var currentName=selected==null?"":selected.name;
  var id=selected==null?"":selected.pid.ToString();
  var icon=selected==null?null:GetIcon(selected);
  var mode=manual?"manual":"auto";
  if(!list&&lastName==currentName&&lastMode==mode&&lastId==id&&lastIcon==icon)return null;
  lastName=currentName;lastMode=mode;lastId=id;lastIcon=icon;
  if(!list)return new {type="tongpin-activity",name=currentName,mode,id,icon};
  var previousOptions=new Dictionary<int,AppEntry>(options);
  options.Clear();
  var listedGames=new HashSet<string>();
  EnumWindows(delegate(IntPtr window,IntPtr unused){
   if(options.Count>=80)return false;
   var app=ReadApp(window,own,browserPid);
   if(app==null||options.ContainsKey(app.pid)||app.gameId!=null&&(selected!=null&&selected.gameId==app.gameId&&selected.pid!=app.pid||!listedGames.Add(app.gameId)))return true;
   AppEntry previous;
   if(previousOptions.TryGetValue(app.pid,out previous)&&previous.window==app.window&&previous.file==app.file&&previous.name==app.name)
    app=previous;
   options.Add(app.pid,app);
   return true;
  },IntPtr.Zero);
  var apps=new List<object>();
  foreach(var app in options.Values)apps.Add(new {id=app.pid.ToString(),name=app.name,icon=GetIcon(app)});
  return new {type="tongpin-activity",name=currentName,mode,id,icon,apps};
 }
 AppEntry FindSteamGame(string id,IntPtr own,int browserPid){
  AppEntry replacement=null;
  EnumWindows(delegate(IntPtr window,IntPtr unused){
   var app=ReadApp(window,own,browserPid);
   if(app==null||app.gameId!=id)return true;
   replacement=app;
   return false;
  },IntPtr.Zero);
  return replacement;
 }
 bool TaskWindow(IntPtr window,IntPtr own,int browserPid,out int pid){
  pid=0;
  if(window==IntPtr.Zero||window==own||!IsWindowVisible(window)||GetWindowThreadProcessId(window,out pid)==0||pid==browserPid||pid==ownPid)return false;
  int styles=unchecked((int)GetWindowLongPtr(window,ExStyle).ToInt64());
  if((styles&AppWindow)==0&&((styles&ToolWindow)!=0||GetWindow(window,Owner)!=IntPtr.Zero))return false;
  int cloaked;
  return DwmGetWindowAttribute(window,Cloaked,out cloaked,4)!=0||cloaked==0;
 }
 bool HasWindow(AppEntry app,IntPtr own,int browserPid){
  int pid;
  if(TaskWindow(app.window,own,browserPid,out pid)&&AppProcess(app.window,pid)==app.pid)return true;
  bool found=false;
  EnumWindows(delegate(IntPtr window,IntPtr unused){
   int candidate;
   if(TaskWindow(window,own,browserPid,out candidate)&&AppProcess(window,candidate)==app.pid){found=true;return false;}
   return true;
  },IntPtr.Zero);
  return found;
 }
 static string WindowClass(IntPtr window){
  var name=new StringBuilder(64);GetClassName(window,name,name.Capacity);return name.ToString();
 }
 static int AppProcess(IntPtr window,int pid){
  if(WindowClass(window)!="ApplicationFrameWindow")return pid;
  int app=0;
  EnumChildWindows(window,delegate(IntPtr child,IntPtr unused){
   int owner;
   if(GetWindowThreadProcessId(child,out owner)==0||owner==pid||!IsWindowVisible(child)||WindowClass(child)!="Windows.UI.Core.CoreWindow")return true;
   app=owner;return false;
  },IntPtr.Zero);
  return app;
 }
 AppEntry ReadApp(IntPtr window,IntPtr own,int browserPid){
  int pid;
  if(!TaskWindow(window,own,browserPid,out pid))return null;
  pid=AppProcess(window,pid);
  if(pid==0||pid==ownPid||pid==browserPid)return null;
  var rawTitle=new StringBuilder(385);
  if(GetWindowText(window,rawTitle,rawTitle.Capacity)==0)return null;
  string title=Label(rawTitle.ToString()),gameId=null;
  if(title.Length==0)return null;
  DateTime? created;
  string file=ProcessFile(pid,out created),executable=Path.GetFileNameWithoutExtension(file)??"";
  if(systemApps.Contains(executable)||executable.StartsWith("声栖",StringComparison.Ordinal)||executable.StartsWith("Tongpin",StringComparison.OrdinalIgnoreCase))return null;
  if(executable.Equals("explorer",StringComparison.OrdinalIgnoreCase)){
   var kind=WindowClass(window);
   return kind=="CabinetWClass"||kind=="ExploreWClass"?new AppEntry(pid,window,NativeText.Tr("文件资源管理器"),file,null):null;
  }
  if(executable.Equals("steam",StringComparison.OrdinalIgnoreCase))return new AppEntry(pid,window,"Steam",file,null);
  if(executable.Equals("wegame",StringComparison.OrdinalIgnoreCase)||executable.Equals("tgp",StringComparison.OrdinalIgnoreCase))
   return new AppEntry(pid,window,"WeGame",file,null);
  if(executable.Equals("ts3client_win64",StringComparison.OrdinalIgnoreCase)||executable.Equals("ts3client_win32",StringComparison.OrdinalIgnoreCase))
   return new AppEntry(pid,window,"TeamSpeak 3",file,null);
  if(!SteamLauncher.IsMatch(title)&&!PrivateWindowTitles.IsMatch(executable)){
   var steamName=Label(steam.GameName(file,pid,created,out gameId));
   if(steamName.Length>0)return new AppEntry(pid,window,steamName,file,gameId);
  }
  string name=title;
  if(PrivateWindowTitles.IsMatch(executable)||EngineName.IsMatch(title)||String.Equals(title,executable,StringComparison.OrdinalIgnoreCase)){
   var product=FileLabel(file);
   if(product.Length>0)name=product;
   else if(PrivateWindowTitles.IsMatch(executable))name=Label(executable);
  }
  bool launcherGame=file!=null&&(file.IndexOf(@"\WeGameApps\",StringComparison.OrdinalIgnoreCase)>=0||
   file.IndexOf(@"\WeGame\Games\",StringComparison.OrdinalIgnoreCase)>=0)&&!PrivateWindowTitles.IsMatch(executable);
  return new AppEntry(pid,window,name,file,null,launcherGame);
 }

 static string ProcessFile(int pid,out DateTime? created){
  created=null;
  var handle=OpenProcess(QueryLimitedInformation,false,pid);
  if(handle==IntPtr.Zero)return null;
  try{
   long start,exit,kernel,user;
   if(GetProcessTimes(handle,out start,out exit,out kernel,out user)&&start>0)created=DateTime.FromFileTimeUtc(start);
   var file=new StringBuilder(1024);
   int size=file.Capacity;
   return QueryFullProcessImageName(handle,0,file,ref size)?file.ToString():null;
  }finally{CloseHandle(handle);}
 }
 static string Label(string value){
  if(String.IsNullOrWhiteSpace(value))return "";
  var label=Regex.Replace(Regex.Replace(value,@"[\p{Cc}\p{Cf}]",""),@"\s+"," ").Trim();
  return label.Length>64?label.Substring(0,Char.IsHighSurrogate(label[63])?63:64):label;
 }
 static string FileLabel(string file){
  if(!SteamActivity.IsLocalPath(file))return "";
  try{
   var version=FileVersionInfo.GetVersionInfo(file);
   foreach(var value in new[]{version.ProductName,version.FileDescription}){
    var name=Label(value);
    if(name.Length>0&&!EngineName.IsMatch(name))return name;
   }
  }catch(IOException){}catch(UnauthorizedAccessException){}catch(System.ComponentModel.Win32Exception){}
  return "";
 }
 string GetIcon(AppEntry app){
  if(app.iconRead)return app.icon;
  app.iconRead=true;
  IntPtr handle;
  if(WindowMessage(app.window,0x7f,new IntPtr(1),IntPtr.Zero,0x23,35,out handle)!=IntPtr.Zero){
   app.icon=IconData(handle);
   if(app.icon==null&&WindowMessage(app.window,0x7f,IntPtr.Zero,IntPtr.Zero,0x23,35,out handle)!=IntPtr.Zero)app.icon=IconData(handle);
  }
  if(app.icon==null)app.icon=IconData(WindowClassValue(app.window,-14));
  if(app.icon==null)app.icon=IconData(WindowClassValue(app.window,-34));
  if(app.icon!=null||!SteamActivity.IsLocalPath(app.file))return app.icon;
  string cached;
  if(fileIcons.TryGetValue(app.file,out cached))return app.icon=cached;
  if(fileIcons.Count>=160)fileIcons.Clear();
  if(ExtractIconEx(app.file,0,out handle,IntPtr.Zero,1)==1&&handle!=IntPtr.Zero){
   try{app.icon=IconData(handle);}finally{DestroyIcon(handle);}
  }
  fileIcons[app.file]=app.icon;
  return app.icon;
 }
 static string IconData(IntPtr handle){
  if(handle==IntPtr.Zero)return null;
  try{
   using(var borrowed=Icon.FromHandle(handle))
   using(var original=borrowed.ToBitmap())
   using(var icon=new Bitmap(original,32,32))
   using(var output=new MemoryStream()){
    icon.Save(output,ImageFormat.Png);
    return output.Length<=8192?"data:image/png;base64,"+Convert.ToBase64String(output.ToArray()):null;
   }
  }catch(ArgumentException){return null;}catch(ExternalException){return null;}
 }
}
