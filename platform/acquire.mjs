// Explicit operator action, never invoked by the GUI or npm install.
import {catalog,here,directory,digest,file,requireThat} from './packages.js'
import fs from 'node:fs'
if(process.argv.length!==3||process.argv[2]!=='--authorized')
  throw Error('Read PUBLICATION-BOUNDARIES.md. Run with --authorized only if you hold separate runtime rights.')
const {version,sha256}=catalog[0].runtime
const name='barros-cooperative-runtime-'+version+'.tgz'
const target=directory(here+'vendor')+'/'+name
if(!fs.existsSync(target)){
  const src='https://github.com/Apotheosys1982/barros-cognitionforge/releases/download/v'+version+'/'+name
  const r=await fetch(src,{signal:AbortSignal.timeout(45000),credentials:'omit'})
  requireThat(r.ok,'Runtime release unavailable')
  const bytes=Buffer.from(await r.arrayBuffer())
  requireThat(digest(bytes)===sha256,'Runtime mismatch')
  fs.writeFileSync(target,bytes,{flag:'wx',mode:0o600})
}
requireThat(digest(file(target))===sha256,'Unexpected archive. Preserve and inspect it separately.')
console.log('CognitionForge '+version+' verified · '+sha256)
