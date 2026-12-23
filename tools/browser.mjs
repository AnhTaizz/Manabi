// Run selected upstream suites on Windows and POSIX after building app/.
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
const app = fileURLToPath(new URL('../app/', import.meta.url))
process.chdir(app)
if (!existsSync('dist/index.html')) throw Error('Run npm run build in app/ first.')
const allowed = ['journey','mobile','persistence','modes','flows','share']
const requested = process.argv.slice(2)
const suites = requested.length ? requested : allowed.slice(0,3)
if (suites.some(name=>!allowed.includes(name))) throw Error('Expected: ' + allowed.join(', '))
process.env.BASE_PATH = '/'
const {preview} = await import('../app/node_modules/vite/dist/node/index.js')
const server = await preview({ preview:{host:'127.0.0.1',port:4173,strictPort:true,open:false} })
try {
  for (const suite of suites) {
    const child = spawn(process.execPath, ['e2e/'+suite+'.mjs'], {
      stdio:'inherit',env:{...process.env,BASE_URL:'http://127.0.0.1:4173'}
    })
    const [code] = await once(child, 'exit')
    console.log(suite, code === 0 ? 'PASS' : 'FAIL')
    if (code !== 0) process.exitCode = 1
  }
} finally {
  await server.close()
}
