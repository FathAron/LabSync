const test = require('node:test');
const assert = require('node:assert/strict');

const {
  normalize,
  hasScheduleDetails,
  hasScheduleChanged,
  shouldNotifySessionOpened,
  shouldNotifyLeaveReviewed,
  getAffectedClassNames,
  makeScheduleEventId,
  makeSessionOpenedEventId,
  buildScheduleNotification,
  normalizeMainClass,
  isClassMatching,
} = require('../notificationLogic');

test('normalize trims and compares class/status values consistently', () => {
  assert.equal(normalize(' if-26-a '), 'IF-26-A');
  assert.equal(normalize(null), '');
});

test('hasScheduleDetails ignores an empty session', () => {
  assert.equal(hasScheduleDetails({ status: 'PENDING' }), false);
  assert.equal(hasScheduleDetails({ room: 'Lab 1' }), true);
});

test('new schedule is recognized as a schedule event', () => {
  assert.equal(
    hasScheduleChanged(null, {
      className: 'IF-26-A',
      date: '2026-11-25',
      startTime: '08:00',
      endTime: '10:00',
    }),
    true
  );
});

test('schedule changes are detected for date, time, room, class, and laboratory', () => {
  const previous = {
    courseName: 'Pemrograman Mobile',
    className: 'IF-26-A',
    date: '2026-11-25',
    startTime: '08:00',
    endTime: '10:00',
    room: 'Lab 1',
    laboratoryId: 'lab-a',
    status: 'PENDING',
  };

  assert.equal(
    hasScheduleChanged(previous, { ...previous, status: 'ACTIVE' }),
    false,
    'status-only changes must not be classified as schedule changes'
  );
  assert.equal(
    hasScheduleChanged(previous, { ...previous, startTime: '09:00' }),
    true
  );
  assert.equal(
    hasScheduleChanged(previous, { ...previous, room: 'Lab 2' }),
    true
  );
  assert.equal(
    hasScheduleChanged(previous, { ...previous, className: 'IF-26-B' }),
    true
  );
  assert.equal(
    hasScheduleChanged(previous, { ...previous, laboratoryId: 'lab-b' }),
    true
  );
});

test('session-open notification only fires on a transition into ACTIVE', () => {
  assert.equal(
    shouldNotifySessionOpened({ status: 'PENDING' }, { status: 'ACTIVE' }),
    true
  );
  assert.equal(
    shouldNotifySessionOpened({ status: 'ACTIVE' }, { status: 'ACTIVE' }),
    false
  );
  assert.equal(
    shouldNotifySessionOpened({ status: 'CLOSED' }, { status: 'PENDING' }),
    false
  );
});

test('leave notification only fires when PENDING becomes APPROVED or REJECTED', () => {
  assert.equal(
    shouldNotifyLeaveReviewed({ status: 'PENDING' }, { status: 'APPROVED' }),
    true
  );
  assert.equal(
    shouldNotifyLeaveReviewed({ status: 'PENDING' }, { status: 'REJECTED' }),
    true
  );
  assert.equal(
    shouldNotifyLeaveReviewed({ status: 'APPROVED' }, { status: 'REJECTED' }),
    false
  );
});

test('class changes notify both the previous and the new class', () => {
  assert.deepEqual(
    getAffectedClassNames(
      { className: 'IF-26-A' },
      { className: 'IF-26-B' }
    ),
    ['IF-26-A', 'IF-26-B']
  );
  assert.deepEqual(
    getAffectedClassNames(
      { className: 'if-26-a' },
      { className: 'IF-26-A' }
    ),
    ['IF-26-A']
  );
});

test('schedule and session-open event IDs are stable per Firestore update version', () => {
  assert.equal(
    makeScheduleEventId('session-1', 12345),
    'session-session-1-schedule-12345'
  );
  assert.equal(
    makeSessionOpenedEventId('session-1', 12345),
    'session-session-1-opened-12345'
  );
});

test('schedule notification payload opens the current schedule tab', () => {
  const notification = buildScheduleNotification({
    sessionId: 'session-1',
    session: {
      courseName: 'Pemrograman Mobile',
      moduleCode: 'MOD-02',
      className: 'IF-26-A',
      day: 'Rabu',
      date: '2026-11-25',
      startTime: '08:00',
      endTime: '10:00',
      room: 'Lab 1',
    },
    previousSession: { date: '2026-11-24' },
  });

  assert.equal(notification.title, 'Jadwal Praktikum Diperbarui');
  assert.match(notification.body, /IF-26-A/);
  assert.match(notification.body, /08:00–10:00/);
  assert.deepEqual(notification.data, {
    type: 'SCHEDULE_CHANGED',
    sessionId: 'session-1',
    className: 'IF-26-A',
    url: '/student',
  });
});

test('new schedule notification is labelled as a new schedule', () => {
  const notification = buildScheduleNotification({
    sessionId: 'session-2',
    session: { className: 'IF-26-B', courseName: 'Jaringan Komputer' },
    previousSession: null,
  });

  assert.equal(notification.title, 'Jadwal Praktikum Baru');
});

test('academic class matching: Class A matches sessions in Lab A1 and Lab A2, never Class B', () => {
  // Case 1: Student A with Session A in Lab A1
  assert.equal(isClassMatching('A', 'Kelas A'), true);
  assert.equal(isClassMatching('Kelas A', 'A'), true);
  assert.equal(isClassMatching('A', 'A'), true);
  assert.equal(isClassMatching('Kelas A', 'Kelas A'), true);

  // Case 2: Student A with Session B -> FALSE
  assert.equal(isClassMatching('A', 'Kelas B'), false);
  assert.equal(isClassMatching('Kelas A', 'Kelas B'), false);
  assert.equal(isClassMatching('A', 'B'), false);

  // Case 3: Student B with Session B -> TRUE
  assert.equal(isClassMatching('B', 'Kelas B'), true);
  assert.equal(isClassMatching('Kelas B', 'B'), true);

  // Case 4: Student B with Session A -> FALSE
  assert.equal(isClassMatching('B', 'Kelas A'), false);
  assert.equal(isClassMatching('Kelas B', 'A'), false);

  // Case 5: Student C with Session C -> TRUE
  assert.equal(isClassMatching('C', 'Kelas C'), true);
  assert.equal(isClassMatching('Kelas C', 'C'), true);
  assert.equal(isClassMatching('KELAS C', 'C'), true);
  assert.equal(isClassMatching('Kelas KELAS C', 'C'), true);

  // Strict legacy format separation: IF-26-C MUST NOT match Class C
  assert.equal(normalizeMainClass('IF-26-C'), 'IF-26-C');
  assert.equal(normalizeMainClass('Kelas C'), 'C');
  assert.equal(isClassMatching('C', 'IF-26-C'), false);
  assert.equal(isClassMatching('IF-26-C', 'Kelas C'), false);
  assert.equal(isClassMatching('IF-26-C', 'IF-26-C'), true);
  assert.equal(isClassMatching('IF-26-C', 'Kelas A'), false);
  assert.equal(isClassMatching('IF-26-A', 'Kelas A'), false);
  assert.equal(isClassMatching('', 'C'), false);
  assert.equal(isClassMatching(null, 'C'), false);
});

test('splitBatchByExperienceIds & sendExpoPush isolate mixed EAS experienceId tokens safely', async () => {
  const { splitBatchByExperienceIds, sendExpoPush } = require('../index');

  const mixedBatch = [
    { token: 'ExponentPushToken[adelia-1]' },
    { token: 'ExponentPushToken[aron-1]' },
    { token: 'ExponentPushToken[adelia-2]' },
  ];

  const grouped = splitBatchByExperienceIds(mixedBatch, {
    '@adeliars/labsync': ['ExponentPushToken[adelia-1]', 'ExponentPushToken[adelia-2]'],
    '@fatharon/labsync': ['ExponentPushToken[aron-1]'],
  });

  assert.equal(grouped.length, 2);
  assert.deepEqual(
    grouped[0].map((x) => x.token),
    ['ExponentPushToken[adelia-1]', 'ExponentPushToken[adelia-2]']
  );
  assert.deepEqual(
    grouped[1].map((x) => x.token),
    ['ExponentPushToken[aron-1]']
  );

  // Mock global fetch: batch gabungan ditolak 400 PUSH_TOO_MANY_EXPERIENCE_IDS, lalu sub-batch @adeliars berhasil!
  const originalFetch = global.fetch;
  let calls = 0;
  global.fetch = async (url, init) => {
    calls += 1;
    const body = JSON.parse(init.body);
    if (String(url).includes('/push/getReceipts')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({ data: {} }),
      };
    }
    if (body.length > 2) {
      return {
        ok: false,
        status: 400,
        json: async () => ({
          errors: [
            {
              code: 'PUSH_TOO_MANY_EXPERIENCE_IDS',
              details: {
                '@adeliars/labsync': ['ExponentPushToken[adelia-1]', 'ExponentPushToken[adelia-2]'],
                '@fatharon/labsync': ['ExponentPushToken[aron-1]'],
              },
            },
          ],
        }),
      };
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({
        data: body.map((_, idx) => ({ status: 'ok', id: `ticket-${calls}-${idx}` })),
      }),
    };
  };

  try {
    const res = await sendExpoPush(mixedBatch, {
      title: 'Test',
      body: 'Mixed projects',
      data: { type: 'SESSION_OPENED' },
    });
    assert.equal(res.accepted, 3);
    assert.equal(res.failed, 0);
  } finally {
    global.fetch = originalFetch;
  }
});
