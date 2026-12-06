<template>
  <section class="page" data-module="comm">
    <header class="page-head">
      <div>
        <h2>通讯记录</h2>
        <p class="page-desc">
          核对通讯编号与通讯时间；未结联络可按任务打包分享给收队人员，接收人从文件入口导入，收队总结据此签收与补追。
        </p>
      </div>
      <div class="page-actions">
        <button class="btn primary" data-testid="open-create" type="button" @click="openCreate">登记通讯</button>
        <button class="btn" data-testid="export" type="button" @click="exportRows">导出通讯记录清单</button>
      </div>
    </header>

    <div class="stat-row">
      <article class="stat-card">
        <span class="stat-label">通讯总数</span>
        <strong class="stat-value">{{ total }}</strong>
      </article>
      <article class="stat-card">
        <span class="stat-label">待签收</span>
        <strong class="stat-value">{{ countTodos('待签收') }}</strong>
      </article>
      <article class="stat-card">
        <span class="stat-label">待补追</span>
        <strong class="stat-value">{{ countTodos('待补追') }}</strong>
      </article>
      <article class="stat-card">
        <span class="stat-label">已签收</span>
        <strong class="stat-value">{{ countTodos('已签收') }}</strong>
      </article>
    </div>

    <!-- 联络分享包：发送端打包、分享、取消、更正呼号、补发、追回 -->
    <section class="panel" data-testid="comm-pack-panel">
      <header class="panel-head">
        <h3>联络分享包（发送端）</h3>
        <p class="panel-hint">按任务打包一轮未结联络，导出后交给手机分享面板；面板取消且未形成接收件的来件不能签收。</p>
      </header>

      <form class="filter-bar" @submit.prevent>
        <label class="filter-item">
          <span>任务编号</span>
          <input v-model="packMission" data-testid="pack-mission" placeholder="例如 M6" />
        </label>
        <label class="filter-item">
          <span>只挑通讯编号（逗号分隔，留空为整轮）</span>
          <input v-model="packSelected" data-testid="pack-selected" placeholder="C101,C102 或 COMM-0001" />
        </label>
        <button class="btn primary" data-testid="pack-create" type="button" @click="doCreatePack">按任务打包</button>
        <button class="btn" data-testid="pack-refresh" type="button" @click="refreshBoard">刷新分享状态</button>
      </form>

      <div class="board-grid">
        <div class="board-col" data-testid="pack-list">
          <h4>分享包</h4>
          <article v-for="pack in board.packs" :key="pack.packId" class="board-item" :data-testid="`pack-${pack.packId}`">
            <div class="board-item-head">
              <strong>{{ pack.packId }}</strong>
              <span class="tag">{{ pack.mission }}</span>
              <span class="tag">{{ pack.kind }}</span>
              <span class="tag" :data-testid="`pack-${pack.packId}-status`">{{ pack.status }}</span>
            </div>
            <ul class="mini-list">
              <li v-for="item in pack.items" :key="item.itemId">
                {{ item.commId }} · 呼号 {{ item.callsign }} · 对话 {{ item.conversationId }}
                <span class="muted">（{{ item.source }}：{{ item.conversation }}）</span>
              </li>
            </ul>
            <div class="board-actions">
              <button class="link" :data-testid="`pack-${pack.packId}-export`" type="button" @click="doExportPack(pack.packId)">
                导出给手机
              </button>
              <button class="link" :data-testid="`pack-${pack.packId}-share`" type="button" @click="doSharePack(pack.packId)">
                交给分享面板
              </button>
              <button class="link" :data-testid="`pack-${pack.packId}-cancel`" type="button" @click="doCancelPack(pack.packId)">
                取消分享
              </button>
              <button class="link" :data-testid="`pack-${pack.packId}-resend`" type="button" @click="doResendPack(pack.packId)">
                补发
              </button>
            </div>
          </article>
          <p v-if="!board.packs.length" class="empty-state">还没有分享包，先选择任务打包</p>
        </div>

        <div class="board-col" data-testid="receipt-list">
          <h4>接收件（接收端）</h4>
          <article
            v-for="receipt in board.receipts"
            :key="receipt.receiptId"
            class="board-item"
            :data-testid="`receipt-${receipt.receiptId}`"
            :data-status="receipt.status"
          >
            <div class="board-item-head">
              <strong>{{ receipt.receiptId }}</strong>
              <span class="tag">{{ receipt.mission }}</span>
              <span class="tag">{{ receipt.callsign }}</span>
              <span class="tag" :data-testid="`receipt-${receipt.receiptId}-status`">{{ receipt.status }}</span>
            </div>
            <p class="muted">
              {{ receipt.commId }} · 对话 {{ receipt.conversationId }} · {{ receipt.conversation }}（{{ receipt.source }}）
            </p>
            <p v-if="receipt.note" class="muted">{{ receipt.note }}</p>
          </article>
          <p v-if="!board.receipts.length" class="empty-state">还没有接收件，可从下方文件入口导入分享包</p>
        </div>
      </div>

      <div class="board-grid">
        <div class="board-col" data-testid="comm-todo-board">
          <h4>通讯待办</h4>
          <ul class="mini-list">
            <li v-for="todo in board.todos" :key="todo.commId" :data-testid="`todo-${todo.commId}`">
              <span class="tag" :data-testid="`todo-${todo.commId}-status`">{{ todo.status }}</span>
              {{ todo.commId }}（{{ todo.mission }}）— {{ todo.note }}
            </li>
          </ul>
        </div>

        <div class="board-col" data-testid="comm-event-board">
          <h4>办理轨迹</h4>
          <ul class="mini-list">
            <li v-for="event in board.events.slice(-12).reverse()" :key="event.eventId">
              <span class="tag">{{ event.type }}</span> {{ event.message }}
            </li>
          </ul>
        </div>
      </div>

      <form class="filter-bar" @submit.prevent="doCorrectCallsign">
        <label class="filter-item">
          <span>更正通讯编号</span>
          <input v-model="correctCommId" data-testid="correct-comm" placeholder="C102 或 COMM-0002" />
        </label>
        <label class="filter-item">
          <span>更正后呼号</span>
          <input v-model="correctCallsignValue" data-testid="correct-callsign" placeholder="例如 S" />
        </label>
        <label class="filter-item">
          <span>改发对话（可选）</span>
          <input v-model="correctConversation" data-testid="correct-conversation" placeholder="改发时实际收到的对话" />
        </label>
        <button class="btn" data-testid="correct-submit" type="submit">更正并保留两版呼号</button>
      </form>
    </section>

    <!-- 手机端文件入口：导入分享包 -->
    <section class="panel" data-testid="comm-import-panel">
      <header class="panel-head">
        <h3>手机文件入口（接收端导入）</h3>
        <p class="panel-hint">接收人从文件入口导入分享包；同一接收件重复导入只记一份证据。</p>
      </header>
      <form @submit.prevent="doImport">
        <label class="create-field">
          <span>联络分享包 JSON</span>
          <textarea v-model="importContent" data-testid="import-content" rows="6" placeholder="粘贴分享包文件内容"></textarea>
        </label>
        <button class="btn primary" data-testid="import-submit" type="submit">导入分享包</button>
      </form>
    </section>

    <!-- 追查：为什么曾待补追或后来如何完成 -->
    <section class="panel" data-testid="comm-audit-panel">
      <header class="panel-head">
        <h3>通讯工作台追查</h3>
      </header>
      <form class="filter-bar" @submit.prevent="doAudit">
        <label class="filter-item">
          <span>通讯编号</span>
          <input v-model="auditCommId" data-testid="audit-comm" placeholder="COMM-0002" />
        </label>
        <button class="btn" data-testid="audit-submit" type="submit">追查</button>
      </form>
      <article v-if="audit" class="board-item" data-testid="audit-result">
        <p><strong>{{ audit.commId }}</strong>（任务 {{ audit.mission }}）：{{ audit.explanation }}</p>
        <p class="muted">
          当前呼号 {{ audit.currentCallsign }}，原呼号 {{ audit.originalCallsign }}，办理来源 {{ audit.source }}
        </p>
        <ul class="mini-list">
          <li v-for="revision in audit.revisions" :key="revision.revisionId">
            {{ revision.callsign }} · 对话 {{ revision.conversationId }} · {{ revision.conversation }}（{{ revision.source }}）
          </li>
        </ul>
        <ul class="mini-list">
          <li v-for="claim in audit.claims" :key="claim.claimId" :data-testid="`audit-claim-${claim.claimId}`">
            {{ claim.summaryCode }} 认领 {{ claim.callsign }}，依据对话 {{ claim.conversationId }}
          </li>
          <li v-for="recall in audit.recalls" :key="recall.recallId">
            追回：{{ recall.message }}
          </li>
        </ul>
      </article>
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
            <button
              class="link"
              type="button"
              :data-testid="`audit-row-${row.id}`"
              @click="auditRow(row)"
            >
              追查
            </button>
          </td>
        </tr>
        <tr v-if="!rows.length">
          <td :colspan="meta.fields.length + 2" class="empty-state">暂无通讯记录数据，可先登记通讯</td>
        </tr>
      </tbody>
    </table></div>

    <div v-if="showCreate" class="modal-backdrop" data-testid="create-modal">
      <form class="modal" @submit.prevent="submitCreate">
        <h3>登记通讯</h3>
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
      <span>共 {{ total }} 条通讯记录</span>
      <span v-if="errorMessage" class="error-text" data-testid="comm-message">{{ errorMessage }}</span>
      <span v-if="infoMessage" class="info-text" data-testid="comm-info">{{ infoMessage }}</span>
    </footer>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'

import {
  commAudit,
  commCallsign,
  commPack,
  commShareBoard,
  createEntry,
  downloadEntries,
  listEntries,
  moduleMeta,
  runAction as applyAction,
} from '@/api/local-service'
import type { CommHistory } from '@/domain/comm-share'
import type { EntryRow } from '@/data/types'

const meta = moduleMeta('comm')
const rows = ref<EntryRow[]>([])
const total = ref(0)
const errorMessage = ref('')
const infoMessage = ref('')
const filters = ref<Record<string, string>>({})
const filterFields = meta.fields.slice(0, 3)
const requiredFields = ['通讯编号', '通讯时间', '通话对象']
const showCreate = ref(false)
const creating = ref(false)
const createValues = ref<Record<string, string>>({})

const board = ref(commShareBoard())
const packMission = ref('M6')
const packSelected = ref('')
const correctCommId = ref('C102')
const correctCallsignValue = ref('')
const correctConversation = ref('')
const importContent = ref('')
const auditCommId = ref('COMM-0002')
const audit = ref<CommHistory | null>(null)

const stats = computed(() => [
  { label: meta.metrics[0], value: total.value },
  { label: meta.metrics[1], value: rows.value.filter((row) => row.status === meta.statuses[1]).length },
  { label: meta.metrics[2], value: rows.value.filter((row) => row.status === '已确认').length },
])
const statusSummary = computed(() =>
  meta.statuses.map((status) => ({
    status,
    count: rows.value.filter((row) => String(row.status) === status).length,
  })),
)

function countTodos(status: string): number {
  return board.value.todos.filter((todo) => todo.status === status).length
}

function splitSelected(value: string): string[] {
  return value
    .split(/[,，\s]+/)
    .map((item) => item.trim())
    .filter(Boolean)
}

function refreshBoard() {
  board.value = commShareBoard()
  void reload()
}

function setInfo(message: string) {
  infoMessage.value = message
}

async function doCreatePack() {
  errorMessage.value = ''
  infoMessage.value = ''
  const result = commPack.create(packMission.value, splitSelected(packSelected.value))
  if (!result.ok) {
    errorMessage.value = result.message
    return
  }
  setInfo(result.message)
  refreshBoard()
}

async function doExportPack(packId: string) {
  errorMessage.value = ''
  infoMessage.value = ''
  const result = commPack.export(packId)
  if (!result.ok || !result.content) {
    errorMessage.value = result.message
    return
  }
  downloadFile(result.filename ?? `${packId}.json`, result.content, 'application/json')
  commPack.share(packId)
  importContent.value = result.content
  setInfo(`${result.message}，已导出到分享面板，可直接从文件入口导入`)
  refreshBoard()
}

function downloadFile(filename: string, content: string, type: string) {
  const blob = new Blob([content], { type: `${type};charset=utf-8` })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  document.body.removeChild(anchor)
  URL.revokeObjectURL(url)
}

async function doSharePack(packId: string) {
  errorMessage.value = ''
  const result = commPack.share(packId)
  if (!result.ok) errorMessage.value = result.message
  else setInfo(result.message)
  refreshBoard()
}

async function doCancelPack(packId: string) {
  errorMessage.value = ''
  const result = commPack.cancel(packId)
  if (!result.ok) errorMessage.value = result.message
  else setInfo(result.message)
  refreshBoard()
}

async function doResendPack(packId: string) {
  errorMessage.value = ''
  const result = commPack.resend(packId, splitSelected(packSelected.value))
  if (!result.ok) errorMessage.value = result.message
  else setInfo(result.message)
  refreshBoard()
}

async function doCorrectCallsign() {
  errorMessage.value = ''
  const result = commCallsign.correct(
    correctCommId.value,
    correctCallsignValue.value,
    correctConversation.value,
  )
  if (!result.ok) errorMessage.value = result.message
  else setInfo(result.message)
  refreshBoard()
}

async function doImport() {
  errorMessage.value = ''
  const result = commPack.import(importContent.value)
  if (!result.ok) errorMessage.value = result.message
  else setInfo(result.message)
  refreshBoard()
}

async function doAudit() {
  audit.value = commAudit(auditCommId.value.trim())
  if (!audit.value) errorMessage.value = `没有找到通讯 ${auditCommId.value}`
}

function auditRow(row: EntryRow) {
  auditCommId.value = String(row['通讯编号'] ?? row.id)
  void doAudit()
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
  } catch (error) {
    if (current === requestNumber) errorMessage.value = error instanceof Error ? error.message : '业务列表读取失败'
  }
}

onMounted(refreshBoard)
</script>
