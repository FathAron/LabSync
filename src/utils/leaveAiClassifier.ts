export interface DomainLeaveCategoryMatch {
  category: string;
  confidence: number;
  matchedKeyword: string;
}

const DOMAIN_RULES: {
  category: string;
  confidence: number;
  keywords: RegExp;
}[] = [
  {
    category: 'Sakit / Kesehatan',
    confidence: 0.92,
    keywords:
      /\b(sakit|demam|panas|flu|batuk|pilek|pusing|migrain|mual|muntah|diare|gigi|perut|lambung|maag|radang|tipes|tifus|dbd|covid|asma|sesak|cedera|luka|kecelakaan|jatuh|dokter|klinik|puskesmas|igd|ugd|rs|rumah sakit|rawat|opname|istirahat|obat|infus|periksa|kontrol kesehatan|nyeri|haid)\b/i,
  },
  {
    category: 'Keperluan Keluarga',
    confidence: 0.88,
    keywords:
      /\b(keluarga|orang tua|ortu|ibu|ayah|mama|papa|bapak|nenek|kakek|kakak|adik|saudara|meninggal|wafat|duka|takziah|pemakaman|nikah|pernikahan|wisuda|acara keluarga|urusan keluarga|pulang kampung|mudik|mendadak|darurat keluarga)\b/i,
  },
  {
    category: 'Kegiatan Akademik / Dinas',
    confidence: 0.86,
    keywords:
      /\b(lomba|kompetisi|olimpiade|hackathon|seminar|konferensi|webinar|workshop|ujian|uts|uas|kuis|remedial|skripsi|tugas akhir|ta|sidang|bimbingan|organisasi|himpunan|bem|panitia|delegasi|kegiatan kampus|dinas|surat tugas|praktik lapangan)\b/i,
  },
  {
    category: 'Kendala Transportasi / Teknis',
    confidence: 0.82,
    keywords:
      /\b(ban bocor|bocoran|motor|mobil|macet|hujan deras|banjir|kereta|pesawat|bus|travel|kendaraan|mogok|kecelakaan lalu lintas|transportasi|ojek|listrik padam|mati lampu|jaringan bermasalah)\b/i,
  },
];

/**
 * Mengklasifikasikan alasan izin praktikan ke kategori terstruktur berbasis domain Bahasa Indonesia.
 * - Tugas: Mencocokkan teks alasan izin terhadap pola kata kunci `DOMAIN_RULES` dan mengembalikan kategori, skor keyakinan, serta kata kunci yang cocok.
 * - Mengurus: Data teks alasan izin (`reasonText`) dan hasil klasifikasi `DomainLeaveCategoryMatch`.
 * - Berkaitan dengan: `DOMAIN_RULES` serta fitur pengajuan dan tinjauan izin praktikum.
 */
export const classifyLeaveDomainReason = (
  reasonText: string
): DomainLeaveCategoryMatch | null => {
  const clean = String(reasonText || '').trim();
  if (!clean) return null;

  for (const rule of DOMAIN_RULES) {
    const match = rule.keywords.exec(clean);
    if (match) {
      return {
        category: rule.category,
        confidence: rule.confidence,
        matchedKeyword: match[1] || match[0],
      };
    }
  }

  return null;
};
