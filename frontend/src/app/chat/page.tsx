'use client';

import React, { useState, useEffect, useRef, useMemo, Suspense } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { getFirestoreClient } from 'firebase/firebaseClient';
import {
  collection,
  addDoc,
  query,
  orderBy,
  limit,
  getDocs,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  doc,
  Timestamp,
  serverTimestamp,
} from 'firebase/firestore';
import {
  ArrowUp, Check, ChevronDown, Copy, Download, House, ListChecks, PanelLeft, Paperclip,
  Pencil, Pin, PinOff, RefreshCw, SquarePen, Trash2, X,
} from 'lucide-react';
import RichText from '@/components/RichText';
import ActivityCard from '@/components/chat/ActivityCard';
import { describeActivity, introText, receiveActivity, type Activity, type ActivityState } from '@/lib/activities';
import UserMenu from '@/components/UserMenu';
import { ConfirmDialog, PageLoader, Segmented, Spinner } from '@/components/ui/controls';
import { LiquidGlass } from '@/components/ui/liquid-glass';
import { useAuthUser } from '@/hooks/useAuthUser';
import { BackendError, backendError, backendFetch, friendlyBackendError } from '@/lib/backend';
import { LEVEL_OPTIONS, isLevel, levelLabel, type Level as LevelKey } from '@/lib/education';
import { relativeTime } from '@/lib/utils';
import StudentProfilePanel from '@/components/StudentProfilePanel';
import { useProfile } from '@/hooks/useProfile';
import { buildProfileUpdatePreview, mergeStudentProfile } from '@/lib/profileMerge';
import {
  refreshProfileFromSession,
} from '@/lib/profileRefreshApi';

const AUTO_PROFILE_REFRESH_MIN_MESSAGES = 6;
const AUTO_PROFILE_REFRESH_MIN_USER_MESSAGES = 2;
const AUTO_PROFILE_REFRESH_SESSION_COOLDOWN_MS = 15 * 60 * 1000;
const AUTO_PROFILE_REFRESH_PROFILE_COOLDOWN_MS = 24 * 60 * 60 * 1000;
const AUTO_PROFILE_REFRESH_MIN_GROWTH_AFTER_RECENT_PROFILE_UPDATE = 6;

const MAX_SAVED_IMAGE_CHARS = 900_000;

type StreamHandlers = {
  onDelta: (text: string) => void;
  onImage: (dataUrl: string) => void;
  onActivity: (activity: Activity) => void;
  onStatus: (status: string) => void;
};

type ChatMessage = {
  sender: 'user' | 'bot' | 'system';
  text: string;
  timestamp?: Date;
  imageUrl?: string;
  activity?: Activity;
  firestoreId?: string;
  pinned?: boolean;
  failed?: boolean;
};

/** What Eddy sees for a message: its text plus any activity and the student's results. */
function messageForEddy(message: Pick<ChatMessage, 'text' | 'activity'>): string {
  return [message.text.trim(), message.activity && describeActivity(message.activity)].filter(Boolean).join('\n');
}

const WORKING_LABELS: Record<string, string> = {
  drawing: 'Eddy is drawing…',
  quiz: 'Eddy is writing your quiz…',
  flashcards: 'Eddy is making flashcards…',
  written: 'Eddy is setting a question…',
  timer: 'Eddy is setting your timer…',
};

type SessionMeta = {
  id: string;
  title: string;
  level: LevelKey | null;
  subject: string | null;
  createdAt: Date;
  lastMessageAt: Date;
  messageCount: number;
  lastProfileRefreshAttemptAt?: Date;
  lastProfileRefreshAppliedAt?: Date;
  lastProfileRefreshMessageCount?: number;
  lastProfileRefreshReason?: string | null;
};

function isIOSDevice() {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const iOS =
    /iPad|iPhone|iPod/.test(ua) ||
    (ua.includes('Mac') && 'ontouchend' in document);
  return iOS;
}

function isMobileDevice() {
  if (typeof navigator === 'undefined') return false;
  return /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '');
}

/** Strips markdown and math markers for the short pinned preview. */
function plainPreview(text: string) {
  return text.replace(/\*\*|^#+\s*|`|\$+|\\[()[\]]/gm, '');
}

function toOptionalDate(value: unknown): Date | undefined {
  if (value instanceof Timestamp) return value.toDate();
  if (value instanceof Date) return value;
  return undefined;
}

// ─── Inner chat component (uses useSearchParams) ──────────────────────────────
function ChatInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const sessionIdParam = searchParams.get('session');

  const { user: authUser, checked: authChecked } = useAuthUser({ required: true });
  const [selectedLevel, setSelectedLevel] = useState<LevelKey | ''>('');
  const [input, setInput] = useState('');
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [pinnedPanelOpen, setPinnedPanelOpen] = useState(false);
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const [sessionToDelete, setSessionToDelete] = useState<SessionMeta | null>(null);
  const [isManualRefreshing, setIsManualRefreshing] = useState(false);
  const [forceSyncUsedToday, setForceSyncUsedToday] = useState(false);
  const backgroundSweepDoneRef = useRef(false);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [working, setWorking] = useState(''); // what Eddy is making, a WORKING_LABELS key
  const [errorMessage, setErrorMessage] = useState('');
  const [profileRefreshError, setProfileRefreshError] = useState<string | null>(null);
  const [profileRefreshNotice, setProfileRefreshNotice] = useState<string | null>(null);
  const [isRefreshingProfile, setIsRefreshingProfile] = useState(false);

  // Session state
  const [currentSessionId, setCurrentSessionId] = useState<string | null>(sessionIdParam);
  const currentSessionIdRef = useRef<string | null>(sessionIdParam);
  const [sessions, setSessions] = useState<SessionMeta[]>([]);
  const sessionsRef = useRef<SessionMeta[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(true);
  const [sessionMessagesLoading, setSessionMessagesLoading] = useState(false);
  const [renamingSessionId, setRenamingSessionId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');

  const fileInputRef = useRef<HTMLInputElement>(null);
  const textInputRef = useRef<HTMLTextAreaElement>(null);
  const chatScrollRef = useRef<HTMLElement | null>(null);

  const chatContentRef = useRef<HTMLDivElement>(null);
  const stickToBottomRef = useRef(true);
  const releasedAtRef = useRef(0);
  const prevLevelRef = useRef<LevelKey | ''>('');
  const skipNextSessionLoadRef = useRef<string | null>(null);
  const conversationHistory = useRef<Array<{ sender: 'user' | 'bot'; text: string; activityId?: string }>>([]);

  const isIOS = useMemo(() => (typeof window === 'undefined' ? false : isIOSDevice()), []);
  const isMobile = useMemo(() => (typeof window === 'undefined' ? false : isMobileDevice()), []);
  const useIOSKeyboardFix = isIOS && isMobile;
  const [isDesktop, setIsDesktop] = useState(false);

  // Set default level from the user's learning profile
  const { profile: userProfile, updateProfile, refetch: refetchProfile } = useProfile();
  const profileLevelApplied = useRef(false);
  useEffect(() => {
    if (profileLevelApplied.current) return;
    if (!userProfile?.educationalLevel) return;
    profileLevelApplied.current = true;
    if (currentSessionIdRef.current) return; // a saved chat keeps its own level
    const level = userProfile.educationalLevel;
    setSelectedLevel(isLevel(level) ? level : 'psle');
  }, [userProfile]);

  useEffect(() => {
    sessionsRef.current = sessions;
  }, [sessions]);

  const [kbLiftPx, setKbLiftPx] = useState(0);
  const inputBarRef = useRef<HTMLFormElement>(null);
  const [inputBarH, setInputBarH] = useState(76);

  // Allow one background sweep per signed-in user.
  useEffect(() => {
    backgroundSweepDoneRef.current = false;
  }, [authUser]);

  // ─── Force Sync daily limit ────────────────────────────────────────────────
  useEffect(() => {
    if (!authUser) return;
    const key = `forceSyncDate_${authUser.uid}`;
    const stored = localStorage.getItem(key);
    const today = new Date().toDateString();
    setForceSyncUsedToday(stored === today);
  }, [authUser]);

  // ─── Load sessions list ────────────────────────────────────────────────────
  useEffect(() => {
    if (!authUser) return;
    const fetchSessions = async () => {
      setSessionsLoading(true);
      try {
        const db = getFirestoreClient();
        const sessionsRef = collection(db, 'users', authUser.uid, 'chatSessions');
        const q = query(sessionsRef, orderBy('lastMessageAt', 'desc'), limit(30));
        const snap = await getDocs(q);
        const loaded: SessionMeta[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            title: data.title || 'Untitled Chat',
            level: data.level || null,
            subject: data.subject || null,
            createdAt: (data.createdAt as Timestamp)?.toDate() || new Date(),
            lastMessageAt: (data.lastMessageAt as Timestamp)?.toDate() || new Date(),
            messageCount: data.messageCount || 0,
            lastProfileRefreshAttemptAt: toOptionalDate(data.lastProfileRefreshAttemptAt),
            lastProfileRefreshAppliedAt: toOptionalDate(data.lastProfileRefreshAppliedAt),
            lastProfileRefreshMessageCount: typeof data.lastProfileRefreshMessageCount === 'number'
              ? data.lastProfileRefreshMessageCount
              : undefined,
            lastProfileRefreshReason:
              typeof data.lastProfileRefreshReason === 'string' ? data.lastProfileRefreshReason : null,
          };
        });
        setSessions(loaded);
      } catch (e) {
        console.error('Error loading sessions:', e);
      } finally {
        setSessionsLoading(false);
      }
    };
    fetchSessions();
  }, [authUser]);

  // ─── One-time migration from old flat schema ───────────────────────────────
  useEffect(() => {
    if (!authUser) return;
    const migrate = async () => {
      const db = getFirestoreClient();
      const userDocRef = doc(db, 'users', authUser.uid);
      const userDoc = await getDoc(userDocRef);
      const migrationVersion = userDoc.data()?.migrationVersion ?? 0;
      if (migrationVersion >= 1) return; // already migrated

      const oldMessagesRef = collection(db, 'users', authUser.uid, 'messages');
      const oldSnap = await getDocs(query(oldMessagesRef, orderBy('timestamp', 'asc')));
      if (oldSnap.empty) {
        // Nothing to migrate — just mark as done
        await setDoc(userDocRef, { migrationVersion: 1 }, { merge: true });
        return;
      }

      // Create an "Imported Chat" session
      const sessionsRef = collection(db, 'users', authUser.uid, 'chatSessions');
      const importedSessionRef = await addDoc(sessionsRef, {
        title: 'Imported Chat',
        level: null,
        subject: null,
        createdAt: serverTimestamp(),
        lastMessageAt: serverTimestamp(),
        messageCount: oldSnap.size,
        isArchived: false,
        topicsDetected: [],
        lastProfileRefreshReason: null,
      });

      // Copy messages to new session
      const newMessagesRef = collection(
        db,
        'users',
        authUser.uid,
        'chatSessions',
        importedSessionRef.id,
        'messages'
      );
      for (const d of oldSnap.docs) {
        const data = d.data();
        await addDoc(newMessagesRef, {
          sender: data.sender,
          text: data.text || '',
          timestamp: data.timestamp || serverTimestamp(),
          imageUrl: data.imageUrl || null,
        });
      }

      await setDoc(userDocRef, { migrationVersion: 1 }, { merge: true });
      console.log('[Migration] Imported', oldSnap.size, 'messages into session', importedSessionRef.id);
    };
    migrate().catch(console.error);
  }, [authUser]);

  // ─── Load messages for a session ──────────────────────────────────────────
  const loadSessionMessages = async (sessionId: string, uid: string) => {
    setSessionMessagesLoading(true);
    stickToBottomRef.current = true;
    setMessages([]);
    setPinnedPanelOpen(false);
    conversationHistory.current = [];
    try {
      const db = getFirestoreClient();
      const msgsRef = collection(db, 'users', uid, 'chatSessions', sessionId, 'messages');
      const q = query(msgsRef, orderBy('timestamp', 'asc'), limit(100));
      const snap = await getDocs(q);
      const loaded: ChatMessage[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          sender: data.sender as 'user' | 'bot' | 'system',
          text: data.text || '',
          timestamp: (data.timestamp as Timestamp)?.toDate(),
          imageUrl: data.imageUrl || undefined,
          activity: data.activity || undefined,
          firestoreId: d.id,
          pinned: data.pinned ?? false,
        };
      });
      loaded.forEach(({ activity }) => { if (activity) savedStatesRef.current.set(activity.id, activity.state); });
      setMessages(loaded);
      // Rebuild conversation history from loaded messages (last 10 user/bot)
      conversationHistory.current = loaded
        .filter((m) => m.sender === 'user' || m.sender === 'bot')
        .map((m) => ({ sender: m.sender as 'user' | 'bot', text: m.text, activityId: m.activity?.id }))
        .slice(-20);
    } catch (e) {
      console.error('Error loading session messages:', e);
    } finally {
      setSessionMessagesLoading(false);
    }
  };

  // ─── React to session ID changes (URL param or state) ─────────────────────
  useEffect(() => {
    if (!authUser || !currentSessionId) return;
    if (skipNextSessionLoadRef.current === currentSessionId) {
      skipNextSessionLoadRef.current = null;
      return;
    }
    loadSessionMessages(currentSessionId, authUser.uid);
  }, [currentSessionId, authUser]);

  // ─── Core: create a Firestore session doc and return its ID ──────────────
  const createSessionDoc = async ({ navigate = true }: { navigate?: boolean } = {}): Promise<string | null> => {
    if (!authUser) return null;
    try {
      const db = getFirestoreClient();
      const sessionsRef = collection(db, 'users', authUser.uid, 'chatSessions');
      const newDoc = await addDoc(sessionsRef, {
        title: 'New Chat',
        level: selectedLevel || null,
        subject: null,
        createdAt: serverTimestamp(),
        lastMessageAt: serverTimestamp(),
        messageCount: 0,
        isArchived: false,
        topicsDetected: [],
        lastProfileRefreshReason: null,
      });
      const newSession: SessionMeta = {
        id: newDoc.id,
        title: 'New Chat',
        level: selectedLevel || null,
        subject: null,
        createdAt: new Date(),
        lastMessageAt: new Date(),
        messageCount: 0,
        lastProfileRefreshReason: null,
      };
      setSessions((prev) => [newSession, ...prev]);
      setCurrentSessionId(newDoc.id);
      currentSessionIdRef.current = newDoc.id;
      if (navigate) {
        router.replace(`/chat?session=${newDoc.id}`);
      }
      return newDoc.id;
    } catch (e) {
      console.error('Error creating session:', e);
      return null;
    }
  };

  // ─── New Chat button: reset conversation and create a fresh session ───────
  const createNewSession = async () => {
    setMessages([]);
    conversationHistory.current = [];
    setInput('');
    setImageFile(null);
    setPinnedPanelOpen(false);
    setCurrentSessionId(null);
    currentSessionIdRef.current = null;
    router.replace('/chat');
    if (!isDesktop) setIsSidebarOpen(false);
  };

  // ─── Switch to an existing session ────────────────────────────────────────
  const switchSession = (sessionId: string) => {
    if (!isDesktop) setIsSidebarOpen(false);
    if (sessionId === currentSessionId) return;
    setCurrentSessionId(sessionId);
    currentSessionIdRef.current = sessionId;
    router.push(`/chat?session=${sessionId}`);
  };

  // ─── Delete a session ─────────────────────────────────────────────────────
  const deleteSession = async (sessionId: string) => {
    if (!authUser) return;
    try {
      const db = getFirestoreClient();
      await deleteDoc(doc(db, 'users', authUser.uid, 'chatSessions', sessionId));
      setSessions((prev) => prev.filter((s) => s.id !== sessionId));
      if (currentSessionId === sessionId) {
        setCurrentSessionId(null);
        currentSessionIdRef.current = null;
        setMessages([]);
        router.replace('/chat');
      }
    } catch (e) {
      console.error('Error deleting session:', e);
    }
  };

  // ─── Rename a session ─────────────────────────────────────────────────────
  const renameSession = async (sessionId: string, newTitle: string) => {
    const trimmed = newTitle.trim();
    setRenamingSessionId(null);
    if (!trimmed || !authUser) return;
    try {
      const db = getFirestoreClient();
      await updateDoc(doc(db, 'users', authUser.uid, 'chatSessions', sessionId), { title: trimmed });
      setSessions((prev) => prev.map((s) => (s.id === sessionId ? { ...s, title: trimmed } : s)));
    } catch (e) {
      console.error('Error renaming session:', e);
    }
  };

  const updateSessionState = (sessionId: string, updater: (session: SessionMeta) => SessionMeta) => {
    setSessions((prev) => {
      const next = prev.map((session) => (session.id === sessionId ? updater(session) : session));
      sessionsRef.current = next;
      return next;
    });
  };

  const updateSessionRefreshMetadata = async (
    sessionId: string,
    updates: {
      lastProfileRefreshAttemptAt?: Date;
      lastProfileRefreshAppliedAt?: Date;
      lastProfileRefreshMessageCount?: number;
      lastProfileRefreshReason?: string | null;
    },
  ) => {
    if (!authUser?.uid) return;

    updateSessionState(sessionId, (session) => ({
      ...session,
      ...(updates.lastProfileRefreshAttemptAt ? { lastProfileRefreshAttemptAt: updates.lastProfileRefreshAttemptAt } : {}),
      ...(updates.lastProfileRefreshAppliedAt ? { lastProfileRefreshAppliedAt: updates.lastProfileRefreshAppliedAt } : {}),
      ...(typeof updates.lastProfileRefreshMessageCount === 'number'
        ? { lastProfileRefreshMessageCount: updates.lastProfileRefreshMessageCount }
        : {}),
      ...(updates.lastProfileRefreshReason !== undefined
        ? { lastProfileRefreshReason: updates.lastProfileRefreshReason }
        : {}),
    }));

    const payload: Record<string, unknown> = {};
    if (updates.lastProfileRefreshAttemptAt) {
      payload.lastProfileRefreshAttemptAt = Timestamp.fromDate(updates.lastProfileRefreshAttemptAt);
    }
    if (updates.lastProfileRefreshAppliedAt) {
      payload.lastProfileRefreshAppliedAt = Timestamp.fromDate(updates.lastProfileRefreshAppliedAt);
    }
    if (typeof updates.lastProfileRefreshMessageCount === 'number') {
      payload.lastProfileRefreshMessageCount = updates.lastProfileRefreshMessageCount;
    }
    if (updates.lastProfileRefreshReason !== undefined) {
      payload.lastProfileRefreshReason = updates.lastProfileRefreshReason;
    }

    if (Object.keys(payload).length === 0) return;

    try {
      const db = getFirestoreClient();
      await updateDoc(doc(db, 'users', authUser.uid, 'chatSessions', sessionId), payload);
    } catch (error) {
      console.error('Error updating profile refresh metadata:', error);
    }
  };

  // ─── Save a message to Firestore (session-based) ──────────────────────────
  const saveMessageToFirestore = async (message: ChatMessage, sessionId: string): Promise<string | undefined> => {
    if (!authUser?.uid || !sessionId) return undefined;
    try {
      const db = getFirestoreClient();
      const now = new Date();
      const msgsRef = collection(db, 'users', authUser.uid, 'chatSessions', sessionId, 'messages');
      const docRef = await addDoc(msgsRef, {
        sender: message.sender,
        text: message.text,
        timestamp: Timestamp.fromDate(now),
        // Firestore rejects documents over 1 MiB, so an oversized image is left out.
        imageUrl: message.imageUrl && message.imageUrl.length < MAX_SAVED_IMAGE_CHARS ? message.imageUrl : null,
        activity: message.activity ?? null,
        pinned: false,
      });
      const currentSession = sessionsRef.current.find((session) => session.id === sessionId);
      const nextMessageCount = (currentSession?.messageCount ?? 0) + 1;

      updateSessionState(sessionId, (session) => ({
        ...session,
        lastMessageAt: now,
        messageCount: nextMessageCount,
      }));

      const sessionRef = doc(db, 'users', authUser.uid, 'chatSessions', sessionId);
      await updateDoc(sessionRef, {
        lastMessageAt: Timestamp.fromDate(now),
        messageCount: nextMessageCount,
      });
      return docRef.id;
    } catch (error) {
      console.error('Error saving message:', error);
      return undefined;
    }
  };

  // ─── Toggle pin on a message ──────────────────────────────────────────────
  const togglePin = async (idx: number) => {
    const msg = messages[idx];
    if (!msg || !msg.firestoreId || !currentSessionId || !authUser?.uid) return;
    const newPinned = !msg.pinned;
    setMessages((prev) => {
      const next = [...prev];
      next[idx] = { ...next[idx], pinned: newPinned };
      return next;
    });
    try {
      const db = getFirestoreClient();
      const msgRef = doc(db, 'users', authUser.uid, 'chatSessions', currentSessionId, 'messages', msg.firestoreId);
      await updateDoc(msgRef, { pinned: newPinned });
    } catch (err) {
      // Revert on failure
      setMessages((prev) => {
        const next = [...prev];
        next[idx] = { ...next[idx], pinned: !newPinned };
        return next;
      });
      console.error('Failed to toggle pin:', err);
    }
  };

  const handleManualProfileRefresh = async () => {
    if (!currentSessionId || !authUser || isManualRefreshing || isRefreshingProfile) return;
    if (forceSyncUsedToday) return;
    const analysisMessages = buildAnalysisMessages(messages);
    if (analysisMessages.length < 2) return;
    setIsManualRefreshing(true);
    try {
      await runAutoProfileRefresh(currentSessionId, messages, true);
      const key = `forceSyncDate_${authUser.uid}`;
      localStorage.setItem(key, new Date().toDateString());
      setForceSyncUsedToday(true);
    } finally {
      setIsManualRefreshing(false);
    }
  };

  const getSessionMeta = (sessionId: string) => sessionsRef.current.find((session) => session.id === sessionId) ?? null;

  const fetchSessionMessages = async (sessionId: string): Promise<ChatMessage[]> => {
    if (!authUser) return [];
    const db = getFirestoreClient();
    const msgsRef = collection(db, 'users', authUser.uid, 'chatSessions', sessionId, 'messages');
    const q = query(msgsRef, orderBy('timestamp', 'asc'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        sender: data.sender as 'user' | 'bot' | 'system',
        text: data.text || '',
        timestamp: (data.timestamp as Timestamp)?.toDate(),
        imageUrl: data.imageUrl || undefined,
        activity: data.activity || undefined,
        firestoreId: d.id,
        pinned: data.pinned ?? false,
      };
    });
  };

  const processBackgroundSessions = async () => {
    if (!userProfile || !authUser || backgroundSweepDoneRef.current || isRefreshingProfile) return;
    backgroundSweepDoneRef.current = true;

    const unprocessed = sessionsRef.current
      .filter((s) => s.id !== currentSessionIdRef.current)
      .filter((s) => {
        const lastCount = s.lastProfileRefreshMessageCount ?? 0;
        return s.messageCount > lastCount + AUTO_PROFILE_REFRESH_MIN_GROWTH_AFTER_RECENT_PROFILE_UPDATE;
      })
      .sort((a, b) => b.lastMessageAt.getTime() - a.lastMessageAt.getTime())
      .slice(0, 3);

    for (const session of unprocessed) {
      try {
        const msgs = await fetchSessionMessages(session.id);
        await runAutoProfileRefresh(session.id, msgs, false);
      } catch {
        // Silent — background sweep errors must not disrupt the UI
      }
    }
  };

  const buildAnalysisMessages = (chatMessages: ChatMessage[]) =>
    chatMessages
      .filter((message) => (message.sender === 'user' || message.sender === 'bot') && messageForEddy(message))
      .map((message) => ({
        role: message.sender === 'user' ? 'user' as const : 'assistant' as const,
        content: messageForEddy(message),
      }));

  const shouldAutoRefreshProfile = (
    sessionId: string,
    chatMessages: ChatMessage[],
  ) => {
    if (!userProfile || isRefreshingProfile) return false;

    const analysisMessages = buildAnalysisMessages(chatMessages);
    if (analysisMessages.length < AUTO_PROFILE_REFRESH_MIN_MESSAGES) return false;

    const userMessageCount = analysisMessages.filter((message) => message.role === 'user').length;
    if (userMessageCount < AUTO_PROFILE_REFRESH_MIN_USER_MESSAGES) return false;

    const session = getSessionMeta(sessionId);
    const now = Date.now();

    if (
      session?.lastProfileRefreshAttemptAt &&
      now - session.lastProfileRefreshAttemptAt.getTime() < AUTO_PROFILE_REFRESH_SESSION_COOLDOWN_MS
    ) {
      return false;
    }

    const recentProfileUpdateAt = userProfile.source?.lastAiUpdateAt
      ? Date.parse(userProfile.source.lastAiUpdateAt)
      : Number.NaN;
    const lastAttemptMessageCount = session?.lastProfileRefreshMessageCount ?? 0;
    const messageGrowthSinceLastAttempt = analysisMessages.length - lastAttemptMessageCount;

    if (
      Number.isFinite(recentProfileUpdateAt) &&
      now - recentProfileUpdateAt < AUTO_PROFILE_REFRESH_PROFILE_COOLDOWN_MS &&
      messageGrowthSinceLastAttempt < AUTO_PROFILE_REFRESH_MIN_GROWTH_AFTER_RECENT_PROFILE_UPDATE
    ) {
      return false;
    }

    return true;
  };

  const runAutoProfileRefresh = async (sessionId: string, chatMessages: ChatMessage[], skipCooldownCheck = false) => {
    if (!userProfile) return;

    const analysisMessages = buildAnalysisMessages(chatMessages);
    if (analysisMessages.length === 0) return;
    if (!skipCooldownCheck && !shouldAutoRefreshProfile(sessionId, chatMessages)) return;

    setIsRefreshingProfile(true);
    setProfileRefreshError(null);

    const attemptedAt = new Date();

    try {
      const result = await refreshProfileFromSession({
        sessionId,
        messages: analysisMessages,
        existingProfile: userProfile,
      });

      const preview = buildProfileUpdatePreview(userProfile, result.suggestedPatch, result.confidence);

      if (!result.shouldUpdateProfile || preview.length === 0) {
        await updateSessionRefreshMetadata(sessionId, {
          lastProfileRefreshAttemptAt: attemptedAt,
          lastProfileRefreshMessageCount: analysisMessages.length,
          lastProfileRefreshReason: result.reasonNoUpdate || 'No high-confidence updates found.',
        });
        if (skipCooldownCheck) {
          setProfileRefreshNotice(result.reasonNoUpdate || 'Not enough information in this conversation to update your profile yet.');
        }
        return;
      }

      const mergedProfile = mergeStudentProfile(userProfile, result.suggestedPatch, {
        patchActions: result.patchActions,
        confidence: result.confidence,
      });
      await updateProfile(mergedProfile);
      await refetchProfile();

      const appliedAt = new Date();
      await updateSessionRefreshMetadata(sessionId, {
        lastProfileRefreshAttemptAt: attemptedAt,
        lastProfileRefreshAppliedAt: appliedAt,
        lastProfileRefreshMessageCount: analysisMessages.length,
        lastProfileRefreshReason: null,
      });
      setProfileRefreshNotice('Your profile was updated from this conversation.');
    } catch (error) {
      console.error('Automatic profile refresh failed:', error);
      await updateSessionRefreshMetadata(sessionId, {
        lastProfileRefreshAttemptAt: attemptedAt,
        lastProfileRefreshMessageCount: analysisMessages.length,
        lastProfileRefreshReason: 'Automatic refresh failed.',
      });
      setProfileRefreshError(
        error instanceof Error ? error.message : 'Automatic profile refresh failed.',
      );
    } finally {
      setIsRefreshingProfile(false);
    }
  };

  // ─── Auto-generate session title after first exchange ────────────────────
  const generateSessionTitle = async (firstMessage: string, botReply: string, sessionId: string) => {
    if (!authUser) return;

    const applyTitle = async (title: string) => {
      const db = getFirestoreClient();
      await updateDoc(doc(db, 'users', authUser.uid, 'chatSessions', sessionId), { title });
      setSessions((prev) => prev.map((s) => (s.id === sessionId ? { ...s, title } : s)));
    };

    // Apply truncated first message immediately so the sidebar doesn't stay "New Chat"
    const fallbackTitle = firstMessage.slice(0, 50).trim() + (firstMessage.length > 50 ? '…' : '');
    await applyTitle(fallbackTitle);

    // Then try the backend for a better generated title
    try {
      const res = await backendFetch('/llm/chat/title', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: firstMessage, reply: botReply, level: selectedLevel || 'general' }),
      });
      if (!res.ok) return;
      const data = await res.json();
      const generatedTitle: string = typeof data.title === 'string' && data.title.trim() ? data.title.trim() : '';
      if (generatedTitle && generatedTitle !== fallbackTitle) {
        await applyTitle(generatedTitle);
      }
    } catch {
      // Backend unavailable — fallback title already applied above
    }
  };

  // ─── Reopening a chat brings back its level ───────────────────────────────
  const levelRestoredFor = useRef<string | null>(null);
  useEffect(() => {
    if (!currentSessionId || levelRestoredFor.current === currentSessionId) return;
    const session = sessions.find((s) => s.id === currentSessionId);
    if (!session) return;
    levelRestoredFor.current = currentSessionId;
    if (!session.level || !isLevel(session.level)) return;
    prevLevelRef.current = session.level; // already this chat's level, so don't announce or save it
    setSelectedLevel(session.level);
  }, [currentSessionId, sessions]);

  // ─── Level system messages ─────────────────────────────────────────────────
  useEffect(() => {
    if (!selectedLevel) return;
    const prev = prevLevelRef.current;
    if (prev === selectedLevel) return;
    const formatted = levelLabel(selectedLevel);
    setMessages((prevMsgs) => [
      ...prevMsgs,
      {
        sender: 'system',
        text:
          prev === ''
            ? `Level set to ${formatted}`
            : `Level changed to ${formatted}`,
      },
    ]);
    prevLevelRef.current = selectedLevel;
    // Update session level
    if (authUser && currentSessionId) {
      const db = getFirestoreClient();
      updateDoc(doc(db, 'users', authUser.uid, 'chatSessions', currentSessionId), {
        level: selectedLevel,
      }).catch(console.error);
    }
  }, [selectedLevel]);

  // ─── Auto-focus input when ready ──────────────────────────────────────────
  useEffect(() => {
    if (!authChecked || sessionMessagesLoading) return;
    if (useIOSKeyboardFix) return; // don't auto-focus on iOS — triggers unwanted keyboard pop-up
    const t = setTimeout(() => textInputRef.current?.focus(), 50);
    return () => clearTimeout(t);
  }, [authChecked, sessionMessagesLoading, useIOSKeyboardFix]);

  // ─── Input bar measurements ──────────────────────────────────
  useEffect(() => {
    if (useIOSKeyboardFix) {
      const t = setTimeout(() => textInputRef.current?.focus(), 150);
      return () => clearTimeout(t);
    }
  }, [useIOSKeyboardFix]);

  useEffect(() => {
    const el = inputBarRef.current;
    if (!el) return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      if (rect.height > 20) setInputBarH(rect.height);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
    // The composer only mounts once auth resolves.
  }, [authUser]);

  // Grow the text box with its content, up to a limit.
  useEffect(() => {
    const el = textInputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 168)}px`;
  }, [input, authUser]);

  const imagePreview = useMemo(() => (imageFile ? URL.createObjectURL(imageFile) : null), [imageFile]);
  useEffect(() => () => { if (imagePreview) URL.revokeObjectURL(imagePreview); }, [imagePreview]);

  // ─── iOS keyboard fix ──────────────────────────────────────────────────────
  useEffect(() => {
    if (!useIOSKeyboardFix) return;
    const vv = window.visualViewport;
    if (!vv) return;
    const update = () => {
      const lift = Math.max(0, window.innerHeight - vv.height - (vv.offsetTop || 0));
      setKbLiftPx(lift);
    };
    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    window.addEventListener('resize', update);
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [useIOSKeyboardFix]);

  // ─── SSE stream helper ─────────────────────────────────────────────────────
  const streamSSE = async (res: Response, { onDelta, onImage, onActivity, onStatus }: StreamHandlers) => {
    if (!res.body) throw new Error('No response body.');
    const reader = res.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const parts = buffer.split('\n\n');
      buffer = parts.pop() ?? '';
      for (const part of parts) {
        for (const line of part.split('\n')) {
          if (!line.startsWith('data: ')) continue;
          const jsonStr = line.slice('data: '.length).trim();
          if (!jsonStr) continue;
          let evt: { type?: string; delta?: unknown; image?: unknown; activity?: unknown; status?: unknown; error?: unknown };
          try {
            evt = JSON.parse(jsonStr);
          } catch {
            continue; // ignore malformed events
          }
          if (evt.type === 'delta' && typeof evt.delta === 'string') onDelta(evt.delta);
          else if (evt.type === 'image' && typeof evt.image === 'string' && evt.image.startsWith('data:image/')) onImage(evt.image);
          else if (evt.type === 'activity') {
            const activity = receiveActivity(evt.activity);
            if (activity) onActivity(activity);
          } else if (evt.type === 'status' && typeof evt.status === 'string') onStatus(evt.status);
          else if (evt.type === 'error') {
            console.error('[chat] backend stream error:', evt.error);
            throw new BackendError('Eddy ran into a problem while answering. Please try again in a moment.');
          }
        }
      }
    }
  };

  // ─── Send message ──────────────────────────────────────────────────────────
  /** Sends what's in the composer, or `prompt` when an activity button asks Eddy something. */
  const sendMessage = async (prompt?: string) => {
    if (loading) return;
    const userMessage = prompt ?? input;
    const attachment = prompt ? null : imageFile;

    if (!selectedLevel) {
      setErrorMessage('Please choose a level first');
      setTimeout(() => setErrorMessage(''), 3000);
      return;
    }
    if (!userMessage.trim() && !attachment) {
      setErrorMessage('Please enter a message or upload an image');
      setTimeout(() => setErrorMessage(''), 3000);
      return;
    }

    // Ensure a session exists — use ref for synchronous access, create inline if missing
    let sessionId = currentSessionIdRef.current;
    let createdSessionId: string | null = null;
    if (!sessionId) {
      if (!authUser) return;
      try {
        const newId = await createSessionDoc({ navigate: false });
        if (newId) {
          sessionId = newId;
          createdSessionId = newId;
          skipNextSessionLoadRef.current = newId;
        } else {
          setErrorMessage('Chat history could not be saved, but you can still chat in this session.');
          setTimeout(() => setErrorMessage(''), 4000);
        }
      } catch {
        setErrorMessage('Chat history could not be saved, but you can still chat in this session.');
        setTimeout(() => setErrorMessage(''), 4000);
      }
    }

    setErrorMessage('');
    if (!prompt) setInput('');
    setLoading(true);
    stickToBottomRef.current = true;

    const isFirstMessage = messages.filter((m) => m.sender === 'user').length === 0;
    const userText = attachment ? `${userMessage || ''}\n[Image uploaded]` : userMessage;
    conversationHistory.current.push({ sender: 'user', text: userText });
    const contextMessages = conversationHistory.current.slice(-20).map(({ sender, text, activityId }) => ({
      sender,
      text: messageForEddy({ text, activity: activityId ? messages.find((m) => m.activity?.id === activityId)?.activity : undefined }),
    }));

    const userMsg: ChatMessage = { sender: 'user', text: userText };
    setMessages((prev) => [...prev, userMsg, { sender: 'bot' as const, text: '' }].slice(-40));

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 120000);

    try {
      const path = '/llm/chat/stream';
      let res: Response;

      if (attachment) {
        const formData = new FormData();
        formData.append('level', selectedLevel);
        if (userMessage.trim()) formData.append('prompt', userMessage);
        formData.append('image', attachment);
        formData.append('context', JSON.stringify(contextMessages));
        if (userProfile) formData.append('student_profile', JSON.stringify(userProfile));
        res = await backendFetch(path, { method: 'POST', body: formData, signal: controller.signal });
      } else {
        res = await backendFetch(path, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ level: selectedLevel, prompt: userMessage, context: contextMessages, student_profile: userProfile ?? null }),
          signal: controller.signal,
        });
      }

      if (!res.ok) throw await backendError(res);

      let acc = '';
      let imageUrl: string | undefined;
      let activity: Activity | undefined;
      const showReply = () => setMessages((prev) => {
        const next = [...prev];
        next[next.length - 1] = { sender: 'bot', text: acc, imageUrl, activity };
        return next.slice(-40);
      });
      await streamSSE(res, {
        onDelta: (delta) => { acc += delta; setWorking(''); showReply(); },
        onImage: (dataUrl) => { imageUrl = dataUrl; setWorking(''); showReply(); },
        onActivity: (received) => {
          activity = received;
          acc ||= introText(received);
          setWorking('');
          showReply();
        },
        onStatus: setWorking,
      });

      clearTimeout(timeoutId);
      if (!acc && imageUrl) {
        acc = 'Here’s your image.';
        showReply();
      }
      if (!acc) throw new BackendError('Eddy didn’t send a reply. Please try again.');
      if (attachment) setImageFile(null);
      conversationHistory.current.push({ sender: 'bot', text: acc, activityId: activity?.id });

      // Save both messages to Firestore
      if (sessionId) {
        const userDocId = await saveMessageToFirestore({ sender: 'user', text: userText, timestamp: new Date() }, sessionId);
        const botDocId = await saveMessageToFirestore({ sender: 'bot', text: acc, imageUrl, activity, timestamp: new Date() }, sessionId);
        if (userDocId || botDocId) {
          setMessages((prev) => {
            const next = [...prev];
            if (botDocId && next[next.length - 1]?.sender === 'bot') next[next.length - 1] = { ...next[next.length - 1], firestoreId: botDocId };
            if (userDocId && next[next.length - 2]?.sender === 'user') next[next.length - 2] = { ...next[next.length - 2], firestoreId: userDocId };
            return next;
          });
        }
        await runAutoProfileRefresh(sessionId, [...messages, userMsg, { sender: 'bot', text: acc, activity }]);
      }

      if (createdSessionId && sessionId) {
        router.replace(`/chat?session=${createdSessionId}`);
      }

      // Generate title after first exchange (user + bot reply)
      if (isFirstMessage && userMessage.trim() && sessionId) {
        generateSessionTitle(userMessage.trim(), acc, sessionId);
      }
    } catch (err) {
      clearTimeout(timeoutId);
      console.error('Error sending message:', err);
      // Put the question back so it can be resent without retyping.
      if (!prompt) setInput((current) => current || userMessage);
      if (conversationHistory.current.at(-1)?.sender === 'user') conversationHistory.current.pop();
      setMessages((prev) => {
        const next = [...prev];
        next[next.length - 1] = {
          sender: 'bot',
          text: friendlyBackendError(err),
          failed: true,
        };
        return next.slice(-40);
      });
    } finally {
      setLoading(false);
      setWorking('');
      setTimeout(() => textInputRef.current?.focus(), useIOSKeyboardFix ? 80 : 0);
    }
  };

  // ─── Activity progress ─────────────────────────────────────────────────────
  const updateActivity = (id: string, state: ActivityState) => {
    setMessages((prev) => prev.map((m) => (m.activity?.id === id ? { ...m, activity: { ...m.activity, state } as Activity } : m)));
    if ('finishedAt' in state && state.finishedAt !== null) {
      // Results are longer than the last question, so show them from the top.
      stickToBottomRef.current = false;
      requestAnimationFrame(() => {
        // Not scrollIntoView: it would also shift the page's fixed-height layout.
        const list = chatScrollRef.current;
        const card = list?.querySelector(`[data-activity="${id}"]`);
        if (list && card) list.scrollTop += card.getBoundingClientRect().top - list.getBoundingClientRect().top - 88;
      });
    }
  };

  // Saves progress whenever an activity on screen differs from what was last saved,
  // including changes made before its message had finished saving.
  const savedStatesRef = useRef(new Map<string, ActivityState | null>());
  useEffect(() => {
    if (!authUser || !currentSessionIdRef.current) return;
    for (const { activity, firestoreId } of messages) {
      if (!activity || !firestoreId) continue;
      const saved = savedStatesRef.current;
      const known = saved.has(activity.id);
      if (known && saved.get(activity.id) === activity.state) continue;
      saved.set(activity.id, activity.state);
      if (!known && activity.state === null) continue;
      const ref = doc(getFirestoreClient(), 'users', authUser.uid, 'chatSessions', currentSessionIdRef.current, 'messages', firestoreId);
      updateDoc(ref, { 'activity.state': activity.state }).catch((e) => console.error('Error saving activity progress:', e));
    }
  }, [messages, authUser]);

  // ─── Auto-scroll: follow new content until the reader scrolls up ───────────
  useEffect(() => {
    const el = chatScrollRef.current;
    const content = chatContentRef.current;
    if (!el || !content) return;
    const ro = new ResizeObserver(() => {
      if (stickToBottomRef.current) el.scrollTop = el.scrollHeight;
    });
    ro.observe(content);
    return () => ro.disconnect();
  }, [authUser]);

  useEffect(() => {
    const inputEl = textInputRef.current;
    if (!inputEl) return;
    const onFocus = () => {
      requestAnimationFrame(() => {
        const el = chatScrollRef.current;
        if (el && stickToBottomRef.current) el.scrollTop = el.scrollHeight;
      });
    };
    inputEl.addEventListener('focus', onFocus);
    return () => inputEl.removeEventListener('focus', onFocus);
  }, [authUser]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mediaQuery = window.matchMedia('(min-width: 768px)');
    const updateDesktop = () => {
      setIsDesktop(mediaQuery.matches);
      setIsSidebarOpen(mediaQuery.matches);
    };
    updateDesktop();
    mediaQuery.addEventListener('change', updateDesktop);
    return () => mediaQuery.removeEventListener('change', updateDesktop);
  }, []);

  const chatBottomPadStyle: React.CSSProperties = useMemo(() => {
    const base = inputBarH + 20;
    const extra = useIOSKeyboardFix ? kbLiftPx : 0;
    return { paddingBottom: `${Math.max(0, base + extra)}px` };
  }, [inputBarH, kbLiftPx, useIOSKeyboardFix]);

  const inputBarPositionStyle: React.CSSProperties = useMemo(() => {
    if (!useIOSKeyboardFix) return {};
    return { transform: `translateY(-${kbLiftPx}px)` };
  }, [useIOSKeyboardFix, kbLiftPx]);

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => { e.preventDefault(); setIsDraggingFile(true); };
  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (e.currentTarget.contains(e.relatedTarget as Node)) return;
    setIsDraggingFile(false);
  };
  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingFile(false);
    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith('image/')) setImageFile(file);
  };

  useEffect(() => {
    if (!profileRefreshNotice && !profileRefreshError) return;

    const timeout = window.setTimeout(() => {
      setProfileRefreshNotice(null);
      setProfileRefreshError(null);
    }, 5000);

    return () => window.clearTimeout(timeout);
  }, [profileRefreshNotice, profileRefreshError]);

  // ─── Background session sweep ──────────────────────────────────────────────
  useEffect(() => {
    if (!authUser || !userProfile || sessionsLoading || sessionMessagesLoading) return;
    processBackgroundSessions();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authUser, userProfile, sessionsLoading, sessionMessagesLoading]);

  const copyMessage = async (idx: number, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedIdx(idx);
      setTimeout(() => setCopiedIdx((c) => (c === idx ? null : c)), 1600);
    } catch (e) {
      console.error('Copy failed:', e);
    }
  };

  const releaseFromBottom = () => {
    stickToBottomRef.current = false;
    releasedAtRef.current = performance.now();
  };

  const updateStickToBottom = () => {
    const el = chatScrollRef.current;
    // Ignore scroll events still queued from our own auto-scroll.
    if (performance.now() - releasedAtRef.current < 150) return;
    if (el && el.scrollHeight - el.scrollTop - el.clientHeight < 60) stickToBottomRef.current = true;
  };

  const pickPrompt = (prompt: string) => {
    setInput(prompt);
    textInputRef.current?.focus();
  };

  if (!authChecked || !authUser) return <PageLoader />;

  const conversation = messages.filter((m) => m.sender !== 'system');
  const pinnedCount = messages.filter((m) => m.pinned).length;
  const isEmpty = !sessionMessagesLoading && conversation.length === 0;
  const canSync = !!currentSessionId && conversation.length >= 2;
  const isSyncing = isManualRefreshing || isRefreshingProfile;
  const currentTitle = sessions.find((x) => x.id === currentSessionId)?.title;
  const canSend = !loading && (!!input.trim() || !!imageFile);

  return (
    <div
      className="fixed inset-0 h-dvh overflow-hidden"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {/* Drawer scrim, phones only */}
      {isSidebarOpen && !isDesktop && (
        <button
          type="button"
          onClick={() => setIsSidebarOpen(false)}
          className="fixed inset-0 z-[55] bg-black/40"
          aria-label="Close sidebar"
        />
      )}

      {/* ── Sidebar: an inset glass panel ── */}
      <aside
        aria-label="Chats"
        inert={!isSidebarOpen}
        className={`glass glass-thick !fixed bottom-3 left-3 top-3 z-[60] flex w-[min(290px,calc(100vw-4rem))] flex-col transition-transform duration-300 ease-out ${
          isSidebarOpen ? '' : '-translate-x-[calc(100%+2rem)]'
        }`}
      >
        <div className="flex h-16 shrink-0 items-center justify-between pl-4 pr-2.5">
          <Link href="/dashboard" className="flex items-center gap-2 rounded-full pr-2">
            <Image src="/Eddy.png" alt="" width={29} height={32} />
            <span className="font-semibold tracking-tight">Eduble</span>
          </Link>
          <button type="button" onClick={() => setIsSidebarOpen(false)} className="icon-btn" aria-label="Hide sidebar">
            {isDesktop ? <PanelLeft size={19} /> : <X size={19} />}
          </button>
        </div>

        <div className="shrink-0 px-3">
          <button type="button" onClick={createNewSession} className="btn btn-primary w-full">
            <SquarePen size={17} /> New chat
          </button>
        </div>

        <div className="mt-3 min-h-0 flex-1 space-y-0.5 overflow-y-auto overscroll-contain px-3 pb-3">
          {sessionsLoading ? (
            Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-14 animate-pulse rounded-2xl bg-fill" />)
          ) : sessions.length === 0 ? (
            <p className="px-2 py-6 text-center text-sm text-label-2">Your chats will appear here.</p>
          ) : (
            sessions.map((session) => {
              const active = session.id === currentSessionId;
              if (renamingSessionId === session.id) {
                return (
                  <input
                    key={session.id}
                    autoFocus
                    aria-label="Chat name"
                    value={renameValue}
                    onChange={(e) => setRenameValue(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') renameSession(session.id, renameValue);
                      if (e.key === 'Escape') { setRenameValue(''); setRenamingSessionId(null); }
                    }}
                    onBlur={() => renameSession(session.id, renameValue)}
                    className="field"
                  />
                );
              }
              return (
                <div key={session.id} className={`group relative rounded-2xl transition-colors ${active ? 'bg-fill-2' : 'hover:bg-fill'}`}>
                  <button
                    type="button"
                    onClick={() => switchSession(session.id)}
                    aria-current={active ? 'true' : undefined}
                    className="block w-full rounded-2xl px-3.5 py-2.5 text-left group-focus-within:pr-20 group-hover:pr-20 [@media(hover:none)]:pr-20"
                  >
                    <span className="block truncate text-sm font-medium">{session.title}</span>
                    <span className="mt-0.5 block truncate text-xs text-label-2">
                      {session.level && `${levelLabel(session.level)} · `}{relativeTime(session.lastMessageAt)}
                    </span>
                  </button>
                  <div className="absolute right-1.5 top-1/2 flex -translate-y-1/2 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100">
                    <button
                      type="button"
                      onClick={() => { setRenamingSessionId(session.id); setRenameValue(session.title); }}
                      className="icon-btn !size-8"
                      aria-label={`Rename ${session.title}`}
                    >
                      <Pencil size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setSessionToDelete(session)}
                      className="icon-btn !size-8 hover:!text-bad"
                      aria-label={`Delete ${session.title}`}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="shrink-0 space-y-2 border-t border-line p-3">
          <StudentProfilePanel mode="compact" />
          {canSync && (
            <button
              type="button"
              onClick={handleManualProfileRefresh}
              disabled={forceSyncUsedToday || isSyncing}
              title="Let Eddy update your learning profile from this conversation. Available once a day."
              className="flex min-h-10 w-full items-center justify-center gap-2 rounded-full text-sm font-medium text-accent-text transition-colors hover:bg-fill disabled:text-label-3 disabled:hover:bg-transparent"
            >
              <RefreshCw size={15} className={isSyncing ? 'animate-spin' : ''} />
              {isSyncing ? 'Updating profile…' : forceSyncUsedToday ? 'Profile update used today' : 'Update profile from this chat'}
            </button>
          )}
          <div className="flex items-center gap-1">
            <Link href="/dashboard" className="btn btn-quiet flex-1 !min-h-10 !px-3 !text-sm"><House size={16} /> Home</Link>
            <Link href="/quizmode" className="btn btn-quiet flex-1 !min-h-10 !px-3 !text-sm"><ListChecks size={16} /> Quiz</Link>
            <UserMenu user={authUser} placement="up" />
          </div>
        </div>
      </aside>

      {/* ── Conversation pane ── */}
      <div className={`relative h-full transition-[margin] duration-300 ease-out ${isSidebarOpen && isDesktop ? 'ml-[306px]' : ''}`}>
        {/* Toolbar floats; messages scroll beneath it */}
        <div aria-hidden className="pointer-events-none fixed inset-x-0 top-0 z-10 h-24 bg-gradient-to-b from-bg via-bg/70 to-transparent" />
        <header className="absolute inset-x-0 top-0 z-20 flex items-center gap-2 px-3 pt-[max(0.75rem,env(safe-area-inset-top))] sm:px-5">
          {!(isSidebarOpen && isDesktop) && (
            <LiquidGlass radius={24} className="flex shrink-0 p-1">
              <button type="button" onClick={() => setIsSidebarOpen(true)} className="icon-btn" aria-label="Show chats">
                <PanelLeft size={19} />
              </button>
              <button type="button" onClick={createNewSession} className="icon-btn" aria-label="New chat">
                <SquarePen size={18} />
              </button>
            </LiquidGlass>
          )}
          <h1 className="min-w-0 flex-1 truncate px-2 text-center text-[0.9375rem] font-semibold sm:text-left">
            {currentTitle ?? 'New chat'}
          </h1>
          <LiquidGlass radius={24} className="flex shrink-0 items-center p-1">
            <LevelSelect selectedLevel={selectedLevel} setSelectedLevel={setSelectedLevel} />
            <button
              type="button"
              onClick={() => setPinnedPanelOpen((v) => !v)}
              className="icon-btn relative"
              aria-expanded={pinnedPanelOpen}
              aria-label={`Pinned messages, ${pinnedCount}`}
              title="Pinned messages"
            >
              <Pin size={18} />
              {pinnedCount > 0 && (
                <span className="absolute right-0 top-0 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-accent px-1 text-[0.6875rem] font-semibold text-white">
                  {pinnedCount}
                </span>
              )}
            </button>
          </LiquidGlass>
        </header>

        {(profileRefreshNotice || profileRefreshError) && (
          <div role="status" className="pointer-events-none absolute inset-x-0 top-[4.75rem] z-30 flex justify-center px-4">
            <div className={`glass glass-thick px-5 py-3 text-sm font-medium ${profileRefreshError ? 'text-bad' : ''}`} style={{ '--r': '22px' } as React.CSSProperties}>
              {profileRefreshError ?? profileRefreshNotice}
            </div>
          </div>
        )}

        <main
          ref={chatScrollRef as React.Ref<HTMLElement>}
          className={`h-full overflow-y-auto overscroll-contain transition-[padding] duration-300 ${pinnedPanelOpen ? 'lg:pr-[336px]' : ''}`}
          // Release on input rather than on scroll position: a reply can briefly
          // shrink while its markdown reflows, which also moves scrollTop up.
          onWheel={(e) => { if (e.deltaY < 0) releaseFromBottom(); }}
          onTouchMove={releaseFromBottom}
          onPointerDown={(e) => { if (e.target === e.currentTarget) releaseFromBottom(); }}
          onKeyDown={(e) => { if (['ArrowUp', 'PageUp', 'Home'].includes(e.key)) releaseFromBottom(); }}
          onScroll={updateStickToBottom}
        >
          <div
            ref={chatContentRef}
            className={`mx-auto w-full max-w-3xl px-4 pt-24 sm:px-6 ${isEmpty ? 'flex min-h-full flex-col justify-center' : 'space-y-6'}`}
            style={chatBottomPadStyle}
          >
            {sessionMessagesLoading ? (
              <div role="status" className="flex items-center justify-center gap-3 py-24 text-sm text-label-2">
                <Spinner /> Opening conversation…
              </div>
            ) : isEmpty ? (
              <EmptyState
                selectedLevel={selectedLevel}
                setSelectedLevel={setSelectedLevel}
                onPick={pickPrompt}
              />
            ) : (
              messages.map((msg, idx) => {
                if (msg.sender === 'system') {
                  return <p key={idx} className="text-center text-xs text-label-3">{msg.text}</p>;
                }
                const isUser = msg.sender === 'user';
                const isStreaming = loading && idx === messages.length - 1;
                return (
                  <div key={msg.activity?.id ?? idx} data-msg-idx={idx} data-activity={msg.activity?.id} className={`group flex flex-col scroll-mt-24 ${isUser ? 'items-end' : 'items-start'}`}>
                    {isUser ? (
                      <div className="max-w-[85%] whitespace-pre-wrap break-words rounded-[24px] bg-accent px-4 py-2.5 text-base leading-relaxed text-white sm:max-w-[75%]">
                        {msg.text}
                      </div>
                    ) : msg.failed ? (
                      <p role="alert" className="notice notice-bad">{msg.text}</p>
                    ) : (
                      <div className="flex w-full gap-3">
                        <Image src="/Eddy.png" alt="Eddy" width={30} height={33} className="mt-0.5 hidden h-fit shrink-0 sm:block" />
                        <div className="min-w-0 flex-1">
                          {msg.imageUrl && (
                            // eslint-disable-next-line @next/next/no-img-element -- data URL, nothing for next/image to optimise
                            <img src={msg.imageUrl} alt="Drawn by Eddy; explained in the message" width={1024} height={1024} className="mb-3 h-auto w-full max-w-md rounded-[20px]" />
                          )}
                          {msg.text && <RichText text={msg.text} />}
                          {msg.activity && (
                            <ActivityCard
                              activity={msg.activity}
                              busy={loading}
                              onChange={(state) => updateActivity(msg.activity!.id, state)}
                              onAsk={(prompt) => void sendMessage(prompt)}
                            />
                          )}
                          {isStreaming && (working || (!msg.text && !msg.imageUrl)) && <Thinking key={working} label={WORKING_LABELS[working]} />}
                        </div>
                      </div>
                    )}
                    {!isStreaming && !msg.failed && (
                      <div
                        className={`mt-1 flex transition-opacity focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100 ${
                          msg.pinned ? '' : 'opacity-0'
                        } ${isUser ? '' : 'sm:ml-[34px]'}`}
                      >
                        <button type="button" onClick={() => copyMessage(idx, msg.text)} className="icon-btn !size-9" aria-label={copiedIdx === idx ? 'Copied' : 'Copy message'}>
                          {copiedIdx === idx ? <Check size={15} className="text-good" /> : <Copy size={15} />}
                        </button>
                        {msg.imageUrl && (
                          <a href={msg.imageUrl} download="eddy-image.webp" className="icon-btn !size-9" aria-label="Download image"><Download size={15} /></a>
                        )}
                        {msg.firestoreId && (
                          <button
                            type="button"
                            onClick={() => togglePin(idx)}
                            className={`icon-btn !size-9 ${msg.pinned ? '!text-accent-text' : ''}`}
                            aria-label={msg.pinned ? 'Unpin message' : 'Pin message'}
                          >
                            {msg.pinned ? <PinOff size={15} /> : <Pin size={15} />}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </main>

        {/* Pinned messages */}
        {pinnedPanelOpen && (
          <section
            aria-label="Pinned messages"
            className="glass glass-thick !absolute bottom-3 right-3 top-[4.75rem] z-40 flex w-[min(320px,calc(100%-1.5rem))] flex-col"
          >
            <div className="flex shrink-0 items-center justify-between py-2.5 pl-5 pr-2.5">
              <h2 className="font-semibold">Pinned</h2>
              <button type="button" onClick={() => setPinnedPanelOpen(false)} className="icon-btn" aria-label="Close pinned messages"><X size={18} /></button>
            </div>
            <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-3 pb-3">
              {pinnedCount === 0 ? (
                <p className="px-4 py-10 text-center text-sm text-label-2">Nothing pinned yet. Use the pin under any message to keep it here.</p>
              ) : (
                messages.map((m, idx) => !m.pinned ? null : (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      document.querySelector(`[data-msg-idx="${idx}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                      if (!isDesktop) setPinnedPanelOpen(false);
                    }}
                    className="w-full rounded-[18px] bg-fill px-4 py-3 text-left transition-colors hover:bg-fill-2"
                  >
                    <span className="flex justify-between text-xs text-label-2">
                      <span className="font-medium">{m.sender === 'user' ? 'You' : 'Eddy'}</span>
                      {m.timestamp && relativeTime(m.timestamp)}
                    </span>
                    <span className="mt-1 line-clamp-3 text-sm leading-relaxed">{plainPreview(m.text)}</span>
                  </button>
                ))
              )}
            </div>
          </section>
        )}

        {/* ── Composer ── */}
        <form
          ref={inputBarRef}
          onSubmit={(e) => { e.preventDefault(); void sendMessage(); }}
          className={`pointer-events-none inset-x-0 bottom-0 z-30 px-3 pb-[max(0.875rem,var(--safe-bottom))] transition-[padding] duration-300 sm:px-6 ${
            useIOSKeyboardFix ? 'fixed' : 'absolute'
          } ${pinnedPanelOpen ? 'lg:pr-[336px]' : ''}`}
          style={inputBarPositionStyle}
        >
          {errorMessage && (
            <p role="alert" className="glass glass-thick mx-auto mb-2 w-fit max-w-full px-4 py-2.5 text-sm font-medium text-bad" style={{ '--r': '20px' } as React.CSSProperties}>
              {errorMessage}
            </p>
          )}
          <LiquidGlass radius={30} className="pointer-events-auto mx-auto w-full max-w-3xl p-2">
            {imageFile && imagePreview && (
              <div className="relative mb-2 ml-1 mt-1 w-fit">
                {/* eslint-disable-next-line @next/next/no-img-element -- local blob preview */}
                <img src={imagePreview} alt={`Attached: ${imageFile.name}`} className="h-20 max-w-48 rounded-[20px] object-cover" />
                <button
                  type="button"
                  onClick={() => setImageFile(null)}
                  className="absolute -right-2 -top-2 flex size-7 items-center justify-center rounded-full bg-label text-bg"
                  aria-label="Remove image"
                >
                  <X size={14} />
                </button>
              </div>
            )}
            <div className="flex items-end gap-1">
              <button type="button" onClick={() => fileInputRef.current?.click()} className="icon-btn !size-11" aria-label="Attach image">
                <Paperclip size={20} />
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => { setImageFile(e.target.files?.[0] ?? null); e.target.value = ''; }}
              />
              <textarea
                ref={textInputRef}
                rows={1}
                autoCorrect="on"
                autoCapitalize="sentences"
                enterKeyHint="send"
                aria-label="Message Eddy"
                className="max-h-[168px] min-h-11 flex-1 resize-none bg-transparent py-2.5 text-base leading-6 outline-none"
                placeholder="Ask Eddy anything…"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onPaste={(e) => {
                  const image = Array.from(e.clipboardData.files).find((f) => f.type.startsWith('image/'));
                  if (image) { e.preventDefault(); setImageFile(image); }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    void sendMessage();
                  }
                }}
              />
              <button type="submit" disabled={!canSend} className="btn btn-primary !size-11 !min-h-0 shrink-0 !p-0" aria-label="Send message">
                {loading ? <Spinner size={18} /> : <ArrowUp size={21} strokeWidth={2.4} />}
              </button>
            </div>
          </LiquidGlass>
        </form>
      </div>

      {isDraggingFile && (
        <div className="pointer-events-none fixed inset-4 z-[70] flex items-center justify-center rounded-[32px] border-2 border-dashed border-accent-text bg-bg/70">
          <p className="glass glass-thick px-7 py-5 text-lg font-semibold">Drop image to attach</p>
        </div>
      )}

      <ConfirmDialog
        open={!!sessionToDelete}
        title="Delete this chat?"
        message={`“${sessionToDelete?.title ?? ''}” will be removed for good.`}
        confirmLabel="Delete"
        onConfirm={() => { if (sessionToDelete) void deleteSession(sessionToDelete.id); }}
        onClose={() => setSessionToDelete(null)}
      />
    </div>
  );
}

// ─── Exported page wrapper (required for useSearchParams) ────────────────────
export default function ChatPage() {
  return (
    <Suspense fallback={<PageLoader />}>
      <ChatInner />
    </Suspense>
  );
}

/* ─── Sub-components ─────────────────────────────────────────────────────── */
const STARTERS: Record<LevelKey, string[]> = {
  psle: ['Explain how plants make food', 'Help me with a ratio word problem', 'Quiz me on fractions'],
  o_level: ['Explain refraction with an example', 'How do I balance chemical equations?', 'Give me a 5-minute timed quiz on kinematics'],
  a_level: ['Walk me through integration by parts', 'Explain Le Chatelier’s principle', 'Set me an exam question on DNA replication'],
};

function EmptyState({
  selectedLevel,
  setSelectedLevel,
  onPick,
}: {
  selectedLevel: LevelKey | '';
  setSelectedLevel: (v: LevelKey) => void;
  onPick: (prompt: string) => void;
}) {
  return (
    <div className="mx-auto w-full max-w-lg text-center">
      <Image src="/Eddy.png" alt="" width={104} height={113} priority className="mx-auto" />
      <h2 className="mt-4 text-3xl font-bold">What are we learning today?</h2>
      <p className="mt-2 text-label-2">
        {selectedLevel ? 'Ask a question, or attach a photo of a problem.' : 'Choose your level so Eddy can pitch it right.'}
      </p>
      <Segmented className="mt-6" label="Level" options={LEVEL_OPTIONS} value={selectedLevel} onChange={setSelectedLevel} />
      {selectedLevel && (
        <ul className="mt-5 space-y-2">
          {STARTERS[selectedLevel].map((prompt) => (
            <li key={prompt}>
              <button type="button" onClick={() => onPick(prompt)} className="card min-h-12 w-full !rounded-[20px] px-5 py-3 text-left text-[0.9375rem] transition-colors hover:bg-fill">
                {prompt}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function LevelSelect({
  selectedLevel,
  setSelectedLevel,
}: {
  selectedLevel: LevelKey | '';
  setSelectedLevel: (v: LevelKey | '') => void;
}) {
  return (
    <div className="relative">
      <select
        aria-label="Level"
        className="h-10 appearance-none rounded-full bg-transparent pl-4 pr-8 text-sm font-medium hover:bg-fill [&>option]:bg-bg"
        value={selectedLevel}
        onChange={(e) => setSelectedLevel(e.target.value as LevelKey)}
      >
        <option value="" disabled>Level</option>
        {LEVEL_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      <ChevronDown size={15} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-label-2" />
    </div>
  );
}

function Thinking({ label = 'Eddy is thinking…' }: { label?: string }) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const interval = setInterval(() => setSeconds((p) => p + 1), 1000);
    return () => clearInterval(interval);
  }, []);
  return (
    <p role="status" className="flex min-h-9 items-center gap-2.5 text-label-2">
      <Spinner size={16} /> {label}
      {seconds >= 5 && <span aria-hidden className="tabular-nums text-label-3">{seconds}s</span>}
    </p>
  );
}
