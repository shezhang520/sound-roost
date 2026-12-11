// Explicitly selected process tree audio. Based on Microsoft's WASAPI process-loopback contract.
using System;
using System.IO;
using System.Text;
using System.Linq;
using System.Diagnostics;
using System.Threading;
using System.Runtime.InteropServices;
using System.Collections.Generic;
using System.Web.Script.Serialization;
using Microsoft.Win32;
[ComImport, Guid("72A22D78-CDE4-431D-B8CC-843A71199B6D"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IActivateOperation { [PreserveSig] int GetActivateResult(out int result, [MarshalAs(UnmanagedType.IUnknown)] out object instance); }
[Guid("41D949AB-9862-444A-80F6-C261334DA5EB"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IActivateHandler { [PreserveSig] int ActivateCompleted(IActivateOperation operation); }
[Guid("94EA2B94-E9CC-49E0-C0FF-EE64CA8F5B90"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IAgileObject {}
[StructLayout(LayoutKind.Explicit, Size=24)]
public struct BlobVariant { [FieldOffset(0)] public ushort vt; [FieldOffset(8)] public uint size; [FieldOffset(16)] public IntPtr data; }
[StructLayout(LayoutKind.Sequential, Pack=2)]
public struct WaveFormat { public ushort tag,channels; public uint rate,bytesPerSecond; public ushort align,bits,extra; }
[ComImport, Guid("1CB9AD4C-DBFA-4c32-B178-C2F568A703B2"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IAudioClient {
 [PreserveSig] int Initialize(int share,uint flags,long duration,long periodicity,ref WaveFormat format,IntPtr session);
 [PreserveSig] int GetBufferSize(out uint size);
 [PreserveSig] int GetStreamLatency(out long latency);
 [PreserveSig] int GetCurrentPadding(out uint padding);
 [PreserveSig] int IsFormatSupported(int mode,ref WaveFormat format,out IntPtr closest);
 [PreserveSig] int GetMixFormat(out IntPtr format);
 [PreserveSig] int GetDevicePeriod(out long normal,out long minimum);
 [PreserveSig] int Start(); [PreserveSig] int Stop(); [PreserveSig] int Reset();
 [PreserveSig] int SetEventHandle(IntPtr handle);
 [PreserveSig] int GetService(ref Guid id,[MarshalAs(UnmanagedType.IUnknown)] out object service);
}
[ComImport, Guid("C8ADBD64-E71E-48a0-A4DE-185C395CD317"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IAudioCaptureClient {
 [PreserveSig] int GetBuffer(out IntPtr data,out uint frames,out uint flags,out ulong devicePosition,out ulong qpc);
 [PreserveSig] int ReleaseBuffer(uint frames);
 [PreserveSig] int GetNextPacketSize(out uint frames);
}
[ComVisible(true), ClassInterface(ClassInterfaceType.None)]
public class Activation : IActivateHandler, IAgileObject {
 public ManualResetEvent ready=new ManualResetEvent(false); public int result; public IAudioClient client;
 public int ActivateCompleted(IActivateOperation operation){
  try {object value; int hr; result=operation.GetActivateResult(out hr,out value); if(result>=0)result=hr; if(result>=0)client=(IAudioClient)value;}
  catch(Exception e){result=Marshal.GetHRForException(e);} finally{ready.Set();} return 0;
 }
}
class ProcessAudio {
 static Timer guard; static Process selected;
 [DllImport("Mmdevapi.dll",ExactSpelling=true,CharSet=CharSet.Unicode)]
 internal static extern int ActivateAudioInterfaceAsync(string device,ref Guid iid,ref BlobVariant parameters,IActivateHandler handler,out IActivateOperation operation);
 [StructLayout(LayoutKind.Sequential,CharSet=CharSet.Auto)]struct ProcessEntry {public uint size,count,pid;public IntPtr heap;public uint module,threads,parent;public int priority;public uint flags;[MarshalAs(UnmanagedType.ByValTStr,SizeConst=260)]public string exe;}
 [DllImport("kernel32.dll")]static extern IntPtr CreateToolhelp32Snapshot(uint flags,uint pid);
 [DllImport("kernel32.dll",CharSet=CharSet.Auto)]static extern bool Process32First(IntPtr snapshot,ref ProcessEntry entry);
 [DllImport("kernel32.dll",CharSet=CharSet.Auto)]static extern bool Process32Next(IntPtr snapshot,ref ProcessEntry entry);
 [DllImport("kernel32.dll")]static extern bool CloseHandle(IntPtr handle);
 internal static Dictionary<uint,string> ProcessNames=new Dictionary<uint,string>();
 internal static Dictionary<uint,uint> ProcessParents(){var names=new Dictionary<uint,string>();var parents=new Dictionary<uint,uint>();var handle=CreateToolhelp32Snapshot(2,0);if(handle==new IntPtr(-1))throw new Exception("无法验证播放进程归属");try{var entry=new ProcessEntry();entry.size=(uint)Marshal.SizeOf(entry);if(!Process32First(handle,ref entry))throw new Exception("无法读取播放进程归属");do{parents[entry.pid]=entry.parent;names[entry.pid]=entry.exe;}while(Process32Next(handle,ref entry));}finally{CloseHandle(handle);}ProcessNames=names;return parents;}
 internal static List<uint> Ancestors(uint pid,Dictionary<uint,uint> parents=null){parents=parents??ProcessParents();var result=new List<uint>();for(int i=0;i<64&&pid!=0&&!result.Contains(pid);i++){result.Add(pid);uint next;if(!parents.TryGetValue(pid,out next))break;pid=next;}return result;}
 [DllImport("kernel32.dll")]static extern IntPtr OpenProcess(uint access,bool inherit,int pid);
 [DllImport("kernel32.dll",CharSet=CharSet.Unicode)]static extern bool QueryFullProcessImageName(IntPtr process,uint flags,StringBuilder name,ref int size);
 internal static string ApplicationKey(int pid){IntPtr handle=OpenProcess(0x1000,false,pid);if(handle==IntPtr.Zero)return null;try{var text=new StringBuilder(32768);int size=text.Capacity;if(!QueryFullProcessImageName(handle,0,text,ref size))return null;using(var hash=System.Security.Cryptography.SHA256.Create())return BitConverter.ToString(hash.ComputeHash(Encoding.UTF8.GetBytes(text.ToString().ToUpperInvariant()))).Replace("-","").ToLowerInvariant();}finally{CloseHandle(handle);}}
 static object Inspect(int pid){using(var process=Process.GetProcessById(pid)){if(process.SessionId!=Process.GetCurrentProcess().SessionId)throw new Exception("播放进程不属于当前用户会话");return new{protocol="tongpin-process-audio-v2",supported=Build()>=20348,pid=pid,name=process.ProcessName,started=process.StartTime.ToUniversalTime().Ticks.ToString(),ancestors=Ancestors((uint)pid)};}}
 static void Check(int hr){if(hr<0)Marshal.ThrowExceptionForHR(hr);}
 internal static int Build(){try{return Int32.Parse((string)Registry.GetValue(@"HKEY_LOCAL_MACHINE\SOFTWARE\Microsoft\Windows NT\CurrentVersion","CurrentBuildNumber","0"));}catch{return 0;}}
 delegate bool EnumWindowProc(IntPtr hwnd,IntPtr param);
 [DllImport("user32.dll")]static extern bool EnumWindows(EnumWindowProc callback,IntPtr param);
 [DllImport("user32.dll")]static extern bool IsWindowVisible(IntPtr hwnd);
 [DllImport("user32.dll")]static extern IntPtr GetWindow(IntPtr hwnd,uint command);
 [DllImport("user32.dll",EntryPoint="GetWindowLongW")]static extern int GetWindowLong(IntPtr hwnd,int index);
 [DllImport("user32.dll")]static extern uint GetWindowThreadProcessId(IntPtr hwnd,out uint pid);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)]static extern int GetWindowText(IntPtr hwnd,StringBuilder text,int length);
 [DllImport("dwmapi.dll")]static extern int DwmGetWindowAttribute(IntPtr hwnd,int attribute,out int value,int size);
 static Dictionary<int,string> TaskbarWindows(){var windows=new Dictionary<int,string>();EnumWindows((hwnd,param)=>{try{int style=GetWindowLong(hwnd,-20),cloaked=0;if(!IsWindowVisible(hwnd)||(style&0x80)!=0||GetWindow(hwnd,4)!=IntPtr.Zero&&(style&0x40000)==0)return true;try{DwmGetWindowAttribute(hwnd,14,out cloaked,4);}catch{}if(cloaked!=0)return true;var title=new StringBuilder(1024);GetWindowText(hwnd,title,title.Capacity);if(String.IsNullOrWhiteSpace(title.ToString()))return true;uint id;GetWindowThreadProcessId(hwnd,out id);if(id>0&&!windows.ContainsKey((int)id))windows[(int)id]=title.ToString();}catch{}return true;},IntPtr.Zero);return windows;}
 static string AppIcon(string file){try{using(var icon=System.Drawing.Icon.ExtractAssociatedIcon(file))using(var original=icon.ToBitmap())using(var bitmap=new System.Drawing.Bitmap(original,new System.Drawing.Size(32,32)))using(var output=new MemoryStream()){bitmap.Save(output,System.Drawing.Imaging.ImageFormat.Png);return "data:image/png;base64,"+Convert.ToBase64String(output.ToArray());}}catch{return null;}}
 static List<object> Sources(bool sharing,int rootPid,int browserPid){
  var items=new List<object>();int session=Process.GetCurrentProcess().SessionId;var parents=ProcessParents();var rootAncestors=Ancestors((uint)rootPid,parents);var browserAncestors=browserPid>0?Ancestors((uint)browserPid,parents):new List<uint>();
  foreach(var window in TaskbarWindows())try{using(var p=Process.GetProcessById(window.Key)){
   string n=p.ProcessName,title=window.Value;if(p.SessionId!=session||p.Id==Process.GetCurrentProcess().Id)continue;
   if(new[]{"msedgewebview2","chatwindow","serverwindow","robotwindow","processaudio","conhost","openconsole","shellexperiencehost","startmenuexperiencehost","searchhost","textinputhost","applicationframehost"}.Contains(n.ToLowerInvariant()))continue;
   if(rootAncestors.Contains((uint)p.Id)||browserAncestors.Contains((uint)p.Id)||Ancestors((uint)p.Id,parents).Contains((uint)rootPid))continue;
   bool browser=new[]{"msedge","chrome","firefox","brave","opera"}.Contains(n.ToLowerInvariant());string label=n,icon=null;try{var file=p.MainModule.FileName;var description=p.MainModule.FileVersionInfo.FileDescription;if(!String.IsNullOrWhiteSpace(description))label=description;icon=AppIcon(file);}catch{}
   items.Add(new{id=p.Id,name=label,process=n,key=ApplicationKey(p.Id),title=title,started=p.StartTime.ToUniversalTime().Ticks.ToString(),browser=browser,icon=icon,taskbar=true});
  }}catch{}
  return items;
 }
 static object WindowSource(string label,int root,int browser){var matches=new HashSet<int>();long handle=0;var numeric=System.Text.RegularExpressions.Regex.Match(label??"",@"^window:([0-9]+):[0-9]+$");if(numeric.Success)Int64.TryParse(numeric.Groups[1].Value,out handle);EnumWindows((hwnd,param)=>{try{if(!IsWindowVisible(hwnd))return true;var title=new StringBuilder(1024);GetWindowText(hwnd,title,title.Capacity);if(handle!=0?hwnd.ToInt64()==handle:String.Equals(title.ToString(),label,StringComparison.Ordinal)){uint id;GetWindowThreadProcessId(hwnd,out id);matches.Add((int)id);}}catch{}return true;},IntPtr.Zero);var json=new JavaScriptSerializer();var found=new List<object>();foreach(var item in Sources(true,root,browser)){var info=json.Deserialize<Dictionary<string,object>>(json.Serialize(item));if(matches.Contains(Convert.ToInt32(info["id"])))found.Add(item);}return found.Count==1?new{source=found[0],reason=""}:(object)new{source=(object)null,reason="无法唯一识别所选窗口的声音来源，已保留画面；可改用单个标签页共享。"};}
 [MTAThread] static int Main(string[] args){
  Console.OutputEncoding=new UTF8Encoding(false);
  try {
   if(args.Length>0&&(args[0]=="--desktop-sources"||args[0]=="--desktop-mix"
#if DESKTOP_AUDIO_TEST
||args[0]=="--desktop-mix-test"
#endif
))return DesktopAudio.Run(args);
   if(args.Length==4&&args[0]=="--window-source"){Console.Write(new JavaScriptSerializer().Serialize(WindowSource(args[1],Int32.Parse(args[2]),Int32.Parse(args[3]))));return 0;}
   if(args.Length==2&&args[0]=="--inspect"){Console.Write(new JavaScriptSerializer().Serialize(Inspect(Int32.Parse(args[1]))));return 0;}
   if(args.Length==4&&(args[0]=="--list"||args[0]=="--list-share")){Console.Write(new JavaScriptSerializer().Serialize(new{supported=Build()>=20348,build=Build(),sources=Sources(args[0]=="--list-share",Int32.Parse(args[1]),Int32.Parse(args[2]))}));return 0;}
   if(args.Length==1&&args[0]=="--list"){var chain=Ancestors((uint)Process.GetCurrentProcess().Id);Console.Write(new JavaScriptSerializer().Serialize(new{supported=Build()>=20348,build=Build(),sources=Sources(false,chain.Count>1?(int)chain[1]:Process.GetCurrentProcess().Id,0)}));return 0;}
   if((args.Length!=3&&args.Length!=4)||(args[0]!="--capture"&&args[0]!="--exclude"))throw new Exception("Invalid capture request");
   if(Build()<20348)throw new Exception("当前 Windows 不支持单个应用音频，请升级到 Windows 11 或使用浏览器标签页共享");
   uint pid=UInt32.Parse(args[1]);
   var parent=Process.GetProcessById(Int32.Parse(args[2]));long parentStart=parent.StartTime.Ticks;
   selected=Process.GetProcessById((int)pid);long selectedStart=selected.StartTime.ToUniversalTime().Ticks;
   if(args.Length==4&&args[3]!=selectedStart.ToString())throw new Exception("播放进程已变化，请重新共享");
   if(args[0]=="--exclude"&&(args.Length!=4||!String.Equals(selected.ProcessName,"msedgewebview2",StringComparison.OrdinalIgnoreCase)))throw new Exception("未能锁定声栖实际播放进程，仅可共享画面");
   selected.EnableRaisingEvents=true;selected.Exited+=(sender,eventArgs)=>Environment.Exit(0);
   guard=new Timer(delegate(object state){try{parent.Refresh();selected.Refresh();if(parent.HasExited||parent.StartTime.Ticks!=parentStart||selected.HasExited||selected.StartTime.ToUniversalTime().Ticks!=selectedStart)Environment.Exit(0);}catch{Environment.Exit(0);}},null,500,500);
   GC.KeepAlive(guard);using(var p=Process.GetProcessById((int)pid)){if(p.SessionId!=Process.GetCurrentProcess().SessionId)throw new Exception("只能选择当前用户会话中的应用");}
   var activation=new Activation();IntPtr data=Marshal.AllocHGlobal(12);IActivateOperation operation=null;
   try{
    Marshal.WriteInt32(data,0,1);Marshal.WriteInt32(data,4,(int)pid);Marshal.WriteInt32(data,8,args[0]=="--exclude"?1:0);
    var variant=new BlobVariant{vt=65,size=12,data=data};Guid id=typeof(IAudioClient).GUID;
    Check(ActivateAudioInterfaceAsync(@"VAD\Process_Loopback",ref id,ref variant,activation,out operation));
    if(!activation.ready.WaitOne(10000))throw new Exception("应用音频初始化超时");Check(activation.result);
   }finally{Marshal.FreeHGlobal(data);if(operation!=null)Marshal.ReleaseComObject(operation);GC.KeepAlive(activation);}
   var client=activation.client;var format=new WaveFormat{tag=1,channels=2,rate=48000,bytesPerSecond=192000,align=4,bits=16};
   using(var signal=new AutoResetEvent(false)){
    Check(client.Initialize(0,0x00020000|0x00040000|0x80000000,0,0,ref format,IntPtr.Zero));
    object value;Guid capId=typeof(IAudioCaptureClient).GUID;Check(client.GetService(ref capId,out value));var capture=(IAudioCaptureClient)value;
    Check(client.SetEventHandle(signal.SafeWaitHandle.DangerousGetHandle()));Check(client.Start());
    Console.Error.WriteLine("READY 48000 2 s16le");Console.Error.Flush();
    using(Stream output=Console.OpenStandardOutput()){
     while(true){signal.WaitOne(1000);uint available;Check(capture.GetNextPacketSize(out available));
      while(available>0){IntPtr ptr;uint frames,flags;ulong pos,qpc;Check(capture.GetBuffer(out ptr,out frames,out flags,out pos,out qpc));
       try{byte[] block=new byte[checked((int)frames*4)];if((flags&2)==0)Marshal.Copy(ptr,block,0,block.Length);output.Write(block,0,block.Length);output.Flush();}
       finally{Check(capture.ReleaseBuffer(frames));}Check(capture.GetNextPacketSize(out available));
      }
     }
    }
   }
  }catch(Exception e){Console.Error.WriteLine("ERROR "+e.Message+" [0x"+Marshal.GetHRForException(e).ToString("X8")+"]");return 1;}
 }
}
