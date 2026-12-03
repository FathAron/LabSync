const { cert, initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const sa = require('./service-account.json');

initializeApp({ credential: cert(sa) });
const db = getFirestore();

/**
 * Fungsi utilitas CLI untuk memeriksa data praktikan dan sesi aktif kelas C di Firestore.
 * - Tugas: Mengambil koleksi `users` (khusus role `student`) dan `sessions` berstatus `ACTIVE` lalu mencetak ringkasannya ke konsol.
 * - Mengurus: Pembacaan data Firestore (`db.collection('users')` dan `db.collection('sessions')`).
 * - Berkaitan dengan: Firebase Admin SDK, `service-account.json`, dan skema koleksi `users` serta `sessions`.
 */
async function run() {
  const users = await db.collection('users').get();
  console.log('USERS:');
  users.forEach(doc => {
    const d = doc.data();
    if (d.role === 'student') {
      console.log(doc.id, '=>', d.name, d.email, 'class:', d.className, d.class, d.classCode);
    }
  });

  const sessions = await db.collection('sessions').where('status', '==', 'ACTIVE').get();
  console.log('\nACTIVE SESSIONS for C:');
  sessions.forEach(doc => {
    const d = doc.data();
    if (d.className === 'C' || d.className === 'Kelas C' || d.mainClass === 'Kelas C' || d.class === 'Kelas C' || d.class === 'C') {
      console.log(doc.id, '=>', JSON.stringify(d));
    }
  });
}

run().catch(console.error);
