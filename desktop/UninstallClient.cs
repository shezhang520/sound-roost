using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;

internal static class TongpinUninstall {
 const string CloseEvent=@"Local\GardenerSoundRoostCloseForUninstall";
 const string LauncherMutex=@"Local\GardenerSoundRoostHostLauncherV040";
 static readonly JavaScriptSerializer Json=new JavaScriptSerializer();
 static readonly StringComparer IgnoreCase=StringComparer.OrdinalIgnoreCase;
 static readonly string Own=Path.GetFullPath(Application.ExecutablePath);
 static readonly string Portable=Environment.GetEnvironmentVariable("TONGPIN_HOME");
 static readonly string Data=Path.GetFullPath(String.IsNullOrEmpty(Portable)?Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),"GardenerSoundRoost"):Path.Combine(Portable,"data"));
 static readonly string Cache=Path.GetFullPath(String.IsNullOrEmpty(Portable)?Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"GardenerSoundRoost"):Portable);

 [DllImport("winsqlite3.dll",CallingConvention=CallingConvention.Cdecl)] static extern int sqlite3_open_v2(byte[] name,out IntPtr db,int flags,IntPtr vfs);
 [DllImport("winsqlite3.dll",CallingConvention=CallingConvention.Cdecl)] static extern int sqlite3_prepare_v2(IntPtr db,byte[] sql,int size,out IntPtr statement,IntPtr tail);
 [DllImport("winsqlite3.dll",CallingConvention=CallingConvention.Cdecl)] static extern int sqlite3_step(IntPtr statement);
 [DllImport("winsqlite3.dll",CallingConvention=CallingConvention.Cdecl)] static extern IntPtr sqlite3_column_text(IntPtr statement,int col);
 [DllImport("winsqlite3.dll",CallingConvention=CallingConvention.Cdecl)] static extern int sqlite3_column_bytes(IntPtr statement,int col);
 [DllImport("winsqlite3.dll",CallingConvention=CallingConvention.Cdecl)] static extern int sqlite3_finalize(IntPtr statement);
 [DllImport("winsqlite3.dll",CallingConvention=CallingConvention.Cdecl)] static extern int sqlite3_close(IntPtr db);

 static string ClientDirectory { get { return Path.GetDirectoryName(Own); } }
 static string Quote(string value){return "\""+value+"\"";}
 static bool Child(string root,string location){return location.StartsWith(root.TrimEnd('\\')+"\\",StringComparison.OrdinalIgnoreCase);}
 static bool IsClient(string f){
  if(!File.Exists(f)||!String.Equals(Path.GetExtension(f),".exe",StringComparison.OrdinalIgnoreCase))return false;
  var version=FileVersionInfo.GetVersionInfo(f);
  const string clientName=@"^(?:声栖[- ].*客户端|Sound-Roost-\d+\.\d+\.\d+-Windows-x64-Client)(?: \(\d+\))?\.exe$";
  return Regex.IsMatch(version.OriginalFilename??Path.GetFileName(f),clientName,RegexOptions.IgnoreCase)||
    Regex.IsMatch(Path.GetFileName(f),clientName,RegexOptions.IgnoreCase);
 }
 static byte[] Utf8(string value){return Encoding.UTF8.GetBytes(value+"\0");}
 static string[] ReadNames(string dbPath,string query){
  IntPtr db=IntPtr.Zero,statement=IntPtr.Zero;
  var names=new List<string>();
  try{
   if(sqlite3_open_v2(Utf8(dbPath),out db,1,IntPtr.Zero)!=0||sqlite3_prepare_v2(db,Utf8(query),-1,out statement,IntPtr.Zero)!=0)
    throw new IOException("无法读取资料清单。请退出声栖后重试。");
   int step;
   while((step=sqlite3_step(statement))==100){
    byte[] bytes=new byte[sqlite3_column_bytes(statement,0)];
    Marshal.Copy(sqlite3_column_text(statement,0),bytes,0,bytes.Length);
    names.Add(Encoding.UTF8.GetString(bytes));
   }
   if(step!=101)throw new IOException("资料清单未能读取完整。请退出声栖后重试。");
   return names.ToArray();
  }finally{if(statement!=IntPtr.Zero)sqlite3_finalize(statement);if(db!=IntPtr.Zero)sqlite3_close(db);}
 }
 static string ChannelStore(){
  string config=Path.Combine(Data,"storage-location.json"),root=Path.Combine(Data,"pingduanfile");
  if(!File.Exists(config))return root;
  var settings=Json.Deserialize<Dictionary<string,object>>(File.ReadAllText(config));
  string home=settings["base"] as string;
  if(String.IsNullOrEmpty(home)||!Path.IsPathRooted(home))throw new IOException("频道保存位置无法验证。");
  root=Path.GetFullPath(Path.Combine(home,"pingduanfile"));
  if(!Child(Data,root)&&Directory.Exists(root)){
   var marker=Json.Deserialize<Dictionary<string,object>>(File.ReadAllText(Path.Combine(root,".tongpin-storage.json")));
   string owner;
   using(var sha=SHA256.Create())owner=BitConverter.ToString(sha.ComputeHash(Encoding.UTF8.GetBytes(Data.ToLowerInvariant()))).Replace("-","").ToLowerInvariant();
   if(!String.Equals(marker["owner"] as string,owner,StringComparison.Ordinal))throw new IOException("自定义频道目录无法验证归属。");
  }
  return root;
 }
 static string Inventory(string client,bool remove){
  string root=ChannelStore(),database=Path.Combine(root,"index.sqlite");
  if(!File.Exists(database))database=Path.Combine(Data,"tongpin.sqlite");
  var text=new StringBuilder(client+Environment.NewLine+Environment.NewLine);
  text.AppendLine(remove?"将删除的本机资料":"将保留的本机资料").AppendLine(Data);
  if(!Child(Data,root))text.AppendLine(root);
  if(!File.Exists(database))return text.AppendLine("未找到已保存的账号或频道。 ").ToString();
  try{
   bool tracked=ReadNames(database,"SELECT name FROM sqlite_master WHERE type='table' AND name='desktop_local_accounts'").Length>0;
   const string online="length(u.id)=39 AND u.id LIKE 'online-%' AND u.email=u.id||'@accounts.tongpin.invalid'";
   string local=tracked?" OR EXISTS (SELECT 1 FROM desktop_local_accounts a WHERE a.user_id=u.id)":"";
   var accounts=ReadNames(database,"SELECT name || '  ' || CASE WHEN "+online+" THEN '在线账号' ELSE email END FROM users u WHERE ("+online+")"+local+" ORDER BY name");
   var channels=ReadNames(database,"SELECT name FROM rooms ORDER BY name");
   text.AppendLine().AppendLine("账号  "+accounts.Length);
   foreach(var a in accounts)text.AppendLine("  "+a);
   if(!tracked)text.AppendLine("  旧资料库尚未记录本机登录，请先在新版客户端中核对账号。");
   text.AppendLine().AppendLine("本机频道  "+channels.Length);
   foreach(var c in channels)text.AppendLine("  "+c);
  }catch(DllNotFoundException){if(remove)throw;}
  catch(IOException){if(remove)throw;text.AppendLine("当前资料库的账号清单暂不可读。");}
  return text.ToString();
 }
 static bool Reparse(string location){return (File.GetAttributes(location)&FileAttributes.ReparsePoint)!=0;}
 static void CheckParents(string location){
  for(string parent=Path.GetDirectoryName(location);!String.IsNullOrEmpty(parent);parent=Path.GetDirectoryName(parent))
   if(Directory.Exists(parent)&&Reparse(parent))throw new IOException("保存路径穿过了一个链接，请手动检查："+parent);
 }
 static void CheckTree(string location){
  if(Reparse(location))throw new IOException("目录内有链接，需要手动检查后再删除："+location);
  if(Directory.Exists(location))foreach(string entry in Directory.EnumerateFileSystemEntries(location))CheckTree(entry);
 }
 static void OpenFolder(string folder){
  if(Directory.Exists(folder))Process.Start(new ProcessStartInfo(folder){UseShellExecute=true});
 }
 static void RemoveScheme(string client){
  try{const string root=@"Software\Classes\tongpin";
   using(var key=Microsoft.Win32.Registry.CurrentUser.OpenSubKey(root+@"\shell\open\command")){
    if(key==null||!IgnoreCase.Equals(key.GetValue("") as string,Quote(client)+" \"%1\""))return;
   }
   Microsoft.Win32.Registry.CurrentUser.DeleteSubKeyTree(root,false);
  }catch{}
 }
 static void Apply(string[] args){
  if(args.Length!=4||(args[3]!="keep"&&args[3]!="remove"))return;
  string client=Path.GetFullPath(args[1]),helper=Path.GetFullPath(args[2]);
  bool remove=args[3]=="remove";
  string temp=Path.GetFullPath(Path.GetTempPath());
  if(!Child(temp,Own)||!Path.GetFileName(ClientDirectory).StartsWith("TongpinUninstall-",StringComparison.Ordinal)||
    !IgnoreCase.Equals(Path.GetDirectoryName(client),Path.GetDirectoryName(helper))||!IgnoreCase.Equals(Path.GetFileName(helper),"Uninstall.exe")||!IsClient(client))
   throw new IOException("无法验证卸载位置。");
  try{using(var mutex=Mutex.OpenExisting(LauncherMutex)){
   try{if(!mutex.WaitOne(18000))throw new IOException("声栖仍在运行。请在托盘退出声栖后重试。");mutex.ReleaseMutex();}
   catch(AbandonedMutexException){mutex.ReleaseMutex();}
  }}catch(WaitHandleCannotBeOpenedException){}
  CheckParents(client);
  if(File.Exists(helper)&&Reparse(helper)||Reparse(client))throw new IOException("程序路径包含链接，请在真实程序目录中卸载。");
  var dirs=new List<string>();
  if(remove){
   string channels=ChannelStore();
   if(!Child(Data,channels)&&Directory.Exists(channels))dirs.Add(channels);
   if(Directory.Exists(Data))dirs.Add(Data);
  }
  if(Directory.Exists(Cache)&&!Reparse(Cache))foreach(string directory in Directory.GetDirectories(Cache,"runtime-*")){
   if(Child(Cache,directory)&&Regex.IsMatch(Path.GetFileName(directory),@"^runtime-\d+\.\d+\.\d+$")&&File.Exists(Path.Combine(directory,".ready")))dirs.Add(directory);
  }
  foreach(string directory in dirs){CheckParents(directory);CheckTree(directory);}
  File.Delete(client);
  foreach(string directory in dirs)Directory.Delete(directory,true);
  RemoveScheme(client);
  if(File.Exists(helper))File.Delete(helper);
  MessageBox.Show(remove?"声栖和所选本机资料已删除。":"声栖已卸载，本机个人及频道资料已保留。","声栖卸载完成",MessageBoxButtons.OK,MessageBoxIcon.Information);
 }
 [STAThread] static void Main(string[] args){
  Application.EnableVisualStyles();Application.SetCompatibleTextRenderingDefault(false);
  try{
   if(args.Length>0&&args[0]=="--apply"){Apply(args);return;}
   string client=args.Length==2&&args[0]=="--client"?Path.GetFullPath(args[1]):Directory.GetFiles(ClientDirectory,"*.exe").FirstOrDefault(IsClient);
   if(String.IsNullOrEmpty(client)||!IgnoreCase.Equals(Path.GetDirectoryName(client),ClientDirectory)||!IsClient(client))throw new IOException("请把 Uninstall.exe 放在声栖客户端所在的目录，再运行卸载器。");
   using(var form=new Form{Text="卸载声栖",ClientSize=new Size(640,520),StartPosition=FormStartPosition.CenterScreen,MinimumSize=new Size(570,465),Font=new Font("Microsoft YaHei UI",9)}){
    var panel=new TableLayoutPanel{Dock=DockStyle.Fill,Padding=new Padding(18),ColumnCount=1,RowCount=5};
    panel.RowStyles.Add(new RowStyle(SizeType.AutoSize));panel.RowStyles.Add(new RowStyle(SizeType.AutoSize));panel.RowStyles.Add(new RowStyle(SizeType.Percent,100));panel.RowStyles.Add(new RowStyle(SizeType.AutoSize));
    form.Controls.Add(panel);
    panel.Controls.Add(new Label{Text="选择本机资料如何处理，确认后才会卸载声栖。",AutoSize=true,Padding=new Padding(0,0,0,7)});
    var options=new FlowLayoutPanel{Dock=DockStyle.Fill,AutoSize=true};
    var keep=new RadioButton{Text="保留个人与频道资料（默认）",AutoSize=true,Checked=true};
    var remove=new RadioButton{Text="删除本机个人与频道资料",AutoSize=true};options.Controls.Add(keep);options.Controls.Add(remove);panel.Controls.Add(options);
    var info=new TextBox{Multiline=true,ReadOnly=true,Dock=DockStyle.Fill,ScrollBars=ScrollBars.Both,WordWrap=false};panel.Controls.Add(info);
    var footer=new FlowLayoutPanel{Dock=DockStyle.Fill,AutoSize=true,Padding=new Padding(0,6,0,0)};panel.Controls.Add(footer);
    var data=new Button{Text="打开个人资料",AutoSize=true};var channels=new Button{Text="打开频道目录",AutoSize=true};
    var cancel=new Button{Text="取消",AutoSize=true};var confirm=new Button{Text="确认卸载",AutoSize=true};
    footer.Controls.Add(data);footer.Controls.Add(channels);footer.Controls.Add(cancel);footer.Controls.Add(confirm);
    data.Click+=(o,e)=>OpenFolder(Data);channels.Click+=(o,e)=>{try{OpenFolder(ChannelStore());}catch(Exception err){MessageBox.Show(err.Message,"声栖");}};
    cancel.Click+=(o,e)=>form.Close();form.CancelButton=cancel;
    Action refresh=()=>{try{info.Text=Inventory(client,remove.Checked);confirm.Enabled=true;}catch(Exception err){info.Text=err.Message;confirm.Enabled=false;}};
    remove.CheckedChanged+=(o,e)=>refresh();refresh();
    confirm.Click+=(o,e)=>{
     string message=remove.Checked?"将永久删除预览所列的本机账号和频道资料。请先备份重要文件。确认卸载吗？":"将卸载声栖并保留本机个人与频道资料。确认继续吗？";
     if(MessageBox.Show(form,message,"确认卸载",MessageBoxButtons.OKCancel,MessageBoxIcon.Warning,MessageBoxDefaultButton.Button2)!=DialogResult.OK)return;
     try{
      string folder=Path.Combine(Path.GetTempPath(),"TongpinUninstall-"+Guid.NewGuid().ToString("N"));Directory.CreateDirectory(folder);
      string worker=Path.Combine(folder,"Uninstall.exe");File.Copy(Own,worker);
      try{using(var signal=EventWaitHandle.OpenExisting(CloseEvent))signal.Set();}catch(WaitHandleCannotBeOpenedException){}
      Process.Start(new ProcessStartInfo(worker,"--apply "+Quote(client)+" "+Quote(Own)+" "+(remove.Checked?"remove":"keep")){UseShellExecute=false});
      form.Close();
     }catch(Exception err){MessageBox.Show(form,err.Message,"无法开始卸载");}
    };
    Application.Run(form);
   }
  }catch(Exception error){MessageBox.Show(error.Message,"声栖卸载",MessageBoxButtons.OK,MessageBoxIcon.Error);}
 }
}
