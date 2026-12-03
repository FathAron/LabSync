const DEFAULT_GRACE_PERIOD_MINUTES = 15;
const DEFAULT_FINE_AMOUNT = 10000;

/**
 * Mengonversi tanggal (YYYY-MM-DD) dan jam mulai (HH:mm) Asia/Jakarta (+07:00)
 * menjadi epoch milidetik UTC.
 * - Tugas: Mem-parsing string tanggal dan waktu sesi menjadi timestamp UTC milidetik dengan offset WIB (-7 jam).
 * - Mengurus: Validasi format dan rentang angka tanggal/waktu sesi.
 * - Berkaitan dengan: `evaluatePunctuality` di `lateDetectionEngine.js`.
 */
const parseJakartaSessionStartMs = (dateStr, startTimeStr) => {
  if (typeof dateStr !== 'string' || typeof startTimeStr !== 'string') {
    return null;
  }

  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  const timeMatch = /^(\d{1,2}):(\d{2})/.exec(startTimeStr.trim());
  if (!dateMatch || !timeMatch) return null;

  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const day = Number(dateMatch[3]);
  const hour = Number(timeMatch[1]);
  const minute = Number(timeMatch[2]);

  if (
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31 ||
    hour < 0 ||
    hour > 23 ||
    minute < 0 ||
    minute > 59
  ) {
    return null;
  }

  const utcMs = Date.UTC(year, month - 1, day, hour - 7, minute, 0, 0);
  return Number.isFinite(utcMs) ? utcMs : null;
};

/**
 * Mengevaluasi ketepatan waktu presensi praktikan terhadap jadwal mulai sesi dan masa tenggang.
 * - Tugas: Menentukan status `EXCUSED`, `ON_TIME`, atau `LATE`, menghitung menit keterlambatan, dan menentukan apakah perlu dikenakan denda.
 * - Mengurus: Data waktu mulai sesi, `gracePeriodMinutes`, timestamp presensi, dan status izin yang disetujui.
 * - Berkaitan dengan: `parseJakartaSessionStartMs`, `processAttendanceForFine`, dan `attendanceEngine.js`.
 */
const evaluatePunctuality = ({
  sessionDate,
  sessionStartTime,
  gracePeriodMinutes,
  attendanceTimestampIso,
  hasApprovedLeave = false,
}) => {
  if (hasApprovedLeave) {
    return {
      attendanceStatus: 'EXCUSED',
      lateMinutes: 0,
      shouldFine: false,
      sessionStartAt: null,
      toleranceDeadlineMs: null,
    };
  }

  const grace =
    typeof gracePeriodMinutes === 'number' &&
    Number.isFinite(gracePeriodMinutes) &&
    gracePeriodMinutes >= 0
      ? gracePeriodMinutes
      : DEFAULT_GRACE_PERIOD_MINUTES;

  const sessionStartMs = parseJakartaSessionStartMs(
    sessionDate,
    sessionStartTime
  );
  const attendedMs = Date.parse(attendanceTimestampIso);

  if (sessionStartMs === null || Number.isNaN(attendedMs)) {
    return {
      attendanceStatus: 'ON_TIME',
      lateMinutes: 0,
      shouldFine: false,
      sessionStartAt: null,
      toleranceDeadlineMs: null,
    };
  }

  const toleranceDeadlineMs = sessionStartMs + grace * 60_000;
  if (attendedMs <= toleranceDeadlineMs) {
    return {
      attendanceStatus: 'ON_TIME',
      lateMinutes: 0,
      shouldFine: false,
      sessionStartAt: new Date(sessionStartMs).toISOString(),
      toleranceDeadlineMs,
    };
  }

  const lateMinutes = Math.max(
    1,
    Math.ceil((attendedMs - toleranceDeadlineMs) / 60_000)
  );

  return {
    attendanceStatus: 'LATE',
    lateMinutes,
    shouldFine: true,
    sessionStartAt: new Date(sessionStartMs).toISOString(),
    toleranceDeadlineMs,
  };
};

/**
 * Menentukan nominal denda default dari environment variable atau konstanta bawaan.
 * - Tugas: Membaca `process.env.DEFAULT_FINE_AMOUNT` jika valid dan positif, atau mengembalikan `DEFAULT_FINE_AMOUNT`.
 * - Mengurus: Konfigurasi nominal denda default.
 * - Berkaitan dengan: `processAttendanceForFine` dan `attendanceEngine.js` (`resolveEffectivePolicy`).
 */
const resolveDefaultFineAmount = () => {
  const fromEnv = Number(process.env.DEFAULT_FINE_AMOUNT);
  return Number.isFinite(fromEnv) && fromEnv > 0
    ? Math.round(fromEnv)
    : DEFAULT_FINE_AMOUNT;
};

/**
 * Mengevaluasi presensi terhadap batas grace period dan membuat fineInvoices/${sessionId}_${studentId}
 * secara idempoten (maksimal 1 tagihan per kejadian keterlambatan).
 * - Tugas: Memeriksa izin disetujui, sesi, dan kebijakan laboratorium dalam transaksi Firestore, lalu memperbarui status presensi serta menerbitkan tagihan denda jika terlambat.
 * - Mengurus: Koleksi Firestore `attendance`, `fineInvoices`, `sessions`, `laboratories`, dan `leaveRequests`.
 * - Berkaitan dengan: `evaluatePunctuality`, `resolveDefaultFineAmount`, dan listener `watchAttendance` di `local-notification-backend/index.js`.
 */
const processAttendanceForFine = async ({ db, attendanceId, attendanceData }) => {
  const sessionId = String(attendanceData?.sessionId || '').trim();
  const studentId = String(attendanceData?.studentId || '').trim();
  if (!sessionId || !studentId) {
    return { action: 'SKIPPED_INVALID' };
  }

  const invoiceId = `${sessionId}_${studentId}`;
  const attendanceRef = db.collection('attendance').doc(attendanceId);
  const invoiceRef = db.collection('fineInvoices').doc(invoiceId);
  const sessionRef = db.collection('sessions').doc(sessionId);

  return db.runTransaction(async (tx) => {
    const leaveQuery = db
      .collection('leaveRequests')
      .where('sessionId', '==', sessionId)
      .where('studentId', '==', studentId)
      .where('status', '==', 'APPROVED')
      .limit(1);

    const [leaveSnap, sessionSnap, existingInvoiceSnap] = await Promise.all([
      tx.get(leaveQuery),
      tx.get(sessionRef),
      tx.get(invoiceRef),
    ]);

    const nowIso = new Date().toISOString();

    if (!leaveSnap.empty) {
      tx.update(attendanceRef, {
        status: 'EXCUSED',
        attendanceStatus: 'EXCUSED',
        lateMinutes: 0,
      });

      if (
        existingInvoiceSnap.exists &&
        existingInvoiceSnap.get('status') !== 'PAID'
      ) {
        tx.update(invoiceRef, {
          status: 'WAIVED',
          updatedAt: nowIso,
        });
      }

      return { action: 'EXCUSED', invoiceId };
    }

    if (!sessionSnap.exists) {
      return { action: 'SKIPPED_NO_SESSION', invoiceId };
    }

    const sessionData = sessionSnap.data() || {};
    const laboratoryId = String(
      attendanceData.laboratoryId || sessionData.laboratoryId || ''
    ).trim();

    let labData = {};
    if (laboratoryId) {
      const labSnap = await tx.get(
        db.collection('laboratories').doc(laboratoryId)
      );
      if (labSnap.exists) {
        labData = labSnap.data() || {};
      }
    }

    const gracePeriodMinutes =
      typeof sessionData.gracePeriodMinutes === 'number' &&
      Number.isFinite(sessionData.gracePeriodMinutes)
        ? sessionData.gracePeriodMinutes
        : typeof labData.gracePeriodMinutes === 'number' &&
          Number.isFinite(labData.gracePeriodMinutes)
        ? labData.gracePeriodMinutes
        : DEFAULT_GRACE_PERIOD_MINUTES;

    const amount =
      typeof sessionData.fineAmount === 'number' &&
      Number.isFinite(sessionData.fineAmount) &&
      sessionData.fineAmount > 0
        ? Math.round(sessionData.fineAmount)
        : typeof labData.fineAmount === 'number' &&
          Number.isFinite(labData.fineAmount) &&
          labData.fineAmount > 0
        ? Math.round(labData.fineAmount)
        : resolveDefaultFineAmount();

    const attendanceTimestamp = String(
      attendanceData.timestamp || nowIso
    ).trim();

    const evaluation = evaluatePunctuality({
      sessionDate: sessionData.date,
      sessionStartTime: sessionData.startTime,
      gracePeriodMinutes,
      attendanceTimestampIso: attendanceTimestamp,
      hasApprovedLeave: false,
    });

    if (!evaluation.shouldFine) {
      tx.update(attendanceRef, {
        attendanceStatus: 'ON_TIME',
        lateMinutes: 0,
      });
      return { action: 'ON_TIME', invoiceId };
    }

    if (existingInvoiceSnap.exists) {
      tx.update(attendanceRef, {
        attendanceStatus: 'LATE',
        lateMinutes: evaluation.lateMinutes,
        fineInvoiceId: invoiceId,
      });
      return { action: 'ALREADY_EXISTS', invoiceId };
    }

    const sessionTitle =
      [sessionData.courseName, sessionData.moduleCode]
        .filter(Boolean)
        .join(' - ') ||
      String(sessionData.moduleTitle || 'Sesi Praktikum');

    const invoiceDoc = {
      id: invoiceId,
      sessionId,
      sessionTitle,
      courseCode: String(sessionData.courseCode || ''),
      courseName: String(sessionData.courseName || ''),
      laboratoryId,
      laboratoryName: String(
        labData.name ||
          sessionData.laboratoryName ||
          sessionData.room ||
          'Laboratorium'
      ),
      studentId,
      studentNim: String(attendanceData.studentNim || ''),
      studentName: String(attendanceData.studentName || 'Praktikan'),
      className: String(
        attendanceData.className || sessionData.className || ''
      ),
      attendanceId,
      attendanceTimestamp,
      sessionStartAt: evaluation.sessionStartAt || nowIso,
      gracePeriodMinutes,
      lateMinutes: evaluation.lateMinutes,
      amount,
      status: 'UNPAID',
      latestOrderId: null,
      paidAt: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    tx.set(invoiceRef, invoiceDoc);
    tx.update(attendanceRef, {
      attendanceStatus: 'LATE',
      lateMinutes: evaluation.lateMinutes,
      fineInvoiceId: invoiceId,
    });

    return { action: 'FINE_CREATED', invoiceId, invoice: invoiceDoc };
  });
};

/**
 * Membebaskan tagihan denda dan menandai presensi sebagai EXCUSED
 * saat izin praktikan disetujui (APPROVED).
 * - Tugas: Mengubah status tagihan `fineInvoices` yang belum dibayar menjadi `WAIVED` dan memperbarui atau membuat dokumen `attendance` berstatus `EXCUSED`.
 * - Mengurus: Transaksi Firestore pada koleksi `fineInvoices` dan `attendance`.
 * - Berkaitan dengan: Listener `watchLeaveRequests` di `local-notification-backend/index.js` dan fitur persetujuan izin.
 */
const handleApprovedLeaveExemption = async ({ db, leaveData }) => {
  const sessionId = String(leaveData?.sessionId || '').trim();
  const studentId = String(leaveData?.studentId || '').trim();
  if (!sessionId || !studentId) return;

  const docId = `${sessionId}_${studentId}`;
  const invoiceRef = db.collection('fineInvoices').doc(docId);
  const attendanceRef = db.collection('attendance').doc(docId);
  const nowIso = new Date().toISOString();

  await db.runTransaction(async (tx) => {
    const [invoiceSnap, attendanceSnap] = await Promise.all([
      tx.get(invoiceRef),
      tx.get(attendanceRef),
    ]);

    if (invoiceSnap.exists && invoiceSnap.get('status') !== 'PAID') {
      tx.update(invoiceRef, {
        status: 'WAIVED',
        updatedAt: nowIso,
      });
    }

    if (attendanceSnap.exists) {
      tx.update(attendanceRef, {
        status: 'EXCUSED',
        attendanceStatus: 'EXCUSED',
        lateMinutes: 0,
      });
    } else if (leaveData?.studentName || leaveData?.className) {
      tx.set(attendanceRef, {
        id: docId,
        sessionId,
        studentId,
        studentNim: String(leaveData.studentNim || ''),
        studentName: String(leaveData.studentName || ''),
        className: String(leaveData.className || ''),
        timestamp: String(leaveData.reviewedAt || nowIso),
        attendedAt: '-',
        status: 'EXCUSED',
        attendanceStatus: 'EXCUSED',
        lateMinutes: 0,
        notes: 'Izin disetujui asisten',
        verifiedByServer: true,
      });
    }
  });
};

module.exports = {
  DEFAULT_GRACE_PERIOD_MINUTES,
  DEFAULT_FINE_AMOUNT,
  resolveDefaultFineAmount,
  parseJakartaSessionStartMs,
  evaluatePunctuality,
  processAttendanceForFine,
  handleApprovedLeaveExemption,
};
