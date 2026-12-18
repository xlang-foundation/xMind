// Run after building @vue/shared in the benchmark checkout.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
const dist = resolve(process.argv[2], 'packages/shared/dist')
const require = createRequire(resolve(dist, 'shared.cjs.prod.js'))
const ts = require('typescript')
const declaration = resolve(dist, 'shared.d.ts')
const program = ts.createProgram([declaration], {strict:true, noEmit:true, skipLibCheck:true})
const checker = program.getTypeChecker()
const file = program.getSourceFile(declaration)
assert(file)
const alpha = process.argv.includes('--alpha')
const name = alpha ? 'isAsciiAlphaString' : 'isAsciiHexString'
const symbol = checker.getExportsOfModule(checker.getSymbolAtLocation(file)).find(s => s.name === name)
assert(symbol, 'Missing public declaration')
const signatures = checker.getTypeOfSymbolAtLocation(symbol, file).getCallSignatures()
assert.equal(signatures.length, 1)
const [sig] = signatures
assert.equal(sig.parameters.length, process.argv.includes('--allow-empty') && alpha ? 2 : 1)
assert.equal(checker.typeToString(checker.getTypeOfSymbolAtLocation(sig.parameters[0], file)), 'unknown')
assert.equal(checker.typeToString(sig.getReturnType()), 'boolean')
assert.equal(checker.getTypePredicateOfSignature(sig), undefined)
console.log(checker.signatureToString(sig))
const yes = alpha ? ['z','A','g','Za','aBcD','ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz','z'.repeat(50000)] : ['f','A','0','0000','aBcDeF0123456789','FACE','1e3','0'.repeat(50000)]
const no = ['', 'FF\n','f\r','A\u2028','A\u2029','a\0',' 1','F ','+f','-3','0xF','#FFF','1_2','1.3',
  '９','Ａ','١','💡',1,1n,false,null,undefined,Symbol(),new String('a'),['a'],{toString(){throw Error('coerced')}}]
if (alpha) no.push('0','ABC1','Z_','é','K','ſ','a-b','A B','a2b','á')
for (const suffix of ['shared.cjs.prod.js','shared.esm-bundler.js']) {
  const mod = suffix.includes('esm') ? await import(pathToFileURL(resolve(dist,suffix))) : require(resolve(dist,suffix))
  const test = mod[name]
  assert.equal(typeof test, 'function')
  for (const input of yes) assert.equal(test(input), true)
  for (const input of no) assert.equal(test(input), false)
  for (let i=0; i<65536; i++) {
    const valid = alpha ? i>=65 && i<=90 || i>=97 && i<=122 : i>=48 && i<=57 || i>=65 && i<=70 || i>=97 && i<=102
    assert.equal(test('a'+String.fromCharCode(i)+(alpha?'Z':'0')), valid, 'code unit '+i)
  }
  console.log(suffix, 65536+yes.length+no.length, 'cases passed')
}
