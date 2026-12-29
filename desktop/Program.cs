using System.Threading;

namespace OpenCodeRelayDesktop;

internal static class Program
{
    private const string MutexName = "Global\\OpenCodeGoRelayDesktop_SingleInstance_Mutex";
    internal const string ActivateEventName = "Global\\OpenCodeGoRelayDesktop_Activate_Event";

    [STAThread]
    static void Main()
    {
        using var mutex = new Mutex(true, MutexName, out bool isFirstInstance);
        if (!isFirstInstance)
        {
            try
            {
                using var activateEvent = EventWaitHandle.OpenExisting(ActivateEventName);
                activateEvent.Set();
            }
            catch
            {
                // 忽略单实例唤醒异常
            }
            return;
        }

        ApplicationConfiguration.Initialize();
        var runtime = RelayConfig.Load();
        Application.Run(new MainForm(runtime));
    }
}
