package main

import (
 "net"
 "net/http"
 "sync"
 "time"
)

// Reconcile only the actual private addresses. No wildcard or public listener.
// A newly available Wi-Fi interface must become usable without killing Host.
type lanListeners struct {
 state *state
 slots chan struct{}
 active map[string]*http.Server
 mu sync.Mutex
 done chan struct{}
 closed bool
}
func newLanListeners(s *state)*lanListeners{
 return &lanListeners{state:s,slots:make(chan struct{},64),active:map[string]*http.Server{},done:make(chan struct{})}
}
func(s *state)lanOrigin()string{s.mu.Lock();defer s.mu.Unlock();return s.lan}
func(m *lanListeners)refresh(ips []string){
 m.mu.Lock();defer m.mu.Unlock()
 if m.closed{return}
 allowed:=map[string]bool{}
 for _,ip:=range ips{p:=net.ParseIP(ip);if p!=nil&&p.To4()!=nil&&p.IsPrivate(){allowed[ip]=true}}
 for ip,srv:=range m.active{if !allowed[ip]{_ = srv.Close();delete(m.active,ip)}}
 for _,ip:=range ips{
  if !allowed[ip]||m.active[ip]!=nil{continue}
  listener,e:=net.Listen("tcp4",ip+":4185");if e!=nil{continue}
  srv:=server(m.state.handler(false,ip+":4185"));m.active[ip]=srv
  go func(ip string,srv *http.Server,l net.Listener){
   _=srv.Serve(boundedListener{l,m.slots})
   m.mu.Lock();defer m.mu.Unlock();if m.active[ip]==srv{delete(m.active,ip)}
  }(ip,srv,listener)
 }
 next:=""
 for _,ip:=range ips{if m.active[ip]!=nil{next="http://"+ip+":4185";break}}
 m.state.mu.Lock();m.state.lan=next;m.state.mu.Unlock()
}
func(m *lanListeners)watch(){
 ticker:=time.NewTicker(3*time.Second);defer ticker.Stop()
 for{select{case<-m.done:return;case<-ticker.C:m.refresh(addresses())}}
}
func(m *lanListeners)close(){
 m.mu.Lock();defer m.mu.Unlock();if m.closed{return};m.closed=true;close(m.done)
 for _,srv:=range m.active{_ = srv.Close()};m.active=map[string]*http.Server{}
 m.state.mu.Lock();m.state.lan="";m.state.mu.Unlock()
}
