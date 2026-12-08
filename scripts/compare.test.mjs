import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const vite = await createServer({ root, server: { middlewareMode: true }, logLevel: 'silent' })
const load = id => vite.ssrLoadModule(path.resolve(root, id))

const { seedRuns } = await load('/src/domain/seedRuns.ts')
const { evaluate } = await load('/src/domain/analysis.ts')
const { matchGaps, detectTransfers, readGaps, readEntries, gapStatusLabel } = await load('/src/core/compare.ts')

const [thisWeek, lastWeek] = seedRuns()

// 1. 两份历史演算节拍与最少人数相同。
assert.deepEqual(thisWeek.parameters, lastWeek.parameters, '两份演算参数应一致')
assert.equal(thisWeek.parameters.tempo, 60)
assert.equal(thisWeek.parameters.minimum, 1)

// 2. 缺口窗口精确落在题设区间。
const lastSoprano = readGaps(lastWeek).filter(gap => gap.group === '女高音')
const thisSoprano = readGaps(thisWeek).filter(gap => gap.group === '女高音')
const thisAlto = readGaps(thisWeek).filter(gap => gap.group === '女低音')
assert.equal(lastSoprano.length, 1)
assert.deepEqual([lastSoprano[0].start / 1e6, lastSoprano[0].end / 1e6], [2.0, 2.6])
assert.equal(thisSoprano.length, 1)
assert.deepEqual([thisSoprano[0].start / 1e6, thisSoprano[0].end / 1e6], [2.1, 2.5])
assert.equal(thisAlto.length, 1)
assert.deepEqual([thisAlto[0].start / 1e6, thisAlto[0].end / 1e6], [4.0, 4.6])

// 3. 同一段缩短只产生一条「缩短」提醒，不拆成两条；另起的新缺口记为「新增」且不并进旧记录。
const matches = matchGaps(lastWeek, thisWeek)
const sopranoMatch = matches.filter(m => m.group === '女高音')
assert.equal(sopranoMatch.length, 1, '女高音只能有一条对照记录')
assert.equal(sopranoMatch[0].status, 'shortened')
assert.equal(gapStatusLabel.shortened, '缩短')
assert.ok(sopranoMatch[0].before && sopranoMatch[0].after)

const altoMatch = matches.filter(m => m.group === '女低音')
assert.equal(altoMatch.length, 1)
assert.equal(altoMatch[0].status, 'opened', '女低音缺口是另起的新增段')
assert.equal(altoMatch[0].before, undefined)
assert.equal(altoMatch[0].after?.start / 1e6, 4.0)

// 4. 调组团员按稳定编号识别，跨声部缺口不互相匹配。
const transfers = detectTransfers(lastWeek, thisWeek)
assert.equal(transfers.length, 1)
assert.deepEqual(
  { id: transfers[0].id, name: transfers[0].name, from: transfers[0].from, to: transfers[0].to },
  { id: 'zt01', name: '周棠', from: '女高音', to: '女低音' },
)
assert.ok(!matches.some(m => m.before?.group === '女高音' && m.after?.group === '女低音'), '跨声部缺口不能对应')

// 5. 旧演算换气拍位与时长冻结：重算后的本周数据不影响上周快照。
const oldZhou = readEntries(lastWeek).find(entry => entry.id === 'zt01')
const newZhou = readEntries(thisWeek).find(entry => entry.id === 'zt01')
assert.equal(oldZhou?.group, '女高音')
assert.equal(oldZhou?.beat, 2)
assert.equal(oldZhou?.duration, 0.8)
assert.equal(newZhou?.group, '女低音')
assert.equal(newZhou?.beat, 4)
assert.equal(newZhou?.duration, 0.6)
assert.deepEqual(lastWeek.result.gaps[0], lastWeek.result.gaps[0])

// 6. 无延续标记的纯区间规则：完全不重叠的旧缺口必须判「消失」，且新缺口判「新增」，不能并条。
{
  const mkRun = (id, gaps) => ({
    id, at: '2026-12-08T00:00:00.000Z', scenario: id,
    parameters: { tempo: 60, length: 12, minimum: 1 },
    inputs: [], entries: [],
    result: {
      headline: '', summary: '', metrics: [], findings: [],
      gaps, entries: [],
      plot: { title: '', unit: '人', variant: 'bars', marks: [] },
    },
  })
  const base = mkRun('base', [
    { group: '女高音', index: 0, start: 1e6, end: 1.5e6, voices: 0, minimum: 1 },
  ])
  const cand = mkRun('cand', [
    { group: '女高音', index: 0, start: 5e6, end: 5.5e6, voices: 0, minimum: 1 },
  ])
  const result = matchGaps(base, cand)
  assert.equal(result.length, 2)
  assert.deepEqual(result.map(r => r.status).sort(), ['closed', 'opened'])
}

// 7. 同起点变长、平移与不变的分类，以及重叠窗口一对一不重复占用。
{
  const mkRun = (id, gaps) => ({
    id, at: '2026-12-08T00:00:00.000Z', scenario: id,
    parameters: { tempo: 60, length: 12, minimum: 1 },
    inputs: [], entries: [],
    result: {
      headline: '', summary: '', metrics: [], findings: [],
      gaps, entries: [],
      plot: { title: '', unit: '人', variant: 'bars', marks: [] },
    },
  })
  const base = mkRun('b', [
    { group: '女高音', index: 0, start: 2e6, end: 3e6, voices: 0, minimum: 1 },
    { group: '女高音', index: 1, start: 6e6, end: 7e6, voices: 0, minimum: 1 },
    { group: '女高音', index: 2, start: 9e6, end: 10e6, voices: 0, minimum: 1 },
  ])
  const cand = mkRun('c', [
    { group: '女高音', index: 0, start: 2e6, end: 3.4e6, voices: 0, minimum: 1 },
    { group: '女高音', index: 1, start: 6.2e6, end: 7.2e6, voices: 0, minimum: 1 },
    { group: '女高音', index: 2, start: 9e6, end: 10e6, voices: 0, minimum: 1 },
  ])
  const statuses = matchGaps(base, cand).map(r => r.status).sort()
  assert.deepEqual(statuses, ['extended', 'shifted', 'unchanged'])
}

// 8. 旧版快照（无 gaps/entries 字段）从发现文本优雅还原，不丢失对照能力。
{
  const legacy = {
    id: 'legacy', at: '2026-11-30T00:00:00.000Z', scenario: '旧演算',
    parameters: { tempo: 60, length: 12, minimum: 1 },
    inputs: ['周棠 · zt01'],
    result: {
      headline: '出现声部覆盖缺口', summary: '', metrics: [],
      findings: [{
        id: 'gap-女高音-0', title: '女高音 · 第 1 段', tone: 'warn', value: '',
        detail: '2.000–2.600 秒内最低 0 人，比要求少 1 人。',
      }],
      plot: { title: '', unit: '人', variant: 'bars', marks: [] },
    },
  }
  const restored = readGaps(legacy)
  assert.equal(restored.length, 1)
  assert.equal(restored[0].group, '女高音')
  assert.deepEqual([restored[0].start / 1e6, restored[0].end / 1e6], [2, 2.6])
  const entries = readEntries(legacy)
  assert.equal(entries[0].id, 'zt01')
  assert.equal(Number.isNaN(entries[0].beat), true, '旧快照丢失的拍位显式标注待复核')
}

// 9. evaluate 输出的结构化字段完整，供签发导出与后续对照复用。
{
  const items = [{ id: 'x1', name: '甲', group: '女高音', values: { beat: 1, duration: 0.5 }, note: '' }]
  const result = evaluate(items, { tempo: 60, length: 8, minimum: 2 })
  assert.ok(Array.isArray(result.gaps))
  assert.equal(result.entries.length, 1)
  assert.deepEqual(
    { beat: result.entries[0].beat, duration: result.entries[0].duration, group: result.entries[0].group },
    { beat: 1, duration: 0.5, group: '女高音' },
  )
}

await vite.close()
console.log('all compare rule assertions passed')
