// Beamline Lab.exe: opens the program in its own window (Microsoft Edge app mode, with the program's own profile in the
// install folder, which keeps the trainee's progress), or in the default browser when Edge is not installed.
//   "Beamline Lab.exe /uninstall [/quiet] [/root:<folder>]"  removes the program (Settings > Apps runs this)
//   "Beamline Lab.exe /dryrun:<file>"                        writes the command it would run to <file> (for testing)
using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: AssemblyTitle("Beamline Lab")]
[assembly: AssemblyProduct("Beamline Lab")]
[assembly: AssemblyCompany("Marchant Van der Walt and Ariadne Brodmann")]
[assembly: AssemblyCopyright("Copyright (c) 2026 Marchant Van der Walt and Ariadne Brodmann. All rights reserved.")]
[assembly: AssemblyVersion("2.0.0.0")]
[assembly: AssemblyFileVersion("2.0.0.0")]

static class Launcher
{
    [STAThread]
    static int Main(string[] args)
    {
        bool quiet = Common.Has(args, "/quiet");
        string root = Common.Value(args, "/root:");
        if (Common.Has(args, "/uninstall")) return Uninstall(quiet, root);

        string dir = AppDomain.CurrentDomain.BaseDirectory;
        string page = Path.Combine(dir, Common.AppName + ".html");
        if (!File.Exists(page))
        {
            if (!quiet) MessageBox.Show("The program file is missing. Reinstall Beamline Lab.", Common.AppName, MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 1;
        }
        string edge = FindEdge();
        string exe, arguments;
        if (edge != null)
        {
            exe = edge;
            arguments = "--app=\"" + new Uri(page).AbsoluteUri + "\" --user-data-dir=\"" + Path.Combine(dir, "profile") +
                        "\" --no-first-run --no-default-browser-check";
        }
        else { exe = page; arguments = ""; }

        string dry = Common.Value(args, "/dryrun:");
        if (dry != null) { File.WriteAllText(dry, exe + "\r\n" + arguments + "\r\n"); return 0; }
        try
        {
            ProcessStartInfo psi = new ProcessStartInfo(exe, arguments);
            psi.UseShellExecute = edge == null;
            psi.WorkingDirectory = dir;
            Process.Start(psi);
            return 0;
        }
        catch (Exception e)
        {
            if (!quiet) MessageBox.Show("Beamline Lab could not open: " + e.Message, Common.AppName, MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 1;
        }
    }

    static string FindEdge()
    {
        string[] keys = { @"SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\msedge.exe",
                          @"SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\App Paths\msedge.exe" };
        foreach (RegistryKey hive in new RegistryKey[] { Registry.LocalMachine, Registry.CurrentUser })
            foreach (string k in keys)
                using (RegistryKey key = hive.OpenSubKey(k))
                {
                    if (key == null) continue;
                    string p = key.GetValue("") as string;
                    if (!string.IsNullOrEmpty(p)) { p = p.Trim('"'); if (File.Exists(p)) return p; }
                }
        foreach (Environment.SpecialFolder f in new Environment.SpecialFolder[] { Environment.SpecialFolder.ProgramFilesX86, Environment.SpecialFolder.ProgramFiles })
        {
            string baseDir = Environment.GetFolderPath(f);
            if (string.IsNullOrEmpty(baseDir)) continue;
            string p = Path.Combine(baseDir, @"Microsoft\Edge\Application\msedge.exe");
            if (File.Exists(p)) return p;
        }
        return null;
    }

    static int Uninstall(bool quiet, string root)
    {
        string dest, startDir, deskDir, regKey;
        Common.Places(root, out dest, out startDir, out deskDir, out regKey);
        if (Common.ProfileInUse(dest))
        {
            if (!quiet) MessageBox.Show("Close Beamline Lab, then uninstall again.", "Uninstall Beamline Lab", MessageBoxButtons.OK, MessageBoxIcon.Information);
            return 2;
        }
        if (!quiet && MessageBox.Show("Remove Beamline Lab and the progress saved in it from this computer?", "Uninstall Beamline Lab",
                                      MessageBoxButtons.OKCancel, MessageBoxIcon.Question) != DialogResult.OK) return 1;
        foreach (string l in new string[] { Path.Combine(startDir, Common.AppName + ".lnk"), Path.Combine(deskDir, Common.AppName + ".lnk") })
            try { if (File.Exists(l)) File.Delete(l); } catch (Exception) { }
        try { Registry.CurrentUser.DeleteSubKeyTree(regKey, false); } catch (Exception) { }
        // this program lives in the folder: a separate process removes the folder once this one has finished
        if (Directory.Exists(dest))
        {
            ProcessStartInfo psi = new ProcessStartInfo("cmd.exe", "/c ping -n 3 127.0.0.1 >nul & rmdir /s /q \"" + dest.TrimEnd('\\') + "\"");
            psi.CreateNoWindow = true;
            psi.UseShellExecute = false;
            psi.WindowStyle = ProcessWindowStyle.Hidden;
            Process.Start(psi);
        }
        if (!quiet) MessageBox.Show("Beamline Lab has been removed.", "Uninstall Beamline Lab", MessageBoxButtons.OK, MessageBoxIcon.Information);
        return 0;
    }
}
