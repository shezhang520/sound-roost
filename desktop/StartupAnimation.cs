using System;using System.Drawing;using System.Drawing.Drawing2D;using System.Diagnostics;using System.IO;using System.Reflection;using System.Security.Cryptography;using System.Collections.Generic;using System.Web.Script.Serialization;using System.Windows.Forms;
// Original code-native brand animation; no downloaded media or device capture.
class StartupAnimation:Control{
 readonly Stopwatch clock=Stopwatch.StartNew();readonly System.Windows.Forms.Timer timer=new System.Windows.Forms.Timer();
 public string StatusText="";public long Elapsed{get{return clock.ElapsedMilliseconds;}}public bool Failed;
 public StartupAnimation(){SetStyle(ControlStyles.AllPaintingInWmPaint|ControlStyles.UserPaint|ControlStyles.OptimizedDoubleBuffer|ControlStyles.ResizeRedraw,true);Dock=DockStyle.Fill;timer.Interval=25;timer.Tick+=(s,e)=>Invalidate();timer.Start();}
 public void RestartAnimation(){Failed=false;clock.Restart();timer.Start();Invalidate();}public void StopAnimation(){timer.Stop();Invalidate();}protected override void Dispose(bool disposing){if(disposing)timer.Dispose();base.Dispose(disposing);}
 static float Ease(double value){float x=(float)Math.Max(0,Math.Min(1,value));return 1-(float)Math.Pow(1-x,3);}
 static GraphicsPath Round(RectangleF r,float radius){var p=new GraphicsPath();float d=radius*2;p.AddArc(r.X,r.Y,d,d,180,90);p.AddArc(r.Right-d,r.Y,d,d,270,90);p.AddArc(r.Right-d,r.Bottom-d,d,d,0,90);p.AddArc(r.X,r.Bottom-d,d,d,90,90);p.CloseFigure();return p;}
 static void DrawLoadingRing(Graphics graphics,double milliseconds,float opacity){
  var bounds=new RectangleF(242,255,26,26);
  float angle=(float)((milliseconds%1100)*360/1100)-90;
  using(var track=new Pen(Color.FromArgb((int)(52*opacity),189,239,132),4))
  using(var trail=new Pen(Color.FromArgb((int)(108*opacity),189,239,132),4))
  using(var head=new Pen(Color.FromArgb((int)(255*opacity),189,239,132),4)){
   track.StartCap=track.EndCap=LineCap.Round;
   trail.StartCap=trail.EndCap=LineCap.Round;
   head.StartCap=head.EndCap=LineCap.Round;
   graphics.DrawEllipse(track,bounds);
   graphics.DrawArc(trail,bounds,angle-104,104);
   graphics.DrawArc(head,bounds,angle-68,68);
  }
 }
 protected override void OnPaint(PaintEventArgs e){base.OnPaint(e);var g=e.Graphics;g.SmoothingMode=SmoothingMode.AntiAlias;g.TextRenderingHint=System.Drawing.Text.TextRenderingHint.ClearTypeGridFit;float scale=Math.Min(Width/510f,Height/300f);g.ScaleTransform(scale,scale);g.Clear(Color.FromArgb(18,28,21));using(var edge=new Pen(Color.FromArgb(65,86,52),1))using(var frame=Round(new RectangleF(.7f,.7f,508.6f,298.6f),22))g.DrawPath(edge,frame);
 double ms=Failed?Math.Max(Elapsed,1800):Elapsed;float enter=Ease(ms/300),move=Ease((ms-1050)/470),logoX=223-49*move,logoY=103;int alpha=(int)(255*enter);float size=64*(.86f+.14f*enter);var box=new RectangleF(logoX+(64-size)/2,logoY+(64-size)/2,size,size);using(var b=new SolidBrush(Color.FromArgb(alpha,189,239,132)))using(var p=Round(box,18))g.FillPath(b,p);
 using(var pen=new Pen(Color.FromArgb(alpha,41,66,26),3.7f)){pen.StartCap=LineCap.Round;pen.EndCap=LineCap.Round;if(ms>=430&&ms<1010){float blink=ms<650?1:ms<830?1-Ease((ms-650)/95):Ease((ms-830)/95);g.DrawLine(pen,logoX+22,logoY+27,logoX+22,logoY+32);g.DrawLine(pen,logoX+42,logoY+29-blink*2.5f,logoX+42,logoY+29+blink*2.5f);g.DrawArc(pen,logoX+24,logoY+34,16,9,5,170);}else{float[] h={10,24,34,23,11};for(int i=0;i<5;i++){float x=logoX+16+i*8;g.DrawLine(pen,x,logoY+32-h[i]/2,x,logoY+32+h[i]/2);}}}
 float words=Ease((ms-1260)/360);if(words>0){int a=(int)(255*words);using(var font=new Font("Microsoft YaHei UI",27,FontStyle.Bold))using(var b=new SolidBrush(Color.FromArgb(a,225,237,213)))g.DrawString("声栖",font,b,256+10*(1-words),102);using(var font=new Font("Segoe UI",10,FontStyle.Regular))using(var b=new SolidBrush(Color.FromArgb((int)(210*words),169,194,145)))g.DrawString("tongping",font,b,261,147);}
 if(ms>1550){float f=Ease((ms-1550)/220);using(var font=new Font("Microsoft YaHei UI",9))using(var b=new SolidBrush(Color.FromArgb((int)(185*f),174,198,153)))using(var fmt=new StringFormat{Alignment=StringAlignment.Center}){string text=StatusText??"";if(text.Length>54)text=text.Substring(0,54)+"…";g.DrawString(text,font,b,new RectangleF(40,209,430,42),fmt);}if(!Failed)DrawLoadingRing(g,ms,f);}
 using(var pen=new Pen(Color.FromArgb(110,143,105),1.3f)){g.DrawLine(pen,480,18,488,26);g.DrawLine(pen,488,18,480,26);}}
 protected override void OnMouseDown(MouseEventArgs e){if(e.X>Width-42&&e.Y<40)FindForm().Close();base.OnMouseDown(e);}
 public static void VerifyRuntime(string root){using(var stream=Assembly.GetExecutingAssembly().GetManifestResourceStream("Tongpin.Integrity")){if(stream==null)throw new Exception("Runtime integrity manifest missing");string text;using(var reader=new StreamReader(stream))text=reader.ReadToEnd();var rows=new JavaScriptSerializer().Deserialize<Dictionary<string,string>>(text);string prefix=Path.GetFullPath(root)+Path.DirectorySeparatorChar;foreach(var row in rows){string file=Path.GetFullPath(Path.Combine(root,row.Key));if(!file.StartsWith(prefix,StringComparison.OrdinalIgnoreCase)||!File.Exists(file))throw new Exception(NativeText.Tr("运行文件自检失败，请重新下载完整客户端。"));using(var input=File.OpenRead(file))using(var hash=SHA256.Create()){string actual=BitConverter.ToString(hash.ComputeHash(input)).Replace("-","").ToLowerInvariant();if(actual!=row.Value)throw new Exception(NativeText.Tr("运行文件自检失败，请重新下载完整客户端。"));}}}}
}
