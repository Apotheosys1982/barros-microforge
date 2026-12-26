import http from 'node:http'
import {extname} from 'node:path'
import {asset,verify,requireThat,cleanEnv,directory} from './packages.js'

const types={'.js':'text/javascript','.css':'text/css','.html':'text/html','.json':'application/json','.woff2':'font/woff2','.svg':'image/svg+xml','.png':'image/png','.ico':'image/x-icon','.webmanifest':'application/manifest+json'}
const policy="default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; manifest-src 'self'; worker-src 'none'; connect-src 'none'; frame-ancestors 'none'; form-action 'none'; base-uri 'none'; sandbox allow-forms allow-scripts allow-same-origin allow-modals allow-downloads"
export async function start(m,dir){
  verify(m,dir)
  const expected=new URL(m.origin)
  const server=http.createServer((req,res)=>{
    res.setHeader('Content-Security-Policy',policy)
    res.setHeader('X-Content-Type-Options','nosniff')
    res.setHeader('Referrer-Policy','no-referrer')
    // A stopped listener must never lend a pooled connection to its successor.
    res.setHeader('Connection','close')
    res.setHeader('Cache-Control','no-store')
    if(req.method!=='GET'||req.headers.host!==expected.host||
       (req.headers.origin&&req.headers.origin!==m.origin)||['same-site','cross-site'].includes(req.headers['sec-fetch-site']))
      return res.writeHead(403).end()
    const key=req.url==='/'?'open.html':req.url.slice(1)
    if(m.id==='sample'&&key==='version.json')return res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify({application:m.version,revision:m.revision}))
    if(!Object.hasOwn(m.assets,key))return res.writeHead(404).end()
    try{
      const bytes=asset(m,dir,key)
      res.writeHead(200,{'Content-Type':types[extname(key)]||'text/plain'}).end(bytes)
    }catch{res.writeHead(503).end()}
  })
  await new Promise((resolve,reject)=>{
    server.once('error',reject)
    server.listen({host:expected.hostname,port:Number(expected.port),exclusive:true},resolve)
  })
  return server
}
export async function healthy(m,server,dir){
  if(!server?.listening||server.address()?.port!==Number(new URL(m.origin).port))return false
  try{
    const res=await fetch(m.origin+m.health,{redirect:'error',signal:AbortSignal.timeout(1200)})
    const r=await res.json()
    return res.ok&&r.revision===m.revision&&r.application===m.version&&
      (!m.runtime||r.runtime===m.runtime.version&&r.packageSHA256===m.runtime.sha256&&r.appSHA256===m.assets['open.js'])&&verify(m,dir)
  }catch{return false}
}
export async function stop(service){
  await service.browser?.close()
  service.browser=null
  const server=service.server
  if(server?.listening)await new Promise(resolve=>{server.close(resolve);server.closeAllConnections()})
  service.server=null
}
export async function open(m,dir,service,headless){
  if(service.browser?.pages().length){
    await service.browser.pages()[0].bringToFront()
    return
  }
  const {chromium}=await import('playwright-core')
  const stats=service.stats={allowed:0,blocked:0,externalAllowed:0,workers:0}
  const context=await chromium.launchPersistentContext(directory(dir+'/profile'),{
    headless,channel:'chrome',serviceWorkers:'block',acceptDownloads:false,reducedMotion:'reduce',
    env:cleanEnv(directory(dir+'/browser-home')),
    args:['--disable-background-networking','--disable-sync','--disable-extensions','--disable-component-update','--disable-default-apps','--disable-quic','--no-first-run','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1','--proxy-server=http://127.0.0.1:1','--proxy-bypass-list=127.0.0.1']
  })
  try{
    const page=context.pages()[0]
    context.on('page',other=>other.close().catch(()=>{}))
    page.on('worker',()=>stats.workers++)
    await context.route('**/*',route=>{
      const req=route.request(),u=new URL(req.url())
      if(u.origin!==m.origin||req.method()!=='GET'||u.search||!Object.hasOwn(m.assets,u.pathname.slice(1))){
        stats.blocked++;return route.abort()
      }
      stats.allowed++
      return route.continue()
    })
    context.on('response',r=>{if(new URL(r.url()).origin!==m.origin)stats.externalAllowed++})
    if(m.id==='fieldnote')await context.addInitScript(origin=>{
      if(location.origin!==origin)return
      localStorage.setItem('fieldnote-gemma-v1','no')
      // Presentation only. The independent CSP, allowlist and worker policy remain authoritative.
      document.addEventListener('DOMContentLoaded',()=>{
        const style=document.createElement('style')
        style.textContent='#setup,#size,#enable,#remove,#model-note,#startup,#boot-progress,.boot,#terms{display:none!important} .mf-boundary{font:600 13px/1.4 system-ui;color:inherit;margin:4px auto;text-align:center}'
        document.head.append(style)
        const label='MicroForge · Local records only · Online lookup and AI downloads disabled'
        const welcome=document.querySelector('#welcome p:last-of-type')
        if(welcome)welcome.textContent=label+'. Your messages stay in this dedicated browser profile unless you export them.'
        for(const selector of ['footer','dialog']){
          const parent=document.querySelector(selector)
          if(!parent)continue
          const note=document.createElement('div')
          note.className='mf-boundary'
          note.textContent=label
          if(selector==='footer')parent.append(note)
          else parent.prepend(note)
        }
      },{once:true})
    },m.origin)
    const res=await page.goto(m.origin+'/open.html',{waitUntil:'load',timeout:12000})
    requireThat(res.ok() && await page.locator(m.id==='fieldnote'?'#accept':'main').count()===1,'open failed')
    service.browser=context
    context.on('close',()=>{if(service.browser===context)service.browser=null})
  }catch(e){await context.close();throw e}
}
