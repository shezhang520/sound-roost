using System;using System.IO;using System.Windows.Forms;using System.Threading.Tasks;using Microsoft.Web.WebView2.Core;using Microsoft.Web.WebView2.WinForms;
class FixtureTabReceiver:Form{
 WebView2 view=new WebView2();
 [STAThread]static void Main(string[] args){Application.EnableVisualStyles();Application.Run(new FixtureTabReceiver(args));}
 FixtureTabReceiver(string[] args){Text="声栖 · 标签页连接测试";Opacity=0;ShowInTaskbar=false;Controls.Add(view);view.Dock=DockStyle.Fill;Shown+=async(s,e)=>{try{var env=await CoreWebView2Environment.CreateAsync(null,args[1],new CoreWebView2EnvironmentOptions("--autoplay-policy=no-user-gesture-required"));await view.EnsureCoreWebView2Async(env);view.Source=new Uri(args[0]);await Task.Delay(90000);Close();}catch(Exception error){File.WriteAllText(args[2],error.ToString());Close();}};}
}
