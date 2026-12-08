import type { BreathEntry, GapWindow, Snapshot } from './types'

/**
 * 演算对照的稳定对应规则（纯函数，不依赖页面状态）：
 *
 * 缺口没有延续标记，因此不依赖编号或人工标记，只按声部和半开时间区间匹配。
 * 1. 先按声部分组，跨声部的缺口永不对应（调组后旧声部缺口与新声部缺口各算各的）。
 * 2. 同一声部内按起点排序，逐段选择与旧缺口时间重叠、且起点最早的新缺口，一对一匹配；
 *    已经匹配过的新缺口不再参与后续匹配，缩短、平移都只会产生一条对照，不会拆成重复提醒。
 * 3. 没有任何时间重叠的旧缺口记为「消失」；没有对应旧缺口的新缺口记为「新增」
 *    （旧缺口消失后另起的一段不会并进旧记录）。
 * 4. 匹配上的两段再按时长与起点判定为 不变 / 缩短 / 变长 / 平移。
 */

export type GapStatus = 'unchanged' | 'shortened' | 'extended' | 'shifted' | 'closed' | 'opened'

export const gapStatusLabel: Record<GapStatus, string> = {
  unchanged: '持续不变',
  shortened: '缩短',
  extended: '变长',
  shifted: '平移',
  closed: '旧缺口消失',
  opened: '新增缺口',
}

export type GapMatch = {
  key: string
  group: string
  status: GapStatus
  before?: GapWindow
  after?: GapWindow
  beforeWidth: number
  afterWidth: number
}

export type TransferNotice = {
  id: string
  name: string
  from: string
  to: string
  beat: number
  duration: number
}

export type ParameterNotice = {
  key: string
  label: string
  before: string
  after: string
  same: boolean
}

export type BreathRow = {
  id: string
  name: string
  group: string
  beat: number
  duration: number
  start: number
  end: number
  transferred: boolean
}

const overlap = (before: GapWindow, after: GapWindow) =>
  before.group === after.group && before.start < after.end && after.start < before.end

export function matchGaps(baseline: Snapshot, candidate: Snapshot): GapMatch[] {
  const oldGaps = readGaps(baseline)
  const newGaps = readGaps(candidate)
  const groups = [...new Set([...oldGaps.map(gap => gap.group), ...newGaps.map(gap => gap.group)])]
  const matches: GapMatch[] = []

  for (const group of groups) {
    const before = oldGaps.filter(gap => gap.group === group).sort((a, b) => a.start - b.start || a.end - b.end)
    const after = newGaps.filter(gap => gap.group === group).sort((a, b) => a.start - b.start || a.end - b.end)
    const taken = new Set<number>()

    for (const oldGap of before) {
      let pick = -1
      for (const [index, newGap] of after.entries()) {
        if (taken.has(index) || !overlap(oldGap, newGap)) continue
        if (pick === -1 || newGap.start < after[pick].start) pick = index
      }
      if (pick === -1) {
        matches.push({
          key: `closed:${group}:${oldGap.start}`, group, status: 'closed', before: oldGap,
          beforeWidth: oldGap.end - oldGap.start, afterWidth: 0,
        })
        continue
      }
      taken.add(pick)
      const newGap = after[pick]
      matches.push({
        key: `pair:${group}:${oldGap.start}:${newGap.start}`, group,
        status: classify(oldGap, newGap), before: oldGap, after: newGap,
        beforeWidth: oldGap.end - oldGap.start, afterWidth: newGap.end - newGap.start,
      })
    }

    after.forEach((newGap, index) => {
      if (taken.has(index)) return
      matches.push({
        key: `opened:${group}:${newGap.start}`, group, status: 'opened', after: newGap,
        beforeWidth: 0, afterWidth: newGap.end - newGap.start,
      })
    })
  }

  return matches.sort((a, b) =>
    a.group.localeCompare(b.group, 'zh-CN') ||
    (a.before?.start ?? a.after?.start ?? 0) - (b.before?.start ?? b.after?.start ?? 0))
}

function classify(before: GapWindow, after: GapWindow): GapStatus {
  const sameWidth = before.end - before.start === after.end - after.start
  const sameStart = before.start === after.start
  if (sameWidth && sameStart) return 'unchanged'
  if (sameStart && !sameWidth) return after.end - after.start < before.end - before.start ? 'shortened' : 'extended'
  if (sameWidth && !sameStart) return 'shifted'
  return after.end - after.start < before.end - before.start ? 'shortened' : 'extended'
}

/** 调组团员：同一团员编号在两份演算里所属声部不同。 */
export function detectTransfers(baseline: Snapshot, candidate: Snapshot): TransferNotice[] {
  const oldMembers = new Map(readEntries(baseline).map(entry => [entry.id, entry]))
  const notices: TransferNotice[] = []
  for (const next of readEntries(candidate)) {
    const previous = oldMembers.get(next.id)
    if (previous && previous.group !== next.group) {
      notices.push({
        id: next.id, name: next.name, from: previous.group, to: next.group,
        beat: next.beat, duration: next.duration,
      })
    }
  }
  return notices.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'))
}

export function compareParameters(baseline: Snapshot, candidate: Snapshot, labels: Map<string, string>): ParameterNotice[] {
  const keys = [...new Set([...Object.keys(baseline.parameters), ...Object.keys(candidate.parameters)])]
  return keys.map(key => {
    const before = String(baseline.parameters[key] ?? '')
    const after = String(candidate.parameters[key] ?? '')
    return { key, label: labels.get(key) ?? key, before, after, same: before === after }
  })
}

/** 保留每份演算当时的换气拍位与时长；调组团员在表内标注，不修改原快照。 */
export function breathArchive(run: Snapshot, transfers: TransferNotice[]): BreathRow[] {
  const transferred = new Set(transfers.map(notice => notice.id))
  return readEntries(run)
    .map(entry => ({ ...entry, transferred: transferred.has(entry.id) }))
    .sort((a, b) =>
      a.group.localeCompare(b.group, 'zh-CN') || a.start - b.start || a.name.localeCompare(b.name, 'zh-CN'))
}

export function readGaps(run: Snapshot): GapWindow[] {
  if (Array.isArray(run.result.gaps)) return run.result.gaps
  return legacyGaps(run)
}

export function readEntries(run: Snapshot): BreathEntry[] {
  if (Array.isArray(run.entries) && run.entries.length) return run.entries
  return legacyEntries(run)
}

/** 兼容没有结构化缺口的旧演算：从当时的逐项发现文本还原时间窗口，不改动旧快照。 */
function legacyGaps(run: Snapshot): GapWindow[] {
  const minimum = Number(run.parameters.minimum) || 0
  return run.result.findings
    .filter(finding => finding.id.startsWith('gap-'))
    .map(finding => {
      const match = /([\d.]+)–([\d.]+)\s*秒内最低\s*(\d+)\s*人/.exec(finding.detail)
      const group = finding.id.slice(4, finding.id.lastIndexOf('-'))
      const index = Number(finding.id.slice(finding.id.lastIndexOf('-') + 1))
      if (!match) return { group, index, start: 0, end: 0, voices: 0, minimum }
      return {
        group,
        index,
        start: Math.round(Number(match[1]) * 1e6),
        end: Math.round(Number(match[2]) * 1e6),
        voices: Number(match[3]),
        minimum,
      }
    })
}

/** 兼容没有换气归档的旧演算：从输入名称行解析编号，拍位与时长已丢失时明确标注待复核。 */
function legacyEntries(run: Snapshot): BreathEntry[] {
  return run.inputs.map(line => {
    const [name, id = ''] = line.split(' · ')
    return { id, name: name ?? line, group: '', beat: NaN, duration: NaN, start: NaN, end: NaN }
  })
}

export const formatSeconds = (microseconds: number) =>
  Number.isFinite(microseconds) ? (microseconds / 1e6).toFixed(3).replace(/0+$/, '').replace(/\.$/, '') : '待复核'
