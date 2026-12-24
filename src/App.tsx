import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import {
  AlertTriangle,
  Award,
  Ban,
  BookOpen,
  Calendar,
  CheckCircle,
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Cloud,
  CloudOff,
  Database,
  Download,
  Eye,
  EyeOff,
  FileText,
  Filter,
  FolderOpen,
  GraduationCap,
  HardDrive,
  Image as ImageIcon,
  Layers,
  Lock,
  LogOut,
  Package,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Settings,
  Shield,
  ShieldCheck,
  Shuffle,
  Square,
  Trash2,
  UserCheck,
  UserCog,
  UserPlus,
  Users,
  Wifi,
  WifiOff,
  X,
  ZoomIn,
} from 'lucide-react';
import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getFirestore,
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  deleteDoc,
  query,
  where,
  writeBatch,
} from 'firebase/firestore';

// =========================================================================
// KONFIGURASI FIREBASE (daftar-nilai-smp)
// =========================================================================
const firebaseConfig = {
  apiKey: 'AIzaSyDvB1kcVLghVC8FQIlEL9y5oFEbxUBbSfs',
  authDomain: 'daftar-nilai-smp.firebaseapp.com',
  projectId: 'daftar-nilai-smp',
  storageBucket: 'daftar-nilai-smp.firebasestorage.app',
  messagingSenderId: '846029631030',
  appId: '1:846029631030:web:77e1a78954e88fedabf297',
};

const firebaseApp = getApps().length ? getApp() : initializeApp(firebaseConfig);
const db = getFirestore(firebaseApp);

// Timeout dinaikkan ke 25 detik agar tahan terhadap kepadatan jaringan sekolah
const withTimeout = (promise, ms = 25000) =>
  Promise.race([
    promise,
    new Promise((_, reject) =>
      setTimeout(
        () =>
          reject({
            code: 'deadline-exceeded',
            message: 'Koneksi ke server Firestore terlalu lama (timeout).',
          }),
        ms
      )
    ),
  ]);

// =========================================================================
// HELPER STORAGE LOKAL (OFFLINE-FIRST CACHE UJIAN & SESI PESERTA)
// =========================================================================
const EXAM_CACHE_PREFIX = 'tesq_exam_v1_';
const PARTICIPANT_SESSION_KEY = 'tesq_participant_session_v1';
const AUTO_SAVE_INTERVAL_MS = 40000; // Kirim auto-save ke Firestore tiap 40 detik bila ada perubahan
const FIRESTORE_BATCH_LIMIT = 400; // Batas aman batch Firestore (maks 500)
const MAX_PACKET_BYTES = 950000; // Batas aman ukuran dokumen Firestore (1 MB)

const getExamCacheKey = (participantId) => `${EXAM_CACHE_PREFIX}${participantId}`;

const readExamCache = (participantId) => {
  if (typeof window === 'undefined' || !participantId) return null;
  try {
    const raw = window.localStorage.getItem(getExamCacheKey(participantId));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.participantId !== participantId || !Array.isArray(parsed.questions)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
};

const writeExamCache = (participantId, data) => {
  if (typeof window === 'undefined' || !participantId) return { ok: false, error: 'unavailable' };
  try {
    window.localStorage.setItem(getExamCacheKey(participantId), JSON.stringify(data));
    return { ok: true };
  } catch (err) {
    console.warn('[LocalStorage Write Error]', err);
    return { ok: false, error: err?.name || 'storage-error' };
  }
};

const clearExamCache = (participantId) => {
  if (typeof window === 'undefined' || !participantId) return;
  try {
    window.localStorage.removeItem(getExamCacheKey(participantId));
  } catch {
    // ignore
  }
};

const saveParticipantSession = (participant) => {
  if (typeof window === 'undefined') return;
  try {
    if (!participant) {
      window.sessionStorage.removeItem(PARTICIPANT_SESSION_KEY);
    } else {
      window.sessionStorage.setItem(
        PARTICIPANT_SESSION_KEY,
        JSON.stringify({ id: participant.id, username: participant.username || '' })
      );
    }
  } catch {
    // ignore
  }
};

const readParticipantSession = () => {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(PARTICIPANT_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed?.id && parsed?.username ? parsed : null;
  } catch {
    return null;
  }
};

// =========================================================================
// LOADER KaTeX DINAMIS (CDN) + <MathText /> + DETEKTOR LaTeX
// =========================================================================
let katexLoadPromise = null;
const ensureKatexLoaded = () => {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (window.katex) return Promise.resolve(true);
  if (katexLoadPromise) return katexLoadPromise;

  katexLoadPromise = new Promise((resolve) => {
    try {
      if (!document.getElementById('katex-cdn-css')) {
        const link = document.createElement('link');
        link.id = 'katex-cdn-css';
        link.rel = 'stylesheet';
        link.href = 'https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css';
        document.head.appendChild(link);
      }
      const existing = document.getElementById('katex-cdn-js');
      if (existing) {
        existing.addEventListener('load', () => resolve(!!window.katex), { once: true });
        existing.addEventListener('error', () => resolve(false), { once: true });
        return;
      }
      const script = document.createElement('script');
      script.id = 'katex-cdn-js';
      script.src = 'https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.js';
      script.async = true;
      script.onload = () => resolve(!!window.katex);
      script.onerror = () => resolve(false);
      document.head.appendChild(script);
    } catch {
      resolve(false);
    }
  });
  return katexLoadPromise;
};

const useKatexReady = () => {
  const [ready, setReady] = useState(() => typeof window !== 'undefined' && !!window.katex);
  useEffect(() => {
    if (ready) return;
    let active = true;
    ensureKatexLoaded().then((ok) => {
      if (active && ok) setReady(true);
    });
    return () => {
      active = false;
    };
  }, [ready]);
  return ready;
};

const parseMathSegments = (input) => {
  const str = String(input ?? '');
  const segments = [];
  let i = 0;
  let buf = '';
  const flush = () => {
    if (buf.length > 0) {
      segments.push({ type: 'text', value: buf });
      buf = '';
    }
  };

  while (i < str.length) {
    if (str[i] === '\\' && str[i + 1] === '$') {
      buf += '$';
      i += 2;
      continue;
    }
    if (str[i] === '$' && str[i + 1] === '$') {
      const end = str.indexOf('$$', i + 2);
      if (end !== -1) {
        flush();
        segments.push({ type: 'math', display: true, value: str.slice(i + 2, end) });
        i = end + 2;
        continue;
      }
    }
    if (str[i] === '\\' && str[i + 1] === '[') {
      const end = str.indexOf('\\]', i + 2);
      if (end !== -1) {
        flush();
        segments.push({ type: 'math', display: true, value: str.slice(i + 2, end) });
        i = end + 2;
        continue;
      }
    }
    if (str[i] === '\\' && str[i + 1] === '(') {
      const end = str.indexOf('\\)', i + 2);
      if (end !== -1) {
        flush();
        segments.push({ type: 'math', display: false, value: str.slice(i + 2, end) });
        i = end + 2;
        continue;
      }
    }
    if (str[i] === '$' && str[i + 1] !== ' ' && str[i + 1] !== undefined) {
      let j = i + 1;
      let end = -1;
      while (j < str.length) {
        if (str[j] === '\\' && str[j + 1] === '$') {
          j += 2;
          continue;
        }
        if (str[j] === '$' && str[j - 1] !== ' ') {
          end = j;
          break;
        }
        j += 1;
      }
      if (end > i + 1) {
        flush();
        segments.push({ type: 'math', display: false, value: str.slice(i + 1, end) });
        i = end + 1;
        continue;
      }
    }
    buf += str[i];
    i += 1;
  }
  flush();
  return segments;
};

const LATEX_CMD_REGEX =
  /\\(frac|sqrt|sum|int|lim|times|div|pm|leq?|geq?|neq|pi|theta|alpha|beta|cdot|circ|infty|triangle|angle|overline|underline)\b|[a-zA-Z0-9)\]]\^(\{[^}]+\}|[0-9a-zA-Z+-]+)|[a-zA-Z0-9)\]]_(\{[^}]+\}|[0-9a-zA-Z]+)/;

const hasUnwrappedLatex = (text) =>
  Boolean(
    text &&
      parseMathSegments(text).some((s) => s.type === 'text' && LATEX_CMD_REGEX.test(s.value))
  );

const wrapLatexText = (text) => {
  const t = String(text ?? '').trim();
  if (!t || (t.startsWith('$') && t.endsWith('$'))) return text;
  return `$${t}$`;
};

const MathText = ({ text, className = '' }) => {
  const katexReady = useKatexReady();
  const segments = useMemo(() => parseMathSegments(text), [text]);
  if (!text) return null;

  return (
    <span className={`whitespace-pre-wrap break-words ${className}`}>
      {segments.map((seg, idx) => {
        if (seg.type === 'text') return <React.Fragment key={idx}>{seg.value}</React.Fragment>;
        if (katexReady && typeof window !== 'undefined' && window.katex) {
          try {
            const html = window.katex.renderToString(seg.value, {
              displayMode: seg.display,
              throwOnError: false,
              strict: false,
              trust: false,
            });
            return seg.display ? (
              <div
                key={idx}
                className="my-2 overflow-x-auto text-center"
                dangerouslySetInnerHTML={{ __html: html }}
              />
            ) : (
              <span
                key={idx}
                className="inline-block align-middle mx-0.5"
                dangerouslySetInnerHTML={{ __html: html }}
              />
            );
          } catch {
            return (
              <code key={idx} className="px-1 py-0.5 rounded bg-rose-50 text-rose-700 text-xs">
                {seg.value}
              </code>
            );
          }
        }
        return (
          <code
            key={idx}
            className="px-1 py-0.5 rounded bg-indigo-50 text-indigo-700 text-xs font-mono"
          >
            {seg.display ? `$$${seg.value}$$` : `$${seg.value}$`}
          </code>
        );
      })}
    </span>
  );
};

// =========================================================================
// HELPER GAMBAR, TANGGAL, JADWAL, ID UNIK, ACAK & LIMIT SOAL, SNAPSHOT, CSV
// =========================================================================
const resolveImageUrl = (rawUrl) => {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return '';
  const fileMatch = trimmed.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (fileMatch) return `https://lh3.googleusercontent.com/d/${fileMatch[1]}`;
  const openMatch = trimmed.match(/drive\.google\.com\/(?:open|uc)\?(?:[^#]*&)?id=([a-zA-Z0-9_-]+)/);
  if (openMatch) return `https://lh3.googleusercontent.com/d/${openMatch[1]}`;
  return trimmed;
};

const pad2 = (n) => String(n).padStart(2, '0');
const toLocalISODate = (d = new Date()) =>
  `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const getTodayISO = () => toLocalISODate(new Date());
const getOffsetDateISO = (days) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return toLocalISODate(d);
};
const addDaysToISO = (isoDate, days) => {
  const parts = String(isoDate || getTodayISO()).split('-').map(Number);
  const d =
    parts.length === 3 && parts.every((n) => !Number.isNaN(n))
      ? new Date(parts[0], parts[1] - 1, parts[2])
      : new Date();
  d.setDate(d.getDate() + days);
  return toLocalISODate(d);
};
const getActiveTimeRange = () => {
  const now = new Date();
  const s = Math.max(0, now.getHours() * 60 + now.getMinutes() - 30);
  const e = Math.min(23 * 60 + 59, now.getHours() * 60 + now.getMinutes() + 150);
  const fmt = (m) => `${pad2(Math.floor(m / 60))}:${pad2(m % 60)}`;
  return `${fmt(s)} - ${fmt(e)}`;
};
const parseTimeToMinutes = (hhmm) => {
  const parts = String(hhmm || '').trim().split(':');
  if (parts.length !== 2) return null;
  const h = Number(parts[0]);
  const m = Number(parts[1]);
  return Number.isNaN(h) || Number.isNaN(m) ? null : h * 60 + m;
};
const formatMinutesToHHMM = (mins) => {
  const c = Math.max(0, Math.min(23 * 60 + 59, Math.floor(mins)));
  return `${pad2(Math.floor(c / 60))}:${pad2(c % 60)}`;
};

// ID unik kuat (bebas risiko tabrakan pada skala ribuan pendaftar)
const genId = (prefix) => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().replace(/-/g, '').slice(0, 12).toUpperCase()}`;
  }
  const partA = Date.now().toString(36).slice(-5).toUpperCase();
  const partB = Math.random().toString(36).slice(2, 9).toUpperCase();
  return `${prefix}-${partA}${partB}`;
};

const getUtf8ByteSize = (obj) => {
  try {
    return new Blob([JSON.stringify(obj)]).size;
  } catch {
    return JSON.stringify(obj).length;
  }
};

const isRegistrationClosed = (ev, todayISO = getTodayISO()) => {
  if (!ev || ev.status !== 'Active') return true;
  if (!ev.registrationDeadline) return false;
  return todayISO > ev.registrationDeadline;
};

const getScheduleStatus = (schedule, now = new Date()) => {
  if (!schedule?.date || !schedule?.timeRange) return 'UNSCHEDULED';
  const today = toLocalISODate(now);
  if (schedule.date > today) return 'UPCOMING';
  if (schedule.date < today) return 'ENDED';
  const parts = String(schedule.timeRange).split('-').map((s) => s.trim());
  if (parts.length !== 2) return 'UNSCHEDULED';
  const sMin = parseTimeToMinutes(parts[0]);
  const eMin = parseTimeToMinutes(parts[1]);
  if (sMin === null || eMin === null) return 'UNSCHEDULED';
  const cur = now.getHours() * 60 + now.getMinutes();
  if (cur < sMin) return 'UPCOMING';
  if (cur > eMin) return 'ENDED';
  return 'ACTIVE';
};

const formatDateIndo = (isoDate) => {
  if (!isoDate) return '-';
  const p = String(isoDate).split('-');
  if (p.length !== 3) return isoDate;
  const m = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  return `${Number(p[2])} ${m[Number(p[1]) - 1] || p[1]} ${p[0]}`;
};

const getQuestionParts = (q) => {
  if (!q) return { stimulus: '', question: '' };
  if (q.question) return { stimulus: q.stimulus || '', question: q.question };
  if (q.text) return { stimulus: q.stimulus || '', question: q.text };
  return { stimulus: '', question: q.stimulus || '' };
};

const NO_TOPIC_KEY = '__NO_TOPIC__';
const DEFAULT_SUBJECT_SUGGESTIONS = [
  'Matematika',
  'IPA',
  'Bahasa Indonesia',
  'Bahasa Inggris',
  'IPS',
  'PKn',
];
const QUESTION_TYPE_LABELS = {
  PG: 'Pilihan Ganda',
  PG_MULTI: 'PG Kompleks',
  BS: 'Kategori (Benar-Salah)',
};
const getNormalizedSubject = (q) => String(q?.subject || '').trim() || 'Umum';
const getNormalizedTopic = (q) => String(q?.topic || '').trim();

const hashStringToSeed = (str) => {
  const s = String(str ?? '');
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
};

const createSeededRandom = (seed) => {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const seededShuffle = (items, seedKey) => {
  const arr = [...items];
  const rng = createSeededRandom(hashStringToSeed(seedKey));
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
};

const getEffectiveQuestionCount = (totalSelected, settings = {}) => {
  const total = Math.max(0, Number(totalSelected || 0));
  const limit = Math.floor(Number(settings?.displayQuestionCount || 0));
  if (limit > 0 && limit < total) return limit;
  return total;
};

const buildShuffledQuestionsForParticipant = (qList, participantId, eventId, settings = {}) => {
  const shuffleQ = settings?.shuffleQuestions !== false;
  const shuffleO = settings?.shuffleOptions !== false;
  const orderedQs = shuffleQ ? seededShuffle(qList, `Q::${participantId}::${eventId}`) : [...qList];
  const takeCount = getEffectiveQuestionCount(orderedQs.length, settings);
  const limitedQs = orderedQs.slice(0, takeCount);
  return limitedQs.map((q) => {
    const opts = Array.isArray(q.options) ? q.options : [];
    const idxList = opts.map((_, idx) => idx);
    const optionOrder =
      shuffleO && idxList.length > 1
        ? seededShuffle(idxList, `OPT::${participantId}::${eventId}::${q.id}`)
        : idxList;
    return { ...q, _optionOrder: optionOrder };
  });
};

const getOptionOrder = (q) => {
  const opts = Array.isArray(q?.options) ? q.options : [];
  if (Array.isArray(q?._optionOrder) && q._optionOrder.length === opts.length) {
    return q._optionOrder;
  }
  return opts.map((_, idx) => idx);
};

const calculateExamScore = (eventQuestions, answersMap) => {
  if (!eventQuestions?.length) return 0;
  let correct = 0;
  eventQuestions.forEach((q) => {
    const key = Array.isArray(q.correctAnswers) ? q.correctAnswers : [];
    const ans = Array.isArray(answersMap?.[q.id]) ? answersMap[q.id] : [];
    if (q.type === 'BS') {
      const n = Array.isArray(q.options) ? q.options.length : 0;
      if (n > 0 && ans.length >= n) {
        if (q.options.every((_, idx) => ans[idx] === (key[idx] === 1 ? 1 : 0))) correct += 1;
      }
    } else if (q.type === 'PG_MULTI') {
      const sk = [...new Set(key)].sort((a, b) => a - b);
      const su = [...new Set(ans)].sort((a, b) => a - b);
      if (sk.length > 0 && sk.length === su.length && sk.every((v, i) => v === su[i])) correct += 1;
    } else if (key.length > 0 && ans.length === 1 && ans[0] === key[0]) {
      correct += 1;
    }
  });
  return Math.round((correct / eventQuestions.length) * 100);
};

const buildPublicSnapshotPayload = (ev, participantList) => {
  const schedules = participantList
    .filter((p) => p.eventId === ev.id && p.active !== false && p.approved && p.schedule)
    .map((p) => ({
      id: p.id,
      name: p.name || '-',
      school: p.school || '-',
      date: p.schedule?.date || '',
      session: p.schedule?.session || '-',
      timeRange: p.schedule?.timeRange || '-',
    }))
    .sort((a, b) =>
      a.date !== b.date
        ? a.date.localeCompare(b.date)
        : a.session !== b.session
        ? a.session.localeCompare(b.session)
        : a.name.localeCompare(b.name, 'id', { sensitivity: 'base' })
    );

  const completed = participantList
    .filter((p) => p.eventId === ev.id && p.submitted && p.active !== false)
    .sort((a, b) =>
      (b.score ?? 0) !== (a.score ?? 0)
        ? (b.score ?? 0) - (a.score ?? 0)
        : String(a.submittedAt || '').localeCompare(String(b.submittedAt || ''))
    );

  const rankings = completed.map((p, idx) => ({
    id: p.id,
    rank: idx + 1,
    name: p.name || '-',
    school: p.school || '-',
    score: Number(p.score ?? 0),
    submittedAt: p.submittedAt || null,
  }));

  return {
    eventId: ev.id,
    eventName: ev.name || ev.id,
    schedules,
    rankings,
    scheduleCount: schedules.length,
    rankingCount: rankings.length,
    publishedAt: new Date().toISOString(),
  };
};

const csvEscape = (v) => {
  const s = String(v ?? '');
  return s.includes('"') || s.includes(',') || s.includes('\n') ? `"${s.replace(/"/g, '""')}"` : s;
};

const triggerCsvDownload = (filename, headers, rows) => {
  const lines = [headers.map(csvEscape).join(','), ...rows.map((r) => r.map(csvEscape).join(','))];
  const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
};

const LATEX_SNIPPETS = [
  { label: 'Inline', code: '$  $' },
  { label: 'Blok', code: '$$  $$' },
  { label: 'Pecahan', code: '$\\frac{a}{b}$' },
  { label: 'Pangkat', code: '$x^{2}$' },
  { label: 'Akar', code: '$\\sqrt{x}$' },
  { label: 'Akar-n', code: '$\\sqrt[n]{x}$' },
  { label: 'Indeks', code: '$x_{i}$' },
  { label: '×', code: '$\\times$' },
  { label: '÷', code: '$\\div$' },
  { label: '±', code: '$\\pm$' },
  { label: '≤', code: '$\\le$' },
  { label: '≥', code: '$\\ge$' },
  { label: '≠', code: '$\\neq$' },
  { label: 'π', code: '$\\pi$' },
  { label: '°', code: '$^{\\circ}$' },
  { label: 'Σ', code: '$\\sum_{i=1}^{n} x_i$' },
];

// =========================================================================
// DATA AWAL / SIMULASI LOKAL (Hanya dipakai saat Firestore tidak terhubung)
// =========================================================================
const INITIAL_EVENTS = [
  {
    id: 'EV-1',
    name: 'Tryout Akbar ANBK & TKA SMP 2026',
    startDate: getTodayISO(),
    endDate: getOffsetDateISO(7),
    registrationDeadline: getOffsetDateISO(5),
    status: 'Active',
    infographicUrl: '',
    description:
      'Simulasi resmi berbasis literasi, numerasi, dan penalaran IPA/Matematika untuk siswa SMP/MTs. Peserta wajib login sesuai jadwal sesi yang telah ditetapkan Admin.',
    settings: {
      durationMinutes: 60,
      showScore: true,
      selectedQuestionIds: ['Q-1', 'Q-2', 'Q-3'],
      maxPerSession: 20,
      shuffleQuestions: true,
      shuffleOptions: true,
      displayQuestionCount: 0,
    },
  },
  {
    id: 'EV-2',
    name: 'Simulasi Olimpiade Matematika SMP',
    startDate: getOffsetDateISO(1),
    endDate: getOffsetDateISO(14),
    registrationDeadline: getOffsetDateISO(-2),
    status: 'Active',
    infographicUrl: '',
    description:
      'Ajang latihan soal tingkat olimpiade mencakup aljabar, teori bilangan, dan geometri untuk persiapan OSN SMP.',
    settings: {
      durationMinutes: 90,
      showScore: true,
      selectedQuestionIds: ['Q-1', 'Q-2'],
      maxPerSession: 30,
      shuffleQuestions: true,
      shuffleOptions: true,
      displayQuestionCount: 0,
    },
  },
];

const INITIAL_USERS = [
  {
    id: 'U-ADMIN',
    role: 'admin',
    name: 'Administrator Utama',
    username: 'admin',
    password: 'admin123',
    active: true,
    isDefault: true,
  },
  {
    id: 'U-MENTOR',
    role: 'mentor',
    name: 'Mentor Matematika & IPA',
    username: 'mentor',
    password: 'mentor123',
    active: true,
    isDefault: true,
  },
];

const INITIAL_QUESTIONS = [
  {
    id: 'Q-1',
    subject: 'Matematika',
    grade: 'SMP / Sederajat',
    topic: 'Persamaan Kuadrat',
    competency: 'Menentukan akar-akar persamaan kuadrat',
    type: 'PG',
    stimulusTitle: 'Persamaan Kuadrat SMP',
    stimulus:
      'Perhatikan persamaan kuadrat berikut:\n$$x^2 - 5x + 6 = 0$$\nNilai diskriminan dicari dengan rumus $D = b^2 - 4ac$.',
    question: 'Berapakah salah satu nilai akar $x$ yang memenuhi persamaan tersebut?',
    imageUrl: '',
    options: ['$x = \\frac{1}{2}$', '$x = 2$', '$x = \\sqrt{16}$', '$x = -3$'],
    correctAnswers: [1],
  },
  {
    id: 'Q-2',
    subject: 'Matematika',
    grade: 'SMP / Sederajat',
    topic: 'Bilangan',
    competency: 'Mengidentifikasi bilangan prima & bentuk akar',
    type: 'PG_MULTI',
    stimulusTitle: 'Eksplorasi Bilangan & Akar',
    stimulus:
      'Bilangan prima adalah bilangan asli lebih dari $1$ yang hanya memiliki dua faktor ($1$ dan dirinya sendiri). Contoh: $\\sqrt{49} = 7$.',
    question: 'Pilihlah semua nilai berikut yang merupakan bilangan prima!',
    imageUrl: '',
    options: ['$2$', '$\\frac{8}{2}$', '$\\sqrt{49}$', '$3^2$'],
    correctAnswers: [0, 2],
  },
  {
    id: 'Q-3',
    subject: 'IPA',
    grade: 'SMP / Sederajat',
    topic: 'Gerak & Energi',
    competency: 'Memahami konsep kecepatan & energi kinetik',
    type: 'BS',
    stimulusTitle: 'Analisis Gerak Benda',
    stimulus:
      'Sebuah benda bermassa $m$ bergerak dengan kecepatan $v$. Energi kinetik dirumuskan $E_k = \\frac{1}{2}mv^2$, dan kecepatan rata-rata $v = \\frac{s}{t}$.',
    question: 'Tentukan apakah setiap pernyataan berikut Benar atau Salah!',
    imageUrl: '',
    categoryLabels: ['Benar', 'Salah'],
    options: [
      'Jika kecepatan $v$ dijadikan $2$ kali semula, energi kinetik $E_k$ menjadi $4$ kali semula.',
      'Menempuh $s = 100\\text{ m}$ dalam $t = 20\\text{ s}$ menghasilkan kecepatan $5\\text{ m/s}$.',
      'Satuan kecepatan dalam SI adalah $\\text{kg}\\cdot\\text{m}/\\text{s}^2$.',
    ],
    correctAnswers: [0, 0, 1],
  },
];

const INITIAL_PARTICIPANTS = [
  {
    id: 'P-1',
    name: 'Andi Pratama',
    gender: 'Laki-laki',
    level: 'SMP',
    school: 'SMPN 1 Yogyakarta',
    email: 'andi@sekolah.sch.id',
    username: 'andi',
    password: '123',
    eventId: 'EV-1',
    approved: true,
    active: true,
    schedule: { date: getTodayISO(), session: 'Sesi 1', timeRange: getActiveTimeRange() },
    answers: {},
    submitted: false,
    score: 0,
    submittedAt: null,
    startedAt: null,
  },
  {
    id: 'P-2',
    name: 'Budi Santoso',
    gender: 'Laki-laki',
    level: 'SMP',
    school: 'SMPN 5 Yogyakarta',
    email: 'budi@sekolah.sch.id',
    username: 'budi',
    password: '123',
    eventId: 'EV-1',
    approved: true,
    active: true,
    schedule: { date: getOffsetDateISO(2), session: 'Sesi 1', timeRange: '08:00 - 09:00' },
    answers: {},
    submitted: false,
    score: 0,
    submittedAt: null,
    startedAt: null,
  },
  {
    id: 'P-3',
    name: 'Citra Lestari',
    gender: 'Perempuan',
    level: 'SMP',
    school: 'SMPN 8 Yogyakarta',
    email: 'citra@sekolah.sch.id',
    username: 'citra',
    password: '123',
    eventId: 'EV-1',
    approved: true,
    active: true,
    schedule: { date: getTodayISO(), session: 'Sesi 1', timeRange: '08:00 - 09:00' },
    answers: {},
    submitted: true,
    score: 100,
    submittedAt: new Date().toISOString(),
    startedAt: null,
  },
  {
    id: 'P-4',
    name: 'Dewi Anggraini',
    gender: 'Perempuan',
    level: 'SMP',
    school: 'SMPN 2 Sleman',
    email: 'dewi@sekolah.sch.id',
    username: 'dewi',
    password: '123',
    eventId: 'EV-1',
    approved: true,
    active: true,
    schedule: { date: getTodayISO(), session: 'Sesi 2', timeRange: '10:00 - 11:00' },
    answers: {},
    submitted: true,
    score: 67,
    submittedAt: new Date().toISOString(),
    startedAt: null,
  },
  {
    id: 'P-5',
    name: 'Eko Wijaya',
    gender: 'Laki-laki',
    level: 'SMP',
    school: 'SMPN 3 Bantul',
    email: 'eko@sekolah.sch.id',
    username: 'eko',
    password: '123',
    eventId: 'EV-1',
    approved: false,
    active: true,
    schedule: null,
    answers: {},
    submitted: false,
    score: 0,
    submittedAt: null,
    startedAt: null,
  },
];

// =========================================================================
// KOMPONEN PENDUKUNG
// =========================================================================
const PaginationBar = ({ page, totalPages, onPageChange, totalItems, pageSize }) => {
  if (totalItems === 0) return null;
  const start = (page - 1) * pageSize + 1;
  const end = Math.min(totalItems, page * pageSize);
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 pt-3 text-xs text-slate-600">
      <span>
        Menampilkan <strong>{start}-{end}</strong> dari <strong>{totalItems}</strong> data
      </span>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onPageChange(Math.max(1, page - 1))}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-40 font-medium"
        >
          <ChevronLeft className="w-3.5 h-3.5" /> Prev
        </button>
        <span className="px-2 font-semibold text-slate-700">
          {page} / {Math.max(1, totalPages)}
        </span>
        <button
          type="button"
          disabled={page >= totalPages}
          onClick={() => onPageChange(Math.min(totalPages, page + 1))}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-40 font-medium"
        >
          Next <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};

const InfographicThumbnail = ({ url, alt, onClick, className = 'h-44' }) => {
  const [failed, setFailed] = useState(false);
  const resolved = resolveImageUrl(url);

  useEffect(() => {
    setFailed(false);
  }, [resolved]);

  if (!resolved) return null;

  if (failed) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-800 flex items-center gap-2">
        <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
        <span>Gambar infografis gagal dimuat. Pastikan URL gambar dapat diakses publik.</span>
      </div>
    );
  }

  return (
    <div
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={
        onClick
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onClick();
              }
            }
          : undefined
      }
      className={`group relative overflow-hidden rounded-xl border border-slate-200 bg-slate-100 ${
        onClick ? 'cursor-pointer' : ''
      }`}
    >
      <img
        src={resolved}
        alt={alt || 'Infografis Event'}
        onError={() => setFailed(true)}
        className={`w-full ${className} object-cover transition duration-200 ${
          onClick ? 'group-hover:scale-[1.02]' : ''
        }`}
      />
      {onClick && (
        <div className="absolute inset-0 bg-slate-900/0 group-hover:bg-slate-900/30 transition flex items-end justify-end p-2">
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900/80 text-white text-[11px] font-semibold opacity-90 group-hover:opacity-100">
            <ZoomIn className="w-3.5 h-3.5" /> Perbesar Infografis
          </span>
        </div>
      )}
    </div>
  );
};

// =========================================================================
// KOMPONEN UTAMA APLIKASI (ARSITEKTUR OFFLINE-FIRST UNTUK 1.000 PESERTA)
// =========================================================================
export default function EduSparkApp() {
  // Core Data (dimuat sesuai peran, TANPA global onSnapshot!)
  const [events, setEvents] = useState(INITIAL_EVENTS);
  const [publicSnapshots, setPublicSnapshots] = useState({}); // { [eventId]: snapshot }
  const [participants, setParticipants] = useState(INITIAL_PARTICIPANTS); // Khusus Admin
  const [myParticipantRecords, setMyParticipantRecords] = useState([]); // Khusus Peserta login
  const [questions, setQuestions] = useState(INITIAL_QUESTIONS); // Khusus Mentor
  const [users, setUsers] = useState(INITIAL_USERS); // Khusus Admin

  // Metadata Paket Soal & Status Publikasi
  const [packetMetaMap, setPacketMetaMap] = useState({}); // { [eventId]: { updatedAt, questionCount, sizeBytes } }
  const [packetDirtyMap, setPacketDirtyMap] = useState({}); // { [eventId]: true }
  const [isPublishingPacket, setIsPublishingPacket] = useState(false);
  const [isPublishingSnapshot, setIsPublishingSnapshot] = useState({});

  // Firebase Status & Loading Flags
  const [firestoreStatus, setFirestoreStatus] = useState('connecting');
  const [firestoreErrors, setFirestoreErrors] = useState({});
  const [isBrowserOnline, setIsBrowserOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine !== false : true
  );
  const [isLoadingPublic, setIsLoadingPublic] = useState(false);
  const [isLoadingAdmin, setIsLoadingAdmin] = useState(false);
  const [isLoadingMentor, setIsLoadingMentor] = useState(false);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [isSeedingDemo, setIsSeedingDemo] = useState(false);
  const [isRegistering, setIsRegistering] = useState(false);
  const loadedColsRef = useRef({ events: false, participants: false, questions: false, users: false });
  const pendingSettingsRef = useRef({});
  const settingsDebounceTimersRef = useRef({});

  // UI & Navigation
  const [activeTab, setActiveTab] = useState('pengumuman');
  const [toast, setToast] = useState(null);
  const toastTimerRef = useRef(null);
  const [nowTick, setNowTick] = useState(() => new Date());
  const [infographicModal, setInfographicModal] = useState(null);

  const notify = useCallback((message, type = 'info') => {
    setToast({ message, type });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 5500);
  }, []);

  const primaryFirestoreError = useMemo(() => {
    const entries = Object.entries(firestoreErrors);
    return entries.length ? entries.map(([c, m]) => `${c}: ${m}`).join(' | ') : null;
  }, [firestoreErrors]);

  // Pantau status online/offline browser secara instan
  useEffect(() => {
    const onOnline = () => setIsBrowserOnline(true);
    const onOffline = () => setIsBrowserOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Portal Informasi
  const [infoEventFilter, setInfoEventFilter] = useState('ALL');
  const [infoScheduleSearch, setInfoScheduleSearch] = useState('');
  const [infoSchedulePage, setInfoSchedulePage] = useState(1);
  const [infoRankEventFilter, setInfoRankEventFilter] = useState('ALL');
  const [infoRankSearch, setInfoRankSearch] = useState('');
  const [infoRankPage, setInfoRankPage] = useState(1);
  const INFO_PAGE_SIZE = 5;

  // Pendaftaran
  const [regForm, setRegForm] = useState({
    name: '',
    gender: 'Laki-laki',
    level: 'SMP',
    school: '',
    email: '',
    username: '',
    password: '',
    eventId: INITIAL_EVENTS[0].id,
  });

  // Mentor
  const [mentorLoginForm, setMentorLoginForm] = useState({ username: '', password: '' });
  const [loggedInMentor, setLoggedInMentor] = useState(null);
  const [editingQuestionId, setEditingQuestionId] = useState(null);
  const [activeLatexTarget, setActiveLatexTarget] = useState({ field: 'question', index: null });
  const [qForm, setQForm] = useState({
    subject: 'Matematika',
    grade: 'SMP / Sederajat',
    topic: '',
    competency: '',
    type: 'PG',
    stimulusTitle: '',
    stimulus: '',
    question: '',
    imageUrl: '',
    categoryLabels: ['Benar', 'Salah'],
    options: ['', '', '', ''],
    correctAnswers: [0],
  });
  const [manageEventId, setManageEventId] = useState(INITIAL_EVENTS[0].id);

  // Filter, pengelompokan, pilih massal & paginasi Bank Soal Mentor
  const [qSearch, setQSearch] = useState('');
  const [qFilterSubject, setQFilterSubject] = useState('ALL');
  const [qFilterTopic, setQFilterTopic] = useState('ALL');
  const [qFilterType, setQFilterType] = useState('ALL');
  const [qFilterSelected, setQFilterSelected] = useState('ALL');
  const [qGroupBy, setQGroupBy] = useState('subject');
  const [qGroupToggles, setQGroupToggles] = useState({});
  const [qDefaultGroupsOpen, setQDefaultGroupsOpen] = useState(true);
  const [qGroupExpandedCounts, setQGroupExpandedCounts] = useState({});
  const [qPage, setQPage] = useState(1);
  const [qPageSize, setQPageSize] = useState(10);

  // Peserta & Ruang Ujian Offline-First
  const [participantLoginForm, setParticipantLoginForm] = useState({ username: '', password: '' });
  const [loggedInParticipantId, setLoggedInParticipantId] = useState(null);
  const [examParticipantId, setExamParticipantId] = useState(null);
  const [examCacheVersion, setExamCacheVersion] = useState(0); // memicu baca ulang status cache lokal
  const [downloadedQuestions, setDownloadedQuestions] = useState([]);
  const [answers, setAnswers] = useState({});
  const [examStartedAtMs, setExamStartedAtMs] = useState(null);
  const [examDurationMinutes, setExamDurationMinutes] = useState(60);
  const [timeLeftSeconds, setTimeLeftSeconds] = useState(0);
  const [confirmSubmitModal, setConfirmSubmitModal] = useState(false);

  // Verifikasi Data sebelum unduh paket soal
  const [verifyModalRecord, setVerifyModalRecord] = useState(null);
  const [verifyAgreed, setVerifyAgreed] = useState(false);
  const [isPreparingExam, setIsPreparingExam] = useState(false);

  // Status Sinkronisasi & Pengiriman Tertunda (Retry)
  const [syncStatus, setSyncStatus] = useState('synced'); // 'synced' | 'local' | 'syncing' | 'offline'
  const [lastSyncedAt, setLastSyncedAt] = useState(null);
  const [isSubmittingExam, setIsSubmittingExam] = useState(false);
  const [pendingSubmitError, setPendingSubmitError] = useState(null);
  const [isTimeExpiredLock, setIsTimeExpiredLock] = useState(false);
  const [isRetryingDashboardId, setIsRetryingDashboardId] = useState(null);

  const timerArmedRef = useRef(false);
  const answerVersionRef = useRef(0);
  const syncedVersionRef = useRef(0);
  const isSyncingRef = useRef(false);
  const isSubmittingRef = useRef(false);
  const latestAnswersRef = useRef({});
  const activeExamRecordRef = useRef(null);
  const downloadedQuestionsRef = useRef([]);

  // Admin
  const [adminLoginForm, setAdminLoginForm] = useState({ username: '', password: '' });
  const [loggedInAdmin, setLoggedInAdmin] = useState(null);
  const [editingEventId, setEditingEventId] = useState(null);
  const [eventForm, setEventForm] = useState({
    name: '',
    startDate: getTodayISO(),
    endDate: getOffsetDateISO(7),
    registrationDeadline: getOffsetDateISO(5),
    status: 'Active',
    infographicUrl: '',
    description: '',
    durationMinutes: 60,
    maxPerSession: 20,
  });
  const [adminParticipantSearch, setAdminParticipantSearch] = useState('');
  const [adminParticipantFilter, setAdminParticipantFilter] = useState('ALL');
  const [adminParticipantEventFilter, setAdminParticipantEventFilter] = useState('ALL');
  const [adminParticipantPage, setAdminParticipantPage] = useState(1);
  const [editingParticipant, setEditingParticipant] = useState(null);

  const [scheduleConfig, setScheduleConfig] = useState({
    eventId: INITIAL_EVENTS[0].id,
    startDate: getTodayISO(),
    sessionsPerDay: 2,
    startTime: '08:00',
    durationMinutes: 60,
    breakMinutes: 30,
    capacityPerSession: 20,
  });
  const [adminSchedulePage, setAdminSchedulePage] = useState(1);
  const [editingScheduleParticipant, setEditingScheduleParticipant] = useState(null);
  const [isGeneratingSchedule, setIsGeneratingSchedule] = useState(false);

  const [reportEventFilter, setReportEventFilter] = useState('ALL');
  const [adminReportPage, setAdminReportPage] = useState(1);

  const [editingUserId, setEditingUserId] = useState(null);
  const [userForm, setUserForm] = useState({
    name: '',
    role: 'mentor',
    username: '',
    password: '',
    active: true,
  });
  const [showUserPassword, setShowUserPassword] = useState(false);
  const [adminUserSearch, setAdminUserSearch] = useState('');
  const [adminUserRoleFilter, setAdminUserRoleFilter] = useState('ALL');
  const [adminUserStatusFilter, setAdminUserStatusFilter] = useState('ALL');

  const [deleteConfirmTarget, setDeleteConfirmTarget] = useState(null);
  const [printPreviewData, setPrintPreviewData] = useState(null);
  const ADMIN_PAGE_SIZE = 6;

  // =========================================================================
  // OPERASI FIRESTORE (HEMAT KUOTA: getDoc/getDocs & Targeted Query)
  // =========================================================================
  const saveToFirestore = useCallback(
    async (colName, docId, payload, { silent = false } = {}) => {
      try {
        await withTimeout(setDoc(doc(db, colName, docId), payload, { merge: true }));
        setFirestoreErrors((prev) => {
          if (!prev[colName]) return prev;
          const next = { ...prev };
          delete next[colName];
          return next;
        });
        setFirestoreStatus((prev) => (prev === 'local' ? 'connected' : prev));
        return { ok: true };
      } catch (err) {
        const code = err?.code || 'unknown-error';
        console.error(`[Firestore Write:${colName}/${docId}]`, code, err?.message);
        setFirestoreErrors((prev) => ({ ...prev, [colName]: code }));
        if (!silent) {
          notify(`Gagal menyimpan ke Firestore (${code}). Periksa Firestore Rules & internet!`, 'error');
        }
        return { ok: false, error: code };
      }
    },
    [notify]
  );

  const deleteFromFirestore = useCallback(
    async (colName, docId, { silent = false } = {}) => {
      try {
        await withTimeout(deleteDoc(doc(db, colName, docId)));
        return { ok: true };
      } catch (err) {
        const code = err?.code || 'unknown-error';
        console.error(`[Firestore Delete:${colName}/${docId}]`, code, err?.message);
        setFirestoreErrors((prev) => ({ ...prev, [colName]: code }));
        if (!silent) notify(`Gagal menghapus dari Firestore (${code}).`, 'error');
        return { ok: false, error: code };
      }
    },
    [notify]
  );

  const fetchDocsByUsername = useCallback(async (colName, rawUsername) => {
    const clean = String(rawUsername || '').trim();
    if (!clean) return [];
    const lower = clean.toLowerCase();
    const seen = new Map();
    const snap1 = await withTimeout(
      getDocs(query(collection(db, colName), where('username', '==', clean)))
    );
    snap1.docs.forEach((d) => seen.set(d.id, { id: d.id, ...d.data() }));
    if (lower !== clean) {
      const snap2 = await withTimeout(
        getDocs(query(collection(db, colName), where('username', '==', lower)))
      );
      snap2.docs.forEach((d) => seen.set(d.id, { id: d.id, ...d.data() }));
    }
    return [...seen.values()];
  }, []);

  // Muat ringkasan publik (1 read per event aktif — bukan ribuan read participants!)
  const loadPublicSnapshots = useCallback(async (eventList) => {
    const activeList = (eventList || []).filter((ev) => ev.status === 'Active');
    if (!activeList.length) {
      setPublicSnapshots({});
      return;
    }
    const nextMap = {};
    const results = await Promise.allSettled(
      activeList.map((ev) => withTimeout(getDoc(doc(db, 'public_snapshots', ev.id))))
    );
    results.forEach((res, idx) => {
      const ev = activeList[idx];
      if (res.status === 'fulfilled' && res.value.exists()) {
        nextMap[ev.id] = res.value.data();
      }
    });
    setPublicSnapshots(nextMap);
  }, []);

  // Muat data publik awal: hanya `events` + `public_snapshots` (0 global participants/questions/users!)
  const loadPublicData = useCallback(
    async ({ showToast = false } = {}) => {
      setIsLoadingPublic(true);
      setFirestoreStatus((prev) => (prev === 'connected' ? 'connected' : 'connecting'));
      try {
        const snap = await withTimeout(getDocs(collection(db, 'events')));
        const docs = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        loadedColsRef.current.events = true;
        setEvents(docs);
        setFirestoreErrors({});
        setFirestoreStatus('connected');
        await loadPublicSnapshots(docs);
        if (showToast) notify('Informasi event, jadwal & peringkat berhasil diperbarui.', 'success');
        return { ok: true, events: docs };
      } catch (err) {
        const code = err?.code || 'unknown-error';
        console.error('[Firestore Load Public]', code, err?.message);
        setFirestoreErrors({ events: code });
        setFirestoreStatus('local');
        if (showToast) {
          notify(`Gagal memuat data dari Firestore (${code}). Menampilkan mode simulasi lokal.`, 'error');
        }
        return { ok: false, error: code };
      } finally {
        setIsLoadingPublic(false);
      }
    },
    [loadPublicSnapshots, notify]
  );

  // Muat data Admin (1x getDocs saat login / klik Refresh)
  const loadAdminData = useCallback(
    async ({ showToast = false } = {}) => {
      setIsLoadingAdmin(true);
      try {
        const [evSnap, pSnap, uSnap] = await Promise.all([
          withTimeout(getDocs(collection(db, 'events'))),
          withTimeout(getDocs(collection(db, 'participants'))),
          withTimeout(getDocs(collection(db, 'users'))),
        ]);
        const evDocs = evSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
        const pDocs = pSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
        const uDocs = uSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
        loadedColsRef.current.events = true;
        loadedColsRef.current.participants = true;
        loadedColsRef.current.users = true;
        setEvents(evDocs);
        setParticipants(pDocs);
        setUsers(uDocs);
        setFirestoreStatus('connected');
        setFirestoreErrors({});
        await loadPublicSnapshots(evDocs);
        if (showToast) notify('Data Admin berhasil dimuat ulang dari Firestore.', 'success');
        return { ok: true };
      } catch (err) {
        const code = err?.code || 'unknown-error';
        setFirestoreErrors((prev) => ({ ...prev, admin: code }));
        notify(`Gagal memuat data Admin (${code}).`, 'error');
        return { ok: false, error: code };
      } finally {
        setIsLoadingAdmin(false);
      }
    },
    [loadPublicSnapshots, notify]
  );

  // Muat metadata paket soal untuk 1 event terpilih di Mentor (hanya 1 read)
  const fetchPacketMetaForEvent = useCallback(async (eventId) => {
    if (!eventId) return;
    try {
      const snap = await withTimeout(getDoc(doc(db, 'event_packets', eventId)));
      if (snap.exists()) {
        const data = snap.data();
        setPacketMetaMap((prev) => ({
          ...prev,
          [eventId]: {
            updatedAt: data.updatedAt || null,
            questionCount: Number(data.questionCount ?? data.questions?.length ?? 0),
            sizeBytes: getUtf8ByteSize(data),
          },
        }));
      } else {
        setPacketMetaMap((prev) => ({ ...prev, [eventId]: null }));
      }
    } catch {
      // ignore meta read error silently
    }
  }, []);

  // Muat data Mentor (1x getDocs saat login / klik Refresh)
  const loadMentorData = useCallback(
    async ({ showToast = false } = {}) => {
      setIsLoadingMentor(true);
      try {
        const [evSnap, qSnap] = await Promise.all([
          withTimeout(getDocs(collection(db, 'events'))),
          withTimeout(getDocs(collection(db, 'questions'))),
        ]);
        const evDocs = evSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
        const qDocs = qSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
        loadedColsRef.current.events = true;
        loadedColsRef.current.questions = true;
        setEvents(evDocs);
        setQuestions(qDocs);
        setFirestoreStatus('connected');
        setFirestoreErrors({});
        const targetEvId = evDocs.some((e) => e.id === manageEventId)
          ? manageEventId
          : evDocs[0]?.id;
        if (targetEvId) await fetchPacketMetaForEvent(targetEvId);
        if (showToast) notify('Bank soal & event Mentor berhasil dimuat ulang.', 'success');
        return { ok: true };
      } catch (err) {
        const code = err?.code || 'unknown-error';
        setFirestoreErrors((prev) => ({ ...prev, mentor: code }));
        notify(`Gagal memuat Bank Soal Mentor (${code}).`, 'error');
        return { ok: false, error: code };
      } finally {
        setIsLoadingMentor(false);
      }
    },
    [manageEventId, fetchPacketMetaForEvent, notify]
  );

  // Muat ulang data peserta yang sedang login saja (1-2 read)
  const refreshMyParticipantRecords = useCallback(
    async (username, { showToast = false } = {}) => {
      if (!username) return;
      if (firestoreStatus === 'local') {
        const uLower = String(username).trim().toLowerCase();
        setMyParticipantRecords(
          participants.filter((p) => String(p.username || '').trim().toLowerCase() === uLower)
        );
        return;
      }
      try {
        const recs = await fetchDocsByUsername('participants', username);
        setMyParticipantRecords(recs);
        if (showToast) notify('Status & jadwal terbaru berhasil dimuat.', 'success');
      } catch (err) {
        if (showToast) notify(`Gagal menyegarkan status (${err?.code || 'error'}).`, 'error');
      }
    },
    [firestoreStatus, participants, fetchDocsByUsername, notify]
  );

  // Initial load saat aplikasi pertama dibuka (Hemat kuota: hanya events & snapshots!)
  useEffect(() => {
    let active = true;
    (async () => {
      const res = await loadPublicData({ showToast: false });
      if (!active) return;
      // Pulihkan sesi tab peserta jika sebelumnya sudah login (1 read saja)
      const savedSession = readParticipantSession();
      if (savedSession && res.ok) {
        try {
          const recs = await fetchDocsByUsername('participants', savedSession.username);
          const match = recs.find((r) => r.id === savedSession.id && r.active !== false);
          if (active && match) {
            setMyParticipantRecords(recs);
            setLoggedInParticipantId(match.id);
          }
        } catch {
          // ignore silent session restore failure
        }
      }
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Bersihkan timer debounce pengaturan Mentor saat unmount
  useEffect(() => {
    return () => {
      Object.values(settingsDebounceTimersRef.current).forEach((t) => clearTimeout(t));
    };
  }, []);

  // Sinkronisasi metadata paket soal saat Mentor mengganti event yang dikelola
  useEffect(() => {
    if (loggedInMentor && manageEventId && firestoreStatus === 'connected') {
      if (!Object.prototype.hasOwnProperty.call(packetMetaMap, manageEventId)) {
        fetchPacketMetaForEvent(manageEventId);
      }
    }
  }, [loggedInMentor, manageEventId, firestoreStatus, packetMetaMap, fetchPacketMetaForEvent]);

  // Update jam lokal tiap 15 detik untuk pengecekan jendela jadwal di dashboard
  useEffect(() => {
    const t = setInterval(() => setNowTick(new Date()), 15000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    document.title = 'Tes-Q — Digital Assessment Platform';
  }, []);

  // Isi Data Demo (khusus saat Admin mengklik tombol manual & Firestore masih kosong/Mode Uji)
  const handleSeedDemoToFirestore = async () => {
    setIsSeedingDemo(true);
    try {
      const batch = writeBatch(db);
      INITIAL_EVENTS.forEach((ev) => batch.set(doc(db, 'events', ev.id), ev));
      INITIAL_USERS.forEach((u) => batch.set(doc(db, 'users', u.id), u));
      INITIAL_QUESTIONS.forEach((q) => batch.set(doc(db, 'questions', q.id), q));
      INITIAL_PARTICIPANTS.forEach((p) => batch.set(doc(db, 'participants', p.id), p));
      // Sekalian bangun paket soal & ringkasan publik demo
      INITIAL_EVENTS.forEach((ev) => {
        const qs = (ev.settings?.selectedQuestionIds || [])
          .map((id) => INITIAL_QUESTIONS.find((q) => q.id === id))
          .filter(Boolean);
        batch.set(doc(db, 'event_packets', ev.id), {
          eventId: ev.id,
          eventName: ev.name,
          settings: ev.settings,
          questionCount: qs.length,
          questions: qs,
          updatedAt: new Date().toISOString(),
          updatedBy: 'demo-seed',
        });
        batch.set(
          doc(db, 'public_snapshots', ev.id),
          buildPublicSnapshotPayload(ev, INITIAL_PARTICIPANTS)
        );
      });
      await withTimeout(batch.commit());
      setFirestoreErrors({});
      setFirestoreStatus('connected');
      await loadAdminData({ showToast: false });
      notify('Data demo + paket soal + snapshot publik berhasil dikirim ke Firestore!', 'success');
    } catch (err) {
      const code = err?.code || 'unknown-error';
      setFirestoreErrors((prev) => ({ ...prev, batch: code }));
      notify(
        `Gagal mengirim data demo (${code}). Catatan: Rules ketat menolak akun demo yang sudah approved:true.`,
        'error'
      );
    } finally {
      setIsSeedingDemo(false);
    }
  };

  // =========================================================================
  // DERIVED DATA
  // =========================================================================
  const todayISO = toLocalISODate(nowTick);
  const eventMap = useMemo(() => {
    const m = {};
    events.forEach((ev) => {
      m[ev.id] = ev;
    });
    return m;
  }, [events]);

  const questionIdSet = useMemo(() => new Set(questions.map((q) => q.id)), [questions]);

  const countValidSelectedQuestions = (ev) => {
    const ids = ev?.settings?.selectedQuestionIds || [];
    if (loadedColsRef.current.questions) {
      return ids.filter((id) => questionIdSet.has(id)).length;
    }
    return ids.length;
  };

  const activeEvents = useMemo(() => events.filter((ev) => ev.status === 'Active'), [events]);
  const activeEventIds = useMemo(() => new Set(activeEvents.map((ev) => ev.id)), [activeEvents]);

  useEffect(() => {
    if (!events.length) return;
    if (!events.some((ev) => ev.id === manageEventId)) setManageEventId(events[0].id);
    if (!events.some((ev) => ev.id === scheduleConfig.eventId)) {
      setScheduleConfig((prev) => ({ ...prev, eventId: events[0].id }));
    }
  }, [events, manageEventId, scheduleConfig.eventId]);

  useEffect(() => {
    if (activeEvents.length && !activeEvents.some((ev) => ev.id === regForm.eventId)) {
      setRegForm((prev) => ({ ...prev, eventId: activeEvents[0].id }));
    }
  }, [activeEvents, regForm.eventId]);

  useEffect(() => {
    if (infoEventFilter !== 'ALL' && !activeEventIds.has(infoEventFilter)) setInfoEventFilter('ALL');
    if (infoRankEventFilter !== 'ALL' && !activeEventIds.has(infoRankEventFilter)) setInfoRankEventFilter('ALL');
  }, [activeEventIds, infoEventFilter, infoRankEventFilter]);

  const loggedInParticipant = useMemo(
    () => myParticipantRecords.find((p) => p.id === loggedInParticipantId) || null,
    [myParticipantRecords, loggedInParticipantId]
  );

  const myRegisteredEventIds = useMemo(
    () => new Set(myParticipantRecords.map((r) => r.eventId)),
    [myParticipantRecords]
  );

  const activeExamRecord = useMemo(
    () => myParticipantRecords.find((p) => p.id === examParticipantId) || null,
    [myParticipantRecords, examParticipantId]
  );

  useEffect(() => {
    activeExamRecordRef.current = activeExamRecord;
  }, [activeExamRecord]);

  useEffect(() => {
    downloadedQuestionsRef.current = downloadedQuestions;
  }, [downloadedQuestions]);

  // Bersihkan cache lokal yang sudah usang bila server sudah mengonfirmasi submitted: true
  useEffect(() => {
    if (!myParticipantRecords.length) return;
    let cleaned = false;
    myParticipantRecords.forEach((rec) => {
      if (rec.submitted) {
        const c = readExamCache(rec.id);
        if (c) {
          clearExamCache(rec.id);
          cleaned = true;
        }
      }
    });
    if (cleaned) setExamCacheVersion((v) => v + 1);
  }, [myParticipantRecords]);

  // Status cache lokal per record peserta (untuk tombol Lanjutkan / Kirim Ulang di Dashboard)
  const localCacheByRecordId = useMemo(() => {
    const map = {};
    myParticipantRecords.forEach((rec) => {
      const c = readExamCache(rec.id);
      if (c) map[rec.id] = c;
    });
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [myParticipantRecords, examCacheVersion]);

  const managedEvent = useMemo(
    () => events.find((ev) => ev.id === manageEventId) || events[0] || null,
    [events, manageEventId]
  );

  const managedSelectedCount = useMemo(
    () =>
      (managedEvent?.settings?.selectedQuestionIds || []).filter((id) => questionIdSet.has(id))
        .length,
    [managedEvent, questionIdSet]
  );

  const managedDisplayLimit = Math.max(
    0,
    Math.floor(Number(managedEvent?.settings?.displayQuestionCount || 0))
  );

  const managedEffectiveCount = getEffectiveQuestionCount(
    managedSelectedCount,
    managedEvent?.settings
  );

  const managedSelectedIdSet = useMemo(
    () => new Set(managedEvent?.settings?.selectedQuestionIds || []),
    [managedEvent]
  );

  const managedPacketMeta = managedEvent ? packetMetaMap[managedEvent.id] : undefined;
  const isManagedPacketDirty = Boolean(managedEvent && packetDirtyMap[managedEvent.id]);

  // Saran otomatis (autocomplete) Mata Pelajaran & Topik
  const mentorSubjectSuggestions = useMemo(() => {
    const map = new Map();
    DEFAULT_SUBJECT_SUGGESTIONS.forEach((s) => map.set(s.toLowerCase(), s));
    questions.forEach((q) => {
      const s = getNormalizedSubject(q);
      if (!map.has(s.toLowerCase())) map.set(s.toLowerCase(), s);
    });
    return [...map.values()].sort((a, b) => a.localeCompare(b, 'id', { sensitivity: 'base' }));
  }, [questions]);

  const mentorTopicSuggestions = useMemo(() => {
    const curSubj = String(qForm.subject || '').trim().toLowerCase();
    const map = new Map();
    questions.forEach((q) => {
      if (curSubj && getNormalizedSubject(q).toLowerCase() !== curSubj) return;
      const t = getNormalizedTopic(q);
      if (t && !map.has(t.toLowerCase())) map.set(t.toLowerCase(), t);
    });
    return [...map.values()].sort((a, b) => a.localeCompare(b, 'id', { sensitivity: 'base' }));
  }, [questions, qForm.subject]);

  const mentorSubjectOptions = useMemo(() => {
    const counts = new Map();
    questions.forEach((q) => {
      const s = getNormalizedSubject(q);
      counts.set(s, (counts.get(s) || 0) + 1);
    });
    return [...counts.entries()]
      .map(([value, count]) => ({ value, count }))
      .sort((a, b) => a.value.localeCompare(b.value, 'id', { sensitivity: 'base' }));
  }, [questions]);

  const mentorTopicOptions = useMemo(() => {
    const counts = new Map();
    questions.forEach((q) => {
      if (qFilterSubject !== 'ALL' && getNormalizedSubject(q) !== qFilterSubject) return;
      const raw = getNormalizedTopic(q);
      const key = raw || NO_TOPIC_KEY;
      counts.set(key, (counts.get(key) || 0) + 1);
    });
    return [...counts.entries()]
      .map(([value, count]) => ({
        value,
        label: value === NO_TOPIC_KEY ? '(Tanpa Topik)' : value,
        count,
      }))
      .sort((a, b) => {
        if (a.value === NO_TOPIC_KEY) return 1;
        if (b.value === NO_TOPIC_KEY) return -1;
        return a.label.localeCompare(b.label, 'id', { sensitivity: 'base' });
      });
  }, [questions, qFilterSubject]);

  const mentorTypeCounts = useMemo(() => {
    const counts = { PG: 0, PG_MULTI: 0, BS: 0 };
    questions.forEach((q) => {
      const t = q.type || 'PG';
      counts[t] = (counts[t] || 0) + 1;
    });
    return counts;
  }, [questions]);

  const mentorSelectedBreakdown = useMemo(() => {
    const counts = new Map();
    questions.forEach((q) => {
      if (!managedSelectedIdSet.has(q.id)) return;
      const s = getNormalizedSubject(q);
      counts.set(s, (counts.get(s) || 0) + 1);
    });
    return [...counts.entries()]
      .map(([subject, count]) => ({ subject, count }))
      .sort((a, b) => a.subject.localeCompare(b.subject, 'id', { sensitivity: 'base' }));
  }, [questions, managedSelectedIdSet]);

  useEffect(() => {
    if (qFilterSubject !== 'ALL' && !mentorSubjectOptions.some((o) => o.value === qFilterSubject)) {
      setQFilterSubject('ALL');
    }
  }, [qFilterSubject, mentorSubjectOptions]);

  useEffect(() => {
    if (qFilterTopic !== 'ALL' && !mentorTopicOptions.some((o) => o.value === qFilterTopic)) {
      setQFilterTopic('ALL');
    }
  }, [qFilterTopic, mentorTopicOptions]);

  const filteredMentorQuestions = useMemo(() => {
    const kw = qSearch.trim().toLowerCase();
    return questions.filter((q) => {
      const subj = getNormalizedSubject(q);
      const topic = getNormalizedTopic(q);
      const topicKey = topic || NO_TOPIC_KEY;
      const qType = q.type || 'PG';
      const isSelected = managedSelectedIdSet.has(q.id);

      if (qFilterSubject !== 'ALL' && subj !== qFilterSubject) return false;
      if (qFilterTopic !== 'ALL' && topicKey !== qFilterTopic) return false;
      if (qFilterType !== 'ALL' && qType !== qFilterType) return false;
      if (qFilterSelected === 'SELECTED' && !isSelected) return false;
      if (qFilterSelected === 'UNSELECTED' && isSelected) return false;

      if (kw) {
        const parts = getQuestionParts(q);
        const hay = `${q.id || ''} ${subj} ${topic} ${q.competency || ''} ${
          q.stimulusTitle || ''
        } ${parts.stimulus} ${parts.question}`.toLowerCase();
        if (!hay.includes(kw)) return false;
      }
      return true;
    });
  }, [
    questions,
    qSearch,
    qFilterSubject,
    qFilterTopic,
    qFilterType,
    qFilterSelected,
    managedSelectedIdSet,
  ]);

  const hasActiveMentorFilter = Boolean(
    qSearch.trim() ||
      qFilterSubject !== 'ALL' ||
      qFilterTopic !== 'ALL' ||
      qFilterType !== 'ALL' ||
      qFilterSelected !== 'ALL'
  );

  const mentorFilterSelectionStats = useMemo(() => {
    let selected = 0;
    filteredMentorQuestions.forEach((q) => {
      if (managedSelectedIdSet.has(q.id)) selected += 1;
    });
    return {
      selected,
      unselected: filteredMentorQuestions.length - selected,
    };
  }, [filteredMentorQuestions, managedSelectedIdSet]);

  const groupedMentorQuestions = useMemo(() => {
    if (qGroupBy === 'none') return [];
    const map = new Map();
    filteredMentorQuestions.forEach((q) => {
      let key = '';
      let label = '';
      let subLabel = '';
      if (qGroupBy === 'type') {
        const t = q.type || 'PG';
        key = `TYPE::${t}`;
        label = QUESTION_TYPE_LABELS[t] || t;
      } else if (qGroupBy === 'subject_topic') {
        const subj = getNormalizedSubject(q);
        const topic = getNormalizedTopic(q) || '(Tanpa Topik)';
        key = `ST::${subj}::${topic}`;
        label = subj;
        subLabel = topic;
      } else {
        const subj = getNormalizedSubject(q);
        key = `SUBJ::${subj}`;
        label = subj;
      }
      if (!map.has(key)) {
        map.set(key, { key, label, subLabel, items: [], selectedCount: 0 });
      }
      const grp = map.get(key);
      grp.items.push(q);
      if (managedSelectedIdSet.has(q.id)) grp.selectedCount += 1;
    });
    return [...map.values()].sort((a, b) => {
      const cmp = a.label.localeCompare(b.label, 'id', { sensitivity: 'base' });
      if (cmp !== 0) return cmp;
      if (a.subLabel === '(Tanpa Topik)') return 1;
      if (b.subLabel === '(Tanpa Topik)') return -1;
      return a.subLabel.localeCompare(b.subLabel, 'id', { sensitivity: 'base' });
    });
  }, [filteredMentorQuestions, qGroupBy, managedSelectedIdSet]);

  const mentorQuestionTotalPages = Math.max(
    1,
    Math.ceil(filteredMentorQuestions.length / qPageSize)
  );
  const pagedMentorQuestions = useMemo(() => {
    const safePage = Math.min(qPage, mentorQuestionTotalPages);
    return filteredMentorQuestions.slice((safePage - 1) * qPageSize, safePage * qPageSize);
  }, [filteredMentorQuestions, qPage, mentorQuestionTotalPages, qPageSize]);

  const selectedRegEvent = eventMap[regForm.eventId] || null;

  const buildRankedRows = (list) => {
    const completed = list.filter((p) => p.submitted && p.active !== false);
    const grouped = {};
    completed.forEach((p) => {
      if (!grouped[p.eventId]) grouped[p.eventId] = [];
      grouped[p.eventId].push(p);
    });
    const out = [];
    Object.values(grouped).forEach((arr) => {
      [...arr]
        .sort((a, b) =>
          (b.score ?? 0) !== (a.score ?? 0)
            ? (b.score ?? 0) - (a.score ?? 0)
            : String(a.submittedAt || '').localeCompare(String(b.submittedAt || ''))
        )
        .forEach((item, idx) => out.push({ ...item, rank: idx + 1 }));
    });
    return out.sort((a, b) =>
      a.eventId !== b.eventId ? a.eventId.localeCompare(b.eventId) : a.rank - b.rank
    );
  };

  // Sumber data Portal Informasi: dari `public_snapshots` (1 read/event), atau fallback lokal saat offline
  const allPublicSchedules = useMemo(() => {
    if (firestoreStatus === 'local') {
      return participants
        .filter((p) => activeEventIds.has(p.eventId) && p.active !== false && p.approved && p.schedule)
        .map((p) => ({
          id: p.id,
          eventId: p.eventId,
          name: p.name,
          school: p.school,
          date: p.schedule?.date || '',
          session: p.schedule?.session || '-',
          timeRange: p.schedule?.timeRange || '-',
        }));
    }
    const rows = [];
    activeEvents.forEach((ev) => {
      const snap = publicSnapshots[ev.id];
      if (snap && Array.isArray(snap.schedules)) {
        snap.schedules.forEach((s) => rows.push({ ...s, eventId: ev.id }));
      }
    });
    return rows;
  }, [firestoreStatus, participants, activeEventIds, activeEvents, publicSnapshots]);

  const allPublicRankings = useMemo(() => {
    if (firestoreStatus === 'local') {
      return buildRankedRows(participants.filter((p) => activeEventIds.has(p.eventId)));
    }
    const rows = [];
    activeEvents.forEach((ev) => {
      const snap = publicSnapshots[ev.id];
      if (snap && Array.isArray(snap.rankings)) {
        snap.rankings.forEach((r) => rows.push({ ...r, eventId: ev.id }));
      }
    });
    return rows;
  }, [firestoreStatus, participants, activeEventIds, activeEvents, publicSnapshots]);

  const filteredInfoSchedules = useMemo(() => {
    const q = infoScheduleSearch.trim().toLowerCase();
    return allPublicSchedules.filter((s) => {
      if (infoEventFilter !== 'ALL' && s.eventId !== infoEventFilter) return false;
      if (q && !`${s.name} ${s.school} ${s.session} ${s.date}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [allPublicSchedules, infoEventFilter, infoScheduleSearch]);

  const infoScheduleTotalPages = Math.max(1, Math.ceil(filteredInfoSchedules.length / INFO_PAGE_SIZE));
  const pagedInfoSchedules = useMemo(() => {
    const p = Math.min(infoSchedulePage, infoScheduleTotalPages);
    return filteredInfoSchedules.slice((p - 1) * INFO_PAGE_SIZE, p * INFO_PAGE_SIZE);
  }, [filteredInfoSchedules, infoSchedulePage, infoScheduleTotalPages]);

  const filteredInfoRanks = useMemo(() => {
    const q = infoRankSearch.trim().toLowerCase();
    return allPublicRankings.filter((r) => {
      if (infoRankEventFilter !== 'ALL' && r.eventId !== infoRankEventFilter) return false;
      if (q && !`${r.name} ${r.school} ${eventMap[r.eventId]?.name || ''}`.toLowerCase().includes(q))
        return false;
      return true;
    });
  }, [allPublicRankings, infoRankEventFilter, infoRankSearch, eventMap]);

  const infoRankTotalPages = Math.max(1, Math.ceil(filteredInfoRanks.length / INFO_PAGE_SIZE));
  const pagedInfoRanks = useMemo(() => {
    const p = Math.min(infoRankPage, infoRankTotalPages);
    return filteredInfoRanks.slice((p - 1) * INFO_PAGE_SIZE, p * INFO_PAGE_SIZE);
  }, [filteredInfoRanks, infoRankPage, infoRankTotalPages]);

  const hasAnyPublishedSnapshot = useMemo(
    () =>
      firestoreStatus === 'local' ||
      activeEvents.some((ev) => Boolean(publicSnapshots[ev.id]?.publishedAt)),
    [firestoreStatus, activeEvents, publicSnapshots]
  );

  // Admin filters
  const filteredAdminParticipants = useMemo(() => {
    const q = adminParticipantSearch.trim().toLowerCase();
    return participants.filter((p) => {
      if (adminParticipantEventFilter !== 'ALL' && p.eventId !== adminParticipantEventFilter)
        return false;
      if (adminParticipantFilter === 'PENDING' && (p.approved || p.active === false)) return false;
      if (adminParticipantFilter === 'APPROVED' && (!p.approved || p.active === false)) return false;
      if (adminParticipantFilter === 'INACTIVE' && p.active !== false) return false;
      if (q && !`${p.name} ${p.school} ${p.username} ${p.email}`.toLowerCase().includes(q))
        return false;
      return true;
    });
  }, [participants, adminParticipantSearch, adminParticipantFilter, adminParticipantEventFilter]);

  const adminParticipantTotalPages = Math.max(
    1,
    Math.ceil(filteredAdminParticipants.length / ADMIN_PAGE_SIZE)
  );
  const pagedAdminParticipants = useMemo(() => {
    const p = Math.min(adminParticipantPage, adminParticipantTotalPages);
    return filteredAdminParticipants.slice((p - 1) * ADMIN_PAGE_SIZE, p * ADMIN_PAGE_SIZE);
  }, [filteredAdminParticipants, adminParticipantPage, adminParticipantTotalPages]);

  const adminScheduleParticipants = useMemo(
    () =>
      participants.filter((p) => p.eventId === scheduleConfig.eventId && (p.schedule || p.submitted)),
    [participants, scheduleConfig.eventId]
  );
  const adminScheduleTotalPages = Math.max(
    1,
    Math.ceil(adminScheduleParticipants.length / ADMIN_PAGE_SIZE)
  );
  const pagedAdminSchedules = useMemo(() => {
    const p = Math.min(adminSchedulePage, adminScheduleTotalPages);
    return adminScheduleParticipants.slice((p - 1) * ADMIN_PAGE_SIZE, p * ADMIN_PAGE_SIZE);
  }, [adminScheduleParticipants, adminSchedulePage, adminScheduleTotalPages]);

  const adminReportRows = useMemo(() => {
    const base = participants.filter(
      (p) => reportEventFilter === 'ALL' || p.eventId === reportEventFilter
    );
    return buildRankedRows(base);
  }, [participants, reportEventFilter]);

  const adminReportStats = useMemo(() => {
    if (!adminReportRows.length) return { count: 0, avg: 0, max: 0, min: 0 };
    const scores = adminReportRows.map((r) => Number(r.score ?? 0));
    return {
      count: scores.length,
      avg: Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10,
      max: Math.max(...scores),
      min: Math.min(...scores),
    };
  }, [adminReportRows]);

  const adminReportTotalPages = Math.max(1, Math.ceil(adminReportRows.length / ADMIN_PAGE_SIZE));
  const pagedAdminReportRows = useMemo(() => {
    const p = Math.min(adminReportPage, adminReportTotalPages);
    return adminReportRows.slice((p - 1) * ADMIN_PAGE_SIZE, p * ADMIN_PAGE_SIZE);
  }, [adminReportRows, adminReportPage, adminReportTotalPages]);

  const isDefaultUserAccount = (u) =>
    Boolean(u && (u.isDefault === true || u.id === 'U-ADMIN' || u.id === 'U-MENTOR'));

  const activeAdminCount = useMemo(
    () => users.filter((u) => u.role === 'admin' && u.active !== false).length,
    [users]
  );

  const filteredAdminUsers = useMemo(() => {
    const q = adminUserSearch.trim().toLowerCase();
    return users.filter((u) => {
      if (adminUserRoleFilter !== 'ALL' && u.role !== adminUserRoleFilter) return false;
      if (adminUserStatusFilter === 'ACTIVE' && u.active === false) return false;
      if (adminUserStatusFilter === 'INACTIVE' && u.active !== false) return false;
      if (q && !`${u.name || ''} ${u.username || ''} ${u.role || ''}`.toLowerCase().includes(q))
        return false;
      return true;
    });
  }, [users, adminUserSearch, adminUserRoleFilter, adminUserStatusFilter]);

  const answeredQuestionCount = useMemo(
    () =>
      downloadedQuestions.filter((q) => {
        const a = answers[q.id];
        return Array.isArray(a) && a.some((v) => v !== null && v !== undefined);
      }).length,
    [downloadedQuestions, answers]
  );

  // =========================================================================
  // AUTO-SAVE HIBRIDA (LOCALSTORAGE INSTAN + DEBOUNCE FIRESTORE TIAP 40 DETIK)
  // =========================================================================
  const syncAnswersToServer = useCallback(async () => {
    const rec = activeExamRecordRef.current;
    if (!rec || isSubmittingRef.current || isSyncingRef.current) return;
    if (answerVersionRef.current === syncedVersionRef.current) return;
    if (firestoreStatus === 'local') return;

    const targetVersion = answerVersionRef.current;
    const snapshotAnswers = latestAnswersRef.current;
    isSyncingRef.current = true;
    setSyncStatus('syncing');

    const res = await saveToFirestore(
      'participants',
      rec.id,
      { answers: snapshotAnswers },
      { silent: true }
    );
    isSyncingRef.current = false;

    if (res.ok) {
      syncedVersionRef.current = Math.max(syncedVersionRef.current, targetVersion);
      const stillDirty = answerVersionRef.current > syncedVersionRef.current;
      const nowIso = new Date().toISOString();
      setLastSyncedAt(nowIso);
      setSyncStatus(stillDirty ? 'local' : 'synced');

      const existingCache = readExamCache(rec.id);
      if (existingCache) {
        writeExamCache(rec.id, {
          ...existingCache,
          answers: snapshotAnswers,
          dirty: stillDirty,
          lastSyncedAt: nowIso,
        });
      }
      setMyParticipantRecords((prev) =>
        prev.map((p) => (p.id === rec.id ? { ...p, answers: snapshotAnswers } : p))
      );
    } else {
      setSyncStatus('offline');
    }
  }, [firestoreStatus, saveToFirestore]);

  useEffect(() => {
    if (!examParticipantId || pendingSubmitError || isTimeExpiredLock) return;
    const interval = setInterval(() => {
      syncAnswersToServer();
    }, AUTO_SAVE_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [examParticipantId, pendingSubmitError, isTimeExpiredLock, syncAnswersToServer]);

  // Saat browser kembali online di tengah ujian, dorong auto-save jawaban tertunda
  useEffect(() => {
    if (isBrowserOnline && examParticipantId && !pendingSubmitError && !isTimeExpiredLock) {
      syncAnswersToServer();
    }
  }, [isBrowserOnline, examParticipantId, pendingSubmitError, isTimeExpiredLock, syncAnswersToServer]);

  // =========================================================================
  // PENGUMPULAN JAWABAN AMAN (HAPUS CACHE HANYA SETELAH SERVER KONFIRMASI!)
  // =========================================================================
  const handleFinalizeExam = useCallback(
    async (isAuto = false) => {
      const rec = activeExamRecordRef.current;
      if (!rec || isSubmittingRef.current) return;

      timerArmedRef.current = false;
      isSubmittingRef.current = true;
      setIsSubmittingExam(true);
      setConfirmSubmitModal(false);
      if (isAuto) setIsTimeExpiredLock(true);

      const currentQuestions = downloadedQuestionsRef.current;
      const finalAnswers = latestAnswersRef.current || {};
      const existingCache = readExamCache(rec.id);
      const score =
        existingCache?.pendingSubmit && typeof existingCache.finalScore === 'number'
          ? existingCache.finalScore
          : calculateExamScore(currentQuestions, finalAnswers);
      const submittedAt = existingCache?.submittedAt || new Date().toISOString();

      // Simpan status pendingSubmit ke localStorage TERLEBIH DAHULU sebelum kirim!
      const pendingCache = {
        ...(existingCache || {
          version: 1,
          participantId: rec.id,
          eventId: rec.eventId,
          eventName: eventMap[rec.eventId]?.name || rec.eventId,
          durationMinutes: examDurationMinutes,
          startedAt: examStartedAtMs ? new Date(examStartedAtMs).toISOString() : new Date().toISOString(),
          questions: currentQuestions,
        }),
        answers: finalAnswers,
        pendingSubmit: true,
        finalScore: score,
        submittedAt,
        dirty: true,
        updatedAt: new Date().toISOString(),
      };
      writeExamCache(rec.id, pendingCache);
      setExamCacheVersion((v) => v + 1);

      const payload = {
        answers: finalAnswers,
        submitted: true,
        score,
        submittedAt,
      };

      // Mode Simulasi Lokal (tanpa koneksi Firestore)
      if (firestoreStatus === 'local') {
        const updatedLocal = { ...rec, ...payload };
        setParticipants((prev) => prev.map((p) => (p.id === rec.id ? updatedLocal : p)));
        setMyParticipantRecords((prev) => prev.map((p) => (p.id === rec.id ? updatedLocal : p)));
        clearExamCache(rec.id);
        setExamCacheVersion((v) => v + 1);
        setExamParticipantId(null);
        setDownloadedQuestions([]);
        setAnswers({});
        setExamStartedAtMs(null);
        setTimeLeftSeconds(0);
        setPendingSubmitError(null);
        setIsTimeExpiredLock(false);
        isSubmittingRef.current = false;
        setIsSubmittingExam(false);
        notify('Ujian selesai (Mode Simulasi Lokal). Cache lokal dibersihkan.', 'success');
        return;
      }

      const res = await saveToFirestore('participants', rec.id, payload, { silent: true });
      isSubmittingRef.current = false;
      setIsSubmittingExam(false);

      if (!res.ok) {
        // GAGAL KIRIM: JANGAN HAPUS localStorage & JANGAN TUTUP RUANG UJIAN!
        setSyncStatus('offline');
        setPendingSubmitError({
          score,
          submittedAt,
          error: res.error || 'network-error',
        });
        notify(
          `Jawaban belum diterima server (${res.error}). Cache soal & jawaban tetap AMAN di perangkat ini — klik "Coba Kirim Ulang".`,
          'error'
        );
        return;
      }

      // BERHASIL DITERIMA SERVER: BARU hapus cache lokal!
      clearExamCache(rec.id);
      setExamCacheVersion((v) => v + 1);
      const updated = { ...rec, ...payload };
      setMyParticipantRecords((prev) => prev.map((p) => (p.id === rec.id ? updated : p)));
      setParticipants((prev) => prev.map((p) => (p.id === rec.id ? updated : p)));
      setExamParticipantId(null);
      setDownloadedQuestions([]);
      setAnswers({});
      setExamStartedAtMs(null);
      setTimeLeftSeconds(0);
      setPendingSubmitError(null);
      setIsTimeExpiredLock(false);
      notify(
        isAuto
          ? 'Waktu habis! Jawaban berhasil dikirim & diterima server. Cache lokal telah dibersihkan.'
          : 'Ujian selesai! Jawaban berhasil diterima server & cache lokal telah dibersihkan.',
        'success'
      );
    },
    [eventMap, examDurationMinutes, examStartedAtMs, firestoreStatus, saveToFirestore, notify]
  );

  // Kirim ulang jawaban tertunda langsung dari Dashboard Peserta (setelah reload/tutup tab)
  const handleRetryPendingSubmitFromDashboard = async (rec, cache) => {
    if (!rec || !cache) return;
    setIsRetryingDashboardId(rec.id);
    const score =
      typeof cache.finalScore === 'number'
        ? cache.finalScore
        : calculateExamScore(cache.questions || [], cache.answers || {});
    const submittedAt = cache.submittedAt || new Date().toISOString();
    const payload = {
      answers: cache.answers || {},
      submitted: true,
      score,
      submittedAt,
    };
    const res = await saveToFirestore('participants', rec.id, payload, { silent: true });
    setIsRetryingDashboardId(null);

    if (!res.ok) {
      return notify(
        `Masih gagal mengirim jawaban (${res.error}). Data tetap aman di browser — pastikan internet stabil lalu coba lagi.`,
        'error'
      );
    }
    clearExamCache(rec.id);
    setExamCacheVersion((v) => v + 1);
    const updated = { ...rec, ...payload };
    setMyParticipantRecords((prev) => prev.map((p) => (p.id === rec.id ? updated : p)));
    setParticipants((prev) => prev.map((p) => (p.id === rec.id ? updated : p)));
    notify('Jawaban tertunda berhasil diterima server! Cache lokal telah dibersihkan.', 'success');
  };

  // Timer berbasis timestamp `endAtMs` (anti-reset & tahan HP tidur/background tab)
  useEffect(() => {
    if (!examParticipantId || !examStartedAtMs || pendingSubmitError || isTimeExpiredLock) return;
    const endAtMs = examStartedAtMs + Math.max(1, Number(examDurationMinutes || 60)) * 60 * 1000;

    const tick = () => {
      const remaining = Math.max(0, Math.ceil((endAtMs - Date.now()) / 1000));
      setTimeLeftSeconds(remaining);
      if (remaining === 0 && timerArmedRef.current && !isSubmittingRef.current) {
        handleFinalizeExam(true);
      }
    };

    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [examParticipantId, examStartedAtMs, examDurationMinutes, pendingSubmitError, isTimeExpiredLock, handleFinalizeExam]);

  const formatTimer = (secs) => {
    const h = Math.floor(secs / 3600);
    const m = Math.floor((secs % 3600) / 60);
    const s = secs % 60;
    return h > 0 ? `${pad2(h)}:${pad2(m)}:${pad2(s)}` : `${pad2(m)}:${pad2(s)}`;
  };

  // =========================================================================
  // HANDLERS: PENDAFTARAN & PESERTA
  // =========================================================================
  const handleRegisterParticipant = async (e) => {
    e.preventDefault();
    const ev = eventMap[regForm.eventId];
    if (!ev || ev.status !== 'Active') return notify('Event tidak aktif.', 'error');
    if (isRegistrationClosed(ev, todayISO)) return notify(`Pendaftaran ${ev.name} sudah ditutup.`, 'error');
    if (!regForm.name.trim() || !regForm.username.trim() || !regForm.password.trim()) {
      return notify('Nama lengkap, username, dan password wajib diisi.', 'error');
    }

    const cleanUsername = regForm.username.trim();
    const unameLower = cleanUsername.toLowerCase();

    setIsRegistering(true);
    try {
      // Cek duplikat username lewat query terarah (1-2 read saja!)
      let existingMatches = [];
      if (firestoreStatus === 'local') {
        existingMatches = participants.filter(
          (p) => String(p.username || '').trim().toLowerCase() === unameLower
        );
      } else {
        existingMatches = await fetchDocsByUsername('participants', cleanUsername);
      }

      if (existingMatches.some((p) => p.eventId === regForm.eventId)) {
        setIsRegistering(false);
        return notify('Username tersebut sudah terdaftar pada event ini.', 'error');
      }

      const newP = {
        id: genId('P'),
        name: regForm.name.trim(),
        gender: regForm.gender,
        level: regForm.level,
        school: regForm.school.trim() || '-',
        email: regForm.email.trim() || '-',
        username: cleanUsername,
        password: regForm.password,
        eventId: regForm.eventId,
        approved: false,
        active: true,
        schedule: null,
        answers: {},
        submitted: false,
        score: 0,
        submittedAt: null,
        startedAt: null,
      };

      if (firestoreStatus === 'local') {
        setParticipants((prev) => [...prev, newP]);
      } else {
        const res = await saveToFirestore('participants', newP.id, newP, { silent: true });
        if (!res.ok) {
          setIsRegistering(false);
          return notify(
            `Pendaftaran GAGAL tersimpan ke Firestore (${res.error}). Pastikan koneksi aktif & Firestore Rules sudah diperbarui!`,
            'error'
          );
        }
      }

      setRegForm({
        name: '',
        gender: 'Laki-laki',
        level: 'SMP',
        school: '',
        email: '',
        username: '',
        password: '',
        eventId: regForm.eventId,
      });
      notify('Pendaftaran berhasil tersimpan ke server! Tunggu persetujuan Admin.', 'success');
    } catch (err) {
      notify(`Gagal memverifikasi username (${err?.code || 'error'}). Coba lagi.`, 'error');
    } finally {
      setIsRegistering(false);
    }
  };

  const handleRegisterOtherEvent = async (ev) => {
    if (!loggedInParticipant) return;
    if (isRegistrationClosed(ev, todayISO)) return notify(`Pendaftaran ${ev.name} sudah ditutup.`, 'error');
    if (myRegisteredEventIds.has(ev.id)) return notify('Anda sudah terdaftar di event ini.', 'info');
    const newP = {
      id: genId('P'),
      name: loggedInParticipant.name,
      gender: loggedInParticipant.gender || 'Laki-laki',
      level: loggedInParticipant.level || 'SMP',
      school: loggedInParticipant.school || '-',
      email: loggedInParticipant.email || '-',
      username: loggedInParticipant.username,
      password: String(loggedInParticipant.password ?? ''),
      eventId: ev.id,
      approved: false,
      active: true,
      schedule: null,
      answers: {},
      submitted: false,
      score: 0,
      submittedAt: null,
      startedAt: null,
    };
    if (firestoreStatus !== 'local') {
      const res = await saveToFirestore('participants', newP.id, newP, { silent: true });
      if (!res.ok) return notify(`Gagal mendaftar ke ${ev.name} (${res.error}).`, 'error');
    } else {
      setParticipants((prev) => [...prev, newP]);
    }
    setMyParticipantRecords((prev) => (prev.some((p) => p.id === newP.id) ? prev : [...prev, newP]));
    notify(`Berhasil mendaftar ke ${ev.name}. Menunggu persetujuan Admin.`, 'success');
  };

  const handleParticipantLogin = async (e) => {
    e.preventDefault();
    const u = participantLoginForm.username.trim();
    const p = participantLoginForm.password;
    if (!u) return;
    setIsLoggingIn(true);
    try {
      let matches = [];
      if (firestoreStatus === 'local') {
        matches = participants.filter(
          (item) =>
            String(item.username || '').trim().toLowerCase() === u.toLowerCase() &&
            String(item.password ?? '') === p
        );
      } else {
        const candidates = await fetchDocsByUsername('participants', u);
        matches = candidates.filter((item) => String(item.password ?? '') === p);
      }

      if (!matches.length) return notify('Username atau password peserta salah.', 'error');
      const activeMatch = matches.find((m) => m.active !== false);
      if (!activeMatch) return notify('Akun peserta Anda sedang dinonaktifkan oleh Admin.', 'error');

      setMyParticipantRecords(matches);
      setLoggedInParticipantId(activeMatch.id);
      saveParticipantSession(activeMatch);
      setParticipantLoginForm({ username: '', password: '' });
      setExamCacheVersion((v) => v + 1);
      notify(`Selamat datang, ${activeMatch.name}!`, 'success');
    } catch (err) {
      notify(`Gagal login ke server (${err?.code || 'error'}). Periksa koneksi internet.`, 'error');
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleParticipantLogout = () => {
    // Jika masih ada auto-save belum terkirim saat keluar paksa, jangan hapus localStorage!
    timerArmedRef.current = false;
    setExamParticipantId(null);
    setDownloadedQuestions([]);
    setAnswers({});
    setExamStartedAtMs(null);
    setTimeLeftSeconds(0);
    setConfirmSubmitModal(false);
    setPendingSubmitError(null);
    setIsTimeExpiredLock(false);
    setLoggedInParticipantId(null);
    setMyParticipantRecords([]);
    saveParticipantSession(null);
    setActiveTab('pengumuman');
    notify('Anda telah keluar dari Mode Peserta. Cache ujian yang belum terkirim tetap aman di perangkat ini.', 'info');
  };

  // Buka modal verifikasi data (atau langsung resume bila cache lokal masih aktif)
  const handleOpenVerifyOrResume = (record) => {
    const existingCache = readExamCache(record.id);
    if (existingCache && !existingCache.pendingSubmit && !record.submitted) {
      handleStartOrResumeExam(record, { resumeFromCache: true });
      return;
    }
    setVerifyAgreed(false);
    setVerifyModalRecord(record);
  };

  // Inti alur offline-first: verifikasi -> unduh 1 dokumen event_packets -> simpan localStorage
  const handleStartOrResumeExam = async (record, { resumeFromCache = false } = {}) => {
    const ev = eventMap[record.eventId];
    if (!ev || ev.status !== 'Active') return notify('Event sedang tidak aktif.', 'error');

    setIsPreparingExam(true);
    try {
      // 1. Cek status live peserta dari Firestore (1 read) bila online
      let liveRecord = record;
      if (firestoreStatus !== 'local') {
        try {
          const liveSnap = await withTimeout(getDoc(doc(db, 'participants', record.id)));
          if (liveSnap.exists()) {
            liveRecord = { id: liveSnap.id, ...liveSnap.data() };
            setMyParticipantRecords((prev) =>
              prev.map((p) => (p.id === liveRecord.id ? liveRecord : p))
            );
          }
        } catch {
          // Jika offline & punya cache lokal, tetap izinkan lanjut dari cache lokal!
          if (!resumeFromCache) {
            return notify(
              'Tidak dapat memverifikasi status ke server. Periksa koneksi internet Anda lalu coba lagi.',
              'error'
            );
          }
        }
      }

      if (liveRecord.active === false) {
        return notify('Akun peserta Anda dinonaktifkan oleh Admin.', 'error');
      }
      if (liveRecord.submitted) {
        clearExamCache(liveRecord.id);
        setExamCacheVersion((v) => v + 1);
        return notify('Anda sudah menyelesaikan dan mengirim ujian ini.', 'info');
      }
      if (!liveRecord.approved) {
        return notify('Akun Anda belum disetujui Admin.', 'error');
      }
      if (getScheduleStatus(liveRecord.schedule, new Date()) !== 'ACTIVE') {
        return notify('Ujian hanya dapat dimulai sesuai jadwal sesi yang ditentukan.', 'error');
      }

      // 2. Cek apakah paket soal & progres sudah tersimpan di localStorage
      const existingCache = readExamCache(liveRecord.id);
      if (existingCache && existingCache.eventId === liveRecord.eventId && existingCache.questions.length > 0) {
        const startMs = existingCache.startedAt
          ? Date.parse(existingCache.startedAt)
          : liveRecord.startedAt
          ? Date.parse(liveRecord.startedAt)
          : Date.now();
        const durMin = Math.max(1, Number(existingCache.durationMinutes || ev.settings?.durationMinutes || 60));
        const restoredAnswers = existingCache.answers || liveRecord.answers || {};

        setDownloadedQuestions(existingCache.questions);
        downloadedQuestionsRef.current = existingCache.questions;
        setAnswers(restoredAnswers);
        latestAnswersRef.current = restoredAnswers;
        answerVersionRef.current = existingCache.dirty ? 1 : 0;
        syncedVersionRef.current = 0;
        setSyncStatus(existingCache.dirty ? 'local' : 'synced');
        setLastSyncedAt(existingCache.lastSyncedAt || null);
        setExamStartedAtMs(startMs);
        setExamDurationMinutes(durMin);
        setPendingSubmitError(
          existingCache.pendingSubmit
            ? {
                score: existingCache.finalScore ?? 0,
                submittedAt: existingCache.submittedAt || new Date().toISOString(),
                error: 'pending-retry',
              }
            : null
        );
        setIsTimeExpiredLock(Boolean(existingCache.pendingSubmit));
        setTimeLeftSeconds(Math.max(0, Math.ceil((startMs + durMin * 60 * 1000 - Date.now()) / 1000)));
        setExamParticipantId(liveRecord.id);
        setVerifyModalRecord(null);
        timerArmedRef.current = !existingCache.pendingSubmit;
        notify(
          existingCache.pendingSubmit
            ? 'Jawaban ujian belum terkirim. Silakan klik "Coba Kirim Ulang Jawaban".'
            : `Melanjutkan ujian dari cache lokal (${existingCache.questions.length} soal).`,
          existingCache.pendingSubmit ? 'error' : 'info'
        );
        return;
      }

      // 3. Unduh paket soal UTUH (prioritas 1 dokumen: event_packets/{eventId}!)
      let sourceQuestions = [];
      let effectiveSettings = ev.settings || {};

      if (firestoreStatus === 'local') {
        sourceQuestions = (ev.settings?.selectedQuestionIds || [])
          .map((id) => questions.find((q) => q.id === id))
          .filter(Boolean);
      } else {
        const packetSnap = await withTimeout(getDoc(doc(db, 'event_packets', ev.id)));
        if (packetSnap.exists() && Array.isArray(packetSnap.data().questions)) {
          const pData = packetSnap.data();
          sourceQuestions = pData.questions;
          if (pData.settings) effectiveSettings = { ...effectiveSettings, ...pData.settings };
        } else {
          // Fallback kompatibilitas event lama yang paketnya belum diterbitkan Mentor
          const allQSnap = await withTimeout(getDocs(collection(db, 'questions')));
          const qById = new Map(allQSnap.docs.map((d) => [d.id, { id: d.id, ...d.data() }]));
          sourceQuestions = (ev.settings?.selectedQuestionIds || [])
            .map((id) => qById.get(id))
            .filter(Boolean);
        }
      }

      if (!sourceQuestions.length) {
        return notify(
          'Paket soal untuk event ini belum disiapkan/diterbitkan oleh Mentor.',
          'error'
        );
      }

      const durationMin = Math.max(1, Number(effectiveSettings?.durationMinutes || 60));
      const prepared = buildShuffledQuestionsForParticipant(
        sourceQuestions,
        liveRecord.id,
        liveRecord.eventId,
        effectiveSettings
      );

      // 4. Gunakan startedAt dari server jika sudah pernah mulai (anti-reset timer saat ganti HP!)
      const startedAtIso = liveRecord.startedAt || new Date().toISOString();
      const startedAtMsVal = Date.parse(startedAtIso) || Date.now();
      if (!liveRecord.startedAt && firestoreStatus !== 'local') {
        saveToFirestore(
          'participants',
          liveRecord.id,
          { startedAt: startedAtIso },
          { silent: true }
        );
        setMyParticipantRecords((prev) =>
          prev.map((p) => (p.id === liveRecord.id ? { ...p, startedAt: startedAtIso } : p))
        );
      }

      const initialAnswers = liveRecord.answers || {};
      const cachePayload = {
        version: 1,
        participantId: liveRecord.id,
        eventId: liveRecord.eventId,
        eventName: ev.name,
        durationMinutes: durationMin,
        startedAt: startedAtIso,
        questions: prepared,
        answers: initialAnswers,
        dirty: false,
        pendingSubmit: false,
        lastSyncedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      const savedLocal = writeExamCache(liveRecord.id, cachePayload);
      setExamCacheVersion((v) => v + 1);

      setDownloadedQuestions(prepared);
      downloadedQuestionsRef.current = prepared;
      setAnswers(initialAnswers);
      latestAnswersRef.current = initialAnswers;
      answerVersionRef.current = 0;
      syncedVersionRef.current = 0;
      setSyncStatus('synced');
      setLastSyncedAt(cachePayload.lastSyncedAt);
      setExamStartedAtMs(startedAtMsVal);
      setExamDurationMinutes(durationMin);
      setPendingSubmitError(null);
      setIsTimeExpiredLock(false);
      setTimeLeftSeconds(Math.max(0, Math.ceil((startedAtMsVal + durationMin * 60 * 1000 - Date.now()) / 1000)));
      setExamParticipantId(liveRecord.id);
      setVerifyModalRecord(null);
      timerArmedRef.current = true;

      if (!savedLocal.ok) {
        notify(
          `Paket soal diunduh (${prepared.length} soal), tetapi localStorage browser penuh/dibatasi. Jangan refresh halaman selama ujian.`,
          'error'
        );
      } else {
        notify(
          `Paket soal berhasil diunduh & disimpan sementara di perangkat (${prepared.length} soal). Selamat mengerjakan!`,
          'success'
        );
      }
    } catch (err) {
      notify(
        `Gagal mengunduh paket soal (${err?.code || 'error'}). Periksa koneksi internet & Firestore Rules.`,
        'error'
      );
    } finally {
      setIsPreparingExam(false);
    }
  };

  // Simpan jawaban INSTAN ke localStorage (0 write ke Firestore setiap klik!)
  const handleSelectAnswer = (q, origIdx, categoryVal = null) => {
    if (isTimeExpiredLock || pendingSubmitError || isSubmittingExam) return;
    const next = { ...latestAnswersRef.current };
    if (q.type === 'BS') {
      const cur = Array.isArray(next[q.id]) ? [...next[q.id]] : new Array(q.options.length).fill(null);
      cur[origIdx] = categoryVal;
      next[q.id] = cur;
    } else if (q.type === 'PG_MULTI') {
      const cur = Array.isArray(next[q.id]) ? [...next[q.id]] : [];
      next[q.id] = cur.includes(origIdx) ? cur.filter((v) => v !== origIdx) : [...cur, origIdx];
    } else {
      next[q.id] = [origIdx];
    }

    latestAnswersRef.current = next;
    answerVersionRef.current += 1;
    setAnswers(next);
    setSyncStatus('local');

    if (examParticipantId) {
      const existingCache = readExamCache(examParticipantId);
      if (existingCache) {
        writeExamCache(examParticipantId, {
          ...existingCache,
          answers: next,
          dirty: true,
          updatedAt: new Date().toISOString(),
        });
      }
    }
  };

  // =========================================================================
  // HANDLERS: MENTOR (TERMASUK BUNDEL `event_packets/{eventId}`)
  // =========================================================================
  const handleMentorLogin = async (e) => {
    e.preventDefault();
    const u = mentorLoginForm.username.trim();
    const p = mentorLoginForm.password;
    if (!u) return;
    setIsLoggingIn(true);
    try {
      let found = null;
      if (firestoreStatus === 'local') {
        found = users.find(
          (usr) =>
            usr.role === 'mentor' &&
            String(usr.username || '').trim().toLowerCase() === u.toLowerCase() &&
            String(usr.password ?? '') === p
        );
      } else {
        const candidates = await fetchDocsByUsername('users', u);
        found = candidates.find(
          (usr) => usr.role === 'mentor' && String(usr.password ?? '') === p
        );
      }

      if (!found) return notify('Username atau password Mentor salah.', 'error');
      if (found.active === false) return notify('Akun Mentor sedang dinonaktifkan.', 'error');

      setLoggedInMentor(found);
      setMentorLoginForm({ username: '', password: '' });
      if (firestoreStatus !== 'local') {
        await loadMentorData({ showToast: false });
      }
      notify(`Login Mentor berhasil. Halo, ${found.name || found.username}!`, 'success');
    } catch (err) {
      notify(`Gagal login Mentor (${err?.code || 'error'}).`, 'error');
    } finally {
      setIsLoggingIn(false);
    }
  };

  // Debounce penulisan pengaturan event (menghindari spam write saat mengetik angka durasi / n soal)
  const updateEventSettings = (evId, patch) => {
    const target = events.find((ev) => ev.id === evId);
    if (!target) return;
    const nextSettings = {
      ...(target.settings || {}),
      ...(pendingSettingsRef.current[evId] || {}),
      ...patch,
    };
    pendingSettingsRef.current[evId] = nextSettings;
    setEvents((prev) =>
      prev.map((ev) => (ev.id === evId ? { ...ev, settings: nextSettings } : ev))
    );
    setPacketDirtyMap((prev) => ({ ...prev, [evId]: true }));

    if (settingsDebounceTimersRef.current[evId]) {
      clearTimeout(settingsDebounceTimersRef.current[evId]);
    }
    settingsDebounceTimersRef.current[evId] = setTimeout(() => {
      const toFlush = pendingSettingsRef.current[evId];
      delete pendingSettingsRef.current[evId];
      delete settingsDebounceTimersRef.current[evId];
      if (!toFlush || firestoreStatus === 'local') return;
      saveToFirestore('events', evId, { settings: toFlush }, { silent: false });
    }, 650);
  };

  // Terbitkan 1 dokumen bundel `event_packets/{eventId}` agar 1.000 peserta hanya memakai 1 read/siswa!
  const handlePublishPacket = async (eventId = manageEventId) => {
    const ev = events.find((item) => item.id === eventId);
    if (!ev) return;
    if (firestoreStatus !== 'local' && !loadedColsRef.current.questions) {
      return notify('Data bank soal belum selesai dimuat. Klik Muat Ulang dulu.', 'error');
    }

    // Flush pengaturan event yang masih tertunda di debounce
    if (settingsDebounceTimersRef.current[eventId]) {
      clearTimeout(settingsDebounceTimersRef.current[eventId]);
      delete settingsDebounceTimersRef.current[eventId];
    }
    const mergedSettings = {
      durationMinutes: 60,
      showScore: true,
      selectedQuestionIds: [],
      maxPerSession: 20,
      shuffleQuestions: true,
      shuffleOptions: true,
      displayQuestionCount: 0,
      ...(ev.settings || {}),
      ...(pendingSettingsRef.current[eventId] || {}),
    };
    delete pendingSettingsRef.current[eventId];

    const qMap = new Map(questions.map((q) => [q.id, q]));
    const packedQuestions = (mergedSettings.selectedQuestionIds || [])
      .map((id) => qMap.get(id))
      .filter(Boolean)
      .map((q) => ({
        id: q.id,
        subject: q.subject || 'Umum',
        grade: q.grade || '',
        topic: q.topic || '',
        competency: q.competency || '',
        type: q.type || 'PG',
        stimulusTitle: q.stimulusTitle || '',
        stimulus: q.stimulus || '',
        question: q.question || q.text || '',
        imageUrl: q.imageUrl || '',
        ...(q.type === 'BS'
          ? {
              categoryLabels:
                Array.isArray(q.categoryLabels) && q.categoryLabels.length === 2
                  ? q.categoryLabels
                  : ['Benar', 'Salah'],
            }
          : {}),
        options: Array.isArray(q.options) ? q.options : [],
        correctAnswers: Array.isArray(q.correctAnswers) ? q.correctAnswers : [],
      }));

    const finalSettings = {
      ...mergedSettings,
      selectedQuestionIds: packedQuestions.map((q) => q.id),
    };

    const packet = {
      eventId: ev.id,
      eventName: ev.name || ev.id,
      settings: finalSettings,
      questionCount: packedQuestions.length,
      questions: packedQuestions,
      updatedAt: new Date().toISOString(),
      updatedBy: loggedInMentor?.username || 'mentor',
    };

    const sizeBytes = getUtf8ByteSize(packet);
    if (sizeBytes > MAX_PACKET_BYTES) {
      return notify(
        `Ukuran paket soal terlalu besar (${Math.round(sizeBytes / 1024)} KB, batas Firestore 1.024 KB). Kurangi jumlah soal atau ringkas stimulus.`,
        'error'
      );
    }

    setIsPublishingPacket(true);
    try {
      if (firestoreStatus !== 'local') {
        const resEv = await saveToFirestore('events', ev.id, { settings: finalSettings }, { silent: true });
        const resPkg = await saveToFirestore('event_packets', ev.id, packet, { silent: true });
        if (!resEv.ok || !resPkg.ok) {
          return notify(
            `Gagal menerbitkan paket soal (${resPkg.error || resEv.error}). Pastikan Firestore Rules sudah diperbarui!`,
            'error'
          );
        }
      }
      setEvents((prev) =>
        prev.map((item) => (item.id === ev.id ? { ...item, settings: finalSettings } : item))
      );
      setPacketMetaMap((prev) => ({
        ...prev,
        [ev.id]: { updatedAt: packet.updatedAt, questionCount: packedQuestions.length, sizeBytes },
      }));
      setPacketDirtyMap((prev) => {
        const next = { ...prev };
        delete next[ev.id];
        return next;
      });
      notify(
        `Paket soal "${ev.name}" berhasil diterbitkan (${packedQuestions.length} soal, ${(
          sizeBytes / 1024
        ).toFixed(1)} KB). Tiap peserta cukup 1 read!`,
        'success'
      );
    } finally {
      setIsPublishingPacket(false);
    }
  };

  const insertLatexSnippet = (code) => {
    setQForm((prev) => {
      const t = activeLatexTarget || { field: 'question', index: null };
      if (t.field === 'stimulus') return { ...prev, stimulus: prev.stimulus ? `${prev.stimulus} ${code}` : code };
      if (t.field === 'option' && t.index !== null && t.index >= 0) {
        const nextOpts = [...prev.options];
        nextOpts[t.index] = nextOpts[t.index] ? `${nextOpts[t.index]} ${code}` : code;
        return { ...prev, options: nextOpts };
      }
      if (t.field === 'category' && t.index !== null) {
        const nextCats = [...(prev.categoryLabels || ['Benar', 'Salah'])];
        nextCats[t.index] = nextCats[t.index] ? `${nextCats[t.index]} ${code}` : code;
        return { ...prev, categoryLabels: nextCats };
      }
      return { ...prev, question: prev.question ? `${prev.question} ${code}` : code };
    });
  };

  const resetQuestionForm = (keepSubject = true) => {
    setEditingQuestionId(null);
    setQForm((prev) => ({
      subject: keepSubject ? prev.subject : 'Matematika',
      grade: keepSubject ? prev.grade : 'SMP / Sederajat',
      topic: '',
      competency: '',
      type: 'PG',
      stimulusTitle: '',
      stimulus: '',
      question: '',
      imageUrl: '',
      categoryLabels: ['Benar', 'Salah'],
      options: ['', '', '', ''],
      correctAnswers: [0],
    }));
    setActiveLatexTarget({ field: 'question', index: null });
  };

  const handleQuestionTypeChange = (nextType) => {
    setQForm((prev) => {
      if (nextType === 'BS') {
        return {
          ...prev,
          type: nextType,
          categoryLabels: prev.categoryLabels?.length === 2 ? prev.categoryLabels : ['Benar', 'Salah'],
          correctAnswers: prev.options.map((_, idx) => (prev.correctAnswers[idx] === 1 ? 1 : 0)),
        };
      }
      if (nextType === 'PG_MULTI') {
        return {
          ...prev,
          type: nextType,
          correctAnswers: prev.correctAnswers.filter((i) => i >= 0 && i < prev.options.length),
        };
      }
      return { ...prev, type: nextType, correctAnswers: [0] };
    });
  };

  const handleAddOption = () => {
    setQForm((prev) =>
      prev.options.length >= 10
        ? prev
        : {
            ...prev,
            options: [...prev.options, ''],
            correctAnswers: prev.type === 'BS' ? [...prev.correctAnswers, 0] : prev.correctAnswers,
          }
    );
  };

  const handleRemoveOption = (idx) => {
    setQForm((prev) => {
      if (prev.options.length <= 2) return prev;
      const nextOpts = prev.options.filter((_, i) => i !== idx);
      let nextCorrect = prev.correctAnswers;
      if (prev.type === 'BS') {
        nextCorrect = prev.correctAnswers.filter((_, i) => i !== idx);
      } else {
        nextCorrect = prev.correctAnswers.filter((v) => v !== idx).map((v) => (v > idx ? v - 1 : v));
        if (prev.type === 'PG' && nextCorrect.length === 0) nextCorrect = [0];
      }
      return { ...prev, options: nextOpts, correctAnswers: nextCorrect };
    });
  };

  const handleAddQuestion = async (e) => {
    e.preventDefault();
    if (!qForm.question.trim()) return notify('Field Pertanyaan wajib diisi.', 'error');
    const cleanedOptions = qForm.options.map((o) => o.trim());
    if (cleanedOptions.some((o) => !o)) {
      return notify('Mohon lengkapi semua opsi/pernyataan (atau hapus yang kosong).', 'error');
    }
    if (qForm.type === 'PG_MULTI' && (!qForm.correctAnswers || qForm.correctAnswers.length === 0)) {
      return notify('Pilih minimal satu kunci jawaban benar untuk soal PG Kompleks.', 'error');
    }
    const targetId = editingQuestionId || genId('Q');
    const docData = {
      id: targetId,
      subject: qForm.subject.trim() || 'Umum',
      grade: qForm.grade || 'SMP / Sederajat',
      topic: qForm.topic.trim(),
      competency: qForm.competency.trim(),
      type: qForm.type,
      stimulusTitle: qForm.stimulusTitle.trim(),
      stimulus: qForm.stimulus.trim(),
      question: qForm.question.trim(),
      imageUrl: qForm.imageUrl.trim(),
      ...(qForm.type === 'BS'
        ? {
            categoryLabels: [
              qForm.categoryLabels?.[0]?.trim() || 'Benar',
              qForm.categoryLabels?.[1]?.trim() || 'Salah',
            ],
          }
        : {}),
      options: cleanedOptions,
      correctAnswers:
        qForm.type === 'BS'
          ? cleanedOptions.map((_, idx) => (qForm.correctAnswers[idx] === 1 ? 1 : 0))
          : qForm.correctAnswers,
    };

    setQuestions((prev) =>
      editingQuestionId ? prev.map((q) => (q.id === editingQuestionId ? docData : q)) : [...prev, docData]
    );
    // Tandai paket soal event yang memakai soal ini agar Mentor tahu perlu menerbitkan ulang
    const dirtyUpdates = {};
    events.forEach((ev) => {
      if ((ev.settings?.selectedQuestionIds || []).includes(targetId)) {
        dirtyUpdates[ev.id] = true;
      }
    });
    if (Object.keys(dirtyUpdates).length > 0) {
      setPacketDirtyMap((prev) => ({ ...prev, ...dirtyUpdates }));
    }

    if (firestoreStatus !== 'local') {
      const res = await saveToFirestore('questions', targetId, docData);
      if (res.ok) {
        notify(
          editingQuestionId
            ? `Soal ${targetId} diperbarui! Jangan lupa klik "Terbitkan Paket Soal" bila sudah selesai.`
            : `Soal ${targetId} ditambahkan!`,
          'success'
        );
      }
    } else {
      notify(editingQuestionId ? `Soal ${targetId} diperbarui!` : `Soal ${targetId} ditambahkan!`, 'success');
    }
    resetQuestionForm(true);
  };

  const handleEditQuestion = (q) => {
    const parts = getQuestionParts(q);
    setEditingQuestionId(q.id);
    setQForm({
      subject: q.subject || 'Matematika',
      grade: q.grade || 'SMP / Sederajat',
      topic: q.topic || '',
      competency: q.competency || '',
      type: q.type || 'PG',
      stimulusTitle: q.stimulusTitle || '',
      stimulus: parts.stimulus,
      question: parts.question,
      imageUrl: q.imageUrl || '',
      categoryLabels: Array.isArray(q.categoryLabels) ? [...q.categoryLabels] : ['Benar', 'Salah'],
      options: Array.isArray(q.options) && q.options.length ? [...q.options] : ['', '', '', ''],
      correctAnswers: Array.isArray(q.correctAnswers) ? [...q.correctAnswers] : [0],
    });
    setActiveLatexTarget({ field: 'question', index: null });
  };

  const handleDeleteQuestion = async (qId) => {
    setQuestions((prev) => prev.filter((q) => q.id !== qId));
    const affectedEvents = events
      .filter((ev) => (ev.settings?.selectedQuestionIds || []).includes(qId))
      .map((ev) => ({
        ...ev,
        settings: {
          ...ev.settings,
          selectedQuestionIds: (ev.settings?.selectedQuestionIds || []).filter((id) => id !== qId),
        },
      }));
    if (affectedEvents.length > 0) {
      const updatedById = Object.fromEntries(affectedEvents.map((ev) => [ev.id, ev]));
      setEvents((prev) => prev.map((ev) => updatedById[ev.id] || ev));
      const dirtyUpdates = {};
      affectedEvents.forEach((ev) => {
        dirtyUpdates[ev.id] = true;
      });
      setPacketDirtyMap((prev) => ({ ...prev, ...dirtyUpdates }));
      if (firestoreStatus !== 'local') {
        await Promise.all(
          affectedEvents.map((ev) => saveToFirestore('events', ev.id, { settings: ev.settings }))
        );
      }
    }
    if (firestoreStatus !== 'local') {
      const res = await deleteFromFirestore('questions', qId);
      if (res.ok) notify(`Soal ${qId} berhasil dihapus. Terbitkan ulang paket soal terkait.`, 'success');
    } else {
      notify(`Soal ${qId} berhasil dihapus.`, 'success');
    }
    if (editingQuestionId === qId) resetQuestionForm(true);
  };

  const toggleQuestionInEvent = (qId) => {
    if (!managedEvent) return;
    const cur = managedEvent.settings?.selectedQuestionIds || [];
    const next = cur.includes(qId) ? cur.filter((id) => id !== qId) : [...cur, qId];
    updateEventSettings(managedEvent.id, { selectedQuestionIds: next });
  };

  const resetMentorFilters = () => {
    setQSearch('');
    setQFilterSubject('ALL');
    setQFilterTopic('ALL');
    setQFilterType('ALL');
    setQFilterSelected('ALL');
    setQPage(1);
  };

  const handleChangeMentorGroupBy = (nextMode) => {
    setQGroupBy(nextMode);
    setQGroupToggles({});
    setQGroupExpandedCounts({});
    setQPage(1);
    if (nextMode === 'none') return;
    const keys = new Set(
      filteredMentorQuestions.map((q) => {
        if (nextMode === 'type') return q.type || 'PG';
        const subj = getNormalizedSubject(q);
        if (nextMode === 'subject_topic') {
          return `${subj}::${getNormalizedTopic(q) || '(Tanpa Topik)'}`;
        }
        return subj;
      })
    );
    setQDefaultGroupsOpen(keys.size <= 8);
  };

  const isMentorGroupOpen = (groupKey) =>
    Object.prototype.hasOwnProperty.call(qGroupToggles, groupKey)
      ? qGroupToggles[groupKey]
      : qDefaultGroupsOpen;

  const toggleMentorGroup = (groupKey) => {
    setQGroupToggles((prev) => ({
      ...prev,
      [groupKey]: !(Object.prototype.hasOwnProperty.call(prev, groupKey)
        ? prev[groupKey]
        : qDefaultGroupsOpen),
    }));
  };

  const handleBulkSelectQuestions = (targetIds, mode, contextLabel = 'hasil filter') => {
    if (!managedEvent || !targetIds.length) return;
    const curSet = new Set(managedEvent.settings?.selectedQuestionIds || []);
    let changed = 0;
    if (mode === 'add') {
      targetIds.forEach((id) => {
        if (questionIdSet.has(id) && !curSet.has(id)) {
          curSet.add(id);
          changed += 1;
        }
      });
    } else {
      targetIds.forEach((id) => {
        if (curSet.delete(id)) changed += 1;
      });
    }
    if (changed === 0) {
      return notify(
        mode === 'add'
          ? `Semua soal pada ${contextLabel} sudah dipilih.`
          : `Tidak ada soal terpilih pada ${contextLabel}.`,
        'info'
      );
    }
    updateEventSettings(managedEvent.id, { selectedQuestionIds: [...curSet] });
    notify(
      mode === 'add'
        ? `${changed} soal dari ${contextLabel} ditambahkan. Klik "Terbitkan Paket Soal" setelah selesai.`
        : `${changed} soal dari ${contextLabel} dilepas.`,
      'success'
    );
  };

  // =========================================================================
  // HANDLERS: ADMINISTRATOR (TERMASUK `writeBatch` & `public_snapshots`)
  // =========================================================================
  const handleAdminLogin = async (e) => {
    e.preventDefault();
    const u = adminLoginForm.username.trim();
    const p = adminLoginForm.password;
    if (!u) return;
    setIsLoggingIn(true);
    try {
      let found = null;
      if (firestoreStatus === 'local') {
        found = users.find(
          (usr) =>
            usr.role === 'admin' &&
            String(usr.username || '').trim().toLowerCase() === u.toLowerCase() &&
            String(usr.password ?? '') === p
        );
      } else {
        const candidates = await fetchDocsByUsername('users', u);
        found = candidates.find(
          (usr) => usr.role === 'admin' && String(usr.password ?? '') === p
        );
      }

      if (!found) return notify('Username atau password Administrator salah.', 'error');
      if (found.active === false) return notify('Akun Administrator sedang dinonaktifkan.', 'error');

      setLoggedInAdmin(found);
      setAdminLoginForm({ username: '', password: '' });
      if (firestoreStatus !== 'local') {
        await loadAdminData({ showToast: false });
      }
      notify(`Login Admin berhasil. Halo, ${found.name || found.username}!`, 'success');
    } catch (err) {
      notify(`Gagal login Admin (${err?.code || 'error'}).`, 'error');
    } finally {
      setIsLoggingIn(false);
    }
  };

  // Publikasikan jadwal & peringkat 1 event ke `public_snapshots/{eventId}` (1 write!)
  const handlePublishPublicSnapshot = useCallback(
    async (eventId, participantSource = participants, { silent = false } = {}) => {
      const ev = events.find((item) => item.id === eventId);
      if (!ev) return { ok: false };
      const payload = buildPublicSnapshotPayload(ev, participantSource);
      const sizeBytes = getUtf8ByteSize(payload);
      if (sizeBytes > MAX_PACKET_BYTES) {
        if (!silent) {
          notify(
            `Ukuran ringkasan publik terlalu besar (${Math.round(sizeBytes / 1024)} KB, batas 1.024 KB).`,
            'error'
          );
        }
        return { ok: false };
      }

      setIsPublishingSnapshot((prev) => ({ ...prev, [eventId]: true }));
      try {
        if (firestoreStatus !== 'local') {
          const res = await saveToFirestore('public_snapshots', eventId, payload, { silent: true });
          if (!res.ok) {
            if (!silent) {
              notify(
                `Gagal mempublikasikan jadwal & peringkat (${res.error}). Pastikan Firestore Rules sudah diperbarui!`,
                'error'
              );
            }
            return res;
          }
        }
        setPublicSnapshots((prev) => ({ ...prev, [eventId]: payload }));
        if (!silent) {
          notify(
            `Jadwal (${payload.scheduleCount}) & Peringkat (${payload.rankingCount}) "${ev.name}" berhasil dipublikasikan ke Portal Informasi!`,
            'success'
          );
        }
        return { ok: true };
      } finally {
        setIsPublishingSnapshot((prev) => ({ ...prev, [eventId]: false }));
      }
    },
    [events, participants, firestoreStatus, saveToFirestore, notify]
  );

  const resetEventForm = () => {
    setEditingEventId(null);
    setEventForm({
      name: '',
      startDate: getTodayISO(),
      endDate: getOffsetDateISO(7),
      registrationDeadline: getOffsetDateISO(5),
      status: 'Active',
      infographicUrl: '',
      description: '',
      durationMinutes: 60,
      maxPerSession: 20,
    });
  };

  const handleSaveEvent = async (e) => {
    e.preventDefault();
    if (!eventForm.name.trim()) return notify('Nama event wajib diisi.', 'error');
    const existing = editingEventId ? events.find((ev) => ev.id === editingEventId) : null;
    const targetId = editingEventId || genId('EV');
    const docData = {
      id: targetId,
      name: eventForm.name.trim(),
      startDate: eventForm.startDate || getTodayISO(),
      endDate: eventForm.endDate || eventForm.startDate || getTodayISO(),
      registrationDeadline: eventForm.registrationDeadline || eventForm.endDate || getTodayISO(),
      status: eventForm.status === 'Non-Active' ? 'Non-Active' : 'Active',
      infographicUrl: eventForm.infographicUrl.trim(),
      description: eventForm.description.trim(),
      settings: existing
        ? {
            durationMinutes: 60,
            showScore: true,
            selectedQuestionIds: [],
            maxPerSession: 20,
            shuffleQuestions: true,
            shuffleOptions: true,
            displayQuestionCount: 0,
            ...(existing.settings || {}),
          }
        : {
            durationMinutes: Math.max(1, Number(eventForm.durationMinutes || 60)),
            showScore: true,
            selectedQuestionIds: [],
            maxPerSession: Math.max(1, Number(eventForm.maxPerSession || 20)),
            shuffleQuestions: true,
            shuffleOptions: true,
            displayQuestionCount: 0,
          },
    };
    setEvents((prev) =>
      editingEventId ? prev.map((ev) => (ev.id === targetId ? docData : ev)) : [...prev, docData]
    );
    if (firestoreStatus !== 'local') {
      const res = await saveToFirestore('events', targetId, docData);
      if (res.ok) {
        notify(
          editingEventId
            ? `Event "${docData.name}" berhasil diperbarui!`
            : `Event "${docData.name}" berhasil ditambahkan!`,
          'success'
        );
      }
    } else {
      notify(
        editingEventId
          ? `Event "${docData.name}" berhasil diperbarui!`
          : `Event "${docData.name}" berhasil ditambahkan!`,
        'success'
      );
    }
    resetEventForm();
  };

  const handleEditEvent = (ev) => {
    setEditingEventId(ev.id);
    setEventForm({
      name: ev.name || '',
      startDate: ev.startDate || getTodayISO(),
      endDate: ev.endDate || getTodayISO(),
      registrationDeadline: ev.registrationDeadline || ev.endDate || getTodayISO(),
      status: ev.status || 'Active',
      infographicUrl: ev.infographicUrl || '',
      description: ev.description || '',
      durationMinutes: ev.settings?.durationMinutes ?? 60,
      maxPerSession: ev.settings?.maxPerSession ?? 20,
    });
  };

  const handleToggleEventStatus = async (ev) => {
    const nextStatus = ev.status === 'Active' ? 'Non-Active' : 'Active';
    const updated = { ...ev, status: nextStatus };
    setEvents((prev) => prev.map((item) => (item.id === ev.id ? updated : item)));
    if (firestoreStatus !== 'local') {
      const res = await saveToFirestore('events', ev.id, { status: nextStatus });
      if (!res.ok) return;
    }
    notify(
      nextStatus === 'Active'
        ? `Event "${ev.name}" diaktifkan kembali.`
        : `Event "${ev.name}" dinonaktifkan (disembunyikan dari portal publik).`,
      'info'
    );
  };

  const handleToggleApproveParticipant = async (p) => {
    const nextApproved = !p.approved;
    const updated = { ...p, approved: nextApproved };
    setParticipants((prev) => prev.map((item) => (item.id === p.id ? updated : item)));
    if (firestoreStatus !== 'local') {
      const res = await saveToFirestore('participants', p.id, { approved: nextApproved });
      if (!res.ok) return;
    }
    notify(
      nextApproved ? `Akun peserta ${p.name} disetujui.` : `Persetujuan akun ${p.name} dibatalkan.`,
      'info'
    );
  };

  const handleToggleActiveParticipant = async (p) => {
    const nextActive = p.active === false;
    const updated = { ...p, active: nextActive };
    setParticipants((prev) => prev.map((item) => (item.id === p.id ? updated : item)));
    if (firestoreStatus !== 'local') {
      const res = await saveToFirestore('participants', p.id, { active: nextActive });
      if (!res.ok) return;
    }
    notify(
      nextActive ? `Akun peserta ${p.name} diaktifkan.` : `Akun peserta ${p.name} dinonaktifkan.`,
      'info'
    );
  };

  const handleSaveEditedParticipant = async (e) => {
    e.preventDefault();
    if (!editingParticipant) return;
    if (!editingParticipant.name?.trim() || !editingParticipant.username?.trim()) {
      return notify('Nama dan username peserta wajib diisi.', 'error');
    }
    const uname = editingParticipant.username.trim().toLowerCase();
    if (
      participants.some(
        (p) =>
          p.id !== editingParticipant.id &&
          p.eventId === editingParticipant.eventId &&
          String(p.username || '').trim().toLowerCase() === uname
      )
    ) {
      return notify('Username sudah dipakai peserta lain pada event ini.', 'error');
    }
    const updated = {
      ...editingParticipant,
      name: editingParticipant.name.trim(),
      school: String(editingParticipant.school || '-').trim() || '-',
      username: editingParticipant.username.trim(),
      password: String(editingParticipant.password ?? ''),
    };
    setParticipants((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
    if (firestoreStatus !== 'local') {
      const res = await saveToFirestore('participants', updated.id, updated);
      if (res.ok) notify(`Data peserta "${updated.name}" diperbarui.`, 'success');
    } else {
      notify(`Data peserta "${updated.name}" diperbarui.`, 'success');
    }
    setEditingParticipant(null);
  };

  // Generate jadwal memakai `writeBatch` per 400 dokumen (aman untuk 1.000+ peserta!) + auto-publikasi snapshot
  const handleGenerateSchedule = async (e) => {
    e.preventDefault();
    const {
      eventId,
      startDate,
      sessionsPerDay,
      startTime,
      durationMinutes,
      breakMinutes,
      capacityPerSession,
    } = scheduleConfig;
    const eligible = participants.filter(
      (p) => p.eventId === eventId && p.approved && p.active !== false && !p.submitted
    );
    if (!eligible.length) {
      return notify(
        'Tidak ada peserta aktif & disetujui (belum selesai) yang dapat dijadwalkan pada event ini.',
        'info'
      );
    }
    const spd = Math.max(1, Math.floor(Number(sessionsPerDay || 1)));
    const dur = Math.max(10, Math.floor(Number(durationMinutes || 60)));
    const brk = Math.max(0, Math.floor(Number(breakMinutes || 0)));
    const cap = Math.max(1, Math.floor(Number(capacityPerSession || 20)));
    const baseStartMin = parseTimeToMinutes(startTime) ?? 8 * 60;

    const updatedById = {};
    const updatesArray = [];
    eligible.forEach((p, idx) => {
      const sessionGlobal = Math.floor(idx / cap);
      const dayOffset = Math.floor(sessionGlobal / spd);
      const sessionOfDay = sessionGlobal % spd;
      const slotStart = baseStartMin + sessionOfDay * (dur + brk);
      const slotEnd = slotStart + dur;
      const schedule = {
        date: addDaysToISO(startDate || getTodayISO(), dayOffset),
        session: `Sesi ${sessionOfDay + 1}`,
        timeRange: `${formatMinutesToHHMM(slotStart)} - ${formatMinutesToHHMM(slotEnd)}`,
      };
      const updated = { ...p, schedule };
      updatedById[p.id] = updated;
      updatesArray.push(updated);
    });

    setIsGeneratingSchedule(true);
    try {
      let failedChunks = 0;
      let totalBatches = 0;

      if (firestoreStatus !== 'local') {
        for (let i = 0; i < updatesArray.length; i += FIRESTORE_BATCH_LIMIT) {
          totalBatches += 1;
          const chunk = updatesArray.slice(i, i + FIRESTORE_BATCH_LIMIT);
          const batch = writeBatch(db);
          chunk.forEach((u) => {
            batch.set(doc(db, 'participants', u.id), { schedule: u.schedule }, { merge: true });
          });
          try {
            await withTimeout(batch.commit(), 30000);
          } catch (err) {
            failedChunks += 1;
            console.error('[Schedule Batch Error]', err?.code, err?.message);
          }
        }
      }

      const nextParticipants = participants.map((p) => updatedById[p.id] || p);
      setParticipants(nextParticipants);

      if (failedChunks > 0) {
        notify(
          `Jadwal dibuat untuk ${eligible.length} peserta, tetapi ${failedChunks} dari ${totalBatches} batch gagal tersimpan ke Firestore. Silakan coba ulangi.`,
          'error'
        );
      } else {
        await handlePublishPublicSnapshot(eventId, nextParticipants, { silent: true });
        notify(
          `Jadwal ${eligible.length} peserta berhasil disimpan (${totalBatches || 1} batch) & otomatis dipublikasikan ke Portal Informasi!`,
          'success'
        );
      }
    } finally {
      setIsGeneratingSchedule(false);
    }
  };

  const handleSaveEditedSchedule = async (e) => {
    e.preventDefault();
    if (!editingScheduleParticipant) return;
    const sched = editingScheduleParticipant.schedule;
    if (!sched?.date || !sched?.session?.trim() || !sched?.timeRange?.trim()) {
      return notify('Tanggal, sesi, dan rentang jam wajib diisi.', 'error');
    }
    const nextSchedule = {
      date: sched.date,
      session: sched.session.trim(),
      timeRange: sched.timeRange.trim(),
    };
    const nextParticipants = participants.map((p) =>
      p.id === editingScheduleParticipant.id ? { ...p, schedule: nextSchedule } : p
    );
    setParticipants(nextParticipants);
    if (firestoreStatus !== 'local') {
      const res = await saveToFirestore('participants', editingScheduleParticipant.id, {
        schedule: nextSchedule,
      });
      if (res.ok) {
        notify(
          `Jadwal "${editingScheduleParticipant.name}" diperbarui. Klik "Publikasikan ke Portal" agar tampil ke umum.`,
          'success'
        );
      }
    } else {
      notify(`Jadwal peserta "${editingScheduleParticipant.name}" diperbarui.`, 'success');
    }
    setEditingScheduleParticipant(null);
  };

  const resetUserForm = () => {
    setEditingUserId(null);
    setUserForm({
      name: '',
      role: 'mentor',
      username: '',
      password: '',
      active: true,
    });
    setShowUserPassword(false);
  };

  const ensureLoggedInAdminPersisted = async (skipId) => {
    if (!loggedInAdmin || loggedInAdmin.id === skipId || firestoreStatus === 'local') return;
    if (!loadedColsRef.current.users) {
      await saveToFirestore('users', loggedInAdmin.id, loggedInAdmin, { silent: true });
    }
  };

  const handleSaveUser = async (e) => {
    e.preventDefault();
    const cleanName = userForm.name.trim();
    const cleanUsername = userForm.username.trim();
    const cleanPassword = userForm.password;
    if (!cleanName || !cleanUsername) return notify('Nama dan username wajib diisi.', 'error');
    if (!editingUserId && !cleanPassword.trim()) return notify('Password wajib diisi untuk akun baru.', 'error');
    if (
      users.some(
        (u) =>
          u.id !== editingUserId &&
          String(u.username || '').trim().toLowerCase() === cleanUsername.toLowerCase()
      )
    ) {
      return notify('Username sudah dipakai akun Admin/Mentor lain.', 'error');
    }

    if (editingUserId) {
      const existing = users.find((u) => u.id === editingUserId);
      if (!existing) return resetUserForm();
      const isSelf = loggedInAdmin?.id === existing.id;
      const isLastAdmin = existing.role === 'admin' && existing.active !== false && activeAdminCount <= 1;
      if (isSelf && !userForm.active) return notify('Tidak dapat menonaktifkan akun Admin yang sedang dipakai.', 'error');
      if (isSelf && userForm.role !== 'admin') return notify('Tidak dapat mengubah role akun sendiri.', 'error');
      if (isLastAdmin && (!userForm.active || userForm.role !== 'admin')) {
        return notify('Minimal harus ada 1 akun Admin aktif.', 'error');
      }

      const updated = {
        ...existing,
        id: existing.id,
        name: cleanName,
        role: userForm.role,
        username: cleanUsername,
        password: cleanPassword.trim() ? cleanPassword : String(existing.password ?? ''),
        active: Boolean(userForm.active),
        isDefault: isDefaultUserAccount(existing),
      };
      setUsers((prev) => prev.map((u) => (u.id === existing.id ? updated : u)));
      if (isSelf) setLoggedInAdmin(updated);
      if (loggedInMentor?.id === updated.id) {
        setLoggedInMentor(updated.active === false || updated.role !== 'mentor' ? null : updated);
      }
      if (firestoreStatus !== 'local') {
        await ensureLoggedInAdminPersisted(updated.id);
        const res = await saveToFirestore('users', updated.id, updated);
        if (res.ok) notify(`Akun "${updated.name}" diperbarui!`, 'success');
      } else {
        notify(`Akun "${updated.name}" diperbarui!`, 'success');
      }
      resetUserForm();
    } else {
      const newUser = {
        id: genId(userForm.role === 'admin' ? 'U-ADM' : 'U-MNT'),
        name: cleanName,
        role: userForm.role,
        username: cleanUsername,
        password: cleanPassword,
        active: Boolean(userForm.active),
        isDefault: false,
        createdAt: new Date().toISOString(),
      };
      setUsers((prev) => [...prev, newUser]);
      if (firestoreStatus !== 'local') {
        await ensureLoggedInAdminPersisted(newUser.id);
        const res = await saveToFirestore('users', newUser.id, newUser);
        if (res.ok) notify(`Akun ${newUser.role} "${newUser.name}" berhasil ditambahkan!`, 'success');
      } else {
        notify(`Akun ${newUser.role} "${newUser.name}" berhasil ditambahkan!`, 'success');
      }
      resetUserForm();
    }
  };

  const handleEditUser = (u) => {
    setEditingUserId(u.id);
    setUserForm({
      name: u.name || '',
      role: u.role || 'mentor',
      username: u.username || '',
      password: '',
      active: u.active !== false,
    });
    setShowUserPassword(false);
  };

  const handleToggleActiveUser = async (u) => {
    const nextActive = u.active === false;
    if (!nextActive && loggedInAdmin?.id === u.id) {
      return notify('Tidak dapat menonaktifkan akun Admin yang sedang digunakan.', 'error');
    }
    if (!nextActive && u.role === 'admin' && activeAdminCount <= 1) {
      return notify('Minimal harus ada 1 akun Admin aktif di sistem.', 'error');
    }
    const updated = { ...u, active: nextActive };
    setUsers((prev) => prev.map((item) => (item.id === u.id ? updated : item)));
    if (!nextActive && loggedInMentor?.id === u.id) setLoggedInMentor(null);
    if (firestoreStatus !== 'local') {
      await ensureLoggedInAdminPersisted(updated.id);
      const res = await saveToFirestore('users', updated.id, updated);
      if (res.ok) notify(nextActive ? `Akun ${u.name} diaktifkan.` : `Akun ${u.name} dinonaktifkan.`, 'info');
    } else {
      notify(nextActive ? `Akun ${u.name} diaktifkan.` : `Akun ${u.name} dinonaktifkan.`, 'info');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteConfirmTarget) return;
    const { type, id, label } = deleteConfirmTarget;
    if (type === 'event') {
      setEvents((prev) => prev.filter((ev) => ev.id !== id));
      if (firestoreStatus !== 'local') {
        const res = await deleteFromFirestore('events', id);
        await deleteFromFirestore('event_packets', id, { silent: true });
        await deleteFromFirestore('public_snapshots', id, { silent: true });
        if (res.ok) notify(`Event "${label}" beserta paket & ringkasannya dihapus.`, 'success');
      } else {
        notify(`Event "${label}" dihapus.`, 'success');
      }
    } else if (type === 'participant') {
      setParticipants((prev) => prev.filter((p) => p.id !== id));
      if (firestoreStatus !== 'local') {
        const res = await deleteFromFirestore('participants', id);
        if (res.ok) notify(`Peserta "${label}" dihapus.`, 'success');
      } else {
        notify(`Peserta "${label}" dihapus.`, 'success');
      }
    } else if (type === 'question') {
      await handleDeleteQuestion(id);
    } else if (type === 'clear_event_questions') {
      const targetEv = events.find((ev) => ev.id === id);
      if (targetEv) {
        updateEventSettings(id, { selectedQuestionIds: [] });
        notify(`Semua pilihan soal pada "${label}" telah dikosongkan.`, 'info');
      }
    } else if (type === 'user') {
      const target = users.find((u) => u.id === id);
      if (loggedInAdmin?.id === id) {
        notify('Tidak dapat menghapus akun Admin yang sedang dipakai.', 'error');
        return setDeleteConfirmTarget(null);
      }
      if (target?.role === 'admin' && target.active !== false && activeAdminCount <= 1) {
        notify('Minimal harus ada 1 akun Admin aktif.', 'error');
        return setDeleteConfirmTarget(null);
      }
      setUsers((prev) => prev.filter((u) => u.id !== id));
      if (editingUserId === id) resetUserForm();
      if (loggedInMentor?.id === id) setLoggedInMentor(null);
      if (firestoreStatus !== 'local') {
        const res = await deleteFromFirestore('users', id);
        if (res.ok) notify(`Akun "${label}" dihapus.`, 'success');
      } else {
        notify(`Akun "${label}" dihapus.`, 'success');
      }
    }
    setDeleteConfirmTarget(null);
  };

  // =========================================================================
  // EKSPOR & PRINT PREVIEW
  // =========================================================================
  const openSchedulePrint = () =>
    setPrintPreviewData({
      title: 'Daftar Jadwal Ujian Peserta — Tes-Q',
      subtitle:
        infoEventFilter === 'ALL'
          ? 'Semua Event Aktif'
          : eventMap[infoEventFilter]?.name || 'Event Aktif',
      headers: ['No', 'Nama Peserta', 'Sekolah', 'Event', 'Tanggal', 'Sesi & Waktu'],
      rows: filteredInfoSchedules.map((p, i) => [
        i + 1,
        p.name,
        p.school,
        eventMap[p.eventId]?.name || p.eventId,
        formatDateIndo(p.date),
        `${p.session || '-'} (${p.timeRange || '-'})`,
      ]),
    });

  const exportScheduleCsv = () =>
    triggerCsvDownload(
      `jadwal-tes-q-${todayISO}.csv`,
      ['No', 'Nama Peserta', 'Sekolah', 'Event', 'Tanggal', 'Sesi', 'Waktu'],
      filteredInfoSchedules.map((p, i) => [
        i + 1,
        p.name,
        p.school,
        eventMap[p.eventId]?.name || p.eventId,
        p.date || '-',
        p.session || '-',
        p.timeRange || '-',
      ])
    );

  const openRankingPrint = (rows, subtitle) =>
    setPrintPreviewData({
      title: 'Laporan Hasil & Peringkat Ujian — Tes-Q',
      subtitle,
      headers: ['Peringkat', 'Nama Peserta', 'Sekolah', 'Event', 'Nilai', 'Waktu Selesai'],
      rows: rows.map((r) => [
        `#${r.rank}`,
        r.name,
        r.school,
        eventMap[r.eventId]?.name || r.eventId,
        r.score ?? 0,
        r.submittedAt ? new Date(r.submittedAt).toLocaleString('id-ID') : '-',
      ]),
    });

  const exportRankingCsv = (rows, prefix) =>
    triggerCsvDownload(
      `${prefix}-${todayISO}.csv`,
      ['Peringkat', 'Nama Peserta', 'Sekolah', 'Event', 'Nilai', 'Waktu Selesai'],
      rows.map((r) => [
        r.rank,
        r.name,
        r.school,
        eventMap[r.eventId]?.name || r.eventId,
        r.score ?? 0,
        r.submittedAt ? new Date(r.submittedAt).toLocaleString('id-ID') : '-',
      ])
    );

  const openParticipantProofPrint = (rec) => {
    const ev = eventMap[rec.eventId];
    setPrintPreviewData({
      title: 'Bukti Penyelesaian Ujian — Tes-Q',
      subtitle: ev?.name || rec.eventId,
      isCertificate: true,
      proof: {
        name: rec.name,
        school: rec.school,
        username: rec.username,
        eventName: ev?.name || rec.eventId,
        date: formatDateIndo(rec.schedule?.date),
        session: `${rec.schedule?.session || '-'} (${rec.schedule?.timeRange || '-'})`,
        submittedAt: rec.submittedAt ? new Date(rec.submittedAt).toLocaleString('id-ID') : '-',
        showScore: ev?.settings?.showScore !== false,
        score: rec.score ?? 0,
      },
    });
  };

  // =========================================================================
  // RENDER
  // =========================================================================
  const isParticipantFocusMode = Boolean(loggedInParticipant);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 font-sans">
      <style>{`
        @media print {
          body * { visibility: hidden; }
          #eduspark-print-area, #eduspark-print-area * { visibility: visible; }
          #eduspark-print-area { position: fixed; inset: 0; background: white; padding: 24px; z-index: 9999; }
          .no-print { display: none !important; }
        }
      `}</style>

      {/* TOAST */}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 max-w-md px-4 py-3 rounded-xl shadow-lg border text-sm font-medium flex items-start gap-2.5 ${
            toast.type === 'success'
              ? 'bg-emerald-600 text-white border-emerald-700'
              : toast.type === 'error'
              ? 'bg-rose-600 text-white border-rose-700'
              : 'bg-slate-800 text-white border-slate-900'
          }`}
        >
          <span className="flex-1">{toast.message}</span>
          <button type="button" onClick={() => setToast(null)} className="opacity-80 hover:opacity-100">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* HEADER */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200 shadow-xs">
        <div className="max-w-6xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-sm">
              <GraduationCap className="w-5 h-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-bold text-lg tracking-tight text-slate-900">Tes-Q</span>
                {firestoreStatus === 'connected' ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                    <Wifi className="w-3 h-3" /> Firestore: {firebaseConfig.projectId}
                  </span>
                ) : firestoreStatus === 'connecting' ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                    <RefreshCw className="w-3 h-3 animate-spin" /> Menghubungkan...
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-600 border border-slate-300">
                    <WifiOff className="w-3 h-3" /> Mode Simulasi Lokal
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-500">Digital Assessment Platform</p>
            </div>
          </div>

          {isParticipantFocusMode ? (
            <div className="flex items-center gap-3">
              <div className="text-right hidden sm:block">
                <p className="text-xs font-semibold text-slate-800">{loggedInParticipant.name}</p>
                <p className="text-[11px] text-slate-500">{loggedInParticipant.school}</p>
              </div>
              {!examParticipantId && (
                <button
                  type="button"
                  onClick={() =>
                    refreshMyParticipantRecords(loggedInParticipant.username, { showToast: true })
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200 text-xs font-semibold"
                  title="Muat ulang status persetujuan & jadwal terbaru"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={handleParticipantLogout}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-50 text-rose-700 hover:bg-rose-100 border border-rose-200 text-xs font-semibold"
              >
                <LogOut className="w-3.5 h-3.5" /> Keluar
              </button>
            </div>
          ) : (
            <nav className="flex flex-wrap items-center gap-1">
              {[
                { id: 'pengumuman', label: 'Informasi', icon: BookOpen },
                { id: 'pendaftaran', label: 'Pendaftaran', icon: UserPlus },
                { id: 'peserta', label: 'Login Peserta', icon: UserCheck },
                { id: 'mentor', label: 'Mentor', icon: FileText },
                { id: 'admin', label: 'Admin', icon: Shield },
              ].map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveTab(id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                    activeTab === id
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" /> {label}
                </button>
              ))}
            </nav>
          )}
        </div>

        {/* BANNER DIAGNOSTIK FIRESTORE SAAT OFFLINE / DITOLAK RULES */}
        {firestoreStatus === 'local' && (
          <div className="bg-amber-50 border-t border-amber-200">
            <div className="max-w-6xl mx-auto px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                <span>
                  <strong>Tidak terhubung ke Firestore ({firebaseConfig.projectId}).</strong>{' '}
                  {primaryFirestoreError ? `Kode error: ${primaryFirestoreError}. ` : ''}
                  Perubahan tidak tersinkron antar perangkat sampai koneksi/Rules diperbaiki.
                </span>
              </div>
              <button
                type="button"
                onClick={() => loadPublicData({ showToast: true })}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-amber-600 text-white hover:bg-amber-700 font-semibold shrink-0"
              >
                <RefreshCw className="w-3 h-3" /> Coba Hubungkan Ulang
              </button>
            </div>
          </div>
        )}
      </header>

      {/* MAIN CONTENT */}
      <main className="max-w-6xl mx-auto px-4 py-6 space-y-6">
        {/* =============================================================== */}
        {/* MODE FOKUS PESERTA (DASHBOARD / RUANG UJIAN OFFLINE-FIRST)      */}
        {/* =============================================================== */}
        {isParticipantFocusMode ? (
          activeExamRecord ? (
            /* RUANG UJIAN PESERTA */
            <div className="space-y-4">
              {/* Banner Pengiriman Gagal / Tertunda (Cache lokal TIDAK dihapus!) */}
              {pendingSubmitError && (
                <div className="bg-rose-50 border-2 border-rose-400 rounded-2xl p-5 shadow-md space-y-3">
                  <div className="flex items-start gap-3">
                    <CloudOff className="w-6 h-6 text-rose-600 shrink-0 mt-0.5" />
                    <div className="space-y-1 flex-1">
                      <h3 className="font-bold text-rose-900 text-sm sm:text-base">
                        Pengiriman Jawaban Tertunda — Data Anda Aman di Perangkat!
                      </h3>
                      <p className="text-xs text-rose-800 leading-relaxed">
                        Server belum mengonfirmasi penerimaan jawaban (kode:{' '}
                        <code>{pendingSubmitError.error}</code>).{' '}
                        <strong>Cache soal dan seluruh jawaban Anda tetap disimpan di browser perangkat ini</strong>{' '}
                        dan <strong>tidak akan dihapus</strong> sampai server menerima jawaban. Jangan hapus data/history browser sebelum pengiriman berhasil.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      disabled={isSubmittingExam}
                      onClick={() => handleFinalizeExam(isTimeExpiredLock)}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs sm:text-sm font-bold shadow-sm"
                    >
                      {isSubmittingExam ? (
                        <RefreshCw className="w-4 h-4 animate-spin" />
                      ) : (
                        <Send className="w-4 h-4" />
                      )}
                      {isSubmittingExam ? 'Mengirim Ulang...' : 'Coba Kirim Ulang Jawaban'}
                    </button>
                    <span className="text-[11px] font-semibold text-rose-700">
                      Status perangkat: {isBrowserOnline ? 'Online — siap kirim ulang' : 'Offline — menunggu sinyal'}
                    </span>
                  </div>
                </div>
              )}

              {/* Header Ujian Sticky */}
              <div className="sticky top-[65px] z-20 bg-white border border-slate-200 rounded-2xl p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1">
                  <h2 className="font-bold text-slate-900">
                    {eventMap[activeExamRecord.eventId]?.name || activeExamRecord.eventId}
                  </h2>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span>
                      Peserta: <strong>{activeExamRecord.name}</strong> • {answeredQuestionCount}/
                      {downloadedQuestions.length} dijawab
                    </span>
                    {eventMap[activeExamRecord.eventId]?.settings?.shuffleQuestions !== false && (
                      <span className="inline-flex items-center gap-1 text-indigo-600 font-medium">
                        <Shuffle className="w-3 h-3" /> Acak
                      </span>
                    )}
                    {/* Indikator Cache Lokal & Auto-save Server */}
                    {syncStatus === 'syncing' ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 text-[11px] font-semibold">
                        <RefreshCw className="w-3 h-3 animate-spin" /> Menyinkronkan...
                      </span>
                    ) : syncStatus === 'offline' || !isBrowserOnline ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 text-[11px] font-semibold">
                        <HardDrive className="w-3 h-3" /> Offline — Aman di perangkat
                      </span>
                    ) : syncStatus === 'local' ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 text-[11px] font-semibold">
                        <HardDrive className="w-3 h-3" /> Tersimpan lokal (auto-sync)
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-semibold">
                        <Cloud className="w-3 h-3" /> Cadangan server{' '}
                        {lastSyncedAt
                          ? new Date(lastSyncedAt).toLocaleTimeString('id-ID', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })
                          : 'aktif'}
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <div
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-mono font-bold text-sm border ${
                      isTimeExpiredLock || timeLeftSeconds <= 300
                        ? 'bg-rose-50 text-rose-700 border-rose-200 animate-pulse'
                        : 'bg-indigo-50 text-indigo-700 border-indigo-200'
                    }`}
                  >
                    <Clock className="w-4 h-4" /> {formatTimer(timeLeftSeconds)}
                  </div>
                  <button
                    type="button"
                    disabled={isSubmittingExam}
                    onClick={() =>
                      pendingSubmitError
                        ? handleFinalizeExam(isTimeExpiredLock)
                        : setConfirmSubmitModal(true)
                    }
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold shadow-xs"
                  >
                    {isSubmittingExam
                      ? 'Mengirim...'
                      : pendingSubmitError
                      ? 'Kirim Ulang'
                      : 'Kumpulkan Ujian'}
                  </button>
                </div>
              </div>

              {/* Daftar Soal */}
              <div className={`space-y-4 ${isTimeExpiredLock || pendingSubmitError ? 'opacity-70 pointer-events-none select-none' : ''}`}>
                {downloadedQuestions.map((q, qIdx) => {
                  const parts = getQuestionParts(q);
                  const [cat0, cat1] =
                    Array.isArray(q.categoryLabels) && q.categoryLabels.length === 2
                      ? q.categoryLabels
                      : ['Benar', 'Salah'];
                  return (
                    <div key={q.id} className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-2 text-xs font-bold text-indigo-700 bg-indigo-50 px-2.5 py-1 rounded-lg">
                          Soal #{qIdx + 1} • {q.subject}
                        </span>
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                          {q.type === 'PG'
                            ? 'Pilihan Ganda'
                            : q.type === 'PG_MULTI'
                            ? 'PG Kompleks (Pilih lebih dari satu)'
                            : `Kategori (${cat0} / ${cat1})`}
                        </span>
                      </div>

                      {(q.stimulusTitle || parts.stimulus || q.imageUrl) && (
                        <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2">
                          {q.stimulusTitle && (
                            <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
                              {q.stimulusTitle}
                            </p>
                          )}
                          {parts.stimulus && (
                            <div className="text-sm text-slate-700 leading-relaxed">
                              <MathText text={parts.stimulus} />
                            </div>
                          )}
                          {q.imageUrl && (
                            <img
                              src={resolveImageUrl(q.imageUrl)}
                              alt="Stimulus soal"
                              className="max-h-64 rounded-lg border border-slate-200 object-contain"
                            />
                          )}
                        </div>
                      )}

                      <div className="text-sm sm:text-base font-medium text-slate-900 leading-relaxed">
                        <MathText text={parts.question} />
                      </div>

                      {q.type === 'BS' ? (
                        <div className="overflow-x-auto border border-slate-200 rounded-xl">
                          <table className="w-full text-left border-collapse">
                            <thead className="bg-slate-50 text-xs font-semibold text-slate-600">
                              <tr>
                                <th className="px-3 py-2 w-10 text-center">No</th>
                                <th className="px-3 py-2">Pernyataan</th>
                                <th className="px-3 py-2 text-center w-24">
                                  <MathText text={cat0} />
                                </th>
                                <th className="px-3 py-2 text-center w-24">
                                  <MathText text={cat1} />
                                </th>
                              </tr>
                            </thead>
                            <tbody>
                              {getOptionOrder(q).map((origIdx, displayIdx) => {
                                const stmt = q.options[origIdx];
                                const curVal = Array.isArray(answers[q.id]) ? answers[q.id][origIdx] : null;
                                return (
                                  <tr key={origIdx} className="border-t border-slate-200">
                                    <td className="px-3 py-2.5 text-center text-xs font-semibold text-slate-500">
                                      {displayIdx + 1}
                                    </td>
                                    <td className="px-3 py-2.5 text-sm text-slate-700">
                                      <MathText text={stmt} />
                                    </td>
                                    {[0, 1].map((catVal) => (
                                      <td key={catVal} className="px-3 py-2.5 text-center">
                                        <input
                                          type="radio"
                                          name={`${q.id}-stmt-${origIdx}`}
                                          checked={curVal === catVal}
                                          onChange={() => handleSelectAnswer(q, origIdx, catVal)}
                                          className="w-4 h-4 text-indigo-600 cursor-pointer"
                                        />
                                      </td>
                                    ))}
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {getOptionOrder(q).map((origIdx, displayIdx) => {
                            const opt = q.options[origIdx];
                            const selected = Array.isArray(answers[q.id]) && answers[q.id].includes(origIdx);
                            const letter = String.fromCharCode(65 + displayIdx);
                            return (
                              <button
                                key={origIdx}
                                type="button"
                                onClick={() => handleSelectAnswer(q, origIdx)}
                                className={`w-full text-left flex items-start gap-3 p-3 rounded-xl border transition ${
                                  selected
                                    ? 'border-indigo-500 bg-indigo-50 text-indigo-900'
                                    : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                                }`}
                              >
                                <span
                                  className={`inline-flex items-center justify-center w-6 h-6 rounded-full text-xs font-bold shrink-0 ${
                                    selected ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600'
                                  }`}
                                >
                                  {letter}
                                </span>
                                <MathText text={opt} className="text-sm flex-1" />
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={isSubmittingExam}
                  onClick={() =>
                    pendingSubmitError
                      ? handleFinalizeExam(isTimeExpiredLock)
                      : setConfirmSubmitModal(true)
                  }
                  className="px-6 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-sm font-bold shadow-sm"
                >
                  {isSubmittingExam
                    ? 'Mengirim Jawaban...'
                    : pendingSubmitError
                    ? 'Coba Kirim Ulang Jawaban'
                    : 'Selesai & Kumpulkan Jawaban'}
                </button>
              </div>
            </div>
          ) : (
            /* DASHBOARD PESERTA */
            <div className="space-y-6">
              <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h1 className="text-lg font-bold text-slate-900">
                    Dashboard Peserta — {loggedInParticipant.name}
                  </h1>
                  <p className="text-xs text-slate-500">
                    {loggedInParticipant.school} • Jenjang {loggedInParticipant.level} • @{loggedInParticipant.username}
                  </p>
                </div>
                <span className="text-xs px-3 py-1.5 rounded-full bg-indigo-50 text-indigo-700 font-semibold">
                  Waktu Perangkat: {nowTick.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>

              <div className="space-y-3">
                <h2 className="text-sm font-bold text-slate-800 uppercase tracking-wide">
                  Event Ujian Anda
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {myParticipantRecords.map((rec) => {
                    const ev = eventMap[rec.eventId];
                    const schedState = getScheduleStatus(rec.schedule, nowTick);
                    const localCache = localCacheByRecordId[rec.id];
                    const hasPendingSubmit = Boolean(localCache?.pendingSubmit && !rec.submitted);
                    const hasLocalProgress = Boolean(localCache && !localCache.pendingSubmit && !rec.submitted);
                    const canStart =
                      ev?.status === 'Active' &&
                      rec.approved &&
                      rec.active !== false &&
                      !rec.submitted &&
                      schedState === 'ACTIVE';
                    const effectiveQCount = getEffectiveQuestionCount(
                      countValidSelectedQuestions(ev),
                      ev?.settings
                    );

                    return (
                      <div key={rec.id} className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h3 className="font-bold text-slate-900">{ev?.name || rec.eventId}</h3>
                            <p className="text-xs text-slate-500">
                              Durasi: {ev?.settings?.durationMinutes || 60} menit • {effectiveQCount} soal
                            </p>
                          </div>
                          {rec.submitted ? (
                            <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-700">
                              Selesai
                            </span>
                          ) : hasPendingSubmit ? (
                            <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-rose-100 text-rose-700">
                              Belum Terkirim
                            </span>
                          ) : hasLocalProgress ? (
                            <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-indigo-100 text-indigo-700">
                              Cache Lokal Tersedia
                            </span>
                          ) : rec.approved ? (
                            <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-indigo-100 text-indigo-700">
                              Disetujui
                            </span>
                          ) : (
                            <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-100 text-amber-700">
                              Menunggu Persetujuan
                            </span>
                          )}
                        </div>

                        {ev?.infographicUrl && (
                          <InfographicThumbnail
                            url={ev.infographicUrl}
                            alt={`Infografis ${ev.name}`}
                            className="h-36"
                            onClick={() =>
                              setInfographicModal({
                                title: ev.name,
                                url: ev.infographicUrl,
                                description: ev.description || '',
                              })
                            }
                          />
                        )}

                        {ev?.description && (
                          <p className="text-xs text-slate-600 whitespace-pre-line leading-relaxed">
                            {ev.description}
                          </p>
                        )}

                        <div className="bg-slate-50 rounded-xl p-3 text-xs space-y-1 text-slate-600">
                          <p>
                            <strong>Jadwal:</strong>{' '}
                            {rec.schedule
                              ? `${formatDateIndo(rec.schedule.date)} • ${rec.schedule.session} (${rec.schedule.timeRange})`
                              : 'Belum dijadwalkan oleh Admin'}
                          </p>
                          {rec.submitted && ev?.settings?.showScore !== false && (
                            <p className="text-emerald-700 font-bold text-sm pt-1">
                              Nilai Akhir: {rec.score ?? 0}
                            </p>
                          )}
                          {hasPendingSubmit && (
                            <p className="text-rose-700 font-semibold pt-1">
                              Jawaban ujian sudah tersimpan di browser ini namun belum diterima server. Klik tombol Kirim Ulang di bawah.
                            </p>
                          )}
                          {hasLocalProgress && (
                            <p className="text-indigo-700 font-semibold pt-1 flex items-center gap-1">
                              <HardDrive className="w-3.5 h-3.5 shrink-0" /> Paket soal ({localCache.questions.length} soal) &amp; jawaban sementara aman di perangkat ini.
                            </p>
                          )}
                        </div>

                        <div className="flex flex-wrap gap-2 pt-1">
                          {rec.submitted ? (
                            <button
                              type="button"
                              onClick={() => openParticipantProofPrint(rec)}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold"
                            >
                              <Printer className="w-3.5 h-3.5" /> Cetak Bukti Ujian
                            </button>
                          ) : hasPendingSubmit ? (
                            <button
                              type="button"
                              disabled={isRetryingDashboardId === rec.id}
                              onClick={() => handleRetryPendingSubmitFromDashboard(rec, localCache)}
                              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-bold shadow-xs"
                            >
                              {isRetryingDashboardId === rec.id ? (
                                <RefreshCw className="w-4 h-4 animate-spin" />
                              ) : (
                                <Send className="w-4 h-4" />
                              )}
                              {isRetryingDashboardId === rec.id
                                ? 'Mengirim...'
                                : 'Kirim Ulang Jawaban Tertunda'}
                            </button>
                          ) : canStart ? (
                            <button
                              type="button"
                              disabled={isPreparingExam}
                              onClick={() => handleOpenVerifyOrResume(rec)}
                              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold shadow-xs"
                            >
                              <ShieldCheck className="w-4 h-4" />
                              {hasLocalProgress
                                ? 'Lanjutkan Ujian'
                                : 'Verifikasi Data & Mulai Ujian'}
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled
                              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-100 text-slate-400 text-xs font-semibold cursor-not-allowed"
                            >
                              <Lock className="w-3.5 h-3.5" />
                              {!rec.approved
                                ? 'Menunggu Validasi Admin'
                                : schedState === 'UPCOMING'
                                ? 'Belum Masuk Waktu Sesi'
                                : schedState === 'ENDED'
                                ? 'Waktu Sesi Telah Berakhir'
                                : 'Menunggu Jadwal Sesi'}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Event Aktif Lainnya */}
              {activeEvents.filter((ev) => !myRegisteredEventIds.has(ev.id)).length > 0 && (
                <div className="space-y-3">
                  <h2 className="text-sm font-bold text-slate-800 uppercase tracking-wide">
                    Event Aktif Lainnya
                  </h2>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {activeEvents
                      .filter((ev) => !myRegisteredEventIds.has(ev.id))
                      .map((ev) => {
                        const closed = isRegistrationClosed(ev, todayISO);
                        return (
                          <div
                            key={ev.id}
                            className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3"
                          >
                            {ev.infographicUrl && (
                              <InfographicThumbnail
                                url={ev.infographicUrl}
                                alt={`Infografis ${ev.name}`}
                                className="h-32"
                                onClick={() =>
                                  setInfographicModal({
                                    title: ev.name,
                                    url: ev.infographicUrl,
                                    description: ev.description || '',
                                  })
                                }
                              />
                            )}
                            <div className="flex items-start justify-between gap-3">
                              <div className="space-y-1">
                                <h3 className="font-bold text-sm text-slate-900">{ev.name}</h3>
                                <p className="text-xs text-slate-500">
                                  Batas daftar: {formatDateIndo(ev.registrationDeadline)}
                                </p>
                                {ev.description && (
                                  <p className="text-xs text-slate-600 line-clamp-2 whitespace-pre-line">
                                    {ev.description}
                                  </p>
                                )}
                              </div>
                              <button
                                type="button"
                                disabled={closed}
                                onClick={() => handleRegisterOtherEvent(ev)}
                                className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-semibold shrink-0"
                              >
                                {closed ? 'Ditutup' : 'Daftar'}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                  </div>
                </div>
              )}
            </div>
          )
        ) : (
          /* =============================================================== */
          /* TAB PUBLIK, MENTOR, DAN ADMIN                                   */
          /* =============================================================== */
          <>
            {/* TAB 1: PORTAL INFORMASI */}
            {activeTab === 'pengumuman' && (
              <div className="space-y-6">
                <section className="bg-gradient-to-r from-indigo-600 to-violet-600 text-white rounded-2xl p-6 shadow-sm flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h1 className="text-xl sm:text-2xl font-bold">
                      Portal Informasi Tes-Q — Digital Assessment Platform
                    </h1>
                    <p className="text-indigo-100 text-sm mt-1">
                      Pantau jadwal sesi aktif, infografis &amp; deskripsi event, serta peringkat hasil ujian secara hemat kuota &amp; cepat.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={isLoadingPublic}
                    onClick={() => loadPublicData({ showToast: true })}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/30 text-white text-xs font-semibold shrink-0"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isLoadingPublic ? 'animate-spin' : ''}`} />
                    Muat Ulang
                  </button>
                </section>

                {/* Daftar Event Aktif */}
                <section className="space-y-3">
                  <h2 className="text-sm font-bold text-slate-800 flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-indigo-600" /> Event Aktif Saat Ini
                  </h2>
                  {activeEvents.length === 0 ? (
                    <div className="bg-white border border-slate-200 rounded-2xl p-6 text-center text-sm text-slate-500">
                      {firestoreStatus === 'connecting'
                        ? 'Memuat daftar event aktif...'
                        : 'Belum ada event aktif saat ini.'}
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {activeEvents.map((ev) => {
                        const closed = isRegistrationClosed(ev, todayISO);
                        return (
                          <div key={ev.id} className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-3 flex flex-col">
                            {ev.infographicUrl && (
                              <InfographicThumbnail
                                url={ev.infographicUrl}
                                alt={`Infografis ${ev.name}`}
                                className="h-48"
                                onClick={() =>
                                  setInfographicModal({
                                    title: ev.name,
                                    url: ev.infographicUrl,
                                    description: ev.description || '',
                                  })
                                }
                              />
                            )}
                            <div className="flex items-start justify-between gap-2">
                              <h3 className="font-bold text-slate-900">{ev.name}</h3>
                              <span
                                className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold shrink-0 ${
                                  closed ? 'bg-rose-100 text-rose-700' : 'bg-emerald-100 text-emerald-700'
                                }`}
                              >
                                {closed ? 'Pendaftaran Tutup' : 'Pendaftaran Buka'}
                              </span>
                            </div>
                            {ev.description && (
                              <p className="text-xs text-slate-600 leading-relaxed whitespace-pre-line">
                                {ev.description}
                              </p>
                            )}
                            <div className="pt-3 mt-auto border-t border-slate-100 space-y-2.5">
                              <div className="space-y-1">
                                <p className="text-xs text-slate-600">
                                  Pelaksanaan: {formatDateIndo(ev.startDate)} – {formatDateIndo(ev.endDate)}
                                </p>
                                <p className="text-xs text-slate-500">
                                  Batas Daftar: <strong>{formatDateIndo(ev.registrationDeadline)}</strong> • Durasi:{' '}
                                  {ev.settings?.durationMinutes || 60} menit
                                </p>
                              </div>
                              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                                {ev.infographicUrl ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setInfographicModal({
                                        title: ev.name,
                                        url: ev.infographicUrl,
                                        description: ev.description || '',
                                      })
                                    }
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-indigo-200 bg-indigo-50 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 transition"
                                  >
                                    <ImageIcon className="w-3.5 h-3.5" /> Lihat Infografis
                                  </button>
                                ) : (
                                  <span />
                                )}
                                <button
                                  type="button"
                                  disabled={closed}
                                  onClick={() => {
                                    setRegForm((prev) => ({ ...prev, eventId: ev.id }));
                                    setActiveTab('pendaftaran');
                                    window.scrollTo({ top: 0, behavior: 'smooth' });
                                  }}
                                  className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition ${
                                    closed
                                      ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                                      : 'bg-indigo-600 hover:bg-indigo-700 text-white shadow-xs'
                                  }`}
                                >
                                  {closed ? (
                                    <>
                                      <Lock className="w-3.5 h-3.5" /> Pendaftaran Tutup
                                    </>
                                  ) : (
                                    <>
                                      <UserPlus className="w-3.5 h-3.5" /> Daftar Sekarang
                                    </>
                                  )}
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>

                {/* Jadwal Peserta Aktif (dari public_snapshots) */}
                <section className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="font-bold text-slate-900 flex items-center gap-2">
                        <Clock className="w-4 h-4 text-indigo-600" /> Jadwal Sesi Peserta (Event Aktif)
                      </h2>
                      {infoEventFilter !== 'ALL' && publicSnapshots[infoEventFilter]?.publishedAt && (
                        <p className="text-[11px] text-slate-400 mt-0.5">
                          Terakhir dipublikasikan:{' '}
                          {new Date(publicSnapshots[infoEventFilter].publishedAt).toLocaleString('id-ID')}
                        </p>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={openSchedulePrint}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold hover:bg-slate-50"
                      >
                        <Printer className="w-3.5 h-3.5" /> Cetak PDF
                      </button>
                      <button
                        type="button"
                        onClick={exportScheduleCsv}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold hover:bg-slate-50"
                      >
                        <Download className="w-3.5 h-3.5" /> CSV
                      </button>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <select
                      value={infoEventFilter}
                      onChange={(e) => {
                        setInfoEventFilter(e.target.value);
                        setInfoSchedulePage(1);
                      }}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                    >
                      <option value="ALL">Semua Event Aktif</option>
                      {activeEvents.map((ev) => (
                        <option key={ev.id} value={ev.id}>
                          {ev.name}
                        </option>
                      ))}
                    </select>
                    <div className="relative flex-1 min-w-[200px]">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                      <input
                        type="text"
                        value={infoScheduleSearch}
                        onChange={(e) => {
                          setInfoScheduleSearch(e.target.value);
                          setInfoSchedulePage(1);
                        }}
                        placeholder="Cari nama, sekolah, atau sesi..."
                        className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 text-xs"
                      />
                    </div>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left border-collapse">
                      <thead className="bg-slate-50 text-slate-600 font-semibold">
                        <tr>
                          <th className="p-2.5">Nama Peserta</th>
                          <th className="p-2.5">Sekolah</th>
                          <th className="p-2.5">Event</th>
                          <th className="p-2.5">Tanggal</th>
                          <th className="p-2.5">Sesi &amp; Jam</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {pagedInfoSchedules.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="p-4 text-center text-slate-400">
                              {hasAnyPublishedSnapshot
                                ? 'Belum ada jadwal peserta pada filter ini.'
                                : 'Jadwal publik belum dipublikasikan oleh Admin (login Admin → klik "Publikasikan ke Portal").'}
                            </td>
                          </tr>
                        ) : (
                          pagedInfoSchedules.map((p) => (
                            <tr key={`${p.eventId}-${p.id}`}>
                              <td className="p-2.5 font-semibold text-slate-800">{p.name}</td>
                              <td className="p-2.5 text-slate-600">{p.school}</td>
                              <td className="p-2.5 text-slate-600">{eventMap[p.eventId]?.name || p.eventId}</td>
                              <td className="p-2.5">{formatDateIndo(p.date)}</td>
                              <td className="p-2.5">
                                <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 font-semibold">
                                  {p.session} ({p.timeRange})
                                </span>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                  <PaginationBar
                    page={Math.min(infoSchedulePage, infoScheduleTotalPages)}
                    totalPages={infoScheduleTotalPages}
                    onPageChange={setInfoSchedulePage}
                    totalItems={filteredInfoSchedules.length}
                    pageSize={INFO_PAGE_SIZE}
                  />
                </section>

                {/* Peringkat Event Aktif (dari public_snapshots) */}
                <section className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h2 className="font-bold text-slate-900 flex items-center gap-2">
                      <Award className="w-4 h-4 text-amber-500" /> Peringkat &amp; Hasil Ujian (Event Aktif)
                    </h2>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          openRankingPrint(
                            filteredInfoRanks,
                            infoRankEventFilter === 'ALL'
                              ? 'Semua Event Aktif'
                              : eventMap[infoRankEventFilter]?.name || 'Event Aktif'
                          )
                        }
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold hover:bg-slate-50"
                      >
                        <Printer className="w-3.5 h-3.5" /> Cetak PDF
                      </button>
                      <button
                        type="button"
                        onClick={() => exportRankingCsv(filteredInfoRanks, 'peringkat-tes-q')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold hover:bg-slate-50"
                      >
                        <Download className="w-3.5 h-3.5" /> CSV
                      </button>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <select
                      value={infoRankEventFilter}
                      onChange={(e) => {
                        setInfoRankEventFilter(e.target.value);
                        setInfoRankPage(1);
                      }}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                    >
                      <option value="ALL">Semua Event Aktif</option>
                      {activeEvents.map((ev) => (
                        <option key={ev.id} value={ev.id}>
                          {ev.name}
                        </option>
                      ))}
                    </select>
                    <div className="relative flex-1 min-w-[200px]">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                      <input
                        type="text"
                        value={infoRankSearch}
                        onChange={(e) => {
                          setInfoRankSearch(e.target.value);
                          setInfoRankPage(1);
                        }}
                        placeholder="Cari peserta atau sekolah..."
                        className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 text-xs"
                      />
                    </div>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left border-collapse">
                      <thead className="bg-slate-50 text-slate-600 font-semibold">
                        <tr>
                          <th className="p-2.5 w-16">Rank</th>
                          <th className="p-2.5">Nama Peserta</th>
                          <th className="p-2.5">Sekolah</th>
                          <th className="p-2.5">Event</th>
                          <th className="p-2.5 text-right">Nilai</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {pagedInfoRanks.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="p-4 text-center text-slate-400">
                              {hasAnyPublishedSnapshot
                                ? 'Belum ada hasil ujian pada filter ini.'
                                : 'Peringkat publik belum dipublikasikan oleh Admin.'}
                            </td>
                          </tr>
                        ) : (
                          pagedInfoRanks.map((r) => (
                            <tr key={`${r.eventId}-${r.id}`}>
                              <td className="p-2.5 font-bold text-indigo-700">#{r.rank}</td>
                              <td className="p-2.5 font-semibold text-slate-800">{r.name}</td>
                              <td className="p-2.5 text-slate-600">{r.school}</td>
                              <td className="p-2.5 text-slate-600">{eventMap[r.eventId]?.name || r.eventId}</td>
                              <td className="p-2.5 text-right font-bold text-emerald-700">{r.score ?? 0}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                  <PaginationBar
                    page={Math.min(infoRankPage, infoRankTotalPages)}
                    totalPages={infoRankTotalPages}
                    onPageChange={setInfoRankPage}
                    totalItems={filteredInfoRanks.length}
                    pageSize={INFO_PAGE_SIZE}
                  />
                </section>
              </div>
            )}

            {/* TAB 2: PENDAFTARAN PESERTA */}
            {activeTab === 'pendaftaran' && (
              <div className="max-w-2xl mx-auto bg-white border border-slate-200 rounded-2xl p-6 shadow-xs space-y-4">
                <div>
                  <h1 className="text-lg font-bold text-slate-900">Formulir Pendaftaran Peserta</h1>
                  <p className="text-xs text-slate-500">
                    Pilih event aktif yang masih dibuka, pelajari deskripsi &amp; infografisnya, lalu isi identitas Anda dengan benar.
                  </p>
                </div>

                {activeEvents.length === 0 ? (
                  <div className="p-4 rounded-xl bg-amber-50 text-amber-800 text-xs">
                    Belum ada event aktif yang membuka pendaftaran saat ini.
                  </div>
                ) : (
                  <form onSubmit={handleRegisterParticipant} className="space-y-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Pilih Event Ujian
                      </label>
                      <select
                        value={regForm.eventId}
                        onChange={(e) => setRegForm({ ...regForm, eventId: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                      >
                        {activeEvents.map((ev) => {
                          const closed = isRegistrationClosed(ev, todayISO);
                          return (
                            <option key={ev.id} value={ev.id}>
                              {ev.name}{' '}
                              {closed
                                ? '(Pendaftaran Tutup)'
                                : `(s.d. ${formatDateIndo(ev.registrationDeadline)})`}
                            </option>
                          );
                        })}
                      </select>
                    </div>

                    {selectedRegEvent && (selectedRegEvent.infographicUrl || selectedRegEvent.description) && (
                      <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2.5">
                        <p className="text-[11px] font-bold uppercase tracking-wide text-indigo-700">
                          Informasi Event Terpilih
                        </p>
                        {selectedRegEvent.infographicUrl && (
                          <InfographicThumbnail
                            url={selectedRegEvent.infographicUrl}
                            alt={`Infografis ${selectedRegEvent.name}`}
                            className="h-44"
                            onClick={() =>
                              setInfographicModal({
                                title: selectedRegEvent.name,
                                url: selectedRegEvent.infographicUrl,
                                description: selectedRegEvent.description || '',
                              })
                            }
                          />
                        )}
                        {selectedRegEvent.description && (
                          <p className="text-xs text-slate-600 whitespace-pre-line leading-relaxed">
                            {selectedRegEvent.description}
                          </p>
                        )}
                      </div>
                    )}

                    {isRegistrationClosed(selectedRegEvent, todayISO) && (
                      <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
                        Batas pendaftaran untuk event ini telah berakhir. Silakan pilih event lain yang masih dibuka.
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Lengkap *</label>
                        <input
                          type="text"
                          required
                          value={regForm.name}
                          onChange={(e) => setRegForm({ ...regForm, name: e.target.value })}
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                          placeholder="Nama lengkap siswa"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Jenis Kelamin</label>
                        <select
                          value={regForm.gender}
                          onChange={(e) => setRegForm({ ...regForm, gender: e.target.value })}
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                        >
                          <option value="Laki-laki">Laki-laki</option>
                          <option value="Perempuan">Perempuan</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Jenjang</label>
                        <select
                          value={regForm.level}
                          onChange={(e) => setRegForm({ ...regForm, level: e.target.value })}
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                        >
                          <option value="SD">SD / MI</option>
                          <option value="SMP">SMP / MTs</option>
                          <option value="SMA">SMA / MA / SMK</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Asal Sekolah</label>
                        <input
                          type="text"
                          value={regForm.school}
                          onChange={(e) => setRegForm({ ...regForm, school: e.target.value })}
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                          placeholder="Contoh: SMPN 1 Yogyakarta"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Email</label>
                        <input
                          type="email"
                          value={regForm.email}
                          onChange={(e) => setRegForm({ ...regForm, email: e.target.value })}
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                          placeholder="email@sekolah.sch.id"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Username Login *</label>
                        <input
                          type="text"
                          required
                          value={regForm.username}
                          onChange={(e) => setRegForm({ ...regForm, username: e.target.value })}
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                          placeholder="huruf kecil tanpa spasi"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Password *</label>
                        <input
                          type="password"
                          required
                          value={regForm.password}
                          onChange={(e) => setRegForm({ ...regForm, password: e.target.value })}
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                          placeholder="Minimal 3 karakter"
                        />
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={isRegistering || isRegistrationClosed(selectedRegEvent, todayISO)}
                      className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white text-sm font-bold"
                    >
                      {isRegistering ? 'Menyimpan ke Server...' : 'Daftar Sekarang'}
                    </button>
                  </form>
                )}
              </div>
            )}

            {/* TAB 3: LOGIN PESERTA */}
            {activeTab === 'peserta' && (
              <div className="max-w-md mx-auto bg-white border border-slate-200 rounded-2xl p-6 shadow-xs space-y-4">
                <div className="text-center space-y-1">
                  <div className="w-11 h-11 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center mx-auto">
                    <UserCheck className="w-6 h-6" />
                  </div>
                  <h1 className="text-lg font-bold text-slate-900">Login Peserta</h1>
                  <p className="text-xs text-slate-500">
                    Masukkan username dan password yang telah didaftarkan.
                  </p>
                </div>
                <form onSubmit={handleParticipantLogin} className="space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Username</label>
                    <input
                      type="text"
                      required
                      value={participantLoginForm.username}
                      onChange={(e) =>
                        setParticipantLoginForm({ ...participantLoginForm, username: e.target.value })
                      }
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                      placeholder="Masukkan username"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Password</label>
                    <input
                      type="password"
                      required
                      value={participantLoginForm.password}
                      onChange={(e) =>
                        setParticipantLoginForm({ ...participantLoginForm, password: e.target.value })
                      }
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                      placeholder="Masukkan password"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={isLoggingIn}
                    className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-sm font-bold"
                  >
                    {isLoggingIn ? 'Memverifikasi...' : 'Masuk sebagai Peserta'}
                  </button>
                </form>
              </div>
            )}

            {/* TAB 4: PANEL MENTOR */}
            {activeTab === 'mentor' &&
              (!loggedInMentor ? (
                <div className="max-w-md mx-auto bg-white border border-slate-200 rounded-2xl p-6 shadow-xs space-y-4">
                  <div className="text-center space-y-1">
                    <div className="w-11 h-11 rounded-2xl bg-violet-50 text-violet-600 flex items-center justify-center mx-auto">
                      <FileText className="w-6 h-6" />
                    </div>
                    <h1 className="text-lg font-bold text-slate-900">Login Panel Mentor</h1>
                    {firestoreStatus === 'local' && (
                      <p className="text-[11px] text-slate-500">
                        Simulasi Lokal: <code>mentor</code> / <code>mentor123</code>
                      </p>
                    )}
                  </div>
                  <form onSubmit={handleMentorLogin} className="space-y-3">
                    <input
                      type="text"
                      required
                      value={mentorLoginForm.username}
                      onChange={(e) => setMentorLoginForm({ ...mentorLoginForm, username: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                      placeholder="Username Mentor"
                    />
                    <input
                      type="password"
                      required
                      value={mentorLoginForm.password}
                      onChange={(e) => setMentorLoginForm({ ...mentorLoginForm, password: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                      placeholder="Password Mentor"
                    />
                    <button
                      type="submit"
                      disabled={isLoggingIn}
                      className="w-full py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white text-sm font-bold"
                    >
                      {isLoggingIn ? 'Memverifikasi...' : 'Masuk Panel Mentor'}
                    </button>
                  </form>
                </div>
              ) : (
                <div className="space-y-6">
                  <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h1 className="font-bold text-slate-900">
                        Panel Mentor — {loggedInMentor.name || loggedInMentor.username}
                      </h1>
                      <p className="text-xs text-slate-500">
                        Kelola Bank Soal LaTeX, pengaturan ujian, &amp; terbitkan paket soal (1 dokumen/event agar hemat kuota 1.000 peserta).
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={isLoadingMentor}
                        onClick={() => loadMentorData({ showToast: true })}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${isLoadingMentor ? 'animate-spin' : ''}`} />
                        Muat Ulang
                      </button>
                      <button
                        type="button"
                        onClick={() => setLoggedInMentor(null)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-50 text-rose-700 text-xs font-semibold"
                      >
                        <LogOut className="w-3.5 h-3.5" /> Keluar Mentor
                      </button>
                    </div>
                  </div>

                  {/* Pengaturan Event Mentor + Penerbitan Paket Soal */}
                  {managedEvent && (
                    <section className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <h2 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                          <Settings className="w-4 h-4 text-violet-600" /> Pengaturan Ujian &amp; Paket Soal per Event
                        </h2>
                        <button
                          type="button"
                          disabled={isPublishingPacket}
                          onClick={() => handlePublishPacket(managedEvent.id)}
                          className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold shadow-xs transition ${
                            isManagedPacketDirty || !managedPacketMeta
                              ? 'bg-amber-600 hover:bg-amber-700 text-white'
                              : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                          }`}
                        >
                          {isPublishingPacket ? (
                            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Package className="w-3.5 h-3.5" />
                          )}
                          {isPublishingPacket ? 'Menerbitkan...' : 'Terbitkan Paket Soal'}
                        </button>
                      </div>

                      {/* Status Paket Soal Bundel */}
                      <div
                        className={`rounded-xl px-3.5 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2 border ${
                          isManagedPacketDirty
                            ? 'bg-amber-50 border-amber-200 text-amber-900'
                            : managedPacketMeta
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                            : 'bg-slate-50 border-slate-200 text-slate-700'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <Package className="w-4 h-4 shrink-0" />
                          {isManagedPacketDirty ? (
                            <span>
                              <strong>Ada perubahan belum diterbitkan!</strong> Klik{' '}
                              <strong>Terbitkan Paket Soal</strong> agar peserta mengunduh versi terbaru (1 read/peserta).
                            </span>
                          ) : managedPacketMeta ? (
                            <span>
                              Paket aktif: <strong>{managedPacketMeta.questionCount} soal</strong> (
                              {(managedPacketMeta.sizeBytes / 1024).toFixed(1)} KB) • Diperbarui:{' '}
                              {managedPacketMeta.updatedAt
                                ? new Date(managedPacketMeta.updatedAt).toLocaleString('id-ID')
                                : '-'}
                            </span>
                          ) : (
                            <span>
                              Paket soal belum diterbitkan untuk event ini. Setelah memilih soal, klik{' '}
                              <strong>Terbitkan Paket Soal</strong> agar skala 1.000 peserta super hemat kuota.
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                        <div>
                          <label className="block text-xs font-semibold text-slate-600 mb-1">Pilih Event</label>
                          <select
                            value={managedEvent.id}
                            onChange={(e) => setManageEventId(e.target.value)}
                            className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
                          >
                            {events.map((ev) => (
                              <option key={ev.id} value={ev.id}>
                                {ev.name} ({ev.status})
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-600 mb-1">
                            Durasi Ujian (Menit)
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={600}
                            value={managedEvent.settings?.durationMinutes ?? 60}
                            onChange={(e) =>
                              updateEventSettings(managedEvent.id, {
                                durationMinutes: Math.max(1, Number(e.target.value || 60)),
                              })
                            }
                            className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-600 mb-1">
                            Soal Ditampilkan (<em>n</em> dari {managedSelectedCount} dipilih)
                          </label>
                          <div className="flex items-center gap-1.5">
                            <input
                              type="number"
                              min={0}
                              max={500}
                              value={managedDisplayLimit > 0 ? managedDisplayLimit : ''}
                              placeholder={`Semua (${managedSelectedCount})`}
                              onChange={(e) => {
                                const raw = e.target.value;
                                if (raw === '') {
                                  updateEventSettings(managedEvent.id, { displayQuestionCount: 0 });
                                  return;
                                }
                                const parsed = Math.floor(Number(raw));
                                if (Number.isNaN(parsed)) return;
                                updateEventSettings(managedEvent.id, {
                                  displayQuestionCount: Math.max(0, Math.min(500, parsed)),
                                });
                              }}
                              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                            />
                            {managedDisplayLimit > 0 && (
                              <button
                                type="button"
                                onClick={() =>
                                  updateEventSettings(managedEvent.id, { displayQuestionCount: 0 })
                                }
                                className="px-2.5 py-2 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-[11px] font-semibold text-slate-600 shrink-0"
                              >
                                Semua
                              </button>
                            )}
                          </div>
                          {managedDisplayLimit > managedSelectedCount && managedSelectedCount > 0 && (
                            <p className="text-[11px] text-amber-700 mt-1">
                              Nilai <em>n</em> ({managedDisplayLimit}) melebihi soal terpilih ({managedSelectedCount}), otomatis menampilkan semua {managedSelectedCount} soal.
                            </p>
                          )}
                        </div>
                        <div className="flex items-end pb-2">
                          <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={managedEvent.settings?.showScore !== false}
                              onChange={(e) =>
                                updateEventSettings(managedEvent.id, { showScore: e.target.checked })
                              }
                              className="w-4 h-4 rounded text-violet-600"
                            />
                            Tampilkan Nilai ke Peserta
                          </label>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-5 pt-3 border-t border-slate-200">
                        <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={managedEvent.settings?.shuffleQuestions !== false}
                            onChange={(e) =>
                              updateEventSettings(managedEvent.id, { shuffleQuestions: e.target.checked })
                            }
                            className="w-4 h-4 rounded text-indigo-600"
                          />
                          <Shuffle className="w-3.5 h-3.5 text-indigo-600" />
                          Acak Urutan Soal
                        </label>
                        <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={managedEvent.settings?.shuffleOptions !== false}
                            onChange={(e) =>
                              updateEventSettings(managedEvent.id, { shuffleOptions: e.target.checked })
                            }
                            className="w-4 h-4 rounded text-indigo-600"
                          />
                          Acak Opsi Jawaban / Pernyataan
                        </label>
                      </div>
                      <p className="text-[11px] text-slate-500">
                        Kosongkan (atau isi <strong>0</strong>) pada <strong>Soal Ditampilkan</strong> untuk menampilkan semua soal yang dipilih. Setiap selesai mengubah bank soal atau pengaturan event, tekan <strong>Terbitkan Paket Soal</strong> agar tersimpan ke 1 dokumen bundel <code>event_packets</code>.
                      </p>
                    </section>
                  )}

                  {/* Form Tambah / Edit Soal */}
                  <section className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="font-bold text-sm text-slate-900">
                        {editingQuestionId ? `Edit Soal (${editingQuestionId})` : 'Buat Soal Baru (Mendukung LaTeX)'}
                      </h2>
                      {editingQuestionId && (
                        <button
                          type="button"
                          onClick={() => resetQuestionForm(true)}
                          className="text-xs text-rose-600 font-semibold hover:underline"
                        >
                          Batal Edit
                        </button>
                      )}
                    </div>

                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
                        <span>
                          <strong>Quick Insert LaTeX</strong> (target aktif:{' '}
                          <span className="text-indigo-700 font-bold">
                            {activeLatexTarget.field === 'option'
                              ? `Opsi #${(activeLatexTarget.index ?? 0) + 1}`
                              : activeLatexTarget.field === 'category'
                              ? `Label Kategori #${(activeLatexTarget.index ?? 0) + 1}`
                              : activeLatexTarget.field}
                          </span>
                          )
                        </span>
                        <span>Bungkus rumus inline dengan <code>$...$</code> atau blok dengan <code>$$...$$</code></span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {LATEX_SNIPPETS.map((s) => (
                          <button
                            key={s.label}
                            type="button"
                            onClick={() => insertLatexSnippet(s.code)}
                            className="px-2 py-1 rounded-md bg-white border border-slate-300 hover:bg-indigo-50 hover:border-indigo-300 text-[11px] font-semibold text-slate-700"
                          >
                            {s.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <form onSubmit={handleAddQuestion} className="space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <input
                          type="text"
                          list="mentor-subject-suggestions"
                          value={qForm.subject}
                          onChange={(e) => setQForm({ ...qForm, subject: e.target.value })}
                          placeholder="Mata Pelajaran"
                          className="px-3 py-2 rounded-xl border border-slate-300 text-xs"
                        />
                        <input
                          type="text"
                          list="mentor-topic-suggestions"
                          value={qForm.topic}
                          onChange={(e) => setQForm({ ...qForm, topic: e.target.value })}
                          placeholder="Topik / Materi"
                          className="px-3 py-2 rounded-xl border border-slate-300 text-xs"
                        />
                        <datalist id="mentor-subject-suggestions">
                          {mentorSubjectSuggestions.map((subj) => (
                            <option key={subj} value={subj} />
                          ))}
                        </datalist>
                        <datalist id="mentor-topic-suggestions">
                          {mentorTopicSuggestions.map((topic) => (
                            <option key={topic} value={topic} />
                          ))}
                        </datalist>
                        <select
                          value={qForm.type}
                          onChange={(e) => handleQuestionTypeChange(e.target.value)}
                          className="px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white font-semibold"
                        >
                          <option value="PG">Pilihan Ganda (PG)</option>
                          <option value="PG_MULTI">PG Kompleks (Multi Jawaban)</option>
                          <option value="BS">Kategori (Benar / Salah)</option>
                        </select>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <input
                          type="text"
                          value={qForm.competency}
                          onChange={(e) => setQForm({ ...qForm, competency: e.target.value })}
                          placeholder="Kompetensi / Indikator (Opsional)"
                          className="px-3 py-2 rounded-xl border border-slate-300 text-xs"
                        />
                        <input
                          type="text"
                          value={qForm.stimulusTitle}
                          onChange={(e) => setQForm({ ...qForm, stimulusTitle: e.target.value })}
                          placeholder="Judul Stimulus (Opsional)"
                          className="px-3 py-2 rounded-xl border border-slate-300 text-xs"
                        />
                      </div>

                      <div>
                        <input
                          type="url"
                          value={qForm.imageUrl}
                          onChange={(e) => setQForm({ ...qForm, imageUrl: e.target.value })}
                          placeholder="URL Gambar Stimulus (Opsional — tautan langsung / Google Drive)"
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                        />
                        {qForm.imageUrl.trim() && (
                          <div className="mt-2 max-w-xs">
                            <img
                              src={resolveImageUrl(qForm.imageUrl)}
                              alt="Pratinjau stimulus"
                              className="max-h-36 rounded-lg border border-slate-200 object-contain bg-slate-50"
                            />
                          </div>
                        )}
                      </div>

                      <div className="space-y-1.5">
                        <label className="block text-xs font-semibold text-slate-700">
                          Stimulus (Opsional — Mendukung LaTeX)
                        </label>
                        <textarea
                          rows={3}
                          value={qForm.stimulus}
                          onFocus={() => setActiveLatexTarget({ field: 'stimulus', index: null })}
                          onChange={(e) => setQForm({ ...qForm, stimulus: e.target.value })}
                          placeholder="Tulis wacana, data, atau rumus stimulus di sini. Contoh: $$x^2 - 5x + 6 = 0$$"
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                        />
                        {hasUnwrappedLatex(qForm.stimulus) && (
                          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-800">
                            <span>
                              Terdeteksi perintah LaTeX tanpa pembatas <code>$...$</code> di Stimulus.
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setQForm((prev) => ({ ...prev, stimulus: wrapLatexText(prev.stimulus) }))
                              }
                              className="px-2 py-0.5 rounded bg-amber-600 text-white font-semibold hover:bg-amber-700"
                            >
                              Bungkus $...$
                            </button>
                          </div>
                        )}
                        {qForm.stimulus.trim() && (
                          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                            <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400 mb-1">
                              Pratinjau Stimulus
                            </p>
                            <div className="text-xs text-slate-700">
                              <MathText text={qForm.stimulus} />
                            </div>
                          </div>
                        )}
                      </div>

                      <div className="space-y-1.5">
                        <label className="block text-xs font-semibold text-slate-700">
                          Pertanyaan (Wajib — Mendukung LaTeX)
                        </label>
                        <textarea
                          rows={2}
                          required
                          value={qForm.question}
                          onFocus={() => setActiveLatexTarget({ field: 'question', index: null })}
                          onChange={(e) => setQForm({ ...qForm, question: e.target.value })}
                          placeholder="Tulis inti pertanyaan di sini. Contoh: Berapakah nilai $\sqrt{16} + 2^3$?"
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                        />
                        {hasUnwrappedLatex(qForm.question) && (
                          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-800">
                            <span>
                              Terdeteksi perintah LaTeX tanpa pembatas <code>$...$</code> di Pertanyaan.
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setQForm((prev) => ({ ...prev, question: wrapLatexText(prev.question) }))
                              }
                              className="px-2 py-0.5 rounded bg-amber-600 text-white font-semibold hover:bg-amber-700"
                            >
                              Bungkus $...$
                            </button>
                          </div>
                        )}
                        {qForm.question.trim() && (
                          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                            <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400 mb-1">
                              Pratinjau Pertanyaan
                            </p>
                            <div className="text-xs font-medium text-slate-900">
                              <MathText text={qForm.question} />
                            </div>
                          </div>
                        )}
                      </div>

                      {qForm.type === 'BS' && (
                        <div className="grid grid-cols-2 gap-3 p-3 rounded-xl bg-indigo-50/50 border border-indigo-100">
                          {[0, 1].map((catIdx) => (
                            <div key={catIdx}>
                              <label className="block text-[11px] font-semibold text-indigo-800 mb-1">
                                Label Kolom Kategori {catIdx + 1}
                              </label>
                              <input
                                type="text"
                                value={qForm.categoryLabels?.[catIdx] ?? (catIdx === 0 ? 'Benar' : 'Salah')}
                                onFocus={() => setActiveLatexTarget({ field: 'category', index: catIdx })}
                                onChange={(e) => {
                                  const nextCats = [...(qForm.categoryLabels || ['Benar', 'Salah'])];
                                  nextCats[catIdx] = e.target.value;
                                  setQForm({ ...qForm, categoryLabels: nextCats });
                                }}
                                placeholder={catIdx === 0 ? 'Benar' : 'Salah'}
                                className="w-full px-3 py-1.5 rounded-lg border border-indigo-200 bg-white text-xs"
                              />
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <label className="text-xs font-semibold text-slate-700">
                            {qForm.type === 'BS'
                              ? 'Daftar Pernyataan & Kunci Jawaban'
                              : qForm.type === 'PG_MULTI'
                              ? 'Opsi Jawaban (Centang semua jawaban benar)'
                              : 'Opsi Jawaban (Pilih satu jawaban benar)'}
                          </label>
                          <button
                            type="button"
                            disabled={qForm.options.length >= 10}
                            onClick={handleAddOption}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-[11px] font-semibold text-slate-700"
                          >
                            <Plus className="w-3.5 h-3.5" /> Tambah {qForm.type === 'BS' ? 'Pernyataan' : 'Opsi'}
                          </button>
                        </div>

                        <div className="space-y-2">
                          {qForm.options.map((opt, idx) => {
                            const letter = String.fromCharCode(65 + idx);
                            const [cat0, cat1] =
                              qForm.categoryLabels?.length === 2
                                ? qForm.categoryLabels
                                : ['Benar', 'Salah'];
                            return (
                              <div
                                key={idx}
                                className="p-2.5 rounded-xl border border-slate-200 bg-slate-50/60 space-y-1.5"
                              >
                                <div className="flex flex-wrap items-center gap-2">
                                  {qForm.type === 'PG' && (
                                    <input
                                      type="radio"
                                      name="correct-pg-option"
                                      checked={qForm.correctAnswers[0] === idx}
                                      onChange={() => setQForm({ ...qForm, correctAnswers: [idx] })}
                                      className="w-4 h-4 text-emerald-600 cursor-pointer shrink-0"
                                    />
                                  )}
                                  {qForm.type === 'PG_MULTI' && (
                                    <input
                                      type="checkbox"
                                      checked={qForm.correctAnswers.includes(idx)}
                                      onChange={() => {
                                        const cur = qForm.correctAnswers || [];
                                        const next = cur.includes(idx)
                                          ? cur.filter((v) => v !== idx)
                                          : [...cur, idx];
                                        setQForm({ ...qForm, correctAnswers: next });
                                      }}
                                      className="w-4 h-4 rounded text-emerald-600 cursor-pointer shrink-0"
                                    />
                                  )}
                                  <span className="w-6 text-center text-xs font-bold text-slate-500 shrink-0">
                                    {qForm.type === 'BS' ? `${idx + 1}.` : `${letter}.`}
                                  </span>
                                  <input
                                    type="text"
                                    value={opt}
                                    onFocus={() => setActiveLatexTarget({ field: 'option', index: idx })}
                                    onChange={(e) => {
                                      const nextOpts = [...qForm.options];
                                      nextOpts[idx] = e.target.value;
                                      setQForm({ ...qForm, options: nextOpts });
                                    }}
                                    placeholder={
                                      qForm.type === 'BS'
                                        ? `Pernyataan #${idx + 1} (mendukung LaTeX)`
                                        : `Opsi ${letter} (mendukung LaTeX)`
                                    }
                                    className="flex-1 min-w-[180px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                                  />
                                  {qForm.type === 'BS' && (
                                    <select
                                      value={qForm.correctAnswers[idx] === 1 ? 1 : 0}
                                      onChange={(e) => {
                                        const nextCorrect = qForm.options.map((_, i) =>
                                          i === idx
                                            ? Number(e.target.value)
                                            : qForm.correctAnswers[i] === 1
                                            ? 1
                                            : 0
                                        );
                                        setQForm({ ...qForm, correctAnswers: nextCorrect });
                                      }}
                                      className="px-2 py-1.5 rounded-lg border border-emerald-300 bg-emerald-50 text-emerald-800 text-[11px] font-semibold"
                                    >
                                      <option value={0}>{cat0 || 'Benar'}</option>
                                      <option value={1}>{cat1 || 'Salah'}</option>
                                    </select>
                                  )}
                                  <button
                                    type="button"
                                    disabled={qForm.options.length <= 2}
                                    onClick={() => handleRemoveOption(idx)}
                                    className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 disabled:opacity-30 shrink-0"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>

                                {hasUnwrappedLatex(opt) && (
                                  <div className="flex flex-wrap items-center justify-between gap-2 pl-8 pr-1 text-[11px] text-amber-800">
                                    <span>Terdeteksi LaTeX tanpa pembatas <code>$...$</code>.</span>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const nextOpts = [...qForm.options];
                                        nextOpts[idx] = wrapLatexText(nextOpts[idx]);
                                        setQForm({ ...qForm, options: nextOpts });
                                      }}
                                      className="px-2 py-0.5 rounded bg-amber-600 text-white font-semibold hover:bg-amber-700"
                                    >
                                      Bungkus $...$
                                    </button>
                                  </div>
                                )}

                                {opt.trim() && (opt.includes('$') || opt.includes('\\')) && (
                                  <div className="pl-8 text-xs text-slate-700">
                                    <span className="text-[10px] font-semibold uppercase text-slate-400 mr-1.5">
                                      Preview:
                                    </span>
                                    <MathText text={opt} />
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-2 pt-1">
                        <button
                          type="submit"
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          {editingQuestionId ? 'Simpan Perubahan Soal' : 'Tambah Soal ke Bank Soal'}
                        </button>
                        {editingQuestionId && (
                          <button
                            type="button"
                            onClick={() => resetQuestionForm(true)}
                            className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold hover:bg-slate-50"
                          >
                            Batal
                          </button>
                        )}
                      </div>
                    </form>
                  </section>

                  {/* Bank Soal dengan Filter, Pengelompokan, Pilih Massal & Paginasi */}
                  <section className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="font-bold text-sm text-slate-900">
                        Bank Soal ({questions.length}) — Centang untuk Memasukkan ke{' '}
                        <span className="text-violet-700">{managedEvent?.name || '-'}</span>
                      </h2>
                      {managedEvent && (
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
                          <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                            Terpilih: {managedSelectedCount} soal
                          </span>
                          <span className="px-2.5 py-0.5 rounded-full bg-violet-50 text-violet-700 border border-violet-200">
                            Cocok filter: {filteredMentorQuestions.length} soal
                          </span>
                          <span
                            className={`px-2.5 py-0.5 rounded-full border ${
                              managedEffectiveCount < managedSelectedCount
                                ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                                : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            }`}
                          >
                            {managedEffectiveCount < managedSelectedCount
                              ? `Ditampilkan: ${managedEffectiveCount} ${
                                  managedEvent.settings?.shuffleQuestions !== false
                                    ? 'soal acak'
                                    : 'soal pertama'
                                } / peserta`
                              : `Ditampilkan: Semua (${managedEffectiveCount} soal)`}
                          </span>
                        </div>
                      )}
                    </div>

                    {managedEvent && mentorSelectedBreakdown.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] bg-violet-50/60 border border-violet-100 rounded-xl px-3 py-2">
                        <span className="font-semibold text-violet-800 mr-1">
                          Komposisi terpilih:
                        </span>
                        {mentorSelectedBreakdown.map((item) => (
                          <button
                            key={item.subject}
                            type="button"
                            onClick={() => {
                              setQFilterSubject(item.subject);
                              setQFilterTopic('ALL');
                              setQFilterSelected('SELECTED');
                              setQPage(1);
                            }}
                            className="px-2 py-0.5 rounded-full bg-white border border-violet-200 text-violet-700 hover:bg-violet-100 font-semibold transition"
                          >
                            {item.subject}: {item.count}
                          </button>
                        ))}
                      </div>
                    )}

                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700">
                          <Filter className="w-3.5 h-3.5 text-violet-600" /> Filter &amp; Kelompokkan Soal
                        </span>
                        {hasActiveMentorFilter && (
                          <button
                            type="button"
                            onClick={resetMentorFilters}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-300 text-[11px] font-semibold text-slate-600 hover:bg-slate-100"
                          >
                            <RotateCcw className="w-3 h-3" /> Reset Filter
                          </button>
                        )}
                      </div>

                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                        <input
                          type="text"
                          value={qSearch}
                          onChange={(e) => {
                            setQSearch(e.target.value);
                            setQPage(1);
                          }}
                          placeholder="Cari ID soal, mapel, topik, stimulus, atau isi pertanyaan..."
                          className="w-full pl-8 pr-8 py-2 rounded-xl border border-slate-300 bg-white text-xs"
                        />
                        {qSearch && (
                          <button
                            type="button"
                            onClick={() => {
                              setQSearch('');
                              setQPage(1);
                            }}
                            className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-600"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                        <div>
                          <label className="block text-[10px] font-bold uppercase tracking-wide text-slate-500 mb-1">
                            Mata Pelajaran
                          </label>
                          <select
                            value={qFilterSubject}
                            onChange={(e) => {
                              setQFilterSubject(e.target.value);
                              setQFilterTopic('ALL');
                              setQPage(1);
                            }}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                          >
                            <option value="ALL">Semua Mapel ({questions.length})</option>
                            {mentorSubjectOptions.map((o) => (
                              <option key={o.value} value={o.value}>
                                {o.value} ({o.count})
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-[10px] font-bold uppercase tracking-wide text-slate-500 mb-1">
                            Topik / Materi
                          </label>
                          <select
                            value={qFilterTopic}
                            onChange={(e) => {
                              setQFilterTopic(e.target.value);
                              setQPage(1);
                            }}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                          >
                            <option value="ALL">
                              Semua Topik ({mentorTopicOptions.reduce((sum, o) => sum + o.count, 0)})
                            </option>
                            {mentorTopicOptions.map((o) => (
                              <option key={o.value} value={o.value}>
                                {o.label} ({o.count})
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-[10px] font-bold uppercase tracking-wide text-slate-500 mb-1">
                            Tipe Soal
                          </label>
                          <select
                            value={qFilterType}
                            onChange={(e) => {
                              setQFilterType(e.target.value);
                              setQPage(1);
                            }}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                          >
                            <option value="ALL">Semua Tipe ({questions.length})</option>
                            <option value="PG">Pilihan Ganda ({mentorTypeCounts.PG || 0})</option>
                            <option value="PG_MULTI">
                              PG Kompleks ({mentorTypeCounts.PG_MULTI || 0})
                            </option>
                            <option value="BS">Kategori / BS ({mentorTypeCounts.BS || 0})</option>
                          </select>
                        </div>

                        <div>
                          <label className="block text-[10px] font-bold uppercase tracking-wide text-slate-500 mb-1">
                            Status Pilihan
                          </label>
                          <select
                            value={qFilterSelected}
                            onChange={(e) => {
                              setQFilterSelected(e.target.value);
                              setQPage(1);
                            }}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                          >
                            <option value="ALL">Semua Status ({questions.length})</option>
                            <option value="SELECTED">
                              Sudah Dipilih ({managedSelectedCount})
                            </option>
                            <option value="UNSELECTED">
                              Belum Dipilih ({Math.max(0, questions.length - managedSelectedCount)})
                            </option>
                          </select>
                        </div>

                        <div>
                          <label className="block text-[10px] font-bold uppercase tracking-wide text-slate-500 mb-1">
                            Kelompokkan Berdasarkan
                          </label>
                          <select
                            value={qGroupBy}
                            onChange={(e) => handleChangeMentorGroupBy(e.target.value)}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-violet-700"
                          >
                            <option value="subject">Mata Pelajaran</option>
                            <option value="subject_topic">Mapel &amp; Topik</option>
                            <option value="type">Tipe Soal</option>
                            <option value="none">Tanpa Grup (Daftar Datar)</option>
                          </select>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            disabled={!managedEvent || mentorFilterSelectionStats.unselected === 0}
                            onClick={() =>
                              handleBulkSelectQuestions(
                                filteredMentorQuestions.map((q) => q.id),
                                'add',
                                'hasil filter'
                              )
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-700 disabled:bg-slate-200 disabled:text-slate-400 text-white text-[11px] font-semibold"
                          >
                            <CheckSquare className="w-3.5 h-3.5" />
                            Pilih Semua Hasil Filter
                            {mentorFilterSelectionStats.unselected > 0
                              ? ` (+${mentorFilterSelectionStats.unselected})`
                              : ''}
                          </button>
                          <button
                            type="button"
                            disabled={!managedEvent || mentorFilterSelectionStats.selected === 0}
                            onClick={() =>
                              handleBulkSelectQuestions(
                                filteredMentorQuestions.map((q) => q.id),
                                'remove',
                                'hasil filter'
                              )
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 disabled:opacity-40 text-slate-700 text-[11px] font-semibold"
                          >
                            <Square className="w-3.5 h-3.5" />
                            Lepas Hasil Filter
                            {mentorFilterSelectionStats.selected > 0
                              ? ` (-${mentorFilterSelectionStats.selected})`
                              : ''}
                          </button>
                          <button
                            type="button"
                            disabled={!managedEvent || managedSelectedCount === 0}
                            onClick={() =>
                              setDeleteConfirmTarget({
                                type: 'clear_event_questions',
                                id: managedEvent.id,
                                label: managedEvent.name,
                              })
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-50 border border-rose-200 hover:bg-rose-100 disabled:opacity-40 text-rose-700 text-[11px] font-semibold"
                          >
                            <Trash2 className="w-3.5 h-3.5" /> Kosongkan Pilihan Event
                          </button>
                        </div>

                        {qGroupBy !== 'none' ? (
                          groupedMentorQuestions.length > 0 && (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setQDefaultGroupsOpen(true);
                                  setQGroupToggles({});
                                }}
                                className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-[11px] font-semibold text-slate-700"
                              >
                                Buka Semua ({groupedMentorQuestions.length})
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setQDefaultGroupsOpen(false);
                                  setQGroupToggles({});
                                }}
                                className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-[11px] font-semibold text-slate-700"
                              >
                                Tutup Semua
                              </button>
                            </div>
                          )
                        ) : (
                          <div className="flex items-center gap-1.5 text-[11px] text-slate-600">
                            <span>Per halaman:</span>
                            <select
                              value={qPageSize}
                              onChange={(e) => {
                                setQPageSize(Number(e.target.value));
                                setQPage(1);
                              }}
                              className="px-2 py-1 rounded-lg border border-slate-300 bg-white text-xs font-semibold"
                            >
                              {[10, 25, 50].map((sz) => (
                                <option key={sz} value={sz}>
                                  {sz}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}
                      </div>
                    </div>

                    {(() => {
                      const renderMentorQuestionCard = (q) => {
                        const checked = managedSelectedIdSet.has(q.id);
                        const parts = getQuestionParts(q);
                        const topicLabel = getNormalizedTopic(q);
                        return (
                          <div
                            key={q.id}
                            className={`p-3.5 rounded-xl border transition space-y-2 ${
                              checked
                                ? 'border-violet-300 bg-violet-50/35'
                                : 'border-slate-200 bg-white hover:border-slate-300'
                            }`}
                          >
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <label className="inline-flex flex-wrap items-center gap-2 cursor-pointer text-xs font-bold text-slate-800 flex-1 min-w-[200px]">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleQuestionInEvent(q.id)}
                                  className="w-4 h-4 rounded text-violet-600 shrink-0"
                                />
                                <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-700">
                                  {q.id}
                                </span>
                                <span className="text-[11px] px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-semibold">
                                  {getNormalizedSubject(q)}
                                </span>
                                {topicLabel && (
                                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 font-medium">
                                    {topicLabel}
                                  </span>
                                )}
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-semibold">
                                  {QUESTION_TYPE_LABELS[q.type] || q.type}
                                </span>
                                {checked && (
                                  <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-violet-600 text-white font-bold">
                                    Dipilih
                                  </span>
                                )}
                              </label>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => handleEditQuestion(q)}
                                  className="p-1.5 rounded-lg text-indigo-600 hover:bg-indigo-50"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setDeleteConfirmTarget({
                                      type: 'question',
                                      id: q.id,
                                      label: `Soal ${q.id}`,
                                    })
                                  }
                                  className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                            {parts.stimulus && (
                              <div className="text-xs text-slate-600 bg-slate-50 p-2 rounded-lg line-clamp-3">
                                <MathText text={parts.stimulus} />
                              </div>
                            )}
                            <div className="text-xs font-medium text-slate-900">
                              <MathText text={parts.question} />
                            </div>
                          </div>
                        );
                      };

                      if (questions.length === 0) {
                        return (
                          <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-xs text-slate-500">
                            Belum ada soal di Bank Soal. Gunakan formulir di atas untuk menambahkan soal baru.
                          </div>
                        );
                      }

                      if (filteredMentorQuestions.length === 0) {
                        return (
                          <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center space-y-2">
                            <p className="text-xs text-slate-600 font-medium">
                              Tidak ada soal yang cocok dengan kombinasi filter saat ini.
                            </p>
                            <button
                              type="button"
                              onClick={resetMentorFilters}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-violet-50 text-violet-700 hover:bg-violet-100 text-xs font-semibold"
                            >
                              <RotateCcw className="w-3.5 h-3.5" /> Tampilkan Semua Soal
                            </button>
                          </div>
                        );
                      }

                      if (qGroupBy === 'none') {
                        return (
                          <div className="space-y-2.5">
                            {pagedMentorQuestions.map(renderMentorQuestionCard)}
                            <PaginationBar
                              page={Math.min(qPage, mentorQuestionTotalPages)}
                              totalPages={mentorQuestionTotalPages}
                              onPageChange={setQPage}
                              totalItems={filteredMentorQuestions.length}
                              pageSize={qPageSize}
                            />
                          </div>
                        );
                      }

                      return (
                        <div className="space-y-3">
                          {groupedMentorQuestions.map((grp) => {
                            const open = isMentorGroupOpen(grp.key);
                            const allSelected = grp.selectedCount === grp.items.length;
                            const groupTitle = grp.subLabel
                              ? `${grp.label} › ${grp.subLabel}`
                              : grp.label;
                            const groupLimit = qGroupExpandedCounts[grp.key] || 25;
                            const visibleItems = grp.items.slice(0, groupLimit);
                            const remaining = grp.items.length - visibleItems.length;

                            return (
                              <div
                                key={grp.key}
                                className="rounded-xl border border-slate-200 overflow-hidden bg-white"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 bg-slate-50 border-b border-slate-200">
                                  <button
                                    type="button"
                                    onClick={() => toggleMentorGroup(grp.key)}
                                    className="flex flex-wrap items-center gap-2 text-left flex-1 min-w-[180px]"
                                  >
                                    {open ? (
                                      <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
                                    ) : (
                                      <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
                                    )}
                                    {qGroupBy === 'type' ? (
                                      <Layers className="w-4 h-4 text-violet-600 shrink-0" />
                                    ) : (
                                      <FolderOpen className="w-4 h-4 text-violet-600 shrink-0" />
                                    )}
                                    <span className="text-xs font-bold text-slate-900">
                                      {grp.label}
                                      {grp.subLabel && (
                                        <span className="text-slate-500 font-semibold">
                                          {' '}
                                          › {grp.subLabel}
                                        </span>
                                      )}
                                    </span>
                                    <span className="text-[11px] px-2 py-0.5 rounded-full bg-white border border-slate-200 text-slate-600 font-semibold">
                                      {grp.items.length} soal
                                    </span>
                                    <span
                                      className={`text-[11px] px-2 py-0.5 rounded-full font-semibold ${
                                        allSelected
                                          ? 'bg-emerald-100 text-emerald-700'
                                          : grp.selectedCount > 0
                                          ? 'bg-violet-100 text-violet-700'
                                          : 'bg-slate-200/70 text-slate-500'
                                      }`}
                                    >
                                      {grp.selectedCount}/{grp.items.length} dipilih
                                    </span>
                                  </button>

                                  <div className="flex items-center gap-1.5 shrink-0">
                                    <button
                                      type="button"
                                      disabled={!managedEvent || allSelected}
                                      onClick={() =>
                                        handleBulkSelectQuestions(
                                          grp.items.map((q) => q.id),
                                          'add',
                                          `grup "${groupTitle}"`
                                        )
                                      }
                                      className="px-2.5 py-1 rounded-lg bg-violet-600 hover:bg-violet-700 disabled:bg-slate-200 disabled:text-slate-400 text-white text-[11px] font-semibold"
                                    >
                                      Pilih Grup
                                    </button>
                                    <button
                                      type="button"
                                      disabled={!managedEvent || grp.selectedCount === 0}
                                      onClick={() =>
                                        handleBulkSelectQuestions(
                                          grp.items.map((q) => q.id),
                                          'remove',
                                          `grup "${groupTitle}"`
                                        )
                                      }
                                      className="px-2.5 py-1 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 disabled:opacity-40 text-slate-700 text-[11px] font-semibold"
                                    >
                                      Lepas Grup
                                    </button>
                                  </div>
                                </div>

                                {open && (
                                  <div className="p-3 space-y-2.5 bg-slate-50/40">
                                    {visibleItems.map(renderMentorQuestionCard)}
                                    {remaining > 0 && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setQGroupExpandedCounts((prev) => ({
                                            ...prev,
                                            [grp.key]: grp.items.length,
                                          }))
                                        }
                                        className="w-full py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-violet-700"
                                      >
                                        Tampilkan {remaining} soal lainnya di grup ini
                                      </button>
                                    )}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      );
                    })()}
                  </section>
                </div>
              ))}

            {/* TAB 5: PANEL ADMINISTRATOR */}
            {activeTab === 'admin' &&
              (!loggedInAdmin ? (
                <div className="max-w-md mx-auto bg-white border border-slate-200 rounded-2xl p-6 shadow-xs space-y-4">
                  <div className="text-center space-y-1">
                    <div className="w-11 h-11 rounded-2xl bg-slate-900 text-white flex items-center justify-center mx-auto">
                      <Shield className="w-6 h-6" />
                    </div>
                    <h1 className="text-lg font-bold text-slate-900">Login Administrator</h1>
                    {firestoreStatus === 'local' && (
                      <p className="text-[11px] text-slate-500">
                        Simulasi Lokal: <code>admin</code> / <code>admin123</code>
                      </p>
                    )}
                  </div>
                  <form onSubmit={handleAdminLogin} className="space-y-3">
                    <input
                      type="text"
                      required
                      value={adminLoginForm.username}
                      onChange={(e) => setAdminLoginForm({ ...adminLoginForm, username: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                      placeholder="Username Admin"
                    />
                    <input
                      type="password"
                      required
                      value={adminLoginForm.password}
                      onChange={(e) => setAdminLoginForm({ ...adminLoginForm, password: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                      placeholder="Password Admin"
                    />
                    <button
                      type="submit"
                      disabled={isLoggingIn}
                      className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-sm font-bold"
                    >
                      {isLoggingIn ? 'Memverifikasi...' : 'Masuk Panel Administrator'}
                    </button>
                  </form>
                </div>
              ) : (
                <div className="space-y-6">
                  {/* Top Bar Admin */}
                  <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h1 className="font-bold text-slate-900">
                        Panel Administrator — {loggedInAdmin.name || loggedInAdmin.username}
                      </h1>
                      <p className="text-xs text-slate-500">
                        Data dimuat on-demand (tanpa listener global). Klik <strong>Muat Ulang Data</strong> untuk mengambil pendaftar/hasil terbaru dari Firestore.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={isLoadingAdmin}
                        onClick={() => loadAdminData({ showToast: true })}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${isLoadingAdmin ? 'animate-spin' : ''}`} />
                        Muat Ulang Data
                      </button>
                      <button
                        type="button"
                        disabled={isSeedingDemo}
                        onClick={handleSeedDemoToFirestore}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold"
                      >
                        <Database className="w-3.5 h-3.5" />
                        {isSeedingDemo ? 'Mengirim...' : 'Isi Data Demo'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setLoggedInAdmin(null)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-50 text-rose-700 text-xs font-semibold"
                      >
                        <LogOut className="w-3.5 h-3.5" /> Keluar Admin
                      </button>
                    </div>
                  </div>

                  {/* 1. KELOLA EVENT TEST */}
                  <section className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="font-bold text-sm text-slate-900">
                        1. Kelola Event Test, Infografis &amp; Deskripsi
                      </h2>
                      {editingEventId && (
                        <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700">
                          Sedang Mengedit: {editingEventId}
                        </span>
                      )}
                    </div>

                    <form onSubmit={handleSaveEvent} className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="sm:col-span-2">
                        <label className="block text-[11px] font-semibold text-slate-600 mb-0.5">
                          Nama Event Test *
                        </label>
                        <input
                          type="text"
                          required
                          value={eventForm.name}
                          onChange={(e) => setEventForm({ ...eventForm, name: e.target.value })}
                          placeholder="Contoh: Tryout Akbar ANBK & TKA SMP 2026"
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-0.5">
                          Status Event
                        </label>
                        <select
                          value={eventForm.status}
                          onChange={(e) => setEventForm({ ...eventForm, status: e.target.value })}
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
                        >
                          <option value="Active">Active (Tampil di Portal)</option>
                          <option value="Non-Active">Non-Active (Arsip)</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-0.5">Tgl Mulai</label>
                        <input
                          type="date"
                          value={eventForm.startDate}
                          onChange={(e) => setEventForm({ ...eventForm, startDate: e.target.value })}
                          className="w-full px-3 py-1.5 rounded-xl border border-slate-300 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-0.5">Tgl Selesai</label>
                        <input
                          type="date"
                          value={eventForm.endDate}
                          onChange={(e) => setEventForm({ ...eventForm, endDate: e.target.value })}
                          className="w-full px-3 py-1.5 rounded-xl border border-slate-300 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-0.5">Batas Pendaftaran</label>
                        <input
                          type="date"
                          value={eventForm.registrationDeadline}
                          onChange={(e) =>
                            setEventForm({ ...eventForm, registrationDeadline: e.target.value })
                          }
                          className="w-full px-3 py-1.5 rounded-xl border border-slate-300 text-xs"
                        />
                      </div>

                      <div className="sm:col-span-3 space-y-2">
                        <label className="block text-[11px] font-semibold text-slate-600">
                          URL Gambar Infografis / Poster Event (Opsional)
                        </label>
                        <div className="flex flex-wrap gap-2">
                          <input
                            type="url"
                            value={eventForm.infographicUrl}
                            onChange={(e) =>
                              setEventForm({ ...eventForm, infographicUrl: e.target.value })
                            }
                            placeholder="https://contoh.com/poster-event.jpg atau tautan publik Google Drive"
                            className="flex-1 min-w-[220px] px-3 py-2 rounded-xl border border-slate-300 text-xs"
                          />
                          {eventForm.infographicUrl.trim() && (
                            <button
                              type="button"
                              onClick={() => setEventForm({ ...eventForm, infographicUrl: '' })}
                              className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                            >
                              Hapus URL
                            </button>
                          )}
                        </div>
                        {eventForm.infographicUrl.trim() && (
                          <div className="max-w-sm">
                            <InfographicThumbnail
                              url={eventForm.infographicUrl}
                              alt="Pratinjau Infografis Event"
                              className="h-40"
                              onClick={() =>
                                setInfographicModal({
                                  title: eventForm.name || 'Pratinjau Infografis Event',
                                  url: eventForm.infographicUrl,
                                  description: eventForm.description || '',
                                })
                              }
                            />
                          </div>
                        )}
                      </div>

                      <div className="sm:col-span-3">
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Deskripsi Event (Opsional)
                        </label>
                        <textarea
                          rows={3}
                          value={eventForm.description}
                          onChange={(e) =>
                            setEventForm({ ...eventForm, description: e.target.value })
                          }
                          placeholder="Tulis informasi penting event: ketentuan peserta, materi, atau kontak panitia..."
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                        />
                      </div>

                      <div className="sm:col-span-3 flex flex-wrap gap-2">
                        <button
                          type="submit"
                          className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold"
                        >
                          {editingEventId ? 'Simpan Perubahan Event' : 'Tambah Event'}
                        </button>
                        {editingEventId && (
                          <button
                            type="button"
                            onClick={resetEventForm}
                            className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
                          >
                            Batal
                          </button>
                        )}
                      </div>
                    </form>

                    <div className="overflow-x-auto">
                      <table className="w-full text-xs text-left border-collapse">
                        <thead className="bg-slate-50 text-slate-600 font-semibold">
                          <tr>
                            <th className="p-2.5">Event &amp; Deskripsi</th>
                            <th className="p-2.5">Infografis</th>
                            <th className="p-2.5">Pelaksanaan</th>
                            <th className="p-2.5">Status</th>
                            <th className="p-2.5 text-right">Aksi</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {events.map((ev) => (
                            <tr key={ev.id}>
                              <td className="p-2.5 max-w-xs">
                                <p className="font-semibold text-slate-800">{ev.name}</p>
                                {ev.description ? (
                                  <p className="text-[11px] text-slate-500 line-clamp-2 mt-0.5">
                                    {ev.description}
                                  </p>
                                ) : (
                                  <p className="text-[11px] text-slate-400 italic mt-0.5">
                                    Belum ada deskripsi
                                  </p>
                                )}
                              </td>
                              <td className="p-2.5">
                                {ev.infographicUrl ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setInfographicModal({
                                        title: ev.name,
                                        url: ev.infographicUrl,
                                        description: ev.description || '',
                                      })
                                    }
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-indigo-50 text-indigo-700 hover:bg-indigo-100 font-semibold text-[11px]"
                                  >
                                    <ImageIcon className="w-3.5 h-3.5" /> Lihat
                                  </button>
                                ) : (
                                  <span className="text-[11px] text-slate-400">-</span>
                                )}
                              </td>
                              <td className="p-2.5 whitespace-nowrap">
                                {formatDateIndo(ev.startDate)} – {formatDateIndo(ev.endDate)}
                              </td>
                              <td className="p-2.5">
                                <button
                                  type="button"
                                  onClick={() => handleToggleEventStatus(ev)}
                                  className={`px-2 py-0.5 rounded-full font-bold text-[11px] ${
                                    ev.status === 'Active'
                                      ? 'bg-emerald-100 text-emerald-700'
                                      : 'bg-slate-200 text-slate-600'
                                  }`}
                                >
                                  {ev.status}
                                </button>
                              </td>
                              <td className="p-2.5 text-right space-x-1 whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => handleEditEvent(ev)}
                                  className="p-1.5 rounded-lg text-indigo-600 hover:bg-indigo-50"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setDeleteConfirmTarget({ type: 'event', id: ev.id, label: ev.name })
                                  }
                                  className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>

                  {/* 2. KELOLA & VALIDASI PESERTA */}
                  <section className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
                    <h2 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                      <Users className="w-4 h-4 text-indigo-600" /> 2. Kelola &amp; Validasi Akun Peserta ({participants.length})
                    </h2>
                    <div className="flex flex-wrap gap-2">
                      <select
                        value={adminParticipantEventFilter}
                        onChange={(e) => {
                          setAdminParticipantEventFilter(e.target.value);
                          setAdminParticipantPage(1);
                        }}
                        className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                      >
                        <option value="ALL">Semua Event</option>
                        {events.map((ev) => (
                          <option key={ev.id} value={ev.id}>
                            {ev.name}
                          </option>
                        ))}
                      </select>
                      <select
                        value={adminParticipantFilter}
                        onChange={(e) => {
                          setAdminParticipantFilter(e.target.value);
                          setAdminParticipantPage(1);
                        }}
                        className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                      >
                        <option value="ALL">Semua Status</option>
                        <option value="PENDING">Pending Persetujuan</option>
                        <option value="APPROVED">Disetujui</option>
                        <option value="INACTIVE">Non-Aktif</option>
                      </select>
                      <input
                        type="text"
                        value={adminParticipantSearch}
                        onChange={(e) => {
                          setAdminParticipantSearch(e.target.value);
                          setAdminParticipantPage(1);
                        }}
                        placeholder="Cari nama, username, sekolah..."
                        className="flex-1 min-w-[180px] px-3 py-1.5 rounded-lg border border-slate-300 text-xs"
                      />
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs text-left border-collapse">
                        <thead className="bg-slate-50 text-slate-600 font-semibold">
                          <tr>
                            <th className="p-2.5">Peserta</th>
                            <th className="p-2.5">Event</th>
                            <th className="p-2.5">Status</th>
                            <th className="p-2.5 text-right">Aksi</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {pagedAdminParticipants.map((p) => (
                            <tr key={p.id}>
                              <td className="p-2.5">
                                <p className="font-semibold text-slate-800">{p.name}</p>
                                <p className="text-[11px] text-slate-500">
                                  @{p.username} • {p.school}
                                </p>
                              </td>
                              <td className="p-2.5 text-slate-600">{eventMap[p.eventId]?.name || p.eventId}</td>
                              <td className="p-2.5 space-x-1">
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                    p.approved ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'
                                  }`}
                                >
                                  {p.approved ? 'Disetujui' : 'Pending'}
                                </span>
                                {p.active === false && (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-700">
                                    Non-Aktif
                                  </span>
                                )}
                                {p.startedAt && !p.submitted && (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-100 text-sky-700">
                                    Sedang Ujian
                                  </span>
                                )}
                                {p.submitted && (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-100 text-indigo-700">
                                    Selesai ({p.score})
                                  </span>
                                )}
                              </td>
                              <td className="p-2.5 text-right space-x-1 whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => handleToggleApproveParticipant(p)}
                                  className="px-2 py-1 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 font-semibold"
                                >
                                  {p.approved ? 'Batal ACC' : 'Setujui'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingParticipant({ ...p })}
                                  className="p-1.5 rounded-lg text-indigo-600 hover:bg-indigo-50"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleToggleActiveParticipant(p)}
                                  className="p-1.5 rounded-lg text-amber-600 hover:bg-amber-50"
                                >
                                  <Ban className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setDeleteConfirmTarget({ type: 'participant', id: p.id, label: p.name })
                                  }
                                  className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <PaginationBar
                      page={Math.min(adminParticipantPage, adminParticipantTotalPages)}
                      totalPages={adminParticipantTotalPages}
                      onPageChange={setAdminParticipantPage}
                      totalItems={filteredAdminParticipants.length}
                      pageSize={ADMIN_PAGE_SIZE}
                    />
                  </section>

                  {/* 3. GENERATE JADWAL OTOMATIS (writeBatch per 400 dokumen) */}
                  <section className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="font-bold text-sm text-slate-900">
                        3. Generate Jadwal &amp; Sesi Otomatis (writeBatch 400/batch)
                      </h2>
                      <button
                        type="button"
                        disabled={Boolean(isPublishingSnapshot[scheduleConfig.eventId])}
                        onClick={() => handlePublishPublicSnapshot(scheduleConfig.eventId)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold"
                      >
                        <Send className="w-3.5 h-3.5" />
                        {isPublishingSnapshot[scheduleConfig.eventId]
                          ? 'Mempublikasikan...'
                          : 'Publikasikan Jadwal & Peringkat ke Portal'}
                      </button>
                    </div>
                    <form onSubmit={handleGenerateSchedule} className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <div className="col-span-2">
                        <label className="block text-[11px] text-slate-500 mb-0.5">Event</label>
                        <select
                          value={scheduleConfig.eventId}
                          onChange={(e) => setScheduleConfig({ ...scheduleConfig, eventId: e.target.value })}
                          className="w-full px-3 py-1.5 rounded-xl border border-slate-300 text-xs bg-white"
                        >
                          {events.map((ev) => (
                            <option key={ev.id} value={ev.id}>
                              {ev.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-0.5">Tanggal Mulai</label>
                        <input
                          type="date"
                          value={scheduleConfig.startDate}
                          onChange={(e) => setScheduleConfig({ ...scheduleConfig, startDate: e.target.value })}
                          className="w-full px-3 py-1.5 rounded-xl border border-slate-300 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-0.5">Jam Mulai</label>
                        <input
                          type="time"
                          value={scheduleConfig.startTime}
                          onChange={(e) => setScheduleConfig({ ...scheduleConfig, startTime: e.target.value })}
                          className="w-full px-3 py-1.5 rounded-xl border border-slate-300 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-0.5">Sesi/Hari</label>
                        <input
                          type="number"
                          min={1}
                          value={scheduleConfig.sessionsPerDay}
                          onChange={(e) =>
                            setScheduleConfig({ ...scheduleConfig, sessionsPerDay: Number(e.target.value) })
                          }
                          className="w-full px-3 py-1.5 rounded-xl border border-slate-300 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-0.5">Durasi (mnt)</label>
                        <input
                          type="number"
                          min={10}
                          value={scheduleConfig.durationMinutes}
                          onChange={(e) =>
                            setScheduleConfig({ ...scheduleConfig, durationMinutes: Number(e.target.value) })
                          }
                          className="w-full px-3 py-1.5 rounded-xl border border-slate-300 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-0.5">Jeda (mnt)</label>
                        <input
                          type="number"
                          min={0}
                          value={scheduleConfig.breakMinutes}
                          onChange={(e) =>
                            setScheduleConfig({ ...scheduleConfig, breakMinutes: Number(e.target.value) })
                          }
                          className="w-full px-3 py-1.5 rounded-xl border border-slate-300 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-0.5">Kuota/Sesi</label>
                        <input
                          type="number"
                          min={1}
                          value={scheduleConfig.capacityPerSession}
                          onChange={(e) =>
                            setScheduleConfig({ ...scheduleConfig, capacityPerSession: Number(e.target.value) })
                          }
                          className="w-full px-3 py-1.5 rounded-xl border border-slate-300 text-xs"
                        />
                      </div>
                      <div className="col-span-2 sm:col-span-4">
                        <button
                          type="submit"
                          disabled={isGeneratingSchedule}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold"
                        >
                          {isGeneratingSchedule && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                          {isGeneratingSchedule
                            ? 'Menyimpan Batch Jadwal...'
                            : 'Generate Jadwal Otomatis & Publikasikan'}
                        </button>
                      </div>
                    </form>

                    <div className="overflow-x-auto">
                      <table className="w-full text-xs text-left border-collapse">
                        <thead className="bg-slate-50 text-slate-600 font-semibold">
                          <tr>
                            <th className="p-2.5">Nama Peserta</th>
                            <th className="p-2.5">Tanggal</th>
                            <th className="p-2.5">Sesi &amp; Jam</th>
                            <th className="p-2.5 text-right">Edit</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {pagedAdminSchedules.map((p) => (
                            <tr key={p.id}>
                              <td className="p-2.5 font-semibold text-slate-800">
                                {p.name}{' '}
                                {p.submitted && (
                                  <span className="ml-1 text-[10px] px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700">
                                    Selesai
                                  </span>
                                )}
                              </td>
                              <td className="p-2.5">{formatDateIndo(p.schedule?.date)}</td>
                              <td className="p-2.5">
                                {p.schedule?.session || '-'} ({p.schedule?.timeRange || '-'})
                              </td>
                              <td className="p-2.5 text-right">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setEditingScheduleParticipant({
                                      ...p,
                                      schedule: p.schedule || {
                                        date: getTodayISO(),
                                        session: 'Sesi 1',
                                        timeRange: '08:00 - 09:00',
                                      },
                                    })
                                  }
                                  className="p-1.5 rounded-lg text-indigo-600 hover:bg-indigo-50"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <PaginationBar
                      page={Math.min(adminSchedulePage, adminScheduleTotalPages)}
                      totalPages={adminScheduleTotalPages}
                      onPageChange={setAdminSchedulePage}
                      totalItems={adminScheduleParticipants.length}
                      pageSize={ADMIN_PAGE_SIZE}
                    />
                  </section>

                  {/* 4. LAPORAN & CETAK HASIL */}
                  <section className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="font-bold text-sm text-slate-900">
                        4. Laporan &amp; Arsip Hasil (Semua Event)
                      </h2>
                      <div className="flex flex-wrap gap-2">
                        <select
                          value={reportEventFilter}
                          onChange={(e) => {
                            setReportEventFilter(e.target.value);
                            setAdminReportPage(1);
                          }}
                          className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                        >
                          <option value="ALL">Semua Event (Termasuk Arsip)</option>
                          {events.map((ev) => (
                            <option key={ev.id} value={ev.id}>
                              {ev.name} ({ev.status})
                            </option>
                          ))}
                        </select>
                        {reportEventFilter !== 'ALL' && (
                          <button
                            type="button"
                            disabled={Boolean(isPublishingSnapshot[reportEventFilter])}
                            onClick={() => handlePublishPublicSnapshot(reportEventFilter)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold"
                          >
                            <Send className="w-3.5 h-3.5" /> Publikasikan Peringkat
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            openRankingPrint(
                              adminReportRows,
                              reportEventFilter === 'ALL'
                                ? 'Semua Event (Termasuk Arsip)'
                                : eventMap[reportEventFilter]?.name || 'Laporan Event'
                            )
                          }
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold hover:bg-slate-50"
                        >
                          <Printer className="w-3.5 h-3.5" /> Cetak PDF
                        </button>
                        <button
                          type="button"
                          onClick={() => exportRankingCsv(adminReportRows, 'laporan-nilai-admin')}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold hover:bg-slate-50"
                        >
                          <Download className="w-3.5 h-3.5" /> CSV
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
                      {[
                        { label: 'Peserta Selesai', val: adminReportStats.count },
                        { label: 'Rata-rata', val: adminReportStats.avg },
                        { label: 'Tertinggi', val: adminReportStats.max },
                        { label: 'Terendah', val: adminReportStats.min },
                      ].map((s) => (
                        <div key={s.label} className="bg-slate-50 border border-slate-200 rounded-xl p-3">
                          <p className="text-[11px] text-slate-500">{s.label}</p>
                          <p className="text-lg font-bold text-slate-900">{s.val}</p>
                        </div>
                      ))}
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-xs text-left border-collapse">
                        <thead className="bg-slate-50 text-slate-600 font-semibold">
                          <tr>
                            <th className="p-2.5 w-14">Rank</th>
                            <th className="p-2.5">Nama Peserta</th>
                            <th className="p-2.5">Event</th>
                            <th className="p-2.5 text-right">Nilai</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {pagedAdminReportRows.map((r) => (
                            <tr key={r.id}>
                              <td className="p-2.5 font-bold text-indigo-700">#{r.rank}</td>
                              <td className="p-2.5 font-semibold text-slate-800">
                                {r.name} <span className="text-slate-400 font-normal">({r.school})</span>
                              </td>
                              <td className="p-2.5 text-slate-600">{eventMap[r.eventId]?.name || r.eventId}</td>
                              <td className="p-2.5 text-right font-bold text-emerald-700">{r.score ?? 0}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <PaginationBar
                      page={Math.min(adminReportPage, adminReportTotalPages)}
                      totalPages={adminReportTotalPages}
                      onPageChange={setAdminReportPage}
                      totalItems={adminReportRows.length}
                      pageSize={ADMIN_PAGE_SIZE}
                    />
                  </section>

                  {/* 5. KELOLA AKUN ADMIN & MENTOR */}
                  <section className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
                    <h2 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                      <UserCog className="w-4 h-4 text-slate-800" /> 5. Kelola Akun Admin &amp; Mentor
                    </h2>

                    <form onSubmit={handleSaveUser} className="grid grid-cols-1 sm:grid-cols-5 gap-2.5 items-end">
                      <input
                        type="text"
                        required
                        value={userForm.name}
                        onChange={(e) => setUserForm({ ...userForm, name: e.target.value })}
                        placeholder="Nama Lengkap"
                        className="px-3 py-2 rounded-xl border border-slate-300 text-xs"
                      />
                      <select
                        value={userForm.role}
                        onChange={(e) => setUserForm({ ...userForm, role: e.target.value })}
                        className="px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
                      >
                        <option value="mentor">Mentor</option>
                        <option value="admin">Admin</option>
                      </select>
                      <input
                        type="text"
                        required
                        value={userForm.username}
                        onChange={(e) => setUserForm({ ...userForm, username: e.target.value })}
                        placeholder="Username"
                        className="px-3 py-2 rounded-xl border border-slate-300 text-xs"
                      />
                      <div className="relative">
                        <input
                          type={showUserPassword ? 'text' : 'password'}
                          value={userForm.password}
                          onChange={(e) => setUserForm({ ...userForm, password: e.target.value })}
                          placeholder={editingUserId ? 'Kosongkan jika tetap' : 'Password'}
                          className="w-full px-3 py-2 pr-8 rounded-xl border border-slate-300 text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => setShowUserPassword((s) => !s)}
                          className="absolute right-2 top-2 text-slate-400"
                        >
                          {showUserPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                      <div className="flex gap-1.5">
                        <button
                          type="submit"
                          className="flex-1 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold"
                        >
                          {editingUserId ? 'Simpan' : 'Tambah'}
                        </button>
                        {editingUserId && (
                          <button
                            type="button"
                            onClick={resetUserForm}
                            className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
                          >
                            Batal
                          </button>
                        )}
                      </div>
                    </form>

                    <div className="flex flex-wrap gap-2">
                      <select
                        value={adminUserRoleFilter}
                        onChange={(e) => setAdminUserRoleFilter(e.target.value)}
                        className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                      >
                        <option value="ALL">Semua Role</option>
                        <option value="admin">Admin</option>
                        <option value="mentor">Mentor</option>
                      </select>
                      <select
                        value={adminUserStatusFilter}
                        onChange={(e) => setAdminUserStatusFilter(e.target.value)}
                        className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                      >
                        <option value="ALL">Semua Status</option>
                        <option value="ACTIVE">Aktif</option>
                        <option value="INACTIVE">Non-Aktif</option>
                      </select>
                      <input
                        type="text"
                        value={adminUserSearch}
                        onChange={(e) => setAdminUserSearch(e.target.value)}
                        placeholder="Cari nama atau username..."
                        className="flex-1 min-w-[180px] px-3 py-1.5 rounded-lg border border-slate-300 text-xs"
                      />
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-xs text-left border-collapse">
                        <thead className="bg-slate-50 text-slate-600 font-semibold">
                          <tr>
                            <th className="p-2.5">Nama &amp; Username</th>
                            <th className="p-2.5">Role</th>
                            <th className="p-2.5">Status</th>
                            <th className="p-2.5 text-right">Aksi</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {filteredAdminUsers.map((u) => {
                            const isSelf = loggedInAdmin?.id === u.id;
                            return (
                              <tr key={u.id}>
                                <td className="p-2.5">
                                  <span className="font-semibold text-slate-800">{u.name}</span>
                                  {isDefaultUserAccount(u) && (
                                    <span className="ml-1.5 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                                      Default
                                    </span>
                                  )}
                                  {isSelf && (
                                    <span className="ml-1.5 px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700 text-[10px] font-bold">
                                      Sedang Dipakai
                                    </span>
                                  )}
                                  <p className="text-[11px] text-slate-500">@{u.username}</p>
                                </td>
                                <td className="p-2.5 uppercase font-bold text-slate-600">{u.role}</td>
                                <td className="p-2.5">
                                  <span
                                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                      u.active === false
                                        ? 'bg-rose-100 text-rose-700'
                                        : 'bg-emerald-100 text-emerald-700'
                                    }`}
                                  >
                                    {u.active === false ? 'Non-Aktif' : 'Aktif'}
                                  </span>
                                </td>
                                <td className="p-2.5 text-right space-x-1">
                                  <button
                                    type="button"
                                    onClick={() => handleEditUser(u)}
                                    className="p-1.5 rounded-lg text-indigo-600 hover:bg-indigo-50"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isSelf}
                                    onClick={() => handleToggleActiveUser(u)}
                                    className="p-1.5 rounded-lg text-amber-600 hover:bg-amber-50 disabled:opacity-30"
                                  >
                                    <Ban className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isSelf}
                                    onClick={() =>
                                      setDeleteConfirmTarget({ type: 'user', id: u.id, label: u.name })
                                    }
                                    className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 disabled:opacity-30"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </section>
                </div>
              ))}
          </>
        )}
      </main>

      {/* ================================================================= */}
      {/* MODALS                                                            */}
      {/* ================================================================= */}

      {/* Modal Verifikasi Data Peserta sebelum Unduh Paket Soal */}
      {verifyModalRecord && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-sm">Verifikasi Data Peserta</h3>
                  <p className="text-[11px] text-slate-500">Periksa sebelum paket soal diunduh</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setVerifyModalRecord(null)}
                className="p-1 rounded-lg hover:bg-slate-100"
              >
                <X className="w-4 h-4 text-slate-500" />
              </button>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 text-xs space-y-1.5 text-slate-700">
              <p><strong>Nama:</strong> {verifyModalRecord.name}</p>
              <p><strong>Sekolah:</strong> {verifyModalRecord.school} ({verifyModalRecord.level})</p>
              <p><strong>Username:</strong> @{verifyModalRecord.username}</p>
              <p><strong>Event:</strong> {eventMap[verifyModalRecord.eventId]?.name || verifyModalRecord.eventId}</p>
              <p>
                <strong>Jadwal:</strong>{' '}
                {verifyModalRecord.schedule
                  ? `${formatDateIndo(verifyModalRecord.schedule.date)} • ${verifyModalRecord.schedule.session} (${verifyModalRecord.schedule.timeRange})`
                  : '-'}
              </p>
              <p>
                <strong>Durasi &amp; Soal:</strong>{' '}
                {eventMap[verifyModalRecord.eventId]?.settings?.durationMinutes || 60} menit •{' '}
                {getEffectiveQuestionCount(
                  countValidSelectedQuestions(eventMap[verifyModalRecord.eventId]),
                  eventMap[verifyModalRecord.eventId]?.settings
                )}{' '}
                soal
              </p>
            </div>

            <div className="rounded-xl bg-indigo-50 border border-indigo-100 p-3 text-[11px] text-indigo-900 flex items-start gap-2">
              <HardDrive className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
              <span>
                Setelah menekan tombol di bawah, <strong>paket soal akan diunduh utuh</strong> dan disimpan sementara di browser perangkat ini agar progres Anda aman bila jaringan terputus. Cache akan dihapus otomatis setelah server menerima jawaban akhir Anda.
              </span>
            </div>

            <label className="flex items-start gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={verifyAgreed}
                onChange={(e) => setVerifyAgreed(e.target.checked)}
                className="w-4 h-4 rounded text-emerald-600 mt-0.5 shrink-0"
              />
              <span>
                Saya menyatakan data diri di atas sudah benar dan siap memulai ujian dengan waktu berjalan otomatis.
              </span>
            </label>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setVerifyModalRecord(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={!verifyAgreed || isPreparingExam}
                onClick={() => handleStartOrResumeExam(verifyModalRecord)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white text-xs font-bold"
              >
                {isPreparingExam ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                {isPreparingExam ? 'Mengunduh Paket...' : 'Unduh Paket Soal & Mulai'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Perbesar Infografis Event */}
      {infographicModal && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4 overflow-y-auto"
          onClick={() => setInfographicModal(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-3xl w-full p-5 space-y-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <h3 className="font-bold text-slate-900">{infographicModal.title}</h3>
              <button
                type="button"
                onClick={() => setInfographicModal(null)}
                className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="bg-slate-100 rounded-xl overflow-hidden border border-slate-200 flex items-center justify-center">
              <img
                src={resolveImageUrl(infographicModal.url)}
                alt={infographicModal.title}
                className="max-h-[70vh] w-auto object-contain"
              />
            </div>
            {infographicModal.description && (
              <p className="text-xs text-slate-600 whitespace-pre-line leading-relaxed bg-slate-50 rounded-xl p-3 border border-slate-200">
                {infographicModal.description}
              </p>
            )}
          </div>
        </div>
      )}

      {/* Modal Konfirmasi Kumpulkan Ujian */}
      {confirmSubmitModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-5 space-y-4 shadow-xl">
            <h3 className="font-bold text-slate-900">Kumpulkan Jawaban Sekarang?</h3>
            <p className="text-xs text-slate-600">
              Anda telah menjawab{' '}
              <strong>
                {answeredQuestionCount} / {downloadedQuestions.length}
              </strong>{' '}
              soal. Cache lokal baru akan dihapus setelah server mengonfirmasi jawaban Anda diterima.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmSubmitModal(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
              >
                Periksa Lagi
              </button>
              <button
                type="button"
                disabled={isSubmittingExam}
                onClick={() => handleFinalizeExam(false)}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold"
              >
                Ya, Kumpulkan
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Edit Peserta */}
      {editingParticipant && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEditedParticipant}
            className="bg-white rounded-2xl max-w-md w-full p-5 space-y-3 shadow-xl"
          >
            <h3 className="font-bold text-slate-900">Edit Akun Peserta</h3>
            <input
              type="text"
              required
              value={editingParticipant.name}
              onChange={(e) => setEditingParticipant({ ...editingParticipant, name: e.target.value })}
              placeholder="Nama Lengkap"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
            />
            <input
              type="text"
              value={editingParticipant.school || ''}
              onChange={(e) => setEditingParticipant({ ...editingParticipant, school: e.target.value })}
              placeholder="Sekolah"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                required
                value={editingParticipant.username}
                onChange={(e) => setEditingParticipant({ ...editingParticipant, username: e.target.value })}
                placeholder="Username"
                className="px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
              <input
                type="text"
                value={editingParticipant.password}
                onChange={(e) => setEditingParticipant({ ...editingParticipant, password: e.target.value })}
                placeholder="Password"
                className="px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingParticipant(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold"
              >
                Simpan
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Edit Jadwal */}
      {editingScheduleParticipant && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEditedSchedule}
            className="bg-white rounded-2xl max-w-md w-full p-5 space-y-3 shadow-xl"
          >
            <h3 className="font-bold text-slate-900">
              Edit Jadwal — {editingScheduleParticipant.name}
            </h3>
            <input
              type="date"
              required
              value={editingScheduleParticipant.schedule?.date || ''}
              onChange={(e) =>
                setEditingScheduleParticipant({
                  ...editingScheduleParticipant,
                  schedule: { ...editingScheduleParticipant.schedule, date: e.target.value },
                })
              }
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
            />
            <input
              type="text"
              required
              value={editingScheduleParticipant.schedule?.session || ''}
              onChange={(e) =>
                setEditingScheduleParticipant({
                  ...editingScheduleParticipant,
                  schedule: { ...editingScheduleParticipant.schedule, session: e.target.value },
                })
              }
              placeholder="Sesi 1"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
            />
            <input
              type="text"
              required
              value={editingScheduleParticipant.schedule?.timeRange || ''}
              onChange={(e) =>
                setEditingScheduleParticipant({
                  ...editingScheduleParticipant,
                  schedule: { ...editingScheduleParticipant.schedule, timeRange: e.target.value },
                })
              }
              placeholder="08:00 - 09:00"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
            />
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingScheduleParticipant(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold"
              >
                Simpan Jadwal
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Konfirmasi Hapus */}
      {deleteConfirmTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-5 space-y-4 shadow-xl">
            <h3 className="font-bold text-slate-900">Konfirmasi Hapus</h3>
            <p className="text-xs text-slate-600">
              Yakin ingin menghapus <strong>{deleteConfirmTarget.label}</strong>? Tindakan ini tidak dapat dibatalkan.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteConfirmTarget(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold"
              >
                Hapus
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Print Preview */}
      {printPreviewData && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-3xl w-full p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between no-print">
              <h3 className="font-bold text-slate-900">Pratinjau Cetak / PDF</h3>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-bold"
                >
                  <Printer className="w-3.5 h-3.5" /> Cetak / Simpan PDF
                </button>
                <button
                  type="button"
                  onClick={() => setPrintPreviewData(null)}
                  className="p-1.5 rounded-lg border border-slate-300"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div id="eduspark-print-area" className="space-y-4">
              <div className="border-b border-slate-300 pb-3">
                <h2 className="text-lg font-bold text-slate-900">{printPreviewData.title}</h2>
                <p className="text-xs text-slate-600">{printPreviewData.subtitle}</p>
              </div>

              {printPreviewData.isCertificate && printPreviewData.proof ? (
                <div className="border border-slate-300 rounded-xl p-5 space-y-2 text-sm">
                  <p><strong>Nama Peserta:</strong> {printPreviewData.proof.name}</p>
                  <p><strong>Asal Sekolah:</strong> {printPreviewData.proof.school}</p>
                  <p><strong>Username:</strong> @{printPreviewData.proof.username}</p>
                  <p><strong>Event:</strong> {printPreviewData.proof.eventName}</p>
                  <p><strong>Jadwal:</strong> {printPreviewData.proof.date} — {printPreviewData.proof.session}</p>
                  <p><strong>Waktu Selesai:</strong> {printPreviewData.proof.submittedAt}</p>
                  {printPreviewData.proof.showScore && (
                    <p className="text-lg font-bold text-emerald-700 pt-2">
                      Nilai Akhir: {printPreviewData.proof.score}
                    </p>
                  )}
                </div>
              ) : (
                <table className="w-full text-xs text-left border border-slate-300 border-collapse">
                  <thead className="bg-slate-100">
                    <tr>
                      {printPreviewData.headers?.map((h) => (
                        <th key={h} className="p-2 border border-slate-300 font-bold">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {printPreviewData.rows?.map((row, rIdx) => (
                      <tr key={rIdx}>
                        {row.map((cell, cIdx) => (
                          <td key={cIdx} className="p-2 border border-slate-300">
                            {cell}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}