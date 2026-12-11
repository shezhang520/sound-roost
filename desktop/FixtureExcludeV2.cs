using System;using System.IO;using System.Diagnostics;using System.Threading;
class SyntheticAudioV2 {
 static void Main(string[] args){
 if(args[0]=="--list"){Console.Write("{\"supported\":true,\"sources\":[]}");return;}
 if(args[0]=="--inspect"){var start=new ProcessStartInfo(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"ProcessInfo.exe"),"--inspect "+Int32.Parse(args[1]));start.UseShellExecute=false;start.CreateNoWindow=true;start.RedirectStandardOutput=true;start.RedirectStandardError=true;using(var child=Process.Start(start)){Console.Write(child.StandardOutput.ReadToEnd());Console.Error.Write(child.StandardError.ReadToEnd());child.WaitForExit();Environment.Exit(child.ExitCode);}return;}
 File.WriteAllText(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"args.json"),String.Join("|",args));Console.Error.WriteLine("READY synthetic");var bytes=new byte[3840];using(var output=Console.OpenStandardOutput())for(int i=0;i<250;i++){output.Write(bytes,0,bytes.Length);output.Flush();Thread.Sleep(20);}
 }
}