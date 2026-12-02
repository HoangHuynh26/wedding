const path = require('node:path');
const { emitKeypressEvents } = require('node:readline');
try {
  require('../server/node_modules/dotenv').config({ path: path.resolve(__dirname, '../server/.env') });
  require('../server/node_modules/dotenv').config({ path: path.resolve(__dirname, '../.env') });
} catch {
  // Rely on existing process.env if dotenv is not present in server/node_modules
}
const { getPool } = require('../netlify/lib/db');
const { hashAdminPin } = require('../netlify/lib/adminAuth');

function readPin(label) {
  const stdin = process.stdin;
  if (!stdin.isTTY) throw new Error('Hãy chạy lệnh trong terminal để nhập PIN.');

  emitKeypressEvents(stdin);
  stdin.setRawMode(true);
  stdin.resume();
  process.stdout.write(label);
  let value = '';

  return new Promise((resolve, reject) => {
    function onKeypress(character, key = {}) {
      if (key.name === 'return' || key.name === 'enter' || (key.ctrl && key.name === 'c')) {
        stdin.off('keypress', onKeypress);
        stdin.setRawMode(false);
        stdin.pause();
        process.stdout.write('\n');
        if (key.name === 'c') reject(new Error('Đã hủy đổi PIN.'));
        else resolve(value);
      } else if (key.name === 'backspace') {
        value = value.slice(0, -1);
      } else if (/^[0-9]+$/.test(character ?? '')) {
        value += character;
      }
    }
    stdin.on('keypress', onKeypress);
  });
}

async function main() {
  const pin = await readPin('Nhập PIN mới (4–32 chữ số) ');
  if (!/^[0-9]{4,32}$/.test(pin)) throw new Error('PIN phải có từ 4 đến 32 chữ số.');
  if (pin !== await readPin('Nhập lại PIN mới ')) throw new Error('Hai mã PIN chưa khớp.');

  const hash = await hashAdminPin(pin);
  const pool = getPool();
  const connection = await pool.connect();
  try {
    await connection.query('BEGIN');
    const changed = await connection.query(
      "UPDATE wedding_admin_accounts SET pin_hash = $1 WHERE id = 'admin'",
      [hash]
    );
    if (!changed.rowCount) throw new Error('Chạy file SQL khởi tạo trước khi đổi PIN.');
    await connection.query("DELETE FROM wedding_admin_sessions WHERE account_id = 'admin'");
    await connection.query('DELETE FROM wedding_admin_login_attempts');
    await connection.query('COMMIT');
  } catch (error) {
    await connection.query('ROLLBACK');
    throw error;
  } finally {
    connection.release();
    await pool.end();
  }
  console.log('Đã đổi PIN và kết thúc các phiên Admin đang hoạt động.');
}

main().catch((error) => {
  console.error(error.code ? `Không thể đổi PIN (${error.code}).` : error.message);
  process.exitCode = 1;
});
