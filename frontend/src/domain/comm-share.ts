import { listRows, saveRows } from '@/data/local-store'
import type { EntryRow } from '@/data/types'

/**
 * 联络分享包：把一轮出动里尚未结清的通讯记录打包给手机分享面板，
 * 接收人从文件入口导入形成接收件；收队总结据此核对话、签收并补追失联项。
 *
 * 状态单独放在 localStorage 的 rescue-logger:comm-share 下：
 * - revisions 同一通讯编号的不同呼号版本（原发 R / 更正补发 S），各自带对话与办理来源；
 * - packs     按任务生成的分享包快照，导出后不再回写；
 * - receipts  接收人导入形成的接收件，是签收与回查的唯一证据；
 * - claims    收队总结的认领，按任务 + 通讯编号 + 呼号版本去重；
 * - recalls   发送者的追回，记录是否仍能阻止签收；
 * - todos     通讯工作台的待办（待签收 / 待补追 / 已签收）；
 * - events    通讯工作台可查的办理轨迹。
 */

export const SHARE_STORAGE_KEY = 'rescue-logger:comm-share'
export const PACK_SCHEMA = 'rescue-logger/comm-share-pack@1'

export type RevisionSource = '原发' | '更正补发'

export type CommRevision = {
  revisionId: string
  commId: string
  mission: string
  callsign: string
  conversationId: string
  conversation: string
  source: RevisionSource
  createdAt: string
}

export type SharePackItem = {
  itemId: string
  revisionId: string
  commId: string
  mission: string
  callsign: string
  conversationId: string
  conversation: string
  source: RevisionSource
}

export type PackKind = '首发' | '补发'
export type PackStatus = '分享面板打开' | '已分享' | '已取消'

export type SharePack = {
  packId: string
  mission: string
  kind: PackKind
  status: PackStatus
  createdAt: string
  sharedAt: string
  cancelledAt: string
  items: SharePackItem[]
}

export type ReceiptStatus = '已到件' | '已签收' | '已追回' | '已作废'

export type Receipt = {
  receiptId: string
  packId: string
  itemId: string
  revisionId: string
  commId: string
  mission: string
  callsign: string
  conversationId: string
  conversation: string
  source: RevisionSource
  receivedAt: string
  status: ReceiptStatus
  signedAt: string
  signedBy: string
  summaryId: number | null
  summaryCode: string
  note: string
}

export type Claim = {
  claimId: string
  summaryId: number | null
  summaryCode: string
  mission: string
  commId: string
  revisionId: string
  receiptId: string
  callsign: string
  conversationId: string
  conversation: string
  source: RevisionSource
  claimedAt: string
}

export type Recall = {
  recallId: string
  receiptId: string
  commId: string
  mission: string
  at: string
  /** true 表示追回时尚未签收，已阻止该接收件被签收。 */
  blockedSigning: boolean
  message: string
}

export type TodoStatus = '待签收' | '待补追' | '已签收' | '已取消'

export type CommTodo = {
  commId: string
  mission: string
  status: TodoStatus
  note: string
  updatedAt: string
}

export type CommEventType =
  | '打包'
  | '分享'
  | '取消分享'
  | '导入'
  | '追回'
  | '补发'
  | '更正'
  | '签收'
  | '补追'
  | '重复接收'

export type CommEvent = {
  eventId: string
  type: CommEventType
  commId: string
  mission: string
  message: string
  at: string
}

type Counter = {
  pack: number
  receipt: number
  claim: number
  recall: number
  event: number
  revision: number
}

type ShareState = {
  revisions: CommRevision[]
  packs: SharePack[]
  receipts: Receipt[]
  claims: Claim[]
  recalls: Recall[]
  todos: CommTodo[]
  events: CommEvent[]
  counter: Counter
}

const EMPTY_STATE: ShareState = {
  revisions: [],
  packs: [],
  receipts: [],
  claims: [],
  recalls: [],
  todos: [],
  events: [],
  counter: { pack: 0, receipt: 0, claim: 0, recall: 0, event: 0, revision: 0 },
}

let cache: ShareState | null = null

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function loadState(): ShareState {
  if (cache) return cache
  if (typeof window === 'undefined' || !window.localStorage) {
    cache = clone(EMPTY_STATE)
    return cache
  }
  const raw = window.localStorage.getItem(SHARE_STORAGE_KEY)
  if (!raw) {
    cache = clone(EMPTY_STATE)
    return cache
  }
  try {
    const parsed = JSON.parse(raw) as Partial<ShareState>
    cache = {
      revisions: parsed.revisions ?? [],
      packs: parsed.packs ?? [],
      receipts: parsed.receipts ?? [],
      claims: parsed.claims ?? [],
      recalls: parsed.recalls ?? [],
      todos: parsed.todos ?? [],
      events: parsed.events ?? [],
      counter: { ...EMPTY_STATE.counter, ...(parsed.counter ?? {}) },
    }
  } catch {
    cache = clone(EMPTY_STATE)
  }
  return cache
}

function saveState(state: ShareState): void {
  cache = state
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.setItem(SHARE_STORAGE_KEY, JSON.stringify(state))
  }
}

function stamp(): string {
  return new Date().toISOString()
}

function nextId(state: ShareState, prefix: string, key: keyof Counter): string {
  state.counter[key] += 1
  return `${prefix}-${String(state.counter[key]).padStart(4, '0')}`
}

function addEvent(
  state: ShareState,
  type: CommEventType,
  commId: string,
  mission: string,
  message: string,
): CommEvent {
  const event: CommEvent = {
    eventId: nextId(state, 'EVT', 'event'),
    type,
    commId,
    mission,
    message,
    at: stamp(),
  }
  state.events.push(event)
  return event
}

function setTodo(
  state: ShareState,
  commId: string,
  mission: string,
  status: TodoStatus,
  note: string,
): void {
  const todo: CommTodo = { commId, mission, status, note, updatedAt: stamp() }
  const index = state.todos.findIndex((item) => item.commId === commId)
  if (index >= 0) state.todos[index] = todo
  else state.todos.push(todo)
}

function text(row: EntryRow | undefined, field: string): string {
  return String(row?.[field] ?? '').trim()
}

function findCommRow(commId: string): EntryRow | undefined {
  const target = String(commId ?? '').trim()
  return listRows('comm').find(
    (row) => String(row.id) === target || text(row, '通讯编号') === target,
  )
}

function commCode(row: EntryRow): string {
  return text(row, '通讯编号')
}

function rowMission(row: EntryRow): string {
  return text(row, '任务编号')
}

function rowCallsign(row: EntryRow): string {
  return text(row, '呼号') || text(row, '通话对象') || commCode(row)
}

function rowConversationId(row: EntryRow): string {
  return text(row, '对话编号') || `CONV-${commCode(row)}-${rowCallsign(row)}`
}

function rowConversation(row: EntryRow): string {
  return text(row, '通话摘要') || `对话 ${rowConversationId(row)} 由 ${rowCallsign(row)} 发起`
}

function rowSource(row: EntryRow): RevisionSource {
  return text(row, '办理来源') === '更正补发' ? '更正补发' : '原发'
}

function writeCommRow(commId: string, patch: Record<string, string>): void {
  const rows = listRows('comm')
  const index = rows.findIndex((row) => commCode(row) === commId || String(row.id) === commId)
  if (index < 0) return
  const next = [...rows]
  next[index] = { ...next[index], ...patch }
  saveRows('comm', next)
}

function ensureRevision(state: ShareState, row: EntryRow): CommRevision {
  const revisionId = `${commCode(row)}:${rowCallsign(row)}`
  const existing = state.revisions.find((revision) => revision.revisionId === revisionId)
  if (existing) return existing
  const revision: CommRevision = {
    revisionId,
    commId: commCode(row),
    mission: rowMission(row),
    callsign: rowCallsign(row),
    conversationId: rowConversationId(row),
    conversation: rowConversation(row),
    source: rowSource(row),
    createdAt: stamp(),
  }
  state.revisions.push(revision)
  return revision
}

function itemFor(revision: CommRevision): SharePackItem {
  return {
    itemId: revision.revisionId,
    revisionId: revision.revisionId,
    commId: revision.commId,
    mission: revision.mission,
    callsign: revision.callsign,
    conversationId: revision.conversationId,
    conversation: revision.conversation,
    source: revision.source,
  }
}

function claimFor(state: ShareState, mission: string, commId: string, revisionId: string): Claim | undefined {
  return state.claims.find(
    (claim) =>
      claim.mission === mission && claim.commId === commId && claim.revisionId === revisionId,
  )
}

function isSettled(state: ShareState, commId: string, mission: string): boolean {
  return state.claims.some((claim) => claim.commId === commId && claim.mission === mission)
}

/** 一轮未结联络：同任务、未撤回、未被认领；selected 可挑通讯编号、行号或呼号。 */
export function pendingContacts(mission: string, selected: string[] = []): EntryRow[] {
  const cleanMission = mission.trim()
  const wanted = new Set(selected.map((item) => String(item).trim()).filter(Boolean))
  if (!cleanMission) return []
  const state = loadState()
  return listRows('comm').filter((row) => {
    if (rowMission(row) !== cleanMission) return false
    if (text(row, 'status') === '已撤回') return false
    if (isSettled(state, commCode(row), cleanMission)) return false
    if (
      wanted.size > 0 &&
      !wanted.has(commCode(row)) &&
      !wanted.has(String(row.id)) &&
      !wanted.has(rowCallsign(row))
    ) {
      return false
    }
    return true
  })
}

export type PackResult = { ok: boolean; message: string; pack?: SharePack }

/** 按任务把选中的未结联络打成分享包；此时分享面板处于打开状态。 */
export function createPack(mission: string, selectedCommIds: string[] = []): PackResult {
  const cleanMission = mission.trim()
  if (!cleanMission) return { ok: false, message: '请先选择任务编号' }
  const state = loadState()
  const rows = pendingContacts(cleanMission, selectedCommIds)
  if (!rows.length) return { ok: false, message: `任务 ${cleanMission} 没有可打包的未结联络` }

  const items = rows.map((row) => itemFor(ensureRevision(state, row)))
  const pack: SharePack = {
    packId: nextId(state, 'PKG', 'pack'),
    mission: cleanMission,
    kind: '首发',
    status: '分享面板打开',
    createdAt: stamp(),
    sharedAt: '',
    cancelledAt: '',
    items,
  }
  state.packs.push(pack)
  for (const item of items) {
    setTodo(state, item.commId, cleanMission, '待签收', '已进入联络分享包，等待收队签收')
    writeCommRow(item.commId, {
      联络状态: '待签收',
      原呼号: text(findCommRow(item.commId), '原呼号') || item.callsign,
      办理来源: item.source,
    })
    addEvent(state, '打包', item.commId, cleanMission, `${item.commId}（${item.callsign}）打入分享包 ${pack.packId}`)
  }
  saveState(state)
  return { ok: true, message: `已按任务 ${cleanMission} 打包 ${items.length} 条联络`, pack }
}

/** 导出给手机分享面板的 JSON 快照；不改写接收件，也不补入后来的更正。 */
export function buildPackExport(packId: string): {
  ok: boolean
  message: string
  filename?: string
  content?: string
} {
  const state = loadState()
  const pack = state.packs.find((item) => item.packId === packId)
  if (!pack) return { ok: false, message: `没有找到联络分享包 ${packId}` }
  if (pack.status === '已取消') return { ok: false, message: '分享面板已取消，不能再导出这个分享包' }
  const payload = {
    schema: PACK_SCHEMA,
    packId: pack.packId,
    mission: pack.mission,
    kind: pack.kind,
    createdAt: pack.createdAt,
    items: pack.items,
  }
  return {
    ok: true,
    message: `分享包 ${pack.packId} 已生成`,
    filename: `${pack.packId}-${pack.mission}.json`,
    content: JSON.stringify(payload, null, 2),
  }
}

export function markPackShared(packId: string): PackResult {
  const state = loadState()
  const pack = state.packs.find((item) => item.packId === packId)
  if (!pack) return { ok: false, message: `没有找到联络分享包 ${packId}` }
  if (pack.status === '已取消') return { ok: false, message: '分享面板已取消，不能标记为已分享' }
  pack.status = '已分享'
  pack.sharedAt = stamp()
  addEvent(state, '分享', pack.items[0]?.commId ?? '', pack.mission, `分享包 ${pack.packId} 已交给手机分享面板`)
  saveState(state)
  return { ok: true, message: `${pack.packId} 已交给手机分享面板`, pack }
}

/** 分享面板取消：只在尚未形成接收件时允许；取消后的来件不能签收。 */
export function cancelPack(packId: string): PackResult {
  const state = loadState()
  const pack = state.packs.find((item) => item.packId === packId)
  if (!pack) return { ok: false, message: `没有找到联络分享包 ${packId}` }
  if (state.receipts.some((receipt) => receipt.packId === packId)) {
    return { ok: false, message: '这个分享包已形成接收件，不能取消分享' }
  }
  pack.status = '已取消'
  pack.cancelledAt = stamp()
  for (const item of pack.items) {
    setTodo(state, item.commId, pack.mission, '已取消', '分享面板已取消，未形成接收件，不能签收')
    writeCommRow(item.commId, { 联络状态: '已取消' })
    addEvent(state, '取消分享', item.commId, pack.mission, `分享包 ${pack.packId} 取消，${item.commId} 未形成接收件`)
  }
  saveState(state)
  return { ok: true, message: `分享包 ${pack.packId} 已取消，未形成接收件的来件不能签收`, pack }
}

/** 补发：按当前呼号版本重新打包，接收人拿到的是一份完整的 S（或完整的 R）。 */
export function resendPack(sourcePackId: string, selectedCommIds: string[] = []): PackResult {
  const state = loadState()
  const source = state.packs.find((item) => item.packId === sourcePackId)
  if (!source) return { ok: false, message: `没有找到待补发的分享包 ${sourcePackId}` }
  const rows = pendingContacts(source.mission, selectedCommIds)
  if (!rows.length) return { ok: false, message: `任务 ${source.mission} 没有仍需补发的联络` }
  const items = rows.map((row) => itemFor(ensureRevision(state, row)))
  const pack: SharePack = {
    packId: nextId(state, 'PKG', 'pack'),
    mission: source.mission,
    kind: '补发',
    status: '分享面板打开',
    createdAt: stamp(),
    sharedAt: '',
    cancelledAt: '',
    items,
  }
  state.packs.push(pack)
  for (const item of items) {
    setTodo(state, item.commId, source.mission, '待签收', `补发包 ${pack.packId}，等待签收`)
    writeCommRow(item.commId, { 联络状态: '待签收', 办理来源: item.source })
    addEvent(state, '补发', item.commId, source.mission, `${item.commId} 以呼号 ${item.callsign} 补发到 ${pack.packId}`)
  }
  saveState(state)
  return { ok: true, message: `已补发 ${items.length} 条联络，呼号版本按当前更正结果快照`, pack }
}

function validItem(raw: unknown): raw is SharePackItem {
  if (!raw || typeof raw !== 'object') return false
  const item = raw as Partial<SharePackItem>
  return [
    item.itemId,
    item.revisionId,
    item.commId,
    item.mission,
    item.callsign,
    item.conversationId,
    item.conversation,
    item.source,
  ].every((value) => typeof value === 'string' && value.trim() !== '')
}

export type ImportResult = {
  ok: boolean
  message: string
  imported: number
  skipped: number
  receipts: Receipt[]
}

/** 接收人从文件入口导入；同一接收件重复导入只记一份证据。 */
export function importPackContent(content: string): ImportResult {
  let parsed: unknown
  try {
    parsed = JSON.parse(content)
  } catch {
    return { ok: false, message: '文件不是有效的联络分享包', imported: 0, skipped: 0, receipts: [] }
  }
  const raw = parsed as Partial<SharePack> & { schema?: string }
  if (
    raw.schema !== PACK_SCHEMA ||
    typeof raw.packId !== 'string' ||
    typeof raw.mission !== 'string' ||
    !Array.isArray(raw.items) ||
    raw.items.length === 0
  ) {
    return { ok: false, message: '分享包格式不完整，无法导入', imported: 0, skipped: 0, receipts: [] }
  }
  const items = raw.items
  if (!items.every(validItem)) {
    return { ok: false, message: '分享包缺少完整对话或呼号版本，无法导入', imported: 0, skipped: 0, receipts: [] }
  }
  if (items.some((item) => item.mission !== raw.mission)) {
    return { ok: false, message: '分享包混入了其他任务的联络，请按任务重新打包', imported: 0, skipped: 0, receipts: [] }
  }

  const state = loadState()
  const packId = raw.packId
  const existingPack = state.packs.find((pack) => pack.packId === packId)
  if (existingPack?.status === '已取消') {
    return {
      ok: false,
      message: `分享包 ${packId} 已取消，未形成接收件，不能签收`,
      imported: 0,
      skipped: 0,
      receipts: [],
    }
  }
  if (!existingPack) {
    state.packs.push({
      packId,
      mission: raw.mission,
      kind: raw.kind === '补发' ? '补发' : '首发',
      status: '已分享',
      createdAt: raw.createdAt ?? stamp(),
      sharedAt: stamp(),
      cancelledAt: '',
      items: items.map((item) => ({ ...item })),
    })
  } else if (existingPack.status === '分享面板打开') {
    existingPack.status = '已分享'
    existingPack.sharedAt = stamp()
  }

  const imported: Receipt[] = []
  let skipped = 0
  for (const item of items) {
    const duplicate = state.receipts.find(
      (receipt) =>
        receipt.packId === packId &&
        receipt.itemId === item.itemId &&
        receipt.revisionId === item.revisionId,
    )
    if (duplicate) {
      skipped += 1
      continue
    }
    const receipt: Receipt = {
      receiptId: nextId(state, 'RCP', 'receipt'),
      packId,
      itemId: item.itemId,
      revisionId: item.revisionId,
      commId: item.commId,
      mission: item.mission,
      callsign: item.callsign,
      conversationId: item.conversationId,
      conversation: item.conversation,
      source: item.source,
      receivedAt: stamp(),
      status: '已到件',
      signedAt: '',
      signedBy: '',
      summaryId: null,
      summaryCode: '',
      note: '',
    }
    state.receipts.push(receipt)
    imported.push(receipt)
    setTodo(state, item.commId, item.mission, '待签收', `已登记到件（${item.callsign}），等待收队签收`)
    writeCommRow(item.commId, { 联络状态: '待签收', 办理来源: item.source })
    addEvent(
      state,
      '导入',
      item.commId,
      item.mission,
      `${item.commId} 导入到件，呼号 ${item.callsign}，对话 ${item.conversationId}`,
    )
  }
  if (skipped > 0) {
    addEvent(
      state,
      '重复接收',
      items[0].commId,
      raw.mission,
      `分享包 ${packId} 重复导入，${skipped} 件只保留原有接收证据`,
    )
  }
  saveState(state)
  return {
    ok: true,
    message:
      imported.length > 0
        ? `已导入 ${imported.length} 件联络证据${skipped ? `，${skipped} 件重复接收只保留一份` : ''}`
        : '同一接收件已导入，只保留一份证据',
    imported: imported.length,
    skipped,
    receipts: imported,
  }
}

export type SignSummary = {
  summaryId: number | null
  summaryCode: string
  mission: string
  owner?: string
}

export type SignResult = {
  ok: boolean
  message: string
  duplicate?: boolean
  claim?: Claim
}

/**
 * 收队总结签收：必须与总结属于同一次出动；已被追回、分享已取消的来件不能签收；
 * 同一呼号版本只认领一次，重复接收同一个 S 不重复认领。
 */
export function signReceipt(receiptId: string, summary: SignSummary): SignResult {
  const state = loadState()
  const receipt = state.receipts.find((item) => item.receiptId === receiptId)
  if (!receipt) return { ok: false, message: `没有找到接收件 ${receiptId}` }

  const mission = summary.mission.trim()
  if (!mission) return { ok: false, message: '收队总结缺少任务编号，无法核对同一次出动' }
  if (receipt.mission !== mission) {
    return {
      ok: false,
      message: `接收件属于任务 ${receipt.mission}，与总结任务 ${mission} 不是同一次出动，不能签收`,
    }
  }
  if (receipt.status === '已追回') {
    return { ok: false, message: '这份来件已被发送者追回，已阻止签收，不能作为本轮证据' }
  }
  if (receipt.status === '已作废') {
    return { ok: false, message: '这份来件已作废，不能重复认领' }
  }
  const pack = state.packs.find((item) => item.packId === receipt.packId)
  if (pack?.status === '已取消') {
    return { ok: false, message: '分享面板已取消且未形成接收件，不能签收' }
  }

  const existing = claimFor(state, mission, receipt.commId, receipt.revisionId)
  if (existing) {
    // 已签收的那一份保持原状；只有另一份重复接收的来件才降为作废，避免重复记证据。
    if (receipt.status !== '已签收') {
      receipt.status = '已作废'
      receipt.note = `呼号 ${receipt.callsign} 已由 ${existing.claimId} 认领，重复接收不重复记证据`
    }
    setTodo(state, receipt.commId, mission, '已签收', `已由 ${existing.summaryCode} 认领`)
    addEvent(
      state,
      '重复接收',
      receipt.commId,
      mission,
      `${receipt.commId} 的呼号 ${receipt.callsign} 已认领，第二次接收不重复认领`,
    )
    saveState(state)
    return {
      ok: true,
      duplicate: true,
      message: `通讯 ${receipt.commId} 的呼号 ${receipt.callsign} 已认领，第二次接收同一个 ${receipt.callsign} 不重复认领`,
      claim: existing,
    }
  }

  const claim: Claim = {
    claimId: nextId(state, 'CLM', 'claim'),
    summaryId: summary.summaryId,
    summaryCode: summary.summaryCode,
    mission,
    commId: receipt.commId,
    revisionId: receipt.revisionId,
    receiptId: receipt.receiptId,
    callsign: receipt.callsign,
    conversationId: receipt.conversationId,
    conversation: receipt.conversation,
    source: receipt.source,
    claimedAt: stamp(),
  }
  state.claims.push(claim)
  receipt.status = '已签收'
  receipt.signedAt = claim.claimedAt
  receipt.signedBy = summary.owner?.trim() ?? ''
  receipt.summaryId = summary.summaryId
  receipt.summaryCode = summary.summaryCode
  setTodo(state, receipt.commId, mission, '已签收', `由总结 ${summary.summaryCode} 认领（${claim.claimId}）`)
  writeCommRow(receipt.commId, {
    联络状态: '已签收',
    签收总结: summary.summaryCode,
    签收时间: claim.claimedAt,
  })
  addEvent(
    state,
    '签收',
    receipt.commId,
    mission,
    `${summary.summaryCode} 认领 ${receipt.commId} 的呼号 ${receipt.callsign}，依据对话 ${receipt.conversationId}`,
  )

  // 本轮还没有被认领的呼叫做为仍需补追项留在通讯工作台；
  // 若该呼叫还有已到件、尚未办理的接收件，则保持待签收，不提前算作失联。
  let pending = 0
  for (const row of listRows('comm')) {
    if (rowMission(row) !== mission) continue
    const code = commCode(row)
    if (isSettled(state, code, mission)) continue
    if (state.receipts.some((item) => item.commId === code && item.mission === mission && item.status === '已到件')) {
      continue
    }
    setTodo(state, code, mission, '待补追', '本轮总结未认领，仍需补追')
    writeCommRow(code, { 联络状态: '待补追' })
    pending += 1
    addEvent(state, '补追', code, mission, `${code} 本轮未认领，标记为待补追`)
  }
  saveState(state)
  return {
    ok: true,
    message: pending
      ? `已签收 ${receipt.commId}（呼号 ${receipt.callsign}），另有 ${pending} 条呼叫仍需补追`
      : `已签收 ${receipt.commId}（呼号 ${receipt.callsign}），本轮联络已全部认领`,
    claim,
  }
}

export type RecallResult = {
  ok: boolean
  message: string
  /** 追回后该接收件是否仍然不能签收。 */
  blockedSigning: boolean
  recall?: Recall
}

/**
 * 发送者追回：签收之前可以阻止签收；已采用的证据不会被追回删除，
 * 仍可按当初收到的那份对话回查，返回 blockedSigning=false。
 */
export function recallReceipt(receiptId: string): RecallResult {
  const state = loadState()
  const receipt = state.receipts.find((item) => item.receiptId === receiptId)
  if (!receipt) return { ok: false, message: `没有找到接收件 ${receiptId}`, blockedSigning: false }

  if (receipt.status === '已签收') {
    const message = `接收件已签收，追回不能阻止本次签收；证据保留，可按首次收到的对话 ${receipt.conversationId} 回查`
    const recall: Recall = {
      recallId: nextId(state, 'RCL', 'recall'),
      receiptId,
      commId: receipt.commId,
      mission: receipt.mission,
      at: stamp(),
      blockedSigning: false,
      message,
    }
    state.recalls.push(recall)
    addEvent(state, '追回', receipt.commId, receipt.mission, message)
    saveState(state)
    return { ok: true, message, blockedSigning: false, recall }
  }
  if (receipt.status === '已追回') {
    return { ok: true, message: '这份来件已经追回，签收仍被阻止', blockedSigning: true }
  }
  if (receipt.status === '已作废') {
    return { ok: false, message: '这份来件已作废，不是本轮有效证据', blockedSigning: false }
  }

  receipt.status = '已追回'
  receipt.note = '发送者在签收前追回，已阻止签收'
  const message = `已追回接收件 ${receipt.receiptId}，尚未签收，可以阻止签收；如需继续交接请补发`
  const recall: Recall = {
    recallId: nextId(state, 'RCL', 'recall'),
    receiptId,
    commId: receipt.commId,
    mission: receipt.mission,
    at: stamp(),
    blockedSigning: true,
    message,
  }
  state.recalls.push(recall)
  setTodo(state, receipt.commId, receipt.mission, '待补追', '发送者已追回，等待补发')
  writeCommRow(receipt.commId, { 联络状态: '待补追' })
  addEvent(state, '追回', receipt.commId, receipt.mission, message)
  addEvent(state, '补追', receipt.commId, receipt.mission, `${receipt.commId}（${receipt.callsign}）因追回转待补追，需重新补发`)
  saveState(state)
  return { ok: true, message, blockedSigning: true, recall }
}

export type CorrectionResult = { ok: boolean; message: string; revision?: CommRevision }

/** 更正呼号：原呼号与改发呼号各自保留对话与办理来源；已有分享包快照不被改写。 */
export function correctCallsign(
  commId: string,
  nextCallsign: string,
  nextConversation?: string,
  nextConversationId?: string,
): CorrectionResult {
  const row = findCommRow(commId)
  if (!row) return { ok: false, message: `没有找到通讯 ${commId}` }
  const code = commCode(row)
  const callsign = nextCallsign.trim()
  if (!callsign) return { ok: false, message: '请填写更正后的呼号' }
  const oldCallsign = rowCallsign(row)
  if (callsign === oldCallsign) return { ok: false, message: `呼号已经是 ${callsign}，无需更正` }

  const state = loadState()
  ensureRevision(state, row)
  const conversation = (nextConversation ?? '').trim() || `改发呼号 ${callsign}，沿用本轮对话`
  const conversationId = (nextConversationId ?? '').trim() || `CONV-${code}-${callsign}`
  writeCommRow(code, {
    原呼号: text(row, '原呼号') || oldCallsign,
    呼号: callsign,
    对话编号: conversationId,
    通话摘要: conversation,
    办理来源: '更正补发',
    联络状态: '待补发',
  })
  const revision: CommRevision = {
    revisionId: `${code}:${callsign}`,
    commId: code,
    mission: rowMission(row),
    callsign,
    conversationId,
    conversation,
    source: '更正补发',
    createdAt: stamp(),
  }
  const existing = state.revisions.find((item) => item.revisionId === revision.revisionId)
  if (existing) {
    existing.conversationId = conversationId
    existing.conversation = conversation
    existing.source = '更正补发'
  } else {
    state.revisions.push(revision)
  }
  addEvent(
    state,
    '更正',
    code,
    rowMission(row),
    `${code} 原呼号 ${oldCallsign} 更正为 ${callsign}；两版对话分别保留，分享包快照不回写`,
  )
  saveState(state)
  return {
    ok: true,
    message: `已将 ${code} 的呼号从 ${oldCallsign} 更正为 ${callsign}，补发会显示完整的新呼号版本`,
    revision,
  }
}

export type CommHistory = {
  commId: string
  mission: string
  currentCallsign: string
  originalCallsign: string
  source: RevisionSource
  todo: CommTodo | null
  revisions: CommRevision[]
  packs: SharePack[]
  receipts: Receipt[]
  claims: Claim[]
  recalls: Recall[]
  events: CommEvent[]
  explanation: string
}

/** 通讯工作台单条追查：为什么曾待补追、后来如何完成、每版对话与办理来源。 */
export function commHistory(commId: string): CommHistory | null {
  const row = findCommRow(commId)
  if (!row) return null
  const state = loadState()
  const code = commCode(row)
  const mission = rowMission(row)
  const revisions = state.revisions.filter((revision) => revision.commId === code)
  const receipts = state.receipts.filter((receipt) => receipt.commId === code)
  const claims = state.claims.filter((claim) => claim.commId === code)
  const recalls = state.recalls.filter((recall) => recall.commId === code)
  const events = state.events.filter((event) => event.commId === code)
  const todo = state.todos.find((item) => item.commId === code) ?? null
  const packs = state.packs.filter((pack) => pack.items.some((item) => item.commId === code))
  let explanation = '尚未进入联络分享包'
  if (claims.length) {
    explanation = `已在 ${claims.map((claim) => claim.summaryCode).join('、')} 完成认领（呼号 ${claims
      .map((claim) => claim.callsign)
      .join('、')}）`
  } else if (recalls.some((recall) => recall.blockedSigning)) {
    explanation = '曾被发送者追回，接收件不能签收；补发后仍待签收'
  } else if (todo?.status === '待补追') {
    explanation = '本轮未被收队认领，作为仍需补追的呼叫留在通讯工作台'
  } else if (todo?.status === '待签收') {
    explanation = '接收件已到件，等待收队总结签收'
  } else if (todo?.status === '已取消') {
    explanation = '分享面板取消且未形成接收件，不能签收'
  }
  return {
    commId: code,
    mission,
    currentCallsign: rowCallsign(row),
    originalCallsign: text(row, '原呼号') || rowCallsign(row),
    source: rowSource(row),
    todo,
    revisions,
    packs,
    receipts,
    claims,
    recalls,
    events,
    explanation,
  }
}

export function listPacks(): SharePack[] {
  return clone(loadState().packs)
}

export function listReceipts(): Receipt[] {
  return clone(loadState().receipts)
}

export function listClaims(): Claim[] {
  return clone(loadState().claims)
}

export function listRecalls(): Recall[] {
  return clone(loadState().recalls)
}

export function listRevisions(): CommRevision[] {
  return clone(loadState().revisions)
}

export function listTodos(): CommTodo[] {
  return clone(loadState().todos)
}

export function listEvents(): CommEvent[] {
  return clone(loadState().events)
}

export function findReceipt(receiptId: string): Receipt | null {
  const receipt = loadState().receipts.find((item) => item.receiptId === receiptId)
  return receipt ? clone(receipt) : null
}

export function findPack(packId: string): SharePack | null {
  const pack = loadState().packs.find((item) => item.packId === packId)
  return pack ? clone(pack) : null
}

/** 复位通讯记录时同步清空联络分享包状态。 */
export function resetCommShare(): void {
  saveState(clone(EMPTY_STATE))
}

/** 接收端清空自己导入的接收件（仅用于本地文件入口的重试）。 */
export function discardReceipt(receiptId: string): void {
  const state = loadState()
  state.receipts = state.receipts.filter((receipt) => receipt.receiptId !== receiptId)
  saveState(state)
}
