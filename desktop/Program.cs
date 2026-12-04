using System;
using System.Drawing;
using System.Diagnostics;
using System.IO;
using System.Runtime.CompilerServices;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

internal static class Program
{
    internal const string WindowTitle = "潜伏之赤途 · 全剧情版";

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern IntPtr FindWindow(string className, string title);
    [DllImport("user32.dll")] private static extern bool IsIconic(IntPtr window);
    [DllImport("user32.dll")] private static extern bool ShowWindowAsync(IntPtr window, int command);
    [DllImport("user32.dll")] private static extern bool SetForegroundWindow(IntPtr window);

    [STAThread]
    private static void Main()
    {
        bool first;
        // Two independent journals opened on one profile could overwrite each other's progress.
        using (var instance = new Mutex(true, @"Local\ChituStoryFlowFull", out first))
        {
            if (!first)
            {
                var window = FindWindow(null, WindowTitle);
                if (IsIconic(window)) ShowWindowAsync(window, 9);
                SetForegroundWindow(window);
                return;
            }
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            try
            {
                CheckPackage(AppDomain.CurrentDomain.BaseDirectory);
                RunGame();
            }
            catch (Exception ex)
            {
                MessageBox.Show("启动失败。\n\n" + ex.Message, WindowTitle, MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
        }
    }

    internal static void CheckPackage(string folder)
    {
        string list = Path.Combine(folder, "资源清单.txt");
        try
        {
            string[] entries = File.ReadAllLines(list);
            if (entries.Length == 0) throw new InvalidDataException("资源清单为空");
            foreach (string entry in entries)
            {
                string[] fields = entry.Split('|');
                if (fields.Length != 2 || new FileInfo(Path.Combine(folder, fields[0])).Length != long.Parse(fields[1]))
                    throw new InvalidDataException(entry);
            }
        }
        catch (Exception ex)
        {
            throw new InvalidDataException("游戏文件不完整。请将下载的 ZIP 完整解压到一个新文件夹，再启动游戏。\n" + ex.Message, ex);
        }
    }

    // Keep the SDK out of the entry point until its DLLs have been checked.
    [MethodImpl(MethodImplOptions.NoInlining)]
    private static void RunGame() { Application.Run(new GameWindow()); }
}

internal sealed class GameWindow : Form
{
    private const string GameHost = "chitu.local";
    private const string RuntimeDownload = "https://developer.microsoft.com/microsoft-edge/webview2/consumer/";
    private readonly WebView2 view = new WebView2 { Dock = DockStyle.Fill };
    private bool waitingToClose, readyToClose;

    internal GameWindow()
    {
        Text = Program.WindowTitle;
        BackColor = Color.FromArgb(18, 19, 19);
        view.DefaultBackgroundColor = BackColor;
        StartPosition = FormStartPosition.CenterScreen;
        var area = Screen.FromPoint(Cursor.Position).WorkingArea;
        Size = new Size(Math.Min(1376, area.Width), Math.Min(852, area.Height));
        MinimumSize = new Size(640, 420);
        Controls.Add(view);
    }

    protected override async void OnShown(EventArgs e)
    {
        base.OnShown(e);
        try
        {
            string assets = Path.Combine(Path.GetDirectoryName(typeof(GameWindow).Assembly.Location), "游戏资源");
            string profile = Environment.GetEnvironmentVariable("CHITU_TEST_PROFILE");
            bool test = !String.IsNullOrWhiteSpace(profile);
            if (!test) profile = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                                               "潜伏之赤途", "全剧情版");
            var options = new CoreWebView2EnvironmentOptions("--disable-background-networking --host-resolver-rules=\"MAP * ~NOTFOUND\"");
            var environment = await CoreWebView2Environment.CreateAsync(null, Path.GetFullPath(profile), options);
            await view.EnsureCoreWebView2Async(environment);
            var core = view.CoreWebView2;
            core.SetVirtualHostNameToFolderMapping(GameHost, assets, CoreWebView2HostResourceAccessKind.Deny);
            core.Settings.AreBrowserAcceleratorKeysEnabled = false;
            core.Settings.AreDefaultContextMenusEnabled = false;
            core.Settings.AreDevToolsEnabled = test;
            core.Settings.IsStatusBarEnabled = false;
            core.Settings.IsZoomControlEnabled = false;
            core.NewWindowRequested += (sender, ev) => ev.Handled = true;
            core.NavigationStarting += (sender, ev) => ev.Cancel = !IsGameAddress(ev.Uri);
            core.AddWebResourceRequestedFilter("*", CoreWebView2WebResourceContext.All);
            core.WebResourceRequested += (sender, ev) =>
            {
                Uri uri;
                if (Uri.TryCreate(ev.Request.Uri, UriKind.Absolute, out uri) &&
                    (uri.Scheme == "http" || uri.Scheme == "https") && !IsGameAddress(uri.AbsoluteUri))
                    ev.Response = environment.CreateWebResourceResponse(null, 403, "Offline", "");
            };
            core.Navigate("https://" + GameHost + "/engine.html?flow=1");
            view.Focus();
        }
        catch (WebView2RuntimeNotFoundException)
        {
            if (IsDisposed) return;
            if (MessageBox.Show(this, "需要安装 Microsoft Edge WebView2 运行时才能打开游戏。现在打开微软官方下载页吗？\n\n" + RuntimeDownload,
                Text, MessageBoxButtons.YesNo, MessageBoxIcon.Information) == DialogResult.Yes)
            {
                try { Process.Start(new ProcessStartInfo(RuntimeDownload) { UseShellExecute = true }); }
                catch (System.ComponentModel.Win32Exception) { MessageBox.Show(this, "请在浏览器中打开\n" + RuntimeDownload, Text); }
            }
            Close();
        }
        catch (Exception ex)
        {
            if (IsDisposed) return;
            MessageBox.Show(this, "游戏窗口启动失败。\n\n" + ex.Message,
                            Text, MessageBoxButtons.OK, MessageBoxIcon.Error);
            Close();
        }
    }

    private static bool IsGameAddress(string address)
    {
        Uri uri;
        return Uri.TryCreate(address, UriKind.Absolute, out uri) && uri.Scheme == "https" &&
               uri.Host == GameHost && uri.IsDefaultPort;
    }

    protected override async void OnFormClosing(FormClosingEventArgs e)
    {
        base.OnFormClosing(e);
        var core = view.CoreWebView2;
        if (e.Cancel || readyToClose || core == null || !IsGameAddress(core.Source)) return;
        e.Cancel = true;
        if (waitingToClose) return;
        waitingToClose = true;
        view.Enabled = false;
        try
        {
            await WaitForPendingSaves(core);
            readyToClose = true;
        }
        catch (Exception ex)
        {
            readyToClose = MessageBox.Show(this,
                "还未能确认最新进度已保存。仍要退出游戏吗？\n\n" + ex.Message,
                Text, MessageBoxButtons.YesNo, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) == DialogResult.Yes;
        }
        if (readyToClose)
        {
            BeginInvoke((Action)Close);
            return;
        }
        try { await core.ExecuteScriptAsync("if (!window.FlowUI?.isOpen) window.FlowEngine?.resume()"); }
        catch (InvalidOperationException) { /* The renderer may already have exited. */ }
        waitingToClose = false;
        view.Enabled = true;
    }

    private static async Task WaitForPendingSaves(CoreWebView2 core)
    {
        string token = "flow-close-" + Guid.NewGuid().ToString("N");
        var completion = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
        EventHandler<CoreWebView2WebMessageReceivedEventArgs> acknowledge = (sender, msg) =>
        {
            if (!IsGameAddress(msg.Source)) return;
            string answer = msg.WebMessageAsJson;
            if (answer == "\"" + token + "\"") completion.TrySetResult(true);
            if (answer == "\"" + token + "-failed\"") completion.TrySetResult(false);
        };
        core.WebMessageReceived += acknowledge;
        try
        {
            // ExecuteScriptAsync does not await a JavaScript Promise. The page acknowledges
            // the actual IndexedDB barrier before the form disposes its WebView.
            await core.ExecuteScriptAsync("(async()=>{const token='" + token + "';try{" +
                "window.FlowEngine?.pause(); await window.FlowState.flush();" +
                "chrome.webview.postMessage(token)}catch(e){chrome.webview.postMessage(token+'-failed')}})()");
            if (await Task.WhenAny(completion.Task, Task.Delay(15000)) != completion.Task)
                throw new TimeoutException("等待本地存档完成超时。");
            if (!await completion.Task) throw new IOException("本地存档未能确认完成。");
        }
        finally { core.WebMessageReceived -= acknowledge; }
    }
}
