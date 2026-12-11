using System;
using System.IO;
using System.Runtime.InteropServices;

// RtlGetVersion reports the real kernel version even when a .NET manifest or
// compatibility setting would make Environment.OSVersion report an older OS.
static class WindowsEnvironment {
 [StructLayout(LayoutKind.Sequential,CharSet=CharSet.Unicode)]
 struct VersionInfo {
  public uint size,major,minor,build,platform;
  [MarshalAs(UnmanagedType.ByValTStr,SizeConst=128)]public string servicePack;
 }
 [DllImport("ntdll.dll",CharSet=CharSet.Unicode)]static extern int RtlGetVersion(ref VersionInfo value);
 public static Version ActualVersion(){var value=new VersionInfo();value.size=(uint)Marshal.SizeOf(typeof(VersionInfo));if(RtlGetVersion(ref value)!=0)throw new Exception("无法读取 Windows 系统版本，请检查系统是否完整。");return new Version((int)value.major,(int)value.minor,(int)value.build);}
 public static bool Supported(Version value){return value.Major>=10;}
 public static string ReadStartupStatus(string file){
  using(var stream=new FileStream(file,FileMode.Open,FileAccess.Read,FileShare.ReadWrite|FileShare.Delete))
  using(var reader=new StreamReader(stream))return reader.ReadToEnd();
 }
 public static void Check(){
  var actual=ActualVersion();
  if(!Environment.Is64BitOperatingSystem)throw new Exception("当前声栖需要 64 位 Windows 10 / Windows Server 2016 或更新系统。");
  if(!Supported(actual))throw new Exception("当前系统内核为 Windows "+actual+"，无法运行此版本声栖。\r\n需要 Windows 10 / Windows Server 2016 或更新的 64 位系统。Windows Server 2012 / 2012 R2 不受支持。\r\n请升级服务器系统，或使用 Ubuntu / Debian 版声栖服务端；资料不需要删除。");
  if(Environment.OSVersion.Version.Major<10)throw new Exception("检测到 Windows 兼容模式正在模拟旧系统。请在声栖 EXE 的“属性 → 兼容性”中关闭兼容模式，然后重新启动。");
 }
}
