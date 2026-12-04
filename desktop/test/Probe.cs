using System;
using System.IO;
using System.Reflection;
using System.Text;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

// Test the compiled game window in an isolated profile, using WebView2's in-process test API.
internal static class HostProbe
{
    [STAThread]
    private static int Main(string[] args)
    {
        Console.OutputEncoding = new UTF8Encoding(false);
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        var exe = Assembly.LoadFrom(args[0]);
        var form = (Form)Activator.CreateInstance(exe.GetType("GameWindow", true), true);
        form.ShowInTaskbar = false;
        form.Opacity = 0;
        int status = 1;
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
                if (args.Length > 3)
                    using (var file = File.Create(args[3])) await view.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png, file);
            }
            catch (Exception ex) { Console.Error.WriteLine(ex); }
            finally { form.Close(); }
        };
        Application.Run(form);
        return status;
    }
}
