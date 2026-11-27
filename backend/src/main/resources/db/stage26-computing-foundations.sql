-- 独立编写的入门目录；仅增加节点，不修改现有节点、学习记录或图谱边。
-- 如果名称已被其他学科或其他父路径占用，则跳过该节点，避免名称解析歧义。
-- 迁移应由部署工具串行执行。中断后可重跑，唯一索引防止重复。
SET NAMES utf8mb4;

INSERT IGNORE INTO knowledge_point (subject, name, parent_id, sort_order)
SELECT candidate.subject, candidate.name, 0, candidate.sort_order
FROM (
  SELECT '数据结构' AS subject, '数据结构' AS name, 10 AS sort_order
  UNION ALL SELECT '计算机网络', '计算机网络', 20
  UNION ALL SELECT '操作系统', '操作系统', 30
) AS candidate
WHERE NOT EXISTS (
  SELECT 1 FROM knowledge_point existing
  WHERE existing.name = candidate.name
    AND (existing.subject <> candidate.subject OR existing.parent_id <> 0)
);

INSERT IGNORE INTO knowledge_point (subject, name, parent_id, sort_order)
SELECT root.subject, candidate.name, root.id, candidate.sort_order
FROM knowledge_point root
JOIN (
  SELECT '数据结构' AS subject, '数组与顺序存储' AS name, 10 AS sort_order
  UNION ALL SELECT '数据结构', '链表与节点', 20
  UNION ALL SELECT '数据结构', '栈与后进先出', 30
  UNION ALL SELECT '数据结构', '队列与先进先出', 40
  UNION ALL SELECT '计算机网络', 'IP地址与寻址', 10
  UNION ALL SELECT '计算机网络', '传输层端口', 20
  UNION ALL SELECT '计算机网络', 'HTTP请求与响应', 30
  UNION ALL SELECT '计算机网络', '域名解析与DNS', 40
  UNION ALL SELECT '操作系统', '进程及其生命周期', 10
  UNION ALL SELECT '操作系统', '线程与并发基础', 20
  UNION ALL SELECT '操作系统', '内存与虚拟地址', 30
  UNION ALL SELECT '操作系统', '文件与目录管理', 40
) AS candidate ON candidate.subject = root.subject
WHERE root.parent_id = 0 AND root.name = candidate.subject
  AND NOT EXISTS (SELECT 1 FROM knowledge_point duplicate_root WHERE duplicate_root.name = root.name AND duplicate_root.id <> root.id)
  AND NOT EXISTS (
    SELECT 1 FROM knowledge_point existing
    WHERE existing.name = candidate.name
      AND (existing.subject <> candidate.subject OR existing.parent_id <> root.id)
  );
