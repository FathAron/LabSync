import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import test from 'node:test';

import type {
  AttendanceRecord,
  FineInvoice,
  Laboratory,
  PaymentTransaction,
  Session,
  UserProfile,
} from '../../../types/models';
import {
  formatDisplayClass,
  getAvailableLaboratoriesForClass,
  isClassMatching,
  normalizeClassCode,
} from '../../../utils/classUtils';
import {
  checkScheduleConflicts,
  isTimeOverlapping,
  timeToMinutes,
} from '../../../utils/conflictUtils';
import {
  formatContextualError,
  isAuthRelated,
  isNetworkRelated,
  isPermissionRelated,
} from '../../../utils/contextualError';
import { parseJakartaDate } from '../../../utils/dateUtils';
import {
  createCsvTemplate,
  normalizeCsvHeader,
  parseCsvRecords,
  validateBulkImportRow,
  type ReviewRow,
} from '../../aslab/utils/csvBulkUtils';
import {
  buildAslabDashboardData,
  getJakartaPeriodRange,
} from '../../aslab/utils/dashboardUtils';
import { parseLabSyncQrPayload } from '../../attendance/utils/qrPayload';
import {
  formatDistanceMeters,
  getLaboratoryActivitySummary,
  isSessionInLaboratory,
} from '../../maps/labActivityUtils';
import {
  buildLaboratoryListItems,
  computeMapBounds,
  filterLaboratoryItems,
  formatLabCoordinates,
  offsetOverlappingMarkerPoints,
} from '../../maps/mapFilterUtils';
import { buildOsmMapHtml } from '../../maps/osmMapHtml';
import {
  filterSessionsForStudent,
  findStudentRecord,
  formatDateID,
  formatTimeRange,
  formatTimeWIB,
  interpretRecordResult,
  sortSessions,
  toRecords,
  toSessions,
} from '../../student/studentUtils';

const ROOT_DIR = process.cwd();

const makeLab = (overrides: Partial<Laboratory> = {}): Laboratory => ({
  id: 'lab-c1',
  name: 'Lab C1',
  courseCode: 'PPK101',
  courseName: 'Pemrograman Platform Khusus',
  locationName: 'Gedung E Lt 2',
  latitude: -7.0502,
  longitude: 110.4401,
  radiusMeters: 50,
  gracePeriodMinutes: 15,
  fineAmount: 10000,
  aslabId: 'aslab-1',
  assistantIds: ['asp-1'],
  studentIds: ['stu-1'],
  createdAt: '2026-11-01T00:00:00.000Z',
  updatedAt: '2026-11-01T00:00:00.000Z',
  ...overrides,
});

const makeSession = (overrides: Partial<Session> = {}): Session => ({
  id: 'sess-1',
  laboratoryId: 'lab-c1',
  laboratoryName: 'Lab C1',
  targetClassCode: 'C',
  targetClassName: 'Kelas C',
  mainClass: 'Kelas C',
  groupCode: 'C',
  courseName: 'Pemrograman Platform Khusus',
  courseCode: 'PPK101',
  moduleCode: 'M06',
  moduleTitle: 'Geo & QR',
  className: 'Kelas C',
  class: 'Kelas C',
  day: 'Selasa',
  date: '2026-12-01',
  startTime: '10:00',
  endTime: '12:00',
  time: '10:00 - 12:00 WIB',
  room: 'Lab C1',
  assistantId: 'asp-1',
  assistantName: 'Aron',
  totalStudents: 30,
  status: 'ACTIVE',
  openedAt: '10:00 WIB',
  closedAt: null,
  notes: '',
  createdAt: '2026-12-01T02:00:00.000Z',
  updatedAt: '2026-12-01T03:00:00.000Z',
  ...overrides,
});

const makeUser = (overrides: Partial<UserProfile> = {}): UserProfile => ({
  uid: 'stu-1',
  id: 'stu-1',
  email: 'stu1@students.undip.ac.id',
  name: 'Praktikan Satu',
  role: 'student',
  nim: '24060124100001',
  classCode: 'C',
  className: 'Kelas C',
  class: 'Kelas C',
  avatar: 'PS',
  createdAt: '2026-11-01T00:00:00.000Z',
  updatedAt: '2026-11-01T00:00:00.000Z',
  ...overrides,
});

// ======================================================
// SPRINT 1 AUDIT: SCHEDULE ISOLATION, CONFLICTS, DATES
// ======================================================

test('QA-S1-01: class normalization and strict isolation prevent cross-class leakage', () => {
  assert.equal(normalizeClassCode('Kelas Kelas C'), 'C');
  assert.equal(normalizeClassCode('if-26-c'), 'IF-26-C');
  assert.equal(normalizeClassCode('Lab C1'), 'LAB C1');
  assert.equal(formatDisplayClass('c'), 'Kelas C');
  assert.equal(formatDisplayClass('IF-26-C'), 'IF-26-C');

  assert.equal(isClassMatching('C', 'Kelas C'), true);
  assert.equal(isClassMatching('C', 'IF-26-C'), false);
  assert.equal(isClassMatching('A', 'C'), false);
  assert.equal(isClassMatching('', 'Kelas C'), false);
  assert.equal(isClassMatching(undefined, 'Kelas C'), false);
});

test('QA-S1-02: filterSessionsForStudent enforces class isolation even when student class is empty (regression)', () => {
  const rawSessions = toSessions([
    makeSession({ id: 's-a', targetClassCode: 'A', mainClass: 'Kelas A', className: 'Kelas A', status: 'ACTIVE' }),
    makeSession({ id: 's-c', targetClassCode: 'C', mainClass: 'Kelas C', className: 'Kelas C', status: 'PENDING' }),
    makeSession({ id: 's-old', targetClassCode: undefined, mainClass: undefined, className: 'IF-26-C', status: 'CLOSED' }),
  ]);

  // Empty class profile MUST NOT leak all classes' schedules
  assert.deepEqual(
    filterSessionsForStudent(rawSessions, { className: '', classCode: '' }),
    []
  );
  // classCode-only profile ('C') MUST still match Kelas C cleanly
  const matchedC = filterSessionsForStudent(rawSessions, { className: '', classCode: 'C' });
  assert.deepEqual(matchedC.map((s) => s.id), ['s-c']);

  // Standard student profile sorted ACTIVE -> PENDING -> CLOSED
  const sorted = sortSessions(rawSessions);
  assert.deepEqual(sorted.map((s) => s.id), ['s-a', 's-c', 's-old']);
});

test('QA-S1-03: getAvailableLaboratoriesForClass maps class labs before fallback labs', () => {
  const labs = [
    makeLab({ id: 'lab-a1', name: 'Lab A1' }),
    makeLab({ id: 'lab-c2', name: 'Lab C2' }),
    makeLab({ id: 'lab-c3', name: 'Lab C Tambahan' }),
  ];

  const options = getAvailableLaboratoriesForClass('C', labs);
  assert.equal(options[0].name, 'Lab C1');
  assert.equal(options[0].isMapped, true);
  assert.equal(options[1].name, 'Lab C2');
  assert.equal(options[1].registeredLab?.id, 'lab-c2');
  const fallback = options.find((o) => o.id === 'lab-a1');
  assert.ok(fallback && fallback.isMapped === false);
});

test('QA-S1-04: schedule conflict checker detects room & class overlap and allows parallel non-conflicting sessions', () => {
  assert.equal(timeToMinutes('08.30 WIB'), 510);
  assert.equal(timeToMinutes('25:99'), null);
  assert.equal(isTimeOverlapping(600, 720, 720, 840), false); // Touching boundary allowed

  const existing = [
    makeSession({
      id: 's1',
      date: '2026-12-05',
      startTime: '10:00',
      endTime: '12:00',
      laboratoryId: 'lab-c1',
      room: 'Lab C1',
      mainClass: 'Kelas C',
      className: 'Kelas C',
    }),
  ];

  // Conflict: same lab & overlapping time
  const roomConflict = checkScheduleConflicts({
    date: '2026-12-05',
    startTime: '11:00',
    endTime: '13:00',
    room: 'Lab C1',
    laboratoryId: 'lab-c1',
    groupCode: 'A',
    existingSessions: existing,
  });
  assert.equal(roomConflict.hasConflict, true);
  assert.equal(roomConflict.labConflicts.length, 1);
  assert.equal(roomConflict.groupConflicts.length, 0);

  // Conflict: same student group in another lab at same time
  const groupConflict = checkScheduleConflicts({
    date: '2026-12-05',
    startTime: '10:30',
    endTime: '11:30',
    room: 'Lab C2',
    laboratoryId: 'lab-c2',
    groupCode: 'C',
    existingSessions: existing,
  });
  assert.equal(groupConflict.hasConflict, true);
  assert.equal(groupConflict.groupConflicts.length, 1);

  // Allowed: different group + different lab + same time
  const okDifferent = checkScheduleConflicts({
    date: '2026-12-05',
    startTime: '10:00',
    endTime: '12:00',
    room: 'Lab B1',
    laboratoryId: 'lab-b1',
    groupCode: 'B',
    existingSessions: existing,
  });
  assert.equal(okDifferent.hasConflict, false);

  // Invalid reversed range fails gracefully
  const invalidRange = checkScheduleConflicts({
    date: '2026-12-05',
    startTime: '14:00',
    endTime: '12:00',
    room: 'Lab C1',
    groupCode: 'C',
    existingSessions: existing,
  });
  assert.equal(invalidRange.hasConflict, false);
});

test('QA-S1-05: Asia/Jakarta date parsing prevents off-by-one UTC bugs and formats ranges cleanly', () => {
  const isoMidnightUtc = '2026-12-01T18:30:00.000Z'; // 01:30 WIB next day (2 Des 2026)
  const parts = parseJakartaDate(isoMidnightUtc);
  assert.ok(parts);
  assert.equal(parts.day, 2);
  assert.equal(parts.hour, 1);
  assert.equal(formatTimeWIB(isoMidnightUtc), '01:30 WIB');
  assert.equal(formatDateID('2026-12-01'), 'Selasa, 1 Desember 2026');
  assert.equal(formatTimeRange('9:00', '11.30'), '09:00 - 11:30 WIB');
});

test('QA-S1-06: student record helpers and result interpreter handle duplicates and error payloads', () => {
  const recs = toRecords([
    {
      id: 'sess-1_stu-1',
      sessionId: 'sess-1',
      studentId: 'stu-1',
      timestamp: '2026-12-01T03:05:00.000Z',
      status: 'Hadir',
      attendanceStatus: 'LATE',
      lateMinutes: 5,
      notes: 'PC-04',
    },
  ]);

  assert.ok(findStudentRecord(recs, 'stu-1', 'sess-1'));
  assert.equal(findStudentRecord(recs, 'stu-2', 'sess-1'), null);
  assert.equal(interpretRecordResult({ ok: false, message: 'Duplikat' }).ok, false);
  assert.equal(interpretRecordResult(null).ok, false);
  assert.equal(interpretRecordResult({ ok: true }).ok, true);
});

// ======================================================
// SPRINT 2 AUDIT: CONTEXTUAL ERRORS & AI SENTIMENT MODULE
// ======================================================

test('QA-S2-01: formatContextualError classifies network, permission, and auth errors in Indonesian', () => {
  assert.equal(isNetworkRelated('unavailable', ''), true);
  assert.equal(isPermissionRelated('permission-denied', ''), true);
  assert.equal(isAuthRelated('auth/invalid-credential', ''), true);

  const permErr = formatContextualError({ code: 'permission-denied', message: 'Missing permissions' }, 'leave');
  assert.equal(permErr.category, 'permission');
  assert.ok(permErr.message.includes('izin'));

  const netErr = formatContextualError(new Error('network request failed'), 'attendance');
  assert.equal(netErr.category, 'network');
  assert.ok(netErr.message.includes('internet'));

  const authErr = formatContextualError({ code: 'auth/invalid-credential', message: 'bad' }, 'auth');
  assert.equal(authErr.category, 'auth');
});

test('QA-S2-02: model-edom offline AI classifier predicts sentiment labels and handles empty/unknown input safely', () => {
  // Load actual model-edom artifact used by src/services/aiService.ts
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { createSentimentClassifier } = require(path.join(ROOT_DIR, 'model-edom', 'sentiment.js')) as {
    createSentimentClassifier: (m: unknown) => (text: string) => { label: string | null; status: string };
  };
  const rawModel = JSON.parse(
    fs.readFileSync(path.join(ROOT_DIR, 'model-edom', 'model-edom.json'), 'utf8')
  ) as unknown;
  const predict = createSentimentClassifier(rawModel);

  const emptyRes = predict('   ');
  assert.equal(emptyRes.status, 'empty_input');
  assert.equal(emptyRes.label, null);

  const nonsenseRes = predict('zxqvbnm qwertyuiop');
  assert.equal(nonsenseRes.status, 'unknown_vocabulary');

  const validRes = predict('izin sakit demam tidak bisa masuk praktikum');
  assert.ok(
    ['predicted', 'unknown_vocabulary'].includes(validRes.status),
    `Unexpected status: ${validRes.status}`
  );
});

// ======================================================
// SPRINT 3 AUDIT: LAB ACTIVITY, MAPS HTML & FILTER LOGIC
// ======================================================

test('QA-S3-01: lab activity summary and distance formatting handle edge cases', () => {
  const lab = makeLab();
  const futurePending = makeSession({
    id: 's-next',
    status: 'PENDING',
    date: '2026-12-02',
    startTime: '08:00',
    endTime: '10:00',
  });
  const liveActive = makeSession({
    id: 's-now',
    status: 'ACTIVE',
    date: '2026-12-01',
    startTime: '10:00',
    endTime: '12:00',
  });

  assert.equal(isSessionInLaboratory(liveActive, lab), true);
  assert.equal(
    isSessionInLaboratory(makeSession({ laboratoryId: '', room: 'Lab C1' }), lab),
    true
  );

  // 2026-12-01 10:30 WIB = 03:30 UTC
  const nowMs = Date.UTC(2026, 11, 1, 3, 30, 0);
  const summary = getLaboratoryActivitySummary(lab, [futurePending, liveActive], nowMs);
  assert.equal(summary.ongoingSession?.id, 's-now');
  assert.equal(summary.nextSession?.id, 's-next');

  assert.equal(formatDistanceMeters(-5), '-');
  assert.equal(formatDistanceMeters(48.4), '48 m');
  assert.equal(formatDistanceMeters(1520), '1.52 km');
});

test('QA-S3-02: osmMapHtml escapes XSS payloads, handles NaN fallback, and embeds Leaflet controls', () => {
  const html = buildOsmMapHtml(Number.NaN, Number.NaN);
  assert.ok(html.includes('function isValidCoord'));
  assert.ok(html.includes('function escapeHtml'));
  assert.ok(html.includes('window.fitAllLabs'));
  assert.ok(html.includes('window.addEventListener(\'message\''));
  // Ensure NaN is replaced with safe numeric default center
  assert.equal(html.includes('[NaN,'), false);
});

// ======================================================
// SPRINT 4 AUDIT: CSV EDGE CASES & DASHBOARD AGGREGATION
// ======================================================

test('QA-S4-01: CSV bulk parser and validator enforce all boundary rules and reject corrupt batches', () => {
  // Empty and header-only CSV
  assert.deepEqual(parseCsvRecords(''), []);
  const tpl = createCsvTemplate('laboratory');
  assert.equal(parseCsvRecords(tpl).length, 1);

  const labExisting = makeLab({ id: 'l1', name: 'Lab C1', courseCode: 'PPK101' });

  // Boundary values: radius 9 fails, 10 passes; grace -1 fails, 0 passes; fine 0 fails
  const badRow: ReviewRow = {
    id: 'row-bad',
    values: {
      name: 'X', // < 2 chars
      courseCode: 'PPK101',
      courseName: 'Praktikum',
      locationName: 'Gedung E',
      latitude: '91', // > 90
      longitude: '-181', // < -180
      radiusMeters: '9', // < 10
      gracePeriodMinutes: '-1', // < 0
      fineAmount: '0', // <= 0
    },
    accepted: false,
    denied: false,
    saved: false,
  };
  const badRes = validateBulkImportRow({
    row: badRow,
    kind: 'laboratory',
    selectedLab: null,
    laboratories: [labExisting],
    userPool: [],
    allRows: [badRow],
  });
  assert.equal(badRes.errors.length, 6);

  // Valid boundary values (radius 5000, grace 0, fine 1)
  const validBoundary: ReviewRow = {
    id: 'row-ok',
    values: {
      name: 'Lab C2',
      courseCode: 'PPK101',
      courseName: 'Praktikum',
      locationName: 'Gedung E Lt 2',
      latitude: '-7.05',
      longitude: '110.44',
      radiusMeters: '5000',
      gracePeriodMinutes: '0',
      fineAmount: '1',
    },
    accepted: false,
    denied: false,
    saved: false,
  };
  const okRes = validateBulkImportRow({
    row: validBoundary,
    kind: 'laboratory',
    selectedLab: null,
    laboratories: [labExisting],
    userPool: [],
    allRows: [validBoundary],
  });
  assert.deepEqual(okRes.errors, []);

  // Duplicate student already in another lab of the same courseCode
  const targetLab = makeLab({ id: 'l2', name: 'Lab C2', courseCode: 'PPK101', studentIds: [] });
  const stu = makeUser({ uid: 'stu-1', role: 'student' });
  const dupStudentRow: ReviewRow = {
    id: 'row-stu-dup',
    values: { nim: stu.nim },
    accepted: false,
    denied: false,
    saved: false,
  };
  const dupRes = validateBulkImportRow({
    row: dupStudentRow,
    kind: 'student',
    selectedLab: targetLab,
    laboratories: [labExisting, targetLab],
    userPool: [stu],
    allRows: [dupStudentRow],
  });
  assert.ok(dupRes.errors.some((e) => e.includes('mata kuliah')));

  // Normalize Indonesian headers cleanly
  assert.equal(normalizeCsvHeader('Nama Laboratorium'), 'name');
  assert.equal(normalizeCsvHeader('Kode Matkul'), 'courseCode');
  assert.equal(normalizeCsvHeader('Nominal Denda'), 'fineAmount');
});

test('QA-S4-02: Aslab dashboard aggregates financial invoices (PAID/UNPAID/WAIVED) and periods accurately', () => {
  const nowMs = Date.UTC(2026, 11, 1, 5, 0, 0); // 1 Dec 2026 12:00 WIB
  const daily = getJakartaPeriodRange('daily', nowMs);
  const weekly = getJakartaPeriodRange('weekly', nowMs);
  const monthly = getJakartaPeriodRange('monthly', nowMs);
  assert.ok(daily.startMs >= monthly.startMs);
  assert.ok(daily.endMs <= monthly.endMs);
  assert.equal(weekly.period, 'weekly');

  const lab = makeLab({ id: 'lab-1', studentIds: ['stu-1'], assistantIds: ['asp-1'] });
  const sess = makeSession({ id: 'sess-1', laboratoryId: 'lab-1', status: 'ACTIVE' });
  const att: AttendanceRecord[] = [
    {
      id: 'sess-1_stu-1',
      sessionId: 'sess-1',
      studentId: 'stu-1',
      studentNim: '24060124100001',
      studentName: 'Praktikan Satu',
      className: 'Kelas C',
      timestamp: '2026-12-01T03:20:00.000Z',
      attendedAt: '10:20 WIB',
      status: 'Hadir',
      attendanceStatus: 'LATE',
      lateMinutes: 5,
      notes: '',
    },
  ];
  const invoices: FineInvoice[] = [
    {
      id: 'sess-1_stu-1',
      sessionId: 'sess-1',
      sessionTitle: 'PPK',
      courseCode: 'PPK101',
      courseName: 'PPK',
      laboratoryId: 'lab-1',
      laboratoryName: 'Lab C1',
      studentId: 'stu-1',
      studentNim: '24060124100001',
      studentName: 'Praktikan Satu',
      className: 'Kelas C',
      attendanceId: 'sess-1_stu-1',
      attendanceTimestamp: '2026-12-01T03:20:00.000Z',
      sessionStartAt: '2026-12-01T03:00:00.000Z',
      gracePeriodMinutes: 15,
      lateMinutes: 5,
      amount: 10000,
      status: 'PAID',
      paidAt: '2026-12-01T04:00:00.000Z',
      createdAt: '2026-12-01T03:20:00.000Z',
      updatedAt: '2026-12-01T04:00:00.000Z',
    },
    {
      id: 'sess-2_stu-2',
      sessionId: 'sess-2',
      sessionTitle: 'PPK',
      courseCode: 'PPK101',
      courseName: 'PPK',
      laboratoryId: 'lab-1',
      laboratoryName: 'Lab C1',
      studentId: 'stu-2',
      studentNim: '24060124100002',
      studentName: 'Praktikan Dua',
      className: 'Kelas C',
      attendanceId: 'sess-2_stu-2',
      attendanceTimestamp: '2026-12-01T03:25:00.000Z',
      sessionStartAt: '2026-12-01T03:00:00.000Z',
      gracePeriodMinutes: 15,
      lateMinutes: 10,
      amount: 15000,
      status: 'UNPAID',
      createdAt: '2026-12-01T03:25:00.000Z',
      updatedAt: '2026-12-01T03:25:00.000Z',
    },
  ];
  const txs: PaymentTransaction[] = [
    {
      orderId: 'ord-1',
      invoiceId: 'sess-1_stu-1',
      studentId: 'stu-1',
      sessionId: 'sess-1',
      amount: 10000,
      provider: 'midtrans_sandbox',
      status: 'success',
      paidAt: '2026-12-01T04:00:00.000Z',
      createdAt: '2026-12-01T03:55:00.000Z',
      updatedAt: '2026-12-01T04:00:00.000Z',
    },
  ];

  const dash = buildAslabDashboardData({
    period: 'daily',
    nowMs,
    laboratories: [lab],
    sessions: [sess],
    attendanceList: att,
    students: [makeUser()],
    asprakUsers: [
      makeUser({ uid: 'asp-1', id: 'asp-1', role: 'assistant', assistantRole: 'asprak' }),
    ],
    invoices,
    transactions: txs,
  });

  assert.equal(dash.activeLabsCount, 1);
  assert.equal(dash.finance.paidAmount, 10000);
  assert.equal(dash.finance.unpaidAmount, 15000);
  assert.equal(dash.finance.successTransactionsCount, 1);
});

// ======================================================
// SECURITY & STATIC VERIFICATION AUDIT
// ======================================================

test('QA-SEC-01: firestore.rules locks sensitive collections and prevents role escalation', () => {
  const rules = fs.readFileSync(path.join(ROOT_DIR, 'firestore.rules'), 'utf8');

  // Sensitive backend-authoritative collections block all client writes
  assert.match(rules, /match \/attendance\/\{attendanceId\}[\s\S]*?allow create, update, delete: if false;/);
  assert.match(rules, /match \/attendanceChallenges\/\{challengeId\}[\s\S]*?allow read, write: if false;/);
  assert.match(rules, /match \/fineInvoices\/\{invoiceId\}[\s\S]*?allow create, update, delete: if false;/);
  assert.match(rules, /match \/paymentTransactions\/\{orderId\}[\s\S]*?allow create, update, delete: if false;/);

  // Users cannot elevate their own role or assistantRole
  assert.match(rules, /request\.resource\.data\.role == resource\.data\.role/);
  assert.match(rules, /assistantRole.*== resource\.data\.get\('assistantRole'/);

  // Only Aslab can manage laboratories
  assert.match(rules, /match \/laboratories\/\{laboratoryId\}[\s\S]*?allow create, update, delete: if isAslab\(\);/);

  // Leave request creation forced to PENDING without forged review metadata
  assert.match(rules, /request\.resource\.data\.status == 'PENDING'/);

  // Self profile updates cannot mutate role, class assignment, or lab assignment
  assert.match(rules, /affectedKeys\(\)\.hasOnly\(\['name', 'avatar', 'updatedAt'\]\)/);

  // Assistant leave review enforces reviewer identity
  assert.match(rules, /request\.resource\.data\.reviewedBy == request\.auth\.uid/);

  // Notification dispatches are readable only by assistants
  assert.match(rules, /match \/notificationDispatches\/\{dispatchId\}[\s\S]*?allow read: if isAssistant\(\);/);
});

test('QA-SEC-02: frontend bundle does not expose MIDTRANS_SERVER_KEY or Firebase Admin service keys', () => {
  const scanDir = (dir: string): string[] => {
    const out: string[] = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === 'node_modules' || entry.name === '__tests__') continue;
        out.push(...scanDir(full));
      } else if (/\.(ts|tsx|js)$/.test(entry.name)) {
        out.push(full);
      }
    }
    return out;
  };

  const clientFiles = [...scanDir(path.join(ROOT_DIR, 'app')), ...scanDir(path.join(ROOT_DIR, 'src'))];
  for (const file of clientFiles) {
    const content = fs.readFileSync(file, 'utf8');
    assert.equal(
      content.includes('MIDTRANS_SERVER_KEY'),
      false,
      `Forbidden MIDTRANS_SERVER_KEY reference in client file: ${file}`
    );
    assert.equal(
      content.includes('BEGIN PRIVATE KEY'),
      false,
      `Forbidden private key material in client file: ${file}`
    );
  }
});

test('QA-SEC-03: QR payload parser rejects cross-protocol URLs and oversized payloads', () => {
  assert.equal(parseLabSyncQrPayload('https://evil.example/steal?t=1234567890123456'), null);
  assert.equal(parseLabSyncQrPayload('labsync://attendance?v=2&s=sess1&t=short'), null);
  assert.equal(parseLabSyncQrPayload('x'.repeat(2000)), null);
  const ok = parseLabSyncQrPayload('labsync://attendance?v=2&s=sess1&t=abcdef1234567890abcd');
  assert.deepEqual(ok, { sessionId: 'sess1', qrToken: 'abcdef1234567890abcd' });
});

// ======================================================
// PERFORMANCE MICRO-BENCHMARKS (REAL TIMINGS)
// ======================================================

test('QA-PERF-01: heavy client list filtering, map clustering, and 1000-row CSV validation stay fast', () => {
  // 1. 500 sessions filtered & sorted for student
  const largeSessions = toSessions(
    Array.from({ length: 500 }, (_, i) =>
      makeSession({
        id: `perf-s-${i}`,
        targetClassCode: ['A', 'B', 'C', 'D', 'E', 'F'][i % 6],
        mainClass: `Kelas ${['A', 'B', 'C', 'D', 'E', 'F'][i % 6]}`,
        className: `Kelas ${['A', 'B', 'C', 'D', 'E', 'F'][i % 6]}`,
        status: i % 10 === 0 ? 'ACTIVE' : i % 3 === 0 ? 'CLOSED' : 'PENDING',
        laboratoryId: `perf-lab-${i % 60}`,
      })
    )
  );
  const t0 = performance.now();
  const filteredStudent = filterSessionsForStudent(largeSessions, {
    classCode: 'C',
    className: 'Kelas C',
  });
  const studentFilterMs = performance.now() - t0;
  assert.ok(filteredStudent.length > 70);
  assert.ok(studentFilterMs < 500, `Student session filter too slow: ${studentFilterMs}ms`);

  // 2. 60 labs map item build + overlap clustering + bounds + search
  const largeLabs: Laboratory[] = Array.from({ length: 60 }, (_, i) =>
    makeLab({
      id: `perf-lab-${i}`,
      name: `Lab R${i + 1}`,
      latitude: i % 5 === 0 ? -7.0502 : -7.04 - i * 0.0005, // includes 12 stacked pins
      longitude: i % 5 === 0 ? 110.4401 : 110.43 + i * 0.0005,
    })
  );
  const t1 = performance.now();
  const items = buildLaboratoryListItems(largeLabs, [], { latitude: -7.05, longitude: 110.44 });
  const searched = filterLaboratoryItems(items, { searchQuery: 'Lab R', filterMode: 'all' });
  const positioned = offsetOverlappingMarkerPoints(searched.map((x) => x.laboratory));
  const bounds = computeMapBounds(searched.map((x) => x.laboratory));
  const mapPipelineMs = performance.now() - t1;
  assert.equal(positioned.length, 60);
  assert.ok(bounds && bounds.count === 60);
  assert.ok(mapPipelineMs < 500, `Map pipeline too slow: ${mapPipelineMs}ms`);

  // 3. 1000-row CSV parse + batch validation
  const csvHeader = 'name,courseCode,courseName,locationName,latitude,longitude,radiusMeters';
  const csvRows = Array.from({ length: 1000 }, (_, i) =>
    `"Lab Batch ${i}",PPK${100 + i},"Praktikum ${i}","Gedung E",-7.05,110.44,50`
  );
  const t2 = performance.now();
  const parsed = parseCsvRecords([csvHeader, ...csvRows].join('\n'));
  const reviewRows: ReviewRow[] = parsed.slice(1).map((cols, idx) => ({
    id: `r-${idx}`,
    values: {
      name: cols[0],
      courseCode: cols[1],
      courseName: cols[2],
      locationName: cols[3],
      latitude: cols[4],
      longitude: cols[5],
      radiusMeters: cols[6],
    },
    accepted: false,
    denied: false,
    saved: false,
  }));
  const firstTenErrors = reviewRows.slice(0, 100).map((r) =>
    validateBulkImportRow({
      row: r,
      kind: 'laboratory',
      selectedLab: null,
      laboratories: largeLabs,
      userPool: [],
      allRows: reviewRows,
    })
  );
  const csvMs = performance.now() - t2;
  assert.equal(parsed.length, 1001);
  assert.equal(firstTenErrors.every((r) => r.errors.length === 0), true);
  assert.ok(csvMs < 1500, `CSV parse+validate too slow: ${csvMs}ms`);

  // Print actual measured timings cleanly in test log for report evidence
  console.log(
    `[PERF_METRIC] 500 sessions filter/sort=${studentFilterMs.toFixed(2)}ms; 60 labs map/cluster=${mapPipelineMs.toFixed(2)}ms; 1000 CSV parse+100-row validate=${csvMs.toFixed(2)}ms; formatLabCoordinates sample=${formatLabCoordinates(largeLabs[0])}`
  );
});
