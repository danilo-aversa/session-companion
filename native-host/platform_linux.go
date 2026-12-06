package main

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
)

func dataDir() (string, error) {
	p, e := os.UserConfigDir()
	return filepath.Join(p, "SessionCompanionHost"), e
}
func openBrowser(url string) error { return exec.Command("xdg-open", url).Start() }
func notify(message string)        { fmt.Fprintln(os.Stderr, message) }
func install() error               { return fmt.Errorf("Windows installer only") }
func uninstall() error             { return fmt.Errorf("Windows uninstaller only") }
