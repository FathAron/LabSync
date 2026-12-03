/**
 * Membuat fungsi klasifikasi sentimen berbasis model linear TF-IDF murni di JavaScript.
 * - Tugas: Memvalidasi versi skema dan metode preprocessing model, lalu mengembalikan fungsi `classify(text)`.
 * - Mengurus: Struktur model sentimen (`vocabulary`, `idf`, `weights`, `bias`, `aliases`, `labels`).
 * - Berkaitan dengan: Fitur analisis sentimen EDOM (`model-edom/sentiment.js`).
 */
// Pure JavaScript inference. No network calls or native dependencies.
function createSentimentClassifier(model) {
  if (model.schema_version !== 1 || ![
    'ascii_lowercase_words_unigram_bigram_sublinear_tf_l2_v1',
    'unicode_nfkd_ascii_words_unigram_bigram_sublinear_tf_l2_v1'
  ].includes(model.preprocessing)) {
    throw new Error('Unsupported sentiment model format');
  }
  /**
   * Mengecek apakah suatu properti dimiliki langsung oleh objek (bukan dari prototype).
   * - Tugas: Memanggil `Object.prototype.hasOwnProperty.call` secara aman.
   * - Mengurus: Pengecekan key pada objek kamus `aliases` dan `vocabulary`.
   * - Berkaitan dengan: Fungsi `classify` di dalam `createSentimentClassifier`.
   */
  const owns = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
  /**
   * Mengklasifikasikan teks masukan ke dalam label sentimen berdasarkan model yang dimuat.
   * - Tugas: Melakukan normalisasi teks, tokenisasi unigram/bigram, pembobotan sublinear TF-IDF + L2 norm, lalu menghitung skor linear per kelas.
   * - Mengurus: Data teks input, vektor fitur `counts`/`values`, dan hasil prediksi (`label`, `status`, `scores`, `scoreType`).
   * - Berkaitan dengan: `createSentimentClassifier` dan model EDOM.
   */
  return function classify(text) {
    if (typeof text !== 'string') throw new TypeError('text must be a string');
    const normalized = model.preprocessing.startsWith('unicode_')
      ? text.replace(/<[^>]*>/g, ' ').normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '').toLowerCase()
      : text.toLowerCase();
    const words = (normalized.match(/[a-z0-9]+/g) || [])
      .map(w => owns(model.aliases, w) ? model.aliases[w] : w);
    const grams = words.concat(words.slice(1).map((w, i) => words[i] + ' ' + w));
    const counts = new Map();
    for (const gram of grams) {
      if (owns(model.vocabulary, gram)) {
        const index = model.vocabulary[gram];
        counts.set(index, (counts.get(index) || 0) + 1);
      }
    }
    if (counts.size === 0) {
      return {label: null, status: words.length ? 'unknown_vocabulary' : 'empty_input',
        scores: null, scoreType: 'none', experimental: true};
    }
    const values = Array.from(counts, ([i, count]) =>
      [i, (1 + Math.log(count)) * model.idf[i]]);
    const norm = Math.sqrt(values.reduce((sum, pair) => sum + pair[1] ** 2, 0));
    const scores = model.weights.map((weights, c) =>
      values.reduce((score, [i, value]) => score + weights[i] * value / norm, model.bias[c]));
    const best = scores.indexOf(Math.max(...scores));
    return {label: model.labels[best], status: 'predicted',
      scores, scoreType: model.algorithm === 'LinearSVC' ? 'decision_margin' : 'log_score',
      experimental: model.status !== 'production'};
  };
}

module.exports = {createSentimentClassifier};
