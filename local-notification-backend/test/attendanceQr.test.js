const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const {
  QR_TTL_MS,
  QR_GRACE_OVERLAP_MS,
  MANUAL_CODE_TTL_MS,
  MAX_INVALID_ATTEMPTS,
  MAX_GPS_ACCURACY_METERS,
  MAX_LOCATION_AGE_MS,
  AttendanceEngineError,
  buildQrPayload,
  parseQrPayload,
  normalizeManualCode,
  calculateHaversineDistanceMeters,
  createRateLimiter,
  getChallengeStatus,
  createOrRefreshChallenge,
  closeAttendanceWindow,
  closeSessionWithChallenge,
  verifyAttendanceChallenge,
  submitAttendance,
} = require('../attendanceEngine');
const { attachAttendanceRoutes, createAttendanceHttpServer } = require('../attendanceServer');

/**
 * In-memory Firestore mock supporting collections, subcollections, `.where()`, `.limit()`,
 * `.get()`, `.set()`, `.update()`, `.delete()`, and `runTransaction`.
 */
function createMockDb(seed = {}) {
  const store = new Map();

  const clone = (val) => (val === undefined ? undefined : JSON.parse(JSON.stringify(val)));

  const setDocPath = (path, data) => {
    store.set(path, clone(data));
  };

  Object.entries(seed).forEach(([col, docs]) => {
    Object.entries(docs || {}).forEach(([id, data]) => {
      setDocPath(`${col}/${id}`, data);
    });
  });

  const makeSnap = (path, id) => {
    const data = store.has(path) ? clone(store.get(path)) : undefined;
    return {
      id,
      exists: data !== undefined,
      data: () => (data === undefined ? undefined : clone(data)),
      get: (field) => (data === undefined ? undefined : clone(data[field])),
    };
  };

  const makeCollectionRef = (basePath) => {
    const createQuery = (filters = [], limitCount = null) => ({
      where(field, op, value) {
        return createQuery([...filters, { field, op, value }], limitCount);
      },
      limit(n) {
        return createQuery(filters, n);
      },
      async get() {
        const prefix = `${basePath}/`;
        const docs = [];
        for (const [key, value] of store.entries()) {
          if (!key.startsWith(prefix)) continue;
          const rest = key.slice(prefix.length);
          if (rest.includes('/')) continue; // direct children only
          const matches = filters.every(({ field, op, value: target }) => {
            if (op === '==') return value[field] === target;
            return false;
          });
          if (matches) {
            docs.push(makeSnap(key, rest));
          }
        }
        const sliced = limitCount ? docs.slice(0, limitCount) : docs;
        return {
          empty: sliced.length === 0,
          size: sliced.length,
          docs: sliced,
        };
      },
    });

    return {
      doc(id) {
        const docPath = `${basePath}/${id}`;
        return {
          id,
          path: docPath,
          async get() {
            return makeSnap(docPath, id);
          },
          async set(data) {
            setDocPath(docPath, data);
          },
          async update(patch) {
            const current = store.get(docPath);
            if (!current) throw new Error(`Document missing at ${docPath}`);
            setDocPath(docPath, { ...current, ...patch });
          },
          async delete() {
            store.delete(docPath);
          },
          collection(sub) {
            return makeCollectionRef(`${docPath}/${sub}`);
          },
        };
      },
      where(field, op, value) {
        return createQuery([{ field, op, value }], null);
      },
      limit(n) {
        return createQuery([], n);
      },
      async get() {
        return createQuery([], null).get();
      },
    };
  };

  const db = {
    collection: (name) => makeCollectionRef(name),
    async runTransaction(fn) {
      const tx = {
        async get(target) {
          return target.get();
        },
        set(docRef, data) {
          setDocPath(docRef.path, data);
        },
        update(docRef, patch) {
          const current = store.get(docRef.path);
          if (!current) throw new Error(`Missing doc for tx.update: ${docRef.path}`);
          setDocPath(docRef.path, { ...current, ...patch });
        },
        delete(docRef) {
          store.delete(docRef.path);
        },
      };
      return fn(tx);
    },
    _dump: () => store,
  };

  return db;
}

const BASE_NOW_MS = Date.parse('2026-12-01T01:10:00.000Z'); // 08:10 WIB (dalam grace period sesi 08:00 + 15m)
const LATE_NOW_MS = Date.parse('2026-12-01T01:25:00.000Z'); // 08:25 WIB (telat 10 menit lewat grace 15m)

const LAB_LAT = -7.0502;
const LAB_LNG = 110.4401;
const latOffsetMeters = (meters) => LAB_LAT + (meters * 180) / (Math.PI * 6371000);
const makeGpsPoint = (metersFromLab, timestamp = BASE_NOW_MS, accuracyMeters = 12, extra = {}) => ({
  latitude: latOffsetMeters(metersFromLab),
  longitude: LAB_LNG,
  accuracyMeters,
  timestamp,
  ...extra,
});

const createBaseSeed = (overrides = {}) => ({
  users: {
    asprak_1: {
      uid: 'asprak_1',
      name: 'Budi Asprak',
      role: 'assistant',
      assistantRole: 'asprak',
      assignedClasses: ['C'],
    },
    asprak_other: {
      uid: 'asprak_other',
      name: 'Siti Asprak Lain',
      role: 'assistant',
      assistantRole: 'asprak',
      assignedClasses: ['A'],
    },
    aslab_1: {
      uid: 'aslab_1',
      name: 'Rina Aslab',
      role: 'assistant',
      assistantRole: 'aslab',
    },
    student_1: {
      uid: 'student_1',
      name: 'Andi Praktikan',
      nim: '230101001',
      role: 'student',
      className: 'Kelas C',
      classCode: 'C',
    },
    student_2: {
      uid: 'student_2',
      name: 'Dina Praktikan',
      nim: '230101002',
      role: 'student',
      className: 'Kelas C',
      classCode: 'C',
    },
    student_wrong_class: {
      uid: 'student_wrong_class',
      name: 'Bambang Kelas A',
      nim: '230101099',
      role: 'student',
      className: 'Kelas A',
      classCode: 'A',
    },
    ...(overrides.users || {}),
  },
  laboratories: {
    lab_c1: {
      id: 'lab_c1',
      name: 'Lab C1',
      roomNumber: 'Ruang 301',
      latitude: LAB_LAT,
      longitude: LAB_LNG,
      radiusMeters: 50,
      gracePeriodMinutes: 15,
      fineAmount: 15000,
      assistantIds: ['asprak_1'],
      studentIds: [],
    },
    ...(overrides.laboratories || {}),
  },
  sessions: {
    sess_1: {
      id: 'sess_1',
      courseName: 'Algoritma & Struktur Data',
      courseCode: 'IF201',
      moduleCode: 'MOD-04',
      moduleTitle: 'Binary Search Tree',
      className: 'Kelas C',
      targetClassCode: 'C',
      laboratoryId: 'lab_c1',
      laboratoryName: 'Lab C1',
      room: 'Ruang 301',
      assistantId: 'asprak_1',
      assistantName: 'Budi Asprak',
      date: '2026-12-01',
      day: 'Selasa',
      startTime: '08:00',
      endTime: '10:00',
      totalStudents: 30,
      status: 'PENDING',
      gracePeriodMinutes: 15,
      fineAmount: 15000,
    },
    ...(overrides.sessions || {}),
  },
  attendance: overrides.attendance || {},
  leaveRequests: overrides.leaveRequests || {},
  fineInvoices: overrides.fineInvoices || {},
});

describe('QR & Manual Attendance Security Engine', () => {
  it('parses valid QR payloads and rejects non-LabSync or malformed QR payloads', () => {
    const uri = buildQrPayload('sess_123', 'abcDEF1234567890_tokenValue');
    assert.deepEqual(parseQrPayload(uri), {
      sessionId: 'sess_123',
      qrToken: 'abcDEF1234567890_tokenValue',
    });

    assert.equal(parseQrPayload('https://evil.example.com/attendance?s=1&t=1234567890123456'), null);
    assert.equal(parseQrPayload('labsync://other?v=2&s=1&t=1234567890123456'), null);
    assert.equal(parseQrPayload('not a qr'), null);
    assert.equal(normalizeManualCode('482-910'), '482910');
    assert.equal(normalizeManualCode('12345'), null);
  });

  it('starts pending session, generates cryptographic QR & 6-digit manual code without PII, and allows multiple eligible students', async () => {
    const db = createMockDb(createBaseSeed());
    const challenge = await createOrRefreshChallenge({
      db,
      uid: 'asprak_1',
      sessionId: 'sess_1',
      startSession: true,
      nowMs: BASE_NOW_MS,
    });

    assert.equal(challenge.session.status, 'ACTIVE');
    assert.match(challenge.manualCode, /^\d{6}$/);
    assert.ok(challenge.qrPayload.startsWith('labsync://attendance?v=2&s=sess_1&t='));
    // Must not expose any Firebase UID
    assert.equal(challenge.qrPayload.includes('asprak_1'), false);
    assert.equal(challenge.qrPayload.includes('student_1'), false);

    // Student 1 scans QR inside lab radius
    const verify1 = await verifyAttendanceChallenge({
      db,
      rateLimiter: createRateLimiter(),
      uid: 'student_1',
      method: 'QR',
      qrData: challenge.qrPayload,
      location: makeGpsPoint(12, BASE_NOW_MS + 5_000),
      nowMs: BASE_NOW_MS + 5_000,
    });
    assert.equal(verify1.alreadyAttended, false);
    assert.equal(verify1.punctuality.attendanceStatus, 'ON_TIME');
    assert.equal(verify1.geofence.valid, true);
    assert.ok(verify1.geofence.distanceMeters <= 50);

    const submit1 = await submitAttendance({
      db,
      rateLimiter: createRateLimiter(),
      uid: 'student_1',
      method: 'QR',
      qrData: challenge.qrPayload,
      location: makeGpsPoint(12, BASE_NOW_MS + 6_000),
      nowMs: BASE_NOW_MS + 6_000,
    });
    assert.equal(submit1.record.id, 'sess_1_student_1');
    assert.equal(submit1.record.attendanceStatus, 'ON_TIME');
    assert.equal(submit1.record.geofenceStatus, 'VALID');

    // Token NOT consumed globally: Student 2 can use the same live QR token
    const submit2 = await submitAttendance({
      db,
      rateLimiter: createRateLimiter(),
      uid: 'student_2',
      method: 'QR',
      qrData: challenge.qrPayload,
      location: makeGpsPoint(8, BASE_NOW_MS + 10_000),
      nowMs: BASE_NOW_MS + 10_000,
    });
    assert.equal(submit2.record.id, 'sess_1_student_2');
    assert.equal(submit2.monitoring.presentCount, 2);
  });

  it('prevents duplicate attendance for the same student and session (idempotency)', async () => {
    const db = createMockDb(createBaseSeed());
    const challenge = await createOrRefreshChallenge({
      db,
      uid: 'asprak_1',
      sessionId: 'sess_1',
      startSession: true,
      nowMs: BASE_NOW_MS,
    });

    await submitAttendance({
      db,
      rateLimiter: createRateLimiter(),
      uid: 'student_1',
      method: 'MANUAL_CODE',
      manualCode: challenge.manualCode,
      location: makeGpsPoint(5, BASE_NOW_MS + 3_000),
      nowMs: BASE_NOW_MS + 3_000,
    });

    await assert.rejects(
      () =>
        submitAttendance({
          db,
          rateLimiter: createRateLimiter(),
          uid: 'student_1',
          method: 'QR',
          qrData: challenge.qrPayload,
          location: makeGpsPoint(5, BASE_NOW_MS + 4_000),
          nowMs: BASE_NOW_MS + 4_000,
        }),
      (err) => err instanceof AttendanceEngineError && err.code === 'ALREADY_ATTENDED'
    );
  });

  it('rejects unauthorized student, unauthorized assistant, wrong class, expired tokens, and closed sessions', async () => {
    const db = createMockDb(createBaseSeed());

    // Student cannot generate QR challenge
    await assert.rejects(
      () =>
        createOrRefreshChallenge({
          db,
          uid: 'student_1',
          sessionId: 'sess_1',
          startSession: true,
          nowMs: BASE_NOW_MS,
        }),
      (err) => err.code === 'FORBIDDEN'
    );

    // Unassigned asprak cannot generate QR challenge
    await assert.rejects(
      () =>
        createOrRefreshChallenge({
          db,
          uid: 'asprak_other',
          sessionId: 'sess_1',
          startSession: true,
          nowMs: BASE_NOW_MS,
        }),
      (err) => err.code === 'FORBIDDEN'
    );

    const challenge = await createOrRefreshChallenge({
      db,
      uid: 'asprak_1',
      sessionId: 'sess_1',
      startSession: true,
      nowMs: BASE_NOW_MS,
    });

    // Wrong class student rejected
    await assert.rejects(
      () =>
        verifyAttendanceChallenge({
          db,
          rateLimiter: createRateLimiter(),
          uid: 'student_wrong_class',
          method: 'QR',
          qrData: challenge.qrPayload,
          nowMs: BASE_NOW_MS + 1_000,
        }),
      (err) => err.code === 'FORBIDDEN'
    );

    // Expired QR token rejected after 60s TTL
    await assert.rejects(
      () =>
        verifyAttendanceChallenge({
          db,
          rateLimiter: createRateLimiter(),
          uid: 'student_1',
          method: 'QR',
          qrData: challenge.qrPayload,
          nowMs: BASE_NOW_MS + QR_TTL_MS + 1_000,
        }),
      (err) => err.code === 'TOKEN_EXPIRED'
    );

    // Expired manual code rejected after 5m TTL
    await assert.rejects(
      () =>
        verifyAttendanceChallenge({
          db,
          rateLimiter: createRateLimiter(),
          uid: 'student_1',
          method: 'MANUAL_CODE',
          manualCode: challenge.manualCode,
          nowMs: BASE_NOW_MS + MANUAL_CODE_TTL_MS + 1_000,
        }),
      (err) => err.code === 'CODE_EXPIRED'
    );

    // Close session invalidates everything immediately
    await closeSessionWithChallenge({
      db,
      uid: 'asprak_1',
      sessionId: 'sess_1',
      nowMs: BASE_NOW_MS + 20_000,
    });

    await assert.rejects(
      () =>
        verifyAttendanceChallenge({
          db,
          rateLimiter: createRateLimiter(),
          uid: 'student_1',
          method: 'QR',
          qrData: challenge.qrPayload,
          nowMs: BASE_NOW_MS + 21_000,
        }),
      (err) => err.code === 'SESSION_CLOSED'
    );
  });

  it('allows brief overlap grace window when QR rotates, then rejects old token afterwards', async () => {
    const db = createMockDb(createBaseSeed());
    const first = await createOrRefreshChallenge({
      db,
      uid: 'asprak_1',
      sessionId: 'sess_1',
      startSession: true,
      nowMs: BASE_NOW_MS,
    });

    const second = await createOrRefreshChallenge({
      db,
      uid: 'asprak_1',
      sessionId: 'sess_1',
      forceRefreshQr: true,
      nowMs: BASE_NOW_MS + QR_TTL_MS - 1_000,
    });

    assert.notEqual(first.qrPayload, second.qrPayload);

    // Within 15s grace overlap, first QR still accepted cleanly
    const overlapOk = await submitAttendance({
      db,
      rateLimiter: createRateLimiter(),
      uid: 'student_1',
      method: 'QR',
      qrData: first.qrPayload,
      location: makeGpsPoint(15, BASE_NOW_MS + QR_TTL_MS + 5_000),
      nowMs: BASE_NOW_MS + QR_TTL_MS + 5_000,
    });
    assert.equal(overlapOk.record.id, 'sess_1_student_1');

    // Past overlap grace window, first QR rejected
    await assert.rejects(
      () =>
        verifyAttendanceChallenge({
          db,
          rateLimiter: createRateLimiter(),
          uid: 'student_2',
          method: 'QR',
          qrData: first.qrPayload,
          nowMs: BASE_NOW_MS + QR_TTL_MS + QR_GRACE_OVERLAP_MS + 2_000,
        }),
      (err) => err.code === 'TOKEN_EXPIRED'
    );
  });

  it('creates LATE status + fineInvoice atomically and marks EXCUSED when leave is APPROVED', async () => {
    const db = createMockDb(
      createBaseSeed({
        leaveRequests: {
          leave_s2: {
            id: 'leave_s2',
            sessionId: 'sess_1',
            studentId: 'student_2',
            status: 'APPROVED',
          },
        },
      })
    );

    const challenge = await createOrRefreshChallenge({
      db,
      uid: 'asprak_1',
      sessionId: 'sess_1',
      startSession: true,
      nowMs: LATE_NOW_MS,
    });

    const lateSubmit = await submitAttendance({
      db,
      rateLimiter: createRateLimiter(),
      uid: 'student_1',
      method: 'MANUAL_CODE',
      manualCode: challenge.manualCode,
      location: makeGpsPoint(10, LATE_NOW_MS + 1_000),
      nowMs: LATE_NOW_MS + 1_000,
    });

    assert.equal(lateSubmit.record.attendanceStatus, 'LATE');
    assert.ok(lateSubmit.record.lateMinutes >= 10);
    assert.equal(lateSubmit.fineInvoice.status, 'UNPAID');
    assert.equal(lateSubmit.fineInvoice.amount, 15000);

    const excusedSubmit = await submitAttendance({
      db,
      rateLimiter: createRateLimiter(),
      uid: 'student_2',
      method: 'MANUAL_CODE',
      manualCode: challenge.manualCode,
      location: makeGpsPoint(10, LATE_NOW_MS + 2_000),
      nowMs: LATE_NOW_MS + 2_000,
    });

    assert.equal(excusedSubmit.record.attendanceStatus, 'EXCUSED');
    assert.equal(excusedSubmit.fineInvoice, null);
  });

  it('rate-limits repeated invalid 6-digit manual code brute-force attempts', async () => {
    const db = createMockDb(createBaseSeed());
    const limiter = createRateLimiter({ maxAttempts: 3, windowMs: 60_000 });

    await createOrRefreshChallenge({
      db,
      uid: 'asprak_1',
      sessionId: 'sess_1',
      startSession: true,
      nowMs: BASE_NOW_MS,
    });

    for (let i = 0; i < 3; i += 1) {
      await assert.rejects(
        () =>
          verifyAttendanceChallenge({
            db,
            rateLimiter: limiter,
            uid: 'student_1',
            clientIp: '10.0.0.5',
            method: 'MANUAL_CODE',
            sessionId: 'sess_1',
            manualCode: '000001',
            nowMs: BASE_NOW_MS + i * 500,
          }),
        (err) => err.code === 'INVALID_CODE'
      );
    }

    await assert.rejects(
      () =>
        verifyAttendanceChallenge({
          db,
          rateLimiter: limiter,
          uid: 'student_1',
          clientIp: '10.0.0.5',
          method: 'MANUAL_CODE',
          sessionId: 'sess_1',
          manualCode: '000001',
          nowMs: BASE_NOW_MS + 2_000,
        }),
      (err) => err.code === 'RATE_LIMITED' && err.statusCode === 429
    );
  });

  it('serves end-to-end HTTP challenge, verify, submit, and preserves non-attendance listener pass-through', async () => {
    const db = createMockDb(createBaseSeed());
    const auth = {
      async verifyIdToken(token) {
        if (token === 'token-asprak') return { uid: 'asprak_1' };
        if (token === 'token-student') return { uid: 'student_1' };
        throw new Error('bad token');
      },
    };

    const baseServer = http.createServer((req, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, passthrough: req.url }));
    });
    attachAttendanceRoutes(baseServer, {
      db,
      auth,
      nowProvider: () => BASE_NOW_MS,
    });

    await new Promise((resolve) => baseServer.listen(0, '127.0.0.1', resolve));
    const { port } = baseServer.address();
    const requestJson = (method, path, token, body) =>
      new Promise((resolve, reject) => {
        const req = http.request(
          {
            hostname: '127.0.0.1',
            port,
            path,
            method,
            headers: {
              ...(token ? { Authorization: `Bearer ${token}` } : {}),
              ...(body ? { 'Content-Type': 'application/json' } : {}),
            },
          },
          (res) => {
            const chunks = [];
            res.on('data', (c) => chunks.push(c));
            res.on('end', () => {
              resolve({
                status: res.statusCode,
                body: JSON.parse(Buffer.concat(chunks).toString('utf8')),
              });
            });
          }
        );
        req.on('error', reject);
        if (body) req.write(JSON.stringify(body));
        req.end();
      });

    try {
      const healthPass = await requestJson('GET', '/health');
      assert.equal(healthPass.status, 200);
      assert.equal(healthPass.body.passthrough, '/health');

      const ch = await requestJson('POST', '/api/attendance/challenge', 'token-asprak', {
        sessionId: 'sess_1',
        startSession: true,
      });
      assert.equal(ch.status, 200);
      assert.equal(ch.body.ok, true);

      const ver = await requestJson('POST', '/api/attendance/verify', 'token-student', {
        method: 'QR',
        qrData: ch.body.data.qrPayload,
        location: makeGpsPoint(15, BASE_NOW_MS),
      });
      assert.equal(ver.status, 200);
      assert.equal(ver.body.data.sessionId, 'sess_1');
      assert.equal(ver.body.data.geofence.valid, true);

      const sub = await requestJson('POST', '/api/attendance/submit', 'token-student', {
        method: 'QR',
        qrData: ch.body.data.qrPayload,
        location: makeGpsPoint(15, BASE_NOW_MS),
      });
      assert.equal(sub.status, 200);
      assert.equal(sub.body.data.record.id, 'sess_1_student_1');
      assert.equal(sub.body.data.record.geofenceStatus, 'VALID');
    } finally {
      await new Promise((resolve) => baseServer.close(resolve));
    }
  });

  it('enforces strict GPS geofencing across boundary, outside points, manual code, re-validation, stale GPS, poor accuracy, mock GPS, and missing lab coords', async () => {
    const db = createMockDb(createBaseSeed());
    const ch = await createOrRefreshChallenge({
      db,
      uid: 'asprak_1',
      sessionId: 'sess_1',
      startSession: true,
      nowMs: BASE_NOW_MS,
    });

    // 1. Exact radius boundary (<= 50m) passes
    const dist49 = calculateHaversineDistanceMeters(LAB_LAT, LAB_LNG, latOffsetMeters(49.5), LAB_LNG);
    assert.ok(dist49 > 49 && dist49 <= 50);
    const boundaryOk = await verifyAttendanceChallenge({
      db,
      rateLimiter: createRateLimiter(),
      uid: 'student_1',
      method: 'QR',
      qrData: ch.qrPayload,
      location: makeGpsPoint(49.5, BASE_NOW_MS),
      nowMs: BASE_NOW_MS + 1_000,
    });
    assert.equal(boundaryOk.geofence.status, 'VALID');

    // 2. Slightly outside radius (55m > 50m) rejected for QR
    await assert.rejects(
      () =>
        verifyAttendanceChallenge({
          db,
          rateLimiter: createRateLimiter(),
          uid: 'student_1',
          method: 'QR',
          qrData: ch.qrPayload,
          location: makeGpsPoint(55, BASE_NOW_MS),
          nowMs: BASE_NOW_MS + 1_000,
        }),
      (err) => err.code === 'OUTSIDE_GEOFENCE' && err.extra?.geofence?.status === 'OUTSIDE_GEOFENCE'
    );

    // 3. Boarding house (1200m) & distant home (25km) rejected for BOTH QR and Manual 6-digit code!
    await assert.rejects(
      () =>
        verifyAttendanceChallenge({
          db,
          rateLimiter: createRateLimiter(),
          uid: 'student_1',
          method: 'MANUAL_CODE',
          manualCode: ch.manualCode,
          location: makeGpsPoint(1200, BASE_NOW_MS),
          nowMs: BASE_NOW_MS + 1_000,
        }),
      (err) => err.code === 'OUTSIDE_GEOFENCE' && err.extra?.geofence?.distanceMeters > 1000
    );

    await assert.rejects(
      () =>
        submitAttendance({
          db,
          rateLimiter: createRateLimiter(),
          uid: 'student_1',
          method: 'MANUAL_CODE',
          manualCode: ch.manualCode,
          // Client lies with distanceMeters: 1, server MUST recompute distance (~25km) and reject!
          location: makeGpsPoint(25000, BASE_NOW_MS, 12, { distanceMeters: 1 }),
          nowMs: BASE_NOW_MS + 1_000,
        }),
      (err) => err.code === 'OUTSIDE_GEOFENCE'
    );

    // Ensure ZERO attendance record was created when geofence failed
    const failedSnap = await db.collection('attendance').doc('sess_1_student_1').get();
    assert.equal(failedSnap.exists, false);

    // 4. Missing location, stale GPS (>120s), poor GPS accuracy (>150m), and mocked GPS rejected
    await assert.rejects(
      () =>
        verifyAttendanceChallenge({
          db,
          rateLimiter: createRateLimiter(),
          uid: 'student_1',
          method: 'QR',
          qrData: ch.qrPayload,
          nowMs: BASE_NOW_MS + 1_000,
        }),
      (err) => err.code === 'LOCATION_REQUIRED'
    );

    await assert.rejects(
      () =>
        verifyAttendanceChallenge({
          db,
          rateLimiter: createRateLimiter(),
          uid: 'student_1',
          method: 'QR',
          qrData: ch.qrPayload,
          location: makeGpsPoint(10, BASE_NOW_MS - MAX_LOCATION_AGE_MS - 5_000),
          nowMs: BASE_NOW_MS + 1_000,
        }),
      (err) => err.code === 'LOCATION_STALE'
    );

    await assert.rejects(
      () =>
        verifyAttendanceChallenge({
          db,
          rateLimiter: createRateLimiter(),
          uid: 'student_1',
          method: 'QR',
          qrData: ch.qrPayload,
          location: makeGpsPoint(10, BASE_NOW_MS, MAX_GPS_ACCURACY_METERS + 50),
          nowMs: BASE_NOW_MS + 1_000,
        }),
      (err) => err.code === 'LOW_GPS_ACCURACY'
    );

    await assert.rejects(
      () =>
        submitAttendance({
          db,
          rateLimiter: createRateLimiter(),
          uid: 'student_1',
          method: 'QR',
          qrData: ch.qrPayload,
          location: makeGpsPoint(10, BASE_NOW_MS, 10, { mocked: true }),
          nowMs: BASE_NOW_MS + 1_000,
        }),
      (err) => err.code === 'MOCK_LOCATION_DETECTED'
    );

    // 5. Student was inside during verify, then walked outside (200m) before clicking LANJUTKAN PRESENSI -> submit MUST reject!
    await assert.rejects(
      () =>
        submitAttendance({
          db,
          rateLimiter: createRateLimiter(),
          uid: 'student_1',
          method: 'QR',
          qrData: ch.qrPayload,
          location: makeGpsPoint(200, BASE_NOW_MS + 2_000),
          nowMs: BASE_NOW_MS + 2_000,
        }),
      (err) => err.code === 'OUTSIDE_GEOFENCE'
    );

    // 6. Custom per-lab radius (e.g. radiusMeters: 120 accepts 95m; missing lab coords blocks attendance)
    const customDb = createMockDb(
      createBaseSeed({
        laboratories: {
          lab_c1: {
            id: 'lab_c1',
            name: 'Lab Custom 120m',
            latitude: LAB_LAT,
            longitude: LAB_LNG,
            radiusMeters: 120,
            gracePeriodMinutes: 15,
            assistantIds: ['asprak_1'],
          },
        },
      })
    );
    const chCustom = await createOrRefreshChallenge({
      db: customDb,
      uid: 'asprak_1',
      sessionId: 'sess_1',
      startSession: true,
      nowMs: BASE_NOW_MS,
    });
    const okCustom = await submitAttendance({
      db: customDb,
      rateLimiter: createRateLimiter(),
      uid: 'student_1',
      method: 'MANUAL_CODE',
      manualCode: chCustom.manualCode,
      location: makeGpsPoint(95, BASE_NOW_MS + 1_000),
      nowMs: BASE_NOW_MS + 1_000,
    });
    assert.equal(okCustom.geofence.radiusMeters, 120);
    assert.equal(okCustom.record.geofenceStatus, 'VALID');

    const unconfiguredDb = createMockDb(
      createBaseSeed({
        laboratories: {
          lab_c1: {
            id: 'lab_c1',
            name: 'Lab Tanpa GPS',
            latitude: 0,
            longitude: 0,
            radiusMeters: 0,
            assistantIds: ['asprak_1'],
          },
        },
      })
    );
    const chUnconf = await createOrRefreshChallenge({
      db: unconfiguredDb,
      uid: 'asprak_1',
      sessionId: 'sess_1',
      startSession: true,
      nowMs: BASE_NOW_MS,
    });
    await assert.rejects(
      () =>
        verifyAttendanceChallenge({
          db: unconfiguredDb,
          rateLimiter: createRateLimiter(),
          uid: 'student_1',
          method: 'QR',
          qrData: chUnconf.qrPayload,
          location: makeGpsPoint(5, BASE_NOW_MS),
          nowMs: BASE_NOW_MS + 1_000,
        }),
      (err) => err.code === 'LAB_GEOFENCE_NOT_CONFIGURED'
    );
  });

  it('enforces HTTP health check, auth guards, X-Forwarded-For & QR brute-force limits, payload forgery immunity, and server restart recovery', async () => {
    const baseSeed = createBaseSeed();
    baseSeed.users.student_3 = {
      uid: 'student_3',
      name: 'Bima',
      role: 'student',
      nim: '1301220003',
      className: 'C',
      classCode: 'C',
    };
    const db = createMockDb(baseSeed);
    const auth = {
      async verifyIdToken(token) {
        if (token === 'token-asprak') return { uid: 'asprak_1' };
        if (token === 'token-student') return { uid: 'student_1' };
        if (token === 'token-student-2') return { uid: 'student_2' };
        if (token === 'token-student-3') return { uid: 'student_3' };
        throw new Error('invalid token');
      },
    };

    const startTestServer = async (nowMsValue = BASE_NOW_MS) => {
      const server = createAttendanceHttpServer({
        db,
        auth,
        nowProvider: () => nowMsValue,
      });
      await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
      const { port } = server.address();
      return { server, port };
    };

    const requestHttp = (port, method, path, { token, body, headers = {} } = {}) =>
      new Promise((resolve, reject) => {
        const req = http.request(
          {
            hostname: '127.0.0.1',
            port,
            path,
            method,
            headers: {
              ...(token ? { Authorization: `Bearer ${token}` } : {}),
              ...(body ? { 'Content-Type': 'application/json' } : {}),
              ...headers,
            },
          },
          (res) => {
            const chunks = [];
            res.on('data', (c) => chunks.push(c));
            res.on('end', () => {
              resolve({
                status: res.statusCode,
                body: JSON.parse(Buffer.concat(chunks).toString('utf8')),
              });
            });
          }
        );
        req.on('error', reject);
        if (body) req.write(JSON.stringify(body));
        req.end();
      });

    let srv = await startTestServer(BASE_NOW_MS);

    try {
      // 1. Health endpoint accessible cleanly without token or secrets
      const health = await requestHttp(srv.port, 'GET', '/api/attendance/health');
      assert.equal(health.status, 200);
      assert.equal(health.body.ok, true);
      assert.equal(health.body.status, 'UP');
      assert.equal(JSON.stringify(health.body).includes('qrToken'), false);

      // 2. Auth mandatory on challenge / verify / submit
      const noAuthVerify = await requestHttp(srv.port, 'POST', '/api/attendance/verify', {
        body: { method: 'MANUAL_CODE', manualCode: '123456' },
      });
      assert.equal(noAuthVerify.status, 401);
      assert.equal(noAuthVerify.body.code, 'UNAUTHENTICATED');

      const noAuthSubmit = await requestHttp(srv.port, 'POST', '/api/attendance/submit', {
        body: { method: 'MANUAL_CODE', manualCode: '123456' },
      });
      assert.equal(noAuthSubmit.status, 401);

      // 3. Asprak creates challenge (Device 1)
      const chRes = await requestHttp(srv.port, 'POST', '/api/attendance/challenge', {
        token: 'token-asprak',
        body: { sessionId: 'sess_1', startSession: true },
      });
      assert.equal(chRes.status, 200);
      const qrPayload = chRes.body.data.qrPayload;
      const manualCode = chRes.body.data.manualCode;

      // 4. Refresh QR keeps exact same sessionId (no duplicate sessions)
      const refreshRes = await requestHttp(srv.port, 'POST', '/api/attendance/challenge', {
        token: 'token-asprak',
        body: { sessionId: 'sess_1', forceRefreshQr: true },
      });
      assert.equal(refreshRes.status, 200);
      assert.equal(refreshRes.body.data.sessionId, 'sess_1');
      assert.equal((await db.collection('sessions').get()).size, 1);

      // 5. Rotating spoofed X-Forwarded-For cannot evade per-account brute force rate limit
      for (let i = 0; i < MAX_INVALID_ATTEMPTS; i += 1) {
        const badCodeRes = await requestHttp(srv.port, 'POST', '/api/attendance/verify', {
          token: 'token-student-2',
          headers: { 'X-Forwarded-For': `198.51.100.${i + 1}` },
          body: {
            method: 'MANUAL_CODE',
            manualCode: '000000',
            sessionId: 'sess_1',
            location: makeGpsPoint(8, BASE_NOW_MS),
          },
        });
        assert.equal(badCodeRes.status, 403);
      }
      const blockedBrute = await requestHttp(srv.port, 'POST', '/api/attendance/verify', {
        token: 'token-student-2',
        headers: { 'X-Forwarded-For': '198.51.100.99' },
        body: {
          method: 'MANUAL_CODE',
          manualCode: '000000',
          sessionId: 'sess_1',
          location: makeGpsPoint(8, BASE_NOW_MS),
        },
      });
      assert.equal(blockedBrute.status, 429);
      assert.equal(blockedBrute.body.code, 'RATE_LIMITED');

      // 6. Invalid QR token guessing is also rate-limited
      for (let i = 0; i < MAX_INVALID_ATTEMPTS; i += 1) {
        const badQr = await requestHttp(srv.port, 'POST', '/api/attendance/verify', {
          token: 'token-student-3',
          body: {
            method: 'QR',
            qrData: `labsync://attendance?v=2&s=sess_1&t=forged_token_number_${i}`,
            location: makeGpsPoint(8, BASE_NOW_MS),
          },
        });
        assert.equal(badQr.status, 403);
        assert.equal(badQr.body.code, 'INVALID_QR_TOKEN');
      }
      const blockedQr = await requestHttp(srv.port, 'POST', '/api/attendance/verify', {
        token: 'token-student-3',
        body: {
          method: 'QR',
          qrData: 'labsync://attendance?v=2&s=sess_1&t=forged_token_number_final',
          location: makeGpsPoint(8, BASE_NOW_MS),
        },
      });
      assert.equal(blockedQr.status, 429);
      assert.equal(blockedQr.body.code, 'RATE_LIMITED');

      // 7. Simulate server stop/crash & restart recovery
      const oldPort = srv.port;
      await new Promise((resolve) => srv.server.close(resolve));
      await assert.rejects(() =>
        requestHttp(oldPort, 'GET', '/api/attendance/health')
      );

      // Restart fresh server on shared Firestore persistence 25 minutes later
      srv = await startTestServer(BASE_NOW_MS + 25 * 60 * 1000); // 25 min past start -> LATE on server!

      // 7b. Pre-restart QR token older than 60s is STILL rejected across restart (410 TOKEN_EXPIRED)
      const expiredAfterRestart = await requestHttp(srv.port, 'POST', '/api/attendance/submit', {
        token: 'token-student',
        body: {
          method: 'QR',
          qrData: refreshRes.body.data.qrPayload,
          location: makeGpsPoint(15, BASE_NOW_MS + 25 * 60 * 1000),
        },
      });
      assert.equal(expiredAfterRestart.status, 410);
      assert.equal(expiredAfterRestart.body.code, 'TOKEN_EXPIRED');

      // 7c. Asprak refreshes QR on restarted server cleanly
      const postRestartRefresh = await requestHttp(srv.port, 'POST', '/api/attendance/challenge', {
        token: 'token-asprak',
        body: { sessionId: 'sess_1', forceRefreshQr: true },
      });
      assert.equal(postRestartRefresh.status, 200);

      // 8. Forgery attack test: client tries overriding studentId, attendanceStatus, lateMinutes, timestamp, distanceMeters
      const submitRes = await requestHttp(srv.port, 'POST', '/api/attendance/submit', {
        token: 'token-student',
        body: {
          method: 'QR',
          qrData: postRestartRefresh.body.data.qrPayload,
          studentId: 'forged_other_student',
          attendanceStatus: 'ON_TIME',
          lateMinutes: 0,
          timestamp: '2020-01-01T00:00:00.000Z',
          location: {
            ...makeGpsPoint(15, BASE_NOW_MS + 25 * 60 * 1000),
            distanceMeters: 1,
          },
        },
      });
      assert.equal(submitRes.status, 200);
      assert.equal(submitRes.body.data.record.studentId, 'student_1');
      assert.equal(submitRes.body.data.record.attendanceStatus, 'LATE');
      assert.ok(submitRes.body.data.record.lateMinutes > 0);
      assert.ok(submitRes.body.data.record.distanceMeters >= 12);
      assert.notEqual(submitRes.body.data.record.timestamp, '2020-01-01T00:00:00.000Z');

      // Suppress unused warning on initial qrPayload/manualCode (verifying initial payload differs after refresh)
      assert.notEqual(qrPayload, refreshRes.body.data.qrPayload);
      assert.equal(manualCode, refreshRes.body.data.manualCode);

      // 9. Device 1 Asprak polls challenge/monitoring and sees student_1 attendance immediately
      const monitorRes = await requestHttp(srv.port, 'GET', '/api/attendance/challenge/sess_1', {
        token: 'token-asprak',
      });
      assert.equal(monitorRes.status, 200);
      assert.equal(monitorRes.body.data.monitoring.presentCount, 1);
      assert.equal(monitorRes.body.data.monitoring.lateCount, 1);

      // 10. Regression: lab & session without fineAmount / gracePeriodMinutes do not crash resolveDefaultFineAmount
      const noFineSeed = createBaseSeed();
      delete noFineSeed.laboratories.lab_c1.fineAmount;
      delete noFineSeed.laboratories.lab_c1.gracePeriodMinutes;
      const noFineDb = createMockDb(noFineSeed);
      const chNoFine = await createOrRefreshChallenge({
        db: noFineDb,
        uid: 'asprak_1',
        sessionId: 'sess_1',
        startSession: true,
        nowMs: BASE_NOW_MS,
      });
      assert.equal(chNoFine.session.gracePeriodMinutes, 15);

      // 11. Leave attachment upload, signed download, traversal block, and delete ownership check
      const os = require('os');
      const fs = require('fs');
      const path = require('path');
      const tmpUploadDir = fs.mkdtempSync(path.join(os.tmpdir(), 'labsync-att-test-'));
      const attachSrv = createAttendanceHttpServer({
        db,
        auth,
        uploadsDir: tmpUploadDir,
      });
      await new Promise((resolve) => attachSrv.listen(0, '127.0.0.1', resolve));
      try {
        const attachPort = attachSrv.address().port;
        const badMimeRes = await requestHttp(
          attachPort,
          'POST',
          '/api/attendance/leave-attachments',
          {
            token: 'token-student',
            body: {
              fileName: 'malware.exe',
              mimeType: 'application/x-msdownload',
              base64Data: Buffer.from('MZ').toString('base64'),
            },
          }
        );
        assert.equal(badMimeRes.status, 400);

        const pdfPayload = Buffer.from('%PDF-1.4\nsurat-dokter-test').toString('base64');
        const upRes = await requestHttp(
          attachPort,
          'POST',
          '/api/attendance/leave-attachments',
          {
            token: 'token-student',
            body: {
              fileName: 'Surat Dokter Adelia.pdf',
              mimeType: 'application/pdf',
              base64Data: pdfPayload,
            },
          }
        );
        assert.equal(upRes.status, 200);
        assert.ok(upRes.body.data.storagePath.startsWith('local-leave/'));
        assert.ok(upRes.body.data.downloadPath.includes('/api/attendance/leave-attachments/file/'));

        // Valid signed download
        const dlRes = await fetch(`http://127.0.0.1:${attachPort}${upRes.body.data.downloadPath}`);
        assert.equal(dlRes.status, 200);
        assert.equal(dlRes.headers.get('content-type'), 'application/pdf');
        const dlText = await dlRes.text();
        assert.ok(dlText.includes('%PDF-1.4'));

        // Wrong token rejected 403
        const badTokUrl = upRes.body.data.downloadPath.replace(/token=[^&]+/, 'token=wrong');
        const badDl = await fetch(`http://127.0.0.1:${attachPort}${badTokUrl}`);
        assert.equal(badDl.status, 403);

        // Other student cannot delete
        const fileId = upRes.body.data.storagePath.slice('local-leave/'.length);
        const delForbidden = await requestHttp(
          attachPort,
          'DELETE',
          `/api/attendance/leave-attachments/${fileId}`,
          { token: 'token-student-2' }
        );
        assert.equal(delForbidden.status, 403);

        // Owner can delete cleanly
        const delOk = await requestHttp(
          attachPort,
          'DELETE',
          `/api/attendance/leave-attachments/${fileId}`,
          { token: 'token-student' }
        );
        assert.equal(delOk.status, 200);
      } finally {
        await new Promise((resolve) => attachSrv.close(resolve));
        fs.rmSync(tmpUploadDir, { recursive: true, force: true });
      }
    } finally {
      await new Promise((resolve) => srv.server.close(resolve));
    }
  });

  it('blocks attendance on ACTIVE session until Asprak explicitly opens QR/code, and locks again on closeAttendanceWindow', async () => {
    const seed = createBaseSeed({
      sessions: {
        sess_open_locked: {
          id: 'sess_open_locked',
          courseName: 'Basis Data',
          courseCode: 'IF202',
          moduleCode: 'RESPONSI',
          moduleTitle: 'RESPONSI AKHIR',
          className: 'Kelas C',
          targetClassCode: 'C',
          laboratoryId: 'lab_c1',
          laboratoryName: 'Lab C1',
          room: 'Lab ABC',
          assistantId: 'asprak_1',
          assistantName: 'Adelia C',
          date: '2026-12-03',
          day: 'Kamis',
          startTime: '08:00',
          endTime: '10:00',
          totalStudents: 6,
          status: 'ACTIVE',
          attendanceOpen: false,
          gracePeriodMinutes: 15,
          fineAmount: 15000,
        },
      },
    });
    const db = createMockDb(seed);
    const auth = {
      async verifyIdToken(token) {
        if (token === 'token-asprak') return { uid: 'asprak_1' };
        if (token === 'token-student') return { uid: 'student_1' };
        throw new Error('bad token');
      },
    };
    const srv = createAttendanceHttpServer({
      db,
      auth,
      nowProvider: () => BASE_NOW_MS,
    });
    await new Promise((resolve) => srv.listen(0, '127.0.0.1', resolve));
    const port = srv.address().port;

    const reqJson = (method, reqPath, token, body) =>
      new Promise((resolve, reject) => {
        const req = http.request(
          {
            hostname: '127.0.0.1',
            port,
            path: reqPath,
            method,
            headers: {
              ...(token ? { Authorization: `Bearer ${token}` } : {}),
              ...(body ? { 'Content-Type': 'application/json' } : {}),
            },
          },
          (res) => {
            const chunks = [];
            res.on('data', (c) => chunks.push(c));
            res.on('end', () => {
              resolve({
                status: res.statusCode,
                body: JSON.parse(Buffer.concat(chunks).toString('utf8')),
              });
            });
          }
        );
        req.on('error', reject);
        if (body) req.write(JSON.stringify(body));
        req.end();
      });

    try {
      // 1. GET status on ACTIVE session with attendanceOpen: false MUST NOT auto-open QR/code
      const initialStatus = await reqJson(
        'GET',
        '/api/attendance/challenge/sess_open_locked',
        'token-asprak'
      );
      assert.equal(initialStatus.status, 200);
      assert.equal(initialStatus.body.data.attendanceOpen, false);
      assert.equal(initialStatus.body.data.challenge, null);

      const challengeSnapBefore = await db
        .collection('attendanceChallenges')
        .doc('sess_open_locked')
        .get();
      assert.equal(challengeSnapBefore.exists, false);

      // 2. Asprak opens attendance explicitly, then locks it -> student rejected even with stale code/QR
      const opened = await reqJson('POST', '/api/attendance/challenge', 'token-asprak', {
        sessionId: 'sess_open_locked',
      });
      assert.equal(opened.status, 200);
      assert.equal(opened.body.data.attendanceOpen, true);
      assert.equal(opened.body.data.session.attendanceOpen, true);

      const locked = await reqJson(
        'POST',
        '/api/attendance/challenge/close',
        'token-asprak',
        { sessionId: 'sess_open_locked' }
      );
      assert.equal(locked.status, 200);
      assert.equal(locked.body.data.attendanceOpen, false);
      assert.equal(locked.body.data.session.status, 'ACTIVE');

      const blockedVerify = await reqJson('POST', '/api/attendance/verify', 'token-student', {
        method: 'QR',
        qrData: opened.body.data.qrPayload,
        location: makeGpsPoint(10, BASE_NOW_MS),
      });
      assert.equal(blockedVerify.status, 409);
      assert.equal(blockedVerify.body.code, 'ATTENDANCE_NOT_OPEN');

      // 3. Asprak re-opens attendance -> student can verify & submit cleanly
      const reopened = await createOrRefreshChallenge({
        db,
        uid: 'asprak_1',
        sessionId: 'sess_open_locked',
        nowMs: BASE_NOW_MS + 1_000,
      });
      assert.equal(reopened.attendanceOpen, true);

      const statusAfterOpen = await getChallengeStatus({
        db,
        uid: 'asprak_1',
        sessionId: 'sess_open_locked',
        nowMs: BASE_NOW_MS + 1_000,
      });
      assert.equal(statusAfterOpen.attendanceOpen, true);
      assert.ok(statusAfterOpen.manualCode);

      const submitOk = await submitAttendance({
        db,
        rateLimiter: createRateLimiter(),
        uid: 'student_1',
        method: 'MANUAL_CODE',
        manualCode: reopened.manualCode,
        sessionId: 'sess_open_locked',
        location: makeGpsPoint(10, BASE_NOW_MS + 2_000),
        nowMs: BASE_NOW_MS + 2_000,
      });
      assert.equal(submitOk.ok, true);

      // 4. Locking attendance directly via closeAttendanceWindow preserves ACTIVE session status
      const pausedDirect = await closeAttendanceWindow({
        db,
        uid: 'asprak_1',
        sessionId: 'sess_open_locked',
        nowMs: BASE_NOW_MS + 3_000,
      });
      assert.equal(pausedDirect.attendanceOpen, false);
      assert.equal(pausedDirect.session.status, 'ACTIVE');
    } finally {
      await new Promise((resolve) => srv.close(resolve));
    }
  });
});
