import type { Conversation } from '../../types/domain'

export interface BranchRow { conversation: Conversation; depth: number }

// 父链异常时停止追溯；渲染时也防止损坏数据形成循环。
export function branchRows(conversations: Conversation[], currentId: number, collapsed: Set<number>): BranchRow[] {
  const byId = new Map(conversations.map(item => [item.id, item]))
  let root = byId.get(currentId)
  if (!root) return []
  const ancestors = new Set<number>()
  while (root.parentConversationId && byId.has(root.parentConversationId) && !ancestors.has(root.parentConversationId)) {
    ancestors.add(root.id)
    root = byId.get(root.parentConversationId)!
  }
  const children = new Map<number, Conversation[]>()
  for (const item of conversations) {
    if (!item.parentConversationId) continue
    const group = children.get(item.parentConversationId) || []
    group.push(item)
    children.set(item.parentConversationId, group)
  }
  const rows: BranchRow[] = []
  const visited = new Set<number>()
  function visit(item: Conversation, depth: number) {
    if (visited.has(item.id)) return
    visited.add(item.id)
    rows.push({ conversation: item, depth })
    if (!collapsed.has(item.id)) for (const child of children.get(item.id) || []) visit(child, depth + 1)
  }
  visit(root, 0)
  return rows
}
