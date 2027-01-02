# Changes the scale of the first screen at once, as the settings of Windows do.
param([int]$Percent)
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
public static class Scale {
  [StructLayout(LayoutKind.Sequential)] public struct LUID { public uint Low; public int High; }
  [StructLayout(LayoutKind.Sequential)] public struct Header { public int type; public uint size; public LUID adapter; public uint id; }
  [StructLayout(LayoutKind.Sequential)] public struct Get { public Header h; public int min, cur, max; }
  [StructLayout(LayoutKind.Sequential)] public struct Set { public Header h; public int rel; }
  [DllImport("user32.dll")] static extern int GetDisplayConfigBufferSizes(uint flags, out uint paths, out uint modes);
  [DllImport("user32.dll")] static extern int QueryDisplayConfig(uint flags, ref uint paths, byte[] p, ref uint modes, byte[] m, IntPtr z);
  [DllImport("user32.dll")] static extern int DisplayConfigGetDeviceInfo(ref Get g);
  [DllImport("user32.dll")] static extern int DisplayConfigSetDeviceInfo(ref Set s);
  static readonly int[] Steps = { 100,125,150,175,200,225,250,300,350,400,450,500 };
  public static string To(int percent) {
    uint np, nm; GetDisplayConfigBufferSizes(2, out np, out nm); var p = new byte[np * 72]; var m = new byte[nm * 64];
    int r = QueryDisplayConfig(2, ref np, p, ref nm, m, IntPtr.Zero); if (r != 0) return "query " + r;
    var h = new Header { adapter = new LUID { Low = BitConverter.ToUInt32(p, 0), High = BitConverter.ToInt32(p, 4) }, id = BitConverter.ToUInt32(p, 8) };
    var g = new Get { h = h }; g.h.type = -3; g.h.size = (uint)Marshal.SizeOf(typeof(Get)); r = DisplayConfigGetDeviceInfo(ref g); if (r != 0) return "get " + r;
    int recommended = -g.min; int want = Array.IndexOf(Steps, percent); var s = new Set { h = h, rel = want - recommended }; s.h.type = -4; s.h.size = (uint)Marshal.SizeOf(typeof(Set));
    r = DisplayConfigSetDeviceInfo(ref s); return String.Format("min {0} cur {1} max {2}, recommended {3}%, asked {4}% -> {5}", g.min, g.cur, g.max, Steps[recommended], percent, r);
  }
}
'@
[Scale]::To($Percent)
