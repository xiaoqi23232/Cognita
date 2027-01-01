using System.Text.Json;

namespace OpenCodeRelayDesktop;

internal sealed class RelayRuntimeInfo
{
    public required string ProjectRoot { get; init; }
    public required string Host { get; init; }
    public required int Port { get; init; }
    public string BaseUrl => $"http://{Host}:{Port}/";
    public string HealthUrl => $"http://{Host}:{Port}/health";
    public string RestartUrl => $"http://{Host}:{Port}/api/restart";
    public string ShutdownUrl => $"http://{Host}:{Port}/api/shutdown";
}

internal static class RelayConfig
{
    private static readonly string CacheFile = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
        "OpenCodeRelay",
        "project-root.txt"
    );

    public static RelayRuntimeInfo Load()
    {
        var root = FindProjectRoot();
        var host = "127.0.0.1";
        var port = 8787;

        var cfgPath = Path.Combine(root, "config.json");
        if (File.Exists(cfgPath))
        {
            try
            {
                using var doc = JsonDocument.Parse(File.ReadAllText(cfgPath));
                var el = doc.RootElement;
                if (el.TryGetProperty("port", out var p) && p.ValueKind == JsonValueKind.Number && p.TryGetInt32(out var parsedPort) && parsedPort is > 0 and <= 65535)
                {
                    port = parsedPort;
                }
                if (el.TryGetProperty("host", out var h) && h.ValueKind == JsonValueKind.String)
                {
                    var rawHost = (h.GetString() ?? "").Trim();
                    if (!string.IsNullOrEmpty(rawHost) && rawHost != "0.0.0.0" && rawHost != "::")
                    {
                        host = rawHost;
                    }
                }
            }
            catch
            {
                // 保持默认地址与端口
            }
        }

        return new RelayRuntimeInfo
        {
            ProjectRoot = root,
            Host = host,
            Port = port
        };
    }

    private static string FindProjectRoot()
    {
        var current = new DirectoryInfo(AppContext.BaseDirectory);
        for (int i = 0; i < 6 && current != null; i++)
        {
            if (File.Exists(Path.Combine(current.FullName, "server.mjs")))
            {
                RememberRoot(current.FullName);
                return current.FullName;
            }
            current = current.Parent;
        }

        // 支持将独立单文件 OpenCodeRelay.exe 直接放在桌面任意位置打开
        try
        {
            if (File.Exists(CacheFile))
            {
                var cached = File.ReadAllText(CacheFile).Trim();
                if (!string.IsNullOrEmpty(cached) && File.Exists(Path.Combine(cached, "server.mjs")))
                {
                    return cached;
                }
            }
        }
        catch { }

        const string defaultProjectPath = @"E:\AI\mc1\opencode-relay";
        if (File.Exists(Path.Combine(defaultProjectPath, "server.mjs")))
        {
            RememberRoot(defaultProjectPath);
            return defaultProjectPath;
        }

        return AppContext.BaseDirectory;
    }

    private static void RememberRoot(string root)
    {
        try
        {
            Directory.CreateDirectory(Path.GetDirectoryName(CacheFile)!);
            File.WriteAllText(CacheFile, root);
        }
        catch { }
    }
}
