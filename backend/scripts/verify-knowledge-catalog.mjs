// 仅对随机命名的本机临时数据库执行目录迁移；不连接业务数据库。
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const backend = path.join(root, 'backend');
const config = {};
const envPath = path.join(backend, '.env');
if (existsSync(envPath)) {
  for (const line of readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=(.*)$/);
    if (match) config[match[1]] = match[2].trim().replace(/^(['"])(.*)\1$/, '$2');
  }
}
const setting = (name, fallback) => process.env[name] ?? config[name] ?? fallback;
const db = new URL(setting('SPRING_DATASOURCE_URL', 'jdbc:mysql://localhost:3306/ai_tutor')
  .replace(/^jdbc:/, '').replace(/^mysql:/, 'http:'));
assert(['localhost', '127.0.0.1'].includes(db.hostname), '仅允许本机 MySQL。');
const port = db.port || '3306';
const username = setting('SPRING_DATASOURCE_USERNAME', 'root');
const password = setting('SPRING_DATASOURCE_PASSWORD', '');
const mysql = process.env.MYSQL_BIN || 'mysql';
const schema = `ai_tutor_catalog_verify_${Date.now()}_${randomBytes(4).toString('hex')}`;
assert(/^ai_tutor_catalog_verify_[0-9]+_[a-f0-9]{8}$/.test(schema));
const collisionSchema = `${schema}_c`;
function sql(statement, database = true, selectedSchema = schema) {
  const result = spawnSync(mysql, ['--protocol=TCP', '--host=127.0.0.1', `--port=${port}`,
    `--user=${username}`, '--default-character-set=utf8mb4', '--batch', '--skip-column-names',
    ...(database ? [selectedSchema] : [])], { input: statement, encoding: 'utf8',
    env: { ...process.env, MYSQL_PWD: password }, windowsHide: true, timeout: 30000 });
  assert(!result.error, `MySQL 客户端无法运行：${result.error?.code}`);
  assert.equal(result.status, 0, `临时库 SQL 执行失败：${result.stderr}`);
  return result.stdout.trim();
}

let created = false;
let collisionCreated = false;
try {
  sql(`CREATE DATABASE ${schema} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`, false);
  created = true;
  sql(readFileSync(path.join(backend, 'src/main/resources/db/stage6-teaching.sql'), 'utf8'));
  sql("INSERT INTO learning_record(user_id,knowledge_point_id,learning_status,mastery_level,study_time) SELECT 42,id,'learning',63,99 FROM knowledge_point WHERE subject='Java' AND name='HashMap'");
  sql("INSERT INTO knowledge_point(subject,name,parent_id,sort_order) VALUES ('数据结构','数据结构',0,877)");
  const before = sql("SELECT id,subject,name,parent_id,sort_order FROM knowledge_point ORDER BY id");
  const learning = sql("SELECT user_id,knowledge_point_id,learning_status,mastery_level,study_time FROM learning_record ORDER BY id");
  const migration = readFileSync(path.join(backend, 'src/main/resources/db/stage26-computing-foundations.sql'), 'utf8');
  sql(migration);
  assert.equal(sql("SELECT COUNT(*) FROM knowledge_point WHERE subject IN ('数据结构','计算机网络','操作系统')"), '15', '应包含 3 个根节点和 12 个入门节点');
  assert.equal(sql("SELECT COUNT(*) FROM knowledge_point c JOIN knowledge_point p ON c.parent_id=p.id AND c.subject=p.subject WHERE p.parent_id=0 AND p.subject IN ('数据结构','计算机网络','操作系统')"), '12', '各知识点应属于同学科的根节点');
  const after = sql("SELECT id,subject,name,parent_id,sort_order FROM knowledge_point ORDER BY id");
  const afterRows = after.split(/\r?\n/);
  for (const row of before.split(/\r?\n/)) assert(afterRows.includes(row), '已有节点 ID、名称、排序均应保持不变');
  assert.equal(sql("SELECT user_id,knowledge_point_id,learning_status,mastery_level,study_time FROM learning_record ORDER BY id"), learning, '已有学习记录不应改变');
  sql(migration);
  assert.equal(sql("SELECT id,subject,name,parent_id,sort_order FROM knowledge_point ORDER BY id"), after, '重复执行不应产生新节点或修改已有节点');
  console.log('PASS 保留已有节点和学习记录、三学科层级、重复执行');

  sql(`CREATE DATABASE ${collisionSchema} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`, false);
  collisionCreated = true;
  sql(readFileSync(path.join(backend, 'src/main/resources/db/stage6-teaching.sql'), 'utf8'), true, collisionSchema);
  sql("INSERT INTO knowledge_point(subject,name,parent_id,sort_order) VALUES ('其他学科','HTTP请求与响应',0,99), ('其他学科','操作系统',0,100)", true, collisionSchema);
  const collisionBefore = sql("SELECT id,subject,name,parent_id,sort_order FROM knowledge_point ORDER BY id", true, collisionSchema);
  sql(migration, true, collisionSchema);
  assert.equal(sql("SELECT COUNT(*) FROM knowledge_point WHERE subject='计算机网络' AND name='HTTP请求与响应'", true, collisionSchema), '0', '跨学科同名知识点不得自动添加');
  assert.equal(sql("SELECT COUNT(*) FROM knowledge_point WHERE subject='操作系统'", true, collisionSchema), '0', '有歧义的根节点不得自动创建');
  assert.equal(sql("SELECT COUNT(*) FROM knowledge_point WHERE subject='数据结构'", true, collisionSchema), '5', '无冲突的学科仍应完整添加');
  const collisionAfter = sql("SELECT id,subject,name,parent_id,sort_order FROM knowledge_point ORDER BY id", true, collisionSchema).split(/\r?\n/);
  for (const row of collisionBefore.split(/\r?\n/)) assert(collisionAfter.includes(row), '冲突场景不得修改已有节点');
  console.log('PASS 同名冲突时保留原节点并跳过有歧义的新增节点');
} finally {
  if (collisionCreated) {
    assert(/^ai_tutor_catalog_verify_[0-9]+_[a-f0-9]{8}_c$/.test(collisionSchema));
    sql(`DROP DATABASE ${collisionSchema}`, false);
  }
  if (created) {
    assert(/^ai_tutor_catalog_verify_[0-9]+_[a-f0-9]{8}$/.test(schema));
    sql(`DROP DATABASE ${schema}`, false);
    console.log('隔离测试库已清理');
  }
}
