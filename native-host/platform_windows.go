package main

import (
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"
	"time"
	"unsafe"
)

// Runtime state belongs alongside the executable, including portable mode.
func dataDir() (string, error) {
	self,e:=os.Executable();if e!=nil{return "",e}
	dir,e:=filepath.EvalSymlinks(filepath.Dir(self));if e!=nil{return "",e}
	if e=checkDestination(dir);e!=nil{return "",e}
	return dir,nil
}
func insidePath(dir,root string)bool{
	if root==""{return false};rel,e:=filepath.Rel(root,dir)
	return e==nil&&(rel=="."||rel!=".."&&!strings.HasPrefix(rel,".."+string(os.PathSeparator))&&!filepath.IsAbs(rel))
}
func checkDestination(dir string)error{
	if !filepath.IsAbs(dir){return errors.New("Choose an absolute installation directory")}
	for _,key:=range []string{"LOCALAPPDATA","APPDATA"}{
		p:=os.Getenv(key);if p!=""&&insidePath(dir,filepath.Dir(p)){return errors.New("AppData is not an allowed Host directory. Choose another location.")}
	}
	return nil
}
func windowsPS(script string)(string,error){
	c:=exec.Command(sys(`WindowsPowerShell\v1.0\powershell.exe`),"-NoProfile","-STA","-Command",script)
	c.SysProcAttr=&syscall.SysProcAttr{HideWindow:true};b,e:=c.Output()
	return strings.TrimSpace(string(b)),e
}
func installedLocation()(string,error){
	return windowsPS(`$ErrorActionPreference='Stop'; [Console]::OutputEncoding=[Text.UTF8Encoding]::new($false); $k='HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\SessionCompanionHost'; if(Test-Path -LiteralPath $k){[Console]::Write((Get-ItemProperty -LiteralPath $k -Name InstallLocation).InstallLocation)}`)
}
func chooseInstallDir()(string,error){
	existing,e:=installedLocation();if e!=nil{return "",e}
	if existing!=""{
		dir,e:=filepath.EvalSymlinks(existing);if e!=nil{return "",errors.New("Existing installation must be removed before choosing a new directory")}
		if e=checkDestination(dir);e!=nil{return "",errors.New("Uninstall the old AppData installation first, then run Setup again. Game data is not removed.")}
		if box("Update the existing installation at:\n"+dir+"\n\nTo move it, uninstall the existing Host first.",0x41)!=1{return "",nil}
		return dir,nil
	}
	dir,e:=windowsPS(`$ErrorActionPreference='Stop'; [Console]::OutputEncoding=[Text.UTF8Encoding]::new($false); Add-Type -AssemblyName System.Windows.Forms; $d=New-Object System.Windows.Forms.FolderBrowserDialog; $d.Description='Choose an empty dedicated Session Companion Host installation folder (any drive)'; $d.ShowNewFolderButton=$true; try{if($d.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK){[Console]::Write($d.SelectedPath)}}finally{$d.Dispose()}`)
	if e!=nil||dir==""{return dir,e};dir,e=filepath.EvalSymlinks(dir);if e!=nil{return "",e}
	if e=checkDestination(dir);e!=nil{return "",e}
	rows,e:=os.ReadDir(dir);if e!=nil{return "",e};if len(rows)!=0{return "",errors.New("Choose or create an empty dedicated installation folder. No files have been overwritten.")}
	if box("Install Session Companion Host in:\n"+dir,0x41)!=1{return "",nil}
	return dir,nil
}
func sys(name string) string { return filepath.Join(os.Getenv("SystemRoot"), "System32", name) }
func reg(args ...string) error {
	c := exec.Command(sys("reg.exe"), args...)
	c.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
	return c.Run()
}
func openBrowser(url string) error {
	c := exec.Command(sys("rundll32.exe"), "url.dll,FileProtocolHandler", url)
	c.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
	return c.Start()
}
func box(message string, flags uintptr) uintptr {
	p, _ := syscall.UTF16PtrFromString(message)
	title, _ := syscall.UTF16PtrFromString("Session Companion Host")
	v, _, _ := syscall.NewLazyDLL("user32.dll").NewProc("MessageBoxW").Call(0, uintptr(unsafe.Pointer(p)), uintptr(unsafe.Pointer(title)), flags)
	return v
}
func notify(message string) { box(message, 0x40) }
func stopExisting(dir string) error {
	b, _ := os.ReadFile(filepath.Join(dir, "instance-token"))
	if digest.MatchString(string(b)) && instance(string(b), false) {
		if !instance(string(b), true) { return errors.New("Running Host could not be stopped; close it and retry") }
		for i := 0; i < 20; i++ {
			time.Sleep(150 * time.Millisecond)
			if !instance(string(b), false) {
				return nil
			}
		}
		return errors.New("Host did not stop; close it and retry")
	}
	return nil
}
// Stage and sync a complete image before replacing it. The just-stopped
// process or antivirus can briefly retain the destination file on Windows.
func replaceExecutable(dst string, b []byte) error {
 f,e:=os.CreateTemp(filepath.Dir(dst),".host-update-*.tmp")
 if e!=nil{return e}
 name:=f.Name();defer os.Remove(name)
 if _,e=f.Write(b);e!=nil{_ = f.Close();return e}
 if e=f.Sync();e!=nil{_ = f.Close();return e}
 if e=f.Close();e!=nil{return e}
 for i:=0;i<20;i++{if e=os.Rename(name,dst);e==nil{actual,err:=os.ReadFile(dst);if err!=nil||hash(string(actual))!=hash(string(b)){return errors.New("Installed executable readback differs")};return nil};time.Sleep(150*time.Millisecond)}
 return errors.New("Could not replace the Host executable; close Host and retry: "+e.Error())
}
func install() error {
	if box("Install Session Companion Host for this Windows user?\n\nNo data folder will be modified. Allow private network access if Windows Firewall asks; do not allow public networks.", 0x41) != 1 {
		return nil
	}
	dir, e := chooseInstallDir()
	if e != nil {return e}
	if dir==""{return nil}
	if e = stopExisting(dir); e != nil {
		return e
	}
	self, e := os.Executable()
	if e != nil {
		return e
	}
	b, e := os.ReadFile(self)
	if e != nil {
		return e
	}
	dst := filepath.Join(dir, "SessionCompanionHost.exe")
	if self != dst {
		if e = replaceExecutable(dst, b); e != nil { return e }
	}
	key := `HKCU\Software\Classes\sessioncompanion`
	cmd := `"` + dst + `" "%1"`
	for _, args := range [][]string{{"add", key, "/ve", "/d", "URL:Session Companion Host", "/f"}, {"add", key, "/v", "URL Protocol", "/d", "", "/f"}, {"add", key + `\shell\open\command`, "/ve", "/d", cmd, "/f"}} {
		if e = reg(args...); e != nil {
			return e
		}
	}
	uninstaller := filepath.Join(dir, "Uninstall.exe")
	if e = replaceExecutable(uninstaller, b); e != nil {
		return e
	}
	un := `HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\SessionCompanionHost`
	for _, v := range [][2]string{{"DisplayName", "Session Companion Host"}, {"UninstallString", `"` + uninstaller + `" --uninstall`}, {"InstallLocation", dir}, {"Publisher", "Session Companion"}} {
		if e = reg("add", un, "/v", v[0], "/d", v[1], "/f"); e != nil {
			return e
		}
	}
	appData := os.Getenv("APPDATA")
	if appData == "" {
		return errors.New("APPDATA unavailable")
	}
	menu := filepath.Join(appData, "Microsoft", "Windows", "Start Menu", "Programs", "Session Companion Host.lnk")
	if e = os.MkdirAll(filepath.Dir(menu), 0700); e != nil {
		return e
	}
	// The URI only starts the server; the local shortcut opens the app explicitly.
	// Keep the command constant; local paths are data, never PowerShell source.
	ps := exec.Command(sys(`WindowsPowerShell\v1.0\powershell.exe`), "-NoProfile", "-NonInteractive", "-Command", `$ErrorActionPreference='Stop'; $w=New-Object -ComObject WScript.Shell; $s=$w.CreateShortcut($env:SC_HOST_SHORTCUT); $s.TargetPath=$env:SC_HOST_EXE; $s.WorkingDirectory=$env:SC_HOST_DIR; $s.Save()`)
	ps.Env = append(os.Environ(), "SC_HOST_SHORTCUT="+menu, "SC_HOST_EXE="+dst, "SC_HOST_DIR="+dir)
	ps.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
	if e = ps.Run(); e != nil {
		return errors.New("Could not create the local Host shortcut: " + e.Error())
	}
	_ = os.Remove(filepath.Join(filepath.Dir(menu), "Session Companion Host.url"))
	notify("Installed. Open Session Companion Host from Start or click Start local server on the website.")
	return exec.Command(dst).Start()
}
func uninstall() error {
	if box("Remove Session Companion Host? Your selected game data folder is not removed.", 0x41) != 1 {
		return nil
	}
	dir, e := dataDir()
	if e != nil {return e}
	registered,e:=installedLocation();if e!=nil{return e}
	if registered==""{return errors.New("No registered Host installation to remove")}
	registered,e=filepath.EvalSymlinks(registered);if e!=nil||!strings.EqualFold(registered,dir){return errors.New("Run the uninstaller from the registered Host installation directory")}
	if e = stopExisting(dir); e != nil {
		return e
	}
	_ = reg("delete", `HKCU\Software\Classes\sessioncompanion`, "/f")
	_ = reg("delete", `HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\SessionCompanionHost`, "/f")
	_ = os.Remove(filepath.Join(os.Getenv("APPDATA"), "Microsoft", "Windows", "Start Menu", "Programs", "Session Companion Host.url"))
	_ = os.Remove(filepath.Join(os.Getenv("APPDATA"), "Microsoft", "Windows", "Start Menu", "Programs", "Session Companion Host.lnk"))
	_ = os.Remove(filepath.Join(dir, "instance-token"))
	exe := filepath.Join(dir, "SessionCompanionHost.exe")
	if e = os.Remove(exe); e != nil && !os.IsNotExist(e) {
		return errors.New("Host executable could not be removed; close it and retry: " + e.Error())
	}
	// The separate uninstaller can remove Host even while its own image is mapped.
	// Remove it on reboot where Windows permits; otherwise report the one remaining file.
	remaining := filepath.Join(dir, "Uninstall.exe")
	if e = os.Remove(remaining); e != nil && !os.IsNotExist(e) {
		p, _ := syscall.UTF16PtrFromString(remaining)
		v, _, _ := syscall.NewLazyDLL("kernel32.dll").NewProc("MoveFileExW").Call(uintptr(unsafe.Pointer(p)), 0, 4)
		if v == 0 {
			notify("Host and registration removed. The standalone uninstaller remains at " + remaining + "; it can be deleted after closing this dialog.")
			return nil
		}
	}

	notify("Host removed. Your game data is unchanged.")
	return nil
}
