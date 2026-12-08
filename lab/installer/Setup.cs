// Beamline Lab setup: shows the licences for information, then installs for the current Windows user only (no administrator rights):
//   %LOCALAPPDATA%\Programs\Beamline Lab\   Beamline Lab.exe, the program page, its icon, the licence and notices
//   Start menu and desktop shortcuts         to Beamline Lab.exe
//   Settings > Apps entry                    runs "Beamline Lab.exe /uninstall"
// Options for testing: /quiet (no windows), /nolaunch, /root:<folder> (a test location; see Common.Places).
using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: AssemblyTitle("Beamline Lab Setup")]
[assembly: AssemblyProduct("Beamline Lab")]
[assembly: AssemblyCompany("Marchant Van der Walt and Ariadne Brodmann")]
[assembly: AssemblyCopyright("Copyright (c) 2026 Marchant Van der Walt and Ariadne Brodmann.")]
[assembly: AssemblyVersion("2.1.0.0")]
[assembly: AssemblyFileVersion("2.1.0.0")]

static class Setup
{
    [STAThread]
    static int Main(string[] args)
    {
        Application.EnableVisualStyles();
        bool quiet = Common.Has(args, "/quiet");
        bool launch = !quiet && !Common.Has(args, "/nolaunch");
        string root = Common.Value(args, "/root:");
        string dest, startDir, deskDir, regKey;
        Common.Places(root, out dest, out startDir, out deskDir, out regKey);

        if (!quiet && !ShowLicence()) return 1;
        if (Common.ProfileInUse(dest))
        {
            if (!quiet) MessageBox.Show("Close Beamline Lab, then run setup again.", "Beamline Lab setup", MessageBoxButtons.OK, MessageBoxIcon.Information);
            return 2;
        }
        string exe = Path.Combine(dest, Common.AppName + ".exe");
        try
        {
            Directory.CreateDirectory(dest);
            Directory.CreateDirectory(startDir);
            Directory.CreateDirectory(deskDir);
            using (Stream s = Part("payload.gz"))
            using (GZipStream gz = new GZipStream(s, CompressionMode.Decompress))
            using (FileStream f = File.Create(Path.Combine(dest, Common.AppName + ".html")))
                gz.CopyTo(f);
            Save("launcher.exe", exe);
            Save("BeamlineLab.ico", Path.Combine(dest, "BeamlineLab.ico"));
            Save("LICENSE.txt", Path.Combine(dest, "LICENSE.txt"));
            Save("THIRD_PARTY_NOTICES.txt", Path.Combine(dest, "THIRD_PARTY_NOTICES.txt"));
            string desc = "Beamline Lab: teaching simulator for medical physics trainees";
            Shortcut(Path.Combine(startDir, Common.AppName + ".lnk"), exe, dest, exe + ",0", desc);
            Shortcut(Path.Combine(deskDir, Common.AppName + ".lnk"), exe, dest, exe + ",0", desc);

            using (RegistryKey k = Registry.CurrentUser.CreateSubKey(regKey))
            {
                string un = "\"" + exe + "\" /uninstall" + (string.IsNullOrEmpty(root) ? "" : " \"/root:" + root + "\"");
                k.SetValue("DisplayName", Common.AppName);
                k.SetValue("DisplayVersion", Common.Version);
                k.SetValue("Publisher", Common.Publisher);
                k.SetValue("InstallLocation", dest);
                k.SetValue("DisplayIcon", exe + ",0");
                k.SetValue("UninstallString", un);
                k.SetValue("QuietUninstallString", un + " /quiet");
                k.SetValue("NoModify", 1, RegistryValueKind.DWord);
                k.SetValue("NoRepair", 1, RegistryValueKind.DWord);
                k.SetValue("EstimatedSize", (int)(FolderBytes(dest) / 1024), RegistryValueKind.DWord);
            }
        }
        catch (Exception e)
        {
            if (!quiet) MessageBox.Show("Beamline Lab could not be installed: " + e.Message, "Beamline Lab setup", MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 3;
        }
        if (launch && MessageBox.Show("Beamline Lab is installed. Open it now?", "Beamline Lab setup",
                                      MessageBoxButtons.YesNo, MessageBoxIcon.Information) == DialogResult.Yes)
            Process.Start(exe);
        return 0;
    }

    static Stream Part(string name)
    {
        Stream s = Assembly.GetExecutingAssembly().GetManifestResourceStream(name);
        if (s == null) throw new Exception("this setup file is incomplete (" + name + " missing)");
        return s;
    }

    static void Save(string name, string path)
    {
        using (Stream s = Part(name))
        using (FileStream f = File.Create(path))
            s.CopyTo(f);
    }

    static long FolderBytes(string dir)
    {
        long n = 0;
        foreach (string f in Directory.GetFiles(dir)) n += new FileInfo(f).Length;
        return n;
    }

    // a shortcut through the Windows Script Host, bound late so no extra references are needed
    static void Shortcut(string lnk, string target, string workDir, string icon, string description)
    {
        Type t = Type.GetTypeFromProgID("WScript.Shell");
        object shell = Activator.CreateInstance(t);
        object sc = t.InvokeMember("CreateShortcut", BindingFlags.InvokeMethod, null, shell, new object[] { lnk });
        Type st = sc.GetType();
        st.InvokeMember("TargetPath", BindingFlags.SetProperty, null, sc, new object[] { target });
        st.InvokeMember("WorkingDirectory", BindingFlags.SetProperty, null, sc, new object[] { workDir });
        st.InvokeMember("IconLocation", BindingFlags.SetProperty, null, sc, new object[] { icon });
        st.InvokeMember("Description", BindingFlags.SetProperty, null, sc, new object[] { description });
        st.InvokeMember("Save", BindingFlags.InvokeMethod, null, sc, null);
    }

    static bool ShowLicence()
    {
        string text;
        using (StreamReader r = new StreamReader(Part("LICENSE.txt"))) text = r.ReadToEnd();
        Form f = new Form();
        f.AutoScaleDimensions = new SizeF(96F, 96F);
        f.AutoScaleMode = AutoScaleMode.Dpi;
        f.Text = "Beamline Lab " + Common.Version + " setup";
        f.StartPosition = FormStartPosition.CenterScreen;
        f.FormBorderStyle = FormBorderStyle.FixedDialog;
        f.MaximizeBox = false;
        f.MinimizeBox = false;
        f.ClientSize = new Size(640, 500);
        f.Font = new Font("Segoe UI", 9.5F);
        try { f.Icon = Icon.ExtractAssociatedIcon(Assembly.GetExecutingAssembly().Location); } catch (Exception) { }

        Label head = new Label();
        head.Text = "Beamline Lab " + Common.Version;
        head.Font = new Font("Segoe UI Semibold", 15F);
        head.AutoSize = true;
        head.Location = new Point(20, 14);
        Label sub = new Label();
        sub.Text = "Beamline Lab is open source: the program is under the MIT licence and the teaching content under CC BY 4.0. It is a teaching simulator, not a medical device. The licences are shown below for information. Setup installs it for this Windows user only; no administrator rights are needed.";
        sub.Location = new Point(22, 52);
        sub.Size = new Size(596, 60);
        TextBox t = new TextBox();
        t.Multiline = true;
        t.ReadOnly = true;
        t.ScrollBars = ScrollBars.Vertical;
        t.BackColor = SystemColors.Window;
        t.Font = new Font("Consolas", 9F);
        t.Text = text.Replace("\r\n", "\n").Replace("\n", "\r\n");
        t.Location = new Point(22, 118);
        t.Size = new Size(596, 318);
        Button ok = new Button();
        ok.Text = "Install";
        ok.DialogResult = DialogResult.OK;
        ok.Size = new Size(150, 34);
        ok.Location = new Point(348, 452);
        Button no = new Button();
        no.Text = "Cancel";
        no.DialogResult = DialogResult.Cancel;
        no.Size = new Size(118, 34);
        no.Location = new Point(500, 452);
        f.Controls.AddRange(new Control[] { head, sub, t, ok, no });
        f.AcceptButton = ok;
        f.CancelButton = no;
        f.Shown += delegate { ok.Focus(); t.SelectionLength = 0; };
        return f.ShowDialog() == DialogResult.OK;
    }
}
