import {provision,here,directory} from './packages.js'
import path from 'node:path'
await provision(directory(path.resolve(here,'../runtime/hosting/supply')))
console.log('Verified Fieldnote package and primed locked dependency cache. No running service.')
