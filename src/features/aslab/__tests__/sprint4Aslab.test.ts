import assert from 'node:assert/strict';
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
  CSV_HEADERS,
  createCsvTemplate,
  normalizeCsvHeader,
  parseCsvRecords,
  validateBulkImportRow,
  type ReviewRow,
} from '../utils/csvBulkUtils';
import {
  buildAslabDashboardData,
  getJakartaPeriodRange,
} from '../utils/dashboardUtils';

const makeLab = (overrides: Partial<Laboratory> = {}): Laboratory => ({
  id: 'lab1',
  name: 'Lab C1',
  courseCode: 'PPK101',
  courseName: 'Praktikum PPK',
  locationName: 'Gedung E Lt 2',
  latitude: -7.05,
  longitude: 110.44,
  radiusMeters: 50,
  gracePeriodMinutes: 15,
  aslabId: 'aslab1',
  assistantIds: [],
  studentIds: [],
  createdAt: '2026-11-01T00:00:00.000Z',
  updatedAt: '2026-11-01T00:00:00.000Z',
  ...overrides,
});

const makeUser = (overrides: Partial<UserProfile> = {}): UserProfile => ({
  uid: 'stu1',
  id: 'stu1',
  email: 'stu1@students.undip.ac.id',
  name: 'Praktikan Satu',
  role: 'student',
  nim: '24060124100001',
  className: 'C',
  class: 'C',
  avatar: 'PS',
  createdAt: '2026-11-01T00:00:00.000Z',
  updatedAt: '2026-11-01T00:00:00.000Z',
  ...overrides,
});

test('createCsvTemplate generates three separate templates for lab, student, and asprak', () => {
  const labTpl = createCsvTemplate('laboratory');
  const stuTpl = createCsvTemplate('student');
  const asprakTpl = createCsvTemplate('asprak');

  assert.equal(labTpl, CSV_HEADERS.laboratory.join(','));
  assert.equal(stuTpl, CSV_HEADERS.student.join(','));
  assert.equal(asprakTpl, CSV_HEADERS.asprak.join(','));
  assert.ok(labTpl.includes('courseCode'));
  assert.ok(labTpl.includes('gracePeriodMinutes'));
});

test('parseCsvRecords handles BOM, CRLF, quoted commas, and skips blank rows', () => {
  const raw =
    '\uFEFFNama Lab,Kode Matkul,Nama Mata Kuliah,Lokasi,Lat,Lng,Radius\r\n' +
    '"Lab C1, Sayap Barat",PPK101,"Pemrograman Platform Khusus",Gedung E,-7.05,110.44,60\r\n' +
    '\r\n' +
    ',,,,,,\r\n';
  const records = parseCsvRecords(raw);
  assert.equal(records.length, 2);
  assert.deepEqual(records[0].map(normalizeCsvHeader), [
    'name',
    'courseCode',
    'courseName',
    'locationName',
    'latitude',
    'longitude',
    'radiusMeters',
  ]);
  assert.equal(records[1][0], 'Lab C1, Sayap Barat');
});

test('validateBulkImportRow enforces required lab fields, ranges, and duplicate prevention', () => {
  const existingLab = makeLab({ id: 'lab_existing', name: 'Lab C1', courseCode: 'PPK101' });

  const missingRow: ReviewRow = {
    id: 'r1',
    values: { name: 'Lab C2', latitude: '-7.05', longitude: '110.44', radiusMeters: '5' },
    accepted: false,
    denied: false,
    saved: false,
  };
  const resMissing = validateBulkImportRow({
    row: missingRow,
    kind: 'laboratory',
    selectedLab: null,
    laboratories: [existingLab],
    userPool: [],
    allRows: [missingRow],
  });
  assert.ok(resMissing.errors.some((e) => e.includes('Kode mata kuliah')));
  assert.ok(resMissing.errors.some((e) => e.includes('Lokasi laboratorium')));
  assert.ok(resMissing.errors.some((e) => e.includes('Radius harus antara 10')));

  const dupDbRow: ReviewRow = {
    id: 'r2',
    values: {
      name: 'Lab C1',
      courseCode: 'PPK101',
      courseName: 'PPK',
      locationName: 'Gedung E',
      latitude: '-7.05',
      longitude: '110.44',
      radiusMeters: '50',
      gracePeriodMinutes: '15',
    },
    accepted: false,
    denied: false,
    saved: false,
  };
  const resDupDb = validateBulkImportRow({
    row: dupDbRow,
    kind: 'laboratory',
    selectedLab: null,
    laboratories: [existingLab],
    userPool: [],
    allRows: [dupDbRow],
  });
  assert.ok(resDupDb.errors.some((e) => e.includes('sudah ada pada mata kuliah ini')));

  const batchAccepted: ReviewRow = {
    id: 'r3',
    values: {
      name: 'Lab C2',
      courseCode: 'PPK101',
      courseName: 'PPK',
      locationName: 'Gedung E',
      latitude: '-7.05',
      longitude: '110.44',
      radiusMeters: '50',
      gracePeriodMinutes: '15',
    },
    accepted: true,
    denied: false,
    saved: false,
  };
  const batchDup: ReviewRow = {
    ...batchAccepted,
    id: 'r4',
    accepted: false,
  };
  const resBatchDup = validateBulkImportRow({
    row: batchDup,
    kind: 'laboratory',
    selectedLab: null,
    laboratories: [existingLab],
    userPool: [],
    allRows: [batchAccepted, batchDup],
  });
  assert.ok(resBatchDup.errors.some((e) => e.includes('Duplikat laboratorium')));
});

test('validateBulkImportRow prevents duplicate student across same course and role mismatch for asprak', () => {
  const lab1 = makeLab({ id: 'lab1', name: 'Lab C1', courseCode: 'PPK101', studentIds: ['stu1'] });
  const lab2 = makeLab({ id: 'lab2', name: 'Lab C2', courseCode: 'PPK101', studentIds: [] });

  const stu1 = makeUser({ uid: 'stu1', nim: '240601001' });
  const stu2 = makeUser({ uid: 'stu2', nim: '240601002', email: 'stu2@students.undip.ac.id' });
  const aslabUser = makeUser({
    uid: 'aslab1',
    role: 'assistant',
    assistantRole: 'aslab',
    nim: '1001',
    email: 'aslab@labsync.id',
  });
  const asprakUser = makeUser({
    uid: 'asprak1',
    role: 'assistant',
    assistantRole: 'asprak',
    nim: '1002',
    email: 'asprak@labsync.id',
  });

  const conflictStudent = validateBulkImportRow({
    row: { id: 's1', values: { nim: '240601001', email: '', uid: '' }, accepted: false, denied: false, saved: false },
    kind: 'student',
    selectedLab: lab2,
    laboratories: [lab1, lab2],
    userPool: [stu1, stu2],
    allRows: [],
  });
  assert.ok(conflictStudent.errors.some((e) => e.includes('Lab C1')));

  const validStudent = validateBulkImportRow({
    row: { id: 's2', values: { nim: '240601002', email: '', uid: '' }, accepted: false, denied: false, saved: false },
    kind: 'student',
    selectedLab: lab2,
    laboratories: [lab1, lab2],
    userPool: [stu1, stu2],
    allRows: [],
  });
  assert.equal(validStudent.errors.length, 0);
  assert.equal(validStudent.matchedUser?.uid, 'stu2');

  const wrongAsprak = validateBulkImportRow({
    row: { id: 'a1', values: { nim: '', email: 'aslab@labsync.id', uid: '' }, accepted: false, denied: false, saved: false },
    kind: 'asprak',
    selectedLab: lab2,
    laboratories: [lab1, lab2],
    userPool: [aslabUser, asprakUser],
    allRows: [],
  });
  assert.ok(wrongAsprak.errors.some((e) => e.includes('bukan akun Asprak')));
});

test('getJakartaPeriodRange and buildAslabDashboardData aggregate labs, attendance, and finances accurately', () => {
  // 2026-12-01 10:00 WIB = 2026-12-01T03:00:00.000Z
  const nowMs = Date.parse('2026-12-01T03:00:00.000Z');
  const daily = getJakartaPeriodRange('daily', nowMs);
  assert.equal(daily.label, 'Harian');
  assert.equal(new Date(daily.startMs).toISOString(), '2026-11-30T17:00:00.000Z');

  const lab1 = makeLab({ id: 'lab1', studentIds: ['stu1', 'stu2'], assistantIds: ['asprak1'] });
  const lab2 = makeLab({ id: 'lab2', name: 'Lab C2', studentIds: ['stu2'], assistantIds: [] });

  const sessions: Session[] = [
    {
      id: 'sess1',
      classId: 'cls1',
      className: 'C',
      class: 'C',
      courseCode: 'PPK101',
      courseName: 'PPK',
      moduleCode: 'M1',
      moduleTitle: 'Modul 1',
      day: 'Selasa',
      date: '2026-12-01',
      time: '08:00 - 10:00 WIB',
      startTime: '08:00',
      endTime: '10:00',
      room: 'Lab C1',
      laboratoryId: 'lab1',
      laboratoryName: 'Lab C1',
      assistantId: 'asprak1',
      assistantName: 'Asprak 1',
      totalStudents: 2,
      status: 'ACTIVE',
      openedAt: '08:00 WIB',
      closedAt: null,
      notes: '',
      createdAt: '2026-12-01T01:00:00.000Z',
      updatedAt: '2026-12-01T01:00:00.000Z',
    },
  ];

  const attendanceList: AttendanceRecord[] = [
    {
      id: 'sess1_stu1',
      sessionId: 'sess1',
      studentId: 'stu1',
      studentName: 'Stu 1',
      studentNim: '1',
      className: 'C',
      timestamp: '2026-12-01T01:20:00.000Z',
      attendedAt: '08:20 WIB',
      status: 'Hadir',
      attendanceStatus: 'LATE',
      notes: '',
    },
    {
      id: 'sess1_stu2',
      sessionId: 'sess1',
      studentId: 'stu2',
      studentName: 'Stu 2',
      studentNim: '2',
      className: 'C',
      timestamp: '2026-12-01T01:00:00.000Z',
      attendedAt: '08:00 WIB',
      status: 'EXCUSED',
      attendanceStatus: 'EXCUSED',
      notes: '',
    },
  ];

  const invoices: FineInvoice[] = [
    {
      id: 'sess1_stu1',
      sessionId: 'sess1',
      sessionTitle: 'PPK - M1',
      courseCode: 'PPK101',
      courseName: 'PPK',
      laboratoryId: 'lab1',
      laboratoryName: 'Lab C1',
      studentId: 'stu1',
      studentNim: '1',
      studentName: 'Stu 1',
      className: 'C',
      attendanceId: 'sess1_stu1',
      attendanceTimestamp: '2026-12-01T01:20:00.000Z',
      sessionStartAt: '2026-12-01T01:00:00.000Z',
      gracePeriodMinutes: 15,
      lateMinutes: 5,
      amount: 10000,
      status: 'PAID',
      paidAt: '2026-12-01T02:00:00.000Z',
      createdAt: '2026-12-01T01:20:00.000Z',
      updatedAt: '2026-12-01T02:00:00.000Z',
    },
    {
      id: 'sess1_stu3',
      sessionId: 'sess1',
      sessionTitle: 'PPK - M1',
      courseCode: 'PPK101',
      courseName: 'PPK',
      laboratoryId: 'lab1',
      laboratoryName: 'Lab C1',
      studentId: 'stu3',
      studentNim: '3',
      studentName: 'Stu 3',
      className: 'C',
      attendanceId: 'sess1_stu3',
      attendanceTimestamp: '2026-12-01T01:25:00.000Z',
      sessionStartAt: '2026-12-01T01:00:00.000Z',
      gracePeriodMinutes: 15,
      lateMinutes: 10,
      amount: 15000,
      status: 'UNPAID',
      paidAt: null,
      createdAt: '2026-12-01T01:25:00.000Z',
      updatedAt: '2026-12-01T01:25:00.000Z',
    },
  ];

  const transactions: PaymentTransaction[] = [
    {
      orderId: 'ORD-1',
      invoiceId: 'sess1_stu1',
      studentId: 'stu1',
      sessionId: 'sess1',
      amount: 10000,
      provider: 'midtrans_sandbox',
      status: 'success',
      paidAt: '2026-12-01T02:00:00.000Z',
      createdAt: '2026-12-01T01:55:00.000Z',
      updatedAt: '2026-12-01T02:00:00.000Z',
    },
  ];

  const data = buildAslabDashboardData({
    laboratories: [lab1, lab2],
    sessions,
    students: [makeUser({ uid: 'stu1' }), makeUser({ uid: 'stu2' })],
    asprakUsers: [makeUser({ uid: 'asprak1', role: 'assistant', assistantRole: 'asprak' })],
    attendanceList,
    invoices,
    transactions,
    period: 'daily',
    nowMs,
  });

  assert.equal(data.totalLabs, 2);
  assert.equal(data.activeLabsCount, 1);
  assert.equal(data.idleLabsCount, 1);
  assert.equal(data.assignedStudentsCount, 2);
  assert.equal(data.assignedAsprakCount, 1);
  assert.equal(data.sessionHistory[0].presentCount, 1);
  assert.equal(data.finance.paidAmount, 10000);
  assert.equal(data.finance.unpaidAmount, 15000);
  assert.equal(data.finance.totalFineAmount, 25000);
  assert.equal(data.finance.successTransactionsCount, 1);
});
