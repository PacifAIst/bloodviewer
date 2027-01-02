# Copyright (C) 2027 Manuel Herrador Muñoz
# SPDX-License-Identifier: AGPL-3.0-only
#
# Makes everything on the first screen larger or smaller at once, as the settings of Windows do.
param([int]$Percent)
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class Scale {
  [StructLayout(LayoutKind.Sequential, Pack = 4)] struct Header { public int type; public int size; public long adapter; public uint id; }
  [StructLayout(LayoutKind.Sequential, Pack = 4)] struct Known { public Header h; public int smallest, now, largest; }
  [StructLayout(LayoutKind.Sequential, Pack = 4)] struct Wanted { public Header h; public int step; }
  [DllImport("user32.dll")] static extern int GetDisplayConfigBufferSizes(uint flags, out uint paths, out uint modes);
  [DllImport("user32.dll")] static extern int QueryDisplayConfig(uint flags, ref uint paths, byte[] p, ref uint modes, byte[] m, IntPtr z);
  [DllImport("user32.dll")] static extern int DisplayConfigGetDeviceInfo(ref Known k);
  [DllImport("user32.dll")] static extern int DisplayConfigSetDeviceInfo(ref Wanted w);
  static readonly int[] Steps = { 100, 125, 150, 175, 200, 225, 250, 300, 350, 400, 450, 500 };
  public static int To(int percent) {
    uint paths, modes;
    GetDisplayConfigBufferSizes(2, out paths, out modes);
    var p = new byte[paths * 72];
    int bad = QueryDisplayConfig(2, ref paths, p, ref modes, new byte[modes * 64], IntPtr.Zero);
    if (bad != 0) return bad;
    // The steps are counted from the one that Windows recommends. These two numbers, -3 and -4, aren't documented.
    var screen = new Header { adapter = BitConverter.ToInt64(p, 0), id = BitConverter.ToUInt32(p, 8) };
    var known = new Known { h = screen };
    known.h.type = -3; known.h.size = Marshal.SizeOf(typeof(Known));
    bad = DisplayConfigGetDeviceInfo(ref known);
    if (bad != 0) return bad;
    var wanted = new Wanted { h = screen, step = Array.IndexOf(Steps, percent) + known.smallest };
    wanted.h.type = -4; wanted.h.size = Marshal.SizeOf(typeof(Wanted));
    return DisplayConfigSetDeviceInfo(ref wanted);
  }
}
'@
$bad = [Scale]::To($Percent)
if ($bad) { throw "Windows doesn't change it: $bad" }
