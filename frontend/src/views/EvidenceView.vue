<template>
  <section class="page" data-module="evidence">
    <header class="page-head">
      <div>
        <h2>照片证据交接台</h2>
        <p class="page-desc">
          负责人授权虫害取证时把需复核的局部交给接手人：照片取证授权单绑定接手班组、苗木和受害部位，
          接手人只可读选中的局部；撤销、换发与备妥在负责人页办理，复核与退回在接手人页凭授权单提交。
        </p>
      </div>
      <div class="page-actions">
        <button class="btn ghost" data-testid="reset-demo" type="button" @click="resetDemo">重置交接数据</button>
      </div>
    </header>

    <!-- 负责人页 -->
    <section class="panel" data-testid="owner-panel">
      <h3>负责人页 · 原照与授权</h3>
      <div class="panel-grid">
        <div>
          <h4>原照 P17（有旁人入镜）</h4>
          <p class="hint">存储位置：originals/P17.jpg —— 原照仅负责人可看，交接只开放授权单选中的局部。</p>
          <div class="row-actions">
            <button class="btn primary" data-testid="open-original-owner" type="button" @click="openOriginalAsOwner">
              负责人打开原照
            </button>
            <button class="btn" data-testid="open-original-team" type="button" @click="openOriginalAsTeam">
              以接手班组身份打开原照
            </button>
            <button class="btn" data-testid="read-original-address" type="button" @click="readOriginalByAddress">
              按原照地址直接读图
            </button>
          </div>
          <div v-if="originalResult" class="ev-result">
            <div v-if="originalResult.ok" class="ev-image" data-testid="original-image">
              <strong>{{ originalResult.image.label }}</strong>
              <span>{{ originalResult.image.address }}</span>
            </div>
            <p v-else :class="originalResult.blocked ? 'ev-blocked' : 'ev-denied'" data-testid="original-denied">
              {{ originalResult.message }}
            </p>
          </div>
        </div>
        <div>
          <h4>授权单版本</h4>
          <div class="row-actions">
            <label class="hint">
              办理授权单：
              <select v-model="grantNo" data-testid="owner-grant">
                <option v-for="no in grantNos" :key="no" :value="no">{{ no }}</option>
              </select>
            </label>
          </div>
          <table class="data-table">
            <thead>
              <tr><th>授权单号</th><th>版本</th><th>接手班组</th><th>受害部位</th><th>局部图状态</th><th>当前状态</th></tr>
            </thead>
            <tbody>
              <tr v-for="row in grants" :key="row.id" :data-testid="`grant-${row.id}`">
                <td>{{ row['授权单号'] }}</td>
                <td>第 {{ row['授权版本'] }} 版</td>
                <td>{{ row['接手班组'] }}</td>
                <td>{{ row['受害部位'] }}</td>
                <td>{{ row['局部图状态'] }}</td>
                <td>{{ row.status }}</td>
              </tr>
            </tbody>
          </table>
          <div class="row-actions">
            <button class="btn primary" data-testid="revoke-reissue" type="button" @click="revoke">
              撤销该版并换发新局部
            </button>
            <button class="btn" data-testid="mark-ready" type="button" @click="ready">备妥局部图</button>
          </div>
        </div>
      </div>
      <h4>已受理复核（按原授权及所见局部版本保留）</h4>
      <table class="data-table">
        <thead>
          <tr><th>复核号</th><th>观测记录</th><th>结论</th><th>受理时间</th><th>原授权依据</th><th>补拍工作</th></tr>
        </thead>
        <tbody>
          <tr v-for="review in reviews" :key="review.id" :data-testid="`review-${review.id}`">
            <td>{{ review.id }}</td>
            <td>{{ review.pestNo }}</td>
            <td>{{ review.decision }}</td>
            <td>{{ review.acceptedAt }}</td>
            <td>
              {{ review.basis.授权单号 }} 第 {{ review.basis.授权版本 }} 版 · {{ review.basis.苗木编号 }} ·
              {{ review.basis.受害部位 }} · {{ review.basis.接手班组 }} · 负责人 {{ review.basis.负责人 }}
            </td>
            <td>{{ review.reshootPhotoId ? `PHOT-${String(review.reshootPhotoId).padStart(4, '0')}` : '—' }}</td>
          </tr>
          <tr v-if="!reviews.length">
            <td colspan="6" class="empty-state">暂无已受理复核</td>
          </tr>
        </tbody>
      </table>
      <p v-if="ownerMessage" class="msg" data-testid="owner-message">{{ ownerMessage }}</p>
    </section>

    <!-- 接手人页 -->
    <section class="panel" data-testid="receiver-panel">
      <h3>接手人页 · 接手入口</h3>
      <form class="filter-bar" @submit.prevent="openEntranceAction">
        <label class="filter-item">
          <span>授权单号</span>
          <input v-model="entranceGrantNo" data-testid="entrance-grant" placeholder="PG-0001" />
        </label>
        <label class="filter-item">
          <span>接手班组</span>
          <input v-model="entranceTeam" data-testid="entrance-team" placeholder="班组B" />
        </label>
        <button class="btn primary" data-testid="open-entrance" type="submit">打开接手入口</button>
        <button class="btn" data-testid="settle-reads" type="button" :disabled="!pendingCount" @click="settle">
          图片数据到达（结算 {{ pendingCount }} 笔在途读取）
        </button>
      </form>

      <div class="session-list">
        <article v-for="card in sessionCards" :key="card.session.id" class="session-card" :data-testid="`session-${card.session.id}`">
          <header>
            <strong>{{ card.session.grantNo }} 第 {{ card.session.version }} 版 · {{ card.session.team }}</strong>
            <span class="hint">
              {{ card.stateText }}{{ currentSessionId === card.session.id ? ' · 当前入口' : '' }}
            </span>
          </header>
          <div class="row-actions">
            <button class="btn" type="button" :data-testid="`open-partial-${card.session.id}`" @click="openPartialFor(card.session.id)">
              打开受控局部
            </button>
            <button class="btn" type="button" :data-testid="`zoom-${card.session.id}`" @click="zoom(card.session.id)">
              放大细部（发起图片读取）
            </button>
            <button class="btn ghost" type="button" :data-testid="`use-session-${card.session.id}`" @click="useSession(card.session.id)">
              设为当前入口
            </button>
          </div>
          <div v-if="card.result" class="ev-result">
            <div v-if="card.result.ok" class="ev-image" :data-testid="`partial-image-${card.session.id}`">
              <strong>{{ card.result.image.label }}</strong>
              <span>{{ card.result.image.address }}</span>
            </div>
            <p
              v-else
              :class="card.result.blocked ? 'ev-blocked' : 'ev-denied'"
              :data-testid="`partial-denied-${card.session.id}`"
            >
              {{ card.result.message }}
            </p>
          </div>
        </article>
        <p v-if="!sessions.length" class="hint">还没有打开过接手入口。</p>
      </div>

      <h4>凭授权单复核（结果同步到虫害观测）</h4>
      <p class="hint">
        先在上面选一个入口设为当前入口；在虫害观测工作台对观测记录执行「登记局部复核 / 退回重拍」同样走当前入口。
      </p>
      <table class="data-table">
        <thead>
          <tr><th>登记编号</th><th>受害部位</th><th>附注</th><th>当前状态</th><th>受控动作</th></tr>
        </thead>
        <tbody>
          <tr v-for="row in pestRows" :key="row.id" :data-testid="`pest-${row.id}`">
            <td>{{ row['登记编号'] }}</td>
            <td>{{ row['受害部位'] }}</td>
            <td>{{ row['附注'] }}</td>
            <td>{{ row.status }}</td>
            <td class="row-actions">
              <button class="link" type="button" :data-testid="`review-pass-${row.id}`" @click="review(row.id, '复核通过')">
                登记局部复核
              </button>
              <button class="link" type="button" :data-testid="`review-return-${row.id}`" @click="review(row.id, '退回重拍')">
                退回重拍
              </button>
            </td>
          </tr>
        </tbody>
      </table>
      <p v-if="receiverMessage" class="msg" data-testid="receiver-message">{{ receiverMessage }}</p>
    </section>

    <!-- 拍照员页 -->
    <section class="panel" data-testid="photographer-panel">
      <h3>拍照员页 · 退回补拍</h3>
      <table class="data-table">
        <thead>
          <tr><th>登记编号</th><th>拍摄对象</th><th>照片描述</th><th>当前状态</th><th>可执行动作</th></tr>
        </thead>
        <tbody>
          <tr v-for="task in tasks" :key="task.id" :data-testid="`task-${task.id}`">
            <td>{{ task['登记编号'] }}</td>
            <td>{{ task['拍摄对象'] }}</td>
            <td>{{ task['照片描述'] }}</td>
            <td>{{ task.status }}</td>
            <td class="row-actions">
              <button class="link" type="button" :data-testid="`take-next-${task.id}`" @click="takeNext(task.id)">
                办下一张
              </button>
            </td>
          </tr>
          <tr v-if="!tasks.length">
            <td colspan="5" class="empty-state">暂无退回补拍工作</td>
          </tr>
        </tbody>
      </table>
      <p v-if="photoMessage" class="msg" data-testid="photo-message">{{ photoMessage }}</p>
    </section>

    <footer class="page-foot">
      <span>交接数据保存在本机浏览器（nursery-marker:evidence），授权单版本在现场拍照旁的照片取证授权模块里</span>
    </footer>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'

import {
  beginPartialRead,
  currentSession,
  listGrantVersions,
  listGrantNos,
  listReshootTasks,
  listReviews,
  listSessions,
  markPartialReady,
  openEntrance,
  openOriginalPhoto,
  openPartial,
  pendingReadCount,
  readImageByAddress,
  resetEvidenceDemo,
  revokeAndReissue,
  setCurrentSession,
  settlePendingReads,
  submitReview,
  type GateImage,
} from '@/api/evidence-service'
import { runAction } from '@/api/local-service'
import { listRows } from '@/data/local-store'
import type { EntryRow } from '@/data/types'
import type { HandoverSession, ReviewRecord } from '@/data/evidence-store'

const OWNER = { role: '负责人' } as const
const grantNo = ref('PG-0001')
const grantNos = ref<string[]>([])
const entranceGrantNo = ref('PG-0001')
const entranceTeam = ref('班组B')

const grants = ref<EntryRow[]>([])
const sessions = ref<HandoverSession[]>([])
const reviews = ref<ReviewRecord[]>([])
const tasks = ref<EntryRow[]>([])
const pestRows = ref<EntryRow[]>([])
const sessionResults = ref<Record<number, GateImage>>({})
const originalResult = ref<GateImage | null>(null)
const ownerMessage = ref('')
const receiverMessage = ref('')
const photoMessage = ref('')
const pendingCount = ref(0)
const currentSessionId = ref<number | null>(null)

const sessionCards = computed(() =>
  sessions.value.map((session) => ({
    session,
    stateText: sessionStateText(session),
    result: sessionResults.value[session.id] ?? null,
  })),
)

function sessionStateText(session: HandoverSession): string {
  const row = grants.value.find(
    (item) => item['授权单号'] === session.grantNo && Number(item['授权版本']) === session.version,
  )
  if (!row) return '该版没有登记'
  return row.status === '有效' ? `该版仍获准（局部图${row['局部图状态']}）` : `该版已${row.status}`
}

function refresh() {
  grantNos.value = listGrantNos()
  if (grantNos.value.length && !grantNos.value.includes(grantNo.value)) {
    grantNo.value = grantNos.value[0]
  }
  grants.value = listGrantNos().flatMap((no) => listGrantVersions(no))
  sessions.value = [...listSessions()].sort((a, b) => a.id - b.id)
  reviews.value = listReviews()
  tasks.value = listReshootTasks()
  pestRows.value = listRows('pest')
  pendingCount.value = pendingReadCount()
  currentSessionId.value = currentSession()?.id ?? null
}

function openOriginalAsOwner() {
  originalResult.value = openOriginalPhoto('P17', { ...OWNER })
  ownerMessage.value = originalResult.value.ok ? '负责人已打开原照 P17' : ''
}

function openOriginalAsTeam() {
  originalResult.value = openOriginalPhoto('P17', { role: '接手人', team: entranceTeam.value })
  ownerMessage.value = ''
}

function readOriginalByAddress() {
  originalResult.value = readImageByAddress('originals/P17.jpg', { role: '接手人', team: entranceTeam.value })
  ownerMessage.value = ''
}

function revoke() {
  const result = revokeAndReissue(grantNo.value, { ...OWNER })
  ownerMessage.value = result.message
  refresh()
}

function ready() {
  const result = markPartialReady(grantNo.value, { ...OWNER })
  ownerMessage.value = result.message
  refresh()
}

function openEntranceAction() {
  const result = openEntrance(entranceGrantNo.value.trim(), entranceTeam.value)
  receiverMessage.value = result.message
  refresh()
}

function useSession(id: number) {
  setCurrentSession(id)
  receiverMessage.value = '已设为当前入口，可到虫害观测工作台凭该版授权操作'
  refresh()
}

function openPartialFor(id: number) {
  sessionResults.value = { ...sessionResults.value, [id]: openPartial(id) }
}

function zoom(id: number) {
  const result = beginPartialRead(id)
  receiverMessage.value = result.message
  refresh()
}

function settle() {
  const results = settlePendingReads()
  receiverMessage.value = results.map((item) => `第 ${item.ticket} 笔：${item.message}`).join('；') || '没有在途读取'
  const next = { ...sessionResults.value }
  for (const item of results) {
    next[item.sessionId] = item.ok && item.image
      ? { ok: true, image: item.image }
      : { ok: false, blocked: false, message: item.message }
  }
  sessionResults.value = next
  refresh()
}

function review(pestId: number, decision: '复核通过' | '退回重拍') {
  const id = currentSessionId.value
  if (!id) {
    receiverMessage.value = '请先打开接手入口，再凭授权单登记复核'
    return
  }
  const result = submitReview(id, pestId, decision)
  receiverMessage.value = result.message
  refresh()
}

function takeNext(id: number) {
  const result = runAction('photo', id, '办下一张')
  photoMessage.value = result.message
  refresh()
}

function resetDemo() {
  resetEvidenceDemo()
  sessionResults.value = {}
  originalResult.value = null
  ownerMessage.value = ''
  receiverMessage.value = ''
  photoMessage.value = ''
  refresh()
}

onMounted(refresh)
</script>

<style scoped>
.panel {
  background: #fff;
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 16px;
  margin-bottom: 16px;
}
.panel h3 {
  margin: 0 0 10px;
  font-size: 16px;
}
.panel h4 {
  margin: 14px 0 8px;
  font-size: 14px;
}
.panel-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16px;
}
@media (max-width: 900px) {
  .panel-grid {
    grid-template-columns: 1fr;
  }
}
.hint {
  color: var(--muted);
  font-size: 12px;
}
.row-actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  margin: 8px 0;
}
.ev-result {
  margin-top: 8px;
}
.ev-image {
  border: 2px solid #2f7d4f;
  background: linear-gradient(135deg, #e3f2e8, #cfe8d8);
  border-radius: 8px;
  padding: 18px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 13px;
}
.ev-image span {
  color: var(--muted);
  font-size: 12px;
}
.ev-denied {
  border: 1px solid #b42318;
  background: #fef3f2;
  color: #b42318;
  border-radius: 8px;
  padding: 10px 12px;
  font-size: 13px;
}
.ev-blocked {
  border: 1px solid #b54708;
  background: #fffaeb;
  color: #b54708;
  border-radius: 8px;
  padding: 10px 12px;
  font-size: 13px;
}
.session-list {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
  gap: 12px;
  margin-bottom: 8px;
}
.session-card {
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 12px;
}
.session-card header {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin-bottom: 6px;
}
.msg {
  font-size: 13px;
  color: #175849;
  margin: 8px 0 0;
}
</style>
