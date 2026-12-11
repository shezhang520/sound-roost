using System;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Runtime.InteropServices;
using System.Security.Cryptography.X509Certificates;
using System.Threading;
using System.Windows.Forms;

sealed class RuntimeRepairException : Exception {
 public readonly string HelpUrl;
 public RuntimeRepairException(string message,string url,Exception inner):base(message,inner){HelpUrl=url;}
}

static class StartupRepair {
 const string WebViewInstaller="https://go.microsoft.com/fwlink/p/?LinkId=2124703";
 const string WebViewHelp="https://developer.microsoft.com/microsoft-edge/webview2/#download";
 const string VcInstaller="https://aka.ms/vc14/vc_redist.x64.exe";
 const string VcHelp="https://learn.microsoft.com/cpp/windows/latest-supported-vc-redist";
 const int DllNotFound=unchecked((int)0xc0000135);

 [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)]
 static extern IntPtr LoadLibraryEx(string file,IntPtr fileHandle,uint flags);
 [DllImport("kernel32.dll",CharSet=CharSet.Ansi,ExactSpelling=true)]
 static extern IntPtr GetProcAddress(IntPtr module,string name);
 [DllImport("kernel32.dll")]static extern bool FreeLibrary(IntPtr module);
 [DllImport("kernel32.dll")]static extern uint SetErrorMode(uint mode);
 [UnmanagedFunctionPointer(CallingConvention.StdCall)]
 delegate int BrowserVersion(IntPtr browserFolder,out IntPtr version);

 public static bool VerifyExisting(string runtime,string ready,string build,Action<string> status){
  if(!File.Exists(ready)||File.ReadAllText(ready)!=build)return false;
  status(NativeText.Tr("正在自检运行文件…"));
  try{StartupAnimation.VerifyRuntime(runtime);return true;}
  catch{status(NativeText.Tr("正在修复缺失或损坏的内置文件…"));return false;}
 }

 public static void Ensure(string runtime,Action<string> status,Func<bool> closing){
  if(closing())return;
  if(NeedsVisualCpp(runtime)){
   Install("Microsoft Visual C++",VcInstaller,VcHelp,"/install /quiet /norestart",runtime,status,closing);
   if(!closing()&&NeedsVisualCpp(runtime))throw new RuntimeRepairException(NativeText.Tr("运行库安装后仍不可用，请重启 Windows 后重试。"),VcHelp,null);
  }
  if(closing()||HasWebView(runtime))return;
  Install("Microsoft Edge WebView2",WebViewInstaller,WebViewHelp,"/silent /install",runtime,status,closing);
  for(int attempt=0;attempt<24&&!closing();attempt++){if(HasWebView(runtime))return;Thread.Sleep(500);}
  if(!closing())throw new RuntimeRepairException(NativeText.Tr("运行库安装后仍不可用，请重启 Windows 后重试。"),WebViewHelp,null);
 }
 static bool HasWebView(string runtime){
  IntPtr module=LoadLibraryEx(Path.Combine(runtime,"WebView2Loader.dll"),IntPtr.Zero,0x900);
  if(module==IntPtr.Zero)return false;
  try{
   IntPtr address=GetProcAddress(module,"GetAvailableCoreWebView2BrowserVersionString");
   if(address==IntPtr.Zero)return false;
   var query=(BrowserVersion)Marshal.GetDelegateForFunctionPointer(address,typeof(BrowserVersion));
   IntPtr version;
   int result=query(IntPtr.Zero,out version);
   try{return result>=0&&version!=IntPtr.Zero&&!String.IsNullOrEmpty(Marshal.PtrToStringUni(version));}
   finally{if(version!=IntPtr.Zero)Marshal.FreeCoTaskMem(version);}
  }finally{FreeLibrary(module);}
 }
 static bool NeedsVisualCpp(string runtime){
  bool missing=false;
  foreach(string dll in new[]{"vcruntime140.dll","vcruntime140_1.dll","msvcp140.dll"})
   if(!File.Exists(Path.Combine(Environment.SystemDirectory,dll))&&!File.Exists(Path.Combine(runtime,dll)))missing=true;
  if(!missing)return false;
  uint old=SetErrorMode(0x8003);
  try{
   using(var probe=Process.Start(new ProcessStartInfo(Path.Combine(runtime,"node.exe"),"--version"){UseShellExecute=false,CreateNoWindow=true,WorkingDirectory=runtime})){
    if(!probe.WaitForExit(6000)){try{probe.Kill();}catch{}return false;}
    return probe.ExitCode==DllNotFound;
   }
  }finally{SetErrorMode(old);}
 }
 static void Install(string name,string url,string help,string arguments,string runtime,Action<string> status,Func<bool> closing){
  string file=Path.Combine(runtime,".repair-"+Guid.NewGuid().ToString("N")+".exe");
  try{
   status(NativeText.Tr("正在下载微软运行库…")+" "+name);
   Download(new Uri(url),file,closing);
   if(closing())return;
   status(NativeText.Tr("正在校验安装程序签名…"));
   Process installer;
   using(var verified=File.Open(file,FileMode.Open,FileAccess.Read,FileShare.Read)){
    if(!TrustedMicrosoft(file))throw new Exception(NativeText.Tr("安装程序的微软签名未通过校验。"));
    if(closing())return;
    status(NativeText.Tr("正在安装运行库，完成后会继续打开声栖…"));
    installer=Process.Start(new ProcessStartInfo(file,arguments){UseShellExecute=true,WindowStyle=ProcessWindowStyle.Hidden,WorkingDirectory=runtime});
   }
   using(installer){
    if(installer==null||!installer.WaitForExit(180000))throw new Exception(NativeText.Tr("运行库安装超时。"));
    int code=installer.ExitCode;
    if(code!=0&&code!=3010&&code!=1641&&code!=1638)throw new Exception(NativeText.Tr("运行库安装未完成")+" ("+code+")");
   }
  }catch(Exception error){throw new RuntimeRepairException(NativeText.Tr("无法自动修复微软运行库。")+" "+name+"\r\n"+error.Message,help,error);}
  finally{try{File.Delete(file);}catch{}}
 }
 static void Download(Uri url,string file,Func<bool> closing){
  for(int redirects=0;redirects<=6;redirects++){
   string host=url.IdnHost.ToLowerInvariant();
   if(url.Scheme!="https"||!url.IsDefaultPort||url.UserInfo.Length!=0||
      !(host=="aka.ms"||host=="microsoft.com"||host.EndsWith(".microsoft.com",StringComparison.Ordinal)))
    throw new Exception(NativeText.Tr("运行库下载地址校验失败。"));
   var request=(HttpWebRequest)WebRequest.Create(url);
   request.AllowAutoRedirect=false;request.Timeout=15000;request.ReadWriteTimeout=15000;request.UserAgent="Gardener Sound Roost Runtime Repair";
   using(var response=(HttpWebResponse)request.GetResponse()){
    int code=(int)response.StatusCode;
    if(code>=300&&code<400){
     if(!Uri.TryCreate(url,response.Headers["Location"],out url))throw new IOException(NativeText.Tr("运行库下载地址校验失败。"));
     continue;
    }
    const int cap=48*1024*1024;
    if(code!=200||response.ContentLength>cap)throw new IOException(NativeText.Tr("运行库下载未完成。"));
    using(var input=response.GetResponseStream())
    using(var output=File.Open(file,FileMode.CreateNew,FileAccess.Write,FileShare.None)){
     var buffer=new byte[65536];int count,total=0;var timer=Stopwatch.StartNew();
     while((count=input.Read(buffer,0,buffer.Length))>0){
      if(closing())return;
      total+=count;if(total>cap||timer.ElapsedMilliseconds>90000)throw new IOException(NativeText.Tr("运行库下载未完成。"));
      output.Write(buffer,0,count);
     }
     if(total<1024||response.ContentLength>=0&&response.ContentLength!=total)throw new IOException(NativeText.Tr("运行库下载未完成。"));
    }
    return;
   }
  }
  throw new IOException(NativeText.Tr("运行库下载地址校验失败。"));
 }

 [StructLayout(LayoutKind.Sequential,CharSet=CharSet.Unicode)]
 struct TrustFile {public uint size;[MarshalAs(UnmanagedType.LPWStr)]public string file;public IntPtr handle,subject;}
 [StructLayout(LayoutKind.Sequential)]
 struct TrustData {
  public uint size;public IntPtr callback,client;public uint ui,revocation,choice;public IntPtr file;
  public uint stateAction;public IntPtr state,url;public uint flags,context;public IntPtr signature;
 }
 [DllImport("wintrust.dll",ExactSpelling=true)]
 static extern int WinVerifyTrust(IntPtr window,ref Guid action,ref TrustData data);
 static bool TrustedMicrosoft(string file){
  var target=new TrustFile{size=(uint)Marshal.SizeOf(typeof(TrustFile)),file=file};
  IntPtr address=Marshal.AllocHGlobal(Marshal.SizeOf(typeof(TrustFile)));
  Marshal.StructureToPtr(target,address,false);
  var action=new Guid("00AAC56B-CD44-11D0-8CC2-00C04FC295EE");
  var data=new TrustData{size=(uint)Marshal.SizeOf(typeof(TrustData)),ui=2,revocation=1,choice=1,file=address,stateAction=1,flags=0x80};
  try{
   if(WinVerifyTrust(new IntPtr(-1),ref action,ref data)!=0)return false;
   using(var certificate=new X509Certificate2(X509Certificate.CreateFromSignedFile(file)))
    return certificate.GetNameInfo(X509NameType.SimpleName,false)=="Microsoft Corporation";
  }finally{
   data.stateAction=2;WinVerifyTrust(new IntPtr(-1),ref action,ref data);
   Marshal.DestroyStructure(address,typeof(TrustFile));Marshal.FreeHGlobal(address);
  }
 }
 public static bool OfferHelp(IWin32Window owner,Exception error){
  var repair=error as RuntimeRepairException;
  if(repair==null)return false;
  if(MessageBox.Show(owner,repair.Message+"\r\n\r\n"+NativeText.Tr("打开微软官方安装页面？"),NativeText.Tr("声栖启动失败"),MessageBoxButtons.YesNo,MessageBoxIcon.Warning)==DialogResult.Yes){
   try{Process.Start(new ProcessStartInfo(repair.HelpUrl){UseShellExecute=true});}
   catch{MessageBox.Show(owner,repair.HelpUrl,NativeText.Tr("官方下载页面"));}
  }
  return true;
 }
}
