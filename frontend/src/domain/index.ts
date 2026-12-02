import type { ActionResult, EntryRow } from '@/data/types'

import * as plot from './plot'
import * as seedling from './seedling'
import * as growth from './growth'
import * as pest from './pest'
import * as soil from './soil'
import * as photo from './photo'
import * as photogrant from './photogrant'
import * as water from './water'
import * as fertilizer from './fertilizer'
import * as transplant from './transplant'
import * as death from './death'
import * as species from './species'
import * as supplier from './supplier'
import * as zone from './zone'
import * as climate from './climate'
import * as pruning from './pruning'
import * as stake from './stake'
import * as mulch from './mulch'
import * as root from './root'
import * as canopy from './canopy'
import * as seed from './seed'

const DOMAINS = {
  plot,
  seedling,
  growth,
  pest,
  soil,
  photo,
  photogrant,
  water,
  fertilizer,
  transplant,
  death,
  species,
  supplier,
  zone,
  climate,
  pruning,
  stake,
  mulch,
  root,
  canopy,
  seed,
}

// 模块领域模块的公共契约；受控动作（不走路径流转、需要额外上下文的动作）可选实现。
export interface DomainModule {
  validate(values: Record<string, string>): string[]
  actionTarget(action: string): string | undefined
  controlledActions?: string[]
  runControlled?: (row: EntryRow, action: string) => ActionResult
}

export function domainFor(key: string): DomainModule {
  const domain = (DOMAINS as Record<string, DomainModule>)[key]
  if (!domain) throw new Error(`没有登记名为 ${key} 的本地领域模块`)
  return domain
}
