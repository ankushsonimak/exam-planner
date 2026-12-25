import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Cloud,
  CloudUpload,
  Download,
  ExternalLink,
  FileText,
  FolderOpen,
  Loader2,
  LogOut,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { DemoProgress, Plan } from '../types';
import {
  DriveApiError,
  deleteDriveFile,
  exportStudyNotesToDrive,
  extractSubjectFromFilename,
  formatDriveFileSize,
  formatPlanBackupFileName,
  getFriendlyFileType,
  isSafeGoogleUrl,
  listDriveFiles,
  readDriveSyllabusText,
  readPlanBackupFromDrive,
  savePlanBackupToDrive,
  type DriveFileItem,
} from '../lib/driveApi';
import { GoogleSignInButton } from './GoogleSignInButton';
import { SegmentedControl } from './SegmentedControl';
import { ConfirmDialog } from './ConfirmDialog';

export type DriveTab = 'syllabus' | 'backups' | 'recent';

interface GoogleDriveSheetProps {
  open: boolean;
  initialTab?: DriveTab;
  isCheckingAuth: boolean;
  needsAuth: boolean;
  isSigningIn: boolean;
  authNotice: string | null;
  user: User | null;
  token: string | null;
  plan: Plan | null;
  demo: DemoProgress;
  onClose: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
  onSessionExpired: (message: string) => void;
  onImportSyllabus: (data: {
    subject: string;
    syllabus: string;
    fileName: string;
    truncated: boolean;
  }) => void;
  onRestorePlan: (plan: Plan, fileName: string) => void;
  onNotify: (text: string, tone: 'success' | 'info' | 'warning') => void;
}

type PendingDriveAction =
  | { kind: 'delete'; file: DriveFileItem }
  | { kind: 'overwrite'; file: DriveFileItem }
  | { kind: 'restore'; file: DriveFileItem };

function formatRelativeDate(iso?: string): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function getInitials(user: User | null): string {
  const source = user?.displayName || user?.email || 'G';
  return source
    .split(/\s+|@/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

export function GoogleDriveSheet({
  open,
  initialTab = 'syllabus',
  isCheckingAuth,
  needsAuth,
  isSigningIn,
  authNotice,
  user,
  token,
  plan,
  demo,
  onClose,
  onSignIn,
  onSignOut,
  onSessionExpired,
  onImportSyllabus,
  onRestorePlan,
  onNotify,
}: GoogleDriveSheetProps) {
  const [activeTab, setActiveTab] = useState<DriveTab>(initialTab);
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [files, setFiles] = useState<DriveFileItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [isSavingBackup, setIsSavingBackup] = useState(false);
  const [isExportingNotes, setIsExportingNotes] = useState(false);
  const [pendingAction, setPendingAction] = useState<PendingDriveAction | null>(null);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (open) {
      setActiveTab(initialTab);
      setError(null);
      setAvatarFailed(false);
      closeRef.current?.focus();
    }
  }, [open, initialTab]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !pendingAction) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose, pendingAction]);

  const handleDriveError = useCallback(
    (err: unknown, fallback: string) => {
      if (err instanceof DriveApiError && err.status === 401) {
        onSessionExpired(err.message);
        return;
      }
      const message =
        err instanceof DriveApiError ? err.message : fallback;
      setError(message);
    },
    [onSessionExpired]
  );

  const loadFiles = useCallback(
    async (tab: DriveTab, query: string) => {
      if (!token) return;
      setIsLoading(true);
      setError(null);
      try {
        const result = await listDriveFiles({
          token,
          search: query,
          mode: tab,
          pageSize: 25,
        });
        setFiles(result);
      } catch (err) {
        setFiles([]);
        handleDriveError(err, 'Could not load files from Google Drive. Please try again.');
      } finally {
        setIsLoading(false);
      }
    },
    [token, handleDriveError]
  );

  useEffect(() => {
    if (!open || needsAuth || !token) return;
    void loadFiles(activeTab, searchQuery);
  }, [open, needsAuth, token, activeTab, searchQuery, loadFiles]);

  if (!open) return null;

  const handleImportClick = async (file: DriveFileItem) => {
    if (!token || busyId) return;
    setBusyId(file.id);
    setError(null);
    try {
      const result = await readDriveSyllabusText(token, file);
      onImportSyllabus({
        subject: extractSubjectFromFilename(file.name),
        syllabus: result.text,
        fileName: file.name,
        truncated: result.truncated,
      });
      onClose();
    } catch (err) {
      handleDriveError(err, 'Could not read that file from Google Drive.');
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveNewBackup = async () => {
    if (!token || !plan || isSavingBackup) return;
    setIsSavingBackup(true);
    setError(null);
    try {
      const saved = await savePlanBackupToDrive({ token, plan, demo });
      onNotify(`Saved backup "${saved.name}" to Google Drive.`, 'success');
      if (activeTab === 'backups' || activeTab === 'recent') {
        void loadFiles(activeTab, searchQuery);
      }
    } catch (err) {
      handleDriveError(err, 'Could not save your study plan backup to Google Drive.');
    } finally {
      setIsSavingBackup(false);
    }
  };

  const handleExportNotes = async () => {
    if (!token || !plan || isExportingNotes) return;
    setIsExportingNotes(true);
    setError(null);
    try {
      const saved = await exportStudyNotesToDrive({ token, plan });
      onNotify(`Exported notes as "${saved.name}".`, 'success');
      if (activeTab === 'recent') {
        void loadFiles(activeTab, searchQuery);
      }
    } catch (err) {
      handleDriveError(err, 'Could not export study notes to Google Drive.');
    } finally {
      setIsExportingNotes(false);
    }
  };

  const handleConfirmPendingAction = async () => {
    if (!token || !pendingAction) return;
    const action = pendingAction;
    setPendingAction(null);
    setBusyId(action.file.id);
    setError(null);

    try {
      if (action.kind === 'delete') {
        await deleteDriveFile(token, action.file.id);
        setFiles((prev) => prev.filter((f) => f.id !== action.file.id));
        onNotify(`Deleted "${action.file.name}" from Google Drive.`, 'info');
      } else if (action.kind === 'overwrite' && plan) {
        const updated = await savePlanBackupToDrive({
          token,
          plan,
          demo,
          existingFileId: action.file.id,
          fileName: action.file.name,
        });
        onNotify(`Updated backup "${updated.name}" in Google Drive.`, 'success');
        void loadFiles(activeTab, searchQuery);
      } else if (action.kind === 'restore') {
        const restored = await readPlanBackupFromDrive(token, action.file.id);
        onRestorePlan(restored, action.file.name);
        onClose();
      }
    } catch (err) {
      handleDriveError(err, 'The Google Drive action could not be completed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSearchQuery(searchInput.trim());
  };

  const isAvatarSafe =
    user?.photoURL && /^https:\/\/lh3\.googleusercontent\.com\//i.test(user.photoURL);

  const confirmDialogConfig = (() => {
    if (!pendingAction) return null;
    if (pendingAction.kind === 'delete') {
      return {
        title: 'Delete file from Google Drive?',
        description: `This will permanently delete "${pendingAction.file.name}" from your Google Drive. This cannot be undone.`,
        confirmLabel: 'Delete file',
      };
    }
    if (pendingAction.kind === 'overwrite') {
      return {
        title: 'Overwrite Drive backup?',
        description: `This will replace the contents of "${pendingAction.file.name}" in Google Drive with your current "${plan?.subject ?? 'study'}" plan.`,
        confirmLabel: 'Overwrite backup',
      };
    }
    return {
      title: 'Restore backup from Google Drive?',
      description: `This will replace the study plan currently saved in this browser with "${pendingAction.file.name}".`,
      confirmLabel: 'Restore plan',
    };
  })();

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-3 sm:items-center sm:p-6"
        onClick={onClose}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="drive-sheet-title"
          className="ios-glass-elevated animate-sheet-enter flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-[28px]"
          style={{ color: 'var(--ink)' }}
          onClick={(e) => e.stopPropagation()}
        >
          {/* Sheet Header */}
          <div
            className="flex shrink-0 items-center justify-between gap-3 border-b px-5 py-4 sm:px-6"
            style={{ borderColor: 'var(--rule)' }}
          >
            <div className="flex items-center gap-2.5">
              <span
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full"
                style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
                aria-hidden="true"
              >
                <Cloud className="h-4 w-4" />
              </span>
              <div>
                <h2
                  id="drive-sheet-title"
                  className="font-display text-lg font-bold tracking-tight sm:text-xl"
                >
                  Google Drive
                </h2>
                <p className="text-xs" style={{ color: 'var(--ink-muted)' }}>
                  Import syllabi, back up plans, and export notes
                </p>
              </div>
            </div>

            <button
              ref={closeRef}
              type="button"
              onClick={onClose}
              aria-label="Close Google Drive"
              className="pressable flex h-11 w-11 shrink-0 items-center justify-center rounded-full"
              style={{ backgroundColor: 'var(--surface-subtle)', color: 'var(--ink)' }}
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {/* Sheet Body */}
          <div className="flex-1 overflow-y-auto p-5 sm:p-6">
            {isCheckingAuth ? (
              <div
                role="status"
                aria-live="polite"
                className="flex flex-col items-center justify-center gap-3 py-14 text-center"
              >
                <Loader2
                  className="h-6 w-6 animate-spin"
                  style={{ color: 'var(--accent-text)' }}
                  aria-hidden="true"
                />
                <p className="text-sm font-medium" style={{ color: 'var(--ink-muted)' }}>
                  Checking Google Drive connection...
                </p>
              </div>
            ) : needsAuth ? (
              <div className="mx-auto flex max-w-md flex-col items-center py-2 text-center sm:py-6">
                <div
                  className="flex h-12 w-12 items-center justify-center rounded-[18px] sm:h-16 sm:w-16 sm:rounded-[20px]"
                  style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
                  aria-hidden="true"
                >
                  <FolderOpen className="h-6 w-6 sm:h-8 sm:w-8" />
                </div>

                <h3 className="mt-3.5 font-display text-xl font-bold tracking-tight sm:mt-5 sm:text-2xl">
                  Connect Google Drive
                </h3>
                <p
                  className="mt-1.5 text-xs leading-relaxed sm:mt-2 sm:text-sm"
                  style={{ color: 'var(--ink-muted)' }}
                >
                  Sign in with Google to browse your syllabus documents, back up and restore study plans, and export topic notes with your permission.
                </p>

                <div
                  className="mt-4 w-full divide-y rounded-[20px] border text-left text-xs sm:mt-5"
                  style={{
                    backgroundColor: 'var(--surface)',
                    borderColor: 'var(--rule)',
                  }}
                >
                  <div className="flex items-start gap-2.5 p-3 sm:p-3.5" style={{ borderColor: 'var(--rule)' }}>
                    <FileText className="mt-0.5 h-4 w-4 shrink-0" style={{ color: 'var(--accent-text)' }} aria-hidden="true" />
                    <div>
                      <p className="font-semibold">Import syllabus text</p>
                      <p style={{ color: 'var(--ink-muted)' }}>Pick a Google Doc, TXT, or Markdown file to fill Setup.</p>
                    </div>
                  </div>
                  <div className="flex items-start gap-2.5 p-3 sm:p-3.5" style={{ borderColor: 'var(--rule)' }}>
                    <CloudUpload className="mt-0.5 h-4 w-4 shrink-0" style={{ color: 'var(--accent-text)' }} aria-hidden="true" />
                    <div>
                      <p className="font-semibold">Back up and restore plans</p>
                      <p style={{ color: 'var(--ink-muted)' }}>Save your progress to Drive and confirm before overwriting or deleting.</p>
                    </div>
                  </div>
                  <div className="flex items-start gap-2.5 p-3 sm:p-3.5" style={{ borderColor: 'var(--rule)' }}>
                    <Download className="mt-0.5 h-4 w-4 shrink-0" style={{ color: 'var(--accent-text)' }} aria-hidden="true" />
                    <div>
                      <p className="font-semibold">In-memory session only</p>
                      <p style={{ color: 'var(--ink-muted)' }}>Your sign-in token stays in memory and is never saved to browser storage.</p>
                    </div>
                  </div>
                </div>

                {authNotice && (
                  <p
                    role="alert"
                    className="mt-3 w-full rounded-2xl border px-4 py-3 text-left text-xs font-medium sm:mt-4"
                    style={{
                      backgroundColor: 'var(--weak-soft)',
                      borderColor: 'var(--weak-border)',
                      color: 'var(--weak)',
                    }}
                  >
                    {authNotice}
                  </p>
                )}

                <div className="mt-4 sm:mt-6">
                  <GoogleSignInButton
                    onClick={onSignIn}
                    disabled={isSigningIn}
                    label={isSigningIn ? 'Signing in...' : 'Sign in with Google'}
                  />
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                {/* Connected Account Row */}
                <div
                  className="flex flex-wrap items-center justify-between gap-3 rounded-[20px] border p-3.5"
                  style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--rule)' }}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    {isAvatarSafe && !avatarFailed ? (
                      <img
                        src={user.photoURL!}
                        alt=""
                        referrerPolicy="no-referrer"
                        onError={() => setAvatarFailed(true)}
                        className="h-10 w-10 shrink-0 rounded-full object-cover"
                      />
                    ) : (
                      <span
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-xs font-bold"
                        style={{
                          backgroundColor: 'var(--accent-soft)',
                          color: 'var(--accent-text)',
                        }}
                        aria-hidden="true"
                      >
                        {getInitials(user)}
                      </span>
                    )}
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">
                        {user?.displayName || 'Google Drive connected'}
                      </p>
                      {user?.email && (
                        <p className="truncate text-xs" style={{ color: 'var(--ink-muted)' }}>
                          {user.email}
                        </p>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={onSignOut}
                    className="pressable inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-semibold"
                    style={{
                      borderColor: 'var(--rule-strong)',
                      backgroundColor: 'var(--surface-subtle)',
                      color: 'var(--ink)',
                    }}
                  >
                    <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Sign out</span>
                  </button>
                </div>

                {/* Plan Quick Actions (when user has an active plan) */}
                {plan && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={isSavingBackup}
                      onClick={() => void handleSaveNewBackup()}
                      className="pressable inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-full px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-50 sm:flex-none sm:text-sm"
                      style={{ backgroundColor: 'var(--accent)' }}
                    >
                      {isSavingBackup ? (
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <CloudUpload className="h-4 w-4" aria-hidden="true" />
                      )}
                      <span>Save backup</span>
                    </button>
                    <button
                      type="button"
                      disabled={isExportingNotes}
                      onClick={() => void handleExportNotes()}
                      className="pressable inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-full border px-4 py-2.5 text-xs font-semibold disabled:opacity-50 sm:flex-none sm:text-sm"
                      style={{
                        borderColor: 'var(--rule-strong)',
                        backgroundColor: 'var(--surface)',
                        color: 'var(--ink)',
                      }}
                    >
                      {isExportingNotes ? (
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <Download className="h-4 w-4" aria-hidden="true" />
                      )}
                      <span>Export notes (.txt)</span>
                    </button>
                  </div>
                )}

                {/* Tabs + Search */}
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <SegmentedControl<DriveTab>
                    ariaLabel="Google Drive sections"
                    mode="tabs"
                    value={activeTab}
                    onChange={(tab) => {
                      setActiveTab(tab);
                      setError(null);
                    }}
                    options={[
                      { id: 'syllabus', label: 'Syllabus' },
                      { id: 'backups', label: 'Backups' },
                      { id: 'recent', label: 'Recent' },
                    ]}
                  />

                  <form onSubmit={handleSearchSubmit} className="relative flex-1 sm:max-w-[230px]">
                    <Search
                      className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2"
                      style={{ color: 'var(--ink-muted)' }}
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={searchInput}
                      onChange={(e) => {
                        setSearchInput(e.target.value);
                        if (e.target.value === '') setSearchQuery('');
                      }}
                      placeholder="Search Drive files..."
                      aria-label="Search Google Drive files"
                      className="min-h-[44px] w-full rounded-full border py-2 pl-9 pr-4 text-xs sm:text-sm"
                      style={{
                        backgroundColor: 'var(--surface)',
                        borderColor: 'var(--rule-strong)',
                        color: 'var(--ink)',
                      }}
                    />
                  </form>
                </div>

                {/* Error Banner with Retry */}
                {error && (
                  <div
                    role="alert"
                    className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-3.5 text-xs sm:text-sm"
                    style={{
                      backgroundColor: 'var(--weak-soft)',
                      borderColor: 'var(--weak-border)',
                      color: 'var(--weak)',
                    }}
                  >
                    <span>{error}</span>
                    <button
                      type="button"
                      onClick={() => void loadFiles(activeTab, searchQuery)}
                      className="pressable inline-flex min-h-[36px] items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold"
                      style={{
                        borderColor: 'var(--weak-border)',
                        backgroundColor: 'var(--surface)',
                        color: 'var(--weak)',
                      }}
                    >
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Retry</span>
                    </button>
                  </div>
                )}

                {/* File List */}
                <div
                  className="divide-y overflow-hidden rounded-[22px] border"
                  style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--rule)' }}
                >
                  {isLoading ? (
                    <div className="space-y-3 p-4" aria-label="Loading Google Drive files">
                      {[1, 2, 3].map((row) => (
                        <div key={row} className="flex items-center justify-between gap-3">
                          <div className="flex-1 space-y-2">
                            <div
                              className="h-3.5 w-2/3 rounded-full"
                              style={{ backgroundColor: 'var(--surface-subtle)' }}
                            />
                            <div
                              className="h-3 w-1/3 rounded-full"
                              style={{ backgroundColor: 'var(--surface-subtle)' }}
                            />
                          </div>
                          <div
                            className="h-9 w-20 rounded-full"
                            style={{ backgroundColor: 'var(--surface-subtle)' }}
                          />
                        </div>
                      ))}
                    </div>
                  ) : files.length === 0 ? (
                    <div className="px-5 py-10 text-center">
                      <p className="text-sm font-semibold">
                        {activeTab === 'syllabus'
                          ? 'No matching syllabus files found'
                          : activeTab === 'backups'
                            ? 'No saved study plan backups yet'
                            : 'No matching Drive files found'}
                      </p>
                      <p className="mt-1 text-xs" style={{ color: 'var(--ink-muted)' }}>
                        {activeTab === 'syllabus'
                          ? 'Google Docs, .txt, and .md files in your Drive appear here.'
                          : activeTab === 'backups'
                            ? plan
                              ? `Click "Save backup" above to create ${formatPlanBackupFileName(plan.subject)}.`
                              : 'Create a study plan first, then save a backup to Google Drive.'
                            : 'Try clearing your search filter or refreshing.'}
                      </p>
                    </div>
                  ) : (
                    files.map((file) => {
                      const isBusy = busyId === file.id;
                      const sizeLabel = formatDriveFileSize(file.size);
                      const dateLabel = formatRelativeDate(file.modifiedTime);
                      const meta = [getFriendlyFileType(file.mimeType), sizeLabel, dateLabel]
                        .filter(Boolean)
                        .join(' · ');
                      const safeLink = isSafeGoogleUrl(file.webViewLink) ? file.webViewLink : null;

                      return (
                        <div
                          key={file.id}
                          className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
                          style={{ borderColor: 'var(--rule)' }}
                        >
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-semibold">{file.name}</p>
                            <p className="mt-0.5 text-xs" style={{ color: 'var(--ink-muted)' }}>
                              {meta}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            {activeTab === 'syllabus' && (
                              <button
                                type="button"
                                disabled={Boolean(busyId)}
                                onClick={() => void handleImportClick(file)}
                                className="pressable inline-flex min-h-[40px] items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                                style={{ backgroundColor: 'var(--accent)' }}
                              >
                                {isBusy ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                                ) : (
                                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                                )}
                                <span>Import</span>
                              </button>
                            )}

                            {activeTab === 'backups' && (
                              <>
                                <button
                                  type="button"
                                  disabled={Boolean(busyId)}
                                  onClick={() => {
                                    if (plan) {
                                      setPendingAction({ kind: 'restore', file });
                                    } else {
                                      void (async () => {
                                        if (!token) return;
                                        setBusyId(file.id);
                                        setError(null);
                                        try {
                                          const restored = await readPlanBackupFromDrive(token, file.id);
                                          onRestorePlan(restored, file.name);
                                          onClose();
                                        } catch (err) {
                                          handleDriveError(err, 'Could not restore that backup.');
                                        } finally {
                                          setBusyId(null);
                                        }
                                      })();
                                    }
                                  }}
                                  className="pressable inline-flex min-h-[40px] items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                                  style={{ backgroundColor: 'var(--accent)' }}
                                >
                                  {isBusy ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                                  ) : (
                                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                                  )}
                                  <span>Restore</span>
                                </button>
                                {plan && (
                                  <button
                                    type="button"
                                    disabled={Boolean(busyId)}
                                    onClick={() => setPendingAction({ kind: 'overwrite', file })}
                                    className="pressable inline-flex min-h-[40px] items-center rounded-full border px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
                                    style={{
                                      borderColor: 'var(--rule-strong)',
                                      backgroundColor: 'var(--surface-subtle)',
                                      color: 'var(--ink)',
                                    }}
                                  >
                                    Update
                                  </button>
                                )}
                                <button
                                  type="button"
                                  disabled={Boolean(busyId)}
                                  aria-label={`Delete ${file.name} from Google Drive`}
                                  onClick={() => setPendingAction({ kind: 'delete', file })}
                                  className="pressable flex h-10 w-10 items-center justify-center rounded-full border disabled:opacity-50"
                                  style={{
                                    borderColor: 'var(--weak-border)',
                                    backgroundColor: 'var(--weak-soft)',
                                    color: 'var(--weak)',
                                  }}
                                >
                                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                                </button>
                              </>
                            )}

                            {safeLink && (
                              <a
                                href={safeLink}
                                target="_blank"
                                rel="noopener noreferrer"
                                aria-label={`Open ${file.name} in Google Drive`}
                                className="pressable flex h-10 w-10 items-center justify-center rounded-full border"
                                style={{
                                  borderColor: 'var(--rule-strong)',
                                  backgroundColor: 'var(--surface-subtle)',
                                  color: 'var(--ink)',
                                }}
                              >
                                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                              </a>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Refresh Footer Row */}
                <div className="flex items-center justify-between text-xs" style={{ color: 'var(--ink-muted)' }}>
                  <span>
                    Showing {files.length} live file{files.length === 1 ? '' : 's'} from Google Drive
                  </span>
                  <button
                    type="button"
                    disabled={isLoading}
                    onClick={() => void loadFiles(activeTab, searchQuery)}
                    className="pressable inline-flex min-h-[36px] items-center gap-1.5 rounded-full px-3 py-1 font-semibold"
                    style={{ color: 'var(--accent-text)' }}
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                    <span>Refresh</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {confirmDialogConfig && (
        <ConfirmDialog
          open={Boolean(pendingAction)}
          title={confirmDialogConfig.title}
          description={confirmDialogConfig.description}
          confirmLabel={confirmDialogConfig.confirmLabel}
          cancelLabel="Cancel"
          onConfirm={() => void handleConfirmPendingAction()}
          onCancel={() => setPendingAction(null)}
        />
      )}
    </>
  );
}
