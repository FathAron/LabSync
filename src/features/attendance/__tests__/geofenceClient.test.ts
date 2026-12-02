import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  buildBackendUrlCandidates,
  extractLanHostFromUri,
  isPrivateLanIpv4,
  rewriteLocalhostUrl,
} from '../../../utils/urlRewrite';
import {
  issueFromAttendanceApiError,
  issueFromLocationFailure,
} from '../utils/geofenceErrors';

describe('Expo Go Backend URL Resolver (urlRewrite)', () => {
  it('ekstraksi host LAN mengabaikan localhost, 127.0.0.1, dan tunnel .exp.direct', () => {
    assert.equal(extractLanHostFromUri('192.168.1.42:8081'), '192.168.1.42');
    assert.equal(extractLanHostFromUri('exp://10.20.30.40:8081'), '10.20.30.40');
    assert.equal(extractLanHostFromUri('localhost:8081'), '');
    assert.equal(extractLanHostFromUri('127.0.0.1:8081'), '');
    assert.equal(extractLanHostFromUri('abcd.anonymous.exp.direct:80'), '');
    assert.equal(extractLanHostFromUri(''), '');
    assert.equal(isPrivateLanIpv4('192.168.18.5'), true);
    assert.equal(isPrivateLanIpv4('10.137.137.213'), true);
    assert.equal(isPrivateLanIpv4('172.20.1.5'), true);
    assert.equal(isPrivateLanIpv4('8.8.8.8'), false);
  });

  it('mengganti localhost/127.0.0.1 maupun IP LAN privat lama menjadi IP LAN Metro aktif di mobile', () => {
    assert.equal(
      rewriteLocalhostUrl('http://localhost:4000/api/attendance', '192.168.1.42', false),
      'http://192.168.1.42:4000'
    );
    assert.equal(
      rewriteLocalhostUrl('http://127.0.0.1:5050/', '192.168.1.42', false),
      'http://192.168.1.42:5050'
    );
    assert.equal(
      rewriteLocalhostUrl('http://192.168.18.5:4000', '10.137.137.213', false),
      'http://10.137.137.213:4000'
    );
    assert.equal(
      rewriteLocalhostUrl(undefined, '192.168.1.42', false),
      'http://192.168.1.42:4000'
    );
  });

  it('mempertahankan URL remote & menyelesaikan stale LAN IP saat browser Web berjalan di localhost', () => {
    assert.equal(
      rewriteLocalhostUrl(
        'https://api.labsync.campus.ac.id/api/attendance/',
        '192.168.1.42',
        false
      ),
      'https://api.labsync.campus.ac.id'
    );
    assert.equal(
      rewriteLocalhostUrl(
        'https://api.labsync.campus.ac.id',
        '192.168.1.42',
        true,
        'localhost'
      ),
      'https://api.labsync.campus.ac.id'
    );
    assert.equal(
      rewriteLocalhostUrl('http://localhost:4000', '192.168.1.42', true),
      'http://localhost:4000'
    );
    assert.equal(
      rewriteLocalhostUrl('http://192.168.18.5:4000', '', true, 'localhost'),
      'http://localhost:4000'
    );
    assert.deepEqual(
      buildBackendUrlCandidates('http://192.168.18.5:4000', '', true, 'localhost'),
      ['http://localhost:4000', 'http://192.168.18.5:4000']
    );
    assert.equal(rewriteLocalhostUrl('', '192.168.1.42', true), '');
  });
});

describe('Geofence UI Issue Mapping (geofenceErrors)', () => {
  it('memetakan kegagalan GPS lokal menjadi status & aksi yang tepat', () => {
    const gpsOff = issueFromLocationFailure({
      ok: false,
      errorCode: 'GPS_DISABLED',
      message: 'GPS nonaktif',
      canOpenSettings: true,
      servicesEnabled: false,
      accuracyMeters: null,
    });
    assert.equal(gpsOff.kind, 'GPS_DISABLED');
    assert.equal(gpsOff.canOpenSettings, true);

    const denied = issueFromLocationFailure({
      ok: false,
      errorCode: 'PERMISSION_DENIED',
      message: 'Izin lokasi ditolak',
      canOpenSettings: true,
      servicesEnabled: true,
      accuracyMeters: null,
    });
    assert.equal(denied.kind, 'PERMISSION_DENIED');
    assert.equal(denied.canOpenSettings, true);

    const mock = issueFromLocationFailure({
      ok: false,
      errorCode: 'MOCK_LOCATION',
      message: 'Fake GPS terdeteksi',
      canOpenSettings: false,
      servicesEnabled: true,
      accuracyMeters: 5,
    });
    assert.equal(mock.kind, 'MOCK_LOCATION');
    assert.equal(mock.accuracyMeters, 5);

    const lowAcc = issueFromLocationFailure({
      ok: false,
      errorCode: 'LOW_ACCURACY',
      message: 'Akurasi 260m',
      canOpenSettings: false,
      servicesEnabled: true,
      accuracyMeters: 260,
    });
    assert.equal(lowAcc.kind, 'LOW_ACCURACY');
    assert.equal(lowAcc.accuracyMeters, 260);
    assert.ok(lowAcc.message.includes('Lokasi belum cukup akurat'));
  });

  it('memetakan respons error API backend geofencing secara lengkap', () => {
    const outside = issueFromAttendanceApiError({
      ok: false,
      success: false,
      message: 'Anda berada di luar radius laboratorium.',
      data: {
        code: 'OUTSIDE_GEOFENCE',
        geofence: {
          status: 'OUTSIDE_GEOFENCE',
          laboratoryName: 'Lab Jaringan Komputer',
          distanceMeters: 148,
          radiusMeters: 50,
          accuracyMeters: 14,
          validatedAt: '2026-12-01T10:00:00.000Z',
        },
      },
    });
    assert.equal(outside?.kind, 'OUTSIDE_GEOFENCE');
    assert.equal(outside?.laboratoryName, 'Lab Jaringan Komputer');
    assert.equal(outside?.distanceMeters, 148);
    assert.equal(outside?.radiusMeters, 50);
    assert.equal(outside?.accuracyMeters, 14);

    const stale = issueFromAttendanceApiError({
      ok: false,
      success: false,
      message: 'Lokasi kadaluarsa',
      data: { code: 'LOCATION_STALE', accuracyMeters: 22 },
    });
    assert.equal(stale?.kind, 'LOW_ACCURACY');
    assert.equal(stale?.accuracyMeters, 22);

    const lowAcc = issueFromAttendanceApiError({
      ok: false,
      success: false,
      message: 'Akurasi GPS rendah',
      data: { code: 'LOW_GPS_ACCURACY', accuracyMeters: 190 },
    });
    assert.equal(lowAcc?.kind, 'LOW_ACCURACY');
    assert.equal(lowAcc?.accuracyMeters, 190);

    const reqLoc = issueFromAttendanceApiError({
      ok: false,
      success: false,
      message: 'GPS wajib aktif',
      data: { code: 'LOCATION_REQUIRED' },
    });
    assert.equal(reqLoc?.kind, 'GPS_DISABLED');
    assert.equal(reqLoc?.canOpenSettings, true);

    const mockApi = issueFromAttendanceApiError({
      ok: false,
      success: false,
      message: 'Lokasi palsu terdeteksi',
      data: { code: 'MOCK_LOCATION_DETECTED' },
    });
    assert.equal(mockApi?.kind, 'MOCK_LOCATION');

    const unconfigured = issueFromAttendanceApiError({
      ok: false,
      success: false,
      message: 'Koordinat lab belum diatur',
      data: { code: 'LAB_GEOFENCE_NOT_CONFIGURED' },
    });
    assert.equal(unconfigured?.kind, 'LAB_NOT_CONFIGURED');

    const generic = issueFromAttendanceApiError({
      ok: false,
      success: false,
      message: 'Token tidak valid',
      data: { code: 'QR_INVALID' },
    });
    assert.equal(generic, null);
  });
});
