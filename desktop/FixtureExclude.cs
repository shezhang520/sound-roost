using System;using System.IO;using System.Threading;
class SyntheticAudio {
 static void Main(string[] args) {
  if(args[0]=="--list"){Console.Write("{\"supported\":true,\"sources\":[]}");return;}
  File.WriteAllText(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"args.json"),String.Join("|",args));
  Console.Error.WriteLine("READY synthetic");var buffer=new byte[3840];
  for(int i=0;i<buffer.Length;i+=4){short sample=(short)(Math.Sin(i*.1)*300);buffer[i]=(byte)sample;buffer[i+1]=(byte)(sample>>8);buffer[i+2]=buffer[i];buffer[i+3]=buffer[i+1];}
  var output=Console.OpenStandardOutput();for(int j=0;j<300;j++){output.Write(buffer,0,buffer.Length);output.Flush();Thread.Sleep(20);}
 }
}
