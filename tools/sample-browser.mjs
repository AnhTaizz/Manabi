import {fileURLToPath} from 'node:url'
import {chromium} from '../app/node_modules/playwright/index.mjs'
import {readFileSync} from 'node:fs'
import {preview} from '../app/node_modules/vite/dist/node/index.js'
process.chdir(fileURLToPath(new URL('../app/',import.meta.url)))
const server=await preview({preview:{host:"127.0.0.1",port:4898,strictPort:true}})
const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH || undefined})
try {
for (const [lang,w] of [['japanese',390],['english',1280]]){
const p=await b.newPage({viewport:{width:w,height:840}})
p.setDefaultTimeout(9000)
await p.goto('http://127.0.0.1:4898/home')
await p.getByRole('link',{name:/create a set/i}).click()
await p.getByLabel('Set title').fill(lang)
await p.getByRole('button',{name:'Import'}).click()
await p.getByLabel('Terms to import').fill(readFileSync('../samples/'+lang+'.tsv','utf8'))
await p.getByRole('button',{name:/import 8 terms/i}).click()
await p.getByRole('button',{name:'Create set'}).click()
await p.getByRole('heading',{name:lang}).waitFor()
await p.reload()
await p.getByRole('heading',{name:lang}).waitFor()
const url=p.url()
const val=await p.evaluate(async()=>{const db=await new Promise(res=>{let r=indexedDB.open('openquiz');r.onsuccess=()=>res(r.result)});return new Promise(res=>{let r=db.transaction('sets').objectStore('sets').getAll();r.onsuccess=()=>res(r.result[0].terms.map(t=>t.term+'\t'+t.definition).join('\n'))})})
if(val!==readFileSync('../samples/'+lang+'.tsv','utf8').trim()) throw Error('Mismatch')
await p.goto(url+'/flashcards')
await p.getByRole('button',{name:/show definition/i}).click()
await p.getByRole('button',{name:/show term/i}).waitFor()
console.log(lang,w,'8/8 cards and definitions verified after reload + flip')
await p.close()
}
} finally {await b.close();await server.close()}
