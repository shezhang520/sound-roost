using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;

partial class TongpinWindow {
 const int NonClientCalc=0x83, NonClientDown=0xa1, Caption=2;
 const int ExStyle=-20,ExNoActivate=0x08000000,ExToolWindow=0x80,ExAppWindow=0x40000,ExTopmost=0x8;
 const int FrameStyle=0x00040000|0x00080000|0x00020000|0x00010000;
 const int MaximizedStyle=0x01000000,CaptionStyle=0x00c00000,CompanionFrameStyle=FrameStyle|MaximizedStyle|CaptionStyle;
 const uint NoActivate=0x10,KeepSizePosition=3,KeepOrder=4,FrameChanged=0x20;
 const int PlayerClosingMs=170;
 const string ChromeBoot="if(window===window.top)Object.defineProperty(window,'__tongpinChrome',{value:true});";
 bool companion,companionExpanded,companionMenu,companionJoining,companionQueue,companionClosing;
 bool companionPinned,companionClock,companionLocked,companionDim=true,companionPortrait=true,companionDance=true,companionPlayerHover=true;
 Timer companionFarewell,companionPresentation,companionTransition,companionPlayerDrag;
 CompanionWindow pet;
 ForegroundEvent companionForegroundCallback;
 IntPtr companionForegroundHook;
 long companionOutsideSince,companionHoverGrace;
 bool companionMouseDown;
 int companionSize=100;
 Point? companionLocation;
 Point? companionPlayerPosition;
 Point companionDragCursor,companionDragPlayer,companionDragOverlay,companionDragPet;
 bool companionPlayerLeft,companionPlayerAbove,companionPlayerMoved;
 Rectangle desktopBounds,companionOverlayBounds;
 Size companionRegionSize;
 Rectangle beforeMaximize;
 FormWindowState desktopState;
 IntPtr companionReturnFocus,companionLastForeground;
 string lastChromeState;
 DesktopActivity activity;

 [DllImport("user32.dll")] static extern bool ReleaseCapture();
 [DllImport("user32.dll")] static extern bool PostMessage(IntPtr hwnd,int message,IntPtr wParam,IntPtr lParam);
 [DllImport("user32.dll")] static extern bool GetCursorPos(out Point point);
 [DllImport("user32.dll")] static extern short GetAsyncKeyState(int key);
 [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hwnd);
 [DllImport("user32.dll",EntryPoint="GetWindowLongPtrW")] static extern IntPtr GetWindowLong(IntPtr hwnd,int index);
 [DllImport("user32.dll",EntryPoint="SetWindowLongPtrW")] static extern IntPtr SetWindowLong(IntPtr hwnd,int index,IntPtr value);
 [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr hwnd,IntPtr after,int x,int y,int width,int height,uint flags);
 [DllImport("user32.dll")] static extern IntPtr GetShellWindow();
 [DllImport("user32.dll")] static extern IntPtr GetDesktopWindow();
 [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr hwnd,uint flags);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr hwnd,StringBuilder name,int length);
 [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr hwnd,out NativeRectangle bounds);
 [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr hwnd,uint relation);
 [DllImport("user32.dll")] static extern IntPtr MonitorFromPoint(Point point,uint flags);
 [DllImport("shcore.dll")] static extern int GetDpiForMonitor(IntPtr monitor,int kind,out uint x,out uint y);
 [DllImport("shell32.dll")] static extern int SHQueryUserNotificationState(out int state);
 delegate void ForegroundEvent(IntPtr hook,uint kind,IntPtr hwnd,int idObject,int idChild,uint thread,uint time);
 [DllImport("user32.dll")] static extern IntPtr SetWinEventHook(uint first,uint last,IntPtr module,ForegroundEvent callback,uint pid,uint thread,uint flags);
 [DllImport("user32.dll")] static extern bool UnhookWinEvent(IntPtr hook);
 bool CompanionMenuTakesFocus {get{return companionMenu&&DesktopIsForeground(companionReturnFocus);}}
 protected override bool ShowWithoutActivation {get{return companion&&!CompanionMenuTakesFocus;}}

 protected override CreateParams CreateParams {
  get{
   var value=base.CreateParams;
   if(!nativeFullscreen&&!companion)value.Style|=FrameStyle;
   if(companion)value.Style&=~CompanionFrameStyle;
   if(companion)value.ExStyle=(value.ExStyle&~ExAppWindow)|ExToolWindow|(CompanionMenuTakesFocus?0:ExNoActivate);
   return value;
  }
 }

 void InitializeChrome(){
  LoadCompanionPreferences();
  FormBorderStyle=FormBorderStyle.None;
  FormClosed+=(sender,args)=>{StopCompanionPresentation();if(pet!=null)pet.Dispose();};
  Resize+=(sender,args)=>{if(WindowState==FormWindowState.Maximized)MaximizedBounds=Screen.FromHandle(Handle).WorkingArea;SendChromeState();};
 }
 void AttachChrome(){
  view.CoreWebView2.WebMessageReceived+=ChromeMessage;
  view.CoreWebView2.NavigationCompleted+=(sender,args)=>{lastChromeState=null;SendChromeState();};
 }
 void SendChromeState(){
  if(view==null||view.CoreWebView2==null||view.Source==null||view.Source.GetLeftPart(UriPartial.Authority)!=origin)return;
  var state=json.Serialize(new {
   type="tongpin-chrome-state",companion,nativeCompanion=true,companionVisible=pet!=null&&pet.Visible,pinned=companionPinned,companionSize,companionDim,companionPortrait,companionDance,
   companionPlayerHover,companionLocked,companionClock,maximized=WindowState==FormWindowState.Maximized
  });
  if(state==lastChromeState)return;
  lastChromeState=state;
  try{view.CoreWebView2.PostWebMessageAsJson(state);}catch(InvalidOperationException){}
 }
 void ChromeMessage(object sender,CoreWebView2WebMessageReceivedEventArgs args){
  Uri source;
  if(!Uri.TryCreate(args.Source,UriKind.Absolute,out source)||source.GetLeftPart(UriPartial.Authority)!=origin||source.AbsolutePath!="/")return;
  var raw=args.WebMessageAsJson;
  if(raw.Length>67000||raw.Length>320&&!companion)return;
  Dictionary<string,string> message;
  try{message=json.Deserialize<Dictionary<string,string>>(raw);}
  catch{return;}
  string type,action;
  if(message==null||!message.TryGetValue("type",out type)||type!="tongpin-chrome"||!message.TryGetValue("action",out action))return;
  if(raw.Length>320&&action!="companion-appearance")return;
  if(action=="state"){lastChromeState=null;SendChromeState();return;}
  if(action=="activity-on"||action=="activity-off"){
   if(action=="activity-off")activity=null;
   else if(activity==null){activity=new DesktopActivity();UpdateActivity();}
   return;
  }
  if(action=="activity-list"){UpdateActivity(true);return;}
  if(action=="activity-auto"){UpdateActivity(true,automatic:true);return;}
  if(action=="activity-select"){
   string id;
   if(message.TryGetValue("id",out id))UpdateActivity(true,id);
   return;
  }
  if(nativeFullscreen)return;
  switch(action){
   case "minimize": if(!companion)WindowState=FormWindowState.Minimized;break;
   case "maximize": if(!companion)ToggleMaximize();break;
   case "close": if(!companion)BeginInvoke((Action)Close);break;
   case "drag":
    if(!companion)DragDesktopWindow(message);
    break;
   case "resize":
    string edge;int hit;
    if(!companion&&WindowState==FormWindowState.Normal&&message.TryGetValue("edge",out edge)&&Int32.TryParse(edge,out hit)&&hit>=10&&hit<=17)StartSystemDrag(hit);
    break;
   case "companion": if(!companion)OpenCompanion();break;
   case "restore": if(companion){ExitCompanion();RestoreFromTray();}break;
   case "companion-farewell": if(companion)RequestCompanionFarewell();break;
   case "companion-menu": if(companion)ShowCompanionPopup(true);break;
   case "companion-menu-close": if(companionMenu)CollapseCompanionOverlay(false);break;
   case "companion-joining": if(companionMenu)companionJoining=CompanionValue(message,"active")=="true";break;
   case "companion-appearance": if(pet!=null)SetCompanionAppearance(message);break;
   case "companion-beat": if(pet!=null)pet.Beat();break;
   case "companion-preference":
    string key,value;
    if(message.TryGetValue("key",out key)&&message.TryGetValue("value",out value))ChangeCompanionPreference(key,value);
    break;
   case "companion-hide":
    if(companion){ExitCompanion();ShowInTaskbar=false;}
    break;
   case "expand": if(companion&&!companionMenu)ShowCompanionPopup(false,CompanionValue(message,"menu")=="true");break;
   case "companion-player-drag": BeginCompanionPlayerDrag(message);break;
   case "shrink":
    if(companionExpanded){
     if(CompanionValue(message,"instant")=="true")CollapseCompanionOverlay(true);
     else CloseCompanionPlayer();
    }
    break;
   case "companion-player-queue":
    if(companionExpanded&&!companionClosing){
     companionQueue=CompanionValue(message,"open")=="true";
     PlaceCompanion();
    }
    break;
  }
 }
 static bool ValidCompanionSize(int value){return value==80||value==100||value==125;}
 void ChangeCompanionPreference(string key,string value){
  if(key=="size"){
   int percent;
   if(!Int32.TryParse(value,out percent)||!ValidCompanionSize(percent)||percent==companionSize)return;
   companionSize=percent;
  }else{
   bool enabled;
   if(!Boolean.TryParse(value,out enabled))return;
   switch(key){
    case "pinned": companionPinned=enabled;break;
    case "locked": companionLocked=enabled;break;
    case "dim": companionDim=enabled;break;
    case "portrait": companionPortrait=enabled;break;
    case "dance": companionDance=enabled;break;
    case "playerHover": companionPlayerHover=enabled;break;
    case "clock": companionClock=enabled;break;
    default:return;
   }
  }
  if(pet!=null){
   if(key=="dim"||key=="dance")pet.Preferences(companionDim,companionDance);
   if(key=="clock")pet.SetClockVisible(companionClock);
   if(key=="size"||key=="clock")PlaceCompanion();
   if(key=="pinned"||key=="locked")UpdateCompanionPresentation();
   if(key=="playerHover")pet.SuppressCoverHover();
  }
  SaveCompanionPreferences();
  SendChromeState();
 }
 static bool CompanionOption(Dictionary<string,object> saved,string key,bool fallback=true){
  object value;
  return saved.TryGetValue(key,out value)&&value is bool?(bool)value:fallback;
 }
 void LoadCompanionPreferences(){
  try{
   var saved=json.Deserialize<Dictionary<string,object>>(File.ReadAllText(Path.Combine(data,"companion-window.json")));
   if(saved==null)return;
   object value;
   if(saved.TryGetValue("size",out value)&&value is int&&ValidCompanionSize((int)value))companionSize=(int)value;
   object x,y;
   if(saved.TryGetValue("x",out x)&&x is int&&saved.TryGetValue("y",out y)&&y is int)companionLocation=new Point((int)x,(int)y);
   companionPinned=CompanionOption(saved,"pinned",false);
   companionLocked=CompanionOption(saved,"locked",false);
   companionDim=CompanionOption(saved,"dim");
   companionPortrait=CompanionOption(saved,"portrait");
   companionDance=CompanionOption(saved,"dance");
   companionPlayerHover=CompanionOption(saved,"playerHover");
   companionClock=CompanionOption(saved,"clock",false);
  }catch(IOException){}catch(UnauthorizedAccessException){}catch(ArgumentException){}catch(InvalidOperationException){}
 }
 void SaveCompanionPreferences(){
  var file=Path.Combine(data,"companion-window.json");
  var pending=file+".tmp";
  try{
   File.WriteAllText(pending,json.Serialize(new {size=companionSize,pinned=companionPinned,locked=companionLocked,dim=companionDim,
    portrait=companionPortrait,dance=companionDance,playerHover=companionPlayerHover,clock=companionClock,x=companionLocation.HasValue?(int?)companionLocation.Value.X:null,
    y=companionLocation.HasValue?(int?)companionLocation.Value.Y:null}));
   if(File.Exists(file))File.Replace(pending,file,null);else File.Move(pending,file);
  }catch(IOException){}catch(UnauthorizedAccessException){}
  finally{try{File.Delete(pending);}catch(IOException){}catch(UnauthorizedAccessException){}}
 }
 void StartSystemDrag(int hit){
  if((Control.MouseButtons&MouseButtons.Left)==0)return;
  Point point;
  if(!GetCursorPos(out point))return;
  ReleaseCapture();
  uint packed=(unchecked((uint)point.X)&0xffffu)|(unchecked((uint)point.Y)<<16);
  PostMessage(Handle,NonClientDown,new IntPtr(hit),new IntPtr(unchecked((int)packed)));
 }
 void DragDesktopWindow(Dictionary<string,string> message){
  if((Control.MouseButtons&MouseButtons.Left)==0||WindowState==FormWindowState.Minimized)return;
  if(WindowState==FormWindowState.Maximized){
   Point cursor;
   if(!GetCursorPos(out cursor))return;
   var restore=NormalDesktopBounds();
   var area=Screen.FromPoint(cursor).WorkingArea;
   double anchor,offset;
   if(!Double.TryParse(CompanionValue(message,"anchor"),NumberStyles.Float,CultureInfo.InvariantCulture,out anchor)||!(anchor>=0&&anchor<=1))
    anchor=Math.Max(0.0,Math.Min(1.0,(cursor.X-Bounds.Left)/(double)Math.Max(1,Bounds.Width)));
   if(!Double.TryParse(CompanionValue(message,"offset"),NumberStyles.Float,CultureInfo.InvariantCulture,out offset)||!(offset>=0&&offset<=50))offset=18;
   var width=Math.Min(area.Width,restore.Width>0?restore.Width:ScaleChrome(1180));
   var height=Math.Min(area.Height,restore.Height>0?restore.Height:ScaleChrome(780));
   WindowState=FormWindowState.Normal;
   // Keep the grab point under the cursor so snapping and cross-monitor dragging remain native.
   Bounds=new Rectangle(cursor.X-(int)Math.Round(width*anchor),Math.Max(area.Top,cursor.Y-ScaleChrome(offset)),width,height);
  }
  StartSystemDrag(Caption);
 }
 void ToggleMaximize(){
  if(WindowState==FormWindowState.Maximized){
   WindowState=FormWindowState.Normal;
   if(!beforeMaximize.IsEmpty)Bounds=beforeMaximize;
   FitWorkingArea();
   return;
  }
  beforeMaximize=Bounds;
  MaximizedBounds=Screen.FromHandle(Handle).WorkingArea;
  WindowState=FormWindowState.Maximized;
 }
 bool HandleCustomFrame(ref Message message){
  if(companion&&message.Msg==0x85){message.Result=IntPtr.Zero;return true;}
  if(companion&&message.Msg==0x86){message.Result=new IntPtr(1);return true;}
  if(companion&&!CompanionMenuTakesFocus&&message.Msg==0x21){
   message.Result=new IntPtr(3); // MA_NOACTIVATE. Controls still receive the click.
   return true;
  }
  if(message.Msg==NonClientCalc){
   message.Result=IntPtr.Zero;
   return true;
  }
  return false;
 }
 [StructLayout(LayoutKind.Sequential)] struct NativeRectangle {public int left,top,right,bottom;}
 void OpenCompanion(){
  try{EnterCompanion();}
  catch(ExternalException){CompanionError();}
  catch(ArgumentException){CompanionError();}
 }
 void CompanionError(){ExitCompanion();RestoreFromTray();CompanionMessage("tongpin-companion-error");}
 void EnterCompanion(){
  desktopState=WindowState;
  desktopBounds=NormalDesktopBounds();
  var area=Screen.FromHandle(Handle).WorkingArea;
  bool ownFocus=GetForegroundWindow()==Handle;
  companion=true;
  if(ownFocus&&!companionPinned)YieldCompanionFocus();
  Hide();
  WindowState=FormWindowState.Normal;
  MinimumSize=Size.Empty;
  ApplyCompanionStyle();
  pet=new CompanionWindow(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"public","companion-smile.png"));
  pet.SetClockVisible(companionClock);
  pet.Preferences(companionDim,companionDance);
  pet.ActionRequested+=CompanionInput;
  pet.SurfaceFailed+=()=>BeginInvoke((Action)(()=>{if(companion)CompanionError();}));
  pet.CoverHovered+=()=>{if(companionPlayerHover&&!companionMenu&&!companionExpanded)CompanionMessage("tongpin-companion-input","cover-hover");};
  pet.Moved+=point=>{PlacePet(point);if(companionExpanded)CollapseCompanionOverlay(true);};
  var defaultLocation=new Point(area.Right-ScaleChrome(148),area.Bottom-ScaleChrome(companionClock?168:147));
  Point location=companionLocation??defaultLocation;
  if(!area.IntersectsWith(new Rectangle(location,new Size(136,135)))&&!IsOnWorkingArea(location))
   location=defaultLocation;
  PlacePet(location);
  StartCompanionPresentation();
  SendChromeState();
 }
 Rectangle NormalDesktopBounds(){
  return WindowState==FormWindowState.Normal?Bounds:
   WindowState==FormWindowState.Maximized&&!beforeMaximize.IsEmpty?beforeMaximize:RestoreBounds;
 }
 int ScaleChrome(double value){return (int)Math.Round(value*DeviceDpi/96.0*view.ZoomFactor);}
 static int DpiAt(Point position){
  uint x,y;
  return GetDpiForMonitor(MonitorFromPoint(position,2),0,out x,out y)==0?(int)x:96;
 }
 static bool IsOnWorkingArea(Point position){
  foreach(var screen in Screen.AllScreens)if(screen.WorkingArea.Contains(position))return true;
  return false;
 }
 void PlacePet(Point location){
  if(pet==null)return;
  pet.Layout(location,DpiAt(location),companionSize);
  companionLocation=pet.Location;
 }
 void CompanionInput(string action){
  if(action=="farewell"){RequestCompanionFarewell();return;}
  if(action=="placed"){SaveCompanionPreferences();return;}
  if(action=="lock-toggle"){
   if(companionJoining)return;
   CollapseCompanionOverlay(true);
   ChangeCompanionPreference("locked",(!companionLocked).ToString());
   return;
  }
  if(action=="menu"){
   if(companionJoining)return;
   if(companionMenu){CollapseCompanionOverlay(true);return;}
   CollapseCompanionOverlay(true);
  }
  CompanionMessage("tongpin-companion-input",action);
 }
 void CompanionMessage(string type,string action=null){
  try{if(view!=null&&view.CoreWebView2!=null)view.CoreWebView2.PostWebMessageAsJson(json.Serialize(new {type,action}));}
  catch(InvalidOperationException){}
 }
 static string CompanionValue(Dictionary<string,string> message,string key,int max=100){
  string value;
  return message.TryGetValue(key,out value)&&value!=null&&value.Length<=max?value:"";
 }
 void SetCompanionAppearance(Dictionary<string,string> message){
  var id=CompanionValue(message,"skin",64);
  if(id.Length!=64||!System.Text.RegularExpressions.Regex.IsMatch(id,"^[0-9a-f]{64}$"))id="";
  var skinPath=id.Length>0?Path.Combine(data,"companion-skins",id):null;
  pet.SetSprite(id,skinPath);
  pet.UpdateAppearance(CompanionValue(message,"channel"),CompanionValue(message,"mic")=="true",CompanionValue(message,"deaf")=="true",
   CompanionValue(message,"micLocked")=="true",CompanionValue(message,"audioLocked")=="true",CompanionValue(message,"speaking")=="true",
   companionPortrait?CompanionValue(message,"speaker",128):"",CompanionValue(message,"initial",6),CompanionValue(message,"avatar",32768),
   CompanionValue(message,"music")=="true",CompanionValue(message,"playing")=="true",CompanionValue(message,"cover",32768),
   CompanionValue(message,"reduced")=="true",CompanionValue(message,"weather",16),
   CompanionValue(message,"windy")=="true",CompanionValue(message,"thunder")=="true");
 }
 void RequestCompanionFarewell(){
  if(pet==null||companionFarewell!=null)return;
  if(!pet.Visible){ExitCompanion();RestoreFromTray();return;}
  CollapseCompanionOverlay(true);
  CompanionMessage("tongpin-companion-farewell");
  pet.Farewell();
  companionFarewell=new Timer{Interval=650};
  companionFarewell.Tick+=(sender,args)=>{ExitCompanion();RestoreFromTray();};
  companionFarewell.Start();
 }
 void StartCompanionPresentation(){
  companionLastForeground=IntPtr.Zero;
  companionPresentation=new Timer{Interval=100};
  companionPresentation.Tick+=(sender,args)=>UpdateCompanionPresentation();
  companionForegroundCallback=(hook,kind,hwnd,obj,child,thread,time)=>UpdateCompanionPresentation();
  const uint foregroundEvent=3;
  companionForegroundHook=SetWinEventHook(foregroundEvent,foregroundEvent,IntPtr.Zero,companionForegroundCallback,0,0,0);
  companionPresentation.Start();
  UpdateCompanionPresentation();
 }
 void StopCompanionPresentation(){
  CancelCompanionTransition();
  FinishCompanionPlayerDrag();
  if(companionPresentation!=null){companionPresentation.Dispose();companionPresentation=null;}
  if(companionFarewell!=null){companionFarewell.Dispose();companionFarewell=null;}
  if(companionForegroundHook!=IntPtr.Zero)UnhookWinEvent(companionForegroundHook);
  companionForegroundHook=IntPtr.Zero;
  companionForegroundCallback=null;
 }
 [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr hwnd);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern IntPtr FindWindow(string className,string title);
 void YieldCompanionFocus(){
  var shell=GetShellWindow();
  if(shell!=IntPtr.Zero)SetForegroundWindow(shell);
  if(GetForegroundWindow()!=Handle)return;
  shell=FindWindow("Shell_TrayWnd",null);
  if(shell!=IntPtr.Zero)SetForegroundWindow(shell);
 }
 void ApplyCompanionStyle(){
  CompanionWindow.SetWindowFrame(Handle,!companion);
  long old=GetWindowLong(Handle,ExStyle).ToInt64();
  long style=(old&~(ExAppWindow|ExNoActivate|ExToolWindow))|
   (companion?(long)(ExToolWindow|(CompanionMenuTakesFocus?0:ExNoActivate)):(ShowInTaskbar?ExAppWindow:0));
  long oldFrame=GetWindowLong(Handle,-16).ToInt64();
  long frame=companion?oldFrame&~CompanionFrameStyle:oldFrame|FrameStyle;
  if(style==old&&frame==oldFrame)return;
  if(style!=old)SetWindowLong(Handle,ExStyle,new IntPtr(style));
  if(frame!=oldFrame)SetWindowLong(Handle,-16,new IntPtr(frame));
  SetWindowPos(Handle,IntPtr.Zero,0,0,0,0,KeepSizePosition|KeepOrder|NoActivate|FrameChanged);
 }
 void ShowCompanionPopup(bool menu,bool fromMenu=false){
  if(pet==null||!pet.Visible||companionFarewell!=null)return;
  if(menu&&companionMenu||!menu&&companionExpanded)return;
  if(companionMenu||companionExpanded)CollapseCompanionOverlay(false);
  companionReturnFocus=GetForegroundWindow();
  companionMenu=menu;companionExpanded=!menu;companionJoining=false;
  companionQueue=companionClosing=false;
  companionMouseDown=true;
  companionOutsideSince=0;
  ApplyCompanionStyle();
  PlaceCompanion();
  if(menu)ShowCompanionOverlay();
  else AfterCompanionTransition(pet.TurnForPlayer(true),()=>{
   companionHoverGrace=Stopwatch.GetTimestamp()+(long)(Stopwatch.Frequency*(fromMenu?1.3:.28));
   ShowCompanionOverlay();
  });
 }
 void ShowCompanionOverlay(){
  if(pet==null||!pet.Visible||!companionMenu&&!companionExpanded)return;
  // WinForms can restore the desktop's last maximized placement on Show.
  // Apply the compact rectangle to the HWND before making the form opaque.
  Opacity=0;
  WindowState=FormWindowState.Normal;
  TopMost=true;
  Show();
  WindowState=FormWindowState.Normal;
  ApplyCompanionStyle();
  PlaceCompanion();
  Opacity=1;
  if(CompanionMenuTakesFocus){Activate();view.Focus();}
  if(companionExpanded){
   pet.CoverForPlayer();
   CompanionMessage("tongpin-companion-player","opening");
  }
 }
 void AfterCompanionTransition(int delay,Action complete){
  CancelCompanionTransition();
  if(delay<=0){complete();return;}
  companionTransition=new Timer{Interval=delay};
  companionTransition.Tick+=(sender,args)=>{CancelCompanionTransition();complete();};
  companionTransition.Start();
 }
 void CancelCompanionTransition(){
  if(companionTransition==null)return;
  companionTransition.Dispose();companionTransition=null;
 }
 void CloseCompanionPlayer(){
  if(!companionExpanded||companionClosing)return;
  if(!Visible||pet.ReduceMotion){CollapseCompanionOverlay(true);return;}
  companionClosing=true;
  CompanionMessage("tongpin-companion-player","closing");
  AfterCompanionTransition(PlayerClosingMs,()=>CollapseCompanionOverlay(true,true));
 }
 void BeginCompanionPlayerDrag(Dictionary<string,string> message){
  if(!companionExpanded||companionClosing||!Visible||pet==null||!pet.Visible||companionPlayerDrag!=null)return;
  int x,y;
  if(!CompanionWindow.PrimaryButtonDown()||
     !Int32.TryParse(CompanionValue(message,"x",8),out x)||!Int32.TryParse(CompanionValue(message,"y",8),out y)||
     x<0||x>=companionOverlayBounds.Width||y<0||y>=companionOverlayBounds.Height)return;
  companionDragCursor=new Point(companionOverlayBounds.Left+x,companionOverlayBounds.Top+y);
  companionDragPlayer=PlayerCoverAt(companionOverlayBounds);
  companionDragOverlay=companionOverlayBounds.Location;
  companionDragPet=pet.Location;
  companionPlayerMoved=false;
  companionPlayerDrag=new Timer{Interval=16};
  companionPlayerDrag.Tick+=(sender,args)=>MoveCompanionPlayer();
  companionPlayerDrag.Start();
 }
 void MoveCompanionPlayer(){
  Point cursor;
  if(pet==null||!GetCursorPos(out cursor)){FinishCompanionPlayerDrag();return;}
  var delta=new Size(cursor.X-companionDragCursor.X,cursor.Y-companionDragCursor.Y);
  if(companionPlayerMoved||Math.Abs(delta.Width)>=SystemInformation.DragSize.Width/2||Math.Abs(delta.Height)>=SystemInformation.DragSize.Height/2){
   var position=companionDragPlayer+delta;
   if(position!=companionPlayerPosition){
    if(!companionPlayerMoved)CompanionMessage("tongpin-companion-player","dragging");
    companionPlayerMoved=true;
    companionPlayerPosition=position;
    PlaceCompanion();
    var placed=companionOverlayBounds;
    PlacePet(companionDragPet+new Size(placed.Left-companionDragOverlay.X,placed.Top-companionDragOverlay.Y));
   }
  }
  if(!CompanionWindow.PrimaryButtonDown())FinishCompanionPlayerDrag();
 }
 void FinishCompanionPlayerDrag(){
  if(companionPlayerDrag==null)return;
  companionPlayerDrag.Dispose();companionPlayerDrag=null;
  if(!companionPlayerMoved)return;
  companionPlayerMoved=false;
  if(pet!=null)companionPlayerPosition=PlayerCoverAt(companionOverlayBounds);
  SaveCompanionPreferences();
  CompanionMessage("tongpin-companion-player","placed");
  companionOutsideSince=0;
  companionHoverGrace=Stopwatch.GetTimestamp()+Stopwatch.Frequency/2;
 }
 Point PlayerCoverAt(Rectangle bounds){
  var scale=DpiAt(companionPlayerPosition??pet.Location)/96.0*view.ZoomFactor;
  int x=(int)Math.Round(39*scale),y=(int)Math.Round((companionPlayerAbove?71:35)*scale);
  return new Point(companionPlayerLeft?bounds.Right-x:bounds.Left+x,companionPlayerAbove?bounds.Bottom-y:bounds.Top+y);
 }
 void CollapseCompanionOverlay(bool notifyPage,bool turnBack=false){
  if(!companionMenu&&!companionExpanded)return;
  FinishCompanionPlayerDrag();
  CancelCompanionTransition();
  companionMenu=companionExpanded=companionJoining=false;
  companionQueue=companionClosing=false;companionOverlayBounds=Rectangle.Empty;companionHoverGrace=0;companionPlayerPosition=null;
  if(GetForegroundWindow()==Handle&&companionReturnFocus!=Handle&&IsWindowVisible(companionReturnFocus))
   SetForegroundWindow(companionReturnFocus);
  Hide();TopMost=false;
  SetCompanionRegion(null);
  if(pet!=null){
   if(turnBack)pet.TurnForPlayer(false);else pet.Uncover();
   pet.SuppressCoverHover();
   pet.RaiseWithoutFocus();
  }
  if(notifyPage)CompanionMessage("tongpin-companion-collapse");
 }
 void UpdateCompanionPresentation(){
  if(pet==null||IsDisposed||!IsHandleCreated)return;
  var foreground=GetForegroundWindow();
  var root=GetAncestor(foreground,2);
  if(root!=IntPtr.Zero)foreground=root;
  bool focusChanged=foreground!=companionLastForeground;
  companionLastForeground=foreground;
  var underlying=foreground==Handle&&companionMenu?companionReturnFocus:foreground;
  bool desktop=DesktopIsForeground(underlying);
  bool allow=(desktop||companionPinned||pet.Dragging)&&DesktopCanShowCompanion(underlying,desktop);
  bool wasVisible=pet.Visible;
  pet.Present(allow,companionLocked);
  if(!allow||companionLocked&&companionExpanded)CollapseCompanionOverlay(true);
  if(pet.Visible!=wasVisible)SendChromeState();
  if(!allow)return;
  if(focusChanged&&!companionMenu&&!companionExpanded)pet.RaiseWithoutFocus();
  if(companionPinned&&!desktop)KeepCompanionAbove(underlying);
  Point cursor;
  if(!GetCursorPos(out cursor))return;
  if(!companionMenu&&!companionExpanded)return;
  bool mouseDown=((GetAsyncKeyState(1)|GetAsyncKeyState(2))&0x8000)!=0;
  if(companionMenu){
   if(!companionJoining&&((mouseDown&&!companionMouseDown&&!companionOverlayBounds.Contains(cursor))||foreground!=Handle&&foreground!=companionReturnFocus))
    CollapseCompanionOverlay(true);
   }else if(!companionClosing&&companionPlayerDrag==null&&!mouseDown&&!companionOverlayBounds.Contains(cursor)&&(Visible||!pet.Bounds.Contains(cursor))){
   long now=Stopwatch.GetTimestamp();
   if(now<companionHoverGrace)companionOutsideSince=0;
   else if(companionOutsideSince==0)companionOutsideSince=now;
   else if(now-companionOutsideSince>Stopwatch.Frequency*0.38)CloseCompanionPlayer();
  }else companionOutsideSince=0;
  companionMouseDown=mouseDown;
 }
 bool DesktopIsForeground(IntPtr foreground){
  if(foreground==IntPtr.Zero||foreground==Handle||foreground==GetShellWindow()||foreground==GetDesktopWindow())return true;
  var name=new StringBuilder(64);
  GetClassName(foreground,name,name.Capacity);
  var shell=name.ToString();
  return shell=="Progman"||shell=="WorkerW"||shell=="Shell_TrayWnd"||shell=="Shell_SecondaryTrayWnd";
 }
 bool DesktopCanShowCompanion(IntPtr foreground,bool desktop){
  const int userNotPresent=1,exclusiveDirect3D=3;
  int state;
  if(SHQueryUserNotificationState(out state)!=0)return true;
  if(state==userNotPresent)return false;
  if(state!=exclusiveDirect3D)return true;
  // Leave the exclusive swap chain alone. Present only on a proven separate display.
  if(!companionPinned||desktop||Screen.AllScreens.Length<2)return false;
  NativeRectangle window;
  if(!GetWindowRect(foreground,out window))return false;
  var game=Rectangle.FromLTRB(window.left,window.top,window.right,window.bottom);
  var monitor=Screen.FromHandle(foreground).Bounds;
  var covered=Rectangle.Intersect(game,monitor);
  return covered.Width>=monitor.Width-8&&covered.Height>=monitor.Height-8&&
   !pet.Bounds.IntersectsWith(monitor)&&!pet.Bounds.IntersectsWith(game)&&
   !companionOverlayBounds.IntersectsWith(monitor)&&!companionOverlayBounds.IntersectsWith(game);
 }
 void KeepCompanionAbove(IntPtr foreground){
  // A fullscreen window can reapply its topmost order without changing focus.
  if((GetWindowLong(foreground,ExStyle).ToInt64()&ExTopmost)==0)return;
  NativeRectangle window;
  if(!GetWindowRect(foreground,out window))return;
  var area=Rectangle.FromLTRB(window.left,window.top,window.right,window.bottom);
  if(pet.Bounds.IntersectsWith(area)&&(!companionExpanded||!Visible))RaiseAboveForeground(pet.Handle,foreground);
  if(Visible&&(companionMenu||companionExpanded)&&companionOverlayBounds.IntersectsWith(area))RaiseAboveForeground(Handle,foreground);
 }
 static void RaiseAboveForeground(IntPtr handle,IntPtr foreground){
  const uint previousWindow=3;
  var above=GetWindow(handle,previousWindow);
  for(int i=0;i<64&&above!=IntPtr.Zero;i++,above=GetWindow(above,previousWindow)){
   if(above!=foreground)continue;
   SetWindowPos(handle,new IntPtr(-1),0,0,0,0,KeepSizePosition|NoActivate);
   break;
  }
 }
 void PlaceCompanion(){
  if(pet==null)return;
  PlacePet(pet.Location);
  if(!companionMenu&&!companionExpanded)return;
  var sprite=pet.Bounds;
  var screen=companionPlayerPosition.HasValue?Screen.FromPoint(companionPlayerPosition.Value):Screen.FromRectangle(sprite);
  var work=screen.WorkingArea;
  var scale=DpiAt(companionPlayerPosition??pet.Location)/96.0*view.ZoomFactor;
  int width=Math.Min(work.Width,(int)Math.Round((companionMenu?254:300)*scale));
  int normalHeight=Math.Min(work.Height,(int)Math.Round((companionMenu?338:106)*scale));
  int height=companionQueue?Math.Min(work.Height,normalHeight+(int)Math.Round(102*scale)):normalHeight;
  int anchorX=pet.BodyCenter.X,anchorY=pet.BodyCenter.Y;
  if(companionExpanded){var player=companionPlayerPosition??pet.PlayerAnchor;anchorX=player.X;anchorY=player.Y;}
  int coverCenter=(int)Math.Round(39*scale);
  int rightward=companionMenu?sprite.Right:anchorX-coverCenter;
  bool leftward=companionPlayerPosition.HasValue?companionPlayerLeft:rightward+width>work.Right;
  int left=leftward?(companionMenu?sprite.Left-width:anchorX+coverCenter-width):rightward;
  left=Math.Max(work.Left,Math.Min(left,work.Right-width));
  int top=Math.Max(work.Top,Math.Min(anchorY-(int)Math.Round(35*scale),work.Bottom-normalHeight));
  bool queueAbove=companionPlayerDrag!=null?companionPlayerAbove:top+height>work.Bottom&&top-work.Top>work.Bottom-(top+normalHeight);
  if(queueAbove)top-=height-normalHeight;
  top=Math.Max(work.Top,Math.Min(top,work.Bottom-height));
  var bounds=new Rectangle(left,top,width,height);
  if(companionExpanded&&(companionOverlayBounds.IsEmpty||leftward!=companionPlayerLeft||queueAbove!=companionPlayerAbove)){
   companionPlayerLeft=leftward;companionPlayerAbove=queueAbove;PostCompanionPlacement(leftward,queueAbove);
  }
  companionOverlayBounds=bounds;
  NativeRectangle actual;
  if(!GetWindowRect(Handle,out actual)||actual.left!=left||actual.top!=top||actual.right!=bounds.Right||actual.bottom!=bounds.Bottom)
   SetWindowPos(Handle,IntPtr.Zero,left,top,width,height,KeepOrder|NoActivate);
  SetCompanionRegion(bounds.Size);
 }
 void PostCompanionPlacement(bool left,bool queueAbove){
  try{view.CoreWebView2.PostWebMessageAsJson(json.Serialize(new{type="tongpin-companion-direction",left,queueAbove}));}
  catch(InvalidOperationException){}
 }
 void SetCompanionRegion(Size? size){
  var previous=Region;
  if(!size.HasValue){if(previous!=null){Region=null;previous.Dispose();}companionRegionSize=Size.Empty;return;}
  if(previous!=null&&companionRegionSize==size.Value)return;
  var box=size.Value;
  int diameter=Math.Min(Math.Min(box.Width,box.Height),Math.Max(2,ScaleChrome(26)));
  using(var path=new GraphicsPath()){
   path.AddArc(0,0,diameter,diameter,180,90);
   path.AddArc(box.Width-diameter,0,diameter,diameter,270,90);
   path.AddArc(box.Width-diameter,box.Height-diameter,diameter,diameter,0,90);
   path.AddArc(0,box.Height-diameter,diameter,diameter,90,90);
   path.CloseFigure();
   Region=new Region(path);
  }
  companionRegionSize=box;
  if(previous!=null)previous.Dispose();
 }
 void ExitCompanion(){
  if(!companion)return;
  CollapseCompanionOverlay(false);
  StopCompanionPresentation();
  if(pet!=null){pet.Dispose();pet=null;}
  companion=companionExpanded=companionMenu=false;
  ApplyCompanionStyle();
  Bounds=desktopBounds;
  FitWorkingArea();
  if(desktopState==FormWindowState.Maximized)ToggleMaximize();
  SendChromeState();
  SignalForeground();
 }
 async void UpdateActivity(bool list=false,string selection=null,bool automatic=false){
  var tracker=activity;
  if(tracker==null||view==null||view.CoreWebView2==null)return;
  var window=Handle;
  var browserPid=(int)view.CoreWebView2.BrowserProcessId;
  try{
   var update=await tracker.QueueUpdate(window,browserPid,list,selection,automatic);
   if(update!=null&&tracker==activity&&!IsDisposed&&view.CoreWebView2!=null&&view.Source!=null&&view.Source.GetLeftPart(UriPartial.Authority)==origin)
    view.CoreWebView2.PostWebMessageAsJson(json.Serialize(update));
  }catch(Exception error){Debug.WriteLine(error.GetType().Name);}
 }
}
