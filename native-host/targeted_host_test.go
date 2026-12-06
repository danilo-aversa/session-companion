package main

import (
 "archive/zip"
 "bytes"
 "io"
 "net"
 "net/http"
 "strings"
 "testing"
 "time"
)

// On-demand only: go test -run 'TestVerifiedEmbeddedInventory|TestBoundedListenerStopsWhileFull|TestPrivateListenerReconciles' .
func TestVerifiedEmbeddedInventory(t *testing.T){
 z,e:=zip.NewReader(bytes.NewReader(archive),int64(len(archive)));if e!=nil{t.Fatal(e)}
 if _,e=verifyAssetArchive(z);e!=nil{t.Fatal(e)}
 var out bytes.Buffer;w:=zip.NewWriter(&out);changed:=false
 for _,f:=range z.File{
  r,e:=f.Open();if e!=nil{t.Fatal(e)};data,e:=io.ReadAll(r);_ = r.Close();if e!=nil{t.Fatal(e)}
  if !changed&&strings.HasPrefix(f.Name,"assets/")&&strings.HasSuffix(f.Name,".js"){data=append(data,[]byte("\n// changed")...);changed=true}
  h:=&zip.FileHeader{Name:f.Name,Method:zip.Deflate};h.SetMode(0644);p,e:=w.CreateHeader(h);if e!=nil{t.Fatal(e)};if _,e=p.Write(data);e!=nil{t.Fatal(e)}
 }
 if !changed{t.Fatal("No JS asset")};if e=w.Close();e!=nil{t.Fatal(e)}
 altered,e:=zip.NewReader(bytes.NewReader(out.Bytes()),int64(out.Len()));if e!=nil{t.Fatal(e)}
 if _,e=verifyAssetArchive(altered);e==nil{t.Fatal("Changed embedded JS passed inventory verification")}
}
func TestBoundedListenerStopsWhileFull(t *testing.T){
 ln,e:=net.Listen("tcp4","127.0.0.1:0");if e!=nil{t.Fatal(e)};defer ln.Close()
 slots:=make(chan struct{},1);slots<-struct{}{}
 l:=boundedListener{ln,slots};done:=make(chan error,1)
 go func(){c,e:=l.Accept();if c!=nil{_ = c.Close()};done<-e}()
 c,e:=net.DialTimeout("tcp4",ln.Addr().String(),time.Second);if e!=nil{t.Fatal(e)};defer c.Close()
 _=c.SetReadDeadline(time.Now().Add(time.Second));var b [1]byte;if _,e=c.Read(b[:]);e==nil{t.Fatal("Saturated listener did not reject extra socket")}
 _=ln.Close()
 select{case e:=<-done:if e==nil{t.Fatal("Listener did not close")};case<-time.After(time.Second):t.Fatal("Accept stuck on saturated semaphore")}
}
func TestPrivateListenerReconciles(t *testing.T){
 ips:=addresses();if len(ips)==0{t.Skip("No private IPv4 interface")};ip:=ips[0]
 s:=&state{tables:map[string]*table{},rates:map[string]bucket{},candidate:strings.Repeat("a",64)}
 m:=newLanListeners(s);defer m.close()
 m.refresh([]string{ip});origin:=s.lanOrigin();if origin==""{t.Fatal("Private listener could not bind")}
 client:=&http.Client{Timeout:time.Second,Transport:&http.Transport{Proxy:nil,DisableKeepAlives:true}}
 check:=func(expected bool){r,e:=http.NewRequest("GET",origin+"/health/table-v1",nil);if e!=nil{t.Fatal(e)};r.Header.Set("Origin",public);res,e:=client.Do(r);if res!=nil{_ = res.Body.Close()};if expected&&(e!=nil||res.StatusCode!=200){t.Fatalf("LAN readiness failed: %v",e)};if !expected&&e==nil{t.Fatal("Removed private interface still accepts HTTP")}}
 check(true);m.refresh(nil);if s.lanOrigin()!=""{t.Fatal("Stale LAN origin")};check(false)
 m.refresh([]string{ip});if s.lanOrigin()!=origin{t.Fatal("LAN origin did not return")};check(true)
}
