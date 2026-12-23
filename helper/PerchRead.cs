// Reading for Perch: words in a picture (Windows' own text reader) and the text of the web page that is open.
using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Automation;
using System.Windows.Automation.Text;
using Windows.Globalization;
using Windows.Graphics.Imaging;
using Windows.Media.Ocr;
using Windows.Storage.Streams;

static class PerchRead {
  static T Wait<T>(Windows.Foundation.IAsyncOperation<T> op) {
    DateTime end = DateTime.UtcNow.AddSeconds(20);
    while (op.Status == Windows.Foundation.AsyncStatus.Started) { if (DateTime.UtcNow > end) throw new Exception("Reading the text took too long."); Thread.Sleep(5); }
    if (op.Status != Windows.Foundation.AsyncStatus.Completed) throw op.ErrorCode ?? new Exception("The text could not be read.");
    return op.GetResults();
  }
  // Every line with its place, so Perch can rebuild paragraphs and lists
  public static string Words(string path, Func<string, string> q) {
    OcrEngine eng = OcrEngine.TryCreateFromUserProfileLanguages();
    if (eng == null) throw new Exception("Windows has no text reader for your language. Add English under Windows Settings, Language.");
    byte[] raw = File.ReadAllBytes(path);
    InMemoryRandomAccessStream s = new InMemoryRandomAccessStream(); DataWriter w = new DataWriter(s);
    w.WriteBytes(raw); DataWriterStoreOperation st = w.StoreAsync(); while (st.Status == Windows.Foundation.AsyncStatus.Started) Thread.Sleep(2); w.DetachStream(); s.Seek(0);
    BitmapDecoder d = Wait(BitmapDecoder.CreateAsync(s));
    uint big = Math.Max(d.PixelWidth, d.PixelHeight); double k = Math.Min(2.0, (double)OcrEngine.MaxImageDimension / big); // small screen text reads better enlarged
    BitmapTransform t = new BitmapTransform(); t.ScaledWidth = (uint)Math.Max(1, d.PixelWidth * k); t.ScaledHeight = (uint)Math.Max(1, d.PixelHeight * k); t.InterpolationMode = BitmapInterpolationMode.Cubic;
    SoftwareBitmap b = Wait(d.GetSoftwareBitmapAsync(BitmapPixelFormat.Bgra8, BitmapAlphaMode.Premultiplied, t, ExifOrientationMode.IgnoreExifOrientation, ColorManagementMode.DoNotColorManage));
    OcrResult r = Wait(eng.RecognizeAsync(b)); StringBuilder o = new StringBuilder(",\"lines\":["); bool first = true;
    foreach (OcrLine l in r.Lines) {
      double x0 = 1e9, y0 = 1e9, x1 = 0, y1 = 0;
      foreach (OcrWord v in l.Words) { Windows.Foundation.Rect c = v.BoundingRect; x0 = Math.Min(x0, c.X); y0 = Math.Min(y0, c.Y); x1 = Math.Max(x1, c.X + c.Width); y1 = Math.Max(y1, c.Y + c.Height); }
      if (!first) o.Append(','); first = false;
      o.AppendFormat(System.Globalization.CultureInfo.InvariantCulture, "{{\"t\":{0},\"x\":{1:0.#},\"y\":{2:0.#},\"r\":{3:0.#},\"b\":{4:0.#}}}", q(l.Text), x0 / k, y0 / k, x1 / k, y1 / k);
    }
    b.Dispose(); s.Dispose(); return o.Append("]").ToString();
  }

  // Asks the browser for the text of the page in front, the way a screen reader does. Nothing is clicked or loaded.
  public static string Page(IntPtr h, Func<string, string> q) {
    string res = null; Exception bad = null;
    Thread t = new Thread(delegate() { try { res = Look(h, q); } catch (Exception e) { bad = e; } });
    t.IsBackground = true; t.SetApartmentState(ApartmentState.MTA); t.Start();
    if (!t.Join(12000)) throw new Exception("The browser did not answer. Try again.");
    if (bad != null) throw bad; return res;
  }
  static string Look(IntPtr h, Func<string, string> q) {
    AutomationElement root = AutomationElement.FromHandle(h); string text = "", url = "", title = "";
    for (int go = 0; go < 8; go++) { // a browser builds this view only once somebody asks
      double most = 0; AutomationElement best = null; string bu = "";
      foreach (AutomationElement e in root.FindAll(TreeScope.Descendants, new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Document))) {
        object v; string u = ""; if (e.TryGetCurrentPattern(ValuePattern.Pattern, out v)) u = ((ValuePattern)v).Current.Value ?? "";
        System.Windows.Rect r = e.Current.BoundingRectangle; double a = r.IsEmpty || e.Current.IsOffscreen ? 0 : r.Width * r.Height;
        if (a > most) { most = a; best = e; bu = u; }
      }
      if (best != null) {
        object p; url = bu; title = best.Current.Name;
        if (best.TryGetCurrentPattern(TextPattern.Pattern, out p)) text = ((TextPattern)p).DocumentRange.GetText(300000) ?? "";
        if (text.Trim().Length > 200) break;
      }
      Thread.Sleep(350);
    }
    return ",\"url\":" + q(url) + ",\"title\":" + q(title) + ",\"text\":" + q(text);
  }
}
