export interface LearningResource {
  id: string
  subject: string
  title: string
  description: string
  provider: string
  language: string
  audience: string
  url: string
  checkedAt: string
}

/** 经人工核对的外部链接；内容简介由本站编写，课程正文保留在原网站。 */
export const learningResources: LearningResource[] = [
  {
    id: 'exercism-java', subject: 'Java', title: 'Exercism Java 练习',
    description: '通过不同主题的编程练习，逐步熟悉 Java 语法和常见编程问题。',
    provider: 'Exercism', language: '以英语为主', audience: '希望通过动手练习学习 Java 的学习者',
    url: 'https://exercism.org/tracks/java', checkedAt: '2026-11-27'
  },
  {
    id: 'open-data-structures', subject: '数据结构', title: 'Open Data Structures',
    description: '阅读数组、链表、栈和队列等数据结构的实现与分析，并可参考代码示例。',
    provider: 'Open Data Structures', language: '英语', audience: '希望系统学习数据结构和代码实现的学习者',
    url: 'https://opendatastructures.org/', checkedAt: '2026-11-27'
  },
  {
    id: 'mdn-http', subject: '计算机网络', title: 'HTTP 概述',
    description: '了解浏览器与服务器如何通过 HTTP 请求和响应交换信息。',
    provider: 'MDN Web Docs', language: '简体中文', audience: '初次接触 Web 和网络通信的学习者',
    url: 'https://developer.mozilla.org/zh-CN/docs/Web/HTTP/Guides/Overview', checkedAt: '2026-11-27'
  },
  {
    id: 'ostep', subject: '操作系统', title: 'Operating Systems: Three Easy Pieces',
    description: '从虚拟化、并发和持久化三个角度认识操作系统的基本工作方式。',
    provider: '威斯康星大学麦迪逊分校作者', language: '英语', audience: '希望系统了解操作系统原理的学习者',
    url: 'https://pages.cs.wisc.edu/~remzi/OSTEP/', checkedAt: '2026-11-27'
  }
]
