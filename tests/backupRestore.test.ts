import { describe, expect, it } from 'vitest';
import { validateOumateBackup } from '../src/lib/backupRestore';

describe('backupRestore (Offline JSON Backup Schema Validation)', () => {
  it('accepts valid OUMate v1 backups and rejects corrupted payloads', () => {
    expect(validateOumateBackup(null)).toBeNull();
    expect(validateOumateBackup({ app: 'WrongApp', version: 1 })).toBeNull();

    const valid = validateOumateBackup({
      app: 'OUMate',
      version: 1,
      exportedAt: '2026-12-17T00:00:00Z',
      db: {
        tasks: [],
        classSessions: [],
        gradeRecords: [],
        semesterSummaries: [],
        drlActivities: [],
        settings: { id: 'default' },
      },
      extras: {
        exams: [],
        sessionMarkers: {},
        attendance: {},
        homeAddress: '',
        personalization: {},
      },
    });
    expect(valid).not.toBeNull();
    expect(valid?.app).toBe('OUMate');
  });
});
