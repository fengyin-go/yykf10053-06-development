<template>
  <section class="page" data-module="debrief">
    <header class="page-head">
      <div>
        <h2>收队总结</h2>
        <p class="page-desc">
          核对总结编号与任务编号，用收队联络证据办理回话认领；签收结果回写通讯待办，未认领的呼叫留在待补追。
        </p>
      </div>
      <div class="page-actions">
        <button class="btn primary" data-testid="open-create" type="button" @click="openCreate">登记总结</button>
        <button class="btn" data-testid="export" type="button" @click="exportRows">导出收队总结清单</button>
      </div>
    </header>

    <div class="stat-row">
      <article v-for="item in stats" :key="item.label" class="stat-card">
        <span class="stat-label">{{ item.label }}</span>
        <strong class="stat-value">{{ item.value }}</strong>
      </article>
    </div>

    <!-- 收队签收：只认领与总结同一次出动的接收件 -->
    <section class="panel" data-testid="debrief-claim-panel">
      <header class="panel-head">
        <h3>收队联络证据签收</h3>
        <p class="panel-hint">
          选择本次出动的总结与手机导入的接收件；接收件必须属于同一任务，分享已取消或已被追回的来件不能签收。
        </p>
      </header>

      <form class="filter-bar" @submit.prevent>
        <label class="filter-item">
          <span>收队总结</span>
          <select v-model="selectedSummaryId" data-testid="claim-summary">
            <option value="">请选择总结</option>
            <option v-for="row in debriefRows" :key="String(row.id)" :value="String(row.id)">
              {{ row['总结编号'] }}（任务 {{ row['任务编号'] || '未填任务' }}，{{ row.status }}）
            </option>
          </select>
        </label>
        <label class="filter-item">
          <span>本次出动任务</span>
          <input v-model="mission" data-testid="claim-mission" placeholder="例如 M6" />
        </label>
        <button class="btn" data-testid="claim-refresh" type="button" @click="refreshBoard">刷新接收件</button>
      </form>

      <div class="table-scroll"><table class="data-table">
        <thead>
          <tr>
            <th>接收件</th>
            <th>任务</th>
            <th>通讯</th>
            <th>呼号</th>
            <th>对话</th>
            <th>状态</th>
            <th>签收 / 追回</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="receipt in documentReceipts"
            :key="receipt.receiptId"
            :data-testid="`claim-receipt-${receipt.receiptId}`"
            :data-status="receipt.status"
          >
            <td>{{ receipt.receiptId }}</td>
            <td>{{ receipt.mission }}</td>
            <td>{{ receipt.commId }}</td>
            <td>{{ receipt.callsign }}</td>
            <td>{{ receipt.conversationId }} · {{ receipt.conversation }}</td>
            <td>{{ receipt.status }}</td>
            <td class="row-actions">
              <button
                class="link"
                type="button"
                :data-testid="`claim-receipt-${receipt.receiptId}-sign`"
                @click="doSign(receipt.receiptId)"
              >
                签收认领
              </button>
              <button
                class="link"
                type="button"
                :data-testid="`claim-receipt-${receipt.receiptId}-recall`"
                @click="doRecall(receipt.receiptId)"
              >
                发送者追回
              </button>
            </td>
          </tr>
          <tr v-if="!documentReceipts.length">
            <td colspan="7" class="empty-state">还没有接收件，请先在通讯记录里从文件入口导入分享包</td>
          </tr>
        </tbody>
      </table></div>

      <ul class="mini-list">
        <li v-for="claim in board.claims" :key="claim.claimId" :data-testid="`claim-row-${claim.claimId}`">
          <span class="tag">已认领</span>
          {{ claim.summaryCode }} → {{ claim.commId }} 呼号 {{ claim.callsign }}，依据对话 {{ claim.conversationId }}（{{ claim.source }}）
        </li>
        <li v-for="todo in pendingTodos" :key="todo.commId">
          <span class="tag">待补追</span>
          {{ todo.commId }}（{{ todo.mission }}）— {{ todo.note }}
        </li>
      </ul>
      <p v-if="message" class="error-text" data-testid="claim-message">{{ message }}</p>
    </section>

    <form class="filter-bar" @submit.prevent="reload">
      <label v-for="field in filterFields" :key="field" class="filter-item">
        <span>{{ field }}</span>
        <input v-model="filters[field]" :data-testid="`filter-${field}`" :placeholder="`按${field}检索`" />
      </label>
      <button class="btn" data-testid="query" type="submit">查询</button>
      <button class="btn ghost" data-testid="reset" type="button" @click="resetFilters">重置条件</button>
    </form>

    <div class="table-scroll"><table class="data-table">
      <thead>
        <tr>
          <th v-for="column in meta.fields" :key="column">{{ column }}</th>
          <th>当前状态</th>
          <th>可执行动作</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="row in rows" :key="String(row.id)" :data-testid="`row-${row.id}`" :data-status="String(row.status)">
          <td v-for="column in meta.fields" :key="column">{{ row[column] ?? '—' }}</td>
          <td>{{ row.status }}</td>
          <td class="row-actions">
            <button
              v-for="action in meta.actions"
              :key="action"
              class="link"
              type="button"
              :data-testid="`action-${row.id}-${action}`"
              @click="runAction(action, row)"
            >
              {{ action }}
            </button>
          </td>
        </tr>
        <tr v-if="!rows.length">
          <td :colspan="meta.fields.length + 2" class="empty-state">暂无收队总结数据，可先登记总结</td>
        </tr>
      </tbody>
    </table></div>

    <div v-if="showCreate" class="modal-backdrop" data-testid="create-modal">
      <form class="modal" @submit.prevent="submitCreate">
        <h3>登记总结</h3>
        <label v-for="field in meta.fields" :key="field" class="create-field">
          <span>{{ field }}</span>
          <input v-model="createValues[field]" :data-testid="`create-${field}`" :required="requiredFields.includes(field)" />
        </label>
        <div class="page-actions">
          <button class="btn" type="button" @click="showCreate = false">取消</button>
          <button class="btn primary" data-testid="submit-create" type="submit" :disabled="creating">
            {{ creating ? '提交中…' : '确认登记' }}
          </button>
        </div>
      </form>
    </div>

    <footer class="page-foot">
      <span>共 {{ total }} 条收队总结记录</span>
      <span v-if="errorMessage" class="error-text">{{ errorMessage }}</span>
    </footer>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'

import {
  commReceipt,
  commShareBoard,
  createEntry,
  downloadEntries,
  listEntries,
  moduleMeta,
  runAction as applyAction,
} from '@/api/local-service'
import type { Receipt } from '@/domain/comm-share'
import type { EntryRow } from '@/data/types'

const meta = moduleMeta('debrief')
const rows = ref<EntryRow[]>([])
const debriefRows = ref<EntryRow[]>([])
const total = ref(0)
const errorMessage = ref('')
const message = ref('')
const filters = ref<Record<string, string>>({})
const filterFields = meta.fields.slice(0, 3)
const requiredFields = ['总结编号', '任务编号', '经验记录']
const showCreate = ref(false)
const creating = ref(false)
const createValues = ref<Record<string, string>>({})
const board = ref(commShareBoard())
const selectedSummaryId = ref('')
const mission = ref('M6')

const documentReceipts = computed<Receipt[]>(() => {
  if (!mission.value.trim()) return board.value.receipts
  return board.value.receipts.filter((receipt) => receipt.mission === mission.value.trim())
})

const pendingTodos = computed(() => board.value.todos.filter((todo) => todo.status === '待补追'))

const stats = computed(() => [
  { label: meta.metrics[0], value: total.value },
  { label: meta.metrics[1], value: rows.value.filter((row) => row.status === meta.statuses[1]).length },
  { label: meta.metrics[2], value: rows.value.filter((row) => row.status === '已确认').length },
])

watch(
  () => selectedSummaryId.value,
  (value) => {
    const row = debriefRows.value.find((item) => String(item.id) === value)
    if (row) mission.value = String(row['任务编号'] ?? mission.value)
  },
)

function refreshBoard() {
  board.value = commShareBoard()
  void reload()
}

function selectedSummary(): { summaryId: number | null; summaryCode: string; mission: string; owner?: string } {
  const row = debriefRows.value.find((item) => String(item.id) === selectedSummaryId.value)
  const code = String(row?.['总结编号'] ?? '').trim()
  if (!row) {
    throw new Error('请先选择收队总结')
  }
  return {
    summaryId: Number(row.id),
    summaryCode: code || `DEBR-${row.id}`,
    mission: String(row['任务编号'] ?? '').trim() || mission.value.trim(),
    owner: String(row['负责人'] ?? ''),
  }
}

function doSign(receiptId: string) {
  message.value = ''
  try {
    const summary = selectedSummary()
    const result = commReceipt.sign(receiptId, summary)
    if (!result.ok) throw new Error(result.message)
    message.value = result.message
  } catch (error) {
    message.value = error instanceof Error ? error.message : '签收失败'
  }
  refreshBoard()
}

function doRecall(receiptId: string) {
  message.value = ''
  const result = commReceipt.recall(receiptId)
  if (!result.ok) errorMessage.value = result.message
  else message.value = `${result.message}${result.blockedSigning ? '（签收仍被阻止）' : '（签收已完成，证据保留可回查）'}`
  refreshBoard()
}

function resetFilters() {
  filters.value = {}
  void reload()
}

async function exportRows() {
  errorMessage.value = ''
  try {
    await downloadEntries(meta.key, filters.value)
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '导出失败'
  }
}

function openCreate() {
  createValues.value = Object.fromEntries(meta.fields.map((field) => [field, '']))
  errorMessage.value = ''
  showCreate.value = true
}

async function submitCreate() {
  creating.value = true
  errorMessage.value = ''
  try {
    const result = await createEntry(meta.key, createValues.value)
    if (!result.ok) throw new Error(result.message)
    showCreate.value = false
    refreshBoard()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '登记失败'
  } finally {
    creating.value = false
  }
}

async function runAction(action: string, row: EntryRow) {
  errorMessage.value = ''
  try {
    const result = await applyAction(meta.key, Number(row.id), action)
    if (!result.ok) throw new Error(result.message)
    refreshBoard()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '操作失败'
  }
}

let requestNumber = 0
async function reload() {
  const current = ++requestNumber
  try {
    const payload = await listEntries(meta.key, filters.value)
    if (current !== requestNumber) return
    rows.value = payload.items
    total.value = payload.total
    debriefRows.value = (await listEntries(meta.key, {})).items
  } catch (error) {
    if (current === requestNumber) errorMessage.value = error instanceof Error ? error.message : '业务列表读取失败'
  }
}

onMounted(refreshBoard)
</script>
