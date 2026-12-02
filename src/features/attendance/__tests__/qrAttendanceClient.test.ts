import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseLabSyncQrPayload } from '../utils/qrPayload';
import {
  canStudentAttendSession,
  readRecord,
  readSession,
} from '../../student/studentUtils';

describe('LabSync 2.0 Frontend QR Attendance Contracts', () => {
  it('parses valid LabSync QR URIs and JSON payloads cleanly', () => {
    const uri = 'labsync://attendance?v=2&s=session_abc123&t=randomToken_1234567890abcdef';
    assert.deepEqual(parseLabSyncQrPayload(uri), {
      sessionId: 'session_abc123',
      qrToken: 'randomToken_1234567890abcdef',
    });

    const jsonPayload = JSON.stringify({
      v: 2,
      sessionId: 'sess_xyz',
      token: 'secure_token_9876543210',
    });
    assert.deepEqual(parseLabSyncQrPayload(jsonPayload), {
      sessionId: 'sess_xyz',
      qrToken: 'secure_token_9876543210',
    });
  });

  it('rejects unrelated QR URLs, short tokens, and corrupted payloads', () => {
    assert.equal(parseLabSyncQrPayload('https://example.com/qr?s=1&t=1234567890123456'), null);
    assert.equal(parseLabSyncQrPayload('labsync://attendance?s=sess_1&t=short'), null);
    assert.equal(parseLabSyncQrPayload(''), null);
    assert.equal(parseLabSyncQrPayload('not-valid-qr'), null);
  });

  it('preserves attendanceStatus and lateMinutes in studentUtils.readRecord', () => {
    const parsed = readRecord({
      id: 'sess_1_uid_1',
      sessionId: 'sess_1',
      studentId: 'uid_1',
      timestamp: '2026-12-01T01:25:00.000Z',
      attendanceStatus: 'LATE',
      lateMinutes: 10,
      status: 'Hadir',
      notes: 'QR verified',
    });

    assert.ok(parsed);
    assert.equal(parsed?.attendanceStatus, 'LATE');
    assert.equal(parsed?.lateMinutes, 10);
    assert.equal(parsed?.status, 'Hadir');
  });

  it('requires attendanceOpen === true alongside ACTIVE status before allowing student attendance', () => {
    const activeLocked = readSession({
      id: 'sess_dec3',
      status: 'ACTIVE',
      courseName: 'Basis Data',
      date: '2026-12-03',
    });
    assert.ok(activeLocked);
    assert.equal(activeLocked?.attendanceOpen, false);
    assert.equal(canStudentAttendSession(activeLocked, false), false);

    const activeOpened = readSession({
      id: 'sess_dec3',
      status: 'ACTIVE',
      attendanceOpen: true,
      courseName: 'Basis Data',
      date: '2026-12-03',
    });
    assert.ok(activeOpened);
    assert.equal(activeOpened?.attendanceOpen, true);
    assert.equal(canStudentAttendSession(activeOpened, false), true);
    assert.equal(canStudentAttendSession(activeOpened, true), false);

    const pendingOpenedFlag = readSession({
      id: 'sess_pending',
      status: 'PENDING',
      attendanceOpen: true,
      courseName: 'Basis Data',
    });
    assert.equal(canStudentAttendSession(pendingOpenedFlag, false), false);
  });
});
