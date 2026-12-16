// Beamline Lab for Windows: what the setup program and the launcher share.
using System;
using System.IO;
using System.Reflection;

static class Common
{
    public const string AppName = "Beamline Lab";
    public const string Version = "3.0.1";
    // Both copyright holders, in the order of AUTHORS.md; the Settings > Apps entry shows this as the publisher.
    public const string Publisher = "Marchant Van der Walt and Ariadne Brodmann";

    public static bool Has(string[] args, string flag)
    {
        foreach (string a in args) if (string.Equals(a, flag, StringComparison.OrdinalIgnoreCase)) return true;
        return false;
    }

    public static string Value(string[] args, string prefix)
    {
        foreach (string a in args)
            if (a.StartsWith(prefix, StringComparison.OrdinalIgnoreCase)) return a.Substring(prefix.Length).Trim('"');
        return null;
    }

    // Where the program goes. A test root keeps the program, both shortcuts and a separate Settings entry out of the
    // real places, so a test install can be made and removed without touching them.
    public static void Places(string root, out string dest, out string startDir, out string deskDir, out string regKey)
    {
        if (!string.IsNullOrEmpty(root))
        {
            dest = Path.Combine(root, @"Programs\Beamline Lab");
            startDir = Path.Combine(root, "StartMenu");
            deskDir = Path.Combine(root, "Desktop");
            regKey = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\BeamlineLabTest";
        }
        else
        {
            dest = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), @"Programs\Beamline Lab");
            startDir = Environment.GetFolderPath(Environment.SpecialFolder.Programs);
            deskDir = Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory);
            regKey = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\BeamlineLab";
        }
    }

    // The program's window keeps a lock file open in its profile folder while it runs.
    public static bool ProfileInUse(string dest)
    {
        string lockFile = Path.Combine(Path.Combine(dest, "profile"), "lockfile");
        if (!File.Exists(lockFile)) return false;
        try
        {
            using (FileStream f = File.Open(lockFile, FileMode.Open, FileAccess.ReadWrite, FileShare.None)) { }
            return false;
        }
        catch (IOException) { return true; }
    }
}
