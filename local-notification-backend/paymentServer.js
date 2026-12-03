const crypto = require('crypto');
const http = require('http');

const MIDTRANS_SANDBOX_SNAP_URL =
  'https://app.sandbox.midtrans.com/snap/v1/transactions';
const MIDTRANS_SANDBOX_API_BASE = 'https://api.sandbox.midtrans.com/v2';

/**
 * Mengirim respons HTTP dalam format JSON beserta header CORS standar.
 * - Tugas: Menulis status code, header `Content-Type` serta CORS, lalu mengakhiri respons dengan JSON.stringify(payload).
 * - Mengurus: Objek respons HTTP (`res`).
 * - Berkaitan dengan: Semua endpoint di `createPaymentHttpServer` (`paymentServer.js`).
 */
const sendJson = (res, statusCode, payload) => {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  });
  res.end(JSON.stringify(payload));
};

/**
 * Membaca dan mem-parsing body request HTTP berformat JSON dengan batas ukuran.
 * - Tugas: Mengumpulkan chunk stream request, memeriksa batas `maxBytes`, lalu mem-parsing JSON.
 * - Mengurus: Stream request HTTP (`req`) dan validasi ukuran/format payload.
 * - Berkaitan dengan: Endpoint POST di `createPaymentHttpServer` (`paymentServer.js`).
 */
const readJsonBody = (req, maxBytes = 1024 * 1024) =>
  new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > maxBytes) {
        reject(new Error('PAYLOAD_TOO_LARGE'));
      }
    });
    req.on('end', () => {
      if (!raw.trim()) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('INVALID_JSON'));
      }
    });
    req.on('error', reject);
  });

/**
 * Memverifikasi keaslian signature webhook Midtrans menggunakan SHA-512 dan perbandingan timing-safe.
 * - Tugas: Menghitung hash `orderId + statusCode + grossAmount + serverKey` dan membandingkannya dengan `signatureKey`.
 * - Mengurus: Keamanan autentikasi webhook Midtrans.
 * - Berkaitan dengan: Endpoint `/api/payments/midtrans-webhook` di `createPaymentHttpServer`.
 */
const verifyMidtransSignature = ({
  orderId,
  statusCode,
  grossAmount,
  serverKey,
  signatureKey,
}) => {
  if (!orderId || !statusCode || !grossAmount || !serverKey || !signatureKey) {
    return false;
  }

  const expected = crypto
    .createHash('sha512')
    .update(`${orderId}${statusCode}${grossAmount}${serverKey}`)
    .digest('hex');

  const expectedBuf = Buffer.from(expected, 'utf8');
  const receivedBuf = Buffer.from(String(signatureKey).trim(), 'utf8');

  if (expectedBuf.length !== receivedBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(expectedBuf, receivedBuf);
};

/**
 * Memetakan status transaksi dan status fraud Midtrans ke status internal pembayaran dan tagihan.
 * - Tugas: Mengonversi kombinasi `transaction_status` dan `fraud_status` menjadi `{ paymentStatus, invoiceStatus }`.
 * - Mengurus: State machine status pada `paymentTransactions` dan `fineInvoices`.
 * - Berkaitan dengan: `applyTransactionUpdateIdempotent` di `paymentServer.js`.
 */
const mapMidtransStatus = (transactionStatus, fraudStatus) => {
  const txStatus = String(transactionStatus || '').toLowerCase();
  const fraud = String(fraudStatus || '').toLowerCase();

  if (txStatus === 'settlement') {
    return { paymentStatus: 'success', invoiceStatus: 'PAID' };
  }
  if (txStatus === 'capture') {
    if (fraud === 'accept' || !fraud) {
      return { paymentStatus: 'success', invoiceStatus: 'PAID' };
    }
    if (fraud === 'challenge') {
      return { paymentStatus: 'pending', invoiceStatus: 'PENDING' };
    }
    return { paymentStatus: 'failed', invoiceStatus: 'FAILED' };
  }
  if (txStatus === 'pending') {
    return { paymentStatus: 'pending', invoiceStatus: 'PENDING' };
  }
  if (['deny', 'cancel', 'expire', 'failure'].includes(txStatus)) {
    return { paymentStatus: 'failed', invoiceStatus: 'FAILED' };
  }

  return { paymentStatus: 'pending', invoiceStatus: 'PENDING' };
};

/**
 * Menghasilkan `order_id` unik untuk transaksi Midtrans dengan panjang maksimal 50 karakter.
 * - Tugas: Menggabungkan hash pendek `invoiceId`, timestamp base36, dan byte acak menjadi format `LS-...`.
 * - Mengurus: Pembuatan ID unik transaksi Midtrans.
 * - Berkaitan dengan: Endpoint `/api/payments/create-transaction` di `createPaymentHttpServer`.
 */
const generateMidtransOrderId = (invoiceId) => {
  const shortHash = crypto
    .createHash('sha256')
    .update(String(invoiceId || ''))
    .digest('hex')
    .slice(0, 8);
  const tsPart = Date.now().toString(36);
  const randPart = crypto.randomBytes(3).toString('hex');
  // Midtrans membatasi order_id maksimal 50 karakter
  return `LS-${shortHash}-${tsPart}-${randPart}`.slice(0, 50);
};

/**
 * Mengambil `MIDTRANS_SERVER_KEY` dari environment variable.
 * - Tugas: Membaca dan membersihkan spasi pada `process.env.MIDTRANS_SERVER_KEY`.
 * - Mengurus: Kredensial server Midtrans.
 * - Berkaitan dengan: Endpoint pembuatan transaksi, webhook, dan cek status di `paymentServer.js`.
 */
const getMidtransServerKey = () =>
  String(process.env.MIDTRANS_SERVER_KEY || '').trim();

/**
 * Memastikan server pembayaran hanya berjalan dalam mode Midtrans Sandbox.
 * - Tugas: Melempar error jika `MIDTRANS_IS_PRODUCTION` bernilai `'true'`.
 * - Mengurus: Penegakan konfigurasi environment Sandbox.
 * - Berkaitan dengan: Endpoint `/api/payments/create-transaction` di `createPaymentHttpServer`.
 */
const assertSandboxMode = () => {
  const isProd =
    String(process.env.MIDTRANS_IS_PRODUCTION || 'false').toLowerCase() ===
    'true';
  if (isProd) {
    throw new Error('Sprint 4 wajib menggunakan Midtrans Sandbox (MIDTRANS_IS_PRODUCTION=false).');
  }
};

/**
 * Mengekstrak dan memverifikasi Firebase ID token dari header Authorization Bearer.
 * - Tugas: Membaca token Bearer dari `req.headers.authorization` lalu memanggil `auth.verifyIdToken`.
 * - Mengurus: Autentikasi pengguna pada request HTTP pembayaran.
 * - Berkaitan dengan: Firebase Admin Auth dan endpoint terproteksi di `createPaymentHttpServer`.
 */
const authenticateBearerToken = async (req, auth) => {
  const header = String(req.headers.authorization || '');
  if (!header.startsWith('Bearer ')) {
    return null;
  }
  const idToken = header.slice('Bearer '.length).trim();
  if (!idToken) return null;
  return auth.verifyIdToken(idToken);
};

/**
 * Memperbarui status transaksi pembayaran dan tagihan denda secara idempoten dalam transaksi Firestore.
 * - Tugas: Mencegah mutasi ulang pada transaksi yang sudah `success`/`PAID`, memperbarui `paymentTransactions` dan `fineInvoices`, serta mengirim push notification hasil pembayaran.
 * - Mengurus: Koleksi Firestore `paymentTransactions` dan `fineInvoices`, serta dispatch notifikasi.
 * - Berkaitan dengan: `mapMidtransStatus`, `dispatchNotification`, `getTokensForStudent`, webhook Midtrans, dan cek status pembayaran.
 */
const applyTransactionUpdateIdempotent = async ({
  db,
  orderId,
  midtransPayload,
  dispatchNotification,
  getTokensForStudent,
}) => {
  const txRef = db.collection('paymentTransactions').doc(orderId);
  const nowIso = new Date().toISOString();

  const { paymentStatus, invoiceStatus } = mapMidtransStatus(
    midtransPayload.transaction_status,
    midtransPayload.fraud_status
  );

  const txResult = await db.runTransaction(async (tx) => {
    const txSnap = await tx.get(txRef);
    if (!txSnap.exists) {
      return { found: false };
    }

    const currentTx = txSnap.data() || {};
    const invoiceId = String(currentTx.invoiceId || '').trim();
    const invoiceRef = invoiceId
      ? db.collection('fineInvoices').doc(invoiceId)
      : null;
    const invoiceSnap = invoiceRef ? await tx.get(invoiceRef) : null;
    const currentInvoice = invoiceSnap?.exists ? invoiceSnap.data() : null;

    // Idempotency guard: status terminal PAID/success tidak boleh dimutasi ulang
    if (
      currentTx.status === 'success' ||
      currentInvoice?.status === 'PAID'
    ) {
      return {
        found: true,
        idempotent: true,
        transitionedTo: null,
        txData: currentTx,
      };
    }

    if (
      currentTx.status === paymentStatus &&
      currentTx.midtransTransactionId &&
      currentTx.midtransTransactionId === midtransPayload.transaction_id
    ) {
      return {
        found: true,
        idempotent: true,
        transitionedTo: null,
        txData: currentTx,
      };
    }

    const paidAt = paymentStatus === 'success' ? nowIso : null;
    const txPatch = {
      status: paymentStatus,
      midtransStatus: String(midtransPayload.transaction_status || ''),
      paymentType: midtransPayload.payment_type || currentTx.paymentType || null,
      midtransTransactionId:
        midtransPayload.transaction_id || currentTx.midtransTransactionId || null,
      paidAt: paidAt || currentTx.paidAt || null,
      updatedAt: nowIso,
    };

    tx.update(txRef, txPatch);

    if (
      invoiceRef &&
      invoiceSnap?.exists &&
      currentInvoice?.status !== 'WAIVED' &&
      currentInvoice?.status !== 'PAID' &&
      (paymentStatus === 'success' ||
        !currentInvoice?.latestOrderId ||
        currentInvoice.latestOrderId === orderId)
    ) {
      tx.update(invoiceRef, {
        status: invoiceStatus,
        ...(paidAt ? { paidAt } : {}),
        updatedAt: nowIso,
      });
    }

    const updatedTx = { ...currentTx, ...txPatch };
    const transitionedTo =
      currentTx.status !== paymentStatus &&
      (paymentStatus === 'success' || paymentStatus === 'failed')
        ? paymentStatus
        : null;

    return {
      found: true,
      idempotent: false,
      transitionedTo,
      txData: updatedTx,
      invoiceData: currentInvoice,
    };
  });

  if (
    txResult.found &&
    !txResult.idempotent &&
    txResult.transitionedTo &&
    dispatchNotification &&
    getTokensForStudent
  ) {
    const isSuccess = txResult.transitionedTo === 'success';
    const eventType = isSuccess ? 'PAYMENT_SUCCESS' : 'PAYMENT_FAILED';
    const studentId = String(txResult.txData.studentId || '');
    const sessionTitle =
      txResult.invoiceData?.sessionTitle ||
      txResult.invoiceData?.courseName ||
      'Denda Praktikum';

    await dispatchNotification({
      eventId: `payment-${orderId}-${txResult.transitionedTo}`,
      eventType,
      sourceId: orderId,
      resolveRecipients: () => getTokensForStudent(studentId),
      notification: {
        title: isSuccess
          ? 'Pembayaran Denda Berhasil'
          : 'Pembayaran Denda Gagal',
        body: isSuccess
          ? `Tagihan ${sessionTitle} sebesar Rp ${Number(
              txResult.txData.amount || 0
            ).toLocaleString('id-ID')} telah lunas.`
          : `Transaksi untuk ${sessionTitle} belum berhasil. Silakan coba bayar kembali.`,
        data: {
          type: eventType,
          orderId,
          invoiceId: txResult.txData.invoiceId,
          url: '/student/payments',
        },
      },
    });
  }

  return txResult;
};

/**
 * Membuat HTTP server untuk layanan pembayaran denda praktikum via Midtrans Sandbox.
 * - Tugas: Menangani routing `/health`, `/api/payments/create-transaction`, `/api/payments/midtrans-webhook`, dan `/api/payments/status/:orderId`.
 * - Mengurus: Request/response HTTP pembayaran, integrasi API Midtrans Sandbox, dan pembaruan Firestore.
 * - Berkaitan dengan: `local-notification-backend/index.js`, `attendanceServer.js`, `applyTransactionUpdateIdempotent`, dan fitur pembayaran di frontend.
 */
const createPaymentHttpServer = ({
  db,
  auth,
  dispatchNotification,
  getTokensForStudent,
}) => {
  return http.createServer(async (req, res) => {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      });
      res.end();
      return;
    }

    const url = new URL(req.url || '/', 'http://localhost');
    const pathname = url.pathname;

    try {
      if (req.method === 'GET' && pathname === '/health') {
        sendJson(res, 200, { ok: true, mode: 'sandbox' });
        return;
      }

      if (
        req.method === 'POST' &&
        pathname === '/api/payments/create-transaction'
      ) {
        assertSandboxMode();
        const serverKey = getMidtransServerKey();
        if (!serverKey) {
          sendJson(res, 500, {
            ok: false,
            errorCode: 'INTERNAL_ERROR',
            message: 'MIDTRANS_SERVER_KEY belum dikonfigurasi di server.',
          });
          return;
        }

        const decoded = await authenticateBearerToken(req, auth).catch(
          () => null
        );
        if (!decoded) {
          sendJson(res, 401, {
            ok: false,
            errorCode: 'UNAUTHENTICATED',
            message: 'Token autentikasi Firebase tidak valid.',
          });
          return;
        }

        const body = await readJsonBody(req);
        const invoiceId = String(body.invoiceId || '').trim();
        if (!invoiceId) {
          sendJson(res, 400, {
            ok: false,
            errorCode: 'VALIDATION_ERROR',
            message: 'invoiceId wajib diisi.',
          });
          return;
        }

        const invoiceRef = db.collection('fineInvoices').doc(invoiceId);
        const invoiceSnap = await invoiceRef.get();
        if (!invoiceSnap.exists) {
          sendJson(res, 404, {
            ok: false,
            errorCode: 'NOT_FOUND',
            message: 'Tagihan denda tidak ditemukan.',
          });
          return;
        }

        const invoice = invoiceSnap.data() || {};
        if (invoice.studentId !== decoded.uid) {
          sendJson(res, 403, {
            ok: false,
            errorCode: 'FORBIDDEN',
            message: 'Anda hanya dapat membayar tagihan milik sendiri.',
          });
          return;
        }

        if (invoice.status === 'PAID' || invoice.status === 'WAIVED') {
          sendJson(res, 409, {
            ok: false,
            errorCode: 'CONFLICT',
            message: 'Tagihan ini sudah lunas atau dibebaskan.',
          });
          return;
        }

        const amount = Math.round(Number(invoice.amount || 0));
        if (!Number.isFinite(amount) || amount <= 0) {
          sendJson(res, 400, {
            ok: false,
            errorCode: 'VALIDATION_ERROR',
            message: 'Nominal tagihan denda tidak valid.',
          });
          return;
        }

        const orderId = generateMidtransOrderId(invoiceId);
        const authBasic = Buffer.from(`${serverKey}:`).toString('base64');

        const snapResponse = await fetch(MIDTRANS_SANDBOX_SNAP_URL, {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
            Authorization: `Basic ${authBasic}`,
          },
          body: JSON.stringify({
            transaction_details: {
              order_id: orderId,
              gross_amount: amount,
            },
            item_details: [
              {
                id: String(invoiceId).slice(0, 50),
                price: amount,
                quantity: 1,
                name: String(
                  invoice.sessionTitle || invoice.courseName || 'Denda Praktikum'
                ).slice(0, 50),
              },
            ],
            customer_details: {
              first_name: String(invoice.studentName || 'Praktikan').slice(0, 50),
              email: decoded.email || undefined,
            },
          }),
        });

        const snapJson = await snapResponse.json().catch(() => null);
        if (
          !snapResponse.ok ||
          !snapJson?.token ||
          !snapJson?.redirect_url
        ) {
          sendJson(res, 502, {
            ok: false,
            errorCode: 'INTERNAL_ERROR',
            message:
              snapJson?.error_messages?.[0] ||
              'Gagal membuat transaksi di Midtrans Sandbox.',
          });
          return;
        }

        const nowIso = new Date().toISOString();
        const txDoc = {
          orderId,
          invoiceId,
          studentId: invoice.studentId,
          sessionId: invoice.sessionId,
          amount,
          provider: 'midtrans_sandbox',
          snapToken: snapJson.token,
          redirectUrl: snapJson.redirect_url,
          paymentType: null,
          midtransTransactionId: null,
          midtransStatus: 'pending',
          status: 'pending',
          paidAt: null,
          createdAt: nowIso,
          updatedAt: nowIso,
        };

        await db.runTransaction(async (tx) => {
          const freshInvSnap = await tx.get(invoiceRef);
          if (freshInvSnap.exists) {
            const freshStatus = String(freshInvSnap.get('status') || '').toUpperCase();
            if (freshStatus === 'PAID' || freshStatus === 'WAIVED') {
              throw new Error('INVOICE_ALREADY_SETTLED');
            }
          }
          tx.set(db.collection('paymentTransactions').doc(orderId), txDoc);
          tx.update(invoiceRef, {
            status: 'PENDING',
            latestOrderId: orderId,
            updatedAt: nowIso,
          });
        });

        sendJson(res, 200, {
          ok: true,
          message: 'Transaksi Midtrans Sandbox berhasil dibuat.',
          data: {
            orderId,
            snapToken: snapJson.token,
            redirectUrl: snapJson.redirect_url,
          },
        });
        return;
      }

      if (
        req.method === 'POST' &&
        pathname === '/api/payments/midtrans-webhook'
      ) {
        const serverKey = getMidtransServerKey();
        const body = await readJsonBody(req);

        const orderId = String(body.order_id || '').trim();
        const statusCode = String(body.status_code || '').trim();
        const grossAmount = String(body.gross_amount || '').trim();
        const signatureKey = String(body.signature_key || '').trim();

        const validSignature = verifyMidtransSignature({
          orderId,
          statusCode,
          grossAmount,
          serverKey,
          signatureKey,
        });

        if (!validSignature) {
          sendJson(res, 403, {
            ok: false,
            errorCode: 'FORBIDDEN',
            message: 'Signature webhook Midtrans tidak valid.',
          });
          return;
        }

        const result = await applyTransactionUpdateIdempotent({
          db,
          orderId,
          midtransPayload: body,
          dispatchNotification,
          getTokensForStudent,
        });

        if (!result.found) {
          sendJson(res, 404, {
            ok: false,
            errorCode: 'NOT_FOUND',
            message: 'Transaksi tidak ditemukan.',
          });
          return;
        }

        sendJson(res, 200, {
          ok: true,
          idempotent: Boolean(result.idempotent),
          message: 'Webhook berhasil diproses.',
        });
        return;
      }

      if (
        req.method === 'GET' &&
        pathname.startsWith('/api/payments/status/')
      ) {
        const orderId = decodeURIComponent(
          pathname.slice('/api/payments/status/'.length)
        ).trim();

        const decoded = await authenticateBearerToken(req, auth).catch(
          () => null
        );
        if (!decoded) {
          sendJson(res, 401, {
            ok: false,
            errorCode: 'UNAUTHENTICATED',
            message: 'Token autentikasi Firebase tidak valid.',
          });
          return;
        }

        const txSnap = await db
          .collection('paymentTransactions')
          .doc(orderId)
          .get();
        if (!txSnap.exists) {
          sendJson(res, 404, {
            ok: false,
            errorCode: 'NOT_FOUND',
            message: 'Transaksi pembayaran tidak ditemukan.',
          });
          return;
        }

        let txData = txSnap.data() || {};
        if (txData.studentId !== decoded.uid) {
          const userSnap = await db
            .collection('users')
            .doc(decoded.uid)
            .get();
          const isAslab =
            userSnap.exists &&
            userSnap.get('role') === 'assistant' &&
            userSnap.get('assistantRole') === 'aslab';

          if (!isAslab) {
            sendJson(res, 403, {
              ok: false,
              errorCode: 'FORBIDDEN',
              message: 'Anda tidak memiliki akses ke transaksi ini.',
            });
            return;
          }
        }

        const serverKey = getMidtransServerKey();
        if (txData.status === 'pending' && serverKey) {
          const authBasic = Buffer.from(`${serverKey}:`).toString('base64');
          const statusRes = await fetch(
            `${MIDTRANS_SANDBOX_API_BASE}/${encodeURIComponent(orderId)}/status`,
            {
              headers: {
                Accept: 'application/json',
                Authorization: `Basic ${authBasic}`,
              },
            }
          ).catch(() => null);

          if (statusRes && statusRes.ok) {
            const statusJson = await statusRes.json().catch(() => null);
            if (statusJson && statusJson.transaction_status) {
              const updated = await applyTransactionUpdateIdempotent({
                db,
                orderId,
                midtransPayload: statusJson,
                dispatchNotification,
                getTokensForStudent,
              });
              if (updated.found && updated.txData) {
                txData = updated.txData;
              }
            }
          }
        }

        sendJson(res, 200, {
          ok: true,
          message: 'Status transaksi berhasil diambil.',
          data: txData,
        });
        return;
      }

      sendJson(res, 404, {
        ok: false,
        errorCode: 'NOT_FOUND',
        message: 'Endpoint tidak ditemukan.',
      });
    } catch (error) {
      if (error && error.message === 'INVOICE_ALREADY_SETTLED') {
        sendJson(res, 409, {
          ok: false,
          errorCode: 'CONFLICT',
          message: 'Denda ini sudah lunas atau dibebaskan.',
        });
        return;
      }
      console.error('[PAYMENT SERVER]', error);
      sendJson(res, 500, {
        ok: false,
        errorCode: 'INTERNAL_ERROR',
        message: 'Terjadi kesalahan pada server pembayaran.',
      });
    }
  });
};

module.exports = {
  generateMidtransOrderId,
  verifyMidtransSignature,
  mapMidtransStatus,
  applyTransactionUpdateIdempotent,
  createPaymentHttpServer,
};
