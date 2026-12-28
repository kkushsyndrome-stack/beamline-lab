param([string]$Source,[string]$Setup)
# Render only: never starts setup Main, shows a window, installs, or reads a user profile.
$ErrorActionPreference='Stop'
$lab=Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$workspace=Join-Path $lab ('local\desktop\setup\wizard-'+[guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $workspace | Out-Null
if(-not $Source) { $Source=Join-Path $lab 'dist\studio\win-unpacked' }
if(-not $Setup) {
  $Setup=Join-Path $workspace 'studio-setup.exe'
  & (Join-Path $lab 'installer\desktop\build.ps1') -Source $Source -Output $Setup -Icon (Join-Path $lab 'desktop\assets\studio.ico') -Artwork (Join-Path $lab 'desktop\assets\setup-art.png') | ConvertTo-Json | Set-Content (Join-Path $workspace 'build.json')
}
$Setup=(Resolve-Path -LiteralPath $Setup).Path
$harness=@'
using System;
using System.IO;
using System.Drawing;
using System.Reflection;
using System.Windows.Forms;
class WizardRender {
 [System.Runtime.InteropServices.DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr handle);
 static int checks;
 static void Check(bool b,string s) { if(!b) throw new Exception(s); checks++; }
 static void Set(Type t,string n,object v) { t.GetField(n,BindingFlags.Static|BindingFlags.NonPublic).SetValue(null,v); }
 static Control Field(Form f,string n) { return (Control)f.GetType().GetField(n,BindingFlags.Instance|BindingFlags.NonPublic).GetValue(f); }
 [STAThread] static int Main(string[] args) {
  try {
   Application.EnableVisualStyles(); Application.SetCompatibleTextRenderingDefault(false);
   Assembly a=Assembly.LoadFrom(args[0]); Type setup=a.GetType("StudioSetup"), wizard=a.GetType("Wizard");
   using(Stream art=a.GetManifestResourceStream("artwork.png")) using(var expected=File.OpenRead(args[2])) {
    Check(art!=null,"real artwork missing"); Check(art.Length==expected.Length,"artwork length differs");
    int b; bool same=true; while((b=expected.ReadByte())!=-1) if(art.ReadByte()!=b) same=false;
    Check(same,"artwork differs");
   }
   Set(setup,"Root",Path.Combine(args[1],"read-only-install-root"));
   float[] dpi={1f,1.25f,1.5f,2f,1.5f,2f}; Size[] view={new Size(1920,1080),new Size(1920,1080),new Size(1920,1080),new Size(2560,1440),new Size(1024,768),new Size(800,600)};
   using(var log=new StreamWriter(Path.Combine(args[1],"layout.tsv"))) {
    log.WriteLine("mode\tdpi\tviewport\tclient\tchecks");
    for(int i=0;i<dpi.Length;i++) for(int mode=0;mode<3;mode++) {
     Set(setup,"Uninstall",mode==1); Set(setup,"Rollback",mode==2);
     using(Form f=(Form)Activator.CreateInstance(wizard,BindingFlags.Instance|BindingFlags.NonPublic,null,new object[]{dpi[i],view[i]},null)) {
      // Create an invisible native handle, then enable only the managed visible flag.
      // This permits DrawToBitmap to include children without ever calling Show.
      IntPtr hiddenHandle=f.Handle;
      typeof(Control).GetMethod("SetState",BindingFlags.Instance|BindingFlags.NonPublic).Invoke(f,new object[]{2,true});
      f.CreateControl(); f.PerformLayout();
      Check(!IsWindowVisible(hiddenHandle),"rendering window must stay invisible");
      Check(f.Width<=view[i].Width&&f.Height<=view[i].Height,"window exceeds viewport");
      Check(((CheckBox)Field(f,"launch")).Checked==(mode==0),"launch must be checked only for install");
      string title=mode==0?"Install Beamline Lab Studio":mode==1?"Remove Beamline Lab Studio":"Restore the previous build";
      Check(Field(f,"heading").Text==title,"incorrect heading");
      foreach(Control c in f.Controls) {
       Check(c.Left>=0&&c.Top>=0&&c.Right<=f.ClientSize.Width&&c.Bottom<=f.ClientSize.Height,"control outside client: "+c.Text);
       if(c is Label) {
        Size required=TextRenderer.MeasureText(c.Text,c.Font,new Size(c.Width,Int32.MaxValue),TextFormatFlags.WordBreak|TextFormatFlags.NoPrefix);
        Check(required.Height<=c.Height,"label clipped: "+c.Text+" requires "+required+" in "+c.Size);
       }
       if(c is CheckBox || c is Button) {
        Size required=TextRenderer.MeasureText(c.Text,c.Font);
        Check(required.Height+4<=c.Height,"button height clips: "+c.Text);
        Check(required.Width+(c is CheckBox?24:8)<=c.Width,"button width clips: "+c.Text);
       }
      }
      Control previous=null;
      foreach(string n in new string[]{"heading","body","shortcut","launch","progress","status","next"}) {
       Control c=Field(f,n); if(previous!=null) Check(previous.Bottom<=c.Top,"vertical overlap: "+n); previous=c;
      }
      using(var bitmap=new Bitmap(f.Width,f.Height)) {
       f.DrawToBitmap(bitmap,new Rectangle(Point.Empty,bitmap.Size));
       var colors=new System.Collections.Generic.HashSet<int>();
       for(int y=bitmap.Height/3;y<bitmap.Height*3/4;y+=3) for(int x=10;x<f.ClientSize.Width/3-10;x+=3) colors.Add(bitmap.GetPixel(x,y).ToArgb());
       Check(colors.Count>30,"artwork did not render");
       Check(!IsWindowVisible(hiddenHandle),"rendering made a window visible");
       bitmap.Save(Path.Combine(args[1],"wizard-"+mode+"-"+(int)(dpi[i]*100)+"-"+view[i].Width+"x"+view[i].Height+".png"));
      }
      log.WriteLine(mode+"\t"+dpi[i]+"\t"+view[i]+"\t"+f.ClientSize+"\tPASS");
     }
    }
   }
   File.WriteAllText(Path.Combine(args[1],"result.txt"),"PASS: "+checks+" assertions; 18 renderings. No setup operations or visible windows.");
   Console.WriteLine("PASS: "+checks+" assertions; 18 renderings"); return 0;
  } catch(Exception e) { Console.Error.WriteLine(e); return 1; }
 }
}
'@
$harnessPath=Join-Path $workspace 'WizardRender.cs'
[IO.File]::WriteAllText($harnessPath,$harness)
$csc=Join-Path $env:SystemRoot 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$exe=Join-Path $workspace 'WizardRender.exe'
& $csc /nologo /target:exe /platform:x64 ('/out:'+$exe) /reference:System.Windows.Forms.dll /reference:System.Drawing.dll ('/win32manifest:'+(Join-Path $lab 'installer\desktop\app.manifest')) $harnessPath
if($LASTEXITCODE -ne 0) { throw 'Rendering harness compilation failed.' }
& $exe $Setup $workspace (Join-Path $lab 'desktop\assets\setup-art.png')
if($LASTEXITCODE -ne 0) { throw "Rendering checks failed. Evidence: $workspace" }
Write-Output "Evidence: $workspace"
