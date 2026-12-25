// Native helper for Perch. Reads tab-separated commands on stdin, writes one JSON line per reply.
// Built with the C# compiler that ships with Windows, so keep the syntax at C# 5.
using System;
using System.Collections.Generic;
using System.Collections.Specialized;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Automation;
using WinForms = System.Windows.Forms;

static class PerchHelper {
  [StructLayout(LayoutKind.Sequential)] struct RECT { public int L, T, R, B; }
  [StructLayout(LayoutKind.Sequential)] struct LASTINPUTINFO { public uint cbSize; public uint dwTime; }
  delegate bool EnumProc(IntPtr h, IntPtr p);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc cb, IntPtr p);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref LASTINPUTINFO i);
  [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr v);
  [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int i);
  [StructLayout(LayoutKind.Sequential)] struct PT { public int X, Y; }
  [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(PT p);
  [StructLayout(LayoutKind.Sequential)] struct KEYBDINPUT { public ushort vk; public ushort scan; public uint flags; public uint time; public IntPtr extra; public int pad1; public int pad2; }
  [StructLayout(LayoutKind.Sequential)] struct INPUT { public uint type; public KEYBDINPUT ki; }
  delegate IntPtr HookProc(int code, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] static extern uint SendInput(uint n, INPUT[] p, int size);
  [DllImport("user32.dll", SetLastError = true)] static extern IntPtr SetWindowsHookEx(int id, HookProc p, IntPtr mod, uint thread);
  [DllImport("user32.dll")] static extern bool UnhookWindowsHookEx(IntPtr h);
  [DllImport("user32.dll")] static extern IntPtr CallNextHookEx(IntPtr h, int code, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] static extern short GetAsyncKeyState(int k);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern IntPtr GetModuleHandle(string n);
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int a, out int v, int s);
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int a, out RECT v, int s);

  class Win { public IntPtr H; public Rectangle R; public List<Rectangle> Glow = new List<Rectangle>(), Video = new List<Rectangle>(); public List<KeyValuePair<Rectangle, Rectangle>> Boxed = new List<KeyValuePair<Rectangle, Rectangle>>(); }
  static readonly object OutLock = new object();
  static StreamWriter Out;
  // One look at the screen, kept until it is dropped, so a picture can be cut from exactly what was there
  class Frame { public int W, H, Stride; public Point At; public byte[] Px; }
  static readonly Dictionary<int, Frame> Kept = new Dictionary<int, Frame>(); static Frame Held;
  static Frame Kept1(int id) { lock (Kept) { Frame f; if (!Kept.TryGetValue(id, out f)) throw new Exception("that look is gone"); return f; } }
  static Frame Freeze(Rectangle r) {
    using (Bitmap b = Grab(r)) {
      BitmapData d = b.LockBits(new Rectangle(0, 0, r.Width, r.Height), ImageLockMode.ReadOnly, PixelFormat.Format24bppRgb);
      Frame f = new Frame(); f.W = r.Width; f.H = r.Height; f.Stride = d.Stride; f.At = r.Location; f.Px = new byte[d.Stride * r.Height];
      Marshal.Copy(d.Scan0, f.Px, 0, f.Px.Length); b.UnlockBits(d); return f;
    }
  }
  // How much of a part of the screen still looks the same, from 0 to 100
  static int Same(Frame a, Frame b, Rectangle r) {
    if (a.W != b.W || a.H != b.H || a.At != b.At) return 0;
    r.Offset(-a.At.X, -a.At.Y); r.Intersect(new Rectangle(0, 0, a.W, a.H)); int n = 0, ok = 0, step = r.Width * (long)r.Height > 400000 ? 5 : 2;
    for (int y = r.Y; y < r.Bottom; y += step) for (int x = r.X; x < r.Right; x += step) {
      int o = y * a.Stride + x * 3; n++;
      if (Math.Abs(a.Px[o] - b.Px[o]) + Math.Abs(a.Px[o + 1] - b.Px[o + 1]) + Math.Abs(a.Px[o + 2] - b.Px[o + 2]) < 24) ok++;
    }
    return n == 0 ? 0 : (int)(100L * ok / n);
  }
  // These run beside the rest, so a click never waits for a scan (Perch asks for one scan at a time)
  static bool Beside(string c) { return c == "freeze" || c == "same" || c == "cut" || c == "drop" || c == "scan" || c == "thumb"; }

  [STAThread]
  static void Main() {
    try { SetProcessDpiAwarenessContext(new IntPtr(-4)); } catch { }
    StreamReader input = new StreamReader(Console.OpenStandardInput(), new UTF8Encoding(false));
    Out = new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false));
    Out.AutoFlush = true;
    string line;
    while ((line = input.ReadLine()) != null) {
      string[] a = line.Split('\t');
      if (a.Length < 2) continue;
      if (Beside(a[1])) { ThreadPool.QueueUserWorkItem(delegate { Answer(a); }); continue; }
      Answer(a);
    }
  }
  static void Answer(string[] a) {
      string body;
      try { body = "\"ok\":true" + Run(a); }
      catch (Exception e) { body = "\"ok\":false,\"error\":" + Q(e.Message); }
      lock (OutLock) Out.WriteLine("{\"id\":" + a[0] + "," + body + "}");
  }

  static int I(string s) { return int.Parse(s, System.Globalization.CultureInfo.InvariantCulture); }

  static string Run(string[] a) {
    switch (a[1]) {
      case "scan": return Scan(new Rectangle(I(a[2]), I(a[3]), I(a[4]), I(a[5])), (uint)I(a[6]), a.Length > 7 ? Kept1(I(a[7])) : null);
      case "snap": Held = Freeze(new Rectangle(I(a[2]), I(a[3]), I(a[4]), I(a[5]))); return "";
      case "freeze": { Frame f = Freeze(new Rectangle(I(a[3]), I(a[4]), I(a[5]), I(a[6]))); lock (Kept) Kept[I(a[2])] = f; return ""; }
      case "same": return ",\"same\":" + Same(Kept1(I(a[2])), Kept1(I(a[3])), new Rectangle(I(a[4]), I(a[5]), I(a[6]), I(a[7])));
      case "cut": Cut(Kept1(I(a[2])), new Rectangle(I(a[3]), I(a[4]), I(a[5]), I(a[6])), a[7]); return "";
      case "thumb": Thumb(a[2], a[3], I(a[4])); return "";
      case "drop": lock (Kept) Kept.Remove(I(a[2])); return "";
      case "shot": Shot(new Rectangle(I(a[2]), I(a[3]), I(a[4]), I(a[5])), a[6]); return "";
      case "grab": GrabMode(a[2] == "1", (uint)I(a[3])); return "";
      case "fg": return Foreground();
      case "ocr": return PerchRead.Words(a[2], Q);
      case "page": return PerchRead.Page(new IntPtr(long.Parse(a[2])), Q);
      case "watch": Watch(a[2] == "1"); return "";
      case "caps": CapsOn = a[2] == "1"; if (CapsOn && Hooker == null) StartHook(); return "";
      case "type": return TypeText(Encoding.UTF8.GetString(Convert.FromBase64String(a[2])));
      case "files": SetFiles(a); return "";
      default: throw new Exception("unknown command " + a[1]);
    }
  }

  // Voice key. The hook looks at Caps Lock only; every other key is passed on without being read or stored.
  static volatile bool CapsOn; static bool CapsDown, CapsEaten; static Thread Hooker; static HookProc Keep;
  static void StartHook() {
    Hooker = new Thread(delegate() {
      Keep = OnKey;
      IntPtr h = SetWindowsHookEx(13, Keep, GetModuleHandle(null), 0);
      // Windows quietly drops a key hook when the PC was busy for a moment, so it is renewed now and then
      WinForms.Timer again = new WinForms.Timer(); again.Interval = 15000;
      again.Tick += delegate { if (CapsDown) return; IntPtr fresh = SetWindowsHookEx(13, Keep, GetModuleHandle(null), 0); if (fresh != IntPtr.Zero) { if (h != IntPtr.Zero) UnhookWindowsHookEx(h); h = fresh; } };
      again.Start();
      WinForms.Application.Run();
      UnhookWindowsHookEx(h);
    });
    Hooker.IsBackground = true; Hooker.Priority = ThreadPriority.AboveNormal; Hooker.Start();
  }
  static IntPtr OnKey(int code, IntPtr w, IntPtr l) {
    if (code >= 0 && Marshal.ReadInt32(l) == 0x14) {
      int m = w.ToInt32(); bool down = m == 0x100 || m == 0x104;
      if (down && !CapsDown) {
        CapsDown = true;
        CapsEaten = CapsOn && (GetAsyncKeyState(0x10) & 0x8000) == 0; // Shift + Caps Lock still switches capitals
        if (CapsEaten) Emit("caps", 1, 0);
      }
      bool eat = CapsEaten;
      if (!down) { if (CapsEaten) Emit("caps", 0, 0); CapsDown = false; CapsEaten = false; }
      if (eat) return new IntPtr(1);
    }
    return CallNextHookEx(IntPtr.Zero, code, w, l);
  }

  // Copy mode. While it is on, Alt + left click is taken for Perch; every other click goes to the app as usual.
  static volatile int GrabGen; static volatile bool GrabOn; static uint Owner; static bool Eaten;
  static readonly System.Collections.Concurrent.ConcurrentQueue<string> Events = new System.Collections.Concurrent.ConcurrentQueue<string>();
  static void Emit(string what, int x, int y) {
    Events.Enqueue("{\"event\":\"" + what + "\",\"x\":" + x + ",\"y\":" + y + "}");
    ThreadPool.QueueUserWorkItem(delegate { lock (OutLock) { string s; while (Events.TryDequeue(out s)) Out.WriteLine(s); } });
  }
  // While a Perch panel is open: says where the mouse was pressed, so a click elsewhere can close it. Nothing is blocked.
  static volatile int WatchGen;
  static void Watch(bool on) {
    int gen = ++WatchGen; if (!on) return; GetAsyncKeyState(1); GetAsyncKeyState(2);
    Thread t = new Thread(delegate() {
      bool was = true;
      while (gen == WatchGen) {
        int l = GetAsyncKeyState(1), r = GetAsyncKeyState(2); bool down = ((l | r) & 0x8000) != 0, quick = ((l | r) & 1) != 0;
        if ((down || quick) && !was && !Eaten && !(GrabOn && Alt())) { Point p = WinForms.Cursor.Position; Emit("click", p.X, p.Y); }
        was = down; Thread.Sleep(20);
      }
    });
    t.IsBackground = true; t.Start();
  }
  static bool Alt() { return (GetAsyncKeyState(0x12) & 0x8000) != 0; }
  static void GrabMode(bool on, uint pid) {
    int gen = ++GrabGen; Owner = pid; GrabOn = on; if (!on) return;
    Thread t = new Thread(delegate() {
      HookProc keep = OnMouse; bool was = false;
      IntPtr h = SetWindowsHookEx(14, keep, GetModuleHandle(null), 0);
      if (h == IntPtr.Zero) Emit("nohook", 0, 0);
      WinForms.Timer tick = new WinForms.Timer(); tick.Interval = 25;
      tick.Tick += delegate {
        if (gen != GrabGen) { tick.Stop(); WinForms.Application.ExitThread(); return; }
        bool alt = Alt(); if (alt == was) return; was = alt;
        // Windows quietly drops a mouse hook when the PC was busy for a moment, so each press of Alt puts in a fresh one
        if (alt) { IntPtr fresh = SetWindowsHookEx(14, keep, GetModuleHandle(null), 0); if (fresh != IntPtr.Zero) { if (h != IntPtr.Zero) UnhookWindowsHookEx(h); h = fresh; } }
        // An unused key, so that letting go of Alt does not open the app's menu bar
        if (alt) SendInput(2, new INPUT[] { Key(0xE8, 0, 0), Key(0xE8, 0, 2) }, Marshal.SizeOf(typeof(INPUT)));
        Emit("alt", alt ? 1 : 0, 0);
      };
      tick.Start(); WinForms.Application.Run(); UnhookWindowsHookEx(h); GC.KeepAlive(keep);
    });
    t.IsBackground = true; t.Priority = ThreadPriority.AboveNormal; t.SetApartmentState(ApartmentState.STA); t.Start();
  }
  static bool Mine(int x, int y) { PT p = new PT(); p.X = x; p.Y = y; uint pid; GetWindowThreadProcessId(WindowFromPoint(p), out pid); return pid == Owner; }
  static IntPtr OnMouse(int code, IntPtr w, IntPtr l) {
    int m = w.ToInt32();
    if (code >= 0 && (m == 0x201 || m == 0x202 || m == 0x20A)) {
      int x = Marshal.ReadInt32(l), y = Marshal.ReadInt32(l, 4);
      if (m == 0x202 && Eaten) { Eaten = false; Emit("up", x, y); return new IntPtr(1); }
      if (m == 0x201 && GrabOn && Alt() && !Mine(x, y)) { Eaten = true; Emit("down", x, y); return new IntPtr(1); }
      if (m == 0x20A && GrabOn) Emit("wheel", x, y);
    }
    return CallNextHookEx(IntPtr.Zero, code, w, l);
  }

  static INPUT Key(ushort vk, ushort scan, uint flags) { INPUT i = new INPUT(); i.type = 1; i.ki.vk = vk; i.ki.scan = scan; i.ki.flags = flags; return i; }
  // Types the words where the cursor is. Enter is never pressed on its own, so nothing is sent or run.
  static string TypeText(string t) {
    StringBuilder cls = new StringBuilder(128); IntPtr target = GetForegroundWindow(); GetClassName(target, cls, 128);
    bool terminal = cls.ToString() == "ConsoleWindowClass" || cls.ToString().StartsWith("CASCADIA");
    t = t.Replace("\r\n", "\n").Replace('\r', '\n').Replace('\t', ' ');
    if (terminal) t = t.Replace('\n', ' ');
    for (int n = 0; n < 40 && (((int)GetAsyncKeyState(0x11) | (int)GetAsyncKeyState(0x12) | GetAsyncKeyState(0x5B)) & 0x8000) != 0; n++) Thread.Sleep(50);
    List<INPUT> q = new List<INPUT>(); int sent = 0;
    for (int i = 0; i < t.Length; i++) {
      char c = t[i];
      if (c == '\n') { q.Add(Key(0x10, 0x2A, 0)); q.Add(Key(0x0D, 0x1C, 0)); q.Add(Key(0x0D, 0x1C, 2)); q.Add(Key(0x10, 0x2A, 2)); }
      else if (c >= ' ') { q.Add(Key(0, c, 4)); q.Add(Key(0, c, 6)); }
      if (q.Count >= 60 && !char.IsHighSurrogate(c) || i == t.Length - 1) {
        if (GetForegroundWindow() != target) break; // the user moved to another window: stop, the rest is still in the menu
        if (q.Count > 0 && SendInput((uint)q.Count, q.ToArray(), Marshal.SizeOf(typeof(INPUT))) == 0) throw new Exception("This window does not accept typed text");
        sent = i + 1; q.Clear(); Thread.Sleep(12);
      }
    }
    return ",\"done\":" + (sent == t.Length ? "true" : "false");
  }

  static string Foreground() {
    IntPtr h = GetForegroundWindow();
    StringBuilder t = new StringBuilder(512);
    GetWindowText(h, t, 512);
    uint pid; GetWindowThreadProcessId(h, out pid);
    string name = "";
    try { using (Process p = Process.GetProcessById((int)pid)) name = p.ProcessName; } catch { }
    LASTINPUTINFO li = new LASTINPUTINFO(); li.cbSize = (uint)Marshal.SizeOf(li);
    GetLastInputInfo(ref li);
    uint idle = unchecked((uint)Environment.TickCount - li.dwTime);
    return ",\"title\":" + Q(t.ToString()) + ",\"app\":" + Q(name) + ",\"h\":" + h.ToInt64() + ",\"idle\":" + idle;
  }

  // Several files at once: pastes into chat boxes, mail and Explorer.
  static void SetFiles(string[] a) {
    StringCollection c = new StringCollection();
    for (int i = 2; i < a.Length; i++) if (a[i].Length > 0) c.Add(a[i]);
    WinForms.DataObject d = new WinForms.DataObject();
    d.SetFileDropList(c);
    d.SetData("Preferred DropEffect", new MemoryStream(new byte[] { 1, 0, 0, 0 }));
    WinForms.Clipboard.SetDataObject(d, true, 8, 60);
  }

  static Bitmap Grab(Rectangle r) {
    Bitmap b = new Bitmap(r.Width, r.Height, PixelFormat.Format24bppRgb);
    using (Graphics g = Graphics.FromImage(b)) g.CopyFromScreen(r.Location, Point.Empty, r.Size, CopyPixelOperation.SourceCopy);
    return b;
  }
  // A small version of a picture for the Clipboard panel
  static void Thumb(string from, string to, int high) {
    using (FileStream s = File.OpenRead(from)) using (Image im = Image.FromStream(s, false, false)) {
      double k = Math.Min(1, (double)high / im.Height); int w = Math.Max(1, (int)Math.Round(im.Width * k)), h = Math.Max(1, (int)Math.Round(im.Height * k));
      using (Bitmap b = new Bitmap(w, h, PixelFormat.Format32bppArgb)) {
        using (Graphics g = Graphics.FromImage(b)) { g.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.HighQualityBicubic; g.PixelOffsetMode = System.Drawing.Drawing2D.PixelOffsetMode.HighQuality; g.DrawImage(im, new Rectangle(0, 0, w, h)); }
        b.Save(to + ".tmp", ImageFormat.Png);
      }
    }
    if (File.Exists(to)) File.Delete(to); File.Move(to + ".tmp", to);
  }
  static void Shot(Rectangle r, string path) {
    if (r.Width < 1 || r.Height < 1) throw new Exception("empty area");
    using (Bitmap b = Grab(r)) b.Save(path, path.EndsWith(".bmp") ? ImageFormat.Bmp : ImageFormat.Png); // bmp needs no packing: quick for a whole screen
  }

  static void Cut(Frame f, Rectangle r, string path) {
    r.Offset(-f.At.X, -f.At.Y); r.Intersect(new Rectangle(0, 0, f.W, f.H));
    if (r.Width < 1 || r.Height < 1) throw new Exception("empty area");
    using (Bitmap b = new Bitmap(r.Width, r.Height, PixelFormat.Format24bppRgb)) {
      BitmapData d = b.LockBits(new Rectangle(0, 0, r.Width, r.Height), ImageLockMode.WriteOnly, PixelFormat.Format24bppRgb);
      for (int y = 0; y < r.Height; y++) Marshal.Copy(f.Px, (r.Y + y) * f.Stride + r.X * 3, new IntPtr(d.Scan0.ToInt64() + (long)y * d.Stride), r.Width * 3);
      b.UnlockBits(d); b.Save(path, ImageFormat.Png);
    }
  }

  static List<Win> Windows(uint skipPid, Rectangle area) {
    List<Win> list = new List<Win>();
    EnumWindows(delegate(IntPtr h, IntPtr p) {
      if (!IsWindowVisible(h) || IsIconic(h)) return true;
      uint pid; GetWindowThreadProcessId(h, out pid);
      if (pid == skipPid) return true;
      int cloaked; if (DwmGetWindowAttribute(h, 14, out cloaked, 4) == 0 && cloaked != 0) return true;
      if ((GetWindowLong(h, -20) & 0x20) != 0) return true; // click-through overlays
      StringBuilder cls = new StringBuilder(128); GetClassName(h, cls, 128);
      string c = cls.ToString();
      if (c == "Progman" || c == "WorkerW" || c == "Shell_TrayWnd" || c == "Shell_SecondaryTrayWnd") return true;
      RECT r; if (DwmGetWindowAttribute(h, 9, out r, 16) != 0) GetWindowRect(h, out r);
      Rectangle q = Rectangle.Intersect(Rectangle.FromLTRB(r.L, r.T, r.R, r.B), area);
      if (q.Width > 60 && q.Height > 60) { Win w = new Win(); w.H = h; w.R = q; list.Add(w); }
      return true;
    }, IntPtr.Zero);
    return list;
  }

  static string Scan(Rectangle area, uint skipPid, Frame look) {
    List<Win> wins = Windows(skipPid, area);
    List<Rectangle> found = new List<Rectangle>();
    // Only ask windows that are really showing: skip any window fully covered by one above it.
    List<Win> showing = new List<Win>();
    foreach (Win w in wins) {
      bool covered = false;
      foreach (Win s in showing) if (s.R.Contains(w.R)) { covered = true; break; }
      if (!covered) showing.Add(w);
      if (showing.Count >= 6) break;
    }
    List<Rectangle>[] parts = new List<Rectangle>[showing.Count];
    Thread[] th = new Thread[showing.Count];
    for (int i = 0; i < showing.Count; i++) {
      int k = i; parts[k] = new List<Rectangle>();
      th[k] = new Thread(delegate() { try { Ask(showing[k], parts[k]); } catch { } });
      th[k].IsBackground = true; th[k].SetApartmentState(ApartmentState.MTA); th[k].Start();
    }
    DateTime end = DateTime.UtcNow.AddMilliseconds(2500);
    for (int i = 0; i < showing.Count; i++) {
      int left = (int)Math.Max(1, (end - DateTime.UtcNow).TotalMilliseconds);
      if (!th[i].Join(left)) continue; // an app that does not answer is left to the picture search below
      foreach (Rectangle r in parts[i]) {
        Point m = new Point(r.X + r.Width / 2, r.Y + r.Height / 2);
        bool hidden = false;
        for (int j = 0; j < i; j++) if (showing[j].R.Contains(m)) { hidden = true; break; }
        if (!hidden && !Near(found, r)) found.Add(r);
      }
    }
    int named = found.Count;
    List<Rectangle> glow = new List<Rectangle>(), video = new List<Rectangle>();
    for (int i = 0; i < showing.Count; i++) if (!th[i].IsAlive) { glow.AddRange(showing[i].Glow); video.AddRange(showing[i].Video); }
    if (look == null) look = Held;
    if (look == null || look.W != area.Width || look.H != area.Height || look.At != area.Location) look = Freeze(area);
    for (int i = 0; i < showing.Count; i++) if (!th[i].IsAlive) foreach (KeyValuePair<Rectangle, Rectangle> k in showing[i].Boxed) {
      int at = found.IndexOf(k.Key); if (at < 0) continue;
      Rectangle fit = Fit(look, k.Key, k.Value); if (fit == k.Key) continue;
      found.RemoveAt(at); if (Near(found, fit) || fit.Width < 60 || fit.Height < 60) named--; else found.Insert(at, fit);
    }
    {
      for (int i = 0; i < glow.Count; i++) { Rectangle q = glow[i]; q.Offset(-area.X, -area.Y); glow[i] = q; }
      for (int i = 0; i < video.Count; i++) { Rectangle q = video[i]; q.Offset(-area.X, -area.Y); video[i] = q; }
      List<Rectangle> panes = new List<Rectangle>(); foreach (Win w in showing) { Rectangle q = w.R; q.Offset(-area.X, -area.Y); panes.Add(q); }
      List<Rectangle> seen = Look(look, glow, video, panes);
      for (int i = 0; i < seen.Count; i++) { Rectangle q = seen[i]; q.Offset(area.Location); seen[i] = q; }
      // A gallery that calls itself one picture: when two or more pictures fill it, use those instead.
      for (int i = named - 1; i >= 0; i--) {
        List<Rectangle> kids = new List<Rectangle>();
        for (int j = 0; j < named; j++) if (j != i) Kid(found[i], found[j], kids);
        foreach (Rectangle q in seen) Kid(found[i], q, kids);
        double sum = 0; foreach (Rectangle q in kids) sum += (double)q.Width * q.Height;
        if (kids.Count > 1 && sum > 0.6 * found[i].Width * found[i].Height) { found.RemoveAt(i); named--; }
      }
      foreach (Rectangle r in seen) {
        bool dup = false;
        for (int i = 0; i < named && !dup; i++) {
          Rectangle x = Rectangle.Intersect(found[i], r);
          double ov = (double)x.Width * x.Height;
          if (ov > 0.5 * Math.Min((double)r.Width * r.Height, (double)found[i].Width * found[i].Height)) dup = true;
        }
        if (!dup) found.Add(r);
      }
    }
    StringBuilder sb = new StringBuilder(",\"rects\":[");
    for (int i = 0; i < found.Count; i++) {
      if (i > 0) sb.Append(',');
      sb.AppendFormat("[{0},{1},{2},{3}]", found[i].X, found[i].Y, found[i].Width, found[i].Height);
    }
    return sb.Append("],\"named\":" + named).ToString();
  }

  static void Kid(Rectangle box, Rectangle r, List<Rectangle> kids) {
    Rectangle x = Rectangle.Intersect(box, r); double a = (double)r.Width * r.Height;
    if ((double)x.Width * x.Height < 0.95 * a || a > 0.8 * box.Width * box.Height) return;
    foreach (Rectangle k in kids) if (Rectangle.Intersect(k, r).Width > 4 && Rectangle.Intersect(k, r).Height > 4) return;
    kids.Add(r);
  }
  // Marks long straight runs of the page's own background colour: the gaps between pictures, even thin ones.
  static bool[] Walls(byte[] px, int stride, int W, int H) {
    Dictionary<int, int> count = new Dictionary<int, int>();
    for (int y = 1; y < H; y += 5) for (int x = 1, o = y * stride + 3; x < W; x += 5, o += 15) {
      if (px[o] != px[o - 3] || px[o + 1] != px[o - 2] || px[o + 2] != px[o - 1] || px[o] != px[o - stride] || px[o + 1] != px[o + 1 - stride] || px[o + 2] != px[o + 2 - stride]) continue;
      int c = px[o] | px[o + 1] << 8 | px[o + 2] << 16, n; count.TryGetValue(c, out n); count[c] = n + 1;
    }
    bool[] wall = new bool[W * H];
    for (int pass = 0; pass < 4 && count.Count > 0; pass++) {
      int best = 0, top = -1; foreach (KeyValuePair<int, int> k in count) if (k.Value > top) { top = k.Value; best = k.Key; }
      count.Remove(best); if (top < (pass < 2 ? 80 : 600)) break; // the third and fourth colour must cover a good part of the screen
      int b = best & 255, g = best >> 8 & 255, r = best >> 16;
      bool[] same = new bool[W * H];
      for (int y = 0; y < H; y++) for (int x = 0, o = y * stride; x < W; x++, o += 3)
        same[y * W + x] = Math.Abs(px[o] - b) <= 2 && Math.Abs(px[o + 1] - g) <= 2 && Math.Abs(px[o + 2] - r) <= 2;
      for (int y = 0; y < H; y++) for (int x = 0, s = 0; x <= W; x++)
        if (x == W || !same[y * W + x]) { if (x - s >= 48) for (int k = s; k < x; k++) wall[y * W + k] = true; s = x + 1; }
      for (int x = 0; x < W; x++) for (int y = 0, s = 0; y <= H; y++)
        if (y == H || !same[y * W + x]) { if (y - s >= 48) for (int k = s; k < y; k++) wall[k * W + x] = true; s = y + 1; }
    }
    return wall;
  }
  static bool Edge(bool[] wall, int W, int x, int y, int n, bool row) {
    int c = 0; for (int i = 0; i < n; i++) if (wall[row ? y * W + x + i : (y + i) * W + x]) c++;
    return c * 2 >= n;
  }

  static readonly Dictionary<string, DateTime> NoVideo = new Dictionary<string, DateTime>();
  static readonly HashSet<IntPtr> Asked = new HashSet<IntPtr>();
  static bool Near(List<Rectangle> l, Rectangle r) {
    foreach (Rectangle o in l)
      if (Math.Abs(o.X - r.X) < 4 && Math.Abs(o.Y - r.Y) < 4 && Math.Abs(o.Right - r.Right) < 4 && Math.Abs(o.Bottom - r.Bottom) < 4) return true;
    return false;
  }

  // Ask the app itself where its images are, through Windows accessibility.
  static void Ask(Win w, List<Rectangle> into) {
    AutomationElement root = AutomationElement.FromHandle(w.H);
    StringBuilder cls = new StringBuilder(128); GetClassName(w.H, cls, 128);
    bool browser = cls.ToString().StartsWith("Chrome_WidgetWin") || cls.ToString() == "MozillaWindowClass";
    CacheRequest cr = new CacheRequest();
    cr.Add(AutomationElement.BoundingRectangleProperty);
    cr.Add(AutomationElement.IsOffscreenProperty);
    cr.AutomationElementMode = browser ? AutomationElementMode.Full : AutomationElementMode.None;
    AutomationElementCollection all = null;
    for (int go = 0; go < (browser ? 4 : 1); go++) {
      if (go > 0) Thread.Sleep(350);
      using (cr.Activate())
        all = root.FindAll(TreeScope.Descendants, new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Image));
      if (all.Count > 0 || Asked.Contains(w.H)) break;
    }
    lock (Asked) Asked.Add(w.H);
    if (browser) { // looking for players takes time, so a page that has none is asked again only now and then
      StringBuilder name = new StringBuilder(256); GetWindowText(w.H, name, 256); string page = w.H + "|" + name; DateTime seen; bool skip;
      lock (Asked) skip = NoVideo.TryGetValue(page, out seen) && (DateTime.UtcNow - seen).TotalSeconds < 6;
      if (!skip) { try { Players(root, cr, w); } catch { } lock (Asked) { if (NoVideo.Count > 200) NoVideo.Clear(); if (w.Video.Count == 0) NoVideo[page] = DateTime.UtcNow; else NoVideo.Remove(page); } }
    }
    foreach (AutomationElement e in all) {
      if (e.Cached.IsOffscreen) continue;
      System.Windows.Rect b = e.Cached.BoundingRectangle;
      if (b.IsEmpty || double.IsInfinity(b.Width)) continue;
      Rectangle r = Rectangle.Intersect(Rectangle.FromLTRB((int)Math.Round(b.Left), (int)Math.Round(b.Top), (int)Math.Round(b.Right), (int)Math.Round(b.Bottom)), w.R);
      if (r.Width < 60 || r.Height < 60) continue;
      // The blurred light some sites paint behind a video, or a backdrop that runs off the window on two sides
      bool back = b.Left < w.R.Left - 40 && b.Top < w.R.Top - 40;
      foreach (Rectangle v in w.Video) if (r.Width * (double)r.Height > 1.08 * v.Width * v.Height && Rectangle.Intersect(r, v) == v) back = true;
      if (back) { w.Glow.Add(r); continue; }
      into.Add(r);
      if (browser && w.Boxed.Count < 60) Boxes(e, r, w);
    }
    foreach (Rectangle v in w.Video) if (!Near(into, v)) into.Add(v);
  }
  static Rectangle Whole(System.Windows.Rect b) { return Rectangle.FromLTRB((int)Math.Round(b.Left), (int)Math.Round(b.Top), (int)Math.Round(b.Right), (int)Math.Round(b.Bottom)); }
  // Sites often zoom or crop a photo inside a smaller box. The browser reports the whole photo, so look for the box around it.
  static void Boxes(AutomationElement e, Rectangle r, Win w) {
    try {
      CacheRequest c = new CacheRequest(); c.Add(AutomationElement.BoundingRectangleProperty); c.TreeFilter = Automation.RawViewCondition;
      Rectangle box = r; AutomationElement p = e;
      for (int up = 0; up < 5; up++) {
        p = TreeWalker.RawViewWalker.GetParent(p, c); if (p == null) break;
        System.Windows.Rect b = p.Cached.BoundingRectangle; if (b.IsEmpty || double.IsInfinity(b.Width)) break;
        Rectangle x = Rectangle.Intersect(box, Whole(b));
        if (x.Width < 40 || x.Height < 40 || x.Width * (double)x.Height < 0.12 * r.Width * r.Height) continue; // a box that does not hold the photo at all
        box = x;
      }
      if (box != r) w.Boxed.Add(new KeyValuePair<Rectangle, Rectangle>(r, box));
    } catch { }
  }
  // Only cut a side where the picture really stops at the box: the pixels jump there, or it is plain page outside.
  static Rectangle Fit(Frame f, Rectangle r, Rectangle box) {
    int l = r.Left, t = r.Top, ri = r.Right, b = r.Bottom;
    if (box.Left > l + 1 && Stops(f, box.Left, -1, box.Top, box.Bottom, false)) l = box.Left;
    if (box.Right < ri - 1 && Stops(f, box.Right - 1, 1, box.Top, box.Bottom, false)) ri = box.Right;
    if (box.Top > t + 1 && Stops(f, box.Top, -1, box.Left, box.Right, true)) t = box.Top;
    if (box.Bottom < b - 1 && Stops(f, box.Bottom - 1, 1, box.Left, box.Right, true)) b = box.Bottom;
    return Rectangle.FromLTRB(l, t, ri, b);
  }
  static bool Stops(Frame f, int edge, int dir, int from, int to, bool row) {
    int ox = f.At.X, oy = f.At.Y; long jump = 0, usual = 0; int n = 0, flat = 0, first = -1, max = row ? f.H + oy : f.W + ox, min = row ? oy : ox;
    int a = edge - dir * 4, b = edge - dir * 2, c = edge + dir * 2; if (Math.Min(a, c) < min || Math.Max(a, c) >= max) return true;
    for (int i = from + 4; i < to - 4; i += 2) {
      int A = Px(f, row ? i : a, row ? a : i), B = Px(f, row ? i : b, row ? b : i), C = Px(f, row ? i : c, row ? c : i); if (A < 0 || B < 0 || C < 0) continue;
      usual += Gap(A, B); jump += Gap(B, C); n++; if (first < 0) first = C; if (Gap(first, C) < 8) flat++;
    }
    return n == 0 || flat > 0.9 * n || jump > 2 * usual + 14L * n;
  }
  static int Px(Frame f, int x, int y) { x -= f.At.X; y -= f.At.Y; if (x < 0 || y < 0 || x >= f.W || y >= f.H) return -1; int o = y * f.Stride + x * 3; return f.Px[o] | f.Px[o + 1] << 8 | f.Px[o + 2] << 16; }
  static int Gap(int a, int b) { return Math.Abs((a & 255) - (b & 255)) + Math.Abs((a >> 8 & 255) - (b >> 8 & 255)) + Math.Abs((a >> 16) - (b >> 16)); }

  // Video players, by the names that common players give themselves
  static void Players(AutomationElement root, CacheRequest cr, Win w) {
    CacheRequest c2 = cr.Clone(); c2.Add(AutomationElement.ClassNameProperty); AutomationElementCollection g;
    using (c2.Activate()) g = root.FindAll(TreeScope.Descendants, new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Group));
    foreach (AutomationElement e in g) {
      if (e.Cached.IsOffscreen) continue; bool yes = false;
      foreach (string s in e.Cached.ClassName.Split(' ')) if (s == "video-stream" || s == "html5-main-video" || s == "vjs-tech" || s == "video-js" || s == "jw-video" || s == "plyr__video-wrapper") yes = true;
      System.Windows.Rect b = e.Cached.BoundingRectangle; if (!yes || b.IsEmpty || double.IsInfinity(b.Width)) continue;
      Rectangle r = Rectangle.Intersect(Rectangle.FromLTRB((int)Math.Round(b.Left), (int)Math.Round(b.Top), (int)Math.Round(b.Right), (int)Math.Round(b.Bottom)), w.R);
      if (r.Width >= 100 && r.Height >= 60 && !Near(w.Video, r)) w.Video.Add(r);
    }
  }

  // On a soft glow the gaps between pictures are not one flat colour, but along a whole row or column of a gap the colour never jumps.
  static bool Calm(byte[] px, int stride, Rectangle r, int at, bool row) {
    int o = row ? at * stride + r.Left * 3 : r.Top * stride + at * 3, st = row ? 3 : stride, n = row ? r.Width : r.Height;
    for (int i = 3; i < n; i += 1) { int a = o + i * st, b = a - 3 * st; if (Math.Abs(px[a] - px[b]) + Math.Abs(px[a + 1] - px[b + 1]) + Math.Abs(px[a + 2] - px[b + 2]) > 18) return false; }
    return true;
  }
  static void Cut(byte[] px, int stride, Rectangle r, bool row, int depth, List<Rectangle> into) {
    int from = row ? r.Top : r.Left, to = row ? r.Bottom : r.Right, s = from, calm = 0; List<Rectangle> part = new List<Rectangle>(); bool any = false;
    for (int i = from; i <= to; i++) {
      bool c = i == to || Calm(px, stride, r, i, row);
      if (c) calm++;
      if (c && (calm == 3 || i == to)) { int e = i - calm + 1; if (e - s >= 60) part.Add(row ? Rectangle.FromLTRB(r.Left, s, r.Right, e) : Rectangle.FromLTRB(s, r.Top, e, r.Bottom)); any = any || s > from || e < to; s = to; }
      if (!c) { if (calm >= 3 || s == to) s = i; calm = 0; }
    }
    foreach (Rectangle q in part) if (depth > 5 || (!any && depth > 0)) into.Add(q); else Cut(px, stride, q, !row, depth + 1, into);
  }

  // Look for solid blocks of picture. Page backgrounds are perfectly flat; photos almost never are.
  static List<Rectangle> Look(Frame look, List<Rectangle> glow, List<Rectangle> video, List<Rectangle> panes) {
    const int C = 8;
    int W = look.W, H = look.H, gw = W / C, gh = H / C;
    int stride = look.Stride; byte[] px = look.Px;
    bool[] wall = Walls(px, stride, W, H);
    bool[] busy = new bool[gw * gh]; int[] rich = new int[gw * gh];
    int[] mark = new int[256], val = new int[256]; int gen = 0; // counts the colours in a cell without allocating
    for (int gy = 0; gy < gh; gy++) for (int gx = 0; gx < gw; gx++) {
      int lo = 765, hi = 0, gap = 0, kinds = 0; gen++;
      for (int y = 0; y < C; y++) {
        int o = (gy * C + y) * stride + gx * C * 3;
        for (int x = 0; x < C; x++, o += 3) {
          int s = px[o] + px[o + 1] + px[o + 2];
          if (wall[(gy * C + y) * W + gx * C + x]) gap++;
          if (s < lo) lo = s; if (s > hi) hi = s;
          int c = px[o] | px[o + 1] << 8 | px[o + 2] << 16, q = (c ^ c >> 7 ^ c >> 15) & 255;
          while (mark[q] == gen && val[q] != c) q = (q + 1) & 255;
          if (mark[q] != gen) { mark[q] = gen; val[q] = c; kinds++; }
        }
      }
      int need = 2; Point mid = new Point(gx * C + C / 2, gy * C + C / 2);
      foreach (Rectangle q in glow) if (q.Contains(mid)) need = 14; // a soft glow is not a picture
      foreach (Rectangle q in video) if (q.Contains(mid)) need = 9999; // the player is already known
      busy[gy * gw + gx] = hi - lo > need && gap < 14; rich[gy * gw + gx] = kinds;
    }
    // A picture never runs across the edge of a window
    for (int i = 0; i < panes.Count; i++) {
      Rectangle p = panes[i];
      for (int side = 0; side < 4; side++) {
        bool row = side < 2; int at = side == 0 ? p.Top : side == 1 ? p.Bottom - 1 : side == 2 ? p.Left : p.Right - 1;
        if (at < 2 || at > (row ? H : W) - 3) continue;
        for (int k = (row ? p.Left : p.Top) / C; k <= ((row ? p.Right : p.Bottom) - 1) / C; k++) {
          int x = row ? k : at / C, y = row ? at / C : k; if (x < 0 || y < 0 || x >= gw || y >= gh) continue;
          bool under = false; for (int j = 0; j < i && !under; j++) under = panes[j].Contains(x * C + C / 2, y * C + C / 2);
          if (!under) busy[y * gw + x] = false;
        }
      }
    }
    List<Rectangle> res = new List<Rectangle>();
    bool[] done = new bool[gw * gh]; Stack<int> st = new Stack<int>();
    for (int i = 0; i < busy.Length; i++) {
      if (!busy[i] || done[i]) continue;
      int x0 = gw, x1 = 0, y0 = gh, y1 = 0, n = 0; long colours = 0;
      st.Push(i); done[i] = true;
      while (st.Count > 0) {
        int c = st.Pop(), x = c % gw, y = c / gw; n++; colours += rich[c];
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        if (x > 0 && busy[c - 1] && !done[c - 1]) { done[c - 1] = true; st.Push(c - 1); }
        if (x < gw - 1 && busy[c + 1] && !done[c + 1]) { done[c + 1] = true; st.Push(c + 1); }
        if (y > 0 && busy[c - gw] && !done[c - gw]) { done[c - gw] = true; st.Push(c - gw); }
        if (y < gh - 1 && busy[c + gw] && !done[c + gw]) { done[c + gw] = true; st.Push(c + gw); }
      }
      int bw = x1 - x0 + 1, bh = y1 - y0 + 1;
      bool lit = false; Point heart = new Point((x0 + x1 + 1) * C / 2, (y0 + y1 + 1) * C / 2); foreach (Rectangle q in glow) if (q.Contains(heart)) lit = true;
      if (lit && bw >= 8 && bh >= 8) {
        int L = Math.Max(0, x0 * C - 8), T = Math.Max(0, y0 * C - 8); List<Rectangle> bits = new List<Rectangle>();
        Rectangle part = Rectangle.FromLTRB(L, T, Math.Min(W, (x1 + 1) * C + 8), Math.Min(H, (y1 + 1) * C + 8));
        foreach (Rectangle p in panes) if (p.Contains(heart)) { part.Intersect(Rectangle.Inflate(p, -1, -1)); break; }
        Cut(px, stride, part, true, 0, bits);
        foreach (Rectangle q in bits) {
          int full = 0, cells = 0; long rc = 0;
          for (int y = q.Top / C + 1; y < q.Bottom / C; y++) for (int x = q.Left / C + 1; x < q.Right / C; x++) { cells++; if (busy[y * gw + x]) full++; rc += rich[y * gw + x]; }
          if (q.Width >= 70 && q.Height >= 60 && cells > 0 && full > 0.3 * cells && rc > 8L * cells) res.Add(q);
        }
        continue;
      }
      if (bw < 9 || bh < 9 || n < 0.65 * bw * bh || colours < 9L * n) continue;
      Rectangle r = new Rectangle(x0 * C, y0 * C, bw * C, bh * C);
      // Cells that touch a gap were left out; take back the picture's last few pixels on each side.
      for (int k = 0; k < C + 2 && r.Y > 0 && !Edge(wall, W, r.X, r.Y - 1, r.Width, true); k++) { r.Y--; r.Height++; }
      for (int k = 0; k < C + 2 && r.Bottom < H && !Edge(wall, W, r.X, r.Bottom, r.Width, true); k++) r.Height++;
      for (int k = 0; k < C + 2 && r.X > 0 && !Edge(wall, W, r.X - 1, r.Y, r.Height, false); k++) { r.X--; r.Width++; }
      for (int k = 0; k < C + 2 && r.Right < W && !Edge(wall, W, r.Right, r.Y, r.Height, false); k++) r.Width++;
      Split(px, stride, r, res, 0);
      if (res.Count >= 60) break;
    }
    return res;
  }
  // Trim plain edges, then cut wherever a plain strip runs right across (the gap between two photos).
  static void Split(byte[] px, int stride, Rectangle r, List<Rectangle> res, int depth) {
    while (r.Height > 40 && Flat(px, stride, r.X, r.Y, r.Width, true)) { r.Y++; r.Height--; }
    while (r.Height > 40 && Flat(px, stride, r.X, r.Bottom - 1, r.Width, true)) r.Height--;
    while (r.Width > 40 && Flat(px, stride, r.X, r.Y, r.Height, false)) { r.X++; r.Width--; }
    while (r.Width > 40 && Flat(px, stride, r.Right - 1, r.Y, r.Height, false)) r.Width--;
    if (r.Width < 64 || r.Height < 64) return;
    if (depth < 8) {
      for (int x = r.X + 40; x < r.Right - 40; x++)
        if (Flat(px, stride, x, r.Y, r.Height, false) && Flat(px, stride, x + 1, r.Y, r.Height, false)) {
          Split(px, stride, new Rectangle(r.X, r.Y, x - r.X, r.Height), res, depth + 1);
          Split(px, stride, new Rectangle(x, r.Y, r.Right - x, r.Height), res, depth + 1); return;
        }
      for (int y = r.Y + 40; y < r.Bottom - 40; y++)
        if (Flat(px, stride, r.X, y, r.Width, true) && Flat(px, stride, r.X, y + 1, r.Width, true)) {
          Split(px, stride, new Rectangle(r.X, r.Y, r.Width, y - r.Y), res, depth + 1);
          Split(px, stride, new Rectangle(r.X, y, r.Width, r.Bottom - y), res, depth + 1); return;
        }
    }
    res.Add(r);
  }
  static bool Flat(byte[] px, int stride, int x, int y, int n, bool row) {
    int o = y * stride + x * 3, step = row ? 3 : stride, f = o;
    for (int i = 0; i < n; i++, o += step)
      if (Math.Abs(px[o] - px[f]) > 2 || Math.Abs(px[o + 1] - px[f + 1]) > 2 || Math.Abs(px[o + 2] - px[f + 2]) > 2) return false;
    return true;
  }

  static string Q(string s) {
    StringBuilder b = new StringBuilder("\"");
    foreach (char c in s) {
      if (c == '"' || c == '\\') b.Append('\\').Append(c);
      else if (c < 32 || c == 0x2028 || c == 0x2029 || char.IsSurrogate(c)) b.AppendFormat("\\u{0:x4}", (int)c);
      else b.Append(c);
    }
    return b.Append('"').ToString();
  }
}
