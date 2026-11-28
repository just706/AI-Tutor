export interface InsertionStep {
  cells: (string | null)[]
  source: number | null
  destination: number | null
  description: string
  codeLine: number
}

export function insertionSteps(index: number): InsertionStep[] {
  if (!Number.isInteger(index) || index < 0 || index > 4) throw new RangeError('Invalid insertion index')
  const cells: (string | null)[] = ['A', 'B', 'C', 'D', null]
  const steps: InsertionStep[] = [{ cells: [...cells], source: null, destination: null, description: `准备在索引 ${index} 插入 X，末尾已有空位。`, codeLine: 0 }]
  for (let source = 3; source >= index; source--) {
    cells[source + 1] = cells[source]
    steps.push({ cells: [...cells], source, destination: source + 1, description: `将 ${cells[source]} 从索引 ${source} 复制到索引 ${source + 1}。`, codeLine: 1 })
  }
  cells[index] = 'X'
  steps.push({ cells: [...cells], source: null, destination: index, description: `将 X 写入索引 ${index}，插入完成。`, codeLine: 2 })
  return steps
}
