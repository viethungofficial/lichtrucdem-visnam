import crypto from 'node:crypto';
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getDatabase } from 'firebase-admin/database';

const MIN_AMOUNT = 10;
const MAX_AMOUNT = 10000;
const MAX_DAILY_AMOUNT = 50000;
const MAX_DAILY_COUNT = 10;
const COOLDOWN_MS = 30000;
const GAME_DATABASE_URL =
  'https://ky-thuat-02-default-rtdb.asia-southeast1.firebasedatabase.app';

export const config = {
  regions: ['sin1'],
  maxDuration: 15,
};

function serviceAccount(name) {
  const raw = process.env[name];
  if (!raw) throw new Error(`Thiếu biến môi trường ${name}.`);
  const decoded = raw.trim().startsWith('{')
    ? raw
    : Buffer.from(raw, 'base64').toString('utf8');
  const value = JSON.parse(decoded);
  if (value.private_key) value.private_key = value.private_key.replace(/\\n/g, '\n');
  return value;
}

function appByName(name, envName, options = {}) {
  return (
    getApps().find((app) => app.name === name) ||
    initializeApp(
      { credential: cert(serviceAccount(envName)), ...options },
      name
    )
  );
}

function safeEqual(left, right) {
  const a = Buffer.from(String(left || ''), 'utf8');
  const b = Buffer.from(String(right || ''), 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function vietnamDay(timestamp) {
  return new Date(timestamp + 7 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);
}

function cleanId(value) {
  const text = String(value || '').trim();
  return /^[a-zA-Z0-9_-]{2,80}$/.test(text) ? text : '';
}

function transferId(value) {
  const text = String(value || '').trim();
  return /^[a-zA-Z0-9_-]{16,100}$/.test(text) ? text : '';
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Chỉ hỗ trợ POST.' });
  }

  const origin = String(req.headers.origin || '');
  const host = String(req.headers.host || '');
  if (origin) {
    try {
      if (new URL(origin).host !== host)
        return res.status(403).json({ error: 'Nguồn yêu cầu không hợp lệ.' });
    } catch {
      return res.status(403).json({ error: 'Nguồn yêu cầu không hợp lệ.' });
    }
  }

  try {
    const senderId = cleanId(req.body?.senderId);
    const recipientId = cleanId(req.body?.recipientId);
    const requestId = transferId(req.body?.requestId);
    const password = String(req.body?.password || '');
    const amount = Number(req.body?.amount);
    if (!senderId || !recipientId || !requestId || !password)
      return res.status(400).json({ error: 'Thông tin chuyển coin chưa đầy đủ.' });
    if (senderId === recipientId)
      return res.status(400).json({ error: 'Không thể tự chuyển coin cho chính mình.' });
    if (!Number.isSafeInteger(amount) || amount < MIN_AMOUNT || amount > MAX_AMOUNT)
      return res.status(400).json({
        error: `Mỗi lần chỉ được chuyển từ ${MIN_AMOUNT} đến ${MAX_AMOUNT.toLocaleString('vi-VN')} coin.`,
      });

    const accountsApp = appByName(
      'viscoin-accounts-admin',
      'FIREBASE_ACCOUNTS_SERVICE_ACCOUNT_JSON'
    );
    const gameApp = appByName(
      'viscoin-game-admin',
      'FIREBASE_GAME_SERVICE_ACCOUNT_JSON',
      { databaseURL: GAME_DATABASE_URL }
    );
    const accountsDb = getFirestore(accountsApp);
    const [senderDoc, recipientDoc] = await Promise.all([
      accountsDb.collection('accounts').doc(senderId).get(),
      accountsDb.collection('accounts').doc(recipientId).get(),
    ]);
    if (!senderDoc.exists)
      return res.status(401).json({ error: 'Tài khoản gửi không tồn tại.' });
    if (!recipientDoc.exists)
      return res.status(400).json({ error: 'KTV nhận không tồn tại.' });
    const senderAccount = senderDoc.data() || {};
    const recipientAccount = recipientDoc.data() || {};
    if (!safeEqual(password, senderAccount.password))
      return res.status(401).json({ error: 'Mật khẩu xác nhận không đúng.' });
    if (senderAccount.locked === true || senderAccount.disabled === true)
      return res.status(403).json({ error: 'Tài khoản gửi đang bị khóa.' });
    if (recipientAccount.locked === true || recipientAccount.disabled === true)
      return res.status(400).json({ error: 'Tài khoản nhận đang bị khóa.' });

    const now = Date.now();
    const day = vietnamDay(now);
    const rootRef = getDatabase(gameApp).ref('coinSystem');
    let resultPayload = null;
    let failure = '';
    const transaction = await rootRef.transaction((system) => {
      // The Admin RTDB client invokes a transaction once with an empty local
      // cache. Returning null unchanged lets Firebase retry with server data;
      // treating that first pass as a missing wallet aborts every transfer.
      if (system == null) return null;
      system.wallets ||= {};
      system.transfers ||= {};
      system.transferRates ||= {};
      system.transactions ||= {};

      const existing = system.transfers[requestId];
      if (existing) {
        if (
          existing.senderId !== senderId ||
          existing.recipientId !== recipientId ||
          Number(existing.amount) !== amount
        ) {
          failure = 'Mã giao dịch đã được sử dụng cho yêu cầu khác.';
          return;
        }
        resultPayload = { ...existing, duplicate: true };
        return system;
      }

      const senderWallet = system.wallets[senderId];
      const recipientWallet = system.wallets[recipientId];
      if (!senderWallet || !recipientWallet) {
        failure = 'Ví người gửi hoặc người nhận chưa được khởi tạo.';
        return;
      }
      if (senderWallet.unlimited === true) {
        failure = 'Ví không giới hạn không được phép chuyển coin.';
        return;
      }
      const senderBalance = Math.max(0, Number(senderWallet.balance) || 0);
      if (senderBalance < amount) {
        failure = 'Số dư không đủ để thực hiện giao dịch.';
        return;
      }

      const previousRate = system.transferRates[senderId] || {};
      const rate = previousRate.day === day
        ? { ...previousRate }
        : { day, count: 0, total: 0, lastAt: 0 };
      if (Number(rate.lastAt || 0) + COOLDOWN_MS > now) {
        failure = 'Vui lòng chờ 30 giây giữa hai lần chuyển coin.';
        return;
      }
      if (Number(rate.count || 0) >= MAX_DAILY_COUNT) {
        failure = `Bạn đã đạt giới hạn ${MAX_DAILY_COUNT} giao dịch trong ngày.`;
        return;
      }
      if (Number(rate.total || 0) + amount > MAX_DAILY_AMOUNT) {
        failure = `Tổng số coin chuyển trong ngày không được vượt ${MAX_DAILY_AMOUNT.toLocaleString('vi-VN')}.`;
        return;
      }

      const senderAfter = senderBalance - amount;
      const recipientAfter = Math.max(0, Number(recipientWallet.balance) || 0) + amount;
      senderWallet.balance = senderAfter;
      senderWallet.updatedAt = now;
      recipientWallet.balance = recipientAfter;
      recipientWallet.updatedAt = now;
      rate.count = Number(rate.count || 0) + 1;
      rate.total = Number(rate.total || 0) + amount;
      rate.lastAt = now;
      system.transferRates[senderId] = rate;

      const transfer = {
        id: requestId,
        senderId,
        senderName: String(senderAccount.name || senderId).slice(0, 80),
        recipientId,
        recipientName: String(recipientAccount.name || recipientId).slice(0, 80),
        amount,
        senderBalanceAfter: senderAfter,
        recipientBalanceAfter: recipientAfter,
        status: 'completed',
        createdAt: now,
      };
      system.transfers[requestId] = transfer;
      system.transactions[`transfer_out_${requestId}`] = {
        id: `transfer_out_${requestId}`,
        accountId: senderId,
        name: transfer.senderName,
        counterpartyId: recipientId,
        counterpartyName: transfer.recipientName,
        transferId: requestId,
        type: 'transfer_out',
        delta: -amount,
        balanceAfter: senderAfter,
        createdAt: now,
      };
      system.transactions[`transfer_in_${requestId}`] = {
        id: `transfer_in_${requestId}`,
        accountId: recipientId,
        name: transfer.recipientName,
        counterpartyId: senderId,
        counterpartyName: transfer.senderName,
        transferId: requestId,
        type: 'transfer_in',
        delta: amount,
        balanceAfter: recipientAfter,
        createdAt: now,
      };
      resultPayload = transfer;
      return system;
    }, undefined, false);

    if (!transaction.committed || failure)
      return res.status(409).json({ error: failure || 'Không thể hoàn tất giao dịch.' });
    return res.status(200).json({
      ok: true,
      transferId: resultPayload.id,
      duplicate: resultPayload.duplicate === true,
      senderBalance: resultPayload.senderBalanceAfter,
      recipientBalance: resultPayload.recipientBalanceAfter,
    });
  } catch (error) {
    console.error('VisCoin transfer failed:', error);
    const configurationError = String(error?.message || '').includes('biến môi trường');
    return res.status(configurationError ? 503 : 500).json({
      error: configurationError
        ? 'Máy chủ chuyển coin chưa được cấu hình.'
        : 'Máy chủ không thể xử lý giao dịch lúc này.',
    });
  }
}
