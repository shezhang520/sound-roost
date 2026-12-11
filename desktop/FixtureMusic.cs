using System;using System.IO;using System.Media;using System.Threading;using System.Diagnostics;
class FixtureMusic{
 static SoundPlayer sound;
 static void Main(string[] args){try{int frequency=int.Parse(args[0]),parent=int.Parse(args[1]);var buffer=new MemoryStream();var w=new BinaryWriter(buffer);int samples=48000;w.Write(System.Text.Encoding.ASCII.GetBytes("RIFF"));w.Write(36+samples*4);w.Write(System.Text.Encoding.ASCII.GetBytes("WAVEfmt "));w.Write(16);w.Write((short)1);w.Write((short)2);w.Write(48000);w.Write(192000);w.Write((short)4);w.Write((short)16);w.Write(System.Text.Encoding.ASCII.GetBytes("data"));w.Write(samples*4);for(int i=0;i<samples;i++){short value=(short)(32*Math.Sin(2*Math.PI*frequency*i/48000));w.Write(value);w.Write(value);}buffer.Position=0;sound=new SoundPlayer(buffer);sound.Load();sound.PlayLooping();Console.WriteLine("READY");for(int i=0;i<1200;i++){Thread.Sleep(250);if(Process.GetProcessById(parent).HasExited)break;}sound.Stop();}catch(Exception e){Console.Error.WriteLine(e.Message);Environment.Exit(1);}}
}

