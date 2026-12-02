import assert from 'node:assert/strict';
import test from 'node:test';

import type { Laboratory, Session } from '../../../types/models';
import {
  buildLaboratoryListItems,
  calculateDistanceMeters,
  computeMapBounds,
  filterLaboratoryItems,
  formatLabCoordinates,
  hasValidLabCoordinates,
  offsetOverlappingMarkerPoints,
  resolveSelectedLaboratoryId,
} from '../mapFilterUtils';

const makeLab = (overrides: Partial<Laboratory> = {}): Laboratory => ({
  id: 'lab-1',
  name: 'Lab C1',
  courseCode: 'PPK101',
  courseName: 'Pemrograman Platform Khusus',
  locationName: 'Gedung E Lt 2',
  latitude: -7.0502,
  longitude: 110.4401,
  radiusMeters: 50,
  gracePeriodMinutes: 15,
  aslabId: 'aslab-1',
  assistantIds: ['asp-1'],
  studentIds: ['stu-1', 'stu-2'],
  createdAt: '2026-11-01T00:00:00.000Z',
  updatedAt: '2026-11-01T00:00:00.000Z',
  ...overrides,
});

const makeSession = (overrides: Partial<Session> = {}): Session => ({
  id: 'sess-1',
  laboratoryId: 'lab-1',
  laboratoryName: 'Lab C1',
  courseName: 'Pemrograman Platform Khusus',
  courseCode: 'PPK101',
  moduleCode: 'P06',
  moduleTitle: 'Maps & Telemetry',
  className: 'Kelas C',
  class: 'Kelas C',
  day: 'Selasa',
  date: '2026-12-01',
  startTime: '10:00',
  endTime: '12:00',
  time: '10:00 - 12:00 WIB',
  room: 'Lab C1',
  assistantId: 'asp-1',
  assistantName: 'Asprak Satu',
  totalStudents: 25,
  status: 'ACTIVE',
  openedAt: '10:00 WIB',
  closedAt: null,
  notes: '',
  createdAt: '2026-12-01T02:00:00.000Z',
  updatedAt: '2026-12-01T03:00:00.000Z',
  ...overrides,
});

test('hasValidLabCoordinates validates finite non-zero WGS84 coordinates and rejects corrupt/missing values', () => {
  assert.equal(hasValidLabCoordinates(makeLab()), true);
  assert.equal(hasValidLabCoordinates(makeLab({ latitude: 0, longitude: 0 })), false);
  assert.equal(hasValidLabCoordinates(makeLab({ latitude: Number.NaN })), false);
  assert.equal(
    hasValidLabCoordinates({ latitude: undefined as unknown as number, longitude: 110.44 }),
    false
  );
  assert.equal(hasValidLabCoordinates(makeLab({ latitude: 95, longitude: 110.44 })), false);
  assert.equal(hasValidLabCoordinates(makeLab({ longitude: 210 })), false);
  assert.equal(formatLabCoordinates(makeLab({ latitude: 0, longitude: 0 })), 'Koordinat belum diatur');
  assert.equal(formatLabCoordinates(makeLab({ latitude: -7.05, longitude: 110.44 })), '-7.05000, 110.44000');
});

test('handles 0, 1, 2, many, and mixed-coordinate laboratories safely', () => {
  assert.equal(computeMapBounds([]), null);

  const single = computeMapBounds([makeLab({ id: 'only', latitude: -7.05, longitude: 110.44 })]);
  assert.ok(single);
  assert.equal(single.count, 1);
  assert.equal(single.isSinglePoint, true);

  const manyLabs = Array.from({ length: 12 }, (_, idx) =>
    makeLab({
      id: `lab-${idx + 1}`,
      name: `Lab R${idx + 1}`,
      latitude: idx === 11 ? 0 : -7.04 - idx * 0.001,
      longitude: idx === 11 ? 0 : 110.43 + idx * 0.001,
    })
  );

  const bounds = computeMapBounds(manyLabs);
  assert.ok(bounds);
  assert.equal(bounds.count, 11);
  assert.equal(bounds.isSinglePoint, false);
  assert.ok(bounds.north > bounds.south);
  assert.ok(bounds.east > bounds.west);

  // Far-apart coordinates still yield valid bounding envelope
  const farBounds = computeMapBounds([
    makeLab({ id: 'semarang', latitude: -7.05, longitude: 110.44 }),
    makeLab({ id: 'jakarta', latitude: -6.2, longitude: 106.82 }),
  ]);
  assert.ok(farBounds);
  assert.equal(farBounds.count, 2);
  assert.equal(farBounds.isSinglePoint, false);
});

test('offsetOverlappingMarkerPoints spreads stacked markers cleanly without shifting isolated markers', () => {
  const stackedA = makeLab({ id: 'c1', name: 'Lab C1', latitude: -7.0505, longitude: 110.4405 });
  const stackedB = makeLab({ id: 'c2', name: 'Lab C2', latitude: -7.0505, longitude: 110.4405 });
  const isolated = makeLab({ id: 'e1', name: 'Lab E1', latitude: -7.053, longitude: 110.443 });
  const invalid = makeLab({ id: 'bad', name: 'Lab Belum GPS', latitude: 0, longitude: 0 });

  const positioned = offsetOverlappingMarkerPoints([stackedA, stackedB, isolated, invalid]);
  assert.equal(positioned.length, 3);

  const pA = positioned.find((p) => p.id === 'c1');
  const pB = positioned.find((p) => p.id === 'c2');
  const pE = positioned.find((p) => p.id === 'e1');

  assert.ok(pA && pB && pE);
  assert.equal(pA.isOffset, true);
  assert.equal(pB.isOffset, true);
  assert.equal(pA.clusterSize, 2);
  assert.notEqual(pA.latitude, pB.latitude);
  assert.equal(pE.isOffset, false);
  assert.equal(pE.latitude, -7.053);
});

test('search, filter modes, missing coordinates filter, and reset work across name, course, and location', () => {
  const labs: Laboratory[] = [
    makeLab({
      id: 'lab-1',
      name: 'Lab C1',
      courseCode: 'PPK101',
      courseName: 'Pemrograman Platform Khusus',
      locationName: 'Gedung E Lantai 2',
    }),
    makeLab({
      id: 'lab-2',
      name: 'Lab Jaringan',
      courseCode: 'JARKOM202',
      courseName: 'Jaringan Komputer',
      locationName: 'Gedung B Lantai 3',
      latitude: -7.052,
      longitude: 110.442,
    }),
    makeLab({
      id: 'lab-3',
      name: 'Lab Basis Data',
      courseCode: 'BASDAT105',
      courseName: 'Basis Data Lanjut',
      locationName: 'Gedung A Sayap Timur',
      latitude: 0,
      longitude: 0,
    }),
  ];

  const sessions: Session[] = [makeSession({ laboratoryId: 'lab-1', status: 'ACTIVE' })];
  const userPoint = { latitude: -7.0503, longitude: 110.4402 };
  const items = buildLaboratoryListItems(labs, sessions, userPoint);

  assert.equal(items.length, 3);
  assert.equal(items[0].laboratory.id, 'lab-1');
  assert.equal(items[0].statusTag, 'ongoing');

  // Search by location
  const byLocation = filterLaboratoryItems(items, { searchQuery: 'Gedung B' });
  assert.deepEqual(
    byLocation.map((x) => x.laboratory.id),
    ['lab-2']
  );

  // Search by course code
  const byCourseCode = filterLaboratoryItems(items, { searchQuery: 'basdat' });
  assert.deepEqual(
    byCourseCode.map((x) => x.laboratory.id),
    ['lab-3']
  );

  // Filter: active ongoing sessions only
  const activeOnly = filterLaboratoryItems(items, { filterMode: 'active' });
  assert.deepEqual(
    activeOnly.map((x) => x.laboratory.id),
    ['lab-1']
  );

  // Filter: available (not currently active)
  const availableOnly = filterLaboratoryItems(items, { filterMode: 'available' });
  assert.deepEqual(
    availableOnly.map((x) => x.laboratory.id),
    ['lab-2', 'lab-3']
  );

  // Filter: missing coordinates
  const noCoordsOnly = filterLaboratoryItems(items, { filterMode: 'no_coords' });
  assert.deepEqual(
    noCoordsOnly.map((x) => x.laboratory.id),
    ['lab-3']
  );

  // Not found query -> empty, then reset returns all 3
  const empty = filterLaboratoryItems(items, { searchQuery: 'Laboratorium Nuklir' });
  assert.equal(empty.length, 0);
  const reset = filterLaboratoryItems(items, { searchQuery: '', filterMode: 'all' });
  assert.equal(reset.length, 3);
});

test('resolveSelectedLaboratoryId synchronizes selection and falls back safely when filter changes', () => {
  const labs = [
    makeLab({ id: 'lab-1', name: 'Lab C1' }),
    makeLab({ id: 'lab-2', name: 'Lab C2', latitude: -7.051, longitude: 110.441 }),
  ];
  const items = buildLaboratoryListItems(labs, []);

  assert.equal(resolveSelectedLaboratoryId(items, 'lab-2'), 'lab-2');
  assert.equal(resolveSelectedLaboratoryId(items, 'nonexistent', 'lab-2'), 'lab-2');
  assert.equal(resolveSelectedLaboratoryId(items, 'nonexistent'), 'lab-1');
  assert.equal(resolveSelectedLaboratoryId([], 'lab-1'), '');

  const dist = calculateDistanceMeters(-7.0502, 110.4401, -7.0502, 110.441);
  assert.ok(dist !== null && dist > 80 && dist < 120);
});
