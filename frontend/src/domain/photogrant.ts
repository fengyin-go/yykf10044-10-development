import type { EntryRow } from '@/data/types'

export const MODULE = 'photogrant'
export const ENTITY = '授权单'
export const NAME = '照片取证授权'
export const OPERATION_TERM = '撤销授权'
export const FIELDS = ["授权单号", "照片编号", "苗木编号", "受害部位", "接手班组", "授权版本", "局部图状态", "登记编号", "负责人", "附注"]
export const REQUIRED_FIELDS = ["授权单号", "照片编号", "苗木编号", "受害部位", "接手班组"]
export const STATUS_ORDER = ["有效", "已撤销", "已替换"]
export const ACTION_RULES: Record<string, string> = { "撤销授权": "已撤销" }

export function validate(values: Record<string, string>): string[] {
  return REQUIRED_FIELDS.filter((field) => !values[field]?.trim())
}

export function actionTarget(action: string): string | undefined {
  return ACTION_RULES[action]
}

export function domainSnapshot(rows: EntryRow[]) {
  return {
    module: MODULE,
    entity: ENTITY,
    artifact: `${ENTITY}状态记录`,
    count: rows.length,
    abnormal: rows.filter((row) => row.abnormal).length,
    byStatus: Object.fromEntries(
      STATUS_ORDER.map((status) => [status, rows.filter((row) => row.status === status).length]),
    ),
  }
}
