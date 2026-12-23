import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
const read = path => readFileSync(new URL('../' + path, import.meta.url))
const load = path => JSON.parse(read(path).toString('utf8'))
const {commit, files} = load('upstream.json')
if (!process.argv.includes('--samples-only')) {
  const errors = []
  for (const [path, hash] of Object.entries(files)) {
    try {
      const bytes = read('app/' + path)
      const actual = createHash('sha1').update('blob ' + bytes.length + '\0').update(bytes).digest('hex')
      if (actual !== hash) errors.push(path)
    } catch { errors.push(path) }
  }
  assert.equal(errors.length, 0, 'Upstream khác bản gốc hoặc thiếu file: ' + errors.join(', '))
  console.log('OK', commit, Object.keys(files).length, 'original files')
}
for (const name of ['english', 'japanese']) {
  const rows = read('samples/' + name + '.tsv').toString().trim().split(/\r?\n/).map(r=>r.split('\t'))
  assert.equal(rows.length, 8)
  assert(rows.every(row=>row.length===2 && row.every(s=>s.trim())))
  for (const i of [0,1]) assert.equal(new Set(rows.map(row=>row[i])).size, rows.length)
  console.log('OK',name, rows.length,'cards')
}
const {questions} = load('samples/exam.json')
assert.equal(questions.length,4)
assert.equal(new Set(questions.map(q=>q.id)).size,4)
for (const q of questions) {
  assert(q.id && q.prompt.trim() && q.explanation.trim())
  assert.equal(q.options.length,4)
  assert.equal(new Set(q.options).size,4)
  assert(Number.isInteger(q.answer) && q.options[q.answer]?.trim())
}
assert.deepEqual(questions.map(q=>q.options[q.answer]),['Kitchen','HAVING','git status','dict'])
console.log('OK 4 questions, key B C A D (fixture only)')
