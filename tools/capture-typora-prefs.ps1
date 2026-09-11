param([string]$OutPath = "C:\Users\ben_l\Documents\Coding\obsidian-uwp\docs\captures\typora-prefs.png")
Add-Type -AssemblyName System.Drawing
Add-Type @'
using System; using System.Text; using System.Runtime.InteropServices;
public class PrefCap2 {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr hwnd, IntPtr hdc, uint flags);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT rect);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);
  [DllImport("user32.dll")] public static extern int GetWindowText(IntPtr h, StringBuilder sb, int max);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
  public static IntPtr MainTypora() {
    IntPtr found = IntPtr.Zero; int best = 0;
    EnumWindows((h, l) => {
      var sb = new StringBuilder(512);
      GetWindowText(h, sb, 512);
      if (sb.ToString().EndsWith("- Typora")) {
        RECT r; GetWindowRect(h, out r);
        int area = (r.Right - r.Left) * (r.Bottom - r.Top);
        if (area > best) { best = area; found = h; }
      }
      return true;
    }, IntPtr.Zero);
    return found;
  }
  public static IntPtr PrefsWindow() {
    IntPtr found = IntPtr.Zero; int best = 0;
    EnumWindows((h, l) => {
      if (!IsWindowVisible(h)) return true;
      var sb = new StringBuilder(512);
      GetWindowText(h, sb, 512);
      var t = sb.ToString();
      if ((t.Contains("偏好设置") || t.Contains("Preferences")) && !t.Contains("Markdown Studio")) {
        RECT r; GetWindowRect(h, out r);
        int area = (r.Right - r.Left) * (r.Bottom - r.Top);
        if (area > best) { best = area; found = h; }
      }
      return true;
    }, IntPtr.Zero);
    return found;
  }
}
'@
[PrefCap2]::SetProcessDPIAware() | Out-Null
$main = [PrefCap2]::MainTypora()
if ($main -eq [IntPtr]::Zero) { Write-Output "typora-not-found"; exit 1 }
[PrefCap2]::SetForegroundWindow($main) | Out-Null
Start-Sleep -Milliseconds 600
[PrefCap2]::keybd_event(0x11, 0, 0, [UIntPtr]::Zero)
Start-Sleep -Milliseconds 40
[PrefCap2]::keybd_event(0xBC, 0, 0, [UIntPtr]::Zero)
Start-Sleep -Milliseconds 60
[PrefCap2]::keybd_event(0xBC, 0, 2, [UIntPtr]::Zero)
[PrefCap2]::keybd_event(0x11, 0, 2, [UIntPtr]::Zero)
Start-Sleep -Milliseconds 2500
$pref = [PrefCap2]::PrefsWindow()
if ($pref -eq [IntPtr]::Zero) { Write-Output "prefs-window-not-found"; exit 1 }
$r = New-Object PrefCap2+RECT
[PrefCap2]::GetWindowRect($pref, [ref]$r) | Out-Null
$w = $r.Right - $r.Left; $ht = $r.Bottom - $r.Top
Write-Output ("prefs window ${w}x" + $ht)
$bmp = New-Object System.Drawing.Bitmap $w, $ht
$g = [System.Drawing.Graphics]::FromImage($bmp)
$hdc = $g.GetHdc()
[PrefCap2]::PrintWindow($pref, $hdc, 2) | Out-Null
$g.ReleaseHdc($hdc); $g.Dispose()
$dir = Split-Path $OutPath
if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
$bmp.Save($OutPath, [System.Drawing.Imaging.ImageFormat]::Png)
$bmp.Dispose()
Write-Output ("saved " + (Test-Path $OutPath))
