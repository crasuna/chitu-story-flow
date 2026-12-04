using System;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

// Test the compiled game window in an isolated profile, using WebView2's in-process test API.
internal static class HostProbe
{
    private delegate bool WindowCallback(IntPtr window, IntPtr data);
    [DllImport("kernel32.dll")] private static extern uint GetCurrentThreadId();
    [DllImport("user32.dll")] private static extern bool EnumThreadWindows(uint thread, WindowCallback visit, IntPtr data);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern IntPtr FindWindowEx(IntPtr parent, IntPtr after, string className, string title);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern int GetWindowText(IntPtr window, StringBuilder text, int count);
    [DllImport("user32.dll")] private static extern bool PostMessage(IntPtr window, int msg, IntPtr wParam, IntPtr lParam);

    [STAThread]
    private static int Main(string[] args)
    {
        Console.OutputEncoding = new UTF8Encoding(false);
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        var exe = Assembly.LoadFrom(args[0]);
        exe.GetType("Program", true).GetMethod("CheckPackage", BindingFlags.NonPublic | BindingFlags.Static)
            .Invoke(null, new object[] { Path.GetDirectoryName(args[0]) });
        var form = (Form)Activator.CreateInstance(exe.GetType("GameWindow", true), true);
        form.ShowInTaskbar = false;
        form.Opacity = 0;
        int status = 1;
        bool expectWarning = false, sawWarning = false;
        var closeDialog = new Timer { Interval = 50 };
        var closing = new System.Diagnostics.Stopwatch();
        closeDialog.Tick += (s, e) =>
        {
            if (closing.Elapsed.TotalSeconds > 30)
            {
                Console.Error.WriteLine("游戏窗口未在关窗检查后退出");
                Environment.Exit(1);
            }
            EnumThreadWindows(GetCurrentThreadId(), (popup, unused) =>
            {
                var label = IntPtr.Zero;
                var text = new StringBuilder(512);
                while ((label = FindWindowEx(popup, label, "Static", null)) != IntPtr.Zero)
                {
                    GetWindowText(label, text, text.Capacity);
                    if (!text.ToString().StartsWith("还未能确认最新进度已保存")) continue;
                    sawWarning = true;
                    PostMessage(popup, 0x111, (IntPtr)6, IntPtr.Zero); // Yes in the game's save warning.
                    return false;
                }
                return true;
            }, IntPtr.Zero);
        };
        form.Shown += async (sender, ev) =>
        {
            try
            {
                var view = (WebView2)form.Controls[0];
                var deadline = DateTime.UtcNow.AddSeconds(35);
                while (view.CoreWebView2 == null ||
                       await view.ExecuteScriptAsync("location.pathname === '/engine.html' && document.readyState === 'complete'") != "true")
                {
                    if (DateTime.UtcNow > deadline) throw new TimeoutException("等候原版页面超时。");
                    await Task.Delay(150);
                }
                string setup = Environment.GetEnvironmentVariable("CHITU_QA_BEFORE_LOAD");
                if (!String.IsNullOrEmpty(setup))
                {
                    await view.CoreWebView2.AddScriptToExecuteOnDocumentCreatedAsync(File.ReadAllText(setup, Encoding.UTF8));
                    var loaded = new TaskCompletionSource<bool>();
                    view.CoreWebView2.NavigationCompleted += (s, n) => loaded.TrySetResult(n.IsSuccess);
                    view.Reload();
                    if (await Task.WhenAny(loaded.Task, Task.Delay(35000)) != loaded.Task || !await loaded.Task)
                        throw new IOException("测试页面重新载入失败");
                }
                var response = new TaskCompletionSource<string>();
                string tag = Guid.NewGuid().ToString("N");
                view.CoreWebView2.WebMessageReceived += (s, msg) =>
                {
                    if (new Uri(msg.Source).Host != "chitu.local") return;
                    string data = msg.TryGetWebMessageAsString();
                    if (!data.StartsWith(tag)) return;
                    string payload = data.Substring(tag.Length);
                    if (payload.StartsWith("progress ")) Console.WriteLine(payload);
                    else response.TrySetResult(payload);
                };
                string code = File.ReadAllText(args[2], Encoding.UTF8) + "\n" + File.ReadAllText(args[1], Encoding.UTF8);
                string chapters = Environment.GetEnvironmentVariable("CHITU_QA_CHAPTERS") ?? "";
                if (!System.Text.RegularExpressions.Regex.IsMatch(chapters, @"^([0-7](,[0-7])*)?$"))
                    throw new ArgumentException("无效的测试章节。");
                await view.ExecuteScriptAsync("(async()=>{try{const qaChapters=[" + chapters +
                    "];const reportProgress=message=>chrome.webview.postMessage('" + tag + "progress '+message);const result=await(async()=>{" + code +
                    "\n})();chrome.webview.postMessage('" + tag + "'+JSON.stringify({ok:true,result}));}" +
                    "catch(e){chrome.webview.postMessage('" + tag + "'+JSON.stringify({ok:false,error:String(e),stack:e.stack}));}})()");
                if (await Task.WhenAny(response.Task, Task.Delay(TimeSpan.FromMinutes(45))) != response.Task)
                    throw new TimeoutException("游戏内验收脚本超时。");
                string report = await response.Task;
                Console.WriteLine(report);
                status = report.StartsWith("{\"ok\":true") ? 0 : 1;
                expectWarning = report.Contains("\"expectCloseWarning\":true");
                if (args.Length > 3)
                    using (var file = File.Create(args[3])) await view.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png, file);
            }
            catch (Exception ex) { Console.Error.WriteLine(ex); }
            finally { closing.Start(); closeDialog.Start(); form.BeginInvoke((Action)form.Close); }
        };
        Application.Run(form);
        closeDialog.Dispose();
        if (sawWarning != expectWarning) { Console.Error.WriteLine("关窗时的存档确认框与预期不符"); return 1; }
        if (sawWarning) Console.WriteLine("已确认实际游戏窗口报告保存失败，并选择退出。");
        return status;
    }
}
