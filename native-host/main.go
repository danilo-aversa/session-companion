package main

import (
	"archive/zip"
	"bytes"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	_ "embed"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"sync"
	"time"
)

//go:embed assets.zip
var archive []byte

const loop = "http://127.0.0.1:4184"
const public = "https://danilo-aversa.github.io"
const appPath = "/session-companion/"
const limit = 128 * 1024

var id = regexp.MustCompile(`^[0-9a-f]{32}$`)
var digest = regexp.MustCompile(`^[0-9a-f]{64}$`)
var pub = regexp.MustCompile(`^04[0-9a-f]{128}$`)
var encrypted = regexp.MustCompile(`^[A-Za-z0-9_-]+$`)
var route = regexp.MustCompile(`^/tables/([0-9a-f]{32})(?:/claims(?:/([0-9a-f]{32})(?:/(offer|answer))?)?)?$`)
var commitID = regexp.MustCompile(`^(?:[0-9a-f]{40}|[0-9a-f]{64})package main

import (
	"archive/zip"
	"bytes"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	_ "embed"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
		"log"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"sync"
	"time"
)

//go:embed assets.zip
var archive []byte

const loop = "http://127.0.0.1:4184"
const public = "https://danilo-aversa.github.io"
const appPath = "/session-companion/"
const limit = 128 * 1024

var id = regexp.MustCompile(`^[0-9a-f]{32}$`)
var digest = regexp.MustCompile(`^[0-9a-f]{64}$`)
var pub = regexp.MustCompile(`^04[0-9a-f]{128}$`)
var encrypted = regexp.MustCompile(`^[A-Za-z0-9_-]+$`)
var route = regexp.MustCompile(`^/tables/([0-9a-f]{32})(?:/claims(?:/([0-9a-f]{32})(?:/(offer|answer))?)?)?$`)
)

func validEncrypted(s string) bool {
	return len(s) >= 32 && len(s) <= 120000 && encrypted.MatchString(s)
}
func hash(s string) string   { h := sha256.Sum256([]byte(s)); return hex.EncodeToString(h[:]) }
func equal(a, b string) bool { return subtle.ConstantTimeCompare([]byte(a), []byte(b)) == 1 }
func token() string {
	var b [32]byte
	if _, e := rand.Read(b[:]); e != nil {
		panic(e)
	}
	return hex.EncodeToString(b[:])
}
func reply(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}
func fail(w http.ResponseWriter, status int) { reply(w, status, map[string]bool{"ok": false}) }
func body(w http.ResponseWriter, r *http.Request, fields ...string) (map[string]string, error) {
	if strings.Split(r.Header.Get("Content-Type"), ";")[0] != "application/json" {
		return nil, errors.New("json required")
	}
	r.Body = http.MaxBytesReader(w, r.Body, limit)
	d := json.NewDecoder(r.Body)
	var x map[string]string
	if d.Decode(&x) != nil || len(x) != len(fields) {
		return nil, errors.New("invalid body")
	}
	for _, k := range fields {
		if _, ok := x[k]; !ok {
			return nil, errors.New("invalid fields")
		}
	}
	var extra any
	if d.Decode(&extra) != io.EOF {
		return nil, errors.New("trailing body")
	}
	return x, nil
}

type claim struct {
	guest, key, request, offer, answer string
	expires                            time.Time
}
type table struct {
	owner, guest, key, tag string
	expires                time.Time
	claims                 map[string]*claim
}
type bucket struct {
	n     int
	until time.Time
}
type state struct {
	mu                      sync.Mutex
	tables                  map[string]*table
	rates                   map[string]bucket
	app                     http.Handler
	candidate, lan, control string
}

func (s *state) sweep(now time.Time) {
	for k, t := range s.tables {
		if !now.Before(t.expires) {
			delete(s.tables, k)
			continue
		}
		for k, c := range t.claims {
			if !now.Before(c.expires) {
				delete(t.claims, k)
			}
		}
	}
	for k, b := range s.rates {
		if !now.Before(b.until) {
			delete(s.rates, k)
		}
	}
}
func (s *state) allow(k string, max int, now time.Time) bool {
	b, ok := s.rates[k]
	if !ok {
		if len(s.rates) >= 2048 {
			return false
		}
		b = bucket{until: now.Add(time.Minute)}
	}
	b.n++
	s.rates[k] = b
	return b.n <= max
}
func (s *state) handler(owner bool, host string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Referrer-Policy", "no-referrer")
		if r.Host != host || r.URL.RawQuery != "" || r.URL.RawPath != "" {
			fail(w, 403)
			return
		}
		ip, _, e := net.SplitHostPort(r.RemoteAddr)
		if e != nil {
			fail(w, 403)
			return
		}
		if owner && !net.ParseIP(ip).IsLoopback() || !owner && !net.ParseIP(ip).IsPrivate() {
			fail(w, 403)
			return
		}
		origin := r.Header.Get("Origin")
		method, path := r.Method, r.URL.Path
		cors := func(allowed string) {
			w.Header().Set("Access-Control-Allow-Origin", allowed)
			w.Header().Set("Vary", "Origin")
			w.Header().Set("Access-Control-Allow-Methods", "GET,POST,PUT,DELETE,OPTIONS")
			w.Header().Set("Access-Control-Allow-Headers", "Authorization,Content-Type")
			if r.Header.Get("Access-Control-Request-Private-Network") == "true" {
				w.Header().Set("Access-Control-Allow-Private-Network", "true")
			}
		}
		if owner && path == "/host/v1/ready" {
			if origin != "" && origin != public && origin != loop {
				fail(w, 403)
				return
			}
			if origin == public {
				cors(public)
			}
			if method == "OPTIONS" {
				w.WriteHeader(204)
				return
			}
			if method != "GET" {
				fail(w, 405)
				return
			}
			reply(w, 200, map[string]string{"protocol": "sc-host-v1", "state": "ready", "appUrl": loop + appPath, "lanOrigin": s.lanOrigin(), "candidate": s.candidate})
			return
		}
		if owner && path == "/host/v1/instance" {
			if origin != "" || method != "GET" || !equal(r.Header.Get("Authorization"), "Bearer "+s.control) {
				fail(w, 403)
				return
			}
			reply(w, 200, map[string]string{"protocol": "sc-host-v1", "candidate": s.candidate})
			return
		}
		if owner && path == "/host/v1/stop" {
			if origin != "" || method != "POST" || !equal(r.Header.Get("Authorization"), "Bearer "+s.control) {
				fail(w, 403)
				return
			}
			reply(w, 200, map[string]bool{"ok": true})
			go func() { time.Sleep(150 * time.Millisecond); os.Exit(0) }()
			return
		}
		if owner && (path == "/" || strings.HasPrefix(path, appPath)) {
			if method != "GET" && method != "HEAD" || origin != "" && origin != loop {
				fail(w, 403)
				return
			}
			if path == "/" {
				http.Redirect(w, r, appPath, 302)
				return
			}
			w.Header().Set("X-Frame-Options", "DENY")
			w.Header().Set("Content-Security-Policy", "frame-ancestors 'none'; object-src 'none'; base-uri 'self'")
			s.app.ServeHTTP(w, r)
			return
		}
		if owner {
			if origin != "" && origin != loop {
				fail(w, 403)
				return
			}
		} else {
			if origin != public {
				fail(w, 403)
				return
			}
			cors(public)
		}
		m := route.FindStringSubmatch(path)
		if path != "/health/table-v1" && path != "/health" && path != "/tables" && m == nil {
			fail(w, 404)
			return
		}
		if method == "OPTIONS" {
			w.WriteHeader(204)
			return
		}
		if method == "GET" && (path == "/health/table-v1" || path == "/health") {
			if path == "/health" {
				reply(w, 200, map[string]bool{"ok": true})
			} else {
				reply(w, 200, map[string]any{"ok": true, "protocol": "sc-table-v1"})
			}
			return
		}
		rawAuth := r.Header.Get("Authorization")
		if !strings.HasPrefix(rawAuth, "Bearer ") {
			fail(w, 401)
			return
		}
		bearer := strings.TrimPrefix(rawAuth, "Bearer ")
		if !digest.MatchString(bearer) {
			fail(w, 401)
			return
		}
		auth := hash(bearer)
		// Parse bounded body before locking the lobby. Revalidate expiry and identity under lock.
		var x map[string]string
		if method == "POST" && path == "/tables" {
			if !owner {
				fail(w, 403)
				return
			}
			x, e = body(w, r, "table", "guestHash", "publicKey", "tag")
		} else if method == "POST" && m != nil && strings.HasSuffix(path, "/claims") {
			x, e = body(w, r, "claim", "guestHash", "publicKey", "request")
		} else if method == "PUT" && m != nil && m[3] != "" {
			x, e = body(w, r, "value")
		}
		if e != nil {
			fail(w, 400)
			return
		}
		s.mu.Lock()
		defer s.mu.Unlock()
		now := time.Now()
		s.sweep(now)
		if !s.allow(ip+":req", 1500, now) {
			fail(w, 429)
			return
		}
		ok := map[string]bool{"ok": true}
		if path == "/tables" && method == "POST" {
			if !owner || !s.allow(ip+":create", 12, now) || len(s.tables) >= 16 {
				fail(w, 429)
				return
			}
			if !id.MatchString(x["table"]) || !digest.MatchString(x["guestHash"]) || !pub.MatchString(x["publicKey"]) || !digest.MatchString(x["tag"]) || s.tables[x["table"]] != nil {
				fail(w, 400)
				return
			}
			s.tables[x["table"]] = &table{auth, x["guestHash"], x["publicKey"], x["tag"], now.Add(10 * time.Minute), map[string]*claim{}}
			reply(w, 201, ok)
			return
		}
		if m == nil {
			fail(w, 404)
			return
		}
		tid, cid, part := m[1], m[2], m[3]
		t := s.tables[tid]
		if t == nil {
			fail(w, 404)
			return
		}
		own := owner && equal(auth, t.owner)
		hold := !owner && equal(auth, t.guest)
		base := "/tables/" + tid
		// Loopback can act as a guest only in an explicit same-machine browser diagnostic.
		if owner && equal(auth, t.guest) {
			hold = true
		}
		if path == base {
			switch {
			case method == "GET" && hold:
				reply(w, 200, map[string]any{"publicKey": t.key, "tag": t.tag, "expires": t.expires.UnixMilli()})
			case method == "PUT" && own:
				t.expires = now.Add(10 * time.Minute)
				reply(w, 200, map[string]int64{"expires": t.expires.UnixMilli()})
			case method == "DELETE" && own:
				delete(s.tables, tid)
				reply(w, 200, ok)
			default:
				fail(w, 403)
			}
			return
		}
		if path == base+"/claims" {
			if method == "GET" && own {
				rows := []map[string]string{}
				for k, c := range t.claims {
					phase := "requested"
					if c.answer != "" {
						phase = "answered"
					} else if c.offer != "" {
						phase = "offered"
					}
					rows = append(rows, map[string]string{"id": k, "publicKey": c.key, "request": c.request, "phase": phase})
				}
				reply(w, 200, map[string]any{"claims": rows})
				return
			}
			if method == "POST" && hold {
				if !s.allow(ip+":claim", 24, now) || len(t.claims) >= 12 {
					fail(w, 429)
					return
				}
				if !id.MatchString(x["claim"]) || !digest.MatchString(x["guestHash"]) || !pub.MatchString(x["publicKey"]) || !validEncrypted(x["request"]) || len(x["request"]) > 4096 || t.claims[x["claim"]] != nil {
					fail(w, 400)
					return
				}
				expiry := now.Add(2 * time.Minute)
				if t.expires.Before(expiry) {
					expiry = t.expires
				}
				t.claims[x["claim"]] = &claim{x["guestHash"], x["publicKey"], x["request"], "", "", expiry}
				reply(w, 201, ok)
				return
			}
			fail(w, 403)
			return
		}
		c := t.claims[cid]
		if c == nil {
			fail(w, 404)
			return
		}
		guest := equal(auth, c.guest)
		value := func(s string) any {
			if s == "" {
				return nil
			}
			return s
		}
		switch {
		case part == "" && method == "DELETE" && (own || guest):
			delete(t.claims, cid)
			reply(w, 200, ok)
		case part == "offer" && method == "GET" && guest:
			reply(w, 200, map[string]any{"value": value(c.offer)})
		case part == "answer" && method == "GET" && own:
			reply(w, 200, map[string]any{"value": value(c.answer)})
		case method == "PUT" && (part == "offer" && own || part == "answer" && guest):
			v := x["value"]
			if !validEncrypted(v) || part == "answer" && c.offer == "" {
				fail(w, 409)
				return
			}
			target := &c.offer
			if part == "answer" {
				target = &c.answer
			}
			if *target != "" && *target != v {
				fail(w, 409)
				return
			}
			*target = v
			reply(w, 200, ok)
		default:
			fail(w, 403)
		}
	}
}
func loadAssets() (http.Handler, string, error) {
	z, e := zip.NewReader(bytes.NewReader(archive), int64(len(archive)))
	if e != nil {
		return nil, "", e
	}
	candidate, e := verifyAssetArchive(z)
	if e != nil {
		return nil, "", e
	}
	return http.StripPrefix(appPath, http.FileServer(http.FS(z))), candidate, nil
}
func addresses() []string {
	ifs, _ := net.Interfaces()
	var ips []string
	for _, i := range ifs {
		if i.Flags&net.FlagUp == 0 || i.Flags&net.FlagLoopback != 0 {
			continue
		}
		as, _ := i.Addrs()
		for _, a := range as {
			n, _, e := net.ParseCIDR(a.String())
			if e == nil && n.To4() != nil && n.IsPrivate() {
				ips = append(ips, n.String())
			}
		}
	}
	sort.Strings(ips)
	if c, e := net.Dial("udp4", "192.0.2.1:9"); e == nil {
		a := c.LocalAddr().(*net.UDPAddr).IP.String()
		c.Close()
		for i, x := range ips {
			if x == a {
				ips[0], ips[i] = ips[i], ips[0]
				break
			}
		}
	}
	return ips
}

// Bound concurrent sockets (including slow bodies) across the LAN listeners.
type boundedListener struct {
	net.Listener
	slots chan struct{}
}
type boundedConn struct {
	net.Conn
	slots chan struct{}
	once  sync.Once
}

func (c *boundedConn) Close() error { e := c.Conn.Close(); c.once.Do(func() { <-c.slots }); return e }
func (l boundedListener) Accept() (net.Conn, error) {
	for {
		c, e := l.Listener.Accept()
		if e != nil {
			return nil, e
		}
		select {
		case l.slots <- struct{}{}:
			return &boundedConn{Conn: c, slots: l.slots}, nil
		default:
			_ = c.Close()
		}
	}
}
func server(h http.Handler) *http.Server {
	return &http.Server{Handler: h, ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 15 * time.Second, WriteTimeout: 30 * time.Second, IdleTimeout: 30 * time.Second, MaxHeaderBytes: 8192, ErrorLog: log.New(io.Discard, "", 0)}
}
func instanceCandidate(control string, stop bool) (string, bool) {
	method, path := "GET", "/host/v1/instance"
	if stop {
		method, path = "POST", "/host/v1/stop"
	}
	r, _ := http.NewRequest(method, loop+path, nil)
	r.Header.Set("Authorization", "Bearer "+control)
	c := http.Client{Timeout: 2 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return errors.New("redirect") }}
	resp, e := c.Do(r)
	if e != nil {
		return "", false
	}
	defer resp.Body.Close()
	var v map[string]any
	if json.NewDecoder(io.LimitReader(resp.Body, 4096)).Decode(&v) != nil || resp.StatusCode != 200 {
		return "", false
	}
	if stop {
		return "", v["ok"] == true
	}
	candidate, ok := v["candidate"].(string)
	return candidate, ok && commitID.MatchString(candidate) && v["protocol"] == "sc-host-v1"
}
func instance(control string, stop bool) bool {
	_, ok := instanceCandidate(control, stop)
	return ok
}
func run(open bool) error {
	app, candidate, e := loadAssets()
	if e != nil {
		return e
	}
	dir, e := dataDir()
	if e != nil {
		return e
	}
	if e = os.MkdirAll(dir, 0700); e != nil {
		return e
	}
	controlPath := filepath.Join(dir, "instance-token")
	ln, e := net.Listen("tcp4", "127.0.0.1:4184")
	if e != nil {
		for i := 0; i < 8; i++ {
			b, _ := os.ReadFile(controlPath)
			if digest.MatchString(string(b)) {
				running, ok := instanceCandidate(string(b), false)
				if ok && running != candidate { return errors.New("A different Host candidate is running. Stop it before opening this version.") }
				if ok {
				if open {
					return openBrowser(loop + appPath)
				}
				return nil
				}
			}
			time.Sleep(150 * time.Millisecond)
		}
		return errors.New("Port 4184 is occupied by another process. Close it before starting Host.")
	}
	defer ln.Close()
	control := token()
	if e = os.WriteFile(controlPath, []byte(control), 0600); e != nil {
		return e
	}
	s := &state{tables: map[string]*table{}, rates: map[string]bucket{}, app: app, candidate: candidate, control: control}
	lan := newLanListeners(s)
	defer lan.close()
	lan.refresh(addresses())
	go lan.watch()
	go func() {
		ticker := time.NewTicker(30 * time.Second)
		defer ticker.Stop()
		for now := range ticker.C {
			s.mu.Lock()
			s.sweep(now)
			s.mu.Unlock()
		}
	}()
	go func() {
		if open {
			time.Sleep(150 * time.Millisecond)
			if e := openBrowser(loop + appPath); e != nil {
				notify(e.Error())
			}
		}
	}()
	return server(s.handler(true, "127.0.0.1:4184")).Serve(boundedListener{ln, make(chan struct{}, 32)})
}
func main() {
	args := os.Args[1:]
	var e error
	switch {
	case len(args) == 0 && strings.Contains(strings.ToLower(filepath.Base(os.Args[0])), "setup"):
		e = install()
	case len(args) == 1 && args[0] == "--install":
		e = install()
	case len(args) == 1 && args[0] == "--uninstall":
		e = uninstall()
	case len(args) == 1 && args[0] == "--stop":
		dir, err := dataDir()
		if err != nil {
			e = err
			break
		}
		b, _ := os.ReadFile(filepath.Join(dir, "instance-token"))
		if !digest.MatchString(string(b)) || !instance(string(b), true) {
			e = errors.New("Host not running")
		}
	case len(args) == 0:
		e = run(true)
	case len(args) == 1 && (args[0] == "sessioncompanion://start" || args[0] == "--serve"):
		e = run(false)
	default:
		e = errors.New("Unsupported Host action")
	}
	if e != nil && !errors.Is(e, http.ErrServerClosed) {
		notify(e.Error())
		fmt.Fprintln(os.Stderr, e)
		os.Exit(1)
	}
}
