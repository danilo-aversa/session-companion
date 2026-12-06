// Package only the complete exact inventory produced by prepare-preview.mjs.
package main

import (
 "archive/zip"
 "crypto/sha256"
 "encoding/hex"
 "encoding/json"
 "fmt"
 "io/fs"
 "os"
 "path/filepath"
 "regexp"
 "strings"
 "time"
)
var safeAsset=regexp.MustCompile(`^assets/[A-Za-z0-9._-]+\.(js|css|woff2?|png|webp|svg|ico|json)$`)
var sha=regexp.MustCompile(`^(?:[a-f0-9]{40}|[a-f0-9]{64})$`)
var digest=regexp.MustCompile(`^[a-f0-9]{64}$`)
type record struct{Path string `json:"path"`;Bytes int64 `json:"bytes"`;SHA256 string `json:"sha256"`}
type inventory struct{Format string `json:"format"`;Commit string `json:"commit"`;Files []record `json:"files"`}
func must(e error){if e!=nil{panic(e)}}
func hash(b []byte)string{h:=sha256.Sum256(b);return hex.EncodeToString(h[:])}
func read(path string,max int64)[]byte{
 info,e:=os.Lstat(path);must(e)
 if !info.Mode().IsRegular()||info.Size()>max{panic("Invalid asset "+path)}
 b,e:=os.ReadFile(path);must(e);if int64(len(b))!=info.Size(){panic("Asset changed "+path)};return b
}
func main(){
 if len(os.Args)!=5{panic("usage: pack <dist> <exact candidate> <assets.zip> <candidate.json>")}
 dist,candidate,out,manifest:=os.Args[1],os.Args[2],os.Args[3],os.Args[4]
 if !sha.MatchString(candidate){panic("Invalid exact candidate")}
 var reviewed inventory
 must(json.Unmarshal(read(manifest,1024*1024),&reviewed))
 if reviewed.Format!="sc-local-preview-v1"||reviewed.Commit!=candidate||len(reviewed.Files)>1028{panic("Staged candidate mismatch")}
 expected:=map[string]record{}
 for _,row:=range reviewed.Files{
  if !strings.HasPrefix(row.Path,"dist/"){continue}
  path:=strings.TrimPrefix(row.Path,"dist/")
  if path=="preview-info.json"||expected[path].Path!=""||row.Bytes<0||row.Bytes>32*1024*1024||!digest.MatchString(row.SHA256){panic("Invalid staged inventory")}
  expected[path]=row
 }
 var meta struct{Commit string `json:"commit"`;Index string `json:"indexSha256"`;Classification string `json:"classification"`}
 metaBytes:=read(filepath.Join(dist,"preview-info.json"),4096);must(json.Unmarshal(metaBytes,&meta))
 if meta.Commit!=candidate||meta.Classification!="native-host-candidate-not-release"||!digest.MatchString(meta.Index)||expected["index.html"].SHA256!=meta.Index||expected["sw.js"].Path==""||expected["authoring-kit.zip"].Path==""{panic("Candidate metadata differs")}
 top:=map[string]bool{"index.html":true,"sw.js":true,"preview-info.json":true,".nojekyll":true,"authoring-kit.zip":true,"qr-code-license.txt":true,"character-rules-notice.txt":true,"geometry-notices.txt":true}
 f,e:=os.CreateTemp(filepath.Dir(out),".host-assets-*.zip");must(e)
 tmp:=f.Name();defer os.Remove(tmp);defer f.Close()
 z:=zip.NewWriter(f)
 write:=func(path string,data []byte){
  header:=&zip.FileHeader{Name:path,Method:zip.Deflate};header.SetModTime(time.Date(2026,1,1,0,0,0,0,time.UTC));header.SetMode(0644)
  w,e:=z.CreateHeader(header);must(e);n,e:=w.Write(data);must(e);if n!=len(data){panic("Incomplete ZIP write")}
 }
 packed:=inventory{Format:"sc-host-assets-v1",Commit:candidate,Files:[]record{}}
 seen:=map[string]bool{};var total int64
 must(filepath.WalkDir(dist,func(path string,d fs.DirEntry,e error)error{
  if e!=nil{return e}
  rel,e:=filepath.Rel(dist,path);if e!=nil{return e};rel=filepath.ToSlash(rel)
  if d.IsDir(){if rel!="."&&rel!="assets"{return fmt.Errorf("Unexpected directory %s",rel)};return nil}
  if !top[rel]&&!safeAsset.MatchString(rel){return fmt.Errorf("Unexpected asset %s",rel)}
  if len(packed.Files)>=1024{return fmt.Errorf("Asset count limit")}
  data:=read(path,32*1024*1024);sum:=hash(data);size:=int64(len(data))
  if rel=="preview-info.json"{if sum!=hash(metaBytes){return fmt.Errorf("Metadata changed")}}else{
   row,ok:=expected[rel];if !ok||row.Bytes!=size||row.SHA256!=sum{return fmt.Errorf("Staged asset mismatch %s",rel)}
   seen[rel]=true
  }
  total+=size;if total>64*1024*1024{return fmt.Errorf("Asset byte limit")}
  write(rel,data);packed.Files=append(packed.Files,record{Path:rel,Bytes:size,SHA256:sum});return nil
 }))
 if len(seen)!=len(expected){panic("Missing staged asset")}
 data,e:=json.Marshal(packed);must(e);if len(data)>1024*1024||total+int64(len(data))>64*1024*1024{panic("Inventory limit")}
 write("host-assets.json",data);must(z.Close());must(f.Sync());must(f.Close());must(os.Rename(tmp,out))
 fmt.Printf("Packaged %d verified assets (%d bytes), candidate %s\n",len(packed.Files),total,candidate)
}
