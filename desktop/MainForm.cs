using System.Diagnostics;
using System.Drawing;
using System.Net.Http;
using System.Runtime.InteropServices;
using System.Text.Json;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace OpenCodeRelayDesktop;

internal sealed class MainForm : Form
{
    private const int DwmwaUseImmersiveDarkMode = 20;

    [DllImport("dwmapi.dll")]
    private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int attrValue, int attrSize);

    private readonly RelayRuntimeInfo _runtime;
    private readonly HttpClient _http = new() { Timeout = TimeSpan.FromSeconds(2) };
    private readonly WebView2 _webView = new();
    private readonly Panel _loadingPanel = new();
    private readonly Label _loadingLabel = new();
    private readonly NotifyIcon _trayIcon = new();
    private readonly CancellationTokenSource _cts = new();

    private bool _allowClose;
    private bool _shownTrayTip;
    private bool _webViewReady;
    private EventWaitHandle? _activateEvent;

    private string StateFilePath => Path.Combine(_runtime.ProjectRoot, "desktop", "window-state.json");
    private string WebViewDataPath => Path.Combine(_runtime.ProjectRoot, "desktop", "webview2-data");

    public MainForm(RelayRuntimeInfo runtime)
    {
        _runtime = runtime;

        Text = "OpenCode Go 中转站";
        BackColor = Color.FromArgb(7, 11, 22);
        MinimumSize = new Size(960, 620);
        Size = new Size(1280, 820);
        StartPosition = FormStartPosition.CenterScreen;
        KeyPreview = true;

        var iconPath = Path.Combine(AppContext.BaseDirectory, "app.ico");
        if (File.Exists(iconPath))
        {
            try
            {
                Icon = new Icon(iconPath);
            }
            catch { }
        }

        RestoreWindowState();
        SetupLoadingPanel();
        SetupWebViewControl();
        SetupTrayIcon();

        Load += OnFormLoad;
        FormClosing += OnFormClosing;
        FormClosed += OnFormClosed;
        KeyDown += OnFormKeyDown;
    }

    protected override void OnHandleCreated(EventArgs e)
    {
        base.OnHandleCreated(e);
        try
        {
            int useDark = 1;
            DwmSetWindowAttribute(Handle, DwmwaUseImmersiveDarkMode, ref useDark, sizeof(int));
        }
        catch { }
    }

    private void SetupLoadingPanel()
    {
        _loadingPanel.Dock = DockStyle.Fill;
        _loadingPanel.BackColor = Color.FromArgb(7, 11, 22);

        _loadingLabel.Text = "正在连接 OpenCode Go 中转站…";
        _loadingLabel.ForeColor = Color.FromArgb(203, 213, 225);
        _loadingLabel.Font = new Font("Microsoft YaHei UI", 12f, FontStyle.Regular);
        _loadingLabel.AutoSize = false;
        _loadingLabel.Dock = DockStyle.Fill;
        _loadingLabel.TextAlign = ContentAlignment.MiddleCenter;

        _loadingPanel.Controls.Add(_loadingLabel);
        Controls.Add(_loadingPanel);
    }

    private void SetupWebViewControl()
    {
        _webView.Dock = DockStyle.Fill;
        _webView.DefaultBackgroundColor = Color.FromArgb(7, 11, 22);
        _webView.Visible = false;
        Controls.Add(_webView);
    }

    private void SetupTrayIcon()
    {
        _trayIcon.Text = $"OpenCode Go 中转站 (:{_runtime.Port})";
        _trayIcon.Icon = Icon ?? SystemIcons.Application;
        _trayIcon.Visible = true;

        var menu = new ContextMenuStrip();

        var openItem = new ToolStripMenuItem("打开控制台", null, (_, _) => ShowAndActivate())
        {
            Font = new Font(menu.Font, FontStyle.Bold)
        };
        var reloadItem = new ToolStripMenuItem("刷新页面 (F5)", null, (_, _) => ReloadPage());
        var openBrowserItem = new ToolStripMenuItem("在浏览器中打开", null, (_, _) => OpenExternalUrl(_runtime.BaseUrl));
        var restartRelayItem = new ToolStripMenuItem("重启中转站服务", null, async (_, _) => await RestartRelayAsync());
        var openFolderItem = new ToolStripMenuItem("打开项目文件夹", null, (_, _) => OpenFolder(_runtime.ProjectRoot));
        var exitWindowOnlyItem = new ToolStripMenuItem("仅退出窗口（保持后台中转）", null, (_, _) => ExitApp(stopRelay: false));
        var exitAllItem = new ToolStripMenuItem("退出窗口并停止中转站", null, (_, _) => ExitApp(stopRelay: true));

        menu.Items.Add(openItem);
        menu.Items.Add(reloadItem);
        menu.Items.Add(openBrowserItem);
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add(restartRelayItem);
        menu.Items.Add(openFolderItem);
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add(exitWindowOnlyItem);
        menu.Items.Add(exitAllItem);

        _trayIcon.ContextMenuStrip = menu;
        _trayIcon.MouseDoubleClick += (_, e) =>
        {
            if (e.Button == MouseButtons.Left) ShowAndActivate();
        };
        _trayIcon.MouseClick += (_, e) =>
        {
            if (e.Button == MouseButtons.Left) ShowAndActivate();
        };
    }

    private async void OnFormLoad(object? sender, EventArgs e)
    {
        StartActivationListener();
        await InitializeAppAsync();
    }

    private void StartActivationListener()
    {
        try
        {
            _activateEvent = new EventWaitHandle(false, EventResetMode.AutoReset, Program.ActivateEventName);
            _ = Task.Run(() =>
            {
                var handles = new WaitHandle[] { _activateEvent, _cts.Token.WaitHandle };
                while (!_cts.IsCancellationRequested)
                {
                    int idx = WaitHandle.WaitAny(handles);
                    if (idx == 0)
                    {
                        try
                        {
                            BeginInvoke(ShowAndActivate);
                        }
                        catch { }
                    }
                    else
                    {
                        break;
                    }
                }
            });
        }
        catch { }
    }

    private async Task InitializeAppAsync()
    {
        try
        {
            Directory.CreateDirectory(WebViewDataPath);
            var env = await CoreWebView2Environment.CreateAsync(null, WebViewDataPath);
            await _webView.EnsureCoreWebView2Async(env);

            var settings = _webView.CoreWebView2.Settings;
            settings.IsStatusBarEnabled = false;
            settings.AreDefaultContextMenusEnabled = true;
            settings.AreDevToolsEnabled = true;
            settings.IsZoomControlEnabled = true;

            _webView.CoreWebView2.NewWindowRequested += OnNewWindowRequested;
            _webView.CoreWebView2.NavigationStarting += OnNavigationStarting;
            _webView.CoreWebView2.NavigationCompleted += OnNavigationCompleted;
            _webView.CoreWebView2.DocumentTitleChanged += (_, _) =>
            {
                var title = _webView.CoreWebView2.DocumentTitle;
                if (!string.IsNullOrWhiteSpace(title))
                {
                    Text = title;
                }
            };

            _webViewReady = true;

            await EnsureRelayRunningAsync();
            _webView.CoreWebView2.Navigate(_runtime.BaseUrl);
        }
        catch (Exception ex)
        {
            _loadingLabel.Text = $"初始化独立窗口失败：\n{ex.Message}\n\n请确认系统已安装 Microsoft Edge WebView2 Runtime。";
        }
    }

    private async Task EnsureRelayRunningAsync()
    {
        if (await IsRelayAliveAsync())
        {
            return;
        }

        _loadingLabel.Text = "中转站未运行，正在后台启动服务…";

        // 清除可能存在的停止标记，让守护脚本恢复服务
        var stopMarker = Path.Combine(_runtime.ProjectRoot, "data", ".stopped");
        try
        {
            if (File.Exists(stopMarker)) File.Delete(stopMarker);
        }
        catch { }

        // 等待守护进程自动拉起（最多 4 秒）
        for (int i = 0; i < 8; i++)
        {
            await Task.Delay(500);
            if (await IsRelayAliveAsync()) return;
        }

        // 守护进程未在运行，通过 hidden.vbs 启动后台守护
        var vbsPath = Path.Combine(_runtime.ProjectRoot, "hidden.vbs");
        if (File.Exists(vbsPath))
        {
            try
            {
                Process.Start(new ProcessStartInfo
                {
                    FileName = "wscript.exe",
                    Arguments = $"\"{vbsPath}\"",
                    WorkingDirectory = _runtime.ProjectRoot,
                    UseShellExecute = false,
                    CreateNoWindow = true
                });
            }
            catch { }
        }

        for (int i = 0; i < 24; i++)
        {
            await Task.Delay(500);
            if (await IsRelayAliveAsync()) return;
        }

        _loadingLabel.Text = $"等待中转站响应超时 ({_runtime.BaseUrl})，正在尝试直接加载…";
    }

    private async Task<bool> IsRelayAliveAsync()
    {
        try
        {
            using var resp = await _http.GetAsync(_runtime.HealthUrl);
            return resp.IsSuccessStatusCode;
        }
        catch
        {
            return false;
        }
    }

    private void OnNewWindowRequested(object? sender, CoreWebView2NewWindowRequestedEventArgs e)
    {
        if (string.IsNullOrWhiteSpace(e.Uri)) return;
        if (!IsLocalRelayUrl(e.Uri))
        {
            e.Handled = true;
            OpenExternalUrl(e.Uri);
        }
    }

    private void OnNavigationStarting(object? sender, CoreWebView2NavigationStartingEventArgs e)
    {
        if (string.IsNullOrWhiteSpace(e.Uri)) return;
        if (e.Uri.StartsWith("http://", StringComparison.OrdinalIgnoreCase) ||
            e.Uri.StartsWith("https://", StringComparison.OrdinalIgnoreCase))
        {
            if (!IsLocalRelayUrl(e.Uri))
            {
                e.Cancel = true;
                OpenExternalUrl(e.Uri);
            }
        }
    }

    private void OnNavigationCompleted(object? sender, CoreWebView2NavigationCompletedEventArgs e)
    {
        if (e.IsSuccess)
        {
            _webView.Visible = true;
            _loadingPanel.Visible = false;
        }
        else if (e.WebErrorStatus is CoreWebView2WebErrorStatus.CannotConnect or
                 CoreWebView2WebErrorStatus.ConnectionReset or
                 CoreWebView2WebErrorStatus.ConnectionAborted or
                 CoreWebView2WebErrorStatus.Timeout)
        {
            // 重启过程中短暂断连，自动重连
            _loadingLabel.Text = "中转站正在重启或连接中断，正在自动重连…";
            _loadingPanel.Visible = true;
            _webView.Visible = false;
            _ = ReconnectLaterAsync();
        }
    }

    private async Task ReconnectLaterAsync()
    {
        for (int i = 0; i < 20 && !_cts.IsCancellationRequested; i++)
        {
            await Task.Delay(1000);
            if (await IsRelayAliveAsync())
            {
                if (!IsDisposed)
                {
                    BeginInvoke(() =>
                    {
                        if (_webViewReady) _webView.CoreWebView2.Navigate(_runtime.BaseUrl);
                    });
                }
                return;
            }
        }
        if (!IsDisposed)
        {
            BeginInvoke(() =>
            {
                _loadingLabel.Text = $"无法连接到中转站 ({_runtime.BaseUrl})。\n请右键托盘图标选择「重启中转站服务」或按 F5 重试。";
            });
        }
    }

    private bool IsLocalRelayUrl(string uri)
    {
        if (!Uri.TryCreate(uri, UriKind.Absolute, out var parsed)) return false;
        return (parsed.Host.Equals("127.0.0.1", StringComparison.OrdinalIgnoreCase) ||
                parsed.Host.Equals("localhost", StringComparison.OrdinalIgnoreCase) ||
                parsed.Host.Equals(_runtime.Host, StringComparison.OrdinalIgnoreCase))
               && parsed.Port == _runtime.Port;
    }

    private void ShowAndActivate()
    {
        if (!Visible) Show();
        if (WindowState == FormWindowState.Minimized)
        {
            WindowState = FormWindowState.Normal;
        }
        Activate();
        TopMost = true;
        TopMost = false;
        Focus();
    }

    private void ReloadPage()
    {
        if (!_webViewReady) return;
        if (_loadingPanel.Visible)
        {
            _webView.CoreWebView2.Navigate(_runtime.BaseUrl);
        }
        else
        {
            _webView.CoreWebView2.Reload();
        }
    }

    private async Task RestartRelayAsync()
    {
        try
        {
            _loadingLabel.Text = "正在重启中转站服务…";
            _loadingPanel.Visible = true;
            _webView.Visible = false;

            using var resp = await _http.PostAsync(_runtime.RestartUrl, null);
        }
        catch { }

        await Task.Delay(2200);
        await EnsureRelayRunningAsync();
        if (_webViewReady && !IsDisposed)
        {
            _webView.CoreWebView2.Navigate(_runtime.BaseUrl);
        }
    }

    private async void ExitApp(bool stopRelay)
    {
        if (stopRelay)
        {
            try
            {
                await _http.PostAsync(_runtime.ShutdownUrl, null);
            }
            catch { }

            try
            {
                await Task.Delay(250);
                var stopScript = Path.Combine(_runtime.ProjectRoot, "stop.ps1");
                if (File.Exists(stopScript))
                {
                    using var proc = Process.Start(new ProcessStartInfo
                    {
                        FileName = "powershell.exe",
                        Arguments = $"-NoProfile -ExecutionPolicy Bypass -File \"{stopScript}\"",
                        WorkingDirectory = Path.GetTempPath(),
                        UseShellExecute = false,
                        CreateNoWindow = true
                    });
                    if (proc != null)
                    {
                        await Task.Run(() => proc.WaitForExit(2500));
                    }
                }
            }
            catch { }
        }
        _allowClose = true;
        Close();
    }

    private void OnFormKeyDown(object? sender, KeyEventArgs e)
    {
        if (e.KeyCode == Keys.F5 || (e.Control && e.KeyCode == Keys.R))
        {
            e.SuppressKeyPress = true;
            ReloadPage();
        }
    }

    private void OnFormClosing(object? sender, FormClosingEventArgs e)
    {
        SaveWindowState();
        if (!_allowClose && e.CloseReason == CloseReason.UserClosing)
        {
            e.Cancel = true;
            Hide();
            if (!_shownTrayTip)
            {
                _shownTrayTip = true;
                _trayIcon.ShowBalloonTip(
                    2500,
                    "OpenCode Go 中转站",
                    "窗口已最小化到系统托盘，后台中转服务仍在运行。",
                    ToolTipIcon.Info);
            }
        }
    }

    private void OnFormClosed(object? sender, FormClosedEventArgs e)
    {
        _cts.Cancel();
        try { _webView.Dispose(); } catch { }
        _trayIcon.Visible = false;
        _trayIcon.Dispose();
        _activateEvent?.Dispose();
        _http.Dispose();
    }

    private void RestoreWindowState()
    {
        try
        {
            if (!File.Exists(StateFilePath)) return;
            var state = JsonSerializer.Deserialize<WindowStateData>(File.ReadAllText(StateFilePath));
            if (state == null) return;

            var bounds = new Rectangle(state.X, state.Y, Math.Max(960, state.Width), Math.Max(620, state.Height));
            bool onScreen = Screen.AllScreens.Any(s => s.WorkingArea.IntersectsWith(bounds));
            if (onScreen)
            {
                StartPosition = FormStartPosition.Manual;
                Bounds = bounds;
            }
            if (state.Maximized)
            {
                WindowState = FormWindowState.Maximized;
            }
        }
        catch { }
    }

    private void SaveWindowState()
    {
        try
        {
            var bounds = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds;
            var data = new WindowStateData
            {
                X = bounds.X,
                Y = bounds.Y,
                Width = bounds.Width,
                Height = bounds.Height,
                Maximized = WindowState == FormWindowState.Maximized
            };
            Directory.CreateDirectory(Path.GetDirectoryName(StateFilePath)!);
            File.WriteAllText(StateFilePath, JsonSerializer.Serialize(data));
        }
        catch { }
    }

    private static void OpenExternalUrl(string url)
    {
        try
        {
            Process.Start(new ProcessStartInfo { FileName = url, UseShellExecute = true });
        }
        catch { }
    }

    private static void OpenFolder(string path)
    {
        try
        {
            Process.Start(new ProcessStartInfo { FileName = "explorer.exe", Arguments = $"\"{path}\"", UseShellExecute = true });
        }
        catch { }
    }

    private sealed class WindowStateData
    {
        public int X { get; set; }
        public int Y { get; set; }
        public int Width { get; set; }
        public int Height { get; set; }
        public bool Maximized { get; set; }
    }
}
