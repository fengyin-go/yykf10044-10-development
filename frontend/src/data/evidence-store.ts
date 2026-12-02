// 照片证据交接的本地持久化：图像内容登记、已受理复核、接手会话、补拍任务去重键。
// 与业务记录分开存放（localStorage 另一个键），授权行本身仍在 nursery-marker:entries 的 photogrant 模块里。

const STORAGE_KEY = 'nursery-marker:evidence'

export type ImageContent = {
  address: string
  kind: '原照' | '局部'
  photoNo: string
  grantNo?: string
  version?: number
  part?: string
  label: string
}

/** 复核受理时留下的原授权依据快照：之后撤销、换发都不影响已受理记录。 */
export type ReviewBasis = {
  授权单号: string
  授权版本: number
  照片编号: string
  苗木编号: string
  受害部位: string
  接手班组: string
  负责人: string
  局部图地址: string
}

export type ReviewRecord = {
  id: number
  pestId: number
  pestNo: string
  decision: '复核通过' | '退回重拍'
  acceptedAt: string
  reshootPhotoId: number | null
  basis: ReviewBasis
}

/** 接手入口打开一次就留下一个会话（页面）：会话记住打开时获准的授权版本。 */
export type HandoverSession = {
  id: number
  grantNo: string
  version: number
  team: string
  openedAt: string
}

export type EvidenceState = {
  images: Record<string, ImageContent>
  reviews: ReviewRecord[]
  sessions: HandoverSession[]
  /** 补拍去重键：`授权单号@版本:受害部位` -> 现场拍照记录 id */
  reshoots: Record<string, number>
  seq: number
}

function seedState(): EvidenceState {
  return {
    images: {
      'originals/P17.jpg': {
        address: 'originals/P17.jpg',
        kind: '原照',
        photoNo: 'P17',
        label: 'P17 原照（有旁人入镜）',
      },
      'partials/PG-0001/v1/叶面.jpg': {
        address: 'partials/PG-0001/v1/叶面.jpg',
        kind: '局部',
        photoNo: 'P17',
        grantNo: 'PG-0001',
        version: 1,
        part: '叶面',
        label: 'P17 叶面局部 v1',
      },
    },
    reviews: [],
    sessions: [],
    reshoots: {},
    seq: 1,
  }
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function readStorage(): EvidenceState {
  const fallback = seedState()
  if (typeof window === 'undefined' || !window.localStorage) {
    return fallback
  }
  const raw = window.localStorage.getItem(STORAGE_KEY)
  if (!raw) {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(fallback))
    return fallback
  }
  try {
    const parsed = JSON.parse(raw) as EvidenceState
    return { ...fallback, ...parsed }
  } catch {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(fallback))
    return fallback
  }
}

let cache: EvidenceState | null = null

export function loadEvidence(): EvidenceState {
  if (cache === null) {
    cache = readStorage()
  }
  return cache
}

export function saveEvidence(state: EvidenceState): void {
  cache = state
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
  }
}

export function resetEvidence(): EvidenceState {
  const state = seedState()
  saveEvidence(state)
  return state
}

export function evidenceStorageKey(): string {
  return STORAGE_KEY
}

export function cloneEvidence<T>(value: T): T {
  return clone(value)
}
