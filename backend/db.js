const Database = require('better-sqlite3');
const db = new Database('secure_payment.db');

// --- Add source_account_id column to transactions if missing (AUTO-MIGRATION) ---
try {
  const columns = db.prepare("PRAGMA table_info(transactions)").all();
  if (!columns.some(col => col.name === "source_account_id")) {
    db.prepare("ALTER TABLE transactions ADD COLUMN source_account_id INTEGER").run();
    console.log("Added source_account_id column to transactions table.");
  }
} catch (e) {
  console.error("Error checking/adding source_account_id column:", e);
}

// --- Ensure bank_accounts table exists (NEW) ---
db.prepare(`
  CREATE TABLE IF NOT EXISTS bank_accounts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    bank_name TEXT NOT NULL,
    account_number_encrypted TEXT NOT NULL,
    type TEXT,
    balance_encrypted TEXT NOT NULL,
    logo_url TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )
`).run();

// --- Ensure transactions table exists (original + source_account_id) ---
db.prepare(`
  CREATE TABLE IF NOT EXISTS transactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    receiver TEXT NOT NULL,
    amount TEXT NOT NULL,
    encrypted_pin TEXT NOT NULL,
    source_account_id INTEGER,
    timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
  )
`).run();

// --- Ensure attempts table exists (original logic) ---
const info = db.prepare(`PRAGMA table_info(attempts)`).all();
const hasTypePrimaryKey = info.some(col => col.name === 'type' && col.pk === 1);

if (!hasTypePrimaryKey) {
  db.prepare(`DROP TABLE IF EXISTS attempts`).run();
  db.prepare(`
    CREATE TABLE IF NOT EXISTS attempts (
      type TEXT PRIMARY KEY,
      failed_attempts INTEGER NOT NULL DEFAULT 0,
      locked_until INTEGER
    )
  `).run();
}

// --- Store transaction (updated to include source_account_id) ---
function storeTransaction(receiver, amount, encryptedPin, source_account_id = null) {
  const stmt = db.prepare(`
    INSERT INTO transactions (receiver, amount, encrypted_pin, source_account_id)
    VALUES (?, ?, ?, ?)
  `);
  stmt.run(receiver, amount, encryptedPin, source_account_id);
}

// --- Get attempt data (original) ---
function getAttempt(type) {
  const row = db.prepare(`SELECT * FROM attempts WHERE type = ?`).get(type);
  if (!row) {
    db.prepare(`INSERT INTO attempts (type, failed_attempts, locked_until) VALUES (?, 0, NULL)`).run(type);
    return { failed_attempts: 0, locked_until: null };
  }
  return row;
}

// --- Increment attempt and lock if needed (original) ---
function incrementAttempt(type) {
  const attempt = getAttempt(type);
  const failed_attempts = attempt.failed_attempts + 1;
  const locked_until = failed_attempts >= 3 ? Date.now() + 10 * 60 * 1000 : null;

  db.prepare(`
    INSERT INTO attempts (type, failed_attempts, locked_until)
    VALUES (?, ?, ?)
    ON CONFLICT(type) DO UPDATE SET failed_attempts = excluded.failed_attempts, locked_until = excluded.locked_until
  `).run(type, failed_attempts, locked_until);
}

// --- Reset attempts on success (original) ---
function resetAttempts(type) {
  db.prepare(`UPDATE attempts SET failed_attempts = 0, locked_until = NULL WHERE type = ?`).run(type);
}

// === BANK ACCOUNT LOGIC (NEW) ===
function addAccount({ user_id, bank_name, account_number_encrypted, type, balance_encrypted, logo_url }) {
  db.prepare(`
    INSERT INTO bank_accounts (user_id, bank_name, account_number_encrypted, type, balance_encrypted, logo_url)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(user_id, bank_name, account_number_encrypted, type, balance_encrypted, logo_url);
}
function getAccountsForUser(user_id) {
  return db.prepare(`SELECT * FROM bank_accounts WHERE user_id = ?`).all(user_id);
}
function getAccountById(id) {
  return db.prepare(`SELECT * FROM bank_accounts WHERE id = ?`).get(id);
}
function updateAccountBalance(id, new_balance_encrypted) {
  db.prepare(`UPDATE bank_accounts SET balance_encrypted = ? WHERE id = ?`).run(new_balance_encrypted, id);
}

module.exports = {
  storeTransaction,
  getAttempt,
  incrementAttempt,
  resetAttempts,
  addAccount,
  getAccountsForUser,
  getAccountById,
  updateAccountBalance
};
