using System;
using System.Runtime.InteropServices;

static class AttachmentTaskbar {
 const string ClientAppId="Gardener.SoundRoost.Client";
 [DllImport("shell32.dll",CharSet=CharSet.Unicode)]
 static extern int SetCurrentProcessExplicitAppUserModelID(string id);
 [DllImport("shell32.dll")]
 static extern int SHGetPropertyStoreForWindow(IntPtr window,ref Guid type,[MarshalAs(UnmanagedType.Interface)]out Store store);
 [DllImport("ole32.dll")]
 static extern int PropVariantClear(ref Value value);

 [StructLayout(LayoutKind.Sequential)]
 struct Key {public Guid format;public uint property;}
 [StructLayout(LayoutKind.Explicit,Size=24)]
 struct Value {[FieldOffset(0)]public ushort type;[FieldOffset(8)]public IntPtr text;}

 [ComImport,Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
 interface Store {
  [PreserveSig]int GetCount(out uint count);
  [PreserveSig]int GetAt(uint index,out Key key);
  [PreserveSig]int GetValue(ref Key key,out Value value);
  [PreserveSig]int SetValue(ref Key key,ref Value value);
 }

 public static void Initialize(){SetCurrentProcessExplicitAppUserModelID(ClientAppId);}

 public static void Group(IntPtr window){
  var type=typeof(Store).GUID;
  Store store;
  if(SHGetPropertyStoreForWindow(window,ref type,out store)!=0)return;
  var key=new Key{format=new Guid("9f4c2855-9f79-4b39-a8d0-e1d42de1d5f3"),property=5};
  var value=new Value{type=31,text=Marshal.StringToCoTaskMemUni(ClientAppId)};
  try{store.SetValue(ref key,ref value);}
  finally{PropVariantClear(ref value);Marshal.ReleaseComObject(store);}
 }
}
