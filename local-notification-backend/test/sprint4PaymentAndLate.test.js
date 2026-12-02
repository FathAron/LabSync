const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

const {
  parseJakartaSessionStartMs,
  evaluatePunctuality,
  processAttendanceForFine,
  handleApprovedLeaveExemption,
} = require('../lateDetectionEngine');
const {
  generateMidtransOrderId,
  verifyMidtransSignature,
  mapMidtransStatus,
  applyTransactionUpdateIdempotent,
  createPaymentHttpServer,
} = require('../paymentServer');

test('generateMidtransOrderId stays within Midtrans 50-char limit even for long Firestore invoiceIds', () => {
  const longInvoiceId = 'Cw4PVUJk0UPy0GgQa9Ih_1lzrUS1AAbOaf1U9AJF83Z0oIjX2_extra_suffix';
  const orderA = generateMidtransOrderId(longInvoiceId);
  const orderB = generateMidtransOrderId(longInvoiceId);

  assert.ok(orderA.startsWith('LS-'));
  assert.ok(orderA.length <= 50, `Expected <= 50 chars, got ${orderA.length}`);
  assert.ok(orderB.length <= 50, `Expected <= 50 chars, got ${orderB.length}`);
  assert.notEqual(orderA, orderB);
});

test('parseJakartaSessionStartMs converts Asia/Jakarta (+07:00) to UTC epoch accurately', () => {
  const ms = parseJakartaSessionStartMs('2026-11-30', '08:00');
  assert.equal(new Date(ms).toISOString(), '2026-11-30T01:00:00.000Z');
});

test('evaluatePunctuality treats attendance exactly at grace period boundary as ON_TIME', () => {
  const res = evaluatePunctuality({
    sessionDate: '2026-11-30',
    sessionStartTime: '08:00',
    gracePeriodMinutes: 15,
    // 08:15:00 WIB = 01:15:00 UTC
    attendanceTimestampIso: '2026-11-30T01:15:00.000Z',
    hasApprovedLeave: false,
  });

  assert.equal(res.attendanceStatus, 'ON_TIME');
  assert.equal(res.lateMinutes, 0);
  assert.equal(res.shouldFine, false);
});

test('evaluatePunctuality treats attendance 1 second past grace period as LATE and fines', () => {
  const res = evaluatePunctuality({
    sessionDate: '2026-11-30',
    sessionStartTime: '08:00',
    gracePeriodMinutes: 15,
    // 08:15:01 WIB = 01:15:01 UTC
    attendanceTimestampIso: '2026-11-30T01:15:01.000Z',
    hasApprovedLeave: false,
  });

  assert.equal(res.attendanceStatus, 'LATE');
  assert.equal(res.lateMinutes, 1);
  assert.equal(res.shouldFine, true);
});

test('evaluatePunctuality excuses student with APPROVED leave', () => {
  const res = evaluatePunctuality({
    sessionDate: '2026-11-30',
    sessionStartTime: '08:00',
    gracePeriodMinutes: 15,
    attendanceTimestampIso: '2026-11-30T02:00:00.000Z',
    hasApprovedLeave: true,
  });

  assert.equal(res.attendanceStatus, 'EXCUSED');
  assert.equal(res.lateMinutes, 0);
  assert.equal(res.shouldFine, false);
});

test('verifyMidtransSignature validates SHA-512 signature strictly', () => {
  const serverKey = 'SB-Mid-server-TESTKEY';
  const orderId = 'LABSYNC-sess1_user1-1764000000';
  const statusCode = '200';
  const grossAmount = '10000.00';

  const validSig = crypto
    .createHash('sha512')
    .update(`${orderId}${statusCode}${grossAmount}${serverKey}`)
    .digest('hex');

  assert.equal(
    verifyMidtransSignature({
      orderId,
      statusCode,
      grossAmount,
      serverKey,
      signatureKey: validSig,
    }),
    true
  );

  assert.equal(
    verifyMidtransSignature({
      orderId,
      statusCode,
      grossAmount,
      serverKey,
      signatureKey: `${validSig.slice(0, -1)}0`,
    }),
    false
  );
});

test('mapMidtransStatus maps Midtrans statuses accurately', () => {
  assert.deepEqual(mapMidtransStatus('settlement', 'accept'), {
    paymentStatus: 'success',
    invoiceStatus: 'PAID',
  });
  assert.deepEqual(mapMidtransStatus('capture', 'accept'), {
    paymentStatus: 'success',
    invoiceStatus: 'PAID',
  });
  assert.deepEqual(mapMidtransStatus('pending', ''), {
    paymentStatus: 'pending',
    invoiceStatus: 'PENDING',
  });
  assert.deepEqual(mapMidtransStatus('expire', ''), {
    paymentStatus: 'failed',
    invoiceStatus: 'FAILED',
  });
});

const createMockFirestore = (initialCollections = {}) => {
  const store = new Map();
  for (const [colName, docs] of Object.entries(initialCollections)) {
    const colMap = new Map();
    for (const [id, data] of Object.entries(docs)) {
      colMap.set(id, { ...data });
    }
    store.set(colName, colMap);
  }

  const getCol = (name) => {
    if (!store.has(name)) store.set(name, new Map());
    return store.get(name);
  };

  const makeSnap = (id, data) => ({
    id,
    exists: data !== undefined,
    data: () => (data ? { ...data } : undefined),
    get: (field) => (data ? data[field] : undefined),
  });

  const makeDocRef = (colName, docId) => ({
    _col: colName,
    _id: docId,
    async get() {
      return makeSnap(docId, getCol(colName).get(docId));
    },
    async set(data) {
      getCol(colName).set(docId, { ...data });
    },
    async update(patch) {
      const existing = getCol(colName).get(docId) || {};
      getCol(colName).set(docId, { ...existing, ...patch });
    },
  });

  const makeQuery = (colName, filters = [], limitCount = null) => ({
    _col: colName,
    _filters: filters,
    _limit: limitCount,
    where(field, op, value) {
      return makeQuery(colName, [...filters, { field, op, value }], limitCount);
    },
    limit(n) {
      return makeQuery(colName, filters, n);
    },
    async get() {
      let docs = [];
      for (const [id, data] of getCol(colName).entries()) {
        const match = filters.every((f) => f.op === '==' && data[f.field] === f.value);
        if (match) docs.push(makeSnap(id, data));
      }
      if (typeof limitCount === 'number') docs = docs.slice(0, limitCount);
      return { empty: docs.length === 0, docs };
    },
  });

  return {
    _store: store,
    collection(name) {
      return {
        doc: (id) => makeDocRef(name, id),
        where: (field, op, value) => makeQuery(name, [{ field, op, value }]),
      };
    },
    async runTransaction(fn) {
      const tx = {
        get: (refOrQuery) => refOrQuery.get(),
        set: (ref, data) => ref.set(data),
        update: (ref, patch) => ref.update(patch),
      };
      return fn(tx);
    },
  };
};

test('processAttendanceForFine creates at most 1 fineInvoice and is idempotent on re-run', async () => {
  const db = createMockFirestore({
    sessions: {
      sess1: {
        date: '2026-11-30',
        startTime: '08:00',
        gracePeriodMinutes: 15,
        fineAmount: 15000,
        courseCode: 'PPK',
        courseName: 'Praktikum PPK',
        laboratoryId: 'lab1',
      },
    },
    laboratories: {
      lab1: { name: 'Lab C1', gracePeriodMinutes: 15, fineAmount: 10000 },
    },
    attendance: {
      sess1_stu1: {
        sessionId: 'sess1',
        studentId: 'stu1',
        studentName: 'Budi',
        studentNim: '2406012210001',
        timestamp: '2026-11-30T01:20:00.000Z', // 08:20 WIB (late 5 mins)
      },
    },
  });

  const first = await processAttendanceForFine({
    db,
    attendanceId: 'sess1_stu1',
    attendanceData: db._store.get('attendance').get('sess1_stu1'),
  });
  assert.equal(first.action, 'FINE_CREATED');
  assert.equal(db._store.get('fineInvoices').size, 1);
  assert.equal(db._store.get('fineInvoices').get('sess1_stu1').amount, 15000);

  const second = await processAttendanceForFine({
    db,
    attendanceId: 'sess1_stu1',
    attendanceData: db._store.get('attendance').get('sess1_stu1'),
  });
  assert.equal(second.action, 'ALREADY_EXISTS');
  assert.equal(db._store.get('fineInvoices').size, 1);
});

test('handleApprovedLeaveExemption waives unpaid invoice and sets EXCUSED without touching PAID', async () => {
  const db = createMockFirestore({
    fineInvoices: {
      sess1_stu1: { id: 'sess1_stu1', status: 'UNPAID', amount: 10000 },
      sess2_stu1: { id: 'sess2_stu1', status: 'PAID', amount: 10000 },
    },
    attendance: {
      sess1_stu1: { sessionId: 'sess1', studentId: 'stu1', status: 'Hadir', attendanceStatus: 'LATE' },
    },
  });

  await handleApprovedLeaveExemption({ db, leaveData: { sessionId: 'sess1', studentId: 'stu1' } });
  assert.equal(db._store.get('fineInvoices').get('sess1_stu1').status, 'WAIVED');
  assert.equal(db._store.get('attendance').get('sess1_stu1').status, 'EXCUSED');
  assert.equal(db._store.get('attendance').get('sess1_stu1').attendanceStatus, 'EXCUSED');

  await handleApprovedLeaveExemption({ db, leaveData: { sessionId: 'sess2', studentId: 'stu1' } });
  assert.equal(db._store.get('fineInvoices').get('sess2_stu1').status, 'PAID');

  await handleApprovedLeaveExemption({
    db,
    leaveData: {
      sessionId: 'sess3',
      studentId: 'stu2',
      studentName: 'Budi Santoso',
      className: 'TI-A',
      sessionTitle: 'Modul 3',
      sessionDate: '2026-04-10',
    },
  });
  assert.equal(db._store.get('attendance').get('sess3_stu2').status, 'EXCUSED');
  assert.equal(db._store.get('attendance').get('sess3_stu2').attendanceStatus, 'EXCUSED');
  assert.equal(db._store.get('attendance').get('sess3_stu2').studentName, 'Budi Santoso');
});

test('applyTransactionUpdateIdempotent updates status once, prevents duplicate notifications, and guards stale orders', async () => {
  const db = createMockFirestore({
    fineInvoices: {
      sess1_stu1: {
        id: 'sess1_stu1',
        status: 'PENDING',
        latestOrderId: 'ORD-NEW',
        sessionTitle: 'Modul 1',
      },
    },
    paymentTransactions: {
      'ORD-OLD': {
        orderId: 'ORD-OLD',
        invoiceId: 'sess1_stu1',
        studentId: 'stu1',
        amount: 10000,
        status: 'pending',
      },
      'ORD-NEW': {
        orderId: 'ORD-NEW',
        invoiceId: 'sess1_stu1',
        studentId: 'stu1',
        amount: 10000,
        status: 'pending',
      },
    },
  });

  const dispatched = [];
  const dispatchNotification = async (payload) => dispatched.push(payload);
  const getTokensForStudent = async () => ['ExponentPushToken[test]'];

  await applyTransactionUpdateIdempotent({
    db,
    orderId: 'ORD-OLD',
    midtransPayload: { transaction_status: 'expire', transaction_id: 'mid-old' },
    dispatchNotification,
    getTokensForStudent,
  });
  assert.equal(db._store.get('paymentTransactions').get('ORD-OLD').status, 'failed');
  assert.equal(db._store.get('fineInvoices').get('sess1_stu1').status, 'PENDING');
  assert.equal(dispatched.length, 1);
  assert.equal(dispatched[0].eventType, 'PAYMENT_FAILED');

  const firstSettle = await applyTransactionUpdateIdempotent({
    db,
    orderId: 'ORD-NEW',
    midtransPayload: { transaction_status: 'settlement', transaction_id: 'mid-new' },
    dispatchNotification,
    getTokensForStudent,
  });
  assert.equal(firstSettle.idempotent, false);
  assert.equal(db._store.get('paymentTransactions').get('ORD-NEW').status, 'success');
  assert.equal(db._store.get('fineInvoices').get('sess1_stu1').status, 'PAID');
  assert.equal(dispatched.length, 2);
  assert.equal(dispatched[1].eventType, 'PAYMENT_SUCCESS');

  const dupSettle = await applyTransactionUpdateIdempotent({
    db,
    orderId: 'ORD-NEW',
    midtransPayload: { transaction_status: 'settlement', transaction_id: 'mid-new' },
    dispatchNotification,
    getTokensForStudent,
  });
  assert.equal(dupSettle.idempotent, true);
  assert.equal(dispatched.length, 2);
});

test('applyTransactionUpdateIdempotent settles PENDING invoice even if student paid an older orderId', async () => {
  const db = createMockFirestore({
    fineInvoices: {
      sess9_stu9: {
        id: 'sess9_stu9',
        studentId: 'stu9',
        sessionId: 'sess9',
        status: 'PENDING',
        latestOrderId: 'ORD-LATEST',
      },
    },
    paymentTransactions: {
      'ORD-EARLY': {
        id: 'ORD-EARLY',
        invoiceId: 'sess9_stu9',
        studentId: 'stu9',
        sessionId: 'sess9',
        status: 'pending',
        midtransStatus: 'pending',
        notificationSent: false,
      },
      'ORD-LATEST': {
        id: 'ORD-LATEST',
        invoiceId: 'sess9_stu9',
        studentId: 'stu9',
        sessionId: 'sess9',
        status: 'pending',
        midtransStatus: 'pending',
        notificationSent: false,
      },
    },
  });

  await applyTransactionUpdateIdempotent({
    db,
    orderId: 'ORD-EARLY',
    midtransPayload: { transaction_status: 'settlement', transaction_id: 'mid-early' },
    dispatchNotification: async () => ({ sent: 1 }),
    getTokensForStudent: async () => ['ExponentPushToken[stu9]'],
  });

  assert.equal(db._store.get('paymentTransactions').get('ORD-EARLY').status, 'success');
  assert.equal(db._store.get('fineInvoices').get('sess9_stu9').status, 'PAID');
});

test('createPaymentHttpServer enforces auth, ownership, paid conflict, and webhook signature', async () => {
  process.env.MIDTRANS_SERVER_KEY = 'SB-Mid-server-UNITTEST';
  process.env.MIDTRANS_IS_PRODUCTION = 'false';

  const db = createMockFirestore({
    fineInvoices: {
      inv_other: { id: 'inv_other', studentId: 'other_uid', status: 'UNPAID', amount: 10000 },
      inv_paid: { id: 'inv_paid', studentId: 'stu_uid', status: 'PAID', amount: 10000 },
    },
  });
  const auth = {
    async verifyIdToken(token) {
      if (token === 'valid-stu-token') return { uid: 'stu_uid', email: 'stu@test.com' };
      throw new Error('invalid token');
    },
  };

  const server = createPaymentHttpServer({ db, auth });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const healthRes = await fetch(`${baseUrl}/health`);
    assert.equal(healthRes.status, 200);

    const unauthRes = await fetch(`${baseUrl}/api/payments/create-transaction`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ invoiceId: 'inv_paid' }),
    });
    assert.equal(unauthRes.status, 401);

    const forbiddenRes = await fetch(`${baseUrl}/api/payments/create-transaction`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid-stu-token',
      },
      body: JSON.stringify({ invoiceId: 'inv_other' }),
    });
    assert.equal(forbiddenRes.status, 403);

    const conflictRes = await fetch(`${baseUrl}/api/payments/create-transaction`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid-stu-token',
      },
      body: JSON.stringify({ invoiceId: 'inv_paid' }),
    });
    assert.equal(conflictRes.status, 409);

    const badWebhookRes = await fetch(`${baseUrl}/api/payments/midtrans-webhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        order_id: 'ORD-1',
        status_code: '200',
        gross_amount: '10000.00',
        signature_key: 'forged-signature',
      }),
    });
    assert.equal(badWebhookRes.status, 403);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
