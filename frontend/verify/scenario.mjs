// 验收场景脚本：模拟「P17 叶面局部证据交接」全流程，断言访问控制与并发语义。
// 运行方式：先用 esbuild 打包（见 package 脚本或 README），再 node 执行产物。
import {
  beginPartialRead,
  currentSession,
  listGrantVersions,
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
} from '@/api/evidence-service'
import { listEntries, runAction } from '@/api/local-service'
import { listRows } from '@/data/local-store'

// ---- 浏览器存储替身（Node 里跑） ----
function makeStorage() {
  const map = new Map()
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => void map.set(k, String(v)),
    removeItem: (k) => void map.delete(k),
    clear: () => map.clear(),
  }
}
globalThis.window = { localStorage: makeStorage(), sessionStorage: makeStorage() }

let passed = 0
let failed = 0
function check(name, cond, extra = '') {
  if (cond) {
    passed++
    console.log(`  PASS ${name}`)
  } else {
    failed++
    console.log(`  FAIL ${name} ${extra}`)
  }
}
function section(title) {
  console.log(`\n== ${title} ==`)
}

const OWNER = { role: '负责人' }
const TEAM_B = { role: '接手人', team: '班组B' }
const TEAM_C = { role: '接手人', team: '班组C' }

resetEvidenceDemo()

section('初始：原照与越权读取')
{
  const own = openOriginalPhoto('P17', OWNER)
  check('负责人能看 P17 原照（有旁人入镜）', own.ok && own.image.label.includes('旁人'))
  const cross = openOriginalPhoto('P17', TEAM_B)
  check('跨班组打开原照被拒绝', !cross.ok && cross.message.includes('越权'))
  const byAddr = readImageByAddress('originals/P17.jpg', TEAM_B)
  check('按原照地址读图被拒绝', !byAddr.ok && byAddr.message.includes('地址'))
  const entranceC = openEntrance('PG-0001', '班组C')
  check('跨班组打开接手入口被拒绝', !entranceC.ok)
}

section('第一步：旧版授权办成 P17 一条叶面复核')
const s1 = openEntrance('PG-0001', '班组B')
check('接手入口打开（第 1 版）', s1.ok && s1.session.version === 1)
const S1 = s1.session.id
{
  const partial = openPartial(S1)
  check('受控局部可读（v1 叶面）', partial.ok && partial.image.address.includes('v1'))
  const review = submitReview(S1, 4, '复核通过') // PEST-0017
  check('叶面复核已受理', review.ok, review.message)
  const dup = submitReview(S1, 4, '复核通过')
  check('重复提交不能冒充已受理', !dup.ok && dup.message.includes('冒充'))
  const otherPlant = submitReview(S1, 1, '复核通过') // PEST-0001 无苗木绑定
  check('借用其他苗木被拒绝', !otherPlant.ok && otherPlant.message.includes('其他苗木'))
  const pest = listRows('pest').find((r) => Number(r.id) === 4)
  check('虫害观测行留下受理标记', String(pest['附注']).includes('局部复核已受理'))
}

section('第二步：同株另一条作业打开受控局部，图片读取在途')
{
  const begin = beginPartialRead(S1)
  check('v1 局部读取进入在途', begin.ok && pendingReadCount() === 1)
}

section('第三步：负责人另一页撤销该版并换发')
{
  const revoked = revokeAndReissue('PG-0001', OWNER)
  check('撤销换发办妥（第 2 版未就绪）', revoked.ok && revoked.version === 2)
  const versions = listGrantVersions('PG-0001')
  check('v1 已替换、v2 有效未就绪',
    versions[0].status === '已替换' && versions[1].status === '有效' && versions[1]['局部图状态'] === '未就绪')
}

section('第四步：迟到图片与旧页面都只能访问届时仍获准的版本')
{
  const settled = settlePendingReads()
  check('迟到的 v1 图片数据不予交付', settled.length === 1 && !settled[0].ok && settled[0].message.includes('不予交付'))
  const stale = openPartial(S1)
  check('旧页面重新活跃读图被拒绝', !stale.ok && stale.message.includes('已替换'))
  const reviews = listReviews()
  check('旧复核仍已受理（依据 v1 保留）', reviews.length === 1 && reviews[0].basis.授权版本 === 1 && reviews[0].decision === '复核通过')
  const own = openOriginalPhoto('P17', OWNER)
  check('负责人仍可看原照', own.ok)
}

section('第五步：重开接手入口，旧页面与新页面')
const s2 = openEntrance('PG-0001', '班组B')
check('重开入口拿到第 2 版', s2.ok && s2.session.version === 2)
const S2 = s2.session.id
{
  const oldPage = openPartial(S1)
  check('旧页面（v1 会话）打开被拒', !oldPage.ok)
  const newPage = openPartial(S2)
  check('新页面看到真正受阻的部位', !newPage.ok && newPage.blocked && newPage.message.includes('叶面') && newPage.message.includes('未就绪'))
  const notReady = submitReview(S2, 4, '复核通过')
  check('局部未就绪不能登记复核', !notReady.ok && notReady.message.includes('未就绪'))
}

section('第六步：用旧表退回重拍被拒绝')
{
  const staleReturn = submitReview(S1, 4, '退回重拍')
  check('旧表退回重拍不予受理', !staleReturn.ok && staleReturn.message.includes('已替换'))
  check('没有生成补拍工作', listReshootTasks().length === 0)
}

section('第七步：负责人办完替换图')
{
  const ready = markPartialReady('PG-0001', OWNER)
  check('第 2 版局部图备妥', ready.ok)
  const partial = openPartial(S2)
  check('新页面可读 v2 局部', partial.ok && partial.image.address.includes('v2'))
}

section('第八步：从虫害观测用有效授权退回指定叶面，只生成一次补拍')
{
  setCurrentSession(S2)
  check('当前入口是 v2 会话', currentSession()?.id === S2)
  const first = runAction('pest', 4, '退回重拍')
  check('虫害观测工作台退回受理', first.ok, first.message)
  const again = runAction('pest', 4, '退回重拍')
  check('重复退回不重复受理', !again.ok)
  const tasks = listReshootTasks()
  check('只生成一次补拍工作', tasks.length === 1, `实际 ${tasks.length} 个`)
  check('补拍任务指向同株叶面', tasks.length === 1 && String(tasks[0]['拍摄对象']).includes('SEED-0017') && String(tasks[0]['拍摄对象']).includes('叶面'))
  const pest = listRows('pest').find((r) => Number(r.id) === 4)
  check('虫害观测行留下退回标记', String(pest['附注']).includes('已退回重拍'))
  const shot = runAction('photo', Number(tasks[0].id), '办下一张')
  check('拍照员从退回项办下一张', shot.ok && listRows('photo').find((r) => Number(r.id) === Number(tasks[0].id)).status === '待确认')
}

section('第九步：负责人核对原照与第一条复核的原授权依据')
{
  const own = openOriginalPhoto('P17', OWNER)
  check('原照仍对负责人开放', own.ok)
  const reviews = listReviews()
  check('第一条复核依据仍是第 1 版授权', reviews[0].basis.授权版本 === 1 && reviews[0].basis.授权单号 === 'PG-0001')
  check('第二条复核依据是第 2 版授权', reviews.length === 2 && reviews[1].basis.授权版本 === 2 && reviews[1].decision === '退回重拍')
  const oldAddr = readImageByAddress('partials/PG-0001/v1/叶面.jpg', TEAM_B)
  check('按地址读上一版局部被拒绝', !oldAddr.ok)
  const newAddr = readImageByAddress('partials/PG-0001/v2/叶面.jpg', TEAM_B)
  check('按地址读现行版局部放行（同班组）', newAddr.ok)
  const crossAddr = readImageByAddress('partials/PG-0001/v2/叶面.jpg', TEAM_C)
  check('跨班组按地址读局部被拒绝', !crossAddr.ok)
}

section('模块注册与通用工作台')
{
  const grants = listEntries('photogrant')
  check('照片取证授权模块可列表', grants.total === 2)
  const pestMeta = listEntries('pest')
  check('虫害观测含示例株两条记录', pestMeta.items.some((r) => r['登记编号'] === 'PEST-0017') && pestMeta.items.some((r) => r['登记编号'] === 'PEST-0018'))
  const noSession = runAction('pest', 5, '登记局部复核')
  check('同株另一条作业可凭当前入口复核', noSession.ok, noSession.message)
  const sessions = listSessions()
  check('接手入口会话留痕（旧页面+新页面）', sessions.length === 2 && sessions[0].version === 1 && sessions[1].version === 2)
}

console.log(`\n结果：${passed} 通过，${failed} 失败`)
process.exit(failed ? 1 : 0)
