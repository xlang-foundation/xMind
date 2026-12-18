// Run with NODE_ENV=production after building Vue shared and its declarations.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { runInNewContext } from 'node:vm'
const root = resolve(process.argv[2])
const cwd = resolve(root, 'packages/runtime-core')
const file = resolve(cwd, 'consumer-check.ts')
const require = createRequire(file)
const ts = require('typescript')
const consumer = `
import { isAsciiAlphaString as valid } from '@vue/shared'
declare const value: unknown
const a: boolean = valid(value)
const b: boolean = valid(value, true)
const c: boolean = valid(value, false)
const d: boolean = valid(value, undefined)
// @ts-expect-error only a boolean or undefined is permitted
valid(value, 'true')
// @ts-expect-error input is required
valid()
`
const options = { strict: true, noEmit: true, types: [], module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler, target: ts.ScriptTarget.ES2022 }
const host = ts.createCompilerHost(options)
const read = host.readFile.bind(host)
host.readFile = path => path === file ? consumer : read(path)
const program = ts.createProgram([file], options, host)
assert(program.getSourceFile(file))
assert(program.getSourceFile(resolve(root, 'packages/shared/dist/shared.d.ts')))
const errors = ts.getPreEmitDiagnostics(program)
assert.equal(errors.length, 0, ts.formatDiagnostics(errors, host))
console.log('Strict TypeScript consumer passed')
assert.equal(process.env.NODE_ENV, 'production')
const bundle = await require('esbuild').build({
  stdin: {contents: "export {isAsciiAlphaString} from '@vue/shared'", resolveDir: cwd},
  platform: 'browser', tsconfigRaw: {}, bundle: true, format: 'iife', globalName: 'consumer',
  metafile: true, write: false, minify: true,
})
assert(Object.keys(bundle.metafile.inputs).some(p => p.endsWith('shared.esm-bundler.js')), Object.keys(bundle.metafile.inputs).join(', '))
const browser = runInNewContext(bundle.outputFiles[0].text+'\nconsumer')
function check(api) {
  let count = 0
  function verify(value, letters) {
    for (const args of [[], [false], [undefined], [true]]) {
      const expected = letters || (value === '' && args[0] === true)
      if (api.isAsciiAlphaString(value, ...args) !== expected) throw Error('Mismatch at case '+count)
      count++
    }
  }
  for (const value of ['', null, undefined, false, 0, [], ['x'], new String(''), Symbol(),
    {toString(){ throw Error('coercion') }}, 'é', 'a2b', 'a\n', ' ', 'K']) verify(value, false)
  for (const value of ['A', 'MixedCase', 'z'.repeat(50000)]) verify(value, true)
  for (let i = 0; i < 65536; i++) verify('a'+String.fromCharCode(i)+'Z',
    (i >= 65 && i <= 90) || (i >= 97 && i <= 122))
  return count
}
console.log('node', check(require('@vue/shared')), 'passed')
console.log('browser bundle', check(browser), 'passed')

// Serve only this in-memory bundle and the same assertions for manual browser verification.
if (process.argv.includes('--serve')) {
  const { createServer } = await import('node:http')
  const server = createServer((req, res) => {
    if (req.method !== 'GET' || !['/', '/check.js'].includes(req.url)) {
      res.writeHead(404).end()
      return
    }
    const js = req.url === '/check.js'
    res.writeHead(200, {
      'Content-Type': js ? 'text/javascript' : 'text/html',
      'Content-Security-Policy': "default-src 'none'; script-src 'self'",
      'Cache-Control': 'no-store',
    })
    res.end(js ? bundle.outputFiles[0].text +
      '\ndocument.body.textContent = "Vue shared consumer passed " + ('+check.toString()+')(consumer) + " cases"'
      : '<!doctype html><title>Vue shared consumer test</title><body>Checking Vue shared<script src="/check.js"></script>')
  })
  server.listen(0, '127.0.0.1', () => console.log('http://127.0.0.1:'+server.address().port+'/'))
  setTimeout(() => server.close(), 120000).unref()
}
