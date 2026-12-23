import { describe, expect, it } from 'vitest'
import { parseQuestionBankInput } from './questionImport'

const EXAM_JSON = JSON.stringify({
  version: 1,
  id: 'practice-01',
  title: 'Ôn nhanh kiến thức CNTT',
  questions: [
    { id: 'q1', prompt: 'Job?', options: ['Spoon', 'Kitchen', 'Pan', 'Carte'], answer: 1 },
    { id: 'q2', prompt: 'SQL?', options: ['WHERE', 'ORDER BY', 'HAVING', 'FROM'], answer: 2 },
    { id: 'q3', prompt: 'Git?', options: ['git status', 'git init', 'git clone', 'git branch'], answer: 0 },
    { id: 'q4', prompt: 'Python?', options: ['list', 'tuple', 'set', 'dict'], answer: 3 },
  ],
})

const SAMPLE_V1_JSON = JSON.stringify({
  format: 'manabi-question-bank',
  schemaVersion: 1,
  id: 'manabi-sample-bank-v1',
  title: 'Ngân hàng đề mẫu Manabi v1',
  questions: [
    { id: 'q1', originalIndex: 1, type: 'single_choice', prompt: 'Q1', options: [{ id: 'opt-0', content: 'A' }, { id: 'opt-1', content: 'B' }], correctOptionIds: ['opt-1'] },
    { id: 'q2', originalIndex: 2, type: 'multiple_choice', prompt: 'Q2', options: [{ id: 'opt-0', content: 'A' }, { id: 'opt-1', content: 'B' }, { id: 'opt-2', content: 'C' }], correctOptionIds: ['opt-0', 'opt-1'] },
    { id: 'q3', originalIndex: 3, type: 'true_false', prompt: 'Q3', options: [{ id: 'opt-0', content: 'Đúng' }, { id: 'opt-1', content: 'Sai' }], correctOptionIds: ['opt-0'] },
    { id: 'q4', originalIndex: 4, type: 'single_choice', prompt: 'Q4', options: [{ id: 'opt-0', content: 'A' }, { id: 'opt-1', content: 'B' }], correctOptionIds: ['opt-0'] },
    { id: 'q5', originalIndex: 5, type: 'single_choice', prompt: 'Q5', options: [{ id: 'opt-0', content: 'A' }, { id: 'opt-1', content: 'B' }], correctOptionIds: ['opt-0'] },
    { id: 'q6', originalIndex: 6, type: 'single_choice', prompt: 'Q6', options: [{ id: 'opt-0', content: 'A' }, { id: 'opt-1', content: 'Cả A và B đều đúng' }], correctOptionIds: ['opt-0'], lockOptionOrder: true },
  ],
})

const SAMPLE_V1_CSV =
  'id,type,prompt,option_a,option_b,option_c,option_d,correct,explanation,chapter,difficulty,tags,lock_order\n' +
  'q1,single_choice,"Trong SQL, mệnh đề nào lọc nhóm sau ""GROUP BY""?",WHERE,HAVING,ORDER BY,FROM,B,"HAVING lọc nhóm",Ch1,easy,sql,false\n' +
  'q2,multiple_choice,"Chọn các cấu trúc:\n(nhiều đáp án)",list,dict,tuple,varchar,"A;B;C","list, dict, tuple",Ch2,medium,python,false\n' +
  'q3,true_false,"Giá trị 4",Đúng,Sai,,,A,"Đúng",Ch3,easy,math,false\n' +
  'q4,single_choice,"resilient?",Kiên cường,Mỏng manh,Chậm,Cả A và B,A,"Kiên cường",Ch4,easy,en,true\n'

const SAMPLE_V1_TSV =
  'id\ttype\tprompt\toption_a\toption_b\toption_c\toption_d\tcorrect\n' +
  'q1\tsingle_choice\tGit?\tgit status\tgit init\tgit clone\tgit branch\tA\n' +
  'q2\tmultiple_choice\tHTTP?\tGET\tHEAD\tPOST\tPUT\tA;B;D\n' +
  'q3\tsingle_choice\t学校?\tがっこう\tせんせい\tえき\tほん\tA\n'

describe('parseQuestionBankInput', () => {
  it('imports legacy samples/exam.json with exact 4 questions and B C A D answers', () => {
    const report = parseQuestionBankInput(EXAM_JSON)
    expect(report.detectedFormat).toBe('legacy-json')
    expect(report.errors).toEqual([])
    expect(report.warnings).toEqual([])
    expect(report.questions).toHaveLength(4)
    expect(report.questions.map((q) => q.correctOptionIds[0])).toEqual([
      'opt-1',
      'opt-2',
      'opt-0',
      'opt-3',
    ])
    expect(
      report.questions.map((q) => q.options.find((o) => o.id === q.correctOptionIds[0])?.content),
    ).toEqual(['Kitchen', 'HAVING', 'git status', 'dict'])
  })

  it('imports samples/question-bank-v1.json, csv and tsv cleanly', () => {
    const jsonRep = parseQuestionBankInput(SAMPLE_V1_JSON)
    expect(jsonRep.detectedFormat).toBe('json')
    expect(jsonRep.errors).toEqual([])
    expect(jsonRep.questions).toHaveLength(6)
    expect(jsonRep.questions[5].lockOptionOrder).toBe(true)

    const csvRep = parseQuestionBankInput(SAMPLE_V1_CSV)
    expect(csvRep.detectedFormat).toBe('csv')
    expect(csvRep.errors).toEqual([])
    expect(csvRep.questions).toHaveLength(4)
    expect(csvRep.questions[1].type).toBe('multiple_choice')
    expect(csvRep.questions[1].correctOptionIds).toEqual(['opt-0', 'opt-1', 'opt-2'])
    expect(csvRep.questions[1].prompt).toContain('\n')

    const tsvRep = parseQuestionBankInput(SAMPLE_V1_TSV)
    expect(tsvRep.detectedFormat).toBe('tsv')
    expect(tsvRep.errors).toEqual([])
    expect(tsvRep.questions).toHaveLength(3)
  })

  it('rejects invalid JSON, duplicate IDs, out-of-range answers, empty options, and multiple answers in single_choice', () => {
    expect(parseQuestionBankInput('{bad json').errors.length).toBeGreaterThan(0)

    const bad = parseQuestionBankInput(
      JSON.stringify({
        schemaVersion: 1,
        title: 'Bad',
        questions: [
          {
            id: 'q1',
            type: 'single_choice',
            prompt: '',
            options: [{ id: 'o1', content: 'A' }],
            correctOptionIds: ['o1'],
          },
          {
            id: 'q1',
            type: 'single_choice',
            prompt: 'Valid?',
            options: [
              { id: 'o1', content: 'A' },
              { id: 'o1', content: '' },
            ],
            correctOptionIds: ['o1', 'o99'],
          },
          {
            id: 'q3',
            type: 'single_choice',
            prompt: 'Two answers?',
            options: [
              { id: 'o1', content: 'A' },
              { id: 'o2', content: 'B' },
            ],
            correctOptionIds: ['o1', 'o2'],
          },
        ],
      }),
    )
    expect(bad.errors.length).toBeGreaterThanOrEqual(6)
  })

  it('keeps questions without answers as ungradable warnings instead of dropping them', () => {
    const rep = parseQuestionBankInput(
      JSON.stringify({
        schemaVersion: 1,
        title: 'Missing answer',
        questions: [
          {
            id: 'q1',
            type: 'single_choice',
            prompt: 'Chưa có đáp án?',
            options: [
              { id: 'o1', content: 'Một' },
              { id: 'o2', content: 'Hai' },
            ],
            correctOptionIds: [],
          },
        ],
      }),
    )
    expect(rep.errors).toEqual([])
    expect(rep.warnings).toHaveLength(1)
    expect(rep.questions).toHaveLength(1)
    expect(rep.stats.ungradable).toBe(1)
    expect(rep.stats.valid).toBe(0)
  })
})
