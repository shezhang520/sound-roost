using System;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Windows.Forms;

// This window paints its own alpha channel. The WebView stays in the normal
// application window and only appears for the menu or the mini player.
sealed class CompanionWindow : NativeWindow, IDisposable {
 const int NoActivate=0x08000000,ToolWindow=0x80,Layered=0x80000,Transparent=0x20;
 const string WindowProperty="Tongpin.CompanionWindow.v1";
 readonly Timer animation=new Timer{Interval=50};
 readonly Random idleRandom=new Random();
 const int PlayerTurnMs=180;
 const int WeatherDurationMs=3200;
 const int BodyHeight=135;
 readonly string defaultWeatherPrefix;
 string customWeatherPrefix;
 Bitmap defaultSprite,defaultWeather,customSprite,idleExtras,customWeather,weatherAnimation,portrait,oldPortrait,cover,clockImage;
  string skin="",portraitData="",coverData="",speaker="",initial="",oldInitial="",channel="",weather="";
 bool visible,hover,dragging,pressed,mouseTracked,leaving,playerCovered,turningOut,overCover,surfaceFailed;
 bool locked,lockHovered;
 bool mic,deaf,micLocked,audioLocked,dim=true,dance=true,reduced,hasMusic,playing,speaking;
 bool showClock,windy,thunder;
 int pressedPart,lastRow=-1,lastFrame=-1,lastOffset,lastOpacity,lastTransition,lastPose,lastEffect,lastPlayerTurn,look,lastLook,lastRipple,lastWeather;
 long lastAction=Now(),tapAt,fadeAt,changeAt,coverHoverAt,lastClick,beatAt,playerTurnAt,dozeAfter=10600;
 long lastClockMinute=-1,clockImageMinute=-1;
 Point lastClickPoint,pressedAt,dragOrigin;
 int surfaceDpi=96,sizePercent=100;
 int Unit(int value){return Math.Max(1,(int)Math.Round(value*surfaceDpi*sizePercent/9600.0));}
 int SurfaceWidth{get{return Unit(136);}}
 int SurfaceHeight{get{return Unit(BodyHeight+(showClock?21:0));}}
 Rectangle micBox,outputBox,faceBox,clockBox;
 AlphaSurface surface;
 LockWindow lockWindow;
 public Point Location {get;private set;}
 public Rectangle Bounds {get{return new Rectangle(Location,new Size(SurfaceWidth,SurfaceHeight));}}
 public Point BodyCenter {get{return new Point(Location.X+SurfaceWidth/2,Location.Y+Unit(BodyHeight)*12/25);}}
 public Point PlayerAnchor {get{
  var box=CoverBox;
  return ShowCover?new Point(Location.X+box.Left+box.Width/2,Location.Y+box.Top+box.Height/2):BodyCenter;
 }}
 public bool Dragging {get{return dragging||pressed;}}
 public bool Visible {get{return visible;}}
 public bool ReduceMotion {get{return reduced;}}
 public event Action<string> ActionRequested;
 public event Action<Point> Moved;
 public event Action CoverHovered;
 public event Action SurfaceFailed;

 public CompanionWindow(string defaultFile){
  CreateHandle(new CreateParams {Caption=WindowProperty,Style=unchecked((int)0x80000000),ExStyle=NoActivate|ToolWindow|Layered,ClassStyle=0});
  SetProp(Handle,WindowProperty,new IntPtr(1));
  SetWindowFrame(Handle,false);
  defaultSprite=LoadSheet(defaultFile);
  string artwork=Path.GetDirectoryName(defaultFile);
  defaultWeatherPrefix=Path.Combine(artwork,"companion-weather","weather-");
  defaultWeather=LoadSheet(Path.Combine(artwork,"companion-weather.png"),512);
  animation.Tick+=Animate;
 }
 void ResetIdle(long now){
  lastAction=now;
  dozeAfter=idleRandom.Next(9800,13200);
 }
 public void SetSprite(string id,string path){
  if(skin==id)return;
  skin=id;
  if(customSprite!=null)customSprite.Dispose();
  if(idleExtras!=null)idleExtras.Dispose();
  if(customWeather!=null)customWeather.Dispose();
  customSprite=path==null?null:LoadSheet(path+".png");
  idleExtras=customSprite==null?null:LoadSheet(path+"-idle-extra.png",512);
  customWeather=customSprite==null?null:LoadSheet(path+"-weather.png",512);
  customWeatherPrefix=customSprite==null?null:path+"-weather-";
  LoadWeatherAnimation();
  Paint(true);
 }
 static Bitmap LoadSheet(string file,int width=1024,int height=0){
  try{
   using(var source=Image.FromFile(file)){
    if(source.Width!=width||source.Height!=(height==0?width:height))return null;
    return new Bitmap(source);
   }
  }catch(ArgumentException){}catch(IOException){}catch(ExternalException){}catch(UnauthorizedAccessException){}
  return null;
 }
 void LoadWeatherAnimation(){
  if(weatherAnimation!=null)weatherAnimation.Dispose();
  weatherAnimation=weather.Length==0?null:LoadSheet((customWeatherPrefix??defaultWeatherPrefix)+weather+".png",512,128);
 }
 public void Layout(Point location,int dpi,int percent){
  surfaceDpi=Math.Max(96,dpi);sizePercent=percent;
  Rectangle area=Screen.FromPoint(location).WorkingArea;
  var target=new Point(Math.Max(area.Left,Math.Min(location.X,area.Right-SurfaceWidth)),Math.Max(area.Top,Math.Min(location.Y,area.Bottom-SurfaceHeight)));
  bool sameSize=surface!=null&&surface.Width==SurfaceWidth&&surface.Height==SurfaceHeight;
  if(target==Location&&sameSize)return;
  Location=target;
  if(sameSize){
   SetWindowPos(Handle,IntPtr.Zero,target.X,target.Y,0,0,0x15);
  }else Paint(true);
  PlaceLock();
 }
 public void Present(bool show,bool positionLocked){
  if(surfaceFailed)return;
  long style=GetWindowLongPtr(Handle,-20).ToInt64();
  long wanted=positionLocked?(style|Layered|Transparent):(style|Layered)&~Transparent;
  if(visible==show&&locked==positionLocked&&style==wanted)return;
  bool wasVisible=visible;
  locked=positionLocked;
  if(style!=wanted)SetWindowLongPtr(Handle,-20,new IntPtr(wanted));
  if(locked)ClearPointer();
  visible=show;
  if(show){
   if(!wasVisible||style!=wanted){
    if(!wasVisible)ResetIdle(Now());
    Paint(true);
    if(!surfaceFailed)SetWindowPos(Handle,new IntPtr(-1),0,0,0,0,0x53);
   }
   if(!playerCovered&&!surfaceFailed)animation.Start();
  }else{
   SetWindowPos(Handle,IntPtr.Zero,0,0,0,0,0x97);
   ClearPointer();
   animation.Stop();
  }
  PlaceLock();
 }
 void PlaceLock(){
  if(!visible||!lockHovered||leaving||playerCovered||dragging||playerTurnAt!=0){
   lockHovered=false;
   if(lockWindow!=null)lockWindow.Hide();
   return;
  }
  if(lockWindow==null)lockWindow=new LockWindow(Handle,action=>{if(ActionRequested!=null)ActionRequested(action);});
  lockWindow.Place(new Point(Location.X+Unit(2),Location.Y+Unit(57)),Unit(21),locked);
 }
 void UpdateLockHover(Point point){
  var body=new Rectangle(Location.X+Unit(23),Location.Y+Unit(20),Unit(90),Unit(90));
  // Keep the short path between the sprite and its badge inside the hover area.
  var path=new Rectangle(Location.X,Location.Y+Unit(52),Unit(24),Unit(31));
  bool show=!leaving&&!dragging&&!playerCovered&&playerTurnAt==0&&
   (body.Contains(point)||lockHovered&&path.Contains(point));
  if(show==lockHovered)return;
  lockHovered=show;
  PlaceLock();
 }
 public void RaiseWithoutFocus(){
  if(!visible)return;
  SetWindowPos(Handle,new IntPtr(-1),0,0,0,0,0x13);
  if(lockWindow!=null)lockWindow.Raise();
 }
 public void Preferences(bool idleDim,bool musicDance){
  dim=idleDim;dance=musicDance;
  Paint(true);
 }
 public void SetClockVisible(bool enabled){showClock=enabled;}
 public void UpdateAppearance(string room,bool microphone,bool muted,bool lockMic,bool lockAudio,bool voice,string speakerId,
   string letter,string avatar,bool music,bool musicPlaying,string artwork,bool reduceMotion,string localWeather,bool strongWind,bool hasThunder){
  long now=Now();
  if(room!=channel||voice!=speaking||musicPlaying!=playing)ResetIdle(now);
  channel=room;mic=microphone;deaf=muted;micLocked=lockMic;audioLocked=lockAudio;
  speaking=voice;hasMusic=music;playing=musicPlaying;reduced=reduceMotion;
  SetWeather(localWeather,strongWind,hasThunder,now);
  if(speakerId!=speaker){
   if(oldPortrait!=null)oldPortrait.Dispose();
   oldPortrait=portrait;oldInitial=initial;
   portrait=null;portraitData="";speaker=speakerId;initial=speaker.Length==0?"":letter.Length>0?letter:"?";changeAt=now;
  }
  if(speaker.Length>0&&portraitData!=avatar){portraitData=avatar;ReplaceIcon(ref portrait,avatar);}
  if(coverData!=artwork){coverData=artwork;ReplaceIcon(ref cover,artwork);SuppressCoverHover();}
  if(!CanHoverCover)coverHoverAt=0;
  Paint(true);
 }
 static void ReplaceIcon(ref Bitmap icon,string value){
  if(icon!=null){icon.Dispose();icon=null;}
  if(String.IsNullOrEmpty(value)||value.Length>32768)return;
  try{
   var raw=Convert.FromBase64String(value);
   if(raw.Length<45||raw[0]!=137||raw[1]!=80||raw[2]!=78||raw[3]!=71||raw[12]!=73||raw[13]!=72||raw[14]!=68||raw[15]!=82||
      raw[16]!=0||raw[17]!=0||raw[18]!=0||raw[19]!=64||raw[20]!=0||raw[21]!=0||raw[22]!=0||raw[23]!=64)return;
   using(var source=new MemoryStream(raw,false))
   using(var image=Image.FromStream(source,false,true))icon=new Bitmap(image);
  }catch(ArgumentException){}catch(FormatException){}catch(ExternalException){}
 }
 public int TurnForPlayer(bool opening){
  playerCovered=false;turningOut=opening;ResetIdle(Now());
  playerTurnAt=reduced?0:lastAction;
  if(opening){lockHovered=false;PlaceLock();}
  if(!reduced)animation.Interval=16;
  Paint(true);
  if(visible)animation.Start();
  return reduced?0:PlayerTurnMs;
 }
 public void CoverForPlayer(){
  playerCovered=true;playerTurnAt=0;
  ClearPointer();
  PlaceLock();
  // Keep the sprite HWND alive, with no painted or interactive area under the card.
  if(visible&&surface!=null)ShowSurface(0);
  animation.Stop();
  animation.Interval=50;
 }
 public void Uncover(){
  if(!playerCovered&&playerTurnAt==0)return;
  playerCovered=false;playerTurnAt=0;ResetIdle(Now());
  animation.Interval=50;
  Paint(true);
  PlaceLock();
  if(visible)animation.Start();
 }
 public void Farewell(){leaving=true;fadeAt=Now();PlaceLock();Paint(true);}
 public void Beat(){if(visible&&playing&&dance&&!reduced)beatAt=Now();}
 static long Now(){return (long)(Stopwatch.GetTimestamp()*1000.0/Stopwatch.Frequency);}
 public static bool PrimaryButtonDown(){return (GetAsyncKeyState(SystemInformation.MouseButtonsSwapped?2:1)&0x8000)!=0;}
 void SetWeather(string value,bool strongWind,bool hasThunder,long now){
  switch(value){
   case "sun":case "moon":case "partly":case "partly-night":case "cloud":case "fog":case "rime":
   case "drizzle":case "rain":case "freezing-rain":case "sleet":case "snow":case "storm":case "hail":case "wind":break;
   default:value="";break;
  }
  if(weather==value&&windy==strongWind&&thunder==hasThunder)return;
  bool changed=weather!=value;
  weather=value;windy=strongWind;thunder=hasThunder;
  if(changed)LoadWeatherAnimation();
  ResetIdle(now);
 }
 int WeatherRow(){
  switch(weather){
   case "sun":return 0;
   case "partly":case "partly-night":case "cloud":return 1;
   case "drizzle":case "rain":case "freezing-rain":case "sleet":case "storm":case "hail":return 2;
   case "snow":return 3;
   default:return -1;
  }
 }
 void Animate(object sender,EventArgs args){
  long now=Now();
  Point point;
  if(GetCursorPos(out point)){
   if(pressed){
    if(PrimaryButtonDown())MoveDrag(point);
    else FinishDrag(point);
   }
   UpdateLockHover(point);
   if(coverHoverAt!=0&&now-coverHoverAt>=340){
    coverHoverAt=0;
    if(CanHoverCover&&CoverContains(new Point(point.X-Location.X,point.Y-Location.Y))&&WindowFromPoint(point)==Handle)
     if(CoverHovered!=null)CoverHovered();
   }
  }
  Paint(false);
 }
 void Paint(bool force){
  if(surfaceFailed||playerCovered||!visible&&!force)return;
  long now=Now(),idle=now-lastAction;
  int weatherFrame=0,weatherRow=-1;
  Bitmap weatherSheet=null;
  int row=0,frame=0,offset=0,opacity=255,transition=0,pose=0,effect=0,playerTurn=0;
  if(leaving){row=3;frame=2;opacity=(int)Math.Max(32,255-Math.Max(0,now-fadeAt-275)*223/370);}
  else if(dragging){row=3;frame=((now-tapAt)/140)%2==0?2:1;offset=-Unit(7);}
  else if(now-tapAt<350){row=3;frame=(int)Math.Min(3,(now-tapAt)/85);}
  else if(speaking&&speaker.Length==0){row=3;frame=reduced?2:(int)(now/165%2)+1;}
  else if(playing&&dance){row=1;frame=reduced?0:(int)(now/150%4);if(!reduced)offset=-Unit(2)*Math.Min(frame,4-frame);}
  else if(hover||pressed){
   row=1;frame=reduced?0:Math.Max(0,Math.Min(3,look+1));
   if(!reduced&&idle<460)offset=-Unit(2)*(idle<210?2:1);
  }else if(!speaking&&!playing&&playerTurnAt==0){
   long phase=idle-dozeAfter;
   int weatherDuration=reduced||weather.Length==0?0:WeatherDurationMs;
   if(phase>=0&&phase<weatherDuration){
    weatherFrame=1+(int)(phase/100);
    weatherRow=weatherAnimation!=null?0:WeatherRow();
    weatherSheet=weatherAnimation??(weatherRow<0?null:customSprite==null?defaultWeather:customWeather);
    if(weatherSheet!=null)frame=(weatherFrame-1)/2%4;
    else {
     row=weather=="moon"?2:weather=="sun"||weather=="partly"?3:1;
     frame=weather=="sun"||weather=="partly"?1+(weatherFrame/4)%2:(weatherFrame/5)%4;
     if(weather=="sun"||weather=="partly"||weather=="snow")offset=-Unit(2)*((weatherFrame/3)%3);
    }
   }else IdlePose(idle,phase<0?phase:phase-weatherDuration,out pose,out row,out frame,out offset,out effect);
  }
  if(playing&&dance&&!reduced&&!leaving&&!dragging&&now-beatAt<165)offset-=Unit(3);
  if(dim&&!hover&&!dragging&&!leaving)opacity=217;
  if(!reduced&&!dragging&&!leaving&&changeAt>0&&now-changeAt<320)transition=(int)((now-changeAt)/25)+1;
  if(playerTurnAt>0){
   if(now-playerTurnAt<=PlayerTurnMs)playerTurn=Math.Min(12,(int)((now-playerTurnAt)*12/PlayerTurnMs))+1;
   else if(turningOut)playerTurn=13;
   else {playerTurnAt=0;if(!pressed)animation.Interval=50;}
  }
  if(playerTurn>0){
   int step=turningOut?playerTurn-1:13-playerTurn;
   opacity=Math.Min(opacity,255-step*20);
  }
  int ripple=speaking&&!reduced?(int)(now/120%4):0;
  long clockMinute=showClock&&!leaving?DateTime.UtcNow.Ticks/TimeSpan.TicksPerMinute:-1;
  if(!force&&row==lastRow&&frame==lastFrame&&offset==lastOffset&&opacity==lastOpacity&&transition==lastTransition&&
   pose==lastPose&&effect==lastEffect&&playerTurn==lastPlayerTurn&&look==lastLook&&ripple==lastRipple&&weatherFrame==lastWeather&&
   clockMinute==lastClockMinute)return;
  lastRow=row;lastFrame=frame;lastOffset=offset;lastOpacity=opacity;lastTransition=transition;
  lastPose=pose;lastEffect=effect;lastPlayerTurn=playerTurn;lastLook=look;
  lastRipple=ripple;lastWeather=weatherFrame;
  lastClockMinute=clockMinute;
  if(surface==null||surface.Width!=SurfaceWidth||surface.Height!=SurfaceHeight){
   if(surface!=null)surface.Dispose();
   surface=new AlphaSurface(SurfaceWidth,SurfaceHeight);
  }
  using(var graphics=Graphics.FromImage(surface.Pixels)){
   graphics.Clear(Color.Transparent);
   graphics.SmoothingMode=SmoothingMode.AntiAlias;
   faceBox=new Rectangle(Unit(23),Unit(20)+offset,Unit(90),Unit(90));
   var image=faceBox;
   var drawing=graphics.Save();
   float xScale=1,yScale=1,tilt=0;
   if(playerTurn>0){
    float turn=(playerTurn-1)/12f;
    if(!turningOut)turn=1-turn;
    xScale=.08f+.92f*(float)Math.Cos(turn*Math.PI/2);
    yScale=1-.16f*turn;
    tilt=(turningOut?-1:1)*turn*16;
   }else if(transition>0){
    double turn=Math.Min(1,(transition-1)/12.0);
    xScale=Math.Max(.09f,(float)Math.Abs(Math.Cos(turn*Math.PI)));
    yScale=1-.12f*(1-xScale);
    tilt=(float)Math.Sin(turn*Math.PI)*8;
   }else if(pose==5){
    tilt=effect; yScale=.99f;
   }else if(pose>0&&!reduced&&idleExtras==null){
    tilt=pose==1?frame*3:pose==4?(3-frame)*-4:0;
    yScale=pose==1?.98f-frame*.025f:pose==4?1f+(3-frame)*.035f:1f;
   }else if(weatherFrame>0&&weatherAnimation==null&&(windy||weather=="wind"))tilt=(float)(Math.Sin(weatherFrame*.61)*4);
   else if(hover&&!reduced)tilt=look*3;
   if(xScale!=1||yScale!=1||tilt!=0){
    float cx=image.Left+image.Width/2f,cy=image.Top+image.Height/2f;
    graphics.TranslateTransform(cx,cy);
    graphics.RotateTransform(tilt);
    graphics.ScaleTransform(xScale,yScale);
    graphics.TranslateTransform(-cx,-cy);
   }
    bool previous=transition>0&&transition<7;
   if(weatherFrame>0&&weatherSheet==null)DrawWeather(graphics,weatherFrame,false);
   string letter=previous?oldInitial:initial;
   if(letter.Length>0&&!leaving&&!dragging)DrawPortrait(graphics,image,previous?oldPortrait:portrait,letter);
   else {
     var sprite=weatherSheet??(pose>0&&pose<=4&&idleExtras!=null?idleExtras:(customSprite??defaultSprite));
    if(sprite!=null){
     int cell=sprite.Width/4;
     graphics.InterpolationMode=InterpolationMode.NearestNeighbor;
     graphics.PixelOffsetMode=PixelOffsetMode.Half;
      int sheetRow=weatherSheet!=null?weatherRow:sprite==idleExtras?pose-1:row;
      graphics.DrawImage(sprite,image,new Rectangle(frame*cell,sheetRow*cell,cell,cell),GraphicsUnit.Pixel);
     graphics.PixelOffsetMode=PixelOffsetMode.Default;
    }
   }
    graphics.Restore(drawing);
   if(weatherFrame>0&&weatherAnimation==null){
    if(weatherSheet==null)DrawWeather(graphics,weatherFrame,true);
    DrawWeatherDetails(graphics,weatherFrame);
   }
   if(effect>0&&pose<=4&&idleExtras==null&&playerTurn==0)DrawIdleEffect(graphics,image,pose,effect);
  if(!leaving&&speaking&&!dragging){
   var wave=new Rectangle(Unit(ShowCover?15:99),Unit(83),Unit(20),Unit(20));
    int distance=Unit(2+ripple);
    using(var pen=new Pen(Color.FromArgb(148,177,234,151),Unit(1))){
     wave.Inflate(distance,distance);graphics.DrawEllipse(pen,wave);wave.Inflate(-distance,-distance);
    }
    DrawCallButton(graphics,wave,true,true,false);
  }
  if(ShowCover){
    DrawMusicBadge(graphics);
   }
   micBox=outputBox=Rectangle.Empty;
   if(!leaving&&channel.Length>0&&!dragging){
    DrawLabel(graphics,channel,0);
    micBox=new Rectangle(Unit(40),Unit(111),Unit(25),Unit(22));
    outputBox=new Rectangle(Unit(70),Unit(111),Unit(25),Unit(22));
    DrawCallButton(graphics,micBox,true,mic,micLocked);
    DrawCallButton(graphics,outputBox,false,!deaf,audioLocked);
   }else if(leaving)DrawLabel(graphics,NativeText.Tr("拜拜！"),0);
   clockBox=Rectangle.Empty;
   if(clockMinute>=0)DrawClock(graphics,clockMinute);
  }
  ShowSurface((byte)opacity);
 }
 void ShowSurface(byte opacity){
  if(surfaceFailed||surface.ShowAt(Handle,Location,opacity))return;
  // Reset the compositor's layered mode before resubmitting the alpha surface.
  SetWindowPos(Handle,IntPtr.Zero,0,0,0,0,0x97);
  long style=GetWindowLongPtr(Handle,-20).ToInt64();
  SetWindowLongPtr(Handle,-20,new IntPtr(style&~Layered));
  SetWindowLongPtr(Handle,-20,new IntPtr(style|Layered));
  if(surface.ShowAt(Handle,Location,opacity)){
   if(visible)SetWindowPos(Handle,new IntPtr(-1),0,0,0,0,0x73);
   return;
  }
  surfaceFailed=true;visible=false;
  animation.Stop();
  if(SurfaceFailed!=null)SurfaceFailed();
 }
 void IdlePose(long idle,long phase,out int pose,out int row,out int frame,out int offset,out int effect){
  pose=row=frame=offset=effect=0;
  if(phase>=13100){ResetIdle(Now());return;}
  if(reduced){
   if(phase>=1200&&phase<10300){row=2;frame=1;}
   return;
  }
  if(phase<0){
   if(idle>=4500&&idle<5600){pose=5;effect=(int)Math.Round(7*Math.Sin((idle-4500)*Math.PI/550));}
   else if(idle>=6900&&idle<7500){row=1;frame=(int)((idle-6900)/150);offset=-Unit(2)*Math.Min(frame,4-frame);}
   else if(idle%3700>=3300)frame=idle%3700>=3500?2:1;
   else if(idle%2600>=850&&idle%2600<1550)offset=-Unit(1);
   return;
  }
  if(phase<1200){
   pose=1;row=2;frame=(int)(phase/300);offset=idleExtras==null?Unit(2)*frame:0;
  }else if(phase<6900){
   pose=2;row=2;frame=(int)((phase-1200)/380%4);effect=1+(int)((phase-1200)/185%9);
  }else if(phase<10300){
   pose=3;row=2;frame=(int)((phase-6900)/325%4);effect=1+(int)((phase-6900)/165%9);
  }else if(phase<12100){
   pose=4;frame=(int)((phase-10300)/450);
   if(idleExtras==null){row=frame==3?0:3;offset=-Unit(2)*Math.Min(frame,3-frame);}
  }
 }
 void DrawIdleEffect(Graphics graphics,Rectangle face,int pose,int frame){
  if(pose==2||pose==3&&customSprite!=null){
   int pixel=Unit(2),left=face.Right-Unit(13)+frame/2*pixel,top=face.Top+Unit(19)-frame*pixel;
   using(var ink=new SolidBrush(Color.FromArgb(238-frame*14,205,230,167))){
    graphics.FillRectangle(ink,left,top,4*pixel,pixel);
    graphics.FillRectangle(ink,left+2*pixel,top+pixel,pixel,pixel);
    graphics.FillRectangle(ink,left+pixel,top+2*pixel,pixel,pixel);
    graphics.FillRectangle(ink,left,top+3*pixel,4*pixel,pixel);
   }
  }else if(pose==3){
   int x=face.Left+face.Width/2+Unit(3),y=face.Top+face.Height*3/5;
   int length=Unit(1)+frame/2*Unit(2);
   using(var light=new SolidBrush(Color.FromArgb(214,176,230,248)))
   using(var shade=new SolidBrush(Color.FromArgb(206,104,184,202))){
    if(frame<8)graphics.FillRectangle(shade,x,y,Unit(2),length);
    graphics.FillRectangle(light,x-Unit(1),y+length,Unit(4),Unit(4));
    graphics.FillRectangle(shade,x+Unit(2),y+length+Unit(2),Unit(2),Unit(3));
   }
  }
 }
 void DrawWeather(Graphics graphics,int frame,bool foreground){
  int fade=Math.Min(255,Math.Min(frame,32-frame)*66);
  using(var mist=new SolidBrush(Color.FromArgb(fade,179,212,224)))
  using(var shade=new SolidBrush(Color.FromArgb(fade,82,133,171)))
  using(var gold=new SolidBrush(Color.FromArgb(fade,246,203,111)))
  using(var light=new SolidBrush(Color.FromArgb(fade,253,229,152)))
  using(var mint=new SolidBrush(Color.FromArgb(fade,122,207,167)))
  using(var leaf=new SolidBrush(Color.FromArgb(fade,58,116,103))){
   bool wet=weather=="rain"||weather=="drizzle"||weather=="storm"||weather=="freezing-rain"||weather=="sleet"||weather=="hail";
   if(wet){
    if(foreground){
     int left=customSprite==null?45:54,top=22;
     Pixel(graphics,leaf,left+26,top+3,3,46);
     Pixel(graphics,leaf,left+21,top+46,7,3);
     Pixel(graphics,mint,left+14,top,25,3);
     Pixel(graphics,mint,left+8,top+3,38,4);
     Pixel(graphics,mint,left+3,top+7,48,4);
     Pixel(graphics,leaf,left,top+11,54,3);
     Pixel(graphics,leaf,left+6,top+14,9,2);
     Pixel(graphics,leaf,left+22,top+14,9,2);
     Pixel(graphics,leaf,left+39,top+14,9,2);
     Pixel(graphics,light,left+11,top+6,11,2);
    }else{
     for(int i=0;i<12;i++){
      int y=13+(frame*8+i*23)%83,x=12+i*10-y/11;
      if(y>32&&x>36&&x<113)continue;
      Pixel(graphics,mist,x,y,2,5);
      Pixel(graphics,shade,x-1,y+5,2,3);
     }
    }
   }else if(weather=="snow"||weather=="fog"||weather=="rime"){
    if(foreground&&weather=="snow"){
     for(int i=0;i<8;i++){
      int y=17+(frame*3+i*16)%80,x=13+i*15+(int)(3*Math.Sin((i+frame)*.4));
      Pixel(graphics,mist,x,y,3,1);Pixel(graphics,mist,x+1,y-1,1,3);
     }
    }else if(foreground){
     for(int i=0;i<3;i++)Pixel(graphics,mist,12+i*8+(frame+i*4)%12,89+i*4,28-i*4,2);
    }
   }else if(!foreground){
    int x=101+(int)(4*Math.Sin(frame*.25)),y=28;
    if(weather=="moon"||weather=="partly-night"){
     Pixel(graphics,light,x,y,4,13);Pixel(graphics,light,x+4,y+7,4,9);Pixel(graphics,light,x+8,y+11,8,4);
     Pixel(graphics,light,x+13,y+2,2,5);Pixel(graphics,light,x+11,y+4,6,1);
    }else if(weather=="sun"||weather=="partly"){
     Pixel(graphics,gold,x,y,16,12);Pixel(graphics,gold,x+3,y-3,10,18);
     Pixel(graphics,light,x+3,y,8,7);
     int beam=frame/3%2;
     Pixel(graphics,gold,x+7,y-8-beam,2,3);Pixel(graphics,gold,x+7,y+18+beam,2,3);
     Pixel(graphics,gold,x-6-beam,y+5,4,2);Pixel(graphics,gold,x+18+beam,y+5,4,2);
    }
    if(weather=="cloud"||weather=="partly"||weather=="partly-night"){
     if(weather!="cloud"){x-=7;y+=13;}
     Pixel(graphics,mist,x-9,y+2,15,8);Pixel(graphics,mist,x+3,y-1,11,11);
     Pixel(graphics,mist,x+11,y+5,8,6);Pixel(graphics,shade,x-6,y+10,22,3);
    }
   }else if(weather=="sun"||weather=="partly"){
    int y=49-(frame%7)*2;
    Pixel(graphics,light,19,y,6,2);Pixel(graphics,light,21,y-2,2,6);
   }
  }
 }
 void DrawWeatherDetails(Graphics graphics,int frame){
  int fade=Math.Min(255,Math.Min(frame,32-frame)*66);
  if(windy||weather=="wind"){
   using(var wind=new SolidBrush(Color.FromArgb(fade,164,223,196)))
   using(var leaf=new SolidBrush(Color.FromArgb(fade,212,228,137))){
    for(int i=0;i<3;i++){
     int x=10+(frame*8+i*31)%94,y=25+i*31;
     Pixel(graphics,wind,x,y,23,2);
     Pixel(graphics,wind,x+15,y-3,10,2);
     Pixel(graphics,leaf,x-5,y+3,4,3);
    }
   }
  }
  if(weather=="sleet"||weather=="freezing-rain"||weather=="rime"||weather=="hail"||weather=="drizzle"){
   using(var ice=new SolidBrush(Color.FromArgb(fade,215,244,255)))
   using(var water=new SolidBrush(Color.FromArgb(fade,140,190,229))){
    for(int i=0;i<7;i++){
     int x=i%2==0?11+i*3:122-i*2;
     if(weather=="sleet"){
      int y=24+(frame*(i%2==0?3:7)+i*16)%77;
      if(i%2==0){Pixel(graphics,ice,x,y,5,1);Pixel(graphics,ice,x+2,y-2,1,5);}
      else Pixel(graphics,water,x,y,2,6);
     }else if(weather=="freezing-rain"||weather=="rime"){
      int y=91+(i%3)*4,glint=(frame+i*2)%10<5?1:0;
      Pixel(graphics,water,x,y,8,2);
      Pixel(graphics,ice,x+2,y-2-glint,3,3);
     }else{
      int y=22+(frame*(weather=="hail"?9:5)+i*12)%79;
      int size=weather=="hail"?4:2;
      Pixel(graphics,weather=="hail"?ice:water,x,y,size,size);
     }
    }
   }
  }
  if(weather=="partly-night"){
   using(var moon=new SolidBrush(Color.FromArgb(fade,216,214,252))){
    Pixel(graphics,moon,111,23,3,9);
    Pixel(graphics,moon,113,29,5,6);
    Pixel(graphics,moon,117,32,6,3);
   }
  }
  if((thunder||weather=="storm"||weather=="hail")&&(frame>=9&&frame<=12||frame>=19&&frame<=21)){
   using(var bolt=new SolidBrush(Color.FromArgb(fade,255,215,121))){
    int x=frame<14?19:113;
    Pixel(graphics,bolt,x+4,25,5,6);
    Pixel(graphics,bolt,x,31,10,3);
    Pixel(graphics,bolt,x+2,34,5,4);
    Pixel(graphics,bolt,x,38,4,3);
   }
  }
 }
 void Pixel(Graphics graphics,Brush brush,int x,int y,int width,int height){
  graphics.FillRectangle(brush,Unit(x),Unit(y),Unit(width),Unit(height));
 }
 void DrawPortrait(Graphics graphics,Rectangle image,Bitmap photo,string letter){
  image.Inflate(-Unit(10),-Unit(10));
  using(var path=Rounded(image,Unit(15)))
  using(var fill=new SolidBrush(Color.FromArgb(52,84,60))){
   graphics.FillPath(fill,path);
   if(photo!=null){
    var state=graphics.Save();graphics.SetClip(path);graphics.InterpolationMode=InterpolationMode.HighQualityBilinear;
    graphics.DrawImage(photo,image);graphics.Restore(state);
   }else using(var font=new Font("Segoe UI",Unit(24),FontStyle.Bold,GraphicsUnit.Pixel))
    using(var ink=new SolidBrush(Color.FromArgb(209,242,189)))
    using(var format=new StringFormat{Alignment=StringAlignment.Center,LineAlignment=StringAlignment.Center})
     graphics.DrawString(letter,font,ink,image,format);
  }
 }
 static GraphicsPath Rounded(Rectangle box,int radius){
  var path=new GraphicsPath();
  int corner=2*radius;
  path.AddArc(box.Left,box.Top,corner,corner,180,90);
  path.AddArc(box.Right-corner,box.Top,corner,corner,270,90);
  path.AddArc(box.Right-corner,box.Bottom-corner,corner,corner,0,90);
  path.AddArc(box.Left,box.Bottom-corner,corner,corner,90,90);
  path.CloseFigure();
  return path;
 }
 void DrawLabel(Graphics graphics,string text,int y){
  using(var font=new Font("Segoe UI",Unit(10),FontStyle.Regular,GraphicsUnit.Pixel))
  using(var ink=new SolidBrush(Color.FromArgb(232,243,225)))
  using(var fill=new SolidBrush(Color.FromArgb(225,24,45,34)))
  using(var format=new StringFormat{Alignment=StringAlignment.Center,LineAlignment=StringAlignment.Center,Trimming=StringTrimming.EllipsisCharacter,FormatFlags=StringFormatFlags.NoWrap}){
   int width=Math.Min(Unit(130),Math.Max(Unit(30),(int)Math.Ceiling(graphics.MeasureString(text,font).Width)+Unit(13)));
   var box=new Rectangle((SurfaceWidth-width)/2,y, width,Unit(19));
   using(var path=Rounded(box,Unit(6)))graphics.FillPath(fill,path);
   graphics.DrawString(text,font,ink,box,format);
  }
 }
 void DrawClock(Graphics graphics,long minute){
  int width=Unit(102),height=Unit(17);
  int top=Unit(channel.Length>0?136:122);
  clockBox=new Rectangle((SurfaceWidth-width)/2,top,width,height);
  if(clockImage==null||clockImage.Width!=width||clockImage.Height!=height||clockImageMinute!=minute){
   if(clockImage!=null)clockImage.Dispose();
   clockImage=new Bitmap(width,height,PixelFormat.Format32bppPArgb);
   clockImageMinute=minute;
   using(var label=Graphics.FromImage(clockImage))PaintClockLabel(label,new Rectangle(0,0,width-1,height-1));
  }
  graphics.DrawImageUnscaled(clockImage,clockBox.Location);
 }
 void PaintClockLabel(Graphics graphics,Rectangle box){
  var now=DateTime.Now;
  int split=Unit(62);
  graphics.SmoothingMode=SmoothingMode.AntiAlias;
  using(var path=Rounded(box,Unit(6)))
  using(var fill=new SolidBrush(Color.FromArgb(226,24,44,34)))
  using(var border=new Pen(Color.FromArgb(125,123,163,129)))
  using(var dateFont=new Font("Segoe UI",Unit(10),FontStyle.Regular,GraphicsUnit.Pixel))
  using(var timeFont=new Font("Segoe UI",Unit(10),FontStyle.Bold,GraphicsUnit.Pixel))
  using(var dateInk=new SolidBrush(Color.FromArgb(185,207,190)))
  using(var timeInk=new SolidBrush(Color.FromArgb(216,240,183)))
  using(var center=new StringFormat{Alignment=StringAlignment.Center,LineAlignment=StringAlignment.Center,FormatFlags=StringFormatFlags.NoWrap}){
   graphics.FillPath(fill,path);
   graphics.DrawPath(border,path);
   graphics.DrawLine(border,split,Unit(4),split,box.Bottom-Unit(4));
   graphics.DrawString(now.ToString("yyyy/MM/dd",CultureInfo.InvariantCulture),dateFont,dateInk,Rectangle.FromLTRB(0,0,split,box.Bottom),center);
   graphics.DrawString(now.ToString("HH:mm",CultureInfo.InvariantCulture),timeFont,timeInk,Rectangle.FromLTRB(split,0,box.Right,box.Bottom),center);
  }
 }
 void DrawCallButton(Graphics graphics,Rectangle box,bool microphone,bool on,bool locked){
  var state=graphics.Save();
  using(var path=Rounded(box,Unit(6)))
  using(var fill=new SolidBrush(on?Color.FromArgb(48,76,52):Color.FromArgb(35,54,44)))
  using(var pen=new Pen(locked?Color.FromArgb(144,152,144):on?Color.FromArgb(199,237,168):Color.FromArgb(162,185,163),1.35f)){
   graphics.FillPath(fill,path);
   graphics.TranslateTransform(box.Left+box.Width/2f,box.Top+box.Height/2f);
   graphics.ScaleTransform(box.Height/22f,box.Height/22f);
   pen.StartCap=pen.EndCap=LineCap.Round;
   if(microphone){
    graphics.DrawEllipse(pen,-2.3f,-6.1f,4.6f,8);
    graphics.DrawArc(pen,-4.6f,-2.6f,9.2f,7,0,180);
    graphics.DrawLine(pen,0,4.3f,0,6);
   }else{
    graphics.DrawPolygon(pen,new[]{new PointF(-6,-2),new PointF(-3,-2),new PointF(1,-5),new PointF(1,5),new PointF(-3,2),new PointF(-6,2)});
    if(on)graphics.DrawArc(pen,1,-4,6,8,-65,130);
   }
   if(!on)graphics.DrawLine(pen,-6,-6,6,6);
  }
  graphics.Restore(state);
 }
 void DrawMusicBadge(Graphics graphics){
  var box=CoverBox;
  using(var path=Rounded(box,Unit(5)))
  using(var pen=new Pen(Color.FromArgb(183,226,158),Unit(1))){
   if(cover!=null){
    var state=graphics.Save();
    graphics.SetClip(path);
    graphics.InterpolationMode=InterpolationMode.HighQualityBilinear;
    graphics.DrawImage(cover,box);
    graphics.Restore(state);
   }else{
    using(var fill=new SolidBrush(Color.FromArgb(40,65,47)))graphics.FillPath(fill,path);
    using(var ink=new SolidBrush(pen.Color))graphics.FillEllipse(ink,box.X+Unit(6),box.Y+Unit(12),Unit(6),Unit(4));
    graphics.DrawLines(pen,new[]{new Point(box.X+Unit(12),box.Y+Unit(14)),new Point(box.X+Unit(12),box.Y+Unit(6)),new Point(box.X+Unit(16),box.Y+Unit(8))});
   }
   graphics.DrawPath(pen,path);
  }
 }
 int Hit(Point point){return micBox.Contains(point)?1:outputBox.Contains(point)?2:3;}
 Rectangle CoverBox{get{return new Rectangle(Unit(102),Unit(84),Unit(22),Unit(22));}}
 bool ShowCover{get{return !leaving&&hasMusic&&!dragging;}}
 bool CanHoverCover{get{return visible&&!locked&&ShowCover&&!pressed&&!playerCovered&&playerTurnAt==0;}}
 bool CoverContains(Point point){
  var box=CoverBox;
  if(!box.Contains(point))return false;
  int radius=Unit(5);
  int x=Math.Max(box.Left+radius,Math.Min(point.X,box.Right-radius));
  int y=Math.Max(box.Top+radius,Math.Min(point.Y,box.Bottom-radius));
  return (x-point.X)*(x-point.X)+(y-point.Y)*(y-point.Y)<=radius*radius;
 }
 void TrackCover(Point point){
  bool inside=CoverContains(point);
  if(!inside){overCover=false;coverHoverAt=0;return;}
  if(!CanHoverCover||overCover)return;
  overCover=true;
  coverHoverAt=Now();
 }
 public void SuppressCoverHover(){
  coverHoverAt=0;
  Point point;
  overCover=GetCursorPos(out point)&&CoverContains(new Point(point.X-Location.X,point.Y-Location.Y));
 }
 void MoveDrag(Point point){
  if(pressedPart!=3||leaving)return;
  if(!dragging&&Math.Abs(point.X-pressedAt.X)<SystemInformation.DragSize.Width/2&&Math.Abs(point.Y-pressedAt.Y)<SystemInformation.DragSize.Height/2)return;
  if(!dragging){dragging=true;tapAt=Now();coverHoverAt=0;lastClick=0;}
  if(Moved!=null)Moved(new Point(dragOrigin.X+point.X-pressedAt.X,dragOrigin.Y+point.Y-pressedAt.Y));
  Paint(false);
 }
 void FinishDrag(Point point){
  MoveDrag(point);
  bool moved=dragging;
  pressed=false;dragging=false;
  animation.Interval=50;
  ResetIdle(Now());
  if(moved){tapAt=lastAction-200;Paint(true);if(ActionRequested!=null)ActionRequested("placed");return;}
  var local=new Point(point.X-Location.X,point.Y-Location.Y);
  if(!Bounds.Contains(point)||Hit(local)!=pressedPart)return;
  if(pressedPart==1){if(!micLocked&&ActionRequested!=null)ActionRequested("mic");return;}
  if(pressedPart==2){if(!audioLocked&&ActionRequested!=null)ActionRequested("audio");return;}
  var tolerance=SystemInformation.DoubleClickSize;
  if(lastAction-lastClick<=SystemInformation.DoubleClickTime&&Math.Abs(point.X-lastClickPoint.X)<=tolerance.Width/2&&Math.Abs(point.Y-lastClickPoint.Y)<=tolerance.Height/2){
   lastClick=0;
   if(ActionRequested!=null)ActionRequested("farewell");
  }else{
   lastClick=lastAction;lastClickPoint=point;tapAt=lastAction;Paint(true);
  }
 }
 void ClearPointer(){
  hover=false;overCover=false;coverHoverAt=0;look=0;
  lastClick=0;
  mouseTracked=false;
  if(pressed){pressed=dragging=false;animation.Interval=50;}
 }
 static Point MessagePoint(IntPtr value){
  long packed=value.ToInt64();
  return new Point(unchecked((short)(packed&0xffff)),unchecked((short)((packed>>16)&0xffff)));
 }
 protected override void WndProc(ref Message message){
  switch(message.Msg){
   case 0x83:case 0x85:message.Result=IntPtr.Zero;return; // Non-client sizing and painting.
   case 0x86:message.Result=new IntPtr(1);return; // No non-client activation frame.
   case 0x84: // WM_NCHITTEST
    var screen=MessagePoint(message.LParam);
    if(clockBox.Contains(screen.X-Location.X,screen.Y-Location.Y)){message.Result=new IntPtr(-1);return;}
    break;
   case 0x21:message.Result=new IntPtr(3);return; // MA_NOACTIVATE
   case 0x14:message.Result=new IntPtr(1);return; // The layered image owns every pixel.
   case 0x200: // WM_MOUSEMOVE
    if(locked||leaving||playerCovered)return;
    if(pressed){Point point;if(GetCursorPos(out point))MoveDrag(point);return;}
    if(!hover){ResetIdle(Now());hover=true;}
    var move=MessagePoint(message.LParam);
    TrackCover(move);
    look=move.X<SurfaceWidth*2/5?-1:move.X>SurfaceWidth*3/5?1:0;
    Paint(false);
    if(!mouseTracked){
     var track=new MouseTracking{size=Marshal.SizeOf(typeof(MouseTracking)),flags=2,window=Handle};
     mouseTracked=TrackMouseEvent(ref track);
    }
    return;
   case 0x2a3:mouseTracked=false;hover=false;overCover=false;coverHoverAt=0;look=0;ResetIdle(Now());Paint(false);return;
   case 0x201: // WM_LBUTTONDOWN
    if(locked||leaving||playerCovered)return;
    var down=MessagePoint(message.LParam);
    pressedAt=new Point(Location.X+down.X,Location.Y+down.Y);
    pressedPart=Hit(down);
    // The timer tracks the pointer after a press on the sprite, so the
    // foreground application can keep its keyboard focus and mouse capture.
    pressed=true;dragOrigin=Location;SuppressCoverHover();
    animation.Interval=16;
    return;
   case 0x202: // WM_LBUTTONUP
    Point cursor;
    if(pressed&&GetCursorPos(out cursor))FinishDrag(cursor);
    return;
   case 0x205: // WM_RBUTTONUP
    if(!locked&&!leaving&&!pressed&&!playerCovered){ResetIdle(Now());SuppressCoverHover();if(ActionRequested!=null)ActionRequested("menu");}
    return;
  }
  base.WndProc(ref message);
 }
 public void Dispose(){
  animation.Stop();animation.Dispose();
  if(lockWindow!=null)lockWindow.Dispose();
  if(surface!=null)surface.Dispose();
  if(clockImage!=null)clockImage.Dispose();
  if(defaultSprite!=null)defaultSprite.Dispose();
  if(defaultWeather!=null)defaultWeather.Dispose();
  if(customSprite!=null)customSprite.Dispose();
  if(idleExtras!=null)idleExtras.Dispose();
  if(customWeather!=null)customWeather.Dispose();
  if(weatherAnimation!=null)weatherAnimation.Dispose();
  if(cover!=null)cover.Dispose();
  if(portrait!=null)portrait.Dispose();
  if(oldPortrait!=null)oldPortrait.Dispose();
  RemoveProp(Handle,WindowProperty);DestroyHandle();
 }
 [StructLayout(LayoutKind.Sequential)] struct MouseTracking{public int size,flags;public IntPtr window;public int time;}
 [DllImport("user32.dll")] static extern bool TrackMouseEvent(ref MouseTracking tracking);
 [DllImport("user32.dll")] static extern bool GetCursorPos(out Point point);
 [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(Point point);
 [DllImport("user32.dll")] static extern short GetAsyncKeyState(int key);
 [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr window,IntPtr after,int x,int y,int width,int height,uint flags);
 [DllImport("user32.dll",EntryPoint="GetWindowLongPtrW")] static extern IntPtr GetWindowLongPtr(IntPtr window,int field);
 [DllImport("user32.dll",EntryPoint="SetWindowLongPtrW")] static extern IntPtr SetWindowLongPtr(IntPtr window,int field,IntPtr value);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern bool SetProp(IntPtr window,string name,IntPtr value);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern IntPtr RemoveProp(IntPtr window,string name);
 [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr window,int attribute,ref int value,int size);
 public static void SetWindowFrame(IntPtr window,bool enabled){
  int policy=enabled?0:1,transitions=enabled?0:1,border=enabled?unchecked((int)0xffffffff):unchecked((int)0xfffffffe);
  DwmSetWindowAttribute(window,2,ref policy,sizeof(int));
  DwmSetWindowAttribute(window,3,ref transitions,sizeof(int));
  DwmSetWindowAttribute(window,34,ref border,sizeof(int));
 }

 // The badge can receive mouse input independently of the click-through
 // sprite. Both windows preserve the foreground application's focus.
 sealed class LockWindow : NativeWindow, IDisposable {
  const string Property="Tongpin.CompanionLock.v1";
  const uint KeepSizePosition=0x3,KeepOrder=0x4,KeepOwnerOrder=0x200,NoFocus=0x10,ShowFlag=0x40,HideFlag=0x80;
  readonly Action<string> request;
  AlphaSurface surface;
  Point location;
  bool visible,pressed,locked;

  public LockWindow(IntPtr owner,Action<string> onAction){
   request=onAction;
   CreateHandle(new CreateParams{Caption=Property,Parent=owner,Style=unchecked((int)0x80000000),ExStyle=NoActivate|ToolWindow|Layered});
   SetProp(Handle,Property,new IntPtr(1));
   SetWindowFrame(Handle,false);
  }
  public void Place(Point target,int size,bool positionLocked){
   bool redraw=surface==null||surface.Width!=size||locked!=positionLocked;
   if(visible&&target==location&&!redraw)return;
   if(surface==null||surface.Width!=size){
    if(surface!=null)surface.Dispose();
    surface=new AlphaSurface(size,size);
   }
   if(redraw){
    locked=positionLocked;
    using(var graphics=Graphics.FromImage(surface.Pixels))
    using(var border=new SolidBrush(Color.FromArgb(255,109,151,110)))
    using(var fill=new SolidBrush(Color.FromArgb(255,36,60,43)))
    using(var symbol=new SolidBrush(Color.FromArgb(255,202,239,158))){
     graphics.Clear(Color.Transparent);
     graphics.ScaleTransform(size/20f,size/20f);
     graphics.FillRectangle(border,1,4,18,12);
     graphics.FillRectangle(border,4,1,12,18);
     graphics.FillRectangle(border,2,2,16,16);
     graphics.FillRectangle(fill,2,5,16,10);
     graphics.FillRectangle(fill,5,2,10,16);
     graphics.FillRectangle(fill,3,3,14,14);
     graphics.FillRectangle(symbol,locked?8:9,4,4,2);
     graphics.FillRectangle(symbol,locked?6:7,6,2,locked?3:2);
     graphics.FillRectangle(symbol,locked?12:13,6,2,3);
     graphics.FillRectangle(symbol,5,9,10,6);
     graphics.FillRectangle(fill,9,10,2,3);
    }
   }
   if(!surface.ShowAt(Handle,target,255)){Hide();return;}
   location=target;
   if(visible)return;
   visible=true;
   SetWindowPos(Handle,new IntPtr(-1),0,0,0,0,KeepSizePosition|KeepOwnerOrder|NoFocus|ShowFlag);
  }
  public void Hide(){
   if(!visible)return;
   visible=pressed=false;
   SetWindowPos(Handle,IntPtr.Zero,0,0,0,0,KeepSizePosition|KeepOrder|NoFocus|HideFlag);
  }
  public void Raise(){
   if(visible)SetWindowPos(Handle,new IntPtr(-1),0,0,0,0,KeepSizePosition|KeepOwnerOrder|NoFocus);
  }
  protected override void WndProc(ref Message message){
   switch(message.Msg){
    case 0x83:case 0x85:message.Result=IntPtr.Zero;return;
    case 0x86:case 0x14:message.Result=new IntPtr(1);return;
    case 0x21:message.Result=new IntPtr(3);return; // MA_NOACTIVATE
    case 0x201: // WM_LBUTTONDOWN
     var track=new MouseTracking{size=Marshal.SizeOf(typeof(MouseTracking)),flags=2,window=Handle};
     pressed=visible&&TrackMouseEvent(ref track);
     return;
    case 0x2a3:pressed=false;return; // WM_MOUSELEAVE
    case 0x202: // WM_LBUTTONUP
     bool toggle=pressed&&visible;
     pressed=false;
     if(toggle)request("lock-toggle");
     return;
    case 0x205:if(visible)request("menu");return;
   }
   base.WndProc(ref message);
  }
  public void Dispose(){
   if(surface!=null)surface.Dispose();
   RemoveProp(Handle,Property);DestroyHandle();
  }
 }

 sealed class AlphaSurface : IDisposable {
  public readonly int Width,Height;
  public readonly Bitmap Pixels;
  readonly IntPtr dc,dib,previous;
  public AlphaSurface(int width,int height){
   Width=width;Height=height;
   dc=CreateCompatibleDC(IntPtr.Zero);
   var header=new DibHeader{size=40,width=width,height=-height,planes=1,depth=32};
   IntPtr bits;
   dib=CreateDIBSection(dc,ref header,0,out bits,IntPtr.Zero,0);
   if(dib==IntPtr.Zero){DeleteDC(dc);throw new System.ComponentModel.Win32Exception();}
   previous=SelectObject(dc,dib);
   Pixels=new Bitmap(width,height,width*4,PixelFormat.Format32bppPArgb,bits);
  }
  public bool ShowAt(IntPtr window,Point target,byte opacity){
   var size=new Size(Width,Height);
   var origin=Point.Empty;
   var blend=new Blend{opacity=opacity,alpha=1};
   return UpdateLayeredWindow(window,IntPtr.Zero,ref target,ref size,dc,ref origin,0,ref blend,2);
  }
  public void Dispose(){Pixels.Dispose();SelectObject(dc,previous);DeleteObject(dib);DeleteDC(dc);}
  [StructLayout(LayoutKind.Sequential)] struct DibHeader{
   public int size,width,height;public short planes,depth;public int compression,imageSize,xPels,yPels,colors,important;
  }
  [StructLayout(LayoutKind.Sequential)] struct Blend{public byte operation,flags,opacity,alpha;}
  [DllImport("gdi32.dll")] static extern IntPtr CreateCompatibleDC(IntPtr dc);
  [DllImport("gdi32.dll")] static extern IntPtr CreateDIBSection(IntPtr dc,ref DibHeader header,uint usage,out IntPtr bits,IntPtr section,uint offset);
  [DllImport("gdi32.dll")] static extern IntPtr SelectObject(IntPtr dc,IntPtr obj);
  [DllImport("gdi32.dll")] static extern bool DeleteObject(IntPtr obj);
  [DllImport("gdi32.dll")] static extern bool DeleteDC(IntPtr dc);
  [DllImport("user32.dll",SetLastError=true)] static extern bool UpdateLayeredWindow(IntPtr window,IntPtr screen,ref Point target,ref Size size,IntPtr source,ref Point origin,uint key,ref Blend blend,uint flags);
 }
}
