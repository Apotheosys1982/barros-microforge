import fs from 'node:fs'
import path from 'node:path'
import {randomUUID} from 'node:crypto'
import {isDeepStrictEqual} from 'node:util'
import {catalog,here,install,verify,directory,file,requireThat} from './packages.js'
import {coordinate,permitted,procedures} from './executive.js'
import {start,stop,healthy,open} from './service.js'

const write=(p,data)=>{
  const tmp=p+'.'+randomUUID()
  fs.writeFileSync(tmp,JSON.stringify(data),{mode:0o600,flag:'wx'})
  fs.renameSync(tmp,p)
}
const uid=()=>String(process.getuid())
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
const actions=['register','install','start','stop','restart','recover','open']
export class Host{
  #generation=0
  #pending=new Map()
  #active=true
  #owner=uid()
  #apps=new Map()
  #lock
  constructor({root=path.resolve(here,'../runtime/hosting'),headless=false,now=Date.now}={}){
    this.root=directory(root)
    this.headless=headless
    this.now=now
    this.#lock=root+'/owner'
    fs.writeFileSync(this.#lock,String(process.pid),{flag:'wx',mode:0o600})
    try{
      for(const m of catalog){
        const dir=directory(root+'/'+m.id)
        const index=dir+'/state.json'
        const state=fs.existsSync(index)?JSON.parse(file(index)):{registered:false,slot:null,epoch:0}
        requireThat((state.slot===null||uuid.test(state.slot))&&Number.isSafeInteger(state.epoch)&&typeof state.registered==='boolean')
        this.#apps.set(m.id,{m,dir,index,state,service:{},busy:'',failed:false})
      }
    }catch(e){fs.unlinkSync(this.#lock);throw e}
  }
  #app(id){
    requireThat(this.#active && this.#owner===uid() && this.#apps.has(id),'unauthorized application')
    return this.#apps.get(id)
  }
  #record(a,action,decision,verified,request){
    const receipt={id:a.m.id,action,decision,verified,revision:a.m.revision,slot:a.state.slot,epoch:a.state.epoch,
      request,at:new Date().toISOString(),operator:'local-owner'}
    const p=a.dir+'/receipts.json'
    const prev=this.#receipts(a)
    write(p,[receipt,...prev].slice(0,100))
    return receipt
  }
  #receipts(a){
    const p=a.dir+'/receipts.json'
    return fs.existsSync(p)?JSON.parse(file(p)):[]
  }
  async snapshot(id){
    const a=this.#app(id),{m,state,dir,service}=a
    const owned=!!service.server?.listening
    const location=dir+'/'+state.slot
    let valid=false
    try{valid=!!state.slot && verify(m,location)}catch{}
    const live=owned && valid && await healthy(m,service.server,location)
    const status=a.busy||(owned?(live?'running':'degraded'):a.failed?'failed':!state.registered?'unavailable':
       state.slot?(valid?(state.stopped?'stopped':'installed'):'degraded'):'registered')
    return {id,label:m.label,version:m.version,revision:m.revision,origin:m.origin,operator:'local-owner',
      registry:[...this.#apps.values()].filter(x=>x.state.registered).map(x=>x.m.id),
      slot:state.slot,epoch:state.epoch,registered:state.registered,installed:valid,owned,healthy:live,status,busy:!!a.busy,
      optional:m.optional,unavailable:['domain-task-api','enterprise'],receipts:this.#receipts(a).slice(0,6)}
  }
  async inspect(id,options={}){
    const s=await this.snapshot(id)
    return {view:s,workspace:await coordinate(s,'inspect',options),procedures}
  }
  async propose(id,action,{signal}={}){
    const a=this.#app(id)
    requireThat(actions.includes(action),'unsupported operation')
    const snap=await this.snapshot(id)
    const workspace=await coordinate(snap,action,{signal})
    signal?.throwIfAborted()
    requireThat(this.#active && !a.busy)
    const request=randomUUID()
    const proposal={...workspace.results.proposal,request,expires:this.now()+120000}
    for(const [k,r] of this.#pending)if(r.expires<=this.now())this.#pending.delete(k)
    requireThat(this.#pending.size<16,'proposal limit')
    this.#pending.set(request,Object.freeze({...proposal}))
    return {proposal,workspace}
  }
  revoke(){this.#generation++;this.#pending.clear()}
  async decide(p,decision){
    requireThat(p && typeof p.request==='string' && ['approve','reject'].includes(decision))
    const match=this.#pending.get(p.request)
    requireThat(match && isDeepStrictEqual(match,p),'unknown or altered proposal')
    this.#pending.delete(p.request)
    const a=this.#app(match.id)
    const {action,request}=match
    if(decision==='reject')return this.#record(a,action,'rejected',false,request)
    requireThat(!a.busy,'busy')
    const generation=this.#generation
    const s=await this.snapshot(match.id)
    const {m,service}=a
    this.#app(match.id)
    requireThat(generation===this.#generation && !a.busy && this.now()<match.expires && actions.includes(action) &&
      permitted(s).includes(action) && ['revision','version','slot','origin','epoch','status','operator'].every(k=>match[k]===s[k]) &&
      match.epoch===a.state.epoch,'stale or expired proposal')
    a.busy=({install:'installing',recover:'installing',start:'starting',restart:'starting'})[action]||'working'
    a.failed=false
    let next={...a.state,epoch:a.state.epoch+1}
    try{
      if(action==='register')next.registered=true
      if(['install','recover'].includes(action)){
        next.slot=await install(m,this.root+'/supply',a.dir)
        next.previous=a.state.slot
        next.stopped=false
      }
      if(['stop','restart'].includes(action)){await stop(service);next.stopped=true}
      if(['start','restart'].includes(action)){
        service.server=await start(m,a.dir+'/'+next.slot)
        next.stopped=false
      }
      if(action==='open')await open(m,a.dir,service,this.headless)
      requireThat(this.#active,'host closing')
      if(['start','restart','open'].includes(action))requireThat(await healthy(m,service.server,a.dir+'/'+next.slot),'health failure')
      if(action==='stop')requireThat(!service.server&&!service.browser)
      if(['install','recover'].includes(action))verify(m,a.dir+'/'+next.slot)
      write(a.index,next)
      requireThat(isDeepStrictEqual(JSON.parse(file(a.index)),next),'checkpoint failure')
      a.state=next
      return this.#record(a,action,'executed',true,request)
    }catch(e){
      if(['start','restart','open'].includes(action))await stop(service)
      a.failed=true
      this.#record(a,action,'failed',false,request)
      throw Error(e.code==='EADDRINUSE'?'dedicated origin occupied':action+' failed')
    }finally{a.busy=''}
  }
  // Internal test access only. No browser or socket object crosses the HTTP boundary.
  observe(id){return this.#app(id).service}
  async close(){
    if(!this.#active)return
    this.#active=false;this.revoke()
    for(const a of this.#apps.values())await stop(a.service)
    fs.unlinkSync(this.#lock)
  }
}
