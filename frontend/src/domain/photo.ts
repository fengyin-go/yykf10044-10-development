import type { EntryRow } from '@/data/types'

export const MODULE = 'photo'
export const ENTITY = '现场拍照'
export const NAME = '现场拍照'
export const OPERATION_TERM = "确认照片"
export const FIELDS = ["拍摄日期", "拍摄对象", "照片描述", "存储位置", "登记编号", "负责人", "附注"]
export const REQUIRED_FIELDS = ["拍摄日期", "拍摄对象", "照片描述"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"确认照片": "已确认", "提交确认": "待确认", "撤回记录": "已撤回", "办下一张": "待确认"}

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
