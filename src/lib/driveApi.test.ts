import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildDriveSearchQuery,
  buildPlanNotesExportText,
  escapeDriveQueryValue,
  extractSubjectFromFilename,
  formatDriveFileSize,
  formatNotesExportFileName,
  formatPlanBackupFileName,
  isSafeGoogleUrl,
  sanitizeImportedText,
} from './driveApi.ts';
import { buildPlan } from './planner.ts';

test('escapeDriveQueryValue escapes backslashes and single quotes', () => {
  assert.equal(escapeDriveQueryValue("DBMS's \\ Unit 1"), "DBMS\\'s \\\\ Unit 1");
});

test('buildDriveSearchQuery scopes syllabus, backups, and recent cleanly', () => {
  const syllabusQ = buildDriveSearchQuery("OS's Notes", 'syllabus');
  assert.match(syllabusQ, /trashed = false/);
  assert.match(syllabusQ, /name contains 'OS\\'s Notes'/);
  assert.match(syllabusQ, /application\/vnd\.google-apps\.document/);

  const backupQ = buildDriveSearchQuery('', 'backups');
  assert.match(backupQ, /application\/json/);
  assert.match(backupQ, /exam-planner-/);

  const recentQ = buildDriveSearchQuery('', 'recent');
  assert.match(recentQ, /trashed = false/);
  assert.doesNotMatch(recentQ, /exam-planner-/);
});

test('filename formatters produce safe lowercase Drive filenames', () => {
  assert.equal(
    formatPlanBackupFileName('Database Management Systems!'),
    'exam-planner-database-management-systems.json'
  );
  assert.equal(
    formatNotesExportFileName('Operating Systems (CS-301)'),
    'exam-planner-operating-systems-cs-301-notes.txt'
  );
  assert.equal(extractSubjectFromFilename('DBMS_Syllabus-2026.txt'), 'DBMS Syllabus 2026');
});

test('sanitizeImportedText strips control chars and respects max length', () => {
  const out = sanitizeImportedText('\uFEFFUnit 1\r\nIntro\u0000\u0007', 12);
  assert.equal(out, 'Unit 1\nIntro');
});

test('isSafeGoogleUrl only allows https Google domains', () => {
  assert.equal(isSafeGoogleUrl('https://drive.google.com/file/d/abc/view'), true);
  assert.equal(isSafeGoogleUrl('https://docs.google.com/document/d/abc/edit'), true);
  assert.equal(isSafeGoogleUrl('javascript:alert(1)'), false);
  assert.equal(isSafeGoogleUrl('https://evil.example.com/drive.google.com'), false);
  assert.equal(isSafeGoogleUrl('http://drive.google.com/file/d/abc'), false);
});

test('formatDriveFileSize formats bytes, KB, and MB cleanly', () => {
  assert.equal(formatDriveFileSize('512'), '512 B');
  assert.equal(formatDriveFileSize('4096'), '4 KB');
  assert.equal(formatDriveFileSize('2097152'), '2.0 MB');
  assert.equal(formatDriveFileSize(undefined), '');
});

test('buildPlanNotesExportText formats plan summary cleanly', () => {
  const plan = buildPlan({
    subject: 'DBMS',
    examDate: '2026-12-30',
    hoursPerDay: 2,
    today: '2026-12-20',
    parsedTopics: [
      { title: 'ER Model', unit: 'Unit 1', difficulty: 'Easy' },
      { title: 'Normalization', unit: 'Unit 2', difficulty: 'Hard' },
      { title: 'Transactions', unit: 'Unit 3', difficulty: 'Medium' },
      { title: 'Indexing', unit: 'Unit 4', difficulty: 'Hard' },
      { title: 'Recovery', unit: 'Unit 5', difficulty: 'Medium' },
    ],
  });
  const text = buildPlanNotesExportText(plan);
  assert.match(text, /Subject: DBMS/);
  assert.match(text, /ER Model/);
  assert.match(text, /AI can make mistakes\. Check important points in your textbook\./);
});
