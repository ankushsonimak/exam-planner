import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import type {
  DemoProgress,
  Plan,
  Screen,
  ShuffledQuizQuestion,
  ToastMessage,
} from './types';
import {
  NOT_SYLLABUS_MESSAGE,
  SAMPLE_HOURS,
  SAMPLE_SUBJECT,
  SAMPLE_SYLLABUS,
  applyQuizResultAndRunAgent,
  buildPlan,
  getSampleExamDate,
  getWaitingRevisionForTopic,
  resolvePendingSuggestion,
  scoreQuizAttempt,
} from './lib/planner';
import {
  clearPlanInStorage,
  loadPersistedState,
  savePersistedState,
} from './lib/storage';
import {
  ClientApiError,
  apiParseSyllabus,
  apiRetakeQuiz,
  apiTopicContent,
} from './lib/api';
import { formatDisplayDate } from './lib/dates';
import { DemoGuide } from './components/DemoGuide';
import { Footer } from './components/Footer';
import { ToastStack } from './components/Toast';
import { ConfirmDialog } from './components/ConfirmDialog';
import { PrivacySheet } from './components/PrivacySheet';
import { GoogleDriveSheet, type DriveTab } from './components/GoogleDriveSheet';
import {
  clearDriveAccessToken,
  googleDriveSignIn,
  googleDriveSignOut,
  initDriveAuth,
} from './lib/driveAuth';
import { SetupScreen } from './components/SetupScreen';
import { PlanScreen } from './components/PlanScreen';
import { TopicScreen } from './components/TopicScreen';

export default function App() {
  const initialRef = useRef<ReturnType<typeof loadPersistedState> | null>(null);
  if (initialRef.current === null) {
    initialRef.current = loadPersistedState();
  }

  const [plan, setPlan] = useState<Plan | null>(initialRef.current.plan);
  const [demo, setDemo] = useState<DemoProgress>(initialRef.current.demo);
  const [screen, setScreen] = useState<Screen>(
    initialRef.current.plan ? 'plan' : 'setup'
  );
  const [activeTopicId, setActiveTopicId] = useState<string | null>(null);
  const [topicBottomBarVisible, setTopicBottomBarVisible] = useState(false);

  // Setup form state (preserved on errors)
  const [subject, setSubject] = useState('');
  const [syllabus, setSyllabus] = useState('');
  const [examDate, setExamDate] = useState('');
  const [hoursPerDay, setHoursPerDay] = useState(2);
  const [isParsing, setIsParsing] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);

  // Topic loading / retake state
  const [isLoadingContent, setIsLoadingContent] = useState(false);
  const [contentError, setContentError] = useState<string | null>(null);
  const [isRetaking, setIsRetaking] = useState(false);
  const [retakeError, setRetakeError] = useState<string | null>(null);
  const [lastAgentMessage, setLastAgentMessage] = useState<string | null>(null);
  const [autoRetakeSignal, setAutoRetakeSignal] = useState(0);

  // In-page dialogs & toasts
  const [confirmStartOverOpen, setConfirmStartOverOpen] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [driveOpen, setDriveOpen] = useState(false);
  const [driveInitialTab, setDriveInitialTab] = useState<DriveTab>('syllabus');
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  // Google Drive auth state (token cached strictly in memory)
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [needsAuth, setNeedsAuth] = useState(true);
  const [driveUser, setDriveUser] = useState<User | null>(null);
  const [driveToken, setDriveToken] = useState<string | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  // In-flight guards to prevent double submissions
  const parseInFlightRef = useRef(false);
  const contentInFlightRef = useRef<string | null>(null);
  const retakeInFlightRef = useRef(false);
  const agentChoiceInFlightRef = useRef(false);

  // Screen heading focus management
  const setupHeadingRef = useRef<HTMLHeadingElement>(null);
  const planHeadingRef = useRef<HTMLHeadingElement>(null);
  const topicHeadingRef = useRef<HTMLHeadingElement>(null);
  const didMountRef = useRef(false);

  const hasBottomBar = screen === 'setup' || (screen === 'topic' && topicBottomBarVisible);

  // Persist to localStorage whenever plan or demo changes
  useEffect(() => {
    savePersistedState({ version: 1, plan, demo });
  }, [plan, demo]);

  // Listen to Firebase Auth state for Google Drive (clears token on sign-out)
  useEffect(() => {
    const unsubscribe = initDriveAuth(
      (signedInUser, accessToken) => {
        setDriveUser(signedInUser);
        setDriveToken(accessToken);
        setNeedsAuth(false);
        setIsCheckingAuth(false);
      },
      () => {
        setDriveUser(null);
        setDriveToken(null);
        setNeedsAuth(true);
        setIsCheckingAuth(false);
      }
    );
    return unsubscribe;
  }, []);

  // Focus new screen heading on screen changes (not initial load)
  useEffect(() => {
    if (!didMountRef.current) {
      didMountRef.current = true;
      return;
    }
    const target =
      screen === 'setup'
        ? setupHeadingRef.current
        : screen === 'plan'
          ? planHeadingRef.current
          : topicHeadingRef.current;
    window.requestAnimationFrame(() => {
      target?.focus();
      window.scrollTo({ top: 0, behavior: 'auto' });
    });
  }, [screen, activeTopicId]);

  const showToast = useCallback(
    (text: string, tone: ToastMessage['tone'] = 'info') => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-2), { id, text, tone }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4000);
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const handleTrySample = () => {
    setSubject(SAMPLE_SUBJECT);
    setSyllabus(SAMPLE_SYLLABUS);
    setExamDate(getSampleExamDate());
    setHoursPerDay(SAMPLE_HOURS);
    setParseError(null);
    setDemo((prev) => ({ ...prev, triedSample: true }));
  };

  const handleMakePlan = async () => {
    if (parseInFlightRef.current) return;
    parseInFlightRef.current = true;
    setIsParsing(true);
    setParseError(null);

    try {
      const result = await apiParseSyllabus({
        subject: subject.trim(),
        syllabus: syllabus.trim(),
      });

      if (!result.isSyllabus) {
        setParseError(NOT_SYLLABUS_MESSAGE);
        return;
      }

      const nextPlan = buildPlan({
        subject: subject.trim(),
        examDate,
        hoursPerDay,
        parsedTopics: result.topics,
      });

      setPlan(nextPlan);
      setActiveTopicId(null);
      setDemo((prev) => ({ ...prev, madePlan: true }));
      setScreen('plan');
      showToast(`Plan created with ${nextPlan.topics.length} topics.`, 'success');
    } catch (err) {
      const message =
        err instanceof ClientApiError
          ? err.message
          : 'Could not read your syllabus. Please try again.';
      setParseError(message);
    } finally {
      parseInFlightRef.current = false;
      setIsParsing(false);
    }
  };

  const loadTopicContent = useCallback(
    async (targetPlan: Plan, topicId: string) => {
      const topic = targetPlan.topics.find((t) => t.id === topicId);
      if (!topic || topic.content) return;
      if (contentInFlightRef.current === topicId) return;

      contentInFlightRef.current = topicId;
      setIsLoadingContent(true);
      setContentError(null);

      try {
        const content = await apiTopicContent({
          subject: targetPlan.subject,
          topicTitle: topic.title,
          unit: topic.unit,
        });

        setPlan((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            topics: prev.topics.map((t) =>
              t.id === topicId
                ? {
                    ...t,
                    content: { notes: content.notes, quiz: content.quiz },
                    understoodPoints: content.notes.keyPoints.map(() => false),
                  }
                : t
            ),
          };
        });
      } catch (err) {
        const message =
          err instanceof ClientApiError
            ? err.message
            : 'Could not generate notes and quiz. Please try again.';
        setContentError(message);
      } finally {
        contentInFlightRef.current = null;
        setIsLoadingContent(false);
      }
    },
    []
  );

  const openTopic = (topicId: string, triggerRetake = false) => {
    if (!plan) return;
    setActiveTopicId(topicId);
    setContentError(null);
    setRetakeError(null);
    setLastAgentMessage(null);
    setDemo((prev) => ({ ...prev, openedTopic: true }));
    setScreen('topic');

    if (triggerRetake) {
      setAutoRetakeSignal((n) => n + 1);
    }
    const topic = plan.topics.find((t) => t.id === topicId);
    if (topic && !topic.content) {
      void loadTopicContent(plan, topicId);
    }
  };

  const handleToggleUnderstood = (index: number) => {
    if (!activeTopicId) return;
    setPlan((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        topics: prev.topics.map((t) => {
          if (t.id !== activeTopicId || !t.content) return t;
          const next = t.understoodPoints
            ? [...t.understoodPoints]
            : t.content.notes.keyPoints.map(() => false);
          next[index] = !next[index];
          return { ...t, understoodPoints: next };
        }),
      };
    });
  };

  const handleQuizSubmitted = (
    shuffledQuestions: ShuffledQuizQuestion[],
    selectedIndices: number[]
  ) => {
    if (!activeTopicId) return;
    const attempt = scoreQuizAttempt(shuffledQuestions, selectedIndices);
    setPlan((prev) => {
      if (!prev) return prev;
      const result = applyQuizResultAndRunAgent(prev, activeTopicId, attempt);
      setLastAgentMessage(result.message);
      return result.plan;
    });
    setDemo((prev) => ({ ...prev, finishedQuiz: true }));
  };

  const handleRequestRetake = async (): Promise<boolean> => {
    if (!plan || !activeTopicId || retakeInFlightRef.current) return false;
    const topic = plan.topics.find((t) => t.id === activeTopicId);
    if (!topic || !topic.content) return false;

    retakeInFlightRef.current = true;
    setIsRetaking(true);
    setRetakeError(null);
    setLastAgentMessage(null);

    try {
      const previousQuestions = topic.content.quiz.map((q) => q.question);
      const res = await apiRetakeQuiz({
        subject: plan.subject,
        topicTitle: topic.title,
        unit: topic.unit,
        missedConcepts: topic.missedConcepts,
        previousQuestions,
      });

      setPlan((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          topics: prev.topics.map((t) =>
            t.id === activeTopicId && t.content
              ? { ...t, content: { ...t.content, quiz: res.quiz } }
              : t
          ),
        };
      });
      return true;
    } catch (err) {
      const message =
        err instanceof ClientApiError
          ? err.message
          : 'Could not generate a retake quiz. Please try again.';
      setRetakeError(message);
      return false;
    } finally {
      retakeInFlightRef.current = false;
      setIsRetaking(false);
    }
  };

  const handleAnswerAgent = (choice: 'Yes' | 'No', activityId: string) => {
    if (agentChoiceInFlightRef.current) return;
    agentChoiceInFlightRef.current = true;

    setPlan((prev) => {
      if (!prev) {
        agentChoiceInFlightRef.current = false;
        return prev;
      }
      const res = resolvePendingSuggestion(prev, choice, activityId);
      if (res.changed) {
        if (choice === 'Yes' && res.revisionAdded) {
          const msg = `Revision added on ${formatDisplayDate(res.revisionAdded.date)}.`;
          setLastAgentMessage(msg);
          showToast(msg, 'success');
        } else if (choice === 'No') {
          const msg = 'Plan kept unchanged.';
          setLastAgentMessage(msg);
          showToast(msg, 'info');
        }
      }
      window.setTimeout(() => {
        agentChoiceInFlightRef.current = false;
      }, 200);
      return res.plan;
    });

    setDemo((prev) => ({ ...prev, answeredAgent: true }));
  };

  const handleConfirmDeletePlan = () => {
    const cleared = clearPlanInStorage(demo);
    setPlan(null);
    setDemo(cleared.demo);
    setActiveTopicId(null);
    setConfirmStartOverOpen(false);
    setLastAgentMessage(null);
    setContentError(null);
    setRetakeError(null);
    setScreen('setup');
    showToast('Plan deleted.', 'info');
  };

  const openDrive = (tab: DriveTab) => {
    setDriveInitialTab(tab);
    setDriveOpen(true);
  };

  const handleDriveSignIn = async () => {
    setIsSigningIn(true);
    setAuthNotice(null);
    try {
      const result = await googleDriveSignIn();
      setDriveUser(result.user);
      setDriveToken(result.accessToken);
      setNeedsAuth(false);
      showToast('Connected to Google Drive.', 'success');
    } catch {
      setAuthNotice('Sign-in was cancelled or blocked. Please allow pop-ups and try again.');
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleDriveSignOut = async () => {
    await googleDriveSignOut();
    setDriveUser(null);
    setDriveToken(null);
    setNeedsAuth(true);
    setAuthNotice(null);
    showToast('Signed out of Google Drive.', 'info');
  };

  const handleDriveSessionExpired = (message: string) => {
    clearDriveAccessToken();
    setDriveToken(null);
    setNeedsAuth(true);
    setAuthNotice(message);
  };

  const handleImportSyllabusFromDrive = (data: {
    subject: string;
    syllabus: string;
    fileName: string;
    truncated: boolean;
  }) => {
    if (!subject.trim() && data.subject) {
      setSubject(data.subject);
    }
    setSyllabus(data.syllabus);
    setParseError(null);
    setScreen('setup');
    showToast(
      data.truncated
        ? `Imported "${data.fileName}" (trimmed to 8,000 characters).`
        : `Imported "${data.fileName}" into Setup.`,
      'success'
    );
  };

  const handleRestorePlanFromDrive = (restored: Plan, fileName: string) => {
    setPlan(restored);
    setActiveTopicId(null);
    setDemo((prev) => ({ ...prev, madePlan: true }));
    setScreen('plan');
    showToast(`Restored "${fileName}".`, 'success');
  };

  const activeTopic =
    plan && activeTopicId
      ? plan.topics.find((t) => t.id === activeTopicId) ?? null
      : null;

  return (
    <div
      className="flex min-h-dvh flex-col"
      style={{ backgroundColor: 'var(--canvas)', color: 'var(--ink)' }}
    >
      <main className="mx-auto w-full max-w-5xl flex-1 space-y-5 px-4 pb-8 pt-6 sm:px-6 sm:pt-8">
        <DemoGuide
          demo={demo}
          onToggleCollapse={() =>
            setDemo((prev) => ({ ...prev, collapsed: !prev.collapsed }))
          }
          onDismiss={() => setDemo((prev) => ({ ...prev, dismissed: true }))}
        />

        {screen === 'setup' && (
          <SetupScreen
            headingRef={setupHeadingRef}
            subject={subject}
            syllabus={syllabus}
            examDate={examDate}
            hoursPerDay={hoursPerDay}
            isSubmitting={isParsing}
            submitError={parseError}
            onSubjectChange={setSubject}
            onSyllabusChange={setSyllabus}
            onExamDateChange={setExamDate}
            onHoursChange={setHoursPerDay}
            onTrySample={handleTrySample}
            onSubmit={handleMakePlan}
            onRetry={handleMakePlan}
            onClearError={() => setParseError(null)}
            onOpenDrive={openDrive}
          />
        )}

        {screen === 'plan' && plan && (
          <PlanScreen
            headingRef={planHeadingRef}
            plan={plan}
            onStudyTopic={(id) => openTopic(id, false)}
            onRetakeTopic={(id) => openTopic(id, true)}
            onRequestStartOver={() => setConfirmStartOverOpen(true)}
            onOpenDrive={() => openDrive('backups')}
          />
        )}

        {screen === 'topic' && plan && activeTopic && (
          <TopicScreen
            headingRef={topicHeadingRef}
            subject={plan.subject}
            topic={activeTopic}
            waitingRevision={getWaitingRevisionForTopic(plan, activeTopic.id)}
            pendingSuggestion={plan.pendingSuggestion}
            autoRetakeSignal={autoRetakeSignal}
            isLoadingContent={isLoadingContent}
            contentError={contentError}
            isRetaking={isRetaking}
            retakeError={retakeError}
            lastAgentMessage={lastAgentMessage}
            onBack={() => {
              setTopicBottomBarVisible(false);
              setScreen('plan');
              setActiveTopicId(null);
            }}
            onRetryContent={() => void loadTopicContent(plan, activeTopic.id)}
            onToggleUnderstood={handleToggleUnderstood}
            onQuizSubmitted={handleQuizSubmitted}
            onRequestRetake={handleRequestRetake}
            onClearRetakeError={() => setRetakeError(null)}
            onAnswerAgent={handleAnswerAgent}
            onBottomBarChange={setTopicBottomBarVisible}
          />
        )}
      </main>

      <Footer
        onOpenPrivacy={() => setPrivacyOpen(true)}
        hasBottomBar={hasBottomBar}
      />

      <PrivacySheet
        open={privacyOpen}
        hasPlan={Boolean(plan)}
        onClose={() => setPrivacyOpen(false)}
        onRequestDeletePlan={() => setConfirmStartOverOpen(true)}
      />

      <GoogleDriveSheet
        open={driveOpen}
        initialTab={driveInitialTab}
        isCheckingAuth={isCheckingAuth}
        needsAuth={needsAuth}
        isSigningIn={isSigningIn}
        authNotice={authNotice}
        user={driveUser}
        token={driveToken}
        plan={plan}
        demo={demo}
        onClose={() => setDriveOpen(false)}
        onSignIn={() => void handleDriveSignIn()}
        onSignOut={() => void handleDriveSignOut()}
        onSessionExpired={handleDriveSessionExpired}
        onImportSyllabus={handleImportSyllabusFromDrive}
        onRestorePlan={handleRestorePlanFromDrive}
        onNotify={showToast}
      />

      <ConfirmDialog
        open={confirmStartOverOpen}
        title="Delete this plan?"
        description="This will remove your saved plan, topic notes, quiz scores, and agent activity from this browser."
        confirmLabel="Delete"
        cancelLabel="Cancel"
        onConfirm={handleConfirmDeletePlan}
        onCancel={() => setConfirmStartOverOpen(false)}
      />

      <ToastStack
        toasts={toasts}
        onDismiss={dismissToast}
        hasBottomBar={hasBottomBar}
      />
    </div>
  );
}
