import {escapeHtml as esc} from './shared.js'
const key=location.hash.slice(1)
export const evaluation=Boolean(key)
if(key) history.replaceState(null,'',location.pathname+location.search)
let observed=''
let id='fieldnote', data, draft, result, busy=false, error=''
const btn=(op,label=op[0].toUpperCase()+op.slice(1),active=false)=>
  '<button data-station="'+esc(op)+'" class="'+(active?'chosen':'')+'" '+(busy?'disabled':'')+'>'+esc(label)+'</button>'
const call=async body=>{
  const r=await fetch('/api/workstation',{method:'POST',headers:{'Content-Type':'application/json','X-MF-Station':key},body:JSON.stringify(body)})
  const value=await r.json()
  if(!r.ok)throw Error(value.error)
  return value
}
export async function interact(op,draw){
  if(busy)return
  busy=true;error=''
  if(['fieldnote','sample'].includes(op)){id=op;op='refresh';data=result=null}
  draw()
  try{
    if(['approve','reject'].includes(op)){
      const proposal=draft.proposal
      draft=null
      result=await call({type:op,proposal})
    }else if(op!=='refresh'){
      draft=await call({type:'propose',id,action:op})
      result=null
    }
    data=await call({type:'inspect',id})
  }catch(e){
    error=e.message
    data=await call({type:'inspect',id}).catch(()=>null)
  }finally{observed=new Date().toLocaleTimeString();busy=false;draw()}
}
export function applications(){
  if(!evaluation)return '<section class="station"><h2>Applications</h2><p>Requires the native evaluation build. See the operator guide.</p></section>'
  const p=draft?.proposal,v=data?.view,w=draft?.workspace||data?.workspace
  const line=(k,s)=>'<div><small>'+esc(k)+'</small><br>'+esc(String(s))+'</div>'
  const detail=(label,obj)=>'<details><summary>'+label+'</summary><pre>'+esc(JSON.stringify(obj,null,2))+'</pre></details>'
  const r=result
  return '<section class="station"><small>BARROS &nbsp; / &nbsp; NATIVE WORKSTATION &nbsp; / &nbsp; 0.2.0-rc.1</small><h2>Applications</h2>'+
    '<nav>'+(p?'':btn('fieldnote','Fieldnote',id==='fieldnote')+btn('sample','Test fixture',id==='sample'))+btn('refresh','Check health')+'</nav>'+
    '<p role="status">'+(busy?'Checking workstation…':esc(error||''))+'</p>'+
    (v?'<article><div class="station-grid">'+line(v.label,v.version)+line('Checked '+observed,v.registered?v.status:'Not registered')+line('Local service',v.owned?(v.healthy?'Healthy':'Degraded'):'Not running')+'</div>'+
    '<p>'+'Local only'+' · '+esc(v.revision.slice(0,12))+'</p>'+
    (p?'<h3>Review proposal</h3><p>'+esc(p.action.toUpperCase()+' · '+p.id+' · '+p.version+' · local service')+'</p><p>Valid until '+esc(new Date(p.expires).toLocaleTimeString())+' · No action taken yet</p>'+btn('approve','Approve',true)+btn('reject'):
      '<small>PROPOSE ACTION</small><nav>'+w.results.summary.operations.map(x=>btn(x)).join('')+'</nav>')+
    (r?'<h3>'+esc(r.action+' · '+r.decision+(r.verified?' · effect verified':' · no execution'))+'</h3>':'')+
    '<p>Open launches a separate Chrome profile. Save work before Stop, Restart or Quit. Health updates on request.</p></article>'+
    '<article><h3>CognitionForge · rc.10</h3><p>'+esc(w.trace.graphs[0].waves.map(group=>group.join(' + ')).join(' › '))+'</p>'+
    '<p>Local records only. Online lookups and live inference are disabled.<br>Academic questions stay in Fieldnote. No platform delegation.</p>'+
    detail('Plan, results and execution trace',w)+detail('Recent lifecycle receipts ('+v.receipts.length+')',v.receipts)+'</article>':'')+'</section>'
}
