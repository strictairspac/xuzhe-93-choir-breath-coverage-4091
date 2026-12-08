import { evaluate } from './analysis'
import type { Item, Parameters, Snapshot } from '../core/types'

/**
 * 上周与本周两份历史演算的冻结输入。
 * 节拍速度（60 BPM，一拍折 1 秒）与每声部最少发声人数（1 人）两份相同。
 * 团员「周棠」（编号 zt01）上周在女高音、本周调组到女低音，编号保持不变。
 * 旧演算只保存当时使用的换气拍位与时长，本周重算不会改写上周数据。
 */
const sharedParameters: Parameters = { tempo: 60, length: 12, minimum: 1 }

const lastWeekItems: Item[] = [
  // 女高音两人换气区间交集为 2.0–2.6 秒，形成上周缺口。
  { id: 'zt01', name: '周棠', group: '女高音', values: { beat: 2, duration: 0.8 }, note: '长音中段换气。' },
  { id: 'zy02', name: '章怡', group: '女高音', values: { beat: 2, duration: 0.6 }, note: '与周棠同时换气。' },
  // 女低音两人错开，上周无缺口。
  { id: 'yt04', name: '叶遥', group: '女低音', values: { beat: 3, duration: 0.7 }, note: '弱拍提前吸气。' },
  { id: 'ft05', name: '费桐', group: '女低音', values: { beat: 6, duration: 0.65 }, note: '与前一人错开三拍。' },
  { id: 'wj06', name: '吴峻', group: '男高音', values: { beat: 6, duration: 0.68 }, note: '对照指挥左手提示。' },
  { id: 'cl07', name: '岑林', group: '男高音', values: { beat: 7, duration: 0.59 }, note: '前一位回归后吸气。' },
  { id: 'sn08', name: '邵宁', group: '男低音', values: { beat: 8, duration: 0.71 }, note: '关注和声换位支撑。' },
  { id: 'xd09', name: '许冬', group: '男低音', values: { beat: 9, duration: 0.6 }, note: '第二行谱末前换气。' },
]

const thisWeekItems: Item[] = [
  // 周棠调组到女低音，换气拍位随新声部重新安排。
  { id: 'zt01', name: '周棠', group: '女低音', values: { beat: 4, duration: 0.6 }, note: '调入女低音后的新拍位。' },
  // 女高音本周由章怡与新团员沈柠组成，换气交集收窄为 2.1–2.5 秒。
  { id: 'zy02', name: '章怡', group: '女高音', values: { beat: 2.1, duration: 0.6 }, note: '本周起点后移。' },
  { id: 'sn03', name: '沈柠', group: '女高音', values: { beat: 2.1, duration: 0.4 }, note: '新补入女高音。' },
  // 女低音三人在 4.0–4.6 秒同时换气，旧缺口之外另起一段新缺口。
  { id: 'yt04', name: '叶遥', group: '女低音', values: { beat: 4, duration: 0.7 }, note: '与调入团员同段换气。' },
  { id: 'ft05', name: '费桐', group: '女低音', values: { beat: 4, duration: 0.8 }, note: '三人同时换气形成新缺口。' },
  { id: 'wj06', name: '吴峻', group: '男高音', values: { beat: 6, duration: 0.68 }, note: '对照指挥左手提示。' },
  { id: 'cl07', name: '岑林', group: '男高音', values: { beat: 7, duration: 0.59 }, note: '前一位回归后吸气。' },
  { id: 'sn08', name: '邵宁', group: '男低音', values: { beat: 8, duration: 0.71 }, note: '关注和声换位支撑。' },
  { id: 'xd09', name: '许冬', group: '男低音', values: { beat: 9, duration: 0.6 }, note: '第二行谱末前换气。' },
]

function snapshot(id: string, at: string, scenario: string, items: Item[]): Snapshot {
  const result = evaluate(items, sharedParameters)
  return {
    id,
    at,
    scenario,
    parameters: { ...sharedParameters },
    inputs: items.map(item => item.name + ' · ' + item.id),
    entries: result.entries.map(entry => ({ ...entry })),
    result,
  }
}

export function seedRuns(): Snapshot[] {
  // 固定在本周二与上周二，保证首次打开即有跨周对照，且时间顺序稳定。
  return [
    snapshot('seed-run-this-week', '2026-12-08T09:30:00.000Z', '本周排练演算（常速错开档）', thisWeekItems),
    snapshot('seed-run-last-week', '2026-12-01T09:30:00.000Z', '上周排练演算（常速错开档）', lastWeekItems),
  ]
}
