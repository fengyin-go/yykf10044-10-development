// 照片证据交接的受控服务：所有图像读取与复核动作都从这里过闸。
// 设计要点：
// - 授权单按版本成行（photogrant 模块），当前只有一个「有效」版本；
// - 图片交付在「送达时」重新校验，撤销办妥后迟到的旧版数据不予交付；
// - 已受理复核留下原授权依据快照，撤销不影响历史；未提交的表单不能冒充已受理；
// - 退回重拍按 `授权单号@版本:受害部位` 去重，只生成一次补拍工作。
import { listRows, resetRows, saveRows } from '@/data/local-store'
import {
  loadEvidence,
  resetEvidence,
  saveEvidence,
  type HandoverSession,
  type ImageContent,
  type ReviewBasis,
  type ReviewRecord,
} from '@/data/evidence-store'
import type { ActionResult, EntryRow } from '@/data/types'

export const GRANT_MODULE = 'photogrant'

export type Actor = {
  role: '负责人' | '接手人' | '拍照员'
  team?: string
}

export type GateImage =
  | { ok: true; image: ImageContent }
  | { ok: false; blocked: boolean; message: string }

export type EntranceResult =
  | { ok: true; session: HandoverSession; message: string }
  | { ok: false; message: string }

const CURRENT_SESSION_KEY = 'nursery-marker:current-session'

function now(): string {
  return new Date().toLocaleString('zh-CN', { hour12: false })
}

function today(): string {
  return new Date().toISOString().slice(0, 10)
}

function denied(message: string): GateImage {
  return { ok: false, blocked: false, message }
}

function blocked(message: string): GateImage {
  return { ok: false, blocked: true, message }
}

// ---------- 授权单版本 ----------

export function listGrantVersions(grantNo: string): EntryRow[] {
  return listRows(GRANT_MODULE)
    .filter((row) => row['授权单号'] === grantNo)
    .sort((a, b) => Number(a['授权版本']) - Number(b['授权版本']))
}

export function listGrantNos(): string[] {
  const nos = listRows(GRANT_MODULE).map((row) => String(row['授权单号']))
  return [...new Set(nos)]
}

/** 当前仍获准的版本：状态为「有效」、版本号最高的一行。 */
export function currentGrant(grantNo: string): EntryRow | undefined {
  return listGrantVersions(grantNo)
    .filter((row) => row.status === '有效')
    .sort((a, b) => Number(b['授权版本']) - Number(a['授权版本']))[0]
}

function versionRow(grantNo: string, version: number): EntryRow | undefined {
  return listGrantVersions(grantNo).find((row) => Number(row['授权版本']) === version)
}

function partialAddress(row: EntryRow): string {
  return `partials/${row['授权单号']}/v${row['授权版本']}/${row['受害部位']}.jpg`
}

function saveGrantRow(updated: EntryRow): void {
  const rows = listRows(GRANT_MODULE)
  const index = rows.findIndex((row) => Number(row.id) === Number(updated.id))
  if (index < 0) return
  const next = [...rows]
  next[index] = updated
  saveRows(GRANT_MODULE, next)
}

// ---------- 会话（接手入口） ----------

export function listSessions(): HandoverSession[] {
  return loadEvidence().sessions
}

export function findSession(id: number): HandoverSession | undefined {
  return loadEvidence().sessions.find((session) => session.id === id)
}

export function setCurrentSession(id: number): void {
  if (typeof window !== 'undefined' && window.sessionStorage) {
    window.sessionStorage.setItem(CURRENT_SESSION_KEY, String(id))
  }
}

export function currentSession(): HandoverSession | null {
  if (typeof window === 'undefined' || !window.sessionStorage) return null
  const raw = window.sessionStorage.getItem(CURRENT_SESSION_KEY)
  if (!raw) return null
  return findSession(Number(raw)) ?? null
}

/** 打开接手入口：按届时仍获准的版本建立会话；跨班组直接拒绝。 */
export function openEntrance(grantNo: string, team: string): EntranceResult {
  const row = currentGrant(grantNo)
  if (!row) {
    return { ok: false, message: `授权单 ${grantNo} 当前没有仍获准的版本，接手入口无法打开` }
  }
  if (String(row['接手班组']) !== team.trim()) {
    return { ok: false, message: `授权单 ${grantNo} 绑定接手班组「${row['接手班组']}」，${team.trim() || '空班组'}跨班组越权已拒绝` }
  }
  const state = loadEvidence()
  const session: HandoverSession = {
    id: state.seq++,
    grantNo,
    version: Number(row['授权版本']),
    team: team.trim(),
    openedAt: now(),
  }
  state.sessions.push(session)
  saveEvidence(state)
  setCurrentSession(session.id)
  return {
    ok: true,
    session,
    message: `接手入口已打开：${grantNo} 第 ${session.version} 版（${row['苗木编号']} ${row['受害部位']}）`,
  }
}

/** 会话所持版本届时仍获准才放行；撤销、换发后旧会话一律拒绝。 */
function checkSession(session: HandoverSession): { ok: true; row: EntryRow } | { ok: false; message: string } {
  const row = versionRow(session.grantNo, session.version)
  if (!row) {
    return { ok: false, message: `授权单 ${session.grantNo} 第 ${session.version} 版没有登记` }
  }
  if (row.status !== '有效') {
    return { ok: false, message: `授权单 ${session.grantNo} 第 ${session.version} 版已${row.status}，只能访问届时仍获准的版本` }
  }
  if (String(row['接手班组']) !== session.team) {
    return { ok: false, message: `授权单 ${session.grantNo} 绑定接手班组「${row['接手班组']}」，跨班组越权已拒绝` }
  }
  return { ok: true, row }
}

// ---------- 图像读取闸口 ----------

/** 负责人看原照；接手班组跨班组打开原照一律拒绝。 */
export function openOriginalPhoto(photoNo: string, actor: Actor): GateImage {
  if (actor.role !== '负责人') {
    return denied(`原照仅负责人可看，${actor.team ?? '接手班组'}跨班组越权打开原照已拒绝`)
  }
  const photo = listRows('photo').find((row) => row['登记编号'] === photoNo)
  if (!photo) return denied(`没有找到编号为 ${photoNo} 的现场拍照`)
  const image = loadEvidence().images[String(photo['存储位置'])]
  if (!image) return blocked(`原照 ${photoNo} 的内容未登记，暂时受阻`)
  return { ok: true, image }
}

/** 按存储地址直接读图：原照地址对非负责人拒绝；局部地址必须对应届时仍获准的版本。 */
export function readImageByAddress(address: string, actor: Actor): GateImage {
  const image = loadEvidence().images[address]
  if (!image) return denied(`地址 ${address} 没有登记图像内容`)
  if (image.kind === '原照') {
    if (actor.role !== '负责人') return denied('按原照地址直接读图已拒绝：原照仅负责人可看')
    return { ok: true, image }
  }
  const row = image.grantNo && image.version !== undefined ? versionRow(image.grantNo, image.version) : undefined
  if (!row || row.status !== '有效') {
    return denied(`局部图所属授权版本已撤销，按地址读图已拒绝`)
  }
  if (row['局部图状态'] !== '已备妥') {
    return blocked(`${row['受害部位']}局部图未就绪，该部位暂时受阻`)
  }
  if (actor.role === '负责人') return { ok: true, image }
  if (actor.role === '接手人' && actor.team === row['接手班组']) return { ok: true, image }
  return denied('跨班组按地址读局部图已拒绝')
}

/** 接手人打开受控局部：只可读授权单选中的部位；未就绪时如实告知受阻部位。 */
export function openPartial(sessionId: number): GateImage {
  const session = findSession(sessionId)
  if (!session) return denied('接手入口已失效，请重新打开')
  const check = checkSession(session)
  if (!check.ok) return denied(check.message)
  const row = check.row
  if (row['局部图状态'] !== '已备妥') {
    return blocked(`${row['受害部位']}局部图第 ${session.version} 版未就绪，该部位暂时受阻`)
  }
  const image = loadEvidence().images[partialAddress(row)]
  if (!image) return blocked(`${row['受害部位']}局部图内容未登记，该部位暂时受阻`)
  return { ok: true, image }
}

// ---------- 在途图片读取（迟到数据） ----------

type PendingRead = {
  ticket: number
  sessionId: number
  grantNo: string
  version: number
}

const pendingReads = new Map<number, PendingRead>()
let ticketSeq = 1

/** 发起一笔图片读取：请求时合法才进入在途队列，交付前不算数。 */
export function beginPartialRead(sessionId: number): ActionResult & { ticket?: number } {
  const gate = openPartial(sessionId)
  if (!gate.ok) return { ok: false, message: gate.message }
  const session = findSession(sessionId)
  if (!session) return { ok: false, message: '接手入口已失效，请重新打开' }
  const ticket = ticketSeq++
  pendingReads.set(ticket, { ticket, sessionId, grantNo: session.grantNo, version: session.version })
  return { ok: true, ticket, message: `第 ${session.version} 版局部图读取在途（第 ${ticket} 笔），等待图片数据到达` }
}

/** 图片数据到达：送达时重新过闸，撤销办妥后迟到的旧版数据不予交付。 */
export function settlePendingReads(): { ticket: number; sessionId: number; ok: boolean; message: string; image?: ImageContent }[] {
  const results: { ticket: number; sessionId: number; ok: boolean; message: string; image?: ImageContent }[] = []
  for (const read of pendingReads.values()) {
    const gate = openPartial(read.sessionId)
    if (gate.ok) {
      results.push({ ticket: read.ticket, sessionId: read.sessionId, ok: true, image: gate.image, message: `第 ${read.version} 版局部图已送达` })
    } else {
      results.push({ ticket: read.ticket, sessionId: read.sessionId, ok: false, message: `迟到的图片数据不予交付：${gate.message}` })
    }
  }
  pendingReads.clear()
  return results
}

export function pendingReadCount(): number {
  return pendingReads.size
}

// ---------- 复核与退回 ----------

function parseSeedling(note: unknown): string {
  const match = /苗木：([^\s；;]+)/.exec(String(note ?? ''))
  return match ? match[1] : ''
}

function appendNote(row: EntryRow, note: string): EntryRow {
  const base = String(row['附注'] ?? '')
  return { ...row, 附注: base ? `${base}；${note}` : note }
}

/** 凭授权单登记局部复核或退回重拍；提交时以届时仍获准的版本为准。 */
export function submitReview(sessionId: number, pestId: number, decision: '复核通过' | '退回重拍'): ActionResult {
  const session = findSession(sessionId)
  if (!session) return { ok: false, message: '请先打开接手入口，再凭授权单登记复核' }
  const check = checkSession(session)
  if (!check.ok) return { ok: false, message: `${check.message}，${decision}不予受理` }
  const row = check.row
  if (row['局部图状态'] !== '已备妥') {
    return { ok: false, message: `${row['受害部位']}局部图第 ${session.version} 版未就绪，暂不能登记复核` }
  }
  const pest = listRows('pest').find((item) => Number(item.id) === pestId)
  if (!pest) return { ok: false, message: `没有找到编号为 ${pestId} 的虫害观测` }
  const seedling = parseSeedling(pest['附注'])
  if (seedling !== row['苗木编号']) {
    return { ok: false, message: `授权单 ${session.grantNo} 绑定苗木 ${row['苗木编号']}，该观测属于${seedling || '其他苗木'}，借用其他苗木已拒绝` }
  }
  if (String(pest['受害部位']) !== String(row['受害部位'])) {
    return { ok: false, message: `授权单 ${session.grantNo} 只开放「${row['受害部位']}」，不能用于「${pest['受害部位']}」` }
  }
  const state = loadEvidence()
  const duplicated = state.reviews.find(
    (item) =>
      item.pestId === pestId &&
      item.decision === decision &&
      item.basis.授权单号 === session.grantNo &&
      item.basis.授权版本 === session.version,
  )
  if (duplicated) {
    return { ok: false, message: `该${decision === '退回重拍' ? '退回' : '复核'}已受理（复核号 ${duplicated.id}），待提交的表单不能冒充已受理` }
  }
  const basis: ReviewBasis = {
    授权单号: session.grantNo,
    授权版本: session.version,
    照片编号: String(row['照片编号']),
    苗木编号: String(row['苗木编号']),
    受害部位: String(row['受害部位']),
    接手班组: String(row['接手班组']),
    负责人: String(row['负责人']),
    局部图地址: partialAddress(row),
  }
  const review: ReviewRecord = {
    id: state.seq++,
    pestId,
    pestNo: String(pest['登记编号']),
    decision,
    acceptedAt: now(),
    reshootPhotoId: null,
    basis,
  }
  if (decision === '退回重拍') {
    review.reshootPhotoId = ensureReshoot(state, row)
  }
  state.reviews.push(review)
  saveEvidence(state)
  const pestRows = listRows('pest')
  const pestIndex = pestRows.findIndex((item) => Number(item.id) === pestId)
  if (pestIndex >= 0) {
    const next = [...pestRows]
    next[pestIndex] = appendNote(
      pestRows[pestIndex],
      decision === '退回重拍'
        ? `已退回重拍：${session.grantNo} v${session.version} ${basis.受害部位}`
        : `局部复核已受理：${session.grantNo} v${session.version}`,
    )
    saveRows('pest', next)
  }
  const extra =
    decision === '退回重拍' ? `，补拍工作 PHOT-${String(review.reshootPhotoId).padStart(4, '0')} 已生成` : ''
  return { ok: true, message: `${basis.受害部位}局部${decision}已受理（复核号 ${review.id}，依据 ${session.grantNo} 第 ${session.version} 版）${extra}` }
}

/** 补拍任务按 `授权单号@版本:受害部位` 去重：同一退回只生成一次补拍工作。 */
function ensureReshoot(state: ReturnType<typeof loadEvidence>, row: EntryRow): number {
  const key = `${row['授权单号']}@v${row['授权版本']}:${row['受害部位']}`
  const existing = state.reshoots[key]
  if (existing) return existing
  const rows = listRows('photo')
  const id = Math.max(0, ...rows.map((item) => Number(item.id) || 0)) + 1
  const task: EntryRow = {
    id,
    status: '草稿',
    pending: true,
    abnormal: false,
    拍摄日期: today(),
    拍摄对象: `${row['苗木编号']} ${row['受害部位']}`,
    照片描述: `补拍任务：${row['照片编号']} ${row['受害部位']}（退回自授权单 ${row['授权单号']} 第 ${row['授权版本']} 版）`,
    存储位置: '',
    登记编号: `PHOT-${String(id).padStart(4, '0')}`,
    负责人: String(row['负责人']),
    附注: `退回单：${row['授权单号']} v${row['授权版本']} ${row['受害部位']}`,
  }
  saveRows('photo', [...rows, task])
  state.reshoots[key] = id
  return id
}

/** 虫害观测工作台的受控动作入口：用当前接手入口的会话提交。 */
export function submitReviewFromWorkbench(pestId: number, decision: '复核通过' | '退回重拍'): ActionResult {
  const session = currentSession()
  if (!session) {
    return { ok: false, message: '请先在证据交接台打开接手入口，再凭授权单登记复核' }
  }
  return submitReview(session.id, pestId, decision)
}

export function listReviews(): ReviewRecord[] {
  return loadEvidence().reviews
}

export function listReshootTasks(): EntryRow[] {
  const ids = new Set(Object.values(loadEvidence().reshoots))
  return listRows('photo').filter((row) => ids.has(Number(row.id)))
}

// ---------- 负责人：撤销、换发、备妥 ----------

/** 撤销当前版并换发新版局部：旧版立即失效，新版局部图未就绪。 */
export function revokeAndReissue(grantNo: string, actor: Actor): ActionResult & { version?: number } {
  if (actor.role !== '负责人') return { ok: false, message: '只有负责人能撤销授权版本' }
  const row = currentGrant(grantNo)
  if (!row) return { ok: false, message: `授权单 ${grantNo} 当前没有仍获准的版本可撤销` }
  const revoked = appendNote(
    { ...row, status: '已替换', pending: false, abnormal: true },
    `第 ${row['授权版本']} 版已撤销并换发`,
  )
  saveGrantRow(revoked)
  const rows = listRows(GRANT_MODULE)
  const id = Math.max(0, ...rows.map((item) => Number(item.id) || 0)) + 1
  const version = Number(row['授权版本']) + 1
  const next: EntryRow = {
    ...row,
    id,
    status: '有效',
    pending: true,
    abnormal: false,
    授权版本: String(version),
    局部图状态: '未就绪',
    登记编号: `${row['授权单号']}-v${version}`,
    附注: `由第 ${row['授权版本']} 版换发，局部图待备妥`,
  }
  saveRows(GRANT_MODULE, [...rows, next])
  return { ok: true, version, message: `第 ${row['授权版本']} 版已撤销，换发第 ${version} 版（${row['受害部位']}局部图未就绪）` }
}

/** 备妥当前版局部图：内容登记后接手人才读得到。 */
export function markPartialReady(grantNo: string, actor: Actor): ActionResult {
  if (actor.role !== '负责人') return { ok: false, message: '只有负责人能备妥局部图' }
  const row = currentGrant(grantNo)
  if (!row) return { ok: false, message: `授权单 ${grantNo} 当前没有仍获准的版本` }
  if (row['局部图状态'] === '已备妥') return { ok: false, message: `第 ${row['授权版本']} 版局部图已备妥，无需重复备妥` }
  const state = loadEvidence()
  const address = partialAddress(row)
  state.images[address] = {
    address,
    kind: '局部',
    photoNo: String(row['照片编号']),
    grantNo,
    version: Number(row['授权版本']),
    part: String(row['受害部位']),
    label: `${row['照片编号']} ${row['受害部位']}局部 v${row['授权版本']}`,
  }
  saveEvidence(state)
  saveGrantRow(appendNote({ ...row, 局部图状态: '已备妥' }, `第 ${row['授权版本']} 版局部图已备妥`))
  return { ok: true, message: `第 ${row['授权版本']} 版${row['受害部位']}局部图已备妥` }
}

/** 重置演示数据：授权单、现场拍照、虫害观测回到示例数据，交接记录清空。 */
export function resetEvidenceDemo(): void {
  resetRows(GRANT_MODULE)
  resetRows('photo')
  resetRows('pest')
  resetEvidence()
  if (typeof window !== 'undefined' && window.sessionStorage) {
    window.sessionStorage.removeItem(CURRENT_SESSION_KEY)
  }
}
