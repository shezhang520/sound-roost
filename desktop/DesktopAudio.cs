// Desktop sound is a positive mix of foreign audio-session process trees.
// Never open an endpoint/all-system capture; never capture the protected WebView tree.
using System;using System.IO;using System.Linq;using System.Collections.Generic;using System.Diagnostics;using System.Threading;using System.Threading.Tasks;using System.Runtime.InteropServices;
[ComImport,Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]class AudioEndpoints{}
[ComImport,Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]interface IEndpoints{
 [PreserveSig]int EnumAudioEndpoints(int flow,uint mask,out IDevices devices);[PreserveSig]int Default(int flow,int role,out IDevice device);[PreserveSig]int GetDevice([MarshalAs(UnmanagedType.LPWStr)]string id,out IDevice device);[PreserveSig]int Register(IntPtr callback);[PreserveSig]int Unregister(IntPtr callback);
}
[ComImport,Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]interface IDevices{[PreserveSig]int Count(out uint count);[PreserveSig]int Item(uint index,out IDevice device);}
[ComImport,Guid("D666063F-1587-4E43-81F1-B948E807363F"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]interface IDevice{[PreserveSig]int Activate(ref Guid iid,uint context,IntPtr parameters,[MarshalAs(UnmanagedType.IUnknown)]out object obj);[PreserveSig]int OpenStore(uint access,out IntPtr store);[PreserveSig]int Id([MarshalAs(UnmanagedType.LPWStr)]out string id);[PreserveSig]int State(out uint state);}
[ComImport,Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]interface ISessions{
 [PreserveSig]int Control(ref Guid id,uint flags,out IntPtr control);[PreserveSig]int Volume(ref Guid id,uint flags,out IntPtr volume);[PreserveSig]int Enumerate(out ISessionList sessions);[PreserveSig]int Register(INewSession callback);[PreserveSig]int Unregister(INewSession callback);[PreserveSig]int RegisterDuck([MarshalAs(UnmanagedType.LPWStr)]string id,IntPtr callback);[PreserveSig]int UnregisterDuck(IntPtr callback);
}
[ComImport,Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]interface ISessionList{[PreserveSig]int Count(out int count);[PreserveSig]int Item(int index,[MarshalAs(UnmanagedType.IUnknown)]out object session);}
[ComImport,Guid("BFB7FF88-7239-4FC9-8FA2-07C950BE9C6D"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]interface ISession{
 [PreserveSig]int State(out int state);[PreserveSig]int Name([MarshalAs(UnmanagedType.LPWStr)]out string name);[PreserveSig]int SetName([MarshalAs(UnmanagedType.LPWStr)]string name,IntPtr ctx);[PreserveSig]int Icon([MarshalAs(UnmanagedType.LPWStr)]out string icon);[PreserveSig]int SetIcon([MarshalAs(UnmanagedType.LPWStr)]string icon,IntPtr ctx);[PreserveSig]int Group(out Guid group);[PreserveSig]int SetGroup(ref Guid group,IntPtr ctx);[PreserveSig]int Register(IntPtr callback);[PreserveSig]int Unregister(IntPtr callback);[PreserveSig]int Identifier([MarshalAs(UnmanagedType.LPWStr)]out string id);[PreserveSig]int Instance([MarshalAs(UnmanagedType.LPWStr)]out string id);[PreserveSig]int Pid(out uint pid);[PreserveSig]int SystemSounds();[PreserveSig]int Duck(bool preference);
}
[Guid("641DD20B-4D41-49CC-ABA3-174B9477BB08"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]interface INewSession{[PreserveSig]int OnSessionCreated([MarshalAs(UnmanagedType.IUnknown)]object session);}
[ComVisible(true),ClassInterface(ClassInterfaceType.None)]class SessionWatch:INewSession,IDisposable{
 ISessions manager;Dictionary<string,ISession> sessions=new Dictionary<string,ISession>();object sync=new object();bool disposed;
 public SessionWatch(ISessions value){manager=value;DesktopAudio.Check(manager.Register(this));ISessionList list=null;try{DesktopAudio.Check(manager.Enumerate(out list));int count;DesktopAudio.Check(list.Count(out count));for(int i=0;i<count;i++){object item;DesktopAudio.Check(list.Item(i,out item));Add((ISession)item);}}catch{Dispose();throw;}finally{DesktopAudio.Release(list);}}
 void Add(ISession value){string id;try{DesktopAudio.Check(value.Instance(out id));lock(sync){if(!disposed&&!sessions.ContainsKey(id)){sessions.Add(id,value);Interlocked.Increment(ref DesktopAudio.SessionChanges);return;}}}catch{}DesktopAudio.Release(value);}
 public int OnSessionCreated(object value){try{Add((ISession)value);}catch{}return 0;}
 public List<int> Active(){lock(sync){var result=new List<int>();foreach(var pair in sessions.ToArray()){int state;uint pid;try{if(pair.Value.State(out state)<0||state==2){DesktopAudio.Release(pair.Value);sessions.Remove(pair.Key);continue;}if((state==0||state==1)&&pair.Value.SystemSounds()==1&&pair.Value.Pid(out pid)>=0&&pid>0&&pid<=Int32.MaxValue)result.Add((int)pid);}catch{throw new Exception("无法核对应用声音来源，已停止桌面声音");}}return result;}}
 public void Dispose(){lock(sync){if(disposed)return;disposed=true;}if(manager!=null){try{manager.Unregister(this);}catch{}DesktopAudio.Release(manager);manager=null;}lock(sync){foreach(var value in sessions.Values)DesktopAudio.Release(value);sessions.Clear();}}
}
class DesktopAudio{
 internal static int SessionChanges;
 internal static List<int> SessionPids(){using(var tracker=new Tracker()){tracker.Refresh();return tracker.Active();}}
 public static void Check(int hr){if(hr<0)Marshal.ThrowExceptionForHR(hr);}public static void Release(object value){if(value!=null&&Marshal.IsComObject(value))try{Marshal.ReleaseComObject(value);}catch{}}
 sealed class Tracker:IDisposable{
  IEndpoints endpoints=(IEndpoints)new AudioEndpoints();Dictionary<string,SessionWatch> watchers=new Dictionary<string,SessionWatch>();
  public void Refresh(){IDevices devices=null;var alive=new HashSet<string>();try{Check(endpoints.EnumAudioEndpoints(0,1,out devices));uint count;Check(devices.Count(out count));for(uint i=0;i<count;i++){IDevice device=null;try{Check(devices.Item(i,out device));string id;Check(device.Id(out id));alive.Add(id);if(!watchers.ContainsKey(id)){object manager;var iid=typeof(ISessions).GUID;Check(device.Activate(ref iid,23,IntPtr.Zero,out manager));watchers.Add(id,new SessionWatch((ISessions)manager));}}finally{Release(device);}}}finally{Release(devices);}foreach(var key in watchers.Keys.ToArray())if(!alive.Contains(key)){watchers[key].Dispose();watchers.Remove(key);}}
  public List<int> Active(){return watchers.Values.SelectMany(w=>w.Active()).Distinct().ToList();}
  public void Dispose(){foreach(var value in watchers.Values)value.Dispose();watchers.Clear();Release(endpoints);}
 }
 sealed class Input:IDisposable{
  readonly object sync=new object();public int pid;public long started;Process process;IAudioClient client;IAudioCaptureClient capture;AutoResetEvent signal;short[] ring=new short[48000/10*2];int read,used;bool disposed,primed;int reserve=2880,fade;
  #if DESKTOP_AUDIO_TEST
  public int underflows,overflows,packets,silent,received;public object DebugState(){return new{pid,used,reserve,underflows,overflows,packets,silent,received};}
#endif
  public Input(int id,long expected){pid=id;process=Process.GetProcessById(id);started=process.StartTime.ToUniversalTime().Ticks;if(started!=expected)throw new Exception("应用进程已变化");if(process.SessionId!=Process.GetCurrentProcess().SessionId)throw new Exception("应用不属于当前会话");IntPtr memory=Marshal.AllocHGlobal(12);IActivateOperation operation=null;var activation=new Activation();try{Marshal.WriteInt32(memory,0,1);Marshal.WriteInt32(memory,4,id);Marshal.WriteInt32(memory,8,0);var variant=new BlobVariant{vt=65,size=12,data=memory};Guid iid=typeof(IAudioClient).GUID;Check(ProcessAudio.ActivateAudioInterfaceAsync(@"VAD\Process_Loopback",ref iid,ref variant,activation,out operation));if(!activation.ready.WaitOne(4000))throw new Exception("应用声音初始化超时");Check(activation.result);client=activation.client;var format=new WaveFormat{tag=1,channels=2,rate=48000,bytesPerSecond=192000,align=4,bits=16};Check(client.Initialize(0,0x00020000|0x00040000|0x80000000,0,0,ref format,IntPtr.Zero));object value;var cap=typeof(IAudioCaptureClient).GUID;Check(client.GetService(ref cap,out value));capture=(IAudioCaptureClient)value;signal=new AutoResetEvent(false);Check(client.SetEventHandle(signal.SafeWaitHandle.DangerousGetHandle()));Check(client.Start());}catch{Dispose();throw;}finally{Marshal.FreeHGlobal(memory);Release(operation);activation.ready.Dispose();GC.KeepAlive(activation);}}
  public bool Alive(){try{process.Refresh();return !process.HasExited&&process.StartTime.ToUniversalTime().Ticks==started;}catch{return false;}}
  public void Drain(){lock(sync){if(disposed)return;uint frames;Check(capture.GetNextPacketSize(out frames));while(frames>0){IntPtr ptr;uint n,flags;ulong pos,qpc;Check(capture.GetBuffer(out ptr,out n,out flags,out pos,out qpc));try{
#if DESKTOP_AUDIO_TEST
packets++;received+=(int)n;if((flags&2)!=0)silent+=(int)n;
#endif
var block=new short[checked((int)n*2)];if((flags&2)==0)Marshal.Copy(ptr,block,0,block.Length);foreach(short value in block){if(used==ring.Length){
#if DESKTOP_AUDIO_TEST
overflows++;
#endif
read=(read+2)%ring.Length;used-=2;}ring[(read+used)%ring.Length]=value;used++;}}finally{Check(capture.ReleaseBuffer(n));}Check(capture.GetNextPacketSize(out frames));}}}
  public void Mix(int[] output){lock(sync){if(disposed)return;if(!primed){if(used<reserve)return;primed=true;fade=0;}int n=Math.Min(output.Length,used);for(int i=0;i<n;i++){double gain=Math.Min(1,++fade/256.0)*(n<output.Length?Math.Min(1,(n-i)/256.0):1);output[i]+=(int)(ring[read]*gain);read=(read+1)%ring.Length;}used-=n;if(n<output.Length){
#if DESKTOP_AUDIO_TEST
underflows++;
#endif
primed=false;reserve=Math.Min(7680,reserve+960);}}}
  public void Dispose(){lock(sync){if(disposed)return;disposed=true;if(client!=null)try{client.Stop();}catch{}Release(capture);Release(client);if(signal!=null)signal.Dispose();if(process!=null)process.Dispose();}}
 }
 // Device/session discovery can stall. Keep it away from the 10ms capture/mix clock.
 // Only already-verified positive include sources enter this immutable snapshot.
 static Task StartMixer(Func<Input[]> snapshot,Func<bool> running){return Task.Factory.StartNew(()=>{
  var clock=Stopwatch.StartNew();long next=0;var mix=new int[960];var bytes=new byte[1920];double gain=1;
  using(var output=Console.OpenStandardOutput())while(running()){
   var sources=snapshot();foreach(var source in sources)source.Drain();long now=clock.ElapsedMilliseconds;if(now-next>100)next=now;
   while(now>=next&&running()){
    Array.Clear(mix,0,mix.Length);foreach(var source in sources)source.Mix(mix);double peak=0;foreach(int sample in mix)peak=Math.Max(peak,Math.Abs(sample));double target=peak>32700?32700/peak:1;gain=target<gain?target:Math.Min(1,gain+.01);
    for(int i=0;i<mix.Length;i++){short value=(short)Math.Max(Int16.MinValue,Math.Min(Int16.MaxValue,mix[i]*gain));bytes[i*2]=(byte)value;bytes[i*2+1]=(byte)(value>>8);}output.Write(bytes,0,bytes.Length);output.Flush();next+=10;
   }
   Thread.Sleep((int)Math.Max(1,Math.Min(5,next-clock.ElapsedMilliseconds)));
  }
 },CancellationToken.None,TaskCreationOptions.LongRunning,TaskScheduler.Default);}
 static bool Blocked(int pid,Dictionary<uint,uint> parents,HashSet<int> denied){if(denied.Count==0)return false;return ProcessAudio.Ancestors((uint)pid,parents).Any(id=>denied.Contains((int)id))||denied.Any(id=>ProcessAudio.Ancestors((uint)id,parents).Contains((uint)pid));}
 static bool Protected(int pid,int browser,Dictionary<uint,uint> parents){return ProcessAudio.Ancestors((uint)pid,parents).Any(id=>{string name;return ProcessAudio.ProcessNames.TryGetValue(id,out name)&&String.Equals(name,"RobotWindow.exe",StringComparison.OrdinalIgnoreCase);})||ProcessAudio.Ancestors((uint)pid,parents).Contains((uint)browser)||ProcessAudio.Ancestors((uint)browser,parents).Contains((uint)pid);}
 public static int Run(string[] args){
  bool probe=args[0]=="--desktop-sources";HashSet<int> permitted=null;
#if DESKTOP_AUDIO_TEST
  if(args[0]=="--desktop-mix-test"){if(args.Length!=5&&args.Length!=6)throw new Exception("test scope required");permitted=new HashSet<int>(args[4].Split(',').Select(Int32.Parse));}
#endif
  if((probe&&args.Length!=3)||(!probe&&permitted==null&&args.Length!=4&&args.Length!=5))throw new Exception("Invalid desktop audio request");if(ProcessAudio.Build()<20348)throw new Exception("当前 Windows 不支持桌面应用混音，请使用单个标签页共享");
  int option=permitted==null?4:5;var blocked=new HashSet<string>(args.Length>option?args[option].Split(new[]{','},StringSplitOptions.RemoveEmptyEntries):new string[0]);if(blocked.Count>256||blocked.Any(key=>!System.Text.RegularExpressions.Regex.IsMatch(key,"^[a-f0-9]{64}$")))throw new Exception("Invalid blocked application list");
  int browser=Int32.Parse(args[1]);string stamp=args[probe?2:3];using(var owner=Process.GetProcessById(browser)){if(owner.ProcessName.ToLowerInvariant()!="msedgewebview2"||owner.StartTime.ToUniversalTime().Ticks.ToString()!=stamp||owner.SessionId!=Process.GetCurrentProcess().SessionId)throw new Exception("无法验证声栖播放进程，已停止桌面声音");
  using(var tracker=new Tracker()){tracker.Refresh();if(probe){var map=ProcessAudio.ProcessParents();Console.Write(new System.Web.Script.Serialization.JavaScriptSerializer().Serialize(new{protocol="tongpin-desktop-mix-v1",sources=tracker.Active().Select(pid=>new{pid=pid,excluded=Protected(pid,browser,map)}).ToArray()}));return 0;}
  using(var parent=Process.GetProcessById(Int32.Parse(args[2]))){long parentStart=parent.StartTime.ToUniversalTime().Ticks;var streams=new Dictionary<int,Input>();var pending=new Dictionary<int,Task<Input>>();HashSet<int> chosen=new HashSet<int>();int running=1;var clock=Stopwatch.StartNew();long poll=0,endpoints=0;int observedChanges=-1;bool ready=false;Input[] live=new Input[0];Task mixer=null;
#if DESKTOP_AUDIO_TEST
long statistics=1000;
#endif

  try{while(true){if(mixer!=null&&mixer.IsFaulted)throw new Exception("桌面声音混音已停止："+mixer.Exception.GetBaseException().Message);long now=clock.ElapsedMilliseconds;if(now>=poll||observedChanges!=Interlocked.CompareExchange(ref SessionChanges,0,0)){observedChanges=Interlocked.CompareExchange(ref SessionChanges,0,0);owner.Refresh();parent.Refresh();if(owner.HasExited||owner.StartTime.ToUniversalTime().Ticks.ToString()!=stamp||parent.HasExited||parent.StartTime.ToUniversalTime().Ticks!=parentStart)break;if(now>=endpoints){tracker.Refresh();endpoints=now+2000;}var map=ProcessAudio.ProcessParents();var denied=blocked.Count==0?new HashSet<int>():map.Keys.Where(pid=>blocked.Contains(ProcessAudio.ApplicationKey((int)pid))).Select(pid=>(int)pid).ToHashSetCompat();var active=tracker.Active().Where(pid=>!Protected(pid,browser,map)&&!Blocked(pid,map,denied)&&(permitted==null||permitted.Contains(pid))).Where(pid=>{try{using(var p=Process.GetProcessById(pid))return p.SessionId==owner.SessionId;}catch{return false;}}).ToHashSetCompat();
   // Only ancestor-most foreign session roots are opened, to avoid duplicate audio.
   chosen=active.Where(pid=>!ProcessAudio.Ancestors((uint)pid,map).Skip(1).Any(p=>active.Contains((int)p))).ToHashSetCompat();if(chosen.Count>32)throw new Exception("同时发声的应用超过32个，请改用指定应用声音");
   foreach(var id in streams.Keys.ToArray())if(!chosen.Contains(id)||!streams[id].Alive()||Protected(id,browser,map)){streams[id].Dispose();streams.Remove(id);}
   foreach(var id in chosen)if(!streams.ContainsKey(id)&&!pending.ContainsKey(id)){int target=id;long expected;try{using(var p=Process.GetProcessById(id))expected=p.StartTime.ToUniversalTime().Ticks;}catch{continue;}var job=Task.Run(()=>new Input(target,expected));pending.Add(id,job);job.ContinueWith(t=>{if(Interlocked.CompareExchange(ref running,1,1)==0&&t.Status==TaskStatus.RanToCompletion)t.Result.Dispose();});}
   
#if DESKTOP_AUDIO_TEST
if(now>=statistics){using(var self=Process.GetCurrentProcess())Console.Error.WriteLine("TEST_STATS "+new System.Web.Script.Serialization.JavaScriptSerializer().Serialize(new{milliseconds=now,cpuMs=self.TotalProcessorTime.TotalMilliseconds,workingSet=self.WorkingSet64,privateBytes=self.PrivateMemorySize64,inputs=streams.Count,sources=streams.Values.Select(v=>v.DebugState()).ToArray()}));statistics=now+1000;}
#endif
poll=clock.ElapsedMilliseconds+200;if(!ready){Console.Error.WriteLine("READY 48000 2 s16le desktop-mix-v1");Console.Error.Flush();ready=true;mixer=StartMixer(()=>Interlocked.CompareExchange(ref live,null,null),()=>Interlocked.CompareExchange(ref running,1,1)!=0);}}
   foreach(var id in pending.Keys.ToArray())if(pending[id].IsCompleted){var task=pending[id];pending.Remove(id);if(task.IsFaulted){if(chosen.Contains(id))throw new Exception("应用声音采集失败，已停止桌面声音："+task.Exception.GetBaseException().Message);continue;}var source=task.Result;if(chosen.Contains(id)&&source.Alive()&&!Protected(id,browser,ProcessAudio.ProcessParents()))streams[id]=source;else source.Dispose();}
   Interlocked.Exchange(ref live,streams.Values.ToArray());Thread.Sleep(5);
  }}finally{Interlocked.Exchange(ref running,0);if(mixer!=null)try{mixer.Wait(1000);}catch{}foreach(var source in streams.Values)source.Dispose();foreach(var task in pending.Values){if(task.IsCompleted&&!task.IsFaulted)task.Result.Dispose();else if(task.IsFaulted){var ignored=task.Exception;}}}return 0;}}}
 }
}
static class AudioSetExtension{public static HashSet<T> ToHashSetCompat<T>(this IEnumerable<T> values){return new HashSet<T>(values);}}

