import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";

// No real shell or WebView here. Exercise the shipped controller under
// delayed rendering with explicit transport events and isolated DOM doubles.
function harness() {
  const app = new URL("../desktop-electrobun/app/", import.meta.url);
  const main = readFileSync(new URL("main.js", app), "utf8");
  assert.doesNotMatch(main, /requestAnimationFrame\s*\(\s*\(\)\s*=>\s*mountTerminalView/);
  const src = readFileSync(new URL("components/TerminalPanel.js", app), "utf8");
  const events = new EventTarget();
  const sockets = [];
  const elements = {};
  let term;
  const api = {};
  class Socket extends EventTarget {
    static OPEN = 1;
    readyState = 0;
    sent = [];
    constructor() { super(); sockets.push(this); }
    send(data) { this.sent.push(JSON.parse(data)); }
    open() { this.readyState = 1; this.dispatchEvent(new Event("open")); }
    close() { this.readyState = 3; this.dispatchEvent(new Event("close")); }
    deliver(data) { this.dispatchEvent(Object.assign(new Event("message"), {data:JSON.stringify(data)})); }
  }
  const document = Object.assign(new EventTarget(), {
    visibilityState:"hidden", querySelector: name => elements[name]
  });
  const scope = {
    api, document, window:events, WebSocket:Socket,
    fetch:async () => ({ok:true,json:async () => ({ok:true,wsUrl:"fixture"})}),
    escapeHtml:String, AbortController, requestAnimationFrame: () => 1,
    setTimeout:()=>1, clearTimeout:()=>{}, ResizeObserver:class {observe() {} disconnect() {}},
    FitAddon:class {fit() {}},
    Terminal:class {
      options = {}; cols=90; rows=24; text="";
      constructor() { term=this; }
      open() {} focus() {} loadAddon() {} dispose() {} clear() {} reset() { this.text=""; }
      write(s) { this.text+=s; } onData(fn) { this.type=fn; } onResize(fn) { this.resize=fn; }
    }
  };
  vm.runInNewContext(src.replace(/^import .*;$/gm,"").replace(/^export /gm,"")+
    "\nObject.assign(api,{mountTerminalView,detachTerminalView,createSession,closeSession,restartSession});",scope);
  function mount() {
    for (const key of ["canvas","session-select","status","cwd"]) elements["[data-terminal-"+key+"]"]=new EventTarget();
    api.mountTerminalView();
  }
  return {sockets,mount,api,term:()=>term,events,
    status:()=>elements["[data-terminal-status]"].innerHTML.split("</span>").pop(),
    select:()=>elements["[data-terminal-session-select]"].innerHTML};
}
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const shell={sessionId:"alpha",pid:777,status:"running",cwd:".",name:"Shell"};
function list(ws,sessions=[]) { ws.open(); ws.deliver({type:"session.list",sessions}); }
test("no paint, rapid mounts, ack gating, resize, buffer and identity", async () => {
  const h=harness(); h.mount(); h.mount(); await tick();
  assert.equal(h.sockets.length,1);
  const [ws]=h.sockets; list(ws); h.api.createSession(); h.mount();
  assert.equal(h.status(),"starting"); h.term().type("ignored");
  assert.deepEqual(ws.sent.map(x=>x.type),["session.create"]);
  ws.deliver({type:"session.created",session:shell});
  ws.deliver({type:"session.output",sessionId:"alpha",data:"proof"});
  h.api.detachTerminalView(); h.mount(); h.events.dispatchEvent(new Event("pageshow"));
  assert.equal(h.status(),"connected"); assert.match(h.select(),/selected[\s\S]*pid 777/);
  assert.equal(h.term().text,"proof"); h.term().resize({cols:103,rows:29});
  assert.equal(ws.sent.at(-1).cols,103);
  h.term().type("x"); assert.equal(ws.sent.at(-1).sessionId,"alpha");
  assert.equal(ws.sent.filter(m=>m.type==="session.create").length,1);
});
test("dropped acknowledgement, fresh attach, stale socket and closing shell", async () => {
  const h=harness(); h.mount(); await tick();
  const [a]=h.sockets; list(a); a.close(); h.term().type("ignored");
  assert.equal(h.status(),"disconnected");
  h.events.dispatchEvent(new Event("focus")); await tick();
  const b=h.sockets[1]; list(b,[shell]); assert.equal(h.status(),"attaching");
  assert.equal(b.sent[0].type,"session.attach");assert.equal(b.sent.length,1);
  b.deliver({type:"session.attached",session:shell});
  a.deliver({type:"session.closed",session:{...shell,status:"exited"}});
  assert.equal(h.status(),"connected");
  h.api.closeSession(); assert.equal(h.status(),"closing");
  b.deliver({type:"session.closed",session:{...shell,status:"exited"}});
  h.mount(); assert.equal(h.status(),"session closed");
  assert.doesNotMatch(h.select(),/pid 777/);
});
test("restart ignores late exit of the previous PID and lost backend never opens a replacement",async()=>{
  const h=harness(); h.mount(); await tick();
  const [a]=h.sockets; list(a); a.deliver({type:"session.created",session:shell});
  h.api.restartSession(); assert.equal(h.status(),"restarting");
  a.deliver({type:"session.created",session:{...shell,pid:778}});
  a.deliver({type:"session.closed",session:{...shell,status:"exited"}});
  assert.equal(h.status(),"connected"); assert.match(h.select(),/pid 778/);
  a.close();h.mount();await tick();list(h.sockets[1]);
  assert.equal(h.status(),"session unavailable"); assert.equal(h.sockets[1].sent.length,0);
});
