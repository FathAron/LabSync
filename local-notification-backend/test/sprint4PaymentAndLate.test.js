const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

const {
  parseJakartaSessionStartMs,
  evaluatePunctuality,
} = require('../lateDetectionEngine');
const {
  verifyMidtransSignature,
  mapMidtransStatus,
} = require('../paymentServer');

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
