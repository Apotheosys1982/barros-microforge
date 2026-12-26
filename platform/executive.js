import {registry,runtime} from '@barros/cooperative-runtime'
import {requireThat} from './packages.js'
import {isDeepStrictEqual} from 'node:util'
export const domain='microforge'
export const revision='platform-v1/rc.10'
export function permitted(s){
  if(s.busy)return []
  if(!s.registered)return ['register']
  if(s.owned)return s.healthy?['open','restart','stop']:['stop']
  if(s.status==='degraded'||s.status==='failed')return ['recover']
  return s.installed?['start','recover']:['install']
}
export function baseline(s){
  return {id:s.id,version:s.version,revision:s.revision,installed:s.installed,
    status:s.status,healthy:s.healthy,operations:permitted(s),unavailable:s.unavailable}
}
const operations=[
 ['discover',[],'Find registered applications',s=>s.registry],
 ['release',['discover'],'Read installation identity',s=>({id:s.id,version:s.version,revision:s.revision,slot:s.slot,installed:s.installed})],
 ['health',['release'],'Inspect a live host observation',s=>({healthy:s.healthy,status:s.status,owned:s.owned})],
 ['receipts',['discover'],'Retrieve bounded platform receipts',s=>s.receipts],
 ['capabilities',['release','health'],'Classify supported and unavailable capabilities',s=>({available:permitted(s),disabled:['model','remote-retrieval'],unqualified:s.unavailable,local:s.optional})],
 ['summary',['release','health','capabilities','receipts'],'Validate and summarize observations',(s,d)=>({
    id:d.release.id,version:d.release.version,revision:d.release.revision,installed:d.release.installed,
    status:d.health.status,healthy:d.health.healthy,operations:d.capabilities.available,unavailable:d.capabilities.unqualified})],
 ['proposal',['summary'],'Propose a lifecycle action without executing it',(s,d,action)=>{
   requireThat(d.summary.operations.includes(action),'action unavailable')
   return {action,id:s.id,version:s.version,revision:s.revision,slot:s.slot,origin:s.origin,status:s.status,epoch:s.epoch,operator:s.operator}
 }]
]
const defs=operations.map(([key,needs,description,fn])=>({
  id:'platform_'+key,key,needs,description,example:key,
  run:({task,deps})=>fn(task.snapshot,deps,task.action)
}))
const table=registry(defs,[])
export const procedures=table.manifest
// Only host observations enter this adapter. The host never accepts a graph or a workspace over HTTP.
export async function coordinate(snapshot,action='inspect',{signal,previous}={}){
  requireThat(typeof action==='string'&&/^(inspect|register|install|start|restart|stop|recover|open)$/.test(action))
  requireThat(JSON.stringify(snapshot).length<24000)
  const counts={}
  const operations=Object.freeze(Object.fromEntries(Object.entries(table.operations).map(([key,op])=>
    [key,Object.freeze({...op,run:args=>{counts[key]=(counts[key]||0)+1;return op.run(args)}})])))
  const engine=runtime(Object.freeze({id:domain,revision,operations,capabilities:procedures,
    prepare:()=>({snapshot,action,objectives:[action]}),choices:()=>({menu:{}}),admit:()=>null,
    plan:(_,stage)=>stage==='plan'?table.expand([action==='inspect'?'summary':'proposal']):[],
    validate:(_,r)=>isDeepStrictEqual(r.summary,baseline(snapshot)),
    finish:(_,r)=>({text:r.summary.status,sources:[snapshot.revision],gaps:snapshot.unavailable,context:{id:snapshot.id},constraints:['read-only']})
  }))
  const w=await engine.run(action,{previous,signal})
  signal?.throwIfAborted()
  return {...w,counts}
}
