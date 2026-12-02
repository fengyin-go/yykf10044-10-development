import { submitReviewFromWorkbench } from '@/api/evidence-service'
import type { ActionResult, EntryRow } from '@/data/types'

export const MODULE = 'pest'
export const ENTITY = '虫害观测'
export const NAME = '虫害观测'
export const OPERATION_TERM = "确认虫害"
export const FIELDS = ["观测日期", "虫害种类", "危害等级", "受害部位", "登记编号", "负责人", "附注"]
export const REQUIRED_FIELDS = ["观测日期", "虫害种类", "危害等级"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"确认虫害": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

// 受控动作：不做状态流转，凭当前接手入口的照片取证授权单走证据交接服务。
export const CONTROLLED_ACTIONS = ["登记局部复核", "退回重拍"]
export const controlledActions = CONTROLLED_ACTIONS

export function validate(values: Record<string, string>): string[] {
  return REQUIRED_FIELDS.filter((field) => !values[field]?.trim())
}

export function actionTarget(action: string): string | undefined {
  return ACTION_RULES[action]
}

export function runControlled(row: EntryRow, action: string): ActionResult {
  return submitReviewFromWorkbench(Number(row.id), action === '退回重拍' ? '退回重拍' : '复核通过')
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
