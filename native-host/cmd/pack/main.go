// Package the exact, preverified public dist. No arbitrary directory or private data.
package main

import (
	"archive/zip"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"time"
)

var safeAsset = regexp.MustCompile(`^assets/[A-Za-z0-9._-]+\.(js|css|woff2?|png|webp|svg|ico|json)$`)
var sha = regexp.MustCompile(`^(?:[a-f0-9]{40}|[a-f0-9]{64})$`)

func must(e error) {
	if e != nil {
		panic(e)
	}
}
func main() {
	if len(os.Args) != 4 {
		panic("usage: pack <dist> <exact candidate> <assets.zip>")
	}
	dist, candidate, out := os.Args[1], os.Args[2], os.Args[3]
	if !sha.MatchString(candidate) {
		panic("Invalid exact candidate")
	}
	metaBytes, e := os.ReadFile(filepath.Join(dist, "preview-info.json"))
	must(e)
	var meta struct {
		Commit string `json:"commit"`
		Index  string `json:"indexSha256"`
	}
	must(json.Unmarshal(metaBytes, &meta))
	if meta.Commit != candidate {
		panic("Candidate mismatch")
	}
	index, e := os.ReadFile(filepath.Join(dist, "index.html"))
	must(e)
	h := sha256.Sum256(index)
	if hex.EncodeToString(h[:]) != meta.Index {
		panic("Index hash differs")
	}
	tmp := out + ".tmp"
	f, e := os.Create(tmp)
	must(e)
	defer os.Remove(tmp)
	z := zip.NewWriter(f)
	count, total := 0, int64(0)
	top := map[string]bool{"index.html": true, "sw.js": true, "preview-info.json": true, ".nojekyll": true, "authoring-kit.zip": true, "qr-code-license.txt": true, "character-rules-notice.txt": true, "geometry-notices.txt": true}
	must(filepath.WalkDir(dist, func(path string, d fs.DirEntry, e error) error {
		if e != nil {
			return e
		}
		rel, e := filepath.Rel(dist, path)
		if e != nil {
			return e
		}
		rel = filepath.ToSlash(rel)
		if d.IsDir() {
			if rel != "." && rel != "assets" {
				return fmt.Errorf("Unexpected directory %s", rel)
			}
			return nil
		}
		info, e := d.Info()
		if e != nil {
			return e
		}
		if !info.Mode().IsRegular() || !top[rel] && !safeAsset.MatchString(rel) {
			return fmt.Errorf("Unexpected asset %s", rel)
		}
		count++
		total += info.Size()
		if count > 1024 || info.Size() > 32*1024*1024 || total > 64*1024*1024 {
			return fmt.Errorf("Asset limit")
		}
		header := &zip.FileHeader{Name: rel, Method: zip.Deflate}
		header.SetModTime(time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC))
		header.SetMode(0644)
		w, e := z.CreateHeader(header)
		if e != nil {
			return e
		}
		src, e := os.Open(path)
		if e != nil {
			return e
		}
		defer src.Close()
		n, e := io.Copy(w, io.LimitReader(src, info.Size()+1))
		if e != nil || n != info.Size() {
			return fmt.Errorf("Asset changed %s", rel)
		}
		return nil
	}))
	must(z.Close())
	must(f.Sync())
	must(f.Close())
	must(os.Rename(tmp, out))
	fmt.Printf("Packaged %d assets (%d bytes), candidate %s\n", count, total, candidate)
}
