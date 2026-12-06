package main

import (
 "archive/zip"
 "crypto/sha256"
 "encoding/hex"
 "encoding/json"
 "errors"
 "fmt"
 "io/fs"
 "regexp"
)

const assetManifestName = "host-assets.json"
var assetPath = regexp.MustCompile(`^assets/[A-Za-z0-9._-]+\.(js|css|woff2?|png|webp|svg|ico|json)$`)
var assetTop = map[string]bool{"index.html":true,"sw.js":true,"preview-info.json":true,".nojekyll":true,"authoring-kit.zip":true,"qr-code-license.txt":true,"character-rules-notice.txt":true,"geometry-notices.txt":true}
type assetRecord struct {
 Path string `json:"path"`
 Bytes int64 `json:"bytes"`
 SHA256 string `json:"sha256"`
}
type assetInventory struct {
 Format string `json:"format"`
 Commit string `json:"commit"`
 Files []assetRecord `json:"files"`
}
func verifyAssetArchive(z *zip.Reader) (string,error) {
 const maxTotal=64*1024*1024
 const maxEntry=32*1024*1024
 entries:=map[string]*zip.File{}
 var total uint64
 for _,f:=range z.File {
  if _,ok:=entries[f.Name];ok||!f.Mode().IsRegular()||f.Name!=assetManifestName&&!assetTop[f.Name]&&!assetPath.MatchString(f.Name) {return "",errors.New("Unexpected or duplicate packaged asset")}
  if f.UncompressedSize64>maxEntry||total+f.UncompressedSize64>maxTotal||len(entries)>=1025 {return "",errors.New("Packaged asset limit")}
  total+=f.UncompressedSize64; entries[f.Name]=f
 }
 if entries[assetManifestName]==nil||entries[assetManifestName].UncompressedSize64>1024*1024 {return "",errors.New("Missing packaged asset inventory")}
 raw,e:=fs.ReadFile(z,assetManifestName)
 var inventory assetInventory
 if e!=nil||json.Unmarshal(raw,&inventory)!=nil||inventory.Format!="sc-host-assets-v1"||!commitID.MatchString(inventory.Commit)||len(inventory.Files)!=len(entries)-1 {return "",errors.New("Invalid packaged asset inventory")}
 verified:=map[string]string{}
 for _,row:=range inventory.Files {
  f:=entries[row.Path]
  if row.Path==assetManifestName||f==nil||verified[row.Path]!=""||row.Bytes<0||uint64(row.Bytes)!=f.UncompressedSize64||!digest.MatchString(row.SHA256) {return "",errors.New("Invalid packaged asset record")}
  data,e:=fs.ReadFile(z,row.Path)
  h:=sha256.Sum256(data)
  if e!=nil||int64(len(data))!=row.Bytes||hex.EncodeToString(h[:])!=row.SHA256 {return "",fmt.Errorf("Packaged asset mismatch: %s",row.Path)}
  verified[row.Path]=row.SHA256
 }
 var meta struct {Commit string `json:"commit"`; Index string `json:"indexSha256"`}
 raw,e=fs.ReadFile(z,"preview-info.json")
 if e!=nil||json.Unmarshal(raw,&meta)!=nil||meta.Commit!=inventory.Commit||!digest.MatchString(meta.Index)||verified["index.html"]!=meta.Index||verified["sw.js"]==""||verified["authoring-kit.zip"]=="" {return "",errors.New("Packaged candidate metadata differs")}
 return inventory.Commit,nil
}
