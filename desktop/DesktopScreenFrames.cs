using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.WindowsRuntime;
using System.Threading;
using Windows.Foundation;
using Windows.Graphics;
using Windows.Graphics.Capture;
using Windows.Graphics.DirectX;
using Windows.Graphics.DirectX.Direct3D11;
using Windows.Graphics.Imaging;

// Win32 interoperability for Windows Graphics Capture. The system capture border stays enabled.
sealed class DesktopScreenFrames : IDisposable {
 [ComImport,Guid("3628E81B-3CAC-4C60-B7F4-23CE0E0C3356"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
 interface ICaptureItemFactory {
  IntPtr CreateForWindow(IntPtr handle,ref Guid itemType);
  IntPtr CreateForMonitor(IntPtr handle,ref Guid itemType);
 }
 [ComImport,Guid("5B0D3235-4DBA-4D44-865E-8F1D0E4FD04D"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
 interface IMemoryBufferByteAccess {
  void GetBuffer(out IntPtr value,out uint capacity);
 }
 [DllImport("d3d11.dll")]
 static extern int D3D11CreateDevice(IntPtr adapter,uint type,IntPtr software,uint flags,IntPtr levels,uint levelCount,uint sdk,out IntPtr device,out int feature,out IntPtr context);
 [DllImport("d3d11.dll")] static extern int CreateDirect3D11DeviceFromDXGIDevice(IntPtr device,out IntPtr result);

 public static bool Supported {
  get {try{return Environment.OSVersion.Version.Build>=18362&&GraphicsCaptureSession.IsSupported();}catch{return false;}}
 }

 IDirect3DDevice device;
 GraphicsCaptureItem item;
 Direct3D11CaptureFramePool pool;
 GraphicsCaptureSession session;
 SizeInt32 size;
 readonly Func<bool> wantsFrame;
 readonly Func<bool> sourceAlive;
 readonly Action<IntPtr,int,int,int> onPixels;
 readonly Action<string> onEnded;
 long frameInterval;
 Thread worker;
 volatile bool disposed;

 public DesktopScreenFrames(IntPtr handle,bool monitor,int fps,Func<bool> sourceAlive,Func<bool> wantsFrame,Action<IntPtr,int,int,int> onPixels,Action<string> onEnded) {
  this.sourceAlive=sourceAlive;this.wantsFrame=wantsFrame;this.onPixels=onPixels;this.onEnded=onEnded;
  SetFrameRate(fps);
  try {
   item=CreateItem(handle,monitor);
   size=item.Size;
   if(!IsValidSize(size))throw new InvalidOperationException("所选画面的尺寸不可用");
   device=CreateDevice();
   pool=Direct3D11CaptureFramePool.CreateFreeThreaded(device,DirectXPixelFormat.B8G8R8A8UIntNormalized,2,size);
   session=pool.CreateCaptureSession(item);
  } catch {Dispose();throw;}
 }
 public void SetFrameRate(int fps){Interlocked.Exchange(ref frameInterval,Stopwatch.Frequency/fps);}
 public void Start(){
  session.StartCapture();
  worker=new Thread(ReadFrames){IsBackground=true,Name="Tongpin screen capture"};
  worker.SetApartmentState(ApartmentState.MTA);
  worker.Start();
 }

 static GraphicsCaptureItem CreateItem(IntPtr handle,bool monitor) {
  var factory=(ICaptureItemFactory)WindowsRuntimeMarshal.GetActivationFactory(typeof(GraphicsCaptureItem));
  Guid itemType=new Guid("79C3F95B-31F7-4EC2-A464-632EF5D30760");
  var pointer=monitor?factory.CreateForMonitor(handle,ref itemType):factory.CreateForWindow(handle,ref itemType);
  try {return (GraphicsCaptureItem)Marshal.GetObjectForIUnknown(pointer);}
  finally {if(pointer!=IntPtr.Zero)Marshal.Release(pointer);}
 }

 static IDirect3DDevice CreateDevice() {
  IntPtr native=IntPtr.Zero,context=IntPtr.Zero,dxgi=IntPtr.Zero,projected=IntPtr.Zero;
  int feature;
  try {
   Marshal.ThrowExceptionForHR(D3D11CreateDevice(IntPtr.Zero,1,IntPtr.Zero,0x20,IntPtr.Zero,0,7,out native,out feature,out context));
   Guid dxgiType=new Guid("54EC77FA-1377-44E6-8C32-88FD5F44C84C");
   Marshal.ThrowExceptionForHR(Marshal.QueryInterface(native,ref dxgiType,out dxgi));
   Marshal.ThrowExceptionForHR(CreateDirect3D11DeviceFromDXGIDevice(dxgi,out projected));
   return (IDirect3DDevice)Marshal.GetObjectForIUnknown(projected);
  } finally {
   foreach(var pointer in new[]{projected,dxgi,context,native})if(pointer!=IntPtr.Zero)Marshal.Release(pointer);
  }
 }

 static bool IsValidSize(SizeInt32 value) {
  return value.Width>0&&value.Height>0&&value.Width<=8192&&value.Height<=8192&&(long)value.Width*value.Height<=36000000;
 }

 void ReadFrames() {
  long checkedAt=0,nextFrame=0,readFailedAt=0;
  try {
   while(!disposed){
    var now=Stopwatch.GetTimestamp();
    var interval=Interlocked.Read(ref frameInterval);
    if(now-checkedAt>=Stopwatch.Frequency/4){
     checkedAt=now;
     if(!sourceAlive()){if(!disposed)onEnded(null);return;}
    }
    if(now>=nextFrame&&wantsFrame()){
     var next=default(SizeInt32);
     using(var frame=NewestFrame()){
      if(frame!=null){
       var content=frame.ContentSize;
       if(IsValidSize(content)){
        if(content.Width!=size.Width||content.Height!=size.Height)next=content;
        else {
         nextFrame=nextFrame==0?now+interval:Math.Max(nextFrame+interval,now+interval/2);
         try{ReadPixels(frame,content);readFailedAt=0;}
         catch(TimeoutException){
          // A single slow GPU copy must not tear down an established game session.
          if(readFailedAt==0)readFailedAt=Stopwatch.GetTimestamp();
          if(Stopwatch.GetTimestamp()-readFailedAt>=5*Stopwatch.Frequency)throw;
          nextFrame=Stopwatch.GetTimestamp()+Stopwatch.Frequency/10;
         }
        }
       }
      }
     }
     if(next.Width>0&&!disposed){
      pool.Recreate(device,DirectXPixelFormat.B8G8R8A8UIntNormalized,2,next);
      size=next;
     }
    }
    if(!disposed)Thread.Sleep(interval<Stopwatch.Frequency/30?4:8);
   }
  }catch(Exception error){if(!disposed)onEnded(error.Message);}
  finally{ReleaseCapture();}
 }
 Direct3D11CaptureFrame NewestFrame(){
  var frame=pool.TryGetNextFrame();
  if(frame==null)return null;
  try {
   // A stalled renderer can leave two frames in the pool. Resume at the newest one.
   var newer=pool.TryGetNextFrame();
   if(newer==null)return frame;
   frame.Dispose();return newer;
  }catch{frame.Dispose();throw;}
 }
 void ReadPixels(Direct3D11CaptureFrame frame,SizeInt32 size){
  var pixelsReady=SoftwareBitmap.CreateCopyFromSurfaceAsync(frame.Surface,BitmapAlphaMode.Ignore);
  var started=Stopwatch.GetTimestamp();
  try{
   while(pixelsReady.Status==AsyncStatus.Started){
    if(disposed){pixelsReady.Cancel();return;}
    if(Stopwatch.GetTimestamp()-started>Stopwatch.Frequency/3){
     pixelsReady.Cancel();throw new TimeoutException("共享画面读取超时，请重新选择共享来源");
    }
    Thread.Sleep(2);
   }
   if(pixelsReady.Status!=AsyncStatus.Completed||disposed)return;
   using(var bitmap=pixelsReady.GetResults()){
    using(var pixels=bitmap.LockBuffer(BitmapBufferAccessMode.Read))
    using(var reference=pixels.CreateReference()){
     var plane=pixels.GetPlaneDescription(0);
     IntPtr bytes;uint capacity;
     ((IMemoryBufferByteAccess)reference).GetBuffer(out bytes,out capacity);
     long end=plane.StartIndex+(long)plane.Stride*(size.Height-1)+size.Width*4;
     if(bytes==IntPtr.Zero||plane.StartIndex<0||plane.Stride<size.Width*4||end>capacity)return;
     onPixels(IntPtr.Add(bytes,plane.StartIndex),plane.Stride,size.Width,size.Height);
    }
   }
  }finally{try{pixelsReady.Close();}catch(COMException){}}
 }

 public void Dispose() {
  if(disposed)return;
  disposed=true;
  if(worker==null)ReleaseCapture();
 }
 void ReleaseCapture() {
  ReleaseCaptureObject(session);
  ReleaseCaptureObject(pool);
  ReleaseCaptureObject(device);
  item=null;pool=null;session=null;device=null;
 }
 static void ReleaseCaptureObject(IDisposable resource){
  if(resource==null)return;
  try{resource.Dispose();}catch(COMException){}
 }
}
