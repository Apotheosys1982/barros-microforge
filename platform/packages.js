import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {createHash,randomUUID} from 'node:crypto'
import {execFile} from 'node:child_process'
import {promisify,isDeepStrictEqual} from 'node:util'

export const here=fileURLToPath(new URL('.',import.meta.url))
export const digest=b=>createHash('sha256').update(b).digest('hex')
export function requireThat(condition,code='denied'){ if(!condition)throw Error(code) }
export function file(name){
  requireThat(fs.realpathSync(name)===name && fs.lstatSync(name).isFile(),'unsafe path')
  return fs.readFileSync(name)
}
export function directory(name){
  fs.mkdirSync(name,{recursive:true,mode:0o700})
  requireThat(fs.realpathSync(name)===name && fs.statSync(name).uid===process.getuid(),'unsafe directory')
  return name
}
const freeze=v=>{
  if(v && typeof v==='object'){ Object.values(v).forEach(freeze);Object.freeze(v) }
  return v
}
const schema=file(here+'APPLICATION-MANIFEST-SCHEMA.json')
requireThat(digest(schema)==='d5b281ec25db1752371fa87d6b943c85c337d2af56fff0327de7d3fe918dc49b')
const allowed=freeze(JSON.parse(schema).oneOf.map(x=>x.const))
// v1 is a closed schema. Full JSON equality enforces the oneOf constant variants.
export function validate(manifest){
  const trusted=allowed.find(m=>isDeepStrictEqual(m,manifest))
  requireThat(trusted,'unapproved manifest')
  return trusted
}
export const catalog=Object.freeze(JSON.parse(file(here+'catalog.json')).map(validate))
requireThat(isDeepStrictEqual(catalog,allowed))
export const asset=(m,dir,key)=>{
  requireThat(Object.hasOwn(m.assets,key),'unavailable resource')
  const body=file(path.join(dir,key))
  requireThat(digest(body)===m.assets[key],'integrity mismatch')
  return body
}
export function verify(m,dir){
  validate(m)
  for(const key of Object.keys(m.assets))asset(m,dir,key)
  return true
}
export const cleanEnv=home=>({
  PATH:'/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin',HOME:home,TMPDIR:directory(home+'/tmp'),
  LANG:'en_US.UTF-8',GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:'/dev/null',GIT_TERMINAL_PROMPT:'0',
  npm_config_userconfig:'/dev/null',npm_config_update_notifier:'false',npm_config_ignore_scripts:'true',
  npm_config_audit:'false',npm_config_fund:'false',PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD:'1'
})
async function build(m,supply,stage,prime=false){
  const bundle=supply+'/Fieldnote.bundle'
  requireThat(digest(file(bundle))===m.packageSHA256,'package mismatch')
  const env=cleanEnv(directory(stage+'/home'))
  env.npm_config_cache=directory(supply+'/cache')
  if(!prime)env.npm_config_offline='true'
  const run=async(bin,args,cwd=stage)=>(await promisify(execFile)(bin,args,{env,cwd,timeout:90000,maxBuffer:1024*1024})).stdout.trim()
  const repo=stage+'/source'
  await run('/usr/bin/git',['clone','--quiet','--branch','v'+m.version,bundle,repo])
  requireThat(await run('/usr/bin/git',['rev-parse','HEAD'],repo)===m.revision,'revision mismatch')
  requireThat(digest(file(repo+'/package-lock.json'))===m.lockSHA256,'lock mismatch')
  const pkg=JSON.parse(file(repo+'/package.json'))
  requireThat(pkg.version===m.version&&pkg.scripts.build==='node build.mjs')
  const name='@barros/cooperative-runtime'
  const tgz=file(repo+'/vendor/barros-cooperative-runtime-'+m.runtime.version+'.tgz')
  requireThat(digest(tgz)===m.runtime.sha256,'vendored runtime mismatch')
  await run('/opt/homebrew/bin/npm',['ci','--ignore-scripts','--no-audit','--no-fund'],repo)
  const installed=repo+'/node_modules/'+name
  requireThat(JSON.parse(file(installed+'/package.json')).version===m.runtime.version)
  for(const f of fs.readdirSync(here+'node_modules/'+name,{recursive:true})){
    const src=here+'node_modules/'+name+'/'+f
    if(fs.statSync(src).isFile())requireThat(file(src).equals(file(installed+'/'+f)),'runtime drift')
  }
  await run('/opt/homebrew/bin/npm',['run','build'],repo)
  const version=JSON.parse(file(repo+'/dist/version.json'))
  requireThat(version.application===m.version && version.revision===m.revision && version.runtime===m.runtime.version &&
    version.packageSHA256===m.runtime.sha256 && version.appSHA256===m.assets['open.js'],'build mismatch')
  verify(m,repo+'/dist')
  return repo+'/dist'
}
// Explicit provisioning is the only online operation. Never invoked by the web or model layers.
export async function provision(supply){
  const m=catalog[0]
  directory(supply)
  const res=await fetch(m.source,{signal:AbortSignal.timeout(45000),credentials:'omit'})
  requireThat(res.ok,'release unavailable')
  const bytes=Buffer.from(await res.arrayBuffer())
  requireThat(digest(bytes)===m.packageSHA256,'package mismatch')
  const bundle=supply+'/Fieldnote.bundle'
  if(!fs.existsSync(bundle))fs.writeFileSync(bundle,bytes,{flag:'wx',mode:0o600})
  const stage=fs.mkdtempSync(supply+'/prefetch-')
  try{await build(m,supply,stage,true)}finally{fs.rmSync(stage,{recursive:true,force:true})}
}
export async function install(m,supply,dir){
  validate(m)
  const stage=fs.mkdtempSync(dir+'/stage-')
  const slot=randomUUID()
  try{
    const output=directory(stage+'/output')
    if(m.build==='fixture-v1')fs.copyFileSync(here+'fixture.html',output+'/open.html')
    else{
      const built=await build(m,supply,stage)
      for(const key of Object.keys(m.assets))fs.copyFileSync(built+'/'+key,output+'/'+key)
    }
    verify(m,output)
    fs.renameSync(output,dir+'/'+slot)
    return slot
  }finally{fs.rmSync(stage,{recursive:true,force:true})}
}
