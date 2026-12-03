const fs = require('fs');
const os = require('os');
const path = require('path');
const {
  cert,
  applicationDefault,
  getApps,
  initializeApp,
} = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');

const {
  processAttendanceForFine,
  handleApprovedLeaveExemption,
} = require('./lateDetectionEngine');
const { createPaymentHttpServer } = require('./paymentServer');

const {
  normalize,
  hasScheduleChanged,
  shouldNotifySessionOpened,
  shouldNotifyLeaveReviewed,
  getAffectedClassNames,
  makeScheduleEventId,
  makeSessionOpenedEventId,
  buildScheduleNotification,
  isClassMatching,
} = require('./notificationLogic');

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const EXPO_RECEIPTS_URL = 'https://exp.host/--/api/v2/push/getReceipts';
const DISPATCH_COLLECTION = 'notificationDispatches';
const MAX_MESSAGES_PER_REQUEST = 100;
const REQUEST_TIMEOUT_MS = 20_000;
const STALE_SENDING_LOCK_MS = 5 * 60 * 1000;

let db;
let adminAuth;

/**
 * Mengubah objek error atau nilai apa pun menjadi pesan string yang aman untuk log.
 * - Tugas: Mengambil `error.message` jika bertipe `Error`, atau mengonversi ke string.
 * - Mengurus: Format pesan error di seluruh modul backend notifikasi.
 * - Berkaitan dengan: Logging error pada watcher Firestore dan pengiriman push Expo.
 */
const errorMessage = (error) =>
  error instanceof Error ? error.message : String(error);

/**
 * Memvalidasi apakah string merupakan format Expo Push Token yang sah.
 * - Tugas: Menguji kecocokan string terhadap pola `ExpoPushToken[...]` atau `ExponentPushToken[...]`.
 * - Mengurus: Filter token perangkat sebelum pengiriman notifikasi.
 * - Berkaitan dengan: `getTokensFromUser` di `local-notification-backend/index.js`.
 */
const isExpoToken = (token) =>
  typeof token === 'string' &&
  /^(Expo(nent)?PushToken)\[[^\]]+\]$/.test(token.trim());

/**
 * Mencoba membaca file env jika belum diatur di environment sistem.
 * - Tugas: Memuat pasangan key-value dari `.env` lokal atau root ke `process.env` tanpa menimpa variabel yang sudah ada.
 * - Mengurus: Variabel lingkungan (`process.env`, termasuk fallback `FIREBASE_PROJECT_ID`).
 * - Berkaitan dengan: `initializeFirebase` di `local-notification-backend/index.js`.
 */
const tryLoadEnvFiles = () => {
  const candidateFiles = [
    path.resolve(__dirname, '.env'),
    path.resolve(__dirname, '../.env.local'),
    path.resolve(__dirname, '../.env'),
  ];

  for (const envPath of candidateFiles) {
    if (fs.existsSync(envPath)) {
      try {
        const content = fs.readFileSync(envPath, 'utf8');
        for (const line of content.split('\n')) {
          const trimmed = line.trim();
          if (!trimmed || trimmed.startsWith('#')) continue;
          const equalIndex = trimmed.indexOf('=');
          if (equalIndex > 0) {
            const key = trimmed.slice(0, equalIndex).trim();
            const value = trimmed.slice(equalIndex + 1).trim().replace(/^["']|["']$/g, '');
            if (!process.env[key]) {
              process.env[key] = value;
            }
            if (key === 'EXPO_PUBLIC_FIREBASE_PROJECT_ID' && !process.env.FIREBASE_PROJECT_ID) {
              process.env.FIREBASE_PROJECT_ID = value;
            }
          }
        }
      } catch {
        // Abaikan jika gagal membaca file env opsional
      }
    }
  }
};

/**
 * Mencari kredensial service account JSON jika tersedia di folder atau env.
 * - Tugas: Memeriksa path dari environment variable atau nama file JSON umum lalu mem-parsing isinya.
 * - Mengurus: Pembacaan file kredensial Firebase Admin SDK.
 * - Berkaitan dengan: `initializeFirebase` di `local-notification-backend/index.js`.
 */
const findServiceAccount = () => {
  const envPath =
    process.env.GOOGLE_APPLICATION_CREDENTIALS ||
    process.env.FIREBASE_SERVICE_ACCOUNT_PATH;

  if (envPath && fs.existsSync(envPath)) {
    try {
      return JSON.parse(fs.readFileSync(envPath, 'utf8'));
    } catch {
      // Abaikan jika parsing gagal
    }
  }

  const directNames = [
    'service-account.json',
    'serviceAccountKey.json',
    'serviceAccount.json',
    'firebase-service-account.json',
  ];

  for (const name of directNames) {
    const localFile = path.resolve(__dirname, name);
    if (fs.existsSync(localFile)) {
      try {
        return JSON.parse(fs.readFileSync(localFile, 'utf8'));
      } catch {
        // Abaikan
      }
    }
    const parentFile = path.resolve(__dirname, '..', name);
    if (fs.existsSync(parentFile)) {
      try {
        return JSON.parse(fs.readFileSync(parentFile, 'utf8'));
      } catch {
        // Abaikan
      }
    }
  }

  return null;
};

/**
 * Menginisialisasi Firebase Admin SDK beserta instance Firestore dan Auth.
 * - Tugas: Memuat file env, memilih kredensial Service Account atau ADC, menginisialisasi app Firebase jika belum ada, dan mengisi `db` serta `adminAuth`.
 * - Mengurus: Instance global `db` (Firestore) dan `adminAuth` (Firebase Auth).
 * - Berkaitan dengan: `tryLoadEnvFiles`, `findServiceAccount`, dan `start()` di `local-notification-backend/index.js`.
 */
const initializeFirebase = () => {
  tryLoadEnvFiles();

  const projectId =
    process.env.FIREBASE_PROJECT_ID ||
    process.env.GCLOUD_PROJECT ||
    process.env.GOOGLE_CLOUD_PROJECT ||
    'labsync-b6934';

  const serviceAccount = findServiceAccount();

  let credential;
  let authType = '';
  if (serviceAccount) {
    credential = cert(serviceAccount);
    authType = `Service Account (${serviceAccount.client_email || 'loaded'})`;
  } else {
    credential = applicationDefault();
    authType = 'Application Default Credentials (ADC)';
  }

  const app =
    getApps().length > 0
      ? getApps()[0]
      : initializeApp({
          credential,
          projectId,
        });

  db = getFirestore(app);
  adminAuth = getAuth(app);
  return { projectId, authType };
};

/**
 * Mengambil push token aktif untuk satu akun praktikan.
 * - Tugas: Membaca subkoleksi `pushTokens` yang aktif serta fallback field token langsung pada dokumen user.
 * - Mengurus: Data token Expo dari Firestore `users/{uid}/pushTokens` dan `users/{uid}`.
 * - Berkaitan dengan: `isExpoToken`, `getTokensForClassNames`, dan `getTokensForStudent`.
 */
const getTokensFromUser = async (userDoc) => {
  const userRef = userDoc.ref || db.collection('users').doc(userDoc.id);
  const snapshot = await userRef.collection('pushTokens').get();

  const tokens = snapshot.docs
    .filter((tokenDoc) => tokenDoc.get('enabled') !== false)
    .map((tokenDoc) => ({
      token: String(tokenDoc.get('token') || '').trim(),
      tokenRef: tokenDoc.ref,
    }))
    .filter((item) => isExpoToken(item.token));

  // Fallback jika token tersimpan langsung di dokumen user
  const userData = typeof userDoc.data === 'function' ? userDoc.data() : userDoc;
  const directToken = String(userData?.pushToken || userData?.expoPushToken || '').trim();
  if (isExpoToken(directToken) && !tokens.some((t) => t.token === directToken)) {
    tokens.push({
      token: directToken,
      tokenRef: userRef,
    });
  }

  return tokens;
};

/**
 * Mengambil push tokens untuk seluruh praktikan yang cocok dengan kelas target.
 * - Tugas: Memfilter user non-asisten yang kelasnya cocok dengan `classNames`, lalu mengumpulkan token unik yang valid.
 * - Mengurus: Koleksi Firestore `users` dan deduplikasi daftar push token penerima.
 * - Berkaitan dengan: `isClassMatching`, `getTokensFromUser`, `handleSessionOpened`, dan `handleSessionScheduleChanged`.
 */
const getTokensForClassNames = async (classNames) => {
  const targetClasses = (classNames || [])
    .map((c) => String(c ?? '').trim())
    .filter(Boolean);

  if (targetClasses.length === 0) return [];

  // Ambil semua praktikan (role student atau praktikan, abaikan assistant)
  const usersSnapshot = await db.collection('users').get();

  const matchingUsers = [];
  for (const userDoc of usersSnapshot.docs) {
    const user = userDoc.data();
    const role = String(user.role || '').toLowerCase();
    if (role === 'assistant') continue;
    if (role && role !== 'student' && role !== 'praktikan') continue;

    const candidateUserClasses = [user.classCode, user.className, user.class]
      .map((c) => String(c ?? '').trim())
      .filter(Boolean);

    const isRecipient = targetClasses.some((tc) =>
      candidateUserClasses.some((sc) => isClassMatching(sc, tc))
    );

    if (isRecipient) {
      matchingUsers.push({ id: userDoc.id, ref: userDoc.ref, data: user });
    }
  }

  console.log(`\n[TARGET USERS]\nTarget class: ${targetClasses.join(', ')}\nMatching users: ${matchingUsers.length}`);

  const tokens = [];
  const seenTokens = new Set();
  let usersMissingTokens = 0;

  for (const userItem of matchingUsers) {
    const userTokens = await getTokensFromUser(userItem);
    if (userTokens.length > 0) {
      for (const item of userTokens) {
        if (!seenTokens.has(item.token)) {
          seenTokens.add(item.token);
          tokens.push(item);
        }
      }
    } else {
      usersMissingTokens += 1;
    }
  }

  console.log(`\n[PUSH TOKEN]\nValid tokens found: ${tokens.length}\nMissing tokens: ${usersMissingTokens}`);

  return tokens;
};

/**
 * Mengambil daftar push token aktif untuk satu mahasiswa berdasarkan UID.
 * - Tugas: Membaca dokumen user di Firestore, memastikan bukan asisten, lalu memanggil `getTokensFromUser`.
 * - Mengurus: Data token notifikasi per individu di koleksi `users`.
 * - Berkaitan dengan: `getTokensFromUser`, `handleLeaveReviewed`, `handleFineCreated`, dan `paymentServer.js`.
 */
const getTokensForStudent = async (uid) => {
  if (!uid) return [];

  const userDoc = await db.collection('users').doc(uid).get();
  if (!userDoc.exists) return [];
  const role = String(userDoc.get('role') || '').toLowerCase();
  if (role === 'assistant') return [];

  return getTokensFromUser(userDoc);
};

/**
 * Melakukan pengecekan Expo Push Receipts untuk memverifikasi penerimaan oleh FCM/APNs.
 * - Tugas: Mengirim daftar `ticketIds` ke endpoint `EXPO_RECEIPTS_URL` dan menghitung jumlah terkirim serta gagal.
 * - Mengurus: Komunikasi HTTP ke layanan Expo Receipts dan pelaporan status pengiriman.
 * - Berkaitan dengan: `sendExpoPush` di `local-notification-backend/index.js`.
 */
const verifyExpoReceipts = async (ticketIds) => {
  if (!ticketIds || ticketIds.length === 0) {
    return { delivered: 0, failed: 0, errors: [] };
  }

  try {
    const response = await fetch(EXPO_RECEIPTS_URL, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ ids: ticketIds }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    if (!response.ok) {
      return { delivered: ticketIds.length, failed: 0, errors: [] };
    }

    const json = await response.json();
    const receipts = json.data || {};

    let delivered = 0;
    let failed = 0;
    const errors = [];

    for (const ticketId of ticketIds) {
      const receipt = receipts[ticketId];
      if (!receipt) {
        // Receipt belum siap/pending di Expo service
        delivered += 1;
        continue;
      }

      if (receipt.status === 'ok') {
        delivered += 1;
      } else if (receipt.status === 'error') {
        failed += 1;
        errors.push({
          ticketId,
          code: receipt.details?.error || 'UNKNOWN',
          message: receipt.message || 'Receipt error from FCM/APNs',
        });
      }
    }

    return { delivered, failed, errors };
  } catch (error) {
    // Non-fatal, jika request receipt gagal cukup log peringatan
    return { delivered: ticketIds.length, failed: 0, errors: [errorMessage(error)] };
  }
};

/**
 * Memisahkan batch token berdasarkan kelompok `experienceId` dari respons error Expo
 * `PUSH_TOO_MANY_EXPERIENCE_IDS` agar satu project token tidak menggagalkan project lain.
 * - Tugas: Mengelompokkan token penerima berdasarkan peta `details` error dari Expo.
 * - Mengurus: Struktur array batch token pengiriman push notification.
 * - Berkaitan dengan: `sendExpoPushBatch` di `local-notification-backend/index.js`.
 */
const splitBatchByExperienceIds = (batch, details = {}) => {
  const tokenToGroup = new Map();
  if (details && typeof details === 'object') {
    for (const [expId, tokenList] of Object.entries(details)) {
      if (Array.isArray(tokenList)) {
        for (const t of tokenList) {
          tokenToGroup.set(String(t), expId);
        }
      }
    }
  }

  if (tokenToGroup.size === 0) {
    return batch.map((item) => [item]);
  }

  const groups = new Map();
  for (const item of batch) {
    const groupKey = tokenToGroup.get(item.token) || `single:${item.token}`;
    if (!groups.has(groupKey)) groups.set(groupKey, []);
    groups.get(groupKey).push(item);
  }
  return Array.from(groups.values());
};

/**
 * Mengirim satu batch pesan Expo Push dan memproses tiket per token.
 * - Tugas: Mengirim payload ke `EXPO_PUSH_URL`, memecah batch jika terjadi campuran `experienceId`, serta menonaktifkan token `DeviceNotRegistered` di Firestore.
 * - Mengurus: API Expo Push Service dan status `enabled` pada dokumen `pushTokens` di Firestore.
 * - Berkaitan dengan: `splitBatchByExperienceIds` dan `sendExpoPush`.
 */
const sendExpoPushBatch = async (batch, notification, allowSplit = true) => {
  const messages = batch.map((item) => ({
    to: item.token,
    title: notification.title,
    body: notification.body,
    data: notification.data,
    priority: 'high',
    channelId: 'default',
  }));

  console.log(`\n[EXPO REQUEST]\nMessages prepared: ${messages.length}`);

  let response;
  try {
    response = await fetch(EXPO_PUSH_URL, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(messages),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    console.log('Expo response received: true');
  } catch (networkErr) {
    console.error('[EXPO REQUEST] Network failure:', errorMessage(networkErr));
    throw new Error(`Koneksi ke Expo Push Service gagal: ${errorMessage(networkErr)}`);
  }

  let result;
  try {
    result = await response.json();
  } catch {
    throw new Error(`Expo Push Service mengembalikan respons tidak valid (HTTP ${response.status}).`);
  }

  if (!response.ok) {
    const mixedProjectErr = Array.isArray(result.errors)
      ? result.errors.find((e) => e?.code === 'PUSH_TOO_MANY_EXPERIENCE_IDS')
      : null;

    if (allowSplit && mixedProjectErr && batch.length > 1) {
      const subBatches = splitBatchByExperienceIds(batch, mixedProjectErr.details);
      console.warn(
        `[EXPO SPLIT] Memecah ${batch.length} token campuran project menjadi ${subBatches.length} batch terpisah.`
      );
      let splitAccepted = 0;
      let splitFailed = 0;
      const splitErrors = [];
      const splitTicketIds = [];

      for (const subBatch of subBatches) {
        try {
          const subRes = await sendExpoPushBatch(subBatch, notification, false);
          splitAccepted += subRes.accepted;
          splitFailed += subRes.failed;
          splitErrors.push(...subRes.errors);
          splitTicketIds.push(...subRes.ticketIds);
        } catch (subErr) {
          splitFailed += subBatch.length;
          splitErrors.push({ code: 'BATCH_ERROR', message: errorMessage(subErr) });
        }
      }

      return {
        accepted: splitAccepted,
        failed: splitFailed,
        errors: splitErrors,
        ticketIds: splitTicketIds,
      };
    }

    throw new Error(
      `Expo HTTP ${response.status}: ${JSON.stringify(result.errors || result)}`
    );
  }

  let accepted = 0;
  let failed = 0;
  const errors = [];
  const ticketIds = [];
  const tickets = Array.isArray(result.data)
    ? result.data
    : result.data
      ? [result.data]
      : [];

  for (let index = 0; index < batch.length; index += 1) {
    const ticket = tickets[index];

    if (ticket?.status === 'ok') {
      accepted += 1;
      if (ticket.id) {
        ticketIds.push(ticket.id);
      }
      continue;
    }

    failed += 1;
    const code = ticket?.details?.error || 'UNKNOWN';
    const msg = ticket?.message || 'Push notification ditolak oleh Expo.';
    errors.push({ code, message: msg });
    console.error(`[EXPO TICKET ERROR] Token #${index}: ${code} - ${msg}`);

    if (code === 'DeviceNotRegistered') {
      try {
        await batch[index].tokenRef.set(
          {
            enabled: false,
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
        console.log(`[TOKEN DEACTIVATED] Token tidak terdaftar dinonaktifkan: ${batch[index].token.slice(0, 15)}...`);
      } catch {
        // Abaikan jika gagal update flag
      }
    }
  }

  console.log(`\n[EXPO TICKET]\nAccepted: ${accepted}\nRejected: ${failed}`);
  return { accepted, failed, errors, ticketIds };
};

/**
 * Mengirim notifikasi ke Expo Push Service dengan format payload Android yang optimal.
 * - Tugas: Membagi daftar token menjadi batch maksimal `MAX_MESSAGES_PER_REQUEST`, mengirimkannya, lalu memverifikasi receipt setelah jeda singkat.
 * - Mengurus: Pengiriman batch push notification dan agregasi hasil `accepted`/`failed`.
 * - Berkaitan dengan: `sendExpoPushBatch`, `verifyExpoReceipts`, dan `dispatchNotification`.
 */
const sendExpoPush = async (tokens, notification) => {
  let accepted = 0;
  let failed = 0;
  const errors = [];
  const ticketIds = [];

  for (
    let start = 0;
    start < tokens.length;
    start += MAX_MESSAGES_PER_REQUEST
  ) {
    const batch = tokens.slice(start, start + MAX_MESSAGES_PER_REQUEST);
    const batchResult = await sendExpoPushBatch(batch, notification, true);
    accepted += batchResult.accepted;
    failed += batchResult.failed;
    errors.push(...batchResult.errors);
    ticketIds.push(...batchResult.ticketIds);
  }

  // Lakukan pengecekan Expo Push Receipt jika ada ticket yang diterima
  if (ticketIds.length > 0) {
    try {
      // Berikan jeda 2 detik agar Expo sempat meneruskan ke FCM
      await new Promise((resolve) => setTimeout(resolve, 2000));
      const receiptResult = await verifyExpoReceipts(ticketIds);
      console.log(`\n[EXPO RECEIPT]\nDelivered: ${receiptResult.delivered}\nFailed: ${receiptResult.failed}`);
      if (receiptResult.failed > 0) {
        console.warn('[EXPO RECEIPT WARNING] Detail error FCM:', receiptResult.errors);
      }
    } catch {
      console.log('\n[EXPO RECEIPT]\nDelivered: (Pending)\nFailed: 0');
    }
  }

  return { accepted, failed, errors };
};

/**
 * Mengelola pengiriman notifikasi secara idempoten menggunakan dokumen pengunci di Firestore.
 * - Tugas: Mengklaim event di koleksi `notificationDispatches` via transaksi, menyelesaikan daftar penerima, mengirim push via Expo, dan mencatat status akhir (`SENT`, `PARTIAL`, `NO_RECIPIENTS`, atau `FAILED`).
 * - Mengurus: Koleksi Firestore `notificationDispatches` dan siklus hidup pengiriman notifikasi.
 * - Berkaitan dengan: `sendExpoPush`, `handleSessionOpened`, `handleSessionScheduleChanged`, `handleLeaveReviewed`, `handleFineCreated`, dan `paymentServer.js`.
 */
const dispatchNotification = async (event) => {
  const ref = db.collection(DISPATCH_COLLECTION).doc(event.eventId);
  const claimed = await db.runTransaction(async (transaction) => {
    const existing = await transaction.get(ref);
    const status = existing.exists ? existing.get('status') : '';
    const updatedAt = existing.exists ? existing.get('updatedAt') : null;
    const updatedAtMillis =
      typeof updatedAt?.toMillis === 'function' ? updatedAt.toMillis() : 0;
    const staleSending =
      status === 'SENDING' &&
      Date.now() - updatedAtMillis > STALE_SENDING_LOCK_MS;

    if (
      ['SENT', 'PARTIAL', 'NO_RECIPIENTS', 'COMPLETED'].includes(status) ||
      ((status === 'SENDING' || status === 'IN_PROGRESS') && !staleSending)
    ) {
      return false;
    }

    transaction.set(
      ref,
      {
        eventType: event.eventType,
        sourceId: event.sourceId,
        status: 'SENDING',
        attempts: (existing.exists ? existing.get('attempts') || 0 : 0) + 1,
        createdAt: existing.exists
          ? existing.get('createdAt') || FieldValue.serverTimestamp()
          : FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

    return true;
  });

  if (!claimed) {
    console.log(`[DUPLICATE] Event ${event.eventId} sudah pernah diproses.`);
    return;
  }

  try {
    const recipients = await event.resolveRecipients();

    if (!recipients.length) {
      await ref.set(
        {
          status: 'NO_RECIPIENTS',
          recipientCount: 0,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
      console.warn(`[SKIPPED] Tidak ada penerima aktif untuk event ${event.eventId}.`);
      return;
    }

    const result = await sendExpoPush(recipients, event.notification);
    const status =
      result.accepted === recipients.length
        ? 'SENT'
        : result.accepted > 0
          ? 'PARTIAL'
          : 'FAILED';

    await ref.set(
      {
        status,
        recipientCount: recipients.length,
        acceptedCount: result.accepted,
        failedCount: result.failed,
        errors: result.errors.slice(0, 10),
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

    console.log(
      `[${status}] Event ${event.eventId}: accepted=${result.accepted}, failed=${result.failed}.`
    );
  } catch (error) {
    await ref.set(
      {
        status: 'FAILED',
        error: errorMessage(error),
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
    console.error(`[FAILED] Event ${event.eventId}:`, errorMessage(error));
  }
};

/**
 * Membuat kunci string unik dari timestamp pembaruan dokumen Firestore.
 * - Tugas: Mengambil detik-nanodetik atau milidetik dari `documentSnapshot.updateTime`.
 * - Mengurus: Penanda versi pembaruan dokumen untuk ID event idempoten.
 * - Berkaitan dengan: `watchSessions`, `makeSessionOpenedEventId`, dan `makeScheduleEventId`.
 */
const getUpdateTimeKey = (documentSnapshot) => {
  const updateTime = documentSnapshot.updateTime;

  if (
    typeof updateTime?.seconds === 'number' &&
    typeof updateTime?.nanoseconds === 'number'
  ) {
    return `${updateTime.seconds}-${updateTime.nanoseconds}`;
  }

  return String(
    typeof updateTime?.toMillis === 'function'
      ? updateTime.toMillis()
      : Date.now()
  );
};

/**
 * Mengirim notifikasi push saat sesi praktikum dibuka (berstatus `ACTIVE`).
 * - Tugas: Menyusun daftar kelas kandidat dan memicu `dispatchNotification` bertipe `SESSION_OPENED`.
 * - Mengurus: Event notifikasi pembukaan sesi dan resolusi token mahasiswa kelas terkait.
 * - Berkaitan dengan: `watchSessions`, `getTokensForClassNames`, `makeSessionOpenedEventId`, dan `dispatchNotification`.
 */
const handleSessionOpened = async (sessionId, session, updateTimeMillis) => {
  const className = String(
    session.targetClassName || session.className || session.class || ''
  ).trim();
  const candidateClasses = [
    session.targetClassCode,
    session.targetClassName,
    session.className,
    session.class,
    session.groupCode,
    session.mainClass,
  ].filter(Boolean);

  const courseName = session.courseName || 'Praktikum';
  const moduleCode = session.moduleCode || '';

  console.log(`\n[SESSION EVENT]\nSession detected: ${sessionId}\nStatus: ACTIVE\nTarget Class: ${session.targetClassCode || className || 'Semua'}`);

  await dispatchNotification({
    eventId: makeSessionOpenedEventId(sessionId, updateTimeMillis),
    eventType: 'SESSION_OPENED',
    sourceId: sessionId,
    resolveRecipients: () =>
      getTokensForClassNames(candidateClasses.length ? candidateClasses : [className]),
    notification: {
      title: 'Sesi Praktikum Dibuka',
      body: `${courseName}${moduleCode ? ` - ${moduleCode}` : ''} untuk kelas ${className} telah dibuka. Segera masuk ke laboratorium dan lakukan presensi!`,
      data: {
        type: 'SESSION_OPENED',
        sessionId,
        className,
        url: `/student?sessionId=${encodeURIComponent(sessionId)}`,
      },
    },
  });
};

/**
 * Mengirim notifikasi push saat jadwal sesi praktikum baru dibuat atau diubah.
 * - Tugas: Menentukan kelas terdampak melalui `getAffectedClassNames` dan mengirim notifikasi `SCHEDULE_CHANGED`.
 * - Mengurus: Event notifikasi perubahan jadwal sesi.
 * - Berkaitan dengan: `watchSessions`, `buildScheduleNotification`, `getTokensForClassNames`, dan `dispatchNotification`.
 */
const handleSessionScheduleChanged = async (
  sessionId,
  session,
  previousSession,
  updateTimeMillis
) => {
  const classNames = getAffectedClassNames(previousSession, session);
  if (!classNames.length) {
    console.warn(`[SKIPPED] Sesi ${sessionId} tidak memiliki kelas tujuan.`);
    return;
  }

  console.log(`\n[SCHEDULE EVENT]\nSession detected: ${sessionId}\nEvent: SCHEDULE_CHANGED\nTarget Class: ${classNames.join(', ')}`);

  await dispatchNotification({
    eventId: makeScheduleEventId(sessionId, updateTimeMillis),
    eventType: 'SCHEDULE_CHANGED',
    sourceId: sessionId,
    resolveRecipients: () => getTokensForClassNames(classNames),
    notification: buildScheduleNotification({
      sessionId,
      session,
      previousSession,
    }),
  });
};

/**
 * Mengirim notifikasi push kepada praktikan saat pengajuan izinnya disetujui atau ditolak.
 * - Tugas: Memeriksa keputusan `APPROVED`/`REJECTED` lalu memanggil `dispatchNotification` ke token praktikan terkait.
 * - Mengurus: Event notifikasi `LEAVE_APPROVED` / `LEAVE_REJECTED`.
 * - Berkaitan dengan: `watchLeaveRequests`, `getTokensForStudent`, dan `dispatchNotification`.
 */
const handleLeaveReviewed = async (leaveId, leave) => {
  const decision = normalize(leave.status);
  if (!['APPROVED', 'REJECTED'].includes(decision)) return;

  const approved = decision === 'APPROVED';

  console.log(`\n[LEAVE EVENT]\nLeave request: ${leaveId}\nStatus: ${decision}\nStudent ID: ${leave.studentId}`);

  await dispatchNotification({
    eventId: `leave-${leaveId}-${decision.toLowerCase()}`,
    eventType: `LEAVE_${decision}`,
    sourceId: leaveId,
    resolveRecipients: () => getTokensForStudent(leave.studentId),
    notification: {
      title: approved
        ? 'Pengajuan Izin Disetujui'
        : 'Pengajuan Izin Ditolak',
      body: approved
        ? 'Pengajuan izin praktikum kamu telah disetujui oleh asisten.'
        : 'Pengajuan izin praktikum kamu telah ditolak oleh asisten.',
      data: {
        type: `LEAVE_${decision}`,
        leaveId,
        url: `/student/leave?leaveId=${encodeURIComponent(leaveId)}`,
      },
    },
  });
};

/**
 * Memantau perubahan koleksi `sessions` di Firestore secara real-time.
 * - Tugas: Mendeteksi sesi baru atau pembaruan sesi (pembukaan sesi dan perubahan jadwal) dengan auto-reconnect jika listener error.
 * - Mengurus: Listener `db.collection('sessions').onSnapshot`, cache `previousDocuments`, dan timer reconnect.
 * - Berkaitan dengan: `handleSessionOpened`, `handleSessionScheduleChanged`, `notificationLogic.js`, dan `start()`.
 */
const watchSessions = () => {
  const previousDocuments = new Map();
  let initialized = false;
  let stopped = false;
  let activeUnsubscribe = null;
  let reconnectTimer = null;
  let resolveReady;
  const ready = new Promise((resolve) => {
    resolveReady = resolve;
  });

  /**
   * Mendaftarkan ulang listener `onSnapshot` pada koleksi `sessions`.
   * - Tugas: Menghapus listener lama jika ada, lalu memasang listener baru untuk memproses perubahan dokumen sesi.
   * - Mengurus: Lifecycle subscription Firestore `sessions` dan penanganan reconnect.
   * - Berkaitan dengan: `watchSessions`, `shouldNotifySessionOpened`, dan `hasScheduleChanged`.
   */
  const setupListener = () => {
    if (stopped) return;
    activeUnsubscribe?.();
    activeUnsubscribe = db.collection('sessions').onSnapshot(
      (snapshot) => {
        if (!initialized) {
          snapshot.docs.forEach((document) => {
            previousDocuments.set(document.id, document.data());
          });
          initialized = true;
          console.log(
            `[SESSION LISTENER] Initial snapshot loaded: ${snapshot.size} document(s).`
          );
          resolveReady();
          return;
        }

        for (const change of snapshot.docChanges()) {
          const sessionId = change.doc.id;

          if (change.type === 'removed') {
            previousDocuments.delete(sessionId);
            continue;
          }

          const currentSession = change.doc.data();
          const previousSession = previousDocuments.get(sessionId) || null;
          previousDocuments.set(sessionId, currentSession);
          const updateTimeMillis = getUpdateTimeKey(change.doc);

          if (change.type === 'added') {
            if (normalize(currentSession.status) === 'ACTIVE') {
              void handleSessionOpened(
                sessionId,
                currentSession,
                updateTimeMillis
              ).catch((error) => {
                console.error('[SESSION OPENED]', errorMessage(error));
              });
            } else if (hasScheduleChanged(null, currentSession)) {
              void handleSessionScheduleChanged(
                sessionId,
                currentSession,
                null,
                updateTimeMillis
              ).catch((error) => {
                console.error('[SCHEDULE CREATED]', errorMessage(error));
              });
            }

            continue;
          }

          if (shouldNotifySessionOpened(previousSession, currentSession)) {
            void handleSessionOpened(
              sessionId,
              currentSession,
              updateTimeMillis
            ).catch((error) => {
              console.error('[SESSION OPENED]', errorMessage(error));
            });
          }

          if (hasScheduleChanged(previousSession, currentSession)) {
            void handleSessionScheduleChanged(
              sessionId,
              currentSession,
              previousSession,
              updateTimeMillis
            ).catch((error) => {
              console.error('[SCHEDULE CHANGED]', errorMessage(error));
            });
          }
        }
      },
      (error) => {
        console.error('[SESSION LISTENER] Firestore listener error:', errorMessage(error));
        if (!initialized) {
          initialized = true;
          resolveReady();
        }
        if (stopped || reconnectTimer) return;
        console.log('[SESSION LISTENER] Menjadwalkan reconnect dalam 5 detik...');
        reconnectTimer = setTimeout(() => {
          reconnectTimer = null;
          console.log('[SESSION LISTENER] Reconnecting session listener...');
          setupListener();
        }, 5000);
      }
    );
  };

  setupListener();
  return {
    unsubscribe: () => {
      stopped = true;
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      activeUnsubscribe?.();
      activeUnsubscribe = null;
    },
    ready,
  };
};

/**
 * Memantau perubahan koleksi `leaveRequests` di Firestore secara real-time.
 * - Tugas: Mendeteksi peninjauan izin praktikum (`APPROVED`/`REJECTED`) serta memicu pembebasan denda jika disetujui.
 * - Mengurus: Listener `db.collection('leaveRequests').onSnapshot`, cache `previousDocuments`, dan timer reconnect.
 * - Berkaitan dengan: `handleLeaveReviewed`, `handleApprovedLeaveExemption` (`lateDetectionEngine.js`), dan `start()`.
 */
const watchLeaveRequests = () => {
  const previousDocuments = new Map();
  let initialized = false;
  let stopped = false;
  let activeUnsubscribe = null;
  let reconnectTimer = null;
  let resolveReady;
  const ready = new Promise((resolve) => {
    resolveReady = resolve;
  });

  /**
   * Mendaftarkan ulang listener `onSnapshot` pada koleksi `leaveRequests`.
   * - Tugas: Memasang listener Firestore untuk memproses status izin yang baru ditinjau dan pembebasan denda.
   * - Mengurus: Lifecycle subscription Firestore `leaveRequests`.
   * - Berkaitan dengan: `watchLeaveRequests`, `shouldNotifyLeaveReviewed`, dan `handleApprovedLeaveExemption`.
   */
  const setupListener = () => {
    if (stopped) return;
    activeUnsubscribe?.();
    activeUnsubscribe = db.collection('leaveRequests').onSnapshot(
      (snapshot) => {
        if (!initialized) {
          snapshot.docs.forEach((document) => {
            previousDocuments.set(document.id, document.data());
          });
          initialized = true;
          console.log(
            `[LEAVE LISTENER] Initial snapshot loaded: ${snapshot.size} document(s).`
          );
          resolveReady();
          return;
        }

        for (const change of snapshot.docChanges()) {
          const leaveId = change.doc.id;

          if (change.type === 'removed') {
            previousDocuments.delete(leaveId);
            continue;
          }

          const currentLeave = change.doc.data();
          const previousLeave = previousDocuments.get(leaveId) || null;
          previousDocuments.set(leaveId, currentLeave);

          if (shouldNotifyLeaveReviewed(previousLeave, currentLeave)) {
            void handleLeaveReviewed(leaveId, currentLeave).catch((error) => {
              console.error('[LEAVE REVIEWED]', errorMessage(error));
            });
          }

          if (
            normalize(currentLeave.status) === 'APPROVED' &&
            normalize(previousLeave?.status) !== 'APPROVED'
          ) {
            void handleApprovedLeaveExemption({
              db,
              leaveData: currentLeave,
            }).catch((error) => {
              console.error('[LEAVE EXEMPTION]', errorMessage(error));
            });
          }
        }
      },
      (error) => {
        console.error('[LEAVE LISTENER] Firestore listener error:', errorMessage(error));
        if (!initialized) {
          initialized = true;
          resolveReady();
        }
        if (stopped || reconnectTimer) return;
        console.log('[LEAVE LISTENER] Menjadwalkan reconnect dalam 5 detik...');
        reconnectTimer = setTimeout(() => {
          reconnectTimer = null;
          console.log('[LEAVE LISTENER] Reconnecting leave listener...');
          setupListener();
        }, 5000);
      }
    );
  };

  setupListener();
  return {
    unsubscribe: () => {
      stopped = true;
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      activeUnsubscribe?.();
      activeUnsubscribe = null;
    },
    ready,
  };
};

/**
 * Mengirim notifikasi push kepada praktikan ketika tagihan denda keterlambatan baru diterbitkan.
 * - Tugas: Memastikan invoice berstatus `UNPAID` lalu memanggil `dispatchNotification` bertipe `FINE_CREATED`.
 * - Mengurus: Event notifikasi tagihan denda baru dan resolusi token mahasiswa.
 * - Berkaitan dengan: `watchFineInvoices`, `getTokensForStudent`, dan `dispatchNotification`.
 */
const handleFineCreated = async (invoiceId, invoice) => {
  if (!invoice || String(invoice.status || '').toUpperCase() !== 'UNPAID') {
    return;
  }

  const sessionTitle =
    invoice.sessionTitle || invoice.courseName || 'Praktikum';
  const amountText = Number(invoice.amount || 0).toLocaleString('id-ID');

  await dispatchNotification({
    eventId: `fine-created-${invoiceId}`,
    eventType: 'FINE_CREATED',
    sourceId: invoiceId,
    resolveRecipients: () => getTokensForStudent(invoice.studentId),
    notification: {
      title: 'Tagihan Denda Keterlambatan',
      body: `Presensi ${sessionTitle} terlambat ${
        invoice.lateMinutes || 1
      } menit. Tagihan denda Rp ${amountText} telah diterbitkan.`,
      data: {
        type: 'FINE_CREATED',
        invoiceId,
        sessionId: invoice.sessionId,
        url: '/student/payments',
      },
    },
  });
};

/**
 * Memantau dokumen presensi baru pada koleksi `attendance` di Firestore.
 * - Tugas: Menjalankan evaluasi keterlambatan untuk setiap presensi baru agar denda otomatis terbuat jika melewati grace period.
 * - Mengurus: Listener `db.collection('attendance').onSnapshot` dan timer reconnect.
 * - Berkaitan dengan: `processAttendanceForFine` (`lateDetectionEngine.js`) dan `start()`.
 */
const watchAttendance = () => {
  let initialized = false;
  let stopped = false;
  let activeUnsubscribe = null;
  let reconnectTimer = null;
  let resolveReady;
  const ready = new Promise((resolve) => {
    resolveReady = resolve;
  });

  /**
   * Mendaftarkan ulang listener `onSnapshot` pada koleksi `attendance`.
   * - Tugas: Memasang listener untuk menangkap dokumen presensi bertipe `added` dan memproses denda keterlambatan.
   * - Mengurus: Lifecycle subscription Firestore `attendance`.
   * - Berkaitan dengan: `watchAttendance` dan `processAttendanceForFine`.
   */
  const setupListener = () => {
    if (stopped) return;
    activeUnsubscribe?.();
    activeUnsubscribe = db.collection('attendance').onSnapshot(
      (snapshot) => {
        if (!initialized) {
          initialized = true;
          console.log(
            `[ATTENDANCE LISTENER] Initial snapshot loaded: ${snapshot.size} document(s).`
          );
          resolveReady();
          return;
        }

        for (const change of snapshot.docChanges()) {
          if (change.type !== 'added') continue;
          const attendanceId = change.doc.id;
          const attendanceData = change.doc.data();

          void processAttendanceForFine({
            db,
            attendanceId,
            attendanceData,
          })
            .then((result) => {
              if (result?.action === 'FINE_CREATED') {
                console.log(
                  `[LATE ENGINE] Created fine invoice ${result.invoiceId} (late ${result.invoice?.lateMinutes}m).`
                );
              }
            })
            .catch((error) => {
              console.error('[LATE ENGINE]', errorMessage(error));
            });
        }
      },
      (error) => {
        console.error('[ATTENDANCE LISTENER] Firestore listener error:', errorMessage(error));
        if (!initialized) {
          initialized = true;
          resolveReady();
        }
        if (stopped || reconnectTimer) return;
        reconnectTimer = setTimeout(() => {
          reconnectTimer = null;
          setupListener();
        }, 5000);
      }
    );
  };

  setupListener();
  return {
    unsubscribe: () => {
      stopped = true;
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      activeUnsubscribe?.();
      activeUnsubscribe = null;
    },
    ready,
  };
};

/**
 * Memantau dokumen tagihan baru pada koleksi `fineInvoices` di Firestore.
 * - Tugas: Memicu pengiriman notifikasi tagihan denda ketika dokumen `fineInvoices` baru ditambahkan.
 * - Mengurus: Listener `db.collection('fineInvoices').onSnapshot` dan timer reconnect.
 * - Berkaitan dengan: `handleFineCreated` dan `start()`.
 */
const watchFineInvoices = () => {
  let initialized = false;
  let stopped = false;
  let activeUnsubscribe = null;
  let reconnectTimer = null;
  let resolveReady;
  const ready = new Promise((resolve) => {
    resolveReady = resolve;
  });

  /**
   * Mendaftarkan ulang listener `onSnapshot` pada koleksi `fineInvoices`.
   * - Tugas: Memasang listener untuk menangkap invoice baru (`added`) dan memanggil `handleFineCreated`.
   * - Mengurus: Lifecycle subscription Firestore `fineInvoices`.
   * - Berkaitan dengan: `watchFineInvoices` dan `handleFineCreated`.
   */
  const setupListener = () => {
    if (stopped) return;
    activeUnsubscribe?.();
    activeUnsubscribe = db.collection('fineInvoices').onSnapshot(
      (snapshot) => {
        if (!initialized) {
          initialized = true;
          console.log(
            `[FINE LISTENER] Initial snapshot loaded: ${snapshot.size} document(s).`
          );
          resolveReady();
          return;
        }

        for (const change of snapshot.docChanges()) {
          if (change.type !== 'added') continue;
          const invoiceId = change.doc.id;
          const invoice = change.doc.data();
          void handleFineCreated(invoiceId, invoice).catch((error) => {
            console.error('[FINE CREATED]', errorMessage(error));
          });
        }
      },
      (error) => {
        console.error('[FINE LISTENER] Firestore listener error:', errorMessage(error));
        if (!initialized) {
          initialized = true;
          resolveReady();
        }
        if (stopped || reconnectTimer) return;
        reconnectTimer = setTimeout(() => {
          reconnectTimer = null;
          setupListener();
        }, 5000);
      }
    );
  };

  setupListener();
  return {
    unsubscribe: () => {
      stopped = true;
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      activeUnsubscribe?.();
      activeUnsubscribe = null;
    },
    ready,
  };
};

/**
 * Titik masuk utama untuk menjalankan backend notifikasi, pembayaran, dan presensi LabSync.
 * - Tugas: Menginisialisasi Firebase, menyalakan seluruh watcher Firestore, menjalankan HTTP server pembayaran & presensi, serta menyiapkan graceful shutdown.
 * - Mengurus: Siklus hidup seluruh watcher Firestore, `paymentServer`, rute `/api/attendance`, dan sinyal `SIGINT`/`SIGTERM`.
 * - Berkaitan dengan: `initializeFirebase`, `createPaymentHttpServer` (`paymentServer.js`), dan `attachAttendanceRoutes` (`attendanceServer.js`).
 */
const start = async () => {
  const { projectId, authType } = initializeFirebase();

  console.log('====================================');
  console.log(' LABSYNC NOTIFICATION & PAYMENT BACKEND');
  console.log(` Project: ${projectId}`);
  console.log(' Provider: Expo Push Service + Midtrans Sandbox');
  if (authType) {
    console.log(` Auth: ${authType}`);
  }
  console.log('====================================');

  const watchers = [
    watchSessions(),
    watchLeaveRequests(),
    watchAttendance(),
    watchFineInvoices(),
  ];
  await Promise.all(watchers.map((watcher) => watcher.ready));

  let paymentServer = null;
  if (process.env.ENABLE_PAYMENT_SERVER !== 'false') {
    const port = Number(process.env.PAYMENT_PORT || process.env.PORT || 4000);
    paymentServer = createPaymentHttpServer({
      db,
      auth: adminAuth,
      dispatchNotification,
      getTokensForStudent,
    });
    const { attachAttendanceRoutes } = require('./attendanceServer');
    attachAttendanceRoutes(paymentServer, {
      db,
      auth: adminAuth,
    });
    const host = process.env.HOST || '0.0.0.0';
    await new Promise((resolve) => {
      paymentServer.listen(port, host, () => {
        const lanUrls = [];
        const nets = os.networkInterfaces();
        for (const entries of Object.values(nets)) {
          for (const net of entries || []) {
            if (net.family === 'IPv4' && !net.internal) {
              lanUrls.push(`http://${net.address}:${port}`);
            }
          }
        }
        console.log(`[API SERVER] Payment & QR Attendance API listening on http://localhost:${port} (bind ${host})`);
        if (lanUrls.length > 0) {
          console.log(`[API SERVER] LAN reachable URL(s): ${lanUrls.join(', ')}`);
        }
        console.log(`[API SERVER] Health check: http://localhost:${port}/api/attendance/health`);
        if (process.env.NODE_ENV === 'production' && !process.env.CORS_ALLOWED_ORIGIN) {
          console.warn('[SECURITY WARNING] NODE_ENV=production tanpa CORS_ALLOWED_ORIGIN; pastikan di belakang HTTPS reverse proxy.');
        }
        resolve();
      });
    });
  }

  console.log('[READY] Backend is listening for notification & payment events.');
  console.log('[INFO] Existing sessions and leave requests will not be resent.');

  let shuttingDown = false;
  /**
   * Menghentikan seluruh listener Firestore dan menutup HTTP server secara bersih saat proses dihentikan.
   * - Tugas: Memanggil `unsubscribe()` pada semua watcher dan menutup `paymentServer` sebelum keluar dengan kode 0.
   * - Mengurus: Resource jaringan dan listener Firestore saat menerima `SIGINT` atau `SIGTERM`.
   * - Berkaitan dengan: `start()` di `local-notification-backend/index.js`.
   */
  const shutdown = () => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log('\n[STOP] Closing Firestore listeners & HTTP server...');
    watchers.forEach((watcher) => watcher.unsubscribe());
    if (paymentServer) {
      paymentServer.close(() => process.exit(0));
    } else {
      process.exit(0);
    }
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
};

if (require.main === module) {
  start().catch((error) => {
    console.error('[FATAL]', errorMessage(error));
    process.exit(1);
  });
}

module.exports = {
  start,
  initializeFirebase,
  getTokensForClassNames,
  getTokensForStudent,
  splitBatchByExperienceIds,
  sendExpoPush,
  dispatchNotification,
  handleSessionOpened,
  handleSessionScheduleChanged,
  handleLeaveReviewed,
  handleFineCreated,
  watchSessions,
  watchLeaveRequests,
  watchAttendance,
  watchFineInvoices,
};
