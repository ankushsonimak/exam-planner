import type { DemoProgress, PersistedState, Plan } from '../types';
import { formatDisplayDate } from './dates';
import { parsePersistedState } from './storage';

const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3';

export const BACKUP_MIME_TYPE = 'application/json';
export const BACKUP_PREFIX = 'exam-planner-';
export const MAX_SYLLABUS_IMPORT_CHARS = 8000;
export const MAX_BACKUP_BYTES = 512_000;

export const GOOGLE_DOC_MIME = 'application/vnd.google-apps.document';
export const FOLDER_MIME = 'application/vnd.google-apps.folder';

export interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
  size?: string;
  webViewLink?: string;
  appProperties?: Record<string, string>;
}

export class DriveApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'DriveApiError';
    this.status = status;
  }
}

export function escapeDriveQueryValue(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

export function buildDriveSearchQuery(
  search: string,
  mode: 'syllabus' | 'backups' | 'recent'
): string {
  const parts: string[] = ['trashed = false', `mimeType != '${FOLDER_MIME}'`];
  const trimmed = search.trim();
  if (trimmed) {
    parts.push(`name contains '${escapeDriveQueryValue(trimmed)}'`);
  }
  if (mode === 'syllabus') {
    parts.push(
      `(mimeType = '${GOOGLE_DOC_MIME}' or mimeType = 'text/plain' or mimeType = 'text/markdown' or name contains '.txt' or name contains '.md')`
    );
  } else if (mode === 'backups') {
    parts.push(
      `(mimeType = '${BACKUP_MIME_TYPE}' and (name contains '${BACKUP_PREFIX}' or appProperties has { key='app' and value='exam-planner-agent' }))`
    );
  }
  return parts.join(' and ');
}

export function formatPlanBackupFileName(subject: string): string {
  const slug = subject
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return `${BACKUP_PREFIX}${slug || 'study-plan'}.json`;
}

export function formatNotesExportFileName(subject: string): string {
  const slug = subject
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return `${BACKUP_PREFIX}${slug || 'study-plan'}-notes.txt`;
}

export function extractSubjectFromFilename(name: string): string {
  const withoutExt = name.replace(/\.(txt|md|docx?|pdf|json)$/i, '');
  const cleaned = withoutExt.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  return cleaned.slice(0, 80);
}

export function sanitizeImportedText(raw: string, maxChars = MAX_SYLLABUS_IMPORT_CHARS): string {
  const cleaned = raw
    .replace(/\uFEFF/g, '')
    .replace(/\r\n/g, '\n')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim();
  return cleaned.slice(0, maxChars);
}

export function buildPlanNotesExportText(plan: Plan): string {
  const lines: string[] = [
    `Subject: ${plan.subject}`,
    `Exam date: ${formatDisplayDate(plan.examDate)}`,
    `Daily study target: ${plan.hoursPerDay} hr${plan.hoursPerDay === 1 ? '' : 's'}/day`,
    `Topics: ${plan.topics.length}`,
    '',
    'STUDY PLAN & NOTES',
    '==================',
    '',
  ];

  for (const topic of plan.topics) {
    lines.push(
      `${topic.title} (${topic.unit ? `${topic.unit}, ` : ''}${topic.difficulty}, ${topic.minutes} min)`
    );
    lines.push(`Scheduled: ${formatDisplayDate(topic.dayDate)} | Status: ${topic.status}`);
    if (topic.lastScore !== null) {
      lines.push(`Last quiz score: ${topic.lastScore}/5`);
    }
    if (topic.content) {
      lines.push(`Summary: ${topic.content.notes.summary}`);
      lines.push('Key points:');
      for (const kp of topic.content.notes.keyPoints) {
        lines.push(`- ${kp}`);
      }
      lines.push('Key terms:');
      for (const kt of topic.content.notes.keyTerms) {
        lines.push(`- ${kt.term}: ${kt.meaning}`);
      }
      lines.push(`Exam tip: ${topic.content.notes.examTip}`);
    } else {
      lines.push('(Notes not generated yet. Open this topic in Exam Planner Agent.)');
    }
    lines.push('');
  }

  lines.push('AI can make mistakes. Check important points in your textbook.');
  return lines.join('\n');
}

export function isSafeGoogleUrl(url: string | undefined): url is string {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return (
      parsed.protocol === 'https:' &&
      (parsed.hostname === 'drive.google.com' ||
        parsed.hostname === 'docs.google.com' ||
        parsed.hostname.endsWith('.google.com'))
    );
  } catch {
    return false;
  }
}

export function formatDriveFileSize(sizeStr?: string): string {
  if (!sizeStr) return '';
  const bytes = Number(sizeStr);
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function getFriendlyFileType(mimeType: string): string {
  if (mimeType === GOOGLE_DOC_MIME) return 'Google Doc';
  if (mimeType === 'application/vnd.google-apps.spreadsheet') return 'Google Sheet';
  if (mimeType === 'application/vnd.google-apps.presentation') return 'Google Slides';
  if (mimeType === BACKUP_MIME_TYPE) return 'JSON backup';
  if (mimeType === 'text/plain') return 'Text file';
  if (mimeType === 'text/markdown') return 'Markdown';
  if (mimeType === 'application/pdf') return 'PDF';
  return 'File';
}

async function parseErrorResponse(res: Response): Promise<DriveApiError> {
  if (res.status === 401) {
    return new DriveApiError(
      'Your Google Drive session expired. Please sign in again.',
      401
    );
  }
  if (res.status === 403) {
    return new DriveApiError(
      'Google Drive permission was denied for this action.',
      403
    );
  }
  if (res.status === 404) {
    return new DriveApiError('That Google Drive file could not be found.', 404);
  }
  return new DriveApiError('Google Drive request failed. Please try again.', res.status);
}

export async function listDriveFiles(params: {
  token: string;
  search?: string;
  mode: 'syllabus' | 'backups' | 'recent';
  pageSize?: number;
}): Promise<DriveFileItem[]> {
  const q = buildDriveSearchQuery(params.search ?? '', params.mode);
  const url = new URL(`${DRIVE_API_BASE}/files`);
  url.searchParams.set('q', q);
  url.searchParams.set('pageSize', String(params.pageSize ?? 25));
  url.searchParams.set('orderBy', 'modifiedTime desc');
  url.searchParams.set(
    'fields',
    'files(id,name,mimeType,modifiedTime,size,webViewLink,appProperties)'
  );
  url.searchParams.set('spaces', 'drive');

  const res = await fetch(url.toString(), {
    headers: { Authorization: `Bearer ${params.token}` },
  });
  if (!res.ok) throw await parseErrorResponse(res);

  const data = (await res.json()) as { files?: unknown };
  if (!Array.isArray(data.files)) return [];

  return data.files.filter((item): item is DriveFileItem => {
    if (!item || typeof item !== 'object') return false;
    const f = item as Record<string, unknown>;
    return (
      typeof f.id === 'string' &&
      typeof f.name === 'string' &&
      typeof f.mimeType === 'string'
    );
  });
}

export async function readDriveSyllabusText(
  token: string,
  file: DriveFileItem
): Promise<{ text: string; truncated: boolean }> {
  const endpoint =
    file.mimeType === GOOGLE_DOC_MIME
      ? `${DRIVE_API_BASE}/files/${encodeURIComponent(file.id)}/export?mimeType=text%2Fplain`
      : `${DRIVE_API_BASE}/files/${encodeURIComponent(file.id)}?alt=media`;

  const res = await fetch(endpoint, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw await parseErrorResponse(res);

  const raw = await res.text();
  const normalized = raw
    .replace(/\uFEFF/g, '')
    .replace(/\r\n/g, '\n')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim();

  if (!normalized) {
    throw new DriveApiError('That file appears to be empty.', 400);
  }
  const truncated = normalized.length > MAX_SYLLABUS_IMPORT_CHARS;
  return {
    text: normalized.slice(0, MAX_SYLLABUS_IMPORT_CHARS),
    truncated,
  };
}

function buildMultipartBody(
  metadata: Record<string, unknown>,
  content: string,
  mimeType: string
): { body: Blob; contentType: string } {
  const boundary = `exam_planner_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const bodyString =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: ${mimeType}; charset=UTF-8\r\n\r\n` +
    `${content}\r\n` +
    `--${boundary}--`;

  return {
    body: new Blob([bodyString], { type: `multipart/related; boundary=${boundary}` }),
    contentType: `multipart/related; boundary=${boundary}`,
  };
}

export async function savePlanBackupToDrive(params: {
  token: string;
  plan: Plan;
  demo: DemoProgress;
  existingFileId?: string;
  fileName?: string;
}): Promise<DriveFileItem> {
  const payload: PersistedState = {
    version: 1,
    plan: params.plan,
    demo: params.demo,
  };
  const jsonText = JSON.stringify(payload, null, 2);
  if (jsonText.length > MAX_BACKUP_BYTES) {
    throw new DriveApiError('Study plan backup is too large to upload.', 413);
  }

  const name = params.fileName || formatPlanBackupFileName(params.plan.subject);
  const metadata: Record<string, unknown> = params.existingFileId
    ? { name, appProperties: { app: 'exam-planner-agent', kind: 'plan-backup' } }
    : {
        name,
        mimeType: BACKUP_MIME_TYPE,
        appProperties: { app: 'exam-planner-agent', kind: 'plan-backup' },
      };

  const { body, contentType } = buildMultipartBody(metadata, jsonText, BACKUP_MIME_TYPE);
  const isUpdate = Boolean(params.existingFileId);
  const endpoint = isUpdate
    ? `${DRIVE_UPLOAD_BASE}/files/${encodeURIComponent(params.existingFileId!)}?uploadType=multipart&fields=id,name,mimeType,modifiedTime,size,webViewLink,appProperties`
    : `${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&fields=id,name,mimeType,modifiedTime,size,webViewLink,appProperties`;

  const res = await fetch(endpoint, {
    method: isUpdate ? 'PATCH' : 'POST',
    headers: {
      Authorization: `Bearer ${params.token}`,
      'Content-Type': contentType,
    },
    body,
  });
  if (!res.ok) throw await parseErrorResponse(res);
  return (await res.json()) as DriveFileItem;
}

export async function readPlanBackupFromDrive(
  token: string,
  fileId: string
): Promise<Plan> {
  const res = await fetch(`${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?alt=media`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw await parseErrorResponse(res);

  const raw = await res.text();
  if (raw.length > MAX_BACKUP_BYTES) {
    throw new DriveApiError('That backup file is too large to be valid.', 400);
  }
  const validated = parsePersistedState(raw);
  if (!validated.plan) {
    throw new DriveApiError(
      'That file does not contain a valid Exam Planner study plan.',
      400
    );
  }
  return validated.plan;
}

export async function exportStudyNotesToDrive(params: {
  token: string;
  plan: Plan;
}): Promise<DriveFileItem> {
  const text = buildPlanNotesExportText(params.plan);
  const metadata = {
    name: formatNotesExportFileName(params.plan.subject),
    mimeType: 'text/plain',
    appProperties: { app: 'exam-planner-agent', kind: 'notes-export' },
  };
  const { body, contentType } = buildMultipartBody(metadata, text, 'text/plain');
  const res = await fetch(
    `${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&fields=id,name,mimeType,modifiedTime,size,webViewLink,appProperties`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${params.token}`,
        'Content-Type': contentType,
      },
      body,
    }
  );
  if (!res.ok) throw await parseErrorResponse(res);
  return (await res.json()) as DriveFileItem;
}

export async function deleteDriveFile(token: string, fileId: string): Promise<void> {
  const res = await fetch(`${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw await parseErrorResponse(res);
}
