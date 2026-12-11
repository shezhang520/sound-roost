using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using Microsoft.Win32;

sealed class SteamActivity {
 sealed class Game {
  public string Id,Name,Folder;
 }
 sealed class Library {
  public DateTime ReadAt;
  public readonly Dictionary<string,Game> Games=new Dictionary<string,Game>();
 }
 sealed class RunningGame {
  public string Id;
  public DateTime Started;
 }
 static readonly Regex Field=new Regex(@"^[ \t]*""(?<key>path|appid|name|installdir|\d+)""[ \t]+""(?<value>(?:\\.|[^""\\\r\n])*)""",RegexOptions.Multiline|RegexOptions.IgnoreCase);
 static readonly Regex ProcessEvent=new Regex(@"^\[(?<time>\d{4}-\d\d-\d\d \d\d:\d\d:\d\d)\] AppID (?<id>\d{1,10}) (?:(?<add>adding) PID (?<pid>\d+) as a tracked process|no longer tracking PID (?<pid>\d+))",RegexOptions.Multiline);
 static readonly TimeSpan CatalogLifetime=TimeSpan.FromSeconds(45);
 readonly Dictionary<string,Library> libraries=new Dictionary<string,Library>(StringComparer.OrdinalIgnoreCase);
 readonly Dictionary<int,RunningGame> running=new Dictionary<int,RunningGame>();
 string steamRoot,logPath;
 DateTime rootChecked,logChecked;
 long logLength=-1,logStamp;

 public string GameName(string executable,int pid,DateTime? created,out string id){
  id=null;
  string steamApps=null,gameFolder=null;
  if(IsLocalPath(executable)){
   const string libraryMarker=@"\steamapps\common\";
   int index=executable.IndexOf(libraryMarker,StringComparison.OrdinalIgnoreCase);
   if(index>=0){
    var rest=executable.Substring(index+libraryMarker.Length);
    int end=rest.IndexOf('\\');
    if(end>0){
     steamApps=executable.Substring(0,index)+@"\steamapps";
     gameFolder=rest.Substring(0,end);
    }
   }
  }
  Game folderMatch=null;
  if(steamApps!=null){
   foreach(var game in ReadLibrary(steamApps).Games.Values){
    if(!String.Equals(game.Folder,gameFolder,StringComparison.OrdinalIgnoreCase))continue;
    if(folderMatch!=null){folderMatch=null;break;}
    folderMatch=game;
   }
   if(folderMatch!=null){id=folderMatch.Id;return folderMatch.Name;}
  }
  if(!created.HasValue)return null;
  var root=SteamRoot(steamApps);
  if(root==null)return null;
  UpdateRunningGames(Path.Combine(root,"logs","gameprocess_log.txt"));
  RunningGame started;
  if(!running.TryGetValue(pid,out started)||started.Started.AddSeconds(3)<created.Value)return null;
  foreach(var library in SteamLibraries(root,steamApps)){
   Game game;
   if(ReadLibrary(library).Games.TryGetValue(started.Id,out game)){id=game.Id;return game.Name;}
  }
  return null;
 }

 string SteamRoot(string steamApps){
  if(steamApps!=null){
   var adjacent=Path.GetDirectoryName(steamApps);
   if(File.Exists(Path.Combine(adjacent,"logs","gameprocess_log.txt")))return adjacent;
  }
  var now=DateTime.UtcNow;
  if(now-rootChecked<CatalogLifetime)return steamRoot;
  rootChecked=now;
  foreach(var candidate in new[]{
   RegistryPath(Registry.CurrentUser,@"Software\Valve\Steam","SteamPath"),
   RegistryPath(Registry.LocalMachine,@"SOFTWARE\WOW6432Node\Valve\Steam","InstallPath"),
   RegistryPath(Registry.LocalMachine,@"SOFTWARE\Valve\Steam","InstallPath"),
   Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86),"Steam"),
  }){
   var root=candidate==null?null:candidate.Replace('/','\\').TrimEnd('\\');
   if(IsLocalPath(root)&&Directory.Exists(Path.Combine(root,"steamapps")))return steamRoot=root;
  }
  return steamRoot=null;
 }
 static string RegistryPath(RegistryKey hive,string path,string value){
  try{using(var key=hive.OpenSubKey(path,false))return key==null?null:key.GetValue(value) as string;}
  catch(UnauthorizedAccessException){return null;}
  catch(System.Security.SecurityException){return null;}
  catch(IOException){return null;}
 }
 static IEnumerable<string> SteamLibraries(string root,string preferred){
  var locations=new HashSet<string>(StringComparer.OrdinalIgnoreCase);
  if(preferred!=null&&locations.Add(preferred))yield return preferred;
  var primary=Path.Combine(root,"steamapps");
  if(locations.Add(primary))yield return primary;
  string folders=ReadText(Path.Combine(primary,"libraryfolders.vdf"),512*1024,false);
  foreach(Match field in Field.Matches(folders)){
   string key=field.Groups["key"].Value;
   if(!String.Equals(key,"path",StringComparison.OrdinalIgnoreCase)&&!Char.IsDigit(key[0]))continue;
   var folder=ValueOf(field).Replace('/','\\').TrimEnd('\\');
   if(!IsLocalPath(folder)||folder.IndexOfAny(Path.GetInvalidPathChars())>=0)continue;
   var steamApps=Path.Combine(folder,"steamapps");
   if(locations.Add(steamApps))yield return steamApps;
   if(locations.Count>=32)yield break;
  }
 }
 Library ReadLibrary(string directory){
  Library library;
  var now=DateTime.UtcNow;
  if(libraries.TryGetValue(directory,out library)&&now-library.ReadAt<CatalogLifetime)return library;
  if(libraries.Count>=32)libraries.Clear();
  library=new Library{ReadAt=now};
  libraries[directory]=library;
  try{
   foreach(string file in Directory.EnumerateFiles(directory,"appmanifest_*.acf",SearchOption.TopDirectoryOnly)){
    var game=new Game();
    foreach(Match field in Field.Matches(ReadText(file,64*1024,false))){
     string key=field.Groups["key"].Value.ToLowerInvariant();
     if(key=="appid"&&game.Id==null)game.Id=ValueOf(field);
     if(key=="name"&&game.Name==null)game.Name=ValueOf(field);
     if(key=="installdir"&&game.Folder==null)game.Folder=ValueOf(field);
     if(game.Id!=null&&game.Name!=null&&game.Folder!=null)break;
    }
    uint appId;
    if(UInt32.TryParse(game.Id,NumberStyles.None,CultureInfo.InvariantCulture,out appId)&&appId!=0&&
       !String.IsNullOrWhiteSpace(game.Name)&&!String.IsNullOrWhiteSpace(game.Folder)&&
       String.Equals(Path.GetFileNameWithoutExtension(file),"appmanifest_"+game.Id,StringComparison.OrdinalIgnoreCase))
     library.Games[game.Id]=game;
    if(library.Games.Count>=4096)break;
   }
  }catch(IOException){}catch(UnauthorizedAccessException){}
  return library;
 }
 void UpdateRunningGames(string file){
  var now=DateTime.UtcNow;
  if(logPath==file&&now-logChecked<TimeSpan.FromSeconds(2))return;
  logChecked=now;
  try{
   var info=new FileInfo(file);
   if(logPath==file&&logLength==info.Length&&logStamp==info.LastWriteTimeUtc.Ticks)return;
   logPath=file;logLength=info.Length;logStamp=info.LastWriteTimeUtc.Ticks;
   running.Clear();
   foreach(Match match in ProcessEvent.Matches(ReadText(file,256*1024,true))){
    int pid;
    uint id;
    DateTime time;
    var app=match.Groups["id"].Value;
    if(!Int32.TryParse(match.Groups["pid"].Value,out pid)||!UInt32.TryParse(app,out id)||id==0||
       !DateTime.TryParseExact(match.Groups["time"].Value,"yyyy-MM-dd HH:mm:ss",CultureInfo.InvariantCulture,DateTimeStyles.AssumeLocal,out time))continue;
    time=time.ToUniversalTime();
    if(time>now.AddMinutes(1))continue;
    if(match.Groups["add"].Success)running[pid]=new RunningGame{Id=app,Started=time};
    else {
     RunningGame previous;
     if(running.TryGetValue(pid,out previous)&&previous.Id==app)running.Remove(pid);
    }
   }
  }catch(IOException){running.Clear();logLength=-1;}
   catch(UnauthorizedAccessException){running.Clear();logLength=-1;}
 }

 static string ValueOf(Match field){return Regex.Replace(field.Groups["value"].Value,@"\\([""\\])","$1");}
 static string ReadText(string file,int limit,bool tail){
  try{
   using(var source=new FileStream(file,FileMode.Open,FileAccess.Read,FileShare.ReadWrite|FileShare.Delete)){
    long length=source.Length;
    if(tail&&length>limit)source.Seek(length-limit,SeekOrigin.Begin);
    var bytes=new byte[(int)Math.Min(length,limit)];
    int read=0,count;
    while(read<bytes.Length&&(count=source.Read(bytes,read,bytes.Length-read))>0)read+=count;
    return Encoding.UTF8.GetString(bytes,0,read).TrimStart('\uFEFF');
   }
  }catch(IOException){return "";}catch(UnauthorizedAccessException){return "";}
 }
 [DllImport("kernel32.dll",CharSet=CharSet.Unicode)] static extern uint GetDriveType(string root);
 public static bool IsLocalPath(string path){
  if(String.IsNullOrEmpty(path)||path.Length<3||!Char.IsLetter(path[0])||path[1]!=':'||path[2]!='\\')return false;
  uint type=GetDriveType(path.Substring(0,3));
  return type==2||type==3||type==5||type==6;
 }
}
