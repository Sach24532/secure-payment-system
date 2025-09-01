const express = require('express');
const cors = require('cors');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const bcrypt = require('bcrypt');
require('dotenv').config();
const db = require('./db');

const app = express();
app.use(cors());
app.use(express.json());

app.use((req, res, next) => {
  res.setHeader("Content-Security-Policy", "default-src 'self'");
  next();
});

const VALID_PIN_HASH = '$2b$12$W1YgF4TajBUCFSiyK3FWX.hDpf.YqCp5eJ886OCYSP6xHkTzVuJDe';
const privateKey = fs.readFileSync(path.join(__dirname, 'private.pem'), 'utf8');

let latestHashedOTP = '';
let latestOTPExpiry = 0;

function generateOTP() {
  return Math.floor(100000 + Math.random() * 900000).toString();
}
function decryptRSA(base64Encrypted) {
  const buffer = Buffer.from(base64Encrypted, 'base64');
  return crypto.privateDecrypt(
    {
      key: privateKey,
      padding: crypto.constants.RSA_PKCS1_OAEP_PADDING,
      oaepHash: 'sha256',
    },
    buffer
  ).toString('utf8');
}
function decryptAES(cipherText, keyHex, ivHex) {
  if (!cipherText || !keyHex || !ivHex) {
    throw new Error("Missing input for AES decryption");
  }
  const key = Buffer.from(keyHex, 'hex');
  const iv = Buffer.from(ivHex, 'hex');
  const decipher = crypto.createDecipheriv('aes-256-cbc', key, iv);
  let decrypted = decipher.update(cipherText, 'base64', 'utf8');
  decrypted += decipher.final('utf8');
  return decrypted;
}

const DB_MASTER_KEY = (process.env.DB_MASTER_KEY || 'supersecretkey1234567890123456').padEnd(32, '0').slice(0, 32);

function encryptWithMasterKey(text) {
  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv('aes-256-cbc', Buffer.from(DB_MASTER_KEY), iv);
  let encrypted = cipher.update(text, 'utf8', 'base64');
  encrypted += cipher.final('base64');
  return iv.toString('base64') + ':' + encrypted;
}
function decryptWithMasterKey(encrypted) {
  const [ivStr, data] = encrypted.split(':');
  const iv = Buffer.from(ivStr, 'base64');
  const decipher = crypto.createDecipheriv('aes-256-cbc', Buffer.from(DB_MASTER_KEY), iv);
  let decrypted = decipher.update(data, 'base64', 'utf8');
  decrypted += decipher.final('utf8');
  return decrypted;
}

// --- Insert SBI & HDFC accounts only if not already present ---
function ensureDemoAccounts() {
  const accounts = db.getAccountsForUser(42);
  if (accounts.length === 0) {
    db.addAccount({
      user_id: 42,
      bank_name: 'SBI',
      account_number_encrypted: encryptWithMasterKey('1234567890097'),
      type: 'Savings',
      balance_encrypted: encryptWithMasterKey('20000'),
      logo_url: ''
    });
    db.addAccount({
      user_id: 42,
      bank_name: 'HDFC',
      account_number_encrypted: encryptWithMasterKey('9876543210123'),
      type: 'Savings',
      balance_encrypted: encryptWithMasterKey('15000'),
      logo_url: ''
    });
    console.log('Demo accounts SBI and HDFC inserted.');
  }
}
ensureDemoAccounts();

app.get('/api/get-public-key', (req, res) => {
  try {
    const publicKey = fs.readFileSync(path.join(__dirname, 'public.pem'), 'utf8');
    res.json({ success: true, publicKey });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Public key not found' });
  }
});

app.post('/api/verify-pin', (req, res) => {
  try {
    const attempt = db.getAttempt('pin');
    if (attempt.locked_until && Date.now() < attempt.locked_until) {
      return res.status(403).json({ success: false, message: 'Too many attempts. Try later.', locked: true });
    }
    const { encryptedPin, encryptedAESKey, encryptedIV } = req.body;
    const aesKeyHex = decryptRSA(encryptedAESKey);
    const ivHex = decryptRSA(encryptedIV);
    const pin = decryptAES(encryptedPin, aesKeyHex, ivHex);

    if (bcrypt.compareSync(pin, VALID_PIN_HASH)) {
      const otp = generateOTP();
      console.log('Generated OTP (mock SMS):', otp);
      latestHashedOTP = bcrypt.hashSync(otp, 10);
      latestOTPExpiry = Date.now() + 5 * 60 * 1000;
      db.resetAttempts('pin');
      res.json({ success: true });
    } else {
      db.incrementAttempt('pin');
      res.json({ success: false, message: 'Invalid PIN' });
    }
  } catch (err) {
    console.error('PIN Decryption error:', err);
    res.status(500).json({ success: false, message: 'PIN decryption failed' });
  }
});

app.post('/api/verify-otp', (req, res) => {
  try {
    const attempt = db.getAttempt('otp');
    if (attempt.locked_until && Date.now() < attempt.locked_until) {
      return res.status(403).json({ success: false, message: 'Too many OTP attempts. Try later.', locked: true });
    }
    const { encryptedOtp, encryptedAESKey, encryptedIV } = req.body;
    const aesKeyHex = decryptRSA(encryptedAESKey);
    const ivHex = decryptRSA(encryptedIV);
    const otp = decryptAES(encryptedOtp, aesKeyHex, ivHex);

    const currentTime = Date.now();
    if (currentTime > latestOTPExpiry) {
      return res.json({ success: false, message: 'OTP expired' });
    }
    bcrypt.compare(otp, latestHashedOTP, (err, result) => {
      if (err) return res.status(500).json({ success: false, message: 'Server error' });
      if (result) {
        latestHashedOTP = '';
        db.resetAttempts('otp');
        res.json({ success: true });
      } else {
        db.incrementAttempt('otp');
        res.json({ success: false, message: 'Invalid OTP' });
      }
    });
  } catch (err) {
    console.error('OTP Decryption error:', err);
    res.status(500).json({ success: false, message: 'OTP decryption failed' });
  }
});

app.post('/api/send-money', (req, res) => {
  try {
    const { encryptedReceiver, encryptedAmount, encryptedPin, encryptedAESKey, encryptedIV, sourceAccountId } = req.body;

    // --- Decrypt everything ---
    const aesKeyHex = decryptRSA(encryptedAESKey);
    const ivHex = decryptRSA(encryptedIV);

    const receiver = decryptAES(encryptedReceiver, aesKeyHex, ivHex);
    const amount = decryptAES(encryptedAmount, aesKeyHex, ivHex);
    const pin = decryptAES(encryptedPin, aesKeyHex, ivHex);

    // --- If sourceAccountId is present, deduct from that account ---
    if (sourceAccountId) {
      const account = db.getAccountById(sourceAccountId);
      if (!account) return res.status(400).json({ success: false, message: 'Invalid account' });

      // Decrypt balance
      const balance = parseFloat(decryptWithMasterKey(account.balance_encrypted));
      if (parseFloat(amount) > balance) {
        return res.status(400).json({ success: false, message: 'Insufficient balance' });
      }

      // PIN check
      if (bcrypt.compareSync(pin, VALID_PIN_HASH)) {
        const newBalance = balance - parseFloat(amount);
        db.updateAccountBalance(sourceAccountId, encryptWithMasterKey(newBalance.toString()));
        db.storeTransaction(encryptedReceiver, encryptedAmount, encryptedPin, sourceAccountId);
        res.json({ success: true, message: 'Transaction successful' });
      } else {
        res.status(403).json({ success: false, message: 'Invalid PIN' });
      }
      return;
    }

    // --- Fallback: no account selected (should not happen) ---
    if (bcrypt.compareSync(pin, VALID_PIN_HASH)) {
      db.storeTransaction(encryptedReceiver, encryptedAmount, encryptedPin, null);
      res.json({ success: true, message: 'Transaction successful' });
    } else {
      res.status(403).json({ success: false, message: 'Invalid PIN' });
    }
  } catch (err) {
    console.error('Transaction error:', err);
    res.status(500).json({ success: false, message: 'Transaction failed' });
  }
})

app.get('/api/accounts', (req, res) => {
  const user_id = 42;
  const accounts = db.getAccountsForUser(user_id).map(acc => ({
    id: acc.id,
    bank_name: acc.bank_name,
    account_number: decryptWithMasterKey(acc.account_number_encrypted).replace(/.(?=.{4})/g, 'X'),
    type: acc.type,
    balance: decryptWithMasterKey(acc.balance_encrypted),
    logo_url: acc.logo_url
  }));
  res.json({ success: true, accounts });
});

app.post('/api/accounts', (req, res) => {
  const { bank_name, account_number, type, balance, logo_url } = req.body;
  const user_id = 42;
  const account_number_encrypted = encryptWithMasterKey(account_number);
  const balance_encrypted = encryptWithMasterKey(balance.toString());
  db.addAccount({ user_id, bank_name, account_number_encrypted, type, balance_encrypted, logo_url });
  res.json({ success: true });
});

app.use((err, req, res, next) => {
  console.error('Internal Error:', err);
  res.status(500).json({ success: false, message: 'Something went wrong' });
});
app.listen(5000, () => {
  console.log('Server running on http://localhost:5000');
});
