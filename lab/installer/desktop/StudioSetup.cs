using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: AssemblyTitle("Beamline Lab Studio Setup")]
[assembly: AssemblyProduct("Beamline Lab Studio")]
static class StudioSetup
{
    internal const string Product = "Beamline Lab Studio";
    const string Marker = "Beamline Lab Studio private installation v1";
    const string RegPath = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\BeamlineLabStudio";
    internal static string Root, TestRoot;
    internal static bool Quiet, Uninstall, Rollback, Fail, DesktopSpecified, Desktop = true;
    internal static string Result;
    static string Self { get { return Assembly.GetExecutingAssembly().Location; } }
    internal static string Versions { get { return Path.Combine(Root,"versions"); } }
    internal static string ActiveFile { get { return Path.Combine(Root,"active.txt"); } }
    static string PreviousFile { get { return Path.Combine(Root,"previous.txt"); } }
    internal static string ActiveExe { get { return Path.Combine(VersionPath(ReadId(ActiveFile)),Product+".exe"); } }
    static string VersionPath(string id) { CheckId(id); return Path.Combine(Versions,id); }
    static void CheckId(string id) { if (!Regex.IsMatch(id ?? "", "^[a-f0-9]{64}$")) throw new IOException("Invalid installed version record."); }
    static string ReadId(string p) { string id = File.ReadAllText(p).Trim(); CheckId(id); return id; }
    static string Hash(Stream stream) { using (SHA256 h = SHA256.Create()) return BitConverter.ToString(h.ComputeHash(stream)).Replace("-", "").ToLowerInvariant(); }
    static string HashFile(string p) { using (Stream s = File.OpenRead(p)) return Hash(s); }
    static Stream Resource(string n) { Stream s = Assembly.GetExecutingAssembly().GetManifestResourceStream(n); if(s==null) throw new IOException("Missing setup resource: "+n); return s; }
    static string Absolute(string p) { if(!Path.IsPathRooted(p) || p.StartsWith(@"\\")) throw new IOException("A local absolute path is required."); return Path.GetFullPath(p).TrimEnd('\\'); }
    static bool Within(string path,string parent) { return path.StartsWith(parent.TrimEnd('\\')+"\\",StringComparison.OrdinalIgnoreCase); }
    static void NoLinks(string p) { for (string c=p; !String.IsNullOrEmpty(c); c=Path.GetDirectoryName(c)) if((File.Exists(c)||Directory.Exists(c)) && (File.GetAttributes(c)&FileAttributes.ReparsePoint)!=0) throw new IOException("Linked install paths are not supported: "+c); }
    static string SafePath(string dir,string name)
    {
        if (String.IsNullOrWhiteSpace(name) || name.IndexOfAny(new char[]{':','\t','\r','\n','\\'})>=0 || name.StartsWith("/")) throw new IOException("Unsafe payload path.");
        foreach(string part in name.Split('/')) if(part=="." || part==".." || part.Length==0 || part.EndsWith(".") || part.EndsWith(" ") || part.IndexOfAny(Path.GetInvalidFileNameChars())>=0) throw new IOException("Unsafe payload path.");
        string p=Path.GetFullPath(Path.Combine(dir,name.Replace('/','\\')));
        if(!Within(p,dir)) throw new IOException("Payload escapes installation."); NoLinks(p); return p;
    }
    static Dictionary<string,string> ParseManifest(string text)
    {
        var result = new Dictionary<string,string>(StringComparer.OrdinalIgnoreCase);
        foreach(string line in text.Split(new char[]{'\n'},StringSplitOptions.RemoveEmptyEntries)) {
            string[] parts=line.TrimEnd('\r').Split('\t');
            if(parts.Length!=2 || !Regex.IsMatch(parts[0],"^[a-f0-9]{64}$")) throw new IOException("Invalid payload manifest.");
            SafePath(Root,parts[1]); if(result.ContainsKey(parts[1])) throw new IOException("Duplicate payload file."); result.Add(parts[1],parts[0]);
        }
        if(result.Count==0) throw new IOException("Empty payload."); return result;
    }
    static void Verify(string folder)
    {
        NoLinks(folder);
        foreach(var f in InstalledManifest(folder)) {
            string p=SafePath(folder,f.Key); if(!File.Exists(p)||HashFile(p)!=f.Value) throw new IOException("Installed file changed or missing: "+f.Key);
        }
    }
    static Dictionary<string,string> InstalledManifest(string folder)
    {
        string path=Path.Combine(folder,"studio-files.txt"); NoLinks(path);
        string text=File.ReadAllText(path); int tail=text.LastIndexOf('\n',text.Length-2)+1;
        string payload=text.Substring(0,tail), setup=text.Substring(tail);
        string id=Path.GetFileName(folder);
        if(id.StartsWith("stage-")) id=Build.Id;
        if(Hash(new MemoryStream(Encoding.UTF8.GetBytes(payload)))!=id || !Regex.IsMatch(setup,"^[a-f0-9]{64}\\tstudio-setup.exe\\n$")) throw new IOException("Installed manifest integrity check failed.");
        var files=ParseManifest(text);
        if(!files.ContainsKey(Product+".exe")) throw new IOException("Installed executable missing from manifest.");
        return files;
    }
    static void Atomic(string path,string value)
    {
        NoLinks(path); string temp=path+"."+Guid.NewGuid().ToString("N")+".tmp";
        File.WriteAllText(temp,value,new UTF8Encoding(false));
        try { if(File.Exists(path)) File.Replace(temp,path,null); else File.Move(temp,path); }
        finally { if(File.Exists(temp)) File.Delete(temp); }
    }
    static void CheckRoot(bool creating)
    {
        NoLinks(Root);
        if(Directory.Exists(Root)) {
            string marker=Path.Combine(Root,"studio-install.txt");
            if(!File.Exists(marker)||File.ReadAllText(marker)!=Marker+"\n"+Root) throw new IOException("This folder already exists and is not a Studio installation. Nothing was changed.");
            NoLinks(marker); NoLinks(Versions); NoLinks(ActiveFile); NoLinks(PreviousFile);
        } else {
            if(!creating) throw new IOException("Studio is not installed here.");
            Directory.CreateDirectory(Root); File.WriteAllText(Path.Combine(Root,"studio-install.txt"),Marker+"\n"+Root);
        }
    }
    static bool Running()
    {
        Process[] processes=Process.GetProcessesByName(Product);
        try {
            foreach(Process p in processes) {
                // A graphics or utility process can exit between enumeration and
                // reading its executable. Never unlock a live, unidentified copy.
                for(int attempt=0;attempt<3;attempt++) {
                    try {
                        if(p.HasExited) break;
                        if(Within(p.MainModule.FileName,Root)) return true;
                        break;
                    } catch {
                        try { if(p.WaitForExit(100)) break; } catch { return true; }
                        if(attempt==2) return true;
                    }
                }
            }
            return false;
        } finally { foreach(Process p in processes) p.Dispose(); }
    }
    internal static void Run(Action<string> status)
    {
        using(var gate = new Mutex(false,"Local\\BeamlineLabStudio-"+Hash(new MemoryStream(Encoding.UTF8.GetBytes(Root))))) {
            bool locked=false;
            try { try { locked=gate.WaitOne(0); } catch(AbandonedMutexException) { locked=true; } if(!locked) throw new IOException("Another setup is already working in this folder.");
                CheckRoot(!Uninstall && !Rollback); if(Running()) throw new IOException("Close Beamline Lab Studio, then run setup again.");
                if(Uninstall) Remove(status); else if(Rollback) Restore(status); else Install(status);
            } finally { if(locked) gate.ReleaseMutex(); }
        }
    }
    static void Install(Action<string> status)
    {
        status("Checking the offline package…");
        using(Stream z=Resource("payload.zip")) if(Hash(z)!=Build.ZipHash) throw new IOException("Setup payload integrity check failed.");
        string manifest; using(var r=new StreamReader(Resource("payload.txt"))) manifest=r.ReadToEnd();
        var files=ParseManifest(manifest); string stage=Path.Combine(Root,"stage-"+Guid.NewGuid().ToString("N"));
        string dest=VersionPath(Build.Id); string old=File.Exists(ActiveFile)?ReadId(ActiveFile):null;
        string oldPrevious=File.Exists(PreviousFile)?ReadId(PreviousFile):null;
        bool moved=false, activated=false, previousChanged=false;
        Directory.CreateDirectory(stage);
        try {
            status("Preparing your Studio workspace…");
            using(var zip=new ZipArchive(Resource("payload.zip"),ZipArchiveMode.Read)) {
                if(zip.Entries.Count!=files.Count) throw new IOException("Payload and manifest differ.");
                var seen=new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                foreach(var entry in zip.Entries) {
                    string path=SafePath(stage,entry.FullName);
                    if(!files.ContainsKey(entry.FullName)||!seen.Add(entry.FullName)) throw new IOException("Unexpected payload entry.");
                    Directory.CreateDirectory(Path.GetDirectoryName(path));
                    using(Stream input=entry.Open()) using(Stream output=new FileStream(path,FileMode.CreateNew,FileAccess.Write)) input.CopyTo(output);
                    if(HashFile(path)!=files[entry.FullName]) throw new IOException("Payload integrity check failed: "+entry.FullName);
                }
            }
            using(Stream helper=Resource("uninstall.exe")) using(Stream output=File.Create(Path.Combine(stage,"studio-setup.exe"))) helper.CopyTo(output);
            string all=manifest+HashFile(Path.Combine(stage,"studio-setup.exe"))+"\tstudio-setup.exe\n";
            File.WriteAllText(Path.Combine(stage,"studio-files.txt"),all,new UTF8Encoding(false));
            File.WriteAllText(Path.Combine(stage,"studio-version.txt"),Build.Version);
            Verify(stage); Directory.CreateDirectory(Versions);
            if(old==null && Directory.Exists(dest)) { PreflightRemoval(dest); DeleteVerified(dest); }
            if(Directory.Exists(dest)) Verify(dest); else { Directory.Move(stage,dest); moved=true; }
            if(Fail) throw new IOException("Test interruption before activation.");
            status("Creating your launch shortcuts…");
            // Integration is validated before the active pointer changes. Old payloads remain available.
            PreflightLinks();
            if(old!=null && old!=Build.Id) { Atomic(PreviousFile,old); previousChanged=true; }
            Atomic(ActiveFile,Build.Id); activated=true;
            Integrate(dest);
            Atomic(Path.Combine(Root,"desktop.txt"),Desktop?"1":"0");
            Result="Studio is ready. Your learning profile is kept across upgrades.";
        } catch {
            if(activated) { if(old!=null) { Atomic(ActiveFile,old); Desktop=ReadDesktop(); try { Integrate(VersionPath(old)); } catch {} } else { File.Delete(ActiveFile); try { RemoveIntegration(); } catch {} } }
            if(previousChanged) { if(oldPrevious!=null) Atomic(PreviousFile,oldPrevious); else File.Delete(PreviousFile); }
            if(moved) DeleteVerified(dest);
            throw;
        } finally { if(Directory.Exists(stage)) DeleteOwnedStage(stage); }
    }
    // Staging directories are new, unpredictable folders created solely by this operation.
    static void DeleteOwnedStage(string stage) { NoLinks(stage); foreach(string p in Directory.GetFiles(stage,"*",SearchOption.AllDirectories)) NoLinks(p); Directory.Delete(stage,true); }
    static bool DeleteVerified(string dir)
    {
        NoLinks(dir); string record=Path.Combine(dir,"studio-files.txt"); NoLinks(record);
        var files=InstalledManifest(dir); bool retained=false;
        var ownedDirs=new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach(var f in files) for(string p=Path.GetDirectoryName(SafePath(dir,f.Key)); Within(p,dir); p=Path.GetDirectoryName(p)) ownedDirs.Add(p);
        foreach(string p in Directory.GetFiles(dir,"*",SearchOption.AllDirectories)) {
            NoLinks(p); string relative=p.Substring(dir.Length+1).Replace('\\','/');
            if(relative!="studio-files.txt" && relative!="studio-version.txt" && !files.ContainsKey(relative)) retained=true;
        }
        foreach(string p in TreeDirectories(dir)) if(!ownedDirs.Contains(p)) retained=true;
        foreach(var f in files) { string p=SafePath(dir,f.Key); if(File.Exists(p)) { if(String.Equals(p,Self,StringComparison.OrdinalIgnoreCase)) retained=true; else if(HashFile(p)==f.Value) File.Delete(p); else retained=true; } }
        // Never remove unknown files or recursively delete installed folders.
        if(!retained) { File.Delete(record); File.Delete(Path.Combine(dir,"studio-version.txt")); }
        var directories=new List<string>(ownedDirs); directories.Sort(delegate(string a,string b){return b.Length.CompareTo(a.Length);});
        foreach(string p in directories) if(Directory.Exists(p)&&Directory.GetFileSystemEntries(p).Length==0) Directory.Delete(p);
        if(Directory.GetFileSystemEntries(dir).Length==0) Directory.Delete(dir); return Directory.Exists(dir);
    }
    static IEnumerable<string> TreeDirectories(string dir) { foreach(string p in Directory.GetDirectories(dir)) { NoLinks(p); yield return p; foreach(string child in TreeDirectories(p)) yield return child; } }
    static void PreflightRemoval(string dir) {
        var files=InstalledManifest(dir);
        var dirs=new List<string>(TreeDirectories(dir)); dirs.Add(dir);
        // Enumerate the complete tree for links/readability, but never open unknown
        // user files. Changed tracked files are retained and need no write access.
        foreach(string d in dirs) foreach(string p in Directory.GetFiles(d)) NoLinks(p);
        foreach(var entry in files) {
            string p=SafePath(dir,entry.Key);
            if(File.Exists(p) && !String.Equals(p,Self,StringComparison.OrdinalIgnoreCase) && HashFile(p)==entry.Value)
                using(var f=new FileStream(p,FileMode.Open,FileAccess.ReadWrite,FileShare.None)) {}
        }
    }
    static void Restore(Action<string> status)
    {
        status("Verifying the previous desktop build…"); string previous=ReadId(PreviousFile), current=ReadId(ActiveFile); Verify(VersionPath(previous)); PreflightLinks(); Desktop=ReadDesktop();
        try { Atomic(ActiveFile,previous); Integrate(VersionPath(previous)); Atomic(PreviousFile,current); }
        catch { Atomic(ActiveFile,current); try { Integrate(VersionPath(current)); } catch {} throw; }
        Result="Previous desktop build restored. Your profile is unchanged.";
    }
    static void Remove(Action<string> status)
    {
        status("Removing Studio program files…"); PreflightLinks();
        // Validate all records first, so malformed metadata cannot produce partial deletion.
        foreach(string dir in Directory.GetDirectories(Versions)) { CheckId(Path.GetFileName(dir)); NoLinks(dir); PreflightRemoval(dir); }
        bool retained=false;
        foreach(string dir in Directory.GetDirectories(Versions)) retained=DeleteVerified(dir)||retained;
        RemoveIntegration();
        if(File.Exists(ActiveFile)) File.Delete(ActiveFile); if(File.Exists(PreviousFile)) File.Delete(PreviousFile);
        if(File.Exists(Path.Combine(Root,"desktop.txt"))) File.Delete(Path.Combine(Root,"desktop.txt"));
        if(Directory.Exists(Versions)&&Directory.GetFileSystemEntries(Versions).Length==0) Directory.Delete(Versions);
        if(!retained && Directory.GetFileSystemEntries(Root).Length==1) { File.Delete(Path.Combine(Root,"studio-install.txt")); Directory.Delete(Root); }
        Result=retained?"Studio removed. Changed or added files were retained. Your learning profile is also retained.":"Studio removed. Your learning profile is retained for a future install.";
    }
    internal static bool ReadDesktop() { string p=Path.Combine(Root,"desktop.txt"); NoLinks(p); return !File.Exists(p)||File.ReadAllText(p)=="1"; }
    static string[] Links { get { if(TestRoot!=null) { string d=TestRoot+"-integration"; return new string[]{Path.Combine(d,"Start.lnk"),Path.Combine(d,"Desktop.lnk")}; } return new string[]{Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs),Product+".lnk"),Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory),Product+".lnk")}; } }
    static object Shortcut(string path) { Type t=Type.GetTypeFromProgID("WScript.Shell"); object shell=Activator.CreateInstance(t); return t.InvokeMember("CreateShortcut",BindingFlags.InvokeMethod,null,shell,new object[]{path}); }
    static string Target(object link) { return (string)link.GetType().InvokeMember("TargetPath",BindingFlags.GetProperty,null,link,null); }
    static void PreflightLinks()
    {
        foreach(string path in Links) { NoLinks(path); if(File.Exists(path) && !Within(Target(Shortcut(path)),Versions)) throw new IOException("An unrelated shortcut already uses the Studio name: "+path); }
        if(TestRoot!=null) return;
        using(var key=Registry.CurrentUser.OpenSubKey(RegPath)) if(key!=null && !String.Equals(key.GetValue("InstallLocation") as string,Root,StringComparison.OrdinalIgnoreCase)) throw new IOException("An unrelated application already uses the Studio uninstall record.");
    }
    static void Integrate(string dir)
    {
        for(int i=0;i<Links.Length;i++) { string path=Links[i]; if(i==1&&!Desktop) { if(File.Exists(path)&&Within(Target(Shortcut(path)),Versions)) File.Delete(path); continue; } Directory.CreateDirectory(Path.GetDirectoryName(path)); object link=Shortcut(path); Type t=link.GetType(); t.InvokeMember("TargetPath",BindingFlags.SetProperty,null,link,new object[]{Path.Combine(dir,Product+".exe")}); t.InvokeMember("WorkingDirectory",BindingFlags.SetProperty,null,link,new object[]{dir}); t.InvokeMember("Description",BindingFlags.SetProperty,null,link,new object[]{"Your radiotherapy learning studio"}); t.InvokeMember("Save",BindingFlags.InvokeMethod,null,link,null); }
        if(TestRoot!=null) { File.WriteAllText(Path.Combine(Path.GetDirectoryName(Links[0]),"registration.txt"),File.ReadAllText(Path.Combine(dir,"studio-version.txt"))); return; }
        using(var key=Registry.CurrentUser.CreateSubKey(RegPath)) { key.SetValue("DisplayName",Product); key.SetValue("DisplayVersion",File.ReadAllText(Path.Combine(dir,"studio-version.txt"))+" desktop build"); key.SetValue("InstallLocation",Root); key.SetValue("DisplayIcon",Path.Combine(dir,Product+".exe")); key.SetValue("UninstallString","\""+Path.Combine(dir,"studio-setup.exe")+"\" /uninstall"); key.SetValue("QuietUninstallString","\""+Path.Combine(dir,"studio-setup.exe")+"\" /quiet /uninstall"); key.SetValue("NoModify",1); key.SetValue("NoRepair",1); }
    }
    static void RemoveIntegration() { foreach(string path in Links) if(File.Exists(path) && Within(Target(Shortcut(path)),Versions)) File.Delete(path); if(TestRoot!=null) { string p=Path.Combine(Path.GetDirectoryName(Links[0]),"registration.txt"); if(File.Exists(p)) File.Delete(p); return; } Registry.CurrentUser.DeleteSubKey(RegPath,false); }
    [STAThread] static int Main(string[] args)
    {
        try {
            int waitParent=0;
#if UNINSTALL_HELPER
            Uninstall=true;
#endif
            for(int i=0;i<args.Length;i++) {
                switch(args[i].ToLowerInvariant()) {
                    case "/no-desktop": Desktop=false; DesktopSpecified=true; break; case "/quiet": Quiet=true; break; case "/uninstall": Uninstall=true; break; case "/rollback": Rollback=true; break;
                    case "/test-root": if(++i==args.Length) throw new IOException("Missing test root."); TestRoot=Absolute(args[i]); break;
                    case "/fail-before-activate": Fail=true; break;
                    case "/wait-parent": if(++i==args.Length || !Int32.TryParse(args[i],out waitParent)) throw new IOException("Invalid handoff."); break;
                    default: throw new IOException("Unknown setup argument.");
                }
            }
            if(!Environment.Is64BitOperatingSystem) throw new IOException("Studio requires 64-bit Windows.");
            if(TestRoot!=null) {
                string workspace=Path.GetDirectoryName(TestRoot); NoLinks(TestRoot);
                if(!Regex.IsMatch(workspace,@"\\lab\\local\\desktop\\setup\\run-[a-f0-9]{32}$",RegexOptions.IgnoreCase) || !Regex.IsMatch(Path.GetFileName(TestRoot),"^install-[a-f0-9]{32}$")) throw new IOException("Test root must be a new isolated install folder in lab/local/desktop/setup/run-<GUID>.");
                string marker=Path.Combine(workspace,".studio-test-workspace"); NoLinks(marker);
                if(!File.Exists(marker)||File.ReadAllText(marker)!="Beamline Lab Studio isolated test workspace v1") throw new IOException("Missing isolated test workspace marker.");
                if(waitParent==0 && !String.Equals(Path.GetDirectoryName(Self),workspace,StringComparison.OrdinalIgnoreCase) && !Within(Self,TestRoot)) throw new IOException("Run a byte-identical setup copy from the isolated test workspace.");
                Root=TestRoot;
            }
            else Root=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Programs",Product);
            if(Fail && TestRoot==null) throw new IOException("Failure injection is allowed only in isolated tests.");
            if(waitParent!=0) { try { using(Process parent=Process.GetProcessById(waitParent)) { if(!parent.WaitForExit(30000)) throw new IOException("The first uninstaller is still running."); } } catch(ArgumentException) {} }
            if(Quiet) { if(!DesktopSpecified && File.Exists(ActiveFile)) Desktop=ReadDesktop(); Run(delegate(string s){}); return 0; }
            Application.EnableVisualStyles(); Application.SetCompatibleTextRenderingDefault(false); Application.Run(new Wizard()); return Wizard.ExitCode;
        } catch(Exception e) { Result=e.Message; if(!Quiet) MessageBox.Show(e.Message,Product+" setup",MessageBoxButtons.OK,MessageBoxIcon.Error); return 2; }
    }
}

sealed class Wizard : Form
{
    internal static int ExitCode=1;
    readonly Color ink=Color.FromArgb(16,24,31), teal=Color.FromArgb(98,230,207), light=Color.FromArgb(236,243,245), muted=Color.FromArgb(157,176,186);
    Label heading, body, status; Button next, cancel; CheckBox shortcut, launch; ProgressBar progress; bool done, busy;
    float layoutScale;
    public Wizard() : this(0,Size.Empty) {}
    // The explicit viewport also lets the read-only renderer exercise DPI and small screens.
    internal Wizard(float dpiScale,Size viewport)
    {
        AutoScaleMode=AutoScaleMode.None;
        if(dpiScale<=0) using(Graphics g=CreateGraphics()) dpiScale=g.DpiX/96f;
        if(viewport.IsEmpty) viewport=Screen.FromPoint(Cursor.Position).WorkingArea.Size;
        // Reserve room for the window frame and taskbar; shrink the entire composition together.
        layoutScale=Math.Min(dpiScale,Math.Min((viewport.Width-32f)/960f,(viewport.Height-80f)/600f));
        layoutScale=Math.Max(0.5f,layoutScale);
        Text="Beamline Lab Studio • Setup"; ClientSize=new Size(S(960),S(600)); FormBorderStyle=FormBorderStyle.FixedSingle; MaximizeBox=false; StartPosition=FormStartPosition.CenterScreen; BackColor=ink; ForeColor=light; Font=UiFont(14);
        try { Icon=Icon.ExtractAssociatedIcon(Assembly.GetExecutingAssembly().Location); } catch {}
        Panel art=new BrandPanel(){Bounds=Box(0,0,320,600),BackColor=Color.FromArgb(20,34,42)}; Controls.Add(art);
        heading=LabelAt(360,54,556,100,StudioSetup.Uninstall?"Remove Beamline Lab Studio":StudioSetup.Rollback?"Restore the previous build":"Install Beamline Lab Studio",34,light);
        body=LabelAt(360,174,556,100,StudioSetup.Uninstall?"Remove the program files from this computer. Your learning profile and progress are retained for a future install.":StudioSetup.Rollback?"Restore the previous verified desktop build. Your learning profile and progress are unchanged.":"Install for your Windows account. Your learning profile and progress are kept across upgrades.",16,muted);
        LabelAt(360,292,556,28,"DESKTOP BUILD  "+Build.Version+"  /  WINDOWS x64",12,teal);
        LabelAt(360,333,556,64,"Program location\n"+StudioSetup.Root,12,muted);
        bool installing=!StudioSetup.Uninstall&&!StudioSetup.Rollback;
        shortcut=new CheckBox(){Text="Add a desktop shortcut",Bounds=Box(360,411,556,28),Checked=installing&&StudioSetup.ReadDesktop(),ForeColor=light,Visible=installing}; Controls.Add(shortcut);
        launch=new CheckBox(){Text="Open Studio when setup finishes",Bounds=Box(360,443,556,28),Checked=installing,ForeColor=light,Visible=installing}; Controls.Add(launch);
        status=LabelAt(360,489,556,37,"For learning and exploration. Not for clinical decisions.",12,muted);
        progress=new ProgressBar(){Bounds=Box(360,478,556,4),Visible=false,Style=ProgressBarStyle.Marquee}; Controls.Add(progress);
        cancel=new Button(){Text="Cancel",Bounds=Box(638,542,112,38),FlatStyle=FlatStyle.Flat,ForeColor=light,BackColor=ink}; cancel.FlatAppearance.BorderColor=Color.FromArgb(65,86,99); cancel.Click+=delegate { Close(); }; Controls.Add(cancel);
        next=new Button(){Text=StudioSetup.Uninstall?"Remove Studio":StudioSetup.Rollback?"Restore build":"Install Studio",Bounds=Box(766,542,150,38),FlatStyle=FlatStyle.Flat,BackColor=teal,ForeColor=ink}; next.FlatAppearance.BorderSize=0; next.Click+=Proceed; Controls.Add(next); AcceptButton=next; CancelButton=cancel;
        FormClosing+=delegate(object sender,FormClosingEventArgs e) { if(busy) e.Cancel=true; };
    }
    int S(float value) { return (int)Math.Round(value*layoutScale); }
    Rectangle Box(int x,int y,int w,int h) { return new Rectangle(S(x),S(y),S(w),S(h)); }
    Font UiFont(float pixels) { return new Font("Segoe UI",pixels*layoutScale,FontStyle.Regular,GraphicsUnit.Pixel); }
    Label LabelAt(int x,int y,int w,int h,string text,float size,Color color) { Label l=new Label(){Bounds=Box(x,y,w,h),Text=text,Font=UiFont(size),ForeColor=color,UseCompatibleTextRendering=false}; Controls.Add(l); return l; }
    void Proceed(object sender,EventArgs e)
    {
        if(done) { if(launch.Checked&&!StudioSetup.Uninstall&&!StudioSetup.Rollback) try { Process.Start(StudioSetup.ActiveExe); } catch(Exception ex) { MessageBox.Show(ex.Message,"Open Studio"); } Close(); return; }
        StudioSetup.Desktop=shortcut.Checked; busy=true; next.Enabled=false; cancel.Enabled=false; shortcut.Enabled=false; launch.Enabled=false; progress.Visible=true;
        var worker=new System.ComponentModel.BackgroundWorker(); worker.DoWork+=delegate { StudioSetup.Run(delegate(string message){ BeginInvoke((Action)delegate { status.Text=message; }); }); };
        worker.RunWorkerCompleted+=delegate(object s,System.ComponentModel.RunWorkerCompletedEventArgs result) {
            busy=false; progress.Visible=false; cancel.Visible=false; next.Enabled=true; done=true;
            if(result.Error!=null) { heading.Text="Setup needs your attention"; body.Text=result.Error.Message; status.Text="Resolve the issue, then run setup again."; launch.Checked=false; launch.Visible=false; next.Text="Close"; ExitCode=2; }
            else { heading.Text=StudioSetup.Uninstall?"Studio removed":StudioSetup.Rollback?"Previous build restored":"Studio installed"; body.Text=StudioSetup.Result; status.Text="For learning and exploration. Not for clinical decisions."; next.Text="Finish"; ExitCode=0; }
        }; worker.RunWorkerAsync();
    }
}
sealed class BrandPanel : Panel
{
    public BrandPanel() { DoubleBuffered=true; }
    protected override void OnPaint(PaintEventArgs e)
    {
        base.OnPaint(e); Graphics g=e.Graphics; var state=g.Save(); g.ScaleTransform(Width/320f,Height/600f); g.SmoothingMode=SmoothingMode.AntiAlias; Color teal=Color.FromArgb(98,230,207);
        using(var font=new Font("Segoe UI",16,FontStyle.Bold,GraphicsUnit.Pixel)) using(var brush=new SolidBrush(teal)) g.DrawString("BEAMLINE  /  LAB",font,brush,32,38);
        using(var font=new Font("Segoe UI",45,FontStyle.Regular,GraphicsUnit.Pixel)) using(var brush=new SolidBrush(Color.FromArgb(236,243,245))) g.DrawString("Studio",font,brush,28,72);
        Stream art=Assembly.GetExecutingAssembly().GetManifestResourceStream("artwork.png");
        if(art!=null) { using(art) using(Image image=Image.FromStream(art)) { float scale=Math.Max(320f/image.Width,260f/image.Height); float w=image.Width*scale,h=image.Height*scale; var saved=g.Save(); g.SetClip(new Rectangle(0,190,320,260)); g.DrawImage(image,(320-w)/2,190+(260-h)/2,w,h); g.Restore(saved); } }
        else {
            using(var pen=new Pen(Color.FromArgb(41,66,75),1)) for(int i=0;i<7;i++) g.DrawEllipse(pen,50+i*13,218+i*13,230-i*26,230-i*26);
            using(var pen=new Pen(teal,2)) { g.DrawLine(pen,0,333,152,333); g.DrawLine(pen,152,333,300,264); g.DrawLine(pen,152,333,300,402); g.DrawEllipse(pen,140,321,24,24); }
        }
        using(var font=new Font("Segoe UI",14,FontStyle.Regular,GraphicsUnit.Pixel)) using(var brush=new SolidBrush(Color.FromArgb(157,176,186))) g.DrawString("Medical physics • Offline",font,brush,new RectangleF(32,500,260,56));
        g.Restore(state);
    }
}
