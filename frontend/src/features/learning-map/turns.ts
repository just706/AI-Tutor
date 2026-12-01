import type { ChatMessage } from '../../types/domain'

export interface LearningTurn {
  question: ChatMessage
  questionIndex: number
  answers: ChatMessage[]
}

// 地图只投影真实消息；无对应问题的历史消息仍可在聊天中查看。
export function learningTurns(messages: ChatMessage[]): LearningTurn[] {
  const turns: LearningTurn[] = []
  for (const [index, message] of messages.entries()) {
    if (message.role === 'user') turns.push({ question: message, questionIndex: index, answers: [] })
    else if (message.role === 'assistant' && turns.length) turns[turns.length - 1]!.answers.push(message)
  }
  return turns
}
