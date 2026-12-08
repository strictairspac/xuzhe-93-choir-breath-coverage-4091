<script setup lang="ts">
import { computed, ref } from 'vue'
import { controls } from '../domain/controls'
import { meta, rowTime } from '../core/workspace'
import { useWorkspace } from '../store'
import {
  breathArchive, compareParameters, detectTransfers, formatSeconds,
  gapStatusLabel, matchGaps,
} from '../core/compare'
import type { GapStatus } from '../core/compare'
import SectionHead from '../components/SectionHead.vue'

const app = useWorkspace()
const baselineId = ref(app.state.runs[1]?.id ?? app.state.runs[0]?.id ?? '')
const candidateId = ref(app.state.runs[0]?.id ?? '')
const changesOnly = ref(false)

const baseline = computed(() => app.state.runs.find(run => run.id === baselineId.value))
const candidate = computed(() => app.state.runs.find(run => run.id === candidateId.value))

const fieldLabels = new Map(controls.map(field => [field.key, field.label]))

const allParameterRows = computed(() =>
  baseline.value && candidate.value ? compareParameters(baseline.value, candidate.value, fieldLabels) : [])

const parameterRows = computed(() =>
  changesOnly.value ? allParameterRows.value.filter(row => !row.same) : allParameterRows.value)

const settingsAligned = computed(() => allParameterRows.value.every(row => row.same))

const transfers = computed(() =>
  baseline.value && candidate.value ? detectTransfers(baseline.value, candidate.value) : [])

const gapMatches = computed(() => {
  if (!baseline.value || !candidate.value) return []
  const rows = matchGaps(baseline.value, candidate.value)
  return changesOnly.value ? rows.filter(row => row.status !== 'unchanged') : rows
})

const archiveRows = computed(() => {
  if (!baseline.value || !candidate.value) return { before: [], after: [] }
  return {
    before: breathArchive(baseline.value, transfers.value),
    after: breathArchive(candidate.value, transfers.value),
  }
})

const toneFor = (status: GapStatus) =>
  status === 'unchanged' ? 'good' : status === 'opened' || status === 'closed' ? 'neutral' : 'warn'

const metrics = (run: NonNullable<typeof baseline.value>) =>
  new Map(run.result.metrics.map(metric => [metric.label, metric.value]))
const findings = (run: NonNullable<typeof baseline.value>) => new Map(run.result.findings.map(finding => [
  finding.id, [finding.value, finding.detail, { good: '通过', warn: '需复核', neutral: '记录' }[finding.tone]].join(' · '),
]))

const groups = computed(() => {
  const left = baseline.value
  const right = candidate.value
  if (!left || !right) return []
  function rows(first: Map<string, string>, second: Map<string, string>, labels = new Map<string, string>()) {
    return [...new Set([...first.keys(), ...second.keys()])].map(key => ({
      key, label: labels.get(key) ?? key, before: first.get(key), after: second.get(key),
      changed: first.get(key) !== second.get(key),
    })).filter(row => !changesOnly.value || row.changed)
  }
  const titles = new Map([...left.result.findings, ...right.result.findings].map(finding => [finding.id, finding.title]))
  return [
    { title: '结果指标', rows: rows(metrics(left), metrics(right)) },
    { title: '逐项发现（按演算当次编号）', rows: rows(findings(left), findings(right), titles) },
    {
      title: '参与演算的记录',
      rows: rows(new Map(left.inputs.map(name => [name, '已选'])), new Map(right.inputs.map(name => [name, '已选']))),
    },
  ]
})
</script>

<template>
  <main>
    <SectionHead :title="meta.modules[4]" hint="先按声部与时间区间定下缺口对应规则，再记录缩短、平移、消失或新增；旧演算的换气拍位原样保留。" />
    <section v-if="!baseline || !candidate" class="empty">
      至少保存两份演算才能对照。<RouterLink class="app-link" to="/workbench">返回{{ meta.modules[2] }}</RouterLink>
    </section>
    <template v-else>
      <section class="panel comparison-controls">
        <div class="form-grid">
          <label class="field"><span>基准演算（上周）</span><select v-model="baselineId">
            <option v-for="(run, index) in app.state.runs" :key="run.id" :value="run.id" :disabled="run.id === candidateId">
              第 {{ app.state.runs.length - index }} 次 · {{ run.scenario }} · {{ rowTime(run.at) }}
            </option>
          </select></label>
          <label class="field"><span>比较演算（本周）</span><select v-model="candidateId">
            <option v-for="(run, index) in app.state.runs" :key="run.id" :value="run.id" :disabled="run.id === baselineId">
              第 {{ app.state.runs.length - index }} 次 · {{ run.scenario }} · {{ rowTime(run.at) }}
            </option>
          </select></label>
        </div>
        <div class="actions">
          <AppButton @click="[baselineId, candidateId] = [candidateId, baselineId]">交换演算</AppButton>
          <label><input v-model="changesOnly" type="checkbox" /> 仅显示差异</label>
        </div>
      </section>

      <div class="form-grid comparison-summaries">
        <section class="panel" data-testid="baseline-result"><small>基准结论</small><h2>{{ baseline.result.headline }}</h2></section>
        <section class="panel" data-testid="candidate-result"><small>比较结论</small><h2>{{ candidate.result.headline }}</h2></section>
      </div>

      <section class="panel comparison-group" data-testid="gap-correspondence">
        <h2>缺口对应规则与结论</h2>
        <p class="rule-note">
          对应只按「声部 + 半开时间区间是否重叠」逐段一对一匹配，不依赖缺口编号或延续标记：
          同一声部内时间重叠的新旧缺口记为同一段（缩短 / 变长 / 平移 / 不变，仅一条提醒）；
          不重叠的旧缺口记为消失，无旧缺口对应的新缺口记为新增，二者不并条；跨声部缺口永不对应。
        </p>
        <div class="actions">
          <StatusPill :tone="settingsAligned ? 'good' : 'warn'">
            {{ settingsAligned ? '节拍速度与最少人数一致' : '参数已变化，时间窗口需按各自演算判读' }}
          </StatusPill>
          <StatusPill v-for="row in parameterRows.filter(row => !row.same)" :key="row.key" tone="warn">
            {{ row.label }}：{{ row.before }} → {{ row.after }}
          </StatusPill>
        </div>
        <p v-if="transfers.length" class="transfer-note" data-testid="transfer-notice">
          <strong>调组团员：</strong>
          <span v-for="notice in transfers" :key="notice.id">
            {{ notice.name }}（编号 {{ notice.id }}）由「{{ notice.from }}」调入「{{ notice.to }}」，
            本周换气 {{ notice.beat }} 拍 / {{ notice.duration }} 秒；她在两个声部的缺口分别按所属声部独立对应。
          </span>
        </p>
        <p v-if="!gapMatches.length">{{ changesOnly ? '缺口没有差异。' : '两份演算都没有覆盖缺口。' }}</p>
        <table v-else class="gap-table">
          <thead>
            <tr>
              <th scope="col">声部</th><th scope="col">基准缺口（上周）</th><th scope="col">比较缺口（本周）</th>
              <th scope="col">时长变化</th><th scope="col">对应结论</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="match in gapMatches" :key="match.key" :data-testid="`gap-row-${match.status}`">
              <th scope="row">{{ match.group }}</th>
              <td>
                <template v-if="match.before">{{ formatSeconds(match.before.start) }}–{{ formatSeconds(match.before.end) }} 秒
                  <small>最低 {{ match.before.voices }} 人</small></template>
                <span v-else class="muted">—</span>
              </td>
              <td>
                <template v-if="match.after">{{ formatSeconds(match.after.start) }}–{{ formatSeconds(match.after.end) }} 秒
                  <small>最低 {{ match.after.voices }} 人</small></template>
                <span v-else class="muted">—</span>
              </td>
              <td>
                <template v-if="match.before && match.after">
                  {{ formatSeconds(match.beforeWidth) }} 秒 → {{ formatSeconds(match.afterWidth) }} 秒
                </template>
                <template v-else-if="match.before">{{ formatSeconds(match.beforeWidth) }} 秒 → 0 秒</template>
                <template v-else>0 秒 → {{ formatSeconds(match.afterWidth) }} 秒</template>
              </td>
              <td><StatusPill :tone="toneFor(match.status)">{{ gapStatusLabel[match.status] }}</StatusPill></td>
            </tr>
          </tbody>
        </table>
      </section>

      <section class="panel comparison-group" data-testid="breath-archive">
        <h2>换气拍位存档（重算不改写历史）</h2>
        <p class="rule-note">每份演算保存当时使用的换气拍位与时长；带调组标记的团员只在本周行内提示，上周数据保持原样。</p>
        <div class="form-grid archive-grid">
          <div>
            <h3>基准演算 · {{ baseline.scenario }}</h3>
            <table class="archive-table">
              <thead><tr><th>团员</th><th>声部</th><th>拍位</th><th>时长</th></tr></thead>
              <tbody>
                <tr v-for="row in archiveRows.before" :key="row.id">
                  <td>{{ row.name }}<small v-if="row.transferred"> 调组前</small></td>
                  <td>{{ row.group || '旧记录待复核' }}</td>
                  <td>{{ Number.isFinite(row.beat) ? row.beat : '待复核' }}</td>
                  <td>{{ Number.isFinite(row.duration) ? row.duration + ' 秒' : '待复核' }}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <div>
            <h3>比较演算 · {{ candidate.scenario }}</h3>
            <table class="archive-table">
              <thead><tr><th>团员</th><th>声部</th><th>拍位</th><th>时长</th></tr></thead>
              <tbody>
                <tr v-for="row in archiveRows.after" :key="row.id">
                  <td>{{ row.name }}<StatusPill v-if="row.transferred" tone="warn">已调组</StatusPill></td>
                  <td>{{ row.group || '旧记录待复核' }}</td>
                  <td>{{ Number.isFinite(row.beat) ? row.beat : '待复核' }}</td>
                  <td>{{ Number.isFinite(row.duration) ? row.duration + ' 秒' : '待复核' }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section v-for="group in groups" :key="group.title" class="panel comparison-group">
        <h2>{{ group.title }}</h2>
        <p v-if="!group.rows.length">{{ changesOnly ? '此处没有差异。' : '此处没有数据。' }}</p>
        <table v-else>
          <thead><tr><th scope="col">项目</th><th scope="col">基准</th><th scope="col">比较</th></tr></thead>
          <tbody>
            <tr v-for="row in group.rows" :key="row.key">
              <th scope="row">{{ row.label }} <StatusPill v-if="row.changed" tone="warn">有差异</StatusPill></th>
              <td>{{ row.before ?? '未记录' }}</td><td>{{ row.after ?? '未记录' }}</td>
            </tr>
          </tbody>
        </table>
      </section>
    </template>
  </main>
</template>
