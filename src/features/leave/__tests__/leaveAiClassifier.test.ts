import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { classifyLeaveDomainReason } from '../../../utils/leaveAiClassifier';

describe('Offline Leave AI Classifier (leaveAiClassifier)', () => {
  it('mengklasifikasikan alasan sakit gigi dan sakit perut menjadi Sakit / Kesehatan', () => {
    const res1 = classifyLeaveDomainReason('Sakit gigi');
    const res2 = classifyLeaveDomainReason('Sakit perut Kak');
    const res3 = classifyLeaveDomainReason('Demam tinggi harus ke puskesmas');

    assert.equal(res1?.category, 'Sakit / Kesehatan');
    assert.equal(res2?.category, 'Sakit / Kesehatan');
    assert.equal(res3?.category, 'Sakit / Kesehatan');
  });

  it('mengklasifikasikan keperluan keluarga, akademik, dan transportasi dengan tepat', () => {
    assert.equal(
      classifyLeaveDomainReason('Ada acara pernikahan kakak di luar kota')?.category,
      'Keperluan Keluarga'
    );
    assert.equal(
      classifyLeaveDomainReason('Mengikuti lomba hackathon tingkat nasional')?.category,
      'Kegiatan Akademik / Dinas'
    );
    assert.equal(
      classifyLeaveDomainReason('Motor mogok dan ban bocor di jalan')?.category,
      'Kendala Transportasi / Teknis'
    );
  });

  it('mengembalikan null untuk input kosong atau teks tanpa kata kunci domain izin', () => {
    assert.equal(classifyLeaveDomainReason('   '), null);
    assert.equal(classifyLeaveDomainReason('zxqvbnm qwertyuiop'), null);
  });
});
