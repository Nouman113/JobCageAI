const mysql = require('mysql2/promise');
const config = require('./config');

let pool;

function getPool() {
  if (pool) return pool;
  const host = process.env.MYSQL_HOST || 'localhost';
  const port = process.env.MYSQL_PORT ? Number(process.env.MYSQL_PORT) : 3306;
  const user = process.env.MYSQL_USER || '';
  const password = process.env.MYSQL_PASSWORD || '';
  const database = process.env.MYSQL_DATABASE || '';
  if (!user || !database) {
    return null;
  }
  pool = mysql.createPool({
    host,
    port,
    user,
    password,
    database,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0
  });
  return pool;
}

async function query(sql, params) {
  const p = getPool();
  if (!p) {
    throw new Error('db_not_configured');
  }
  const [rows] = await p.execute(sql, params || []);
  return rows;
}

async function initSchema() {
  const p = getPool();
  if (!p) return;
  await p.execute(
    'CREATE TABLE IF NOT EXISTS users (' +
      'id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,' +
      'email VARCHAR(255) NOT NULL UNIQUE,' +
      'password_hash VARCHAR(255) NOT NULL,' +
      'name VARCHAR(255) NULL,' +
      'created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP' +
      ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;'
  );
}

module.exports = { getPool, query, initSchema };

