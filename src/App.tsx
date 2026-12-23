import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  AlertTriangle,
  Award,
  Ban,
  BookOpen,
  Calendar,
  Check,
  CheckCircle,
  ChevronLeft,
  ChevronRight,
  Clock,
  Database,
  Download,
  Eye,
  EyeOff,
  FileText,
  GraduationCap,
  Lock,
  LogOut,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Settings,
  Shield,
  Trash2,
  UserCheck,
  UserCog,
  UserPlus,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getFirestore,
  collection,
  doc,
  setDoc,
  deleteDoc,
  onSnapshot,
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

// Mencegah error inisialisasi ganda saat hot-reload
const firebaseApp = getApps().length ? getApp() : initializeApp(firebaseConfig);
const db = getFirestore(firebaseApp);

// =========================================================================
// LOADER KaTeX DINAMIS (CDN) + KOMPONEN <MathText /> + DETEKTOR LaTeX
// =========================================================================
let katexLoadPromise = null;
const ensureKatexLoaded = () => {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (window.katex) return Promise.resolve(true);
  if (katexLoadPromise) return katexLoadPromise;

  katexLoadPromise = new Promise((resolve) => {
    try {
      const cssId = 'katex-cdn-css';
      if (!document.getElementById(cssId)) {
        const link = document.createElement('link');
        link.id = cssId;
        link.rel = 'stylesheet';
        link.href = 'https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css';
        document.head.appendChild(link);
      }
      const jsId = 'katex-cdn-js';
      const existingScript = document.getElementById(jsId);
      if (existingScript) {
        existingScript.addEventListener('load', () => resolve(!!window.katex), { once: true });
        existingScript.addEventListener('error', () => resolve(false), { once: true });
        return;
      }
      const script = document.createElement('script');
      script.id = jsId;
      script.src = 'https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.js';
      script.async = true;
      script.onload = () => resolve(!!window.katex);
      script.onerror = () => resolve(false);
      document.head.appendChild(script);
    } catch (err) {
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

// Parser scanner karakter untuk memisahkan teks biasa dan rumus LaTeX
// Mendukung: $$...$$, \[...\], $...$, \(...\), serta escape \$
const parseMathSegments = (input) => {
  const str = String(input ?? '');
  const segments = [];
  let i = 0;
  let buffer = '';

  const flushText = () => {
    if (buffer.length > 0) {
      segments.push({ type: 'text', value: buffer });
      buffer = '';
    }
  };

  while (i < str.length) {
    // Escape \$
    if (str[i] === '\\' && str[i + 1] === '$') {
      buffer += '$';
      i += 2;
      continue;
    }

    // Block math: $$...$$
    if (str[i] === '$' && str[i + 1] === '$') {
      const endIdx = str.indexOf('$$', i + 2);
      if (endIdx !== -1) {
        flushText();
        segments.push({
          type: 'math',
          display: true,
          value: str.slice(i + 2, endIdx),
        });
        i = endIdx + 2;
        continue;
      }
    }

    // Block math: \[...\]
    if (str[i] === '\\' && str[i + 1] === '[') {
      const endIdx = str.indexOf('\\]', i + 2);
      if (endIdx !== -1) {
        flushText();
        segments.push({
          type: 'math',
          display: true,
          value: str.slice(i + 2, endIdx),
        });
        i = endIdx + 2;
        continue;
      }
    }

    // Inline math: \(...\)
    if (str[i] === '\\' && str[i + 1] === '(') {
      const endIdx = str.indexOf('\\)', i + 2);
      if (endIdx !== -1) {
        flushText();
        segments.push({
          type: 'math',
          display: false,
          value: str.slice(i + 2, endIdx),
        });
        i = endIdx + 2;
        continue;
      }
    }

    // Inline math: $...$ (abaikan harga seperti "$5 dan $10" dengan cek spasi setelah pembuka / sebelum penutup)
    if (str[i] === '$' && str[i + 1] !== ' ' && str[i + 1] !== undefined) {
      let j = i + 1;
      let foundEnd = -1;
      while (j < str.length) {
        if (str[j] === '\\' && str[j + 1] === '$') {
          j += 2;
          continue;
        }
        if (str[j] === '$' && str[j - 1] !== ' ') {
          foundEnd = j;
          break;
        }
        j += 1;
      }
      if (foundEnd !== -1 && foundEnd > i + 1) {
        const candidate = str.slice(i + 1, foundEnd);
        flushText();
        segments.push({
          type: 'math',
          display: false,
          value: candidate,
        });
        i = foundEnd + 1;
        continue;
      }
    }

    buffer += str[i];
    i += 1;
  }

  flushText();
  return segments;
};

// Mendeteksi sintaks LaTeX umum yang tertulis di luar pembatas $...$, $$...$$, \(...\), \[...\]
const LATEX_COMMAND_REGEX =
  /\\(frac|sqrt|sum|int|lim|times|div|pm|leq?|geq?|neq|pi|theta|alpha|beta|cdot|circ|infty|triangle|angle|overline|underline)\b|[a-zA-Z0-9)\]]\^(\{[^}]+\}|[0-9a-zA-Z+-]+)|[a-zA-Z0-9)\]]_(\{[^}]+\}|[0-9a-zA-Z]+)/;

const hasUnwrappedLatex = (text) => {
  if (!text) return false;
  const segments = parseMathSegments(text);
  return segments.some((seg) => seg.type === 'text' && LATEX_COMMAND_REGEX.test(seg.value));
};

const wrapLatexText = (text) => {
  const trimmed = String(text ?? '').trim();
  if (!trimmed) return text;
  if (trimmed.startsWith('$') && trimmed.endsWith('$')) return text;
  return `$${trimmed}$`;
};

const MathText = ({ text, className = '' }) => {
  const katexReady = useKatexReady();
  const segments = useMemo(() => parseMathSegments(text), [text]);

  if (!text) return null;

  return (
    <span className={`whitespace-pre-wrap break-words ${className}`}>
      {segments.map((seg, idx) => {
        if (seg.type === 'text') {
          return <React.Fragment key={idx}>{seg.value}</React.Fragment>;
        }
        if (katexReady && typeof window !== 'undefined' && window.katex) {
          try {
            const html = window.katex.renderToString(seg.value, {
              displayMode: seg.display,
              throwOnError: false,
              strict: false,
              trust: false,
            });
            if (seg.display) {
              return (
                <div
                  key={idx}
                  className="my-2 overflow-x-auto text-center"
                  dangerouslySetInnerHTML={{ __html: html }}
                />
              );
            }
            return (
              <span
                key={idx}
                className="inline-block align-middle mx-0.5"
                dangerouslySetInnerHTML={{ __html: html }}
              />
            );
          } catch (err) {
            return (
              <code key={idx} className="px-1 py-0.5 rounded bg-rose-50 text-rose-700 text-xs">
                {seg.value}
              </code>
            );
          }
        }
        // Fallback sementara sebelum KaTeX CDN selesai dimuat
        return (
          <code key={idx} className="px-1 py-0.5 rounded bg-indigo-50 text-indigo-700 text-xs font-mono">
            {seg.display ? `$$${seg.value}$$` : `$${seg.value}$`}
          </code>
        );
      })}
    </span>
  );
};

// =========================================================================
// HELPER TANGGAL, JADWAL, SCORING, ID, & EKSPOR CSV
// =========================================================================
const pad2 = (n) => String(n).padStart(2, '0');

const toLocalISODate = (d = new Date()) =>
  `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

const getTodayISO = () => toLocalISODate(new Date());

const getOffsetDateISO = (days) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return toLocalISODate(d);
};

const getActiveTimeRange = () => {
  const now = new Date();
  const startMin = Math.max(0, now.getHours() * 60 + now.getMinutes() - 30);
  const endMin = Math.min(23 * 60 + 59, now.getHours() * 60 + now.getMinutes() + 150);
  const fmt = (m) => `${pad2(Math.floor(m / 60))}:${pad2(m % 60)}`;
  return `${fmt(startMin)} - ${fmt(endMin)}`;
};

const parseTimeToMinutes = (hhmm) => {
  const parts = String(hhmm || '').trim().split(':');
  if (parts.length !== 2) return null;
  const h = Number(parts[0]);
  const m = Number(parts[1]);
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  return h * 60 + m;
};

const formatMinutesToHHMM = (totalMinutes) => {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.floor(totalMinutes)));
  return `${pad2(Math.floor(clamped / 60))}:${pad2(clamped % 60)}`;
};

const genId = (prefix) => `${prefix}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;

// Cek apakah batas tanggal pendaftaran sudah terlewat tanpa menonaktifkan event
const isRegistrationClosed = (eventObj, todayISO = getTodayISO()) => {
  if (!eventObj) return true;
  if (eventObj.status !== 'Active') return true;
  if (!eventObj.registrationDeadline) return false;
  return todayISO > eventObj.registrationDeadline;
};

// Cek status waktu sesi peserta: 'UNSCHEDULED' | 'UPCOMING' | 'ACTIVE' | 'ENDED'
const getScheduleStatus = (schedule, now = new Date()) => {
  if (!schedule || !schedule.date || !schedule.timeRange) return 'UNSCHEDULED';
  const todayISO = toLocalISODate(now);
  if (schedule.date > todayISO) return 'UPCOMING';
  if (schedule.date < todayISO) return 'ENDED';

  const parts = String(schedule.timeRange).split('-').map((s) => s.trim());
  if (parts.length !== 2) return 'UNSCHEDULED';
  const startMin = parseTimeToMinutes(parts[0]);
  const endMin = parseTimeToMinutes(parts[1]);
  if (startMin === null || endMin === null) return 'UNSCHEDULED';

  const currentMin = now.getHours() * 60 + now.getMinutes();
  if (currentMin < startMin) return 'UPCOMING';
  if (currentMin > endMin) return 'ENDED';
  return 'ACTIVE';
};

const formatDateIndo = (isoDate) => {
  if (!isoDate) return '-';
  const parts = String(isoDate).split('-');
  if (parts.length !== 3) return isoDate;
  const months = [
    'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
    'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des',
  ];
  const mIdx = Number(parts[1]) - 1;
  return `${Number(parts[2])} ${months[mIdx] || parts[1]} ${parts[0]}`;
};

// Helper kompatibilitas mundur: baca pertanyaan & stimulus dengan aman dari soal lama
const getQuestionParts = (q) => {
  if (!q) return { stimulus: '', question: '' };
  if (q.question) {
    return {
      stimulus: q.stimulus || '',
      question: q.question,
    };
  }
  if (q.text) {
    return {
      stimulus: q.stimulus || '',
      question: q.text,
    };
  }
  return {
    stimulus: '',
    question: q.stimulus || '',
  };
};

// Penilaian otomatis: aturan utuh (all-or-nothing) untuk PG_MULTI & BS
const calculateExamScore = (eventQuestions, answersMap) => {
  if (!eventQuestions || eventQuestions.length === 0) return 0;
  let correctCount = 0;

  eventQuestions.forEach((q) => {
    const key = Array.isArray(q.correctAnswers) ? q.correctAnswers : [];
    const userAns = Array.isArray(answersMap?.[q.id]) ? answersMap[q.id] : [];

    if (q.type === 'BS') {
      const totalStatements = Array.isArray(q.options) ? q.options.length : 0;
      if (totalStatements > 0 && userAns.length >= totalStatements) {
        const allMatch = q.options.every((_, idx) => userAns[idx] === (key[idx] === 1 ? 1 : 0));
        if (allMatch) correctCount += 1;
      }
    } else if (q.type === 'PG_MULTI') {
      const sortedKey = [...new Set(key)].sort((a, b) => a - b);
      const sortedUser = [...new Set(userAns)].sort((a, b) => a - b);
      const exactMatch =
        sortedKey.length > 0 &&
        sortedKey.length === sortedUser.length &&
        sortedKey.every((v, idx) => v === sortedUser[idx]);
      if (exactMatch) correctCount += 1;
    } else {
      // PG tunggal
      if (key.length > 0 && userAns.length === 1 && userAns[0] === key[0]) {
        correctCount += 1;
      }
    }
  });

  return Math.round((correctCount / eventQuestions.length) * 100);
};

const csvEscape = (value) => {
  const str = String(value ?? '');
  if (str.includes('"') || str.includes(',') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
};

const triggerCsvDownload = (filename, headers, rows) => {
  const lines = [
    headers.map(csvEscape).join(','),
    ...rows.map((r) => r.map(csvEscape).join(',')),
  ];
  const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};

// =========================================================================
// DATA AWAL / SIMULASI LOKAL
// =========================================================================
const INITIAL_EVENTS = [
  {
    id: 'EV-1',
    name: 'Tryout Akbar ANBK & TKA SMP 2026',
    startDate: getTodayISO(),
    endDate: getOffsetDateISO(7),
    registrationDeadline: getOffsetDateISO(5),
    status: 'Active',
    settings: {
      durationMinutes: 60,
      showScore: true,
      selectedQuestionIds: ['Q-1', 'Q-2', 'Q-3'],
      maxPerSession: 20,
    },
  },
  {
    id: 'EV-2',
    name: 'Simulasi Olimpiade Matematika SMP',
    startDate: getOffsetDateISO(1),
    endDate: getOffsetDateISO(14),
    registrationDeadline: getOffsetDateISO(-2),
    status: 'Active',
    settings: {
      durationMinutes: 90,
      showScore: true,
      selectedQuestionIds: ['Q-1', 'Q-2'],
      maxPerSession: 30,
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
    type: 'PG', // 'PG' | 'PG_MULTI' | 'BS'
    stimulusTitle: 'Persamaan Kuadrat SMP',
    stimulus:
      'Perhatikan persamaan kuadrat berikut ini:\n$$x^2 - 5x + 6 = 0$$\nNilai diskriminan dapat dicari dengan rumus $D = b^2 - 4ac$.',
    question:
      'Berapakah salah satu nilai akar $x$ yang memenuhi persamaan tersebut, atau nilai $\\sqrt{16}$ jika dikaitkan dengan konstanta?',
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
      'Bilangan prima adalah bilangan asli lebih dari $1$ yang hanya memiliki dua faktor, yaitu $1$ dan bilangan itu sendiri. Contoh bentuk operasi yang menghasilkan bilangan bulat adalah $\\sqrt{49} = 7$.',
    question: 'Pilihlah semua pernyataan atau nilai berikut yang merupakan bilangan prima!',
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
      'Sebuah benda bermassa $m$ bergerak dengan kecepatan $v$. Energi kinetik benda dirumuskan dengan $E_k = \\frac{1}{2}mv^2$, sedangkan kecepatan rata-rata dirumuskan $v = \\frac{s}{t}$.',
    question:
      'Tentukan apakah setiap pernyataan berikut Benar atau Salah berdasarkan informasi di atas!',
    imageUrl: '',
    categoryLabels: ['Benar', 'Salah'],
    options: [
      'Jika kecepatan $v$ dijadikan $2$ kali semula, maka energi kinetik $E_k$ menjadi $4$ kali semula.',
      'Untuk menempuh jarak $s = 100\\text{ m}$ dalam waktu $t = 20\\text{ s}$, kecepatannya adalah $5\\text{ m/s}$.',
      'Satuan kecepatan dalam Sistem Internasional (SI) adalah $\\text{kg}\\cdot\\text{m}/\\text{s}^2$.',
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
    schedule: {
      date: getTodayISO(),
      session: 'Sesi 1',
      timeRange: getActiveTimeRange(),
    },
    answers: {},
    submitted: false,
    score: 0,
    submittedAt: null,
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
    schedule: {
      date: getOffsetDateISO(2),
      session: 'Sesi 1',
      timeRange: '08:00 - 09:00',
    },
    answers: {},
    submitted: false,
    score: 0,
    submittedAt: null,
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
    schedule: {
      date: getTodayISO(),
      session: 'Sesi 1',
      timeRange: '08:00 - 09:00',
    },
    answers: {},
    submitted: true,
    score: 100,
    submittedAt: new Date().toISOString(),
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
    schedule: {
      date: getTodayISO(),
      session: 'Sesi 2',
      timeRange: '10:00 - 11:00',
    },
    answers: {},
    submitted: true,
    score: 67,
    submittedAt: new Date().toISOString(),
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
  },
];

// =========================================================================
// KOMPONEN PAGINATION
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
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed font-medium"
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
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed font-medium"
        >
          Next <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};

// =========================================================================
// KOMPONEN UTAMA APLIKASI
// =========================================================================
export default function EduSparkApp() {
  // --- CORE DATA STATE ---
  const [events, setEvents] = useState(INITIAL_EVENTS);
  const [participants, setParticipants] = useState(INITIAL_PARTICIPANTS);
  const [questions, setQuestions] = useState(INITIAL_QUESTIONS);
  const [users, setUsers] = useState(INITIAL_USERS);

  // --- FIREBASE CONNECTION STATUS ---
  const [firestoreStatus, setFirestoreStatus] = useState('connecting'); // 'connecting' | 'connected' | 'local'
  const [isSeedingDemo, setIsSeedingDemo] = useState(false);
  const loadedCollectionsRef = useRef({
    events: false,
    participants: false,
    questions: false,
    users: false,
  });

  // --- NAVIGATION & NOTIFICATION STATE ---
  const [activeTab, setActiveTab] = useState('pengumuman'); // 'pengumuman' | 'daftar' | 'peserta' | 'mentor' | 'admin'
  const [toast, setToast] = useState(null);
  const toastTimerRef = useRef(null);
  const [nowTick, setNowTick] = useState(() => new Date());

  const notify = (message, type = 'info') => {
    setToast({ message, type });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 4000);
  };

  // --- PORTAL INFORMASI STATE ---
  const [infoEventFilter, setInfoEventFilter] = useState('ALL');
  const [infoScheduleSearch, setInfoScheduleSearch] = useState('');
  const [infoSchedulePage, setInfoSchedulePage] = useState(1);
  const [infoRankEventFilter, setInfoRankEventFilter] = useState('ALL');
  const [infoRankSearch, setInfoRankSearch] = useState('');
  const [infoRankPage, setInfoRankPage] = useState(1);
  const INFO_PAGE_SIZE = 5;

  // --- PENDAFTARAN STATE ---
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

  // --- MENTOR STATE ---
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
  const [showLatexDict, setShowLatexDict] = useState(true);

  const LATEX_SNIPPETS = [
    { label: 'Inline', code: '$  $' },
    { label: 'Blok', code: '$$  $$' },
    { label: 'Pecahan', code: '$\\frac{a}{b}$' },
    { label: 'Pangkat', code: '$x^{2}$' },
    { label: 'Akar', code: '$\\sqrt{x}$' },
    { label: 'Akar-n', code: '$\\sqrt[n]{x}$' },
    { label: 'Indeks', code: '$x_{i}$' },
    { label: 'Kali', code: '$\\times$' },
    { label: 'Bagi', code: '$\\div$' },
    { label: '±', code: '$\\pm$' },
    { label: '≤', code: '$\\le$' },
    { label: '≥', code: '$\\ge$' },
    { label: '≠', code: '$\\neq$' },
    { label: 'π', code: '$\\pi$' },
    { label: '°', code: '$^{\\circ}$' },
    { label: 'Sigma', code: '$\\sum_{i=1}^{n} x_i$' },
    { label: 'Integral', code: '$\\int_{a}^{b} f(x)\\,dx$' },
  ];

  // Sisipkan sintaks LaTeX ke field yang sedang aktif/fokus
  const insertLatexSnippet = (code) => {
    setQForm((prev) => {
      const target = activeLatexTarget || { field: 'question', index: null };
      if (target.field === 'stimulus') {
        return { ...prev, stimulus: prev.stimulus ? `${prev.stimulus} ${code}` : code };
      }
      if (target.field === 'option' && target.index !== null && target.index >= 0) {
        const nextOpts = [...prev.options];
        const curr = nextOpts[target.index] || '';
        nextOpts[target.index] = curr ? `${curr} ${code}` : code;
        return { ...prev, options: nextOpts };
      }
      if (target.field === 'category' && target.index !== null) {
        const nextCats = [...(prev.categoryLabels || ['Benar', 'Salah'])];
        const curr = nextCats[target.index] || '';
        nextCats[target.index] = curr ? `${curr} ${code}` : code;
        return { ...prev, categoryLabels: nextCats };
      }
      return { ...prev, question: prev.question ? `${prev.question} ${code}` : code };
    });
  };

  // --- PESERTA STATE ---
  const [participantLoginForm, setParticipantLoginForm] = useState({ username: '', password: '' });
  const [loggedInParticipantId, setLoggedInParticipantId] = useState(null);
  const [examParticipantId, setExamParticipantId] = useState(null);
  const [downloadedQuestions, setDownloadedQuestions] = useState([]);
  const [answers, setAnswers] = useState({});
  const [timeLeftSeconds, setTimeLeftSeconds] = useState(0);
  const [confirmSubmitModal, setConfirmSubmitModal] = useState(false);

  // --- ADMIN STATE ---
  const [adminLoginForm, setAdminLoginForm] = useState({ username: '', password: '' });
  const [loggedInAdmin, setLoggedInAdmin] = useState(null);
  const [editingEventId, setEditingEventId] = useState(null);
  const [eventForm, setEventForm] = useState({
    name: '',
    startDate: getTodayISO(),
    endDate: getOffsetDateISO(7),
    registrationDeadline: getOffsetDateISO(5),
    status: 'Active',
    durationMinutes: 60,
    maxPerSession: 20,
  });

  // Admin Kelola & Validasi Akun Peserta
  const [adminParticipantSearch, setAdminParticipantSearch] = useState('');
  const [adminParticipantFilter, setAdminParticipantFilter] = useState('ALL'); // 'ALL' | 'PENDING' | 'APPROVED' | 'INACTIVE'
  const [adminParticipantEventFilter, setAdminParticipantEventFilter] = useState('ALL');
  const [adminParticipantPage, setAdminParticipantPage] = useState(1);
  const [editingParticipant, setEditingParticipant] = useState(null);

  // Admin Generate Jadwal & Sesi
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

  // Admin Laporan & Cetak Hasil
  const [reportEventFilter, setReportEventFilter] = useState('ALL');
  const [adminReportPage, setAdminReportPage] = useState(1);

  // Admin Kelola Akun Admin & Mentor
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
  const [adminUserRoleFilter, setAdminUserRoleFilter] = useState('ALL'); // 'ALL' | 'admin' | 'mentor'
  const [adminUserStatusFilter, setAdminUserStatusFilter] = useState('ALL'); // 'ALL' | 'ACTIVE' | 'INACTIVE'

  // Global Confirm Delete & Print Preview Modals
  const [deleteConfirmTarget, setDeleteConfirmTarget] = useState(null); // { type: 'event'|'participant'|'question'|'user', id, label }
  const [printPreviewData, setPrintPreviewData] = useState(null); // { title, subtitle, mode: 'table'|'receipt', ... }

  const ADMIN_PAGE_SIZE = 6;

  // =========================================================================
  // SINKRONISASI FIRESTORE (REALTIME DENGAN FALLBACK SIMULASI LOKAL)
  // =========================================================================
  const saveToFirestore = async (collectionName, docId, payload) => {
    if (firestoreStatus !== 'connected') return;
    try {
      await setDoc(doc(db, collectionName, docId), payload, { merge: true });
    } catch (err) {
      setFirestoreStatus('local');
    }
  };

  const deleteFromFirestore = async (collectionName, docId) => {
    if (firestoreStatus !== 'connected') return;
    try {
      await deleteDoc(doc(db, collectionName, docId));
    } catch (err) {
      setFirestoreStatus('local');
    }
  };

  useEffect(() => {
    let active = true;
    const unsubs = [];

    const bindCollection = (colName, setter) => {
      try {
        const unsub = onSnapshot(
          collection(db, colName),
          (snap) => {
            if (!active) return;
            setFirestoreStatus('connected');
            if (!snap.empty || loadedCollectionsRef.current[colName]) {
              loadedCollectionsRef.current[colName] = true;
              const docs = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
              setter(docs);
            }
          },
          () => {
            if (!active) return;
            setFirestoreStatus('local');
          }
        );
        unsubs.push(unsub);
      } catch (err) {
        if (active) setFirestoreStatus('local');
      }
    };

    bindCollection('events', setEvents);
    bindCollection('participants', setParticipants);
    bindCollection('questions', setQuestions);
    bindCollection('users', setUsers);

    return () => {
      active = false;
      unsubs.forEach((fn) => {
        try {
          fn();
        } catch (err) {
          // ignore cleanup error
        }
      });
    };
  }, []);

  // Isi Data Demo ke Firestore dalam 1 batch
  const handleSeedDemoToFirestore = async () => {
    setIsSeedingDemo(true);
    try {
      const batch = writeBatch(db);
      INITIAL_EVENTS.forEach((ev) => batch.set(doc(db, 'events', ev.id), ev));
      INITIAL_USERS.forEach((u) => batch.set(doc(db, 'users', u.id), u));
      INITIAL_QUESTIONS.forEach((q) => batch.set(doc(db, 'questions', q.id), q));
      INITIAL_PARTICIPANTS.forEach((p) => batch.set(doc(db, 'participants', p.id), p));
      await batch.commit();
      setFirestoreStatus('connected');
      notify('Data demo berhasil dikirim ke Firestore daftar-nilai-smp!', 'success');
    } catch (err) {
      notify(
        'Gagal menulis ke Firestore (cek Firestore Rules). Aplikasi tetap berjalan di Mode Simulasi Lokal.',
        'error'
      );
      setFirestoreStatus('local');
    } finally {
      setIsSeedingDemo(false);
    }
  };

  // Ticker jam perangkat agar tombol ujian otomatis terbuka/terkunci sesuai jadwal
  useEffect(() => {
    const timer = setInterval(() => setNowTick(new Date()), 15000);
    return () => clearInterval(timer);
  }, []);

  // =========================================================================
  // DERIVED DATA & SELECTORS
  // =========================================================================
  const todayISO = toLocalISODate(nowTick);

  const eventMap = useMemo(() => {
    const map = {};
    events.forEach((ev) => {
      map[ev.id] = ev;
    });
    return map;
  }, [events]);

  const activeEvents = useMemo(
    () => events.filter((ev) => ev.status === 'Active'),
    [events]
  );

  const activeEventIds = useMemo(
    () => new Set(activeEvents.map((ev) => ev.id)),
    [activeEvents]
  );

  const allActiveEventsRegClosed = useMemo(() => {
    if (activeEvents.length === 0) return true;
    return activeEvents.every((ev) => isRegistrationClosed(ev, todayISO));
  }, [activeEvents, todayISO]);

  // Pastikan pilihan filter Portal Informasi tetap valid jika sebuah event dinonaktifkan
  useEffect(() => {
    if (infoEventFilter !== 'ALL' && !activeEventIds.has(infoEventFilter)) {
      setInfoEventFilter('ALL');
    }
    if (infoRankEventFilter !== 'ALL' && !activeEventIds.has(infoRankEventFilter)) {
      setInfoRankEventFilter('ALL');
    }
  }, [activeEventIds, infoEventFilter, infoRankEventFilter]);

  const loggedInParticipant = useMemo(
    () => participants.find((p) => p.id === loggedInParticipantId) || null,
    [participants, loggedInParticipantId]
  );

  // Semua pendaftaran event milik akun peserta yang sedang login (berdasarkan username)
  const myParticipantRecords = useMemo(() => {
    if (!loggedInParticipant) return [];
    const uname = String(loggedInParticipant.username || '').toLowerCase();
    return participants.filter(
      (p) =>
        p.id === loggedInParticipant.id ||
        (uname && String(p.username || '').toLowerCase() === uname)
    );
  }, [participants, loggedInParticipant]);

  const myRegisteredEventIds = useMemo(
    () => new Set(myParticipantRecords.map((r) => r.eventId)),
    [myParticipantRecords]
  );

  const activeExamRecord = useMemo(
    () => participants.find((p) => p.id === examParticipantId) || null,
    [participants, examParticipantId]
  );

  const managedEvent = useMemo(
    () => events.find((ev) => ev.id === manageEventId) || events[0] || null,
    [events, manageEventId]
  );

  const activeTestQuestions = useMemo(() => {
    if (!activeExamRecord) return [];
    const ev = eventMap[activeExamRecord.eventId];
    const selectedIds = ev?.settings?.selectedQuestionIds || [];
    return selectedIds
      .map((id) => questions.find((q) => q.id === id))
      .filter(Boolean);
  }, [activeExamRecord, eventMap, questions]);

  // Hitung peringkat untuk sekumpulan peserta yang sudah selesai ujian
  const buildRankedRows = (list) => {
    const completed = list.filter((p) => p.submitted && p.active !== false);
    // Kelompokkan ranking per event agar adil
    const grouped = {};
    completed.forEach((p) => {
      if (!grouped[p.eventId]) grouped[p.eventId] = [];
      grouped[p.eventId].push(p);
    });
    const result = [];
    Object.values(grouped).forEach((arr) => {
      const sorted = [...arr].sort((a, b) => {
        if ((b.score ?? 0) !== (a.score ?? 0)) return (b.score ?? 0) - (a.score ?? 0);
        return String(a.submittedAt || '').localeCompare(String(b.submittedAt || ''));
      });
      sorted.forEach((item, idx) => {
        result.push({ ...item, rank: idx + 1 });
      });
    });
    return result.sort((a, b) => {
      if (a.eventId !== b.eventId) return a.eventId.localeCompare(b.eventId);
      return a.rank - b.rank;
    });
  };

  // Portal Informasi: Jadwal HANYA dari event yang berstatus Active
  const filteredInfoSchedules = useMemo(() => {
    const q = infoScheduleSearch.trim().toLowerCase();
    return participants.filter((p) => {
      if (!activeEventIds.has(p.eventId)) return false;
      if (p.active === false) return false;
      if (!p.approved || !p.schedule) return false;
      if (infoEventFilter !== 'ALL' && p.eventId !== infoEventFilter) return false;
      if (q) {
        const hay = `${p.name} ${p.school} ${p.schedule.session} ${p.schedule.date}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [participants, activeEventIds, infoEventFilter, infoScheduleSearch]);

  const infoScheduleTotalPages = Math.max(1, Math.ceil(filteredInfoSchedules.length / INFO_PAGE_SIZE));
  const pagedInfoSchedules = useMemo(() => {
    const safePage = Math.min(infoSchedulePage, infoScheduleTotalPages);
    const start = (safePage - 1) * INFO_PAGE_SIZE;
    return filteredInfoSchedules.slice(start, start + INFO_PAGE_SIZE);
  }, [filteredInfoSchedules, infoSchedulePage, infoScheduleTotalPages]);

  // Portal Informasi: Hasil & Peringkat HANYA dari event yang berstatus Active
  const filteredInfoRanks = useMemo(() => {
    const q = infoRankSearch.trim().toLowerCase();
    const base = participants.filter((p) => {
      if (!activeEventIds.has(p.eventId)) return false;
      if (infoRankEventFilter !== 'ALL' && p.eventId !== infoRankEventFilter) return false;
      return true;
    });
    const ranked = buildRankedRows(base);
    if (!q) return ranked;
    return ranked.filter((p) => {
      const evName = eventMap[p.eventId]?.name || '';
      return `${p.name} ${p.school} ${evName}`.toLowerCase().includes(q);
    });
  }, [participants, activeEventIds, infoRankEventFilter, infoRankSearch, eventMap]);

  const infoRankTotalPages = Math.max(1, Math.ceil(filteredInfoRanks.length / INFO_PAGE_SIZE));
  const pagedInfoRanks = useMemo(() => {
    const safePage = Math.min(infoRankPage, infoRankTotalPages);
    const start = (safePage - 1) * INFO_PAGE_SIZE;
    return filteredInfoRanks.slice(start, start + INFO_PAGE_SIZE);
  }, [filteredInfoRanks, infoRankPage, infoRankTotalPages]);

  // Admin: Filter Kelola & Validasi Akun Peserta
  const filteredAdminParticipants = useMemo(() => {
    const q = adminParticipantSearch.trim().toLowerCase();
    return participants.filter((p) => {
      if (adminParticipantEventFilter !== 'ALL' && p.eventId !== adminParticipantEventFilter) return false;
      if (adminParticipantFilter === 'PENDING' && (p.approved || p.active === false)) return false;
      if (adminParticipantFilter === 'APPROVED' && (!p.approved || p.active === false)) return false;
      if (adminParticipantFilter === 'INACTIVE' && p.active !== false) return false;
      if (q) {
        const hay = `${p.name} ${p.school} ${p.username} ${p.email}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [participants, adminParticipantSearch, adminParticipantFilter, adminParticipantEventFilter]);

  const adminParticipantTotalPages = Math.max(
    1,
    Math.ceil(filteredAdminParticipants.length / ADMIN_PAGE_SIZE)
  );
  const pagedAdminParticipants = useMemo(() => {
    const safePage = Math.min(adminParticipantPage, adminParticipantTotalPages);
    const start = (safePage - 1) * ADMIN_PAGE_SIZE;
    return filteredAdminParticipants.slice(start, start + ADMIN_PAGE_SIZE);
  }, [filteredAdminParticipants, adminParticipantPage, adminParticipantTotalPages]);

  // Admin: Hasil Generate Jadwal
  const adminScheduleParticipants = useMemo(
    () =>
      participants.filter(
        (p) => p.eventId === scheduleConfig.eventId && (p.schedule || p.submitted)
      ),
    [participants, scheduleConfig.eventId]
  );
  const adminScheduleTotalPages = Math.max(
    1,
    Math.ceil(adminScheduleParticipants.length / ADMIN_PAGE_SIZE)
  );
  const pagedAdminSchedules = useMemo(() => {
    const safePage = Math.min(adminSchedulePage, adminScheduleTotalPages);
    const start = (safePage - 1) * ADMIN_PAGE_SIZE;
    return adminScheduleParticipants.slice(start, start + ADMIN_PAGE_SIZE);
  }, [adminScheduleParticipants, adminSchedulePage, adminScheduleTotalPages]);

  // Admin: Laporan & Cetak Hasil (Mencakup SEMUA event termasuk arsip Non-Active)
  const adminReportRows = useMemo(() => {
    const base = participants.filter((p) => {
      if (reportEventFilter !== 'ALL' && p.eventId !== reportEventFilter) return false;
      return true;
    });
    return buildRankedRows(base);
  }, [participants, reportEventFilter]);

  const adminReportStats = useMemo(() => {
    if (adminReportRows.length === 0) {
      return { count: 0, avg: 0, max: 0, min: 0 };
    }
    const scores = adminReportRows.map((r) => Number(r.score ?? 0));
    const sum = scores.reduce((acc, s) => acc + s, 0);
    return {
      count: scores.length,
      avg: Math.round((sum / scores.length) * 10) / 10,
      max: Math.max(...scores),
      min: Math.min(...scores),
    };
  }, [adminReportRows]);

  const adminReportTotalPages = Math.max(1, Math.ceil(adminReportRows.length / ADMIN_PAGE_SIZE));
  const pagedAdminReportRows = useMemo(() => {
    const safePage = Math.min(adminReportPage, adminReportTotalPages);
    const start = (safePage - 1) * ADMIN_PAGE_SIZE;
    return adminReportRows.slice(start, start + ADMIN_PAGE_SIZE);
  }, [adminReportRows, adminReportPage, adminReportTotalPages]);

  // Admin: Data & filter Kelola Akun Admin & Mentor
  const isDefaultUserAccount = (u) =>
    Boolean(u && (u.isDefault === true || u.id === 'U-ADMIN' || u.id === 'U-MENTOR'));

  const activeAdminCount = useMemo(
    () => users.filter((u) => u.role === 'admin' && u.active !== false).length,
    [users]
  );

  const hasActiveDefaultAccount = useMemo(
    () => users.some((u) => isDefaultUserAccount(u) && u.active !== false),
    [users]
  );

  const filteredAdminUsers = useMemo(() => {
    const q = adminUserSearch.trim().toLowerCase();
    return users.filter((u) => {
      if (adminUserRoleFilter !== 'ALL' && u.role !== adminUserRoleFilter) return false;
      if (adminUserStatusFilter === 'ACTIVE' && u.active === false) return false;
      if (adminUserStatusFilter === 'INACTIVE' && u.active !== false) return false;
      if (q) {
        const hay = `${u.name || ''} ${u.username || ''} ${u.role || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [users, adminUserSearch, adminUserRoleFilter, adminUserStatusFilter]);

  const showDefaultMentorHint = useMemo(
    () =>
      users.some(
        (u) =>
          u.id === 'U-MENTOR' &&
          u.role === 'mentor' &&
          u.active !== false &&
          u.username === 'mentor' &&
          u.password === 'mentor123'
      ),
    [users]
  );

  const showDefaultAdminHint = useMemo(
    () =>
      users.some(
        (u) =>
          u.id === 'U-ADMIN' &&
          u.role === 'admin' &&
          u.active !== false &&
          u.username === 'admin' &&
          u.password === 'admin123'
      ),
    [users]
  );

  // =========================================================================
  // TIMER UJIAN & AUTO-SUBMIT
  // =========================================================================
  const handleFinalizeExam = (isAuto = false) => {
    if (!activeExamRecord) return;
    const examQs = downloadedQuestions.length > 0 ? downloadedQuestions : activeTestQuestions;
    const score = calculateExamScore(examQs, answers);
    const submittedAt = new Date().toISOString();
    const updated = {
      ...activeExamRecord,
      answers,
      submitted: true,
      score,
      submittedAt,
    };

    setParticipants((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
    saveToFirestore('participants', updated.id, updated);
    setExamParticipantId(null);
    setDownloadedQuestions([]);
    setConfirmSubmitModal(false);
    setTimeLeftSeconds(0);
    notify(
      isAuto
        ? 'Waktu habis! Jawaban otomatis dikirim dan dinilai.'
        : 'Ujian selesai! Jawaban Anda berhasil disimpan.',
      'success'
    );
  };

  useEffect(() => {
    if (!examParticipantId) return;
    if (timeLeftSeconds <= 0) return;

    const timer = setInterval(() => {
      setTimeLeftSeconds((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [examParticipantId, timeLeftSeconds > 0]);

  useEffect(() => {
    if (examParticipantId && timeLeftSeconds === 0 && activeExamRecord && !activeExamRecord.submitted) {
      handleFinalizeExam(true);
    }
  }, [timeLeftSeconds, examParticipantId]);

  const formatTimer = (secs) => {
    const h = Math.floor(secs / 3600);
    const m = Math.floor((secs % 3600) / 60);
    const s = secs % 60;
    if (h > 0) return `${pad2(h)}:${pad2(m)}:${pad2(s)}`;
    return `${pad2(m)}:${pad2(s)}`;
  };

  // =========================================================================
  // HANDLERS: PENDAFTARAN & PORTAL PESERTA
  // =========================================================================
  const handleRegisterParticipant = (e) => {
    e.preventDefault();
    const ev = eventMap[regForm.eventId];
    if (!ev || ev.status !== 'Active') {
      notify('Event yang dipilih tidak aktif.', 'error');
      return;
    }
    if (isRegistrationClosed(ev, todayISO)) {
      notify(`Pendaftaran untuk ${ev.name} sudah ditutup.`, 'error');
      return;
    }
    if (!regForm.name.trim() || !regForm.username.trim() || !regForm.password.trim()) {
      notify('Nama lengkap, username, dan password wajib diisi.', 'error');
      return;
    }
    const uname = regForm.username.trim().toLowerCase();
    const duplicateInEvent = participants.some(
      (p) => p.eventId === regForm.eventId && String(p.username || '').toLowerCase() === uname
    );
    if (duplicateInEvent) {
      notify('Username tersebut sudah terdaftar pada event ini.', 'error');
      return;
    }

    const newP = {
      id: genId('P'),
      name: regForm.name.trim(),
      gender: regForm.gender,
      level: regForm.level,
      school: regForm.school.trim() || '-',
      email: regForm.email.trim() || '-',
      username: regForm.username.trim(),
      password: regForm.password,
      eventId: regForm.eventId,
      approved: false,
      active: true,
      schedule: null,
      answers: {},
      submitted: false,
      score: 0,
      submittedAt: null,
    };

    setParticipants((prev) => [...prev, newP]);
    saveToFirestore('participants', newP.id, newP);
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
    notify('Pendaftaran berhasil! Silakan tunggu persetujuan Admin sebelum login.', 'success');
  };

  const handleRegisterOtherEvent = (ev) => {
    if (!loggedInParticipant) return;
    if (isRegistrationClosed(ev, todayISO)) {
      notify(`Pendaftaran untuk ${ev.name} sudah ditutup.`, 'error');
      return;
    }
    if (myRegisteredEventIds.has(ev.id)) {
      notify('Anda sudah terdaftar di event ini.', 'info');
      return;
    }
    const newP = {
      id: genId('P'),
      name: loggedInParticipant.name,
      gender: loggedInParticipant.gender || 'Laki-laki',
      level: loggedInParticipant.level || 'SMP',
      school: loggedInParticipant.school || '-',
      email: loggedInParticipant.email || '-',
      username: loggedInParticipant.username,
      password: loggedInParticipant.password,
      eventId: ev.id,
      approved: false,
      active: true,
      schedule: null,
      answers: {},
      submitted: false,
      score: 0,
      submittedAt: null,
    };
    setParticipants((prev) => [...prev, newP]);
    saveToFirestore('participants', newP.id, newP);
    notify(`Berhasil mendaftar ke ${ev.name}. Menunggu persetujuan Admin.`, 'success');
  };

  const handleParticipantLogin = (e) => {
    e.preventDefault();
    const u = participantLoginForm.username.trim().toLowerCase();
    const p = participantLoginForm.password;
    const matches = participants.filter(
      (item) => String(item.username || '').toLowerCase() === u && item.password === p
    );
    if (matches.length === 0) {
      notify('Username atau password peserta salah.', 'error');
      return;
    }
    const activeMatch = matches.find((m) => m.active !== false);
    if (!activeMatch) {
      notify('Akun peserta Anda sedang dinonaktifkan oleh Administrator.', 'error');
      return;
    }
    setLoggedInParticipantId(activeMatch.id);
    setParticipantLoginForm({ username: '', password: '' });
    notify(`Selamat datang, ${activeMatch.name}!`, 'success');
  };

  const handleParticipantLogout = () => {
    setExamParticipantId(null);
    setDownloadedQuestions([]);
    setAnswers({});
    setTimeLeftSeconds(0);
    setConfirmSubmitModal(false);
    setLoggedInParticipantId(null);
    setActiveTab('pengumuman');
    notify('Anda telah keluar dari Mode Peserta.', 'info');
  };

  const handleStartExam = (record) => {
    const ev = eventMap[record.eventId];
    if (!ev || ev.status !== 'Active') {
      notify('Event ini sedang tidak aktif.', 'error');
      return;
    }
    if (record.active === false) {
      notify('Akun peserta dinonaktifkan oleh Admin.', 'error');
      return;
    }
    if (record.submitted) {
      notify('Anda sudah menyelesaikan event tes ini.', 'info');
      return;
    }
    if (!record.approved) {
      notify('Akun Anda belum disetujui oleh Admin.', 'error');
      return;
    }
    const schedState = getScheduleStatus(record.schedule, new Date());
    if (schedState !== 'ACTIVE') {
      notify('Ujian hanya dapat dimulai sesuai jadwal sesi yang telah ditentukan.', 'error');
      return;
    }

    const qList = (ev.settings?.selectedQuestionIds || [])
      .map((id) => questions.find((q) => q.id === id))
      .filter(Boolean);

    if (qList.length === 0) {
      notify('Bank soal untuk event ini belum disiapkan oleh Mentor.', 'error');
      return;
    }

    setDownloadedQuestions(qList);
    setAnswers(record.answers || {});
    setExamParticipantId(record.id);
    const durationMin = Number(ev.settings?.durationMinutes || 60);
    setTimeLeftSeconds(durationMin * 60);
    notify(`Ujian ${ev.name} dimulai. Selamat mengerjakan!`, 'success');
  };

  const handleSelectAnswer = (q, optOrStmtIdx, categoryVal = null) => {
    const next = { ...answers };
    if (q.type === 'BS') {
      const current = Array.isArray(next[q.id])
        ? [...next[q.id]]
        : new Array(q.options.length).fill(null);
      current[optOrStmtIdx] = categoryVal;
      next[q.id] = current;
    } else if (q.type === 'PG_MULTI') {
      const current = Array.isArray(next[q.id]) ? [...next[q.id]] : [];
      next[q.id] = current.includes(optOrStmtIdx)
        ? current.filter((v) => v !== optOrStmtIdx)
        : [...current, optOrStmtIdx];
    } else {
      next[q.id] = [optOrStmtIdx];
    }

    setAnswers(next);

    // Auto-save progres jawaban ke state peserta & Firestore di luar updater
    if (activeExamRecord) {
      const updated = { ...activeExamRecord, answers: next };
      setParticipants((list) => list.map((p) => (p.id === updated.id ? updated : p)));
      saveToFirestore('participants', updated.id, { answers: next });
    }
  };

  // =========================================================================
  // HANDLERS: MENTOR
  // =========================================================================
  const handleMentorLogin = (e) => {
    e.preventDefault();
    const u = mentorLoginForm.username.trim().toLowerCase();
    const p = mentorLoginForm.password;
    const found = users.find(
      (usr) => usr.role === 'mentor' && usr.username.toLowerCase() === u && usr.password === p
    );
    if (!found) {
      notify('Username atau password Mentor salah.', 'error');
      return;
    }
    if (found.active === false) {
      notify('Akun Mentor Anda sedang dinonaktifkan oleh Administrator.', 'error');
      return;
    }
    setLoggedInMentor(found);
    setMentorLoginForm({ username: '', password: '' });
    notify(`Login Mentor berhasil. Halo, ${found.name}!`, 'success');
  };

  const updateEventSettings = (evId, patch) => {
    setEvents((prev) =>
      prev.map((ev) => {
        if (ev.id !== evId) return ev;
        const updated = { ...ev, settings: { ...(ev.settings || {}), ...patch } };
        saveToFirestore('events', evId, updated);
        return updated;
      })
    );
  };

  const handleAddQuestion = (e) => {
    e.preventDefault();
    if (!qForm.question.trim()) {
      notify('Field Pertanyaan wajib diisi.', 'error');
      return;
    }
    const cleanedOptions = qForm.options.map((o) => o.trim());
    if (qForm.type === 'BS' && cleanedOptions.some((o) => !o)) {
      notify('Mohon lengkapi semua teks pernyataan sebelum menyimpan soal.', 'error');
      return;
    }
    const payload = {
      subject: qForm.subject || 'Umum',
      grade: qForm.grade || 'SMP / Sederajat',
      topic: qForm.topic,
      competency: qForm.competency,
      type: qForm.type,
      stimulusTitle: qForm.stimulusTitle,
      stimulus: qForm.stimulus.trim(),
      question: qForm.question.trim(),
      imageUrl: qForm.imageUrl,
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

    if (editingQuestionId) {
      const updatedQ = { id: editingQuestionId, ...payload };
      setQuestions((prev) => prev.map((q) => (q.id === editingQuestionId ? updatedQ : q)));
      saveToFirestore('questions', editingQuestionId, updatedQ);
      notify(`Soal ${editingQuestionId} berhasil diperbarui!`, 'success');
      setEditingQuestionId(null);
    } else {
      const newQ = { id: genId('Q'), ...payload };
      setQuestions((prev) => [...prev, newQ]);
      saveToFirestore('questions', newQ.id, newQ);
      notify(`Soal ${newQ.id} berhasil ditambahkan ke Bank Soal!`, 'success');
    }

    setQForm({
      subject: qForm.subject,
      grade: qForm.grade,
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
    setActiveLatexTarget({ field: 'question', index: null });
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
      options: Array.isArray(q.options) && q.options.length > 0 ? [...q.options] : ['', '', '', ''],
      correctAnswers: Array.isArray(q.correctAnswers) ? [...q.correctAnswers] : [0],
    });
    setActiveLatexTarget({ field: 'question', index: null });
    notify(`Memuat soal ${q.id} untuk diedit.`, 'info');
  };

  const handleDeleteQuestion = (qId) => {
    setQuestions((prev) => prev.filter((q) => q.id !== qId));
    // Lepaskan juga referensi soal dari event
    setEvents((prev) =>
      prev.map((ev) => {
        const ids = ev.settings?.selectedQuestionIds || [];
        if (!ids.includes(qId)) return ev;
        const nextIds = ids.filter((id) => id !== qId);
        const updated = { ...ev, settings: { ...ev.settings, selectedQuestionIds: nextIds } };
        saveToFirestore('events', ev.id, updated);
        return updated;
      })
    );
    deleteFromFirestore('questions', qId);
    if (editingQuestionId === qId) {
      setEditingQuestionId(null);
    }
    notify(`Soal ${qId} berhasil dihapus dari Bank Soal.`, 'success');
  };

  const toggleQuestionInEvent = (qId) => {
    if (!managedEvent) return;
    const currentIds = managedEvent.settings?.selectedQuestionIds || [];
    const nextIds = currentIds.includes(qId)
      ? currentIds.filter((id) => id !== qId)
      : [...currentIds, qId];
    updateEventSettings(managedEvent.id, { selectedQuestionIds: nextIds });
  };

  // =========================================================================
  // HANDLERS: ADMIN
  // =========================================================================
  const handleAdminLogin = (e) => {
    e.preventDefault();
    const u = adminLoginForm.username.trim().toLowerCase();
    const p = adminLoginForm.password;
    const found = users.find(
      (usr) => usr.role === 'admin' && usr.username.toLowerCase() === u && usr.password === p
    );
    if (!found) {
      notify('Username atau password Administrator salah.', 'error');
      return;
    }
    if (found.active === false) {
      notify('Akun Administrator Anda sedang dinonaktifkan.', 'error');
      return;
    }
    setLoggedInAdmin(found);
    setAdminLoginForm({ username: '', password: '' });
    notify(`Login Admin berhasil. Halo, ${found.name}!`, 'success');
  };

  const handleSaveEvent = (e) => {
    e.preventDefault();
    if (!eventForm.name.trim()) {
      notify('Nama event wajib diisi.', 'error');
      return;
    }
    if (editingEventId) {
      const existing = events.find((ev) => ev.id === editingEventId);
      const updated = {
        ...existing,
        name: eventForm.name.trim(),
        startDate: eventForm.startDate,
        endDate: eventForm.endDate,
        registrationDeadline: eventForm.registrationDeadline,
        status: eventForm.status,
        settings: {
          ...(existing?.settings || {}),
          durationMinutes: Number(eventForm.durationMinutes || 60),
          maxPerSession: Number(eventForm.maxPerSession || 20),
          showScore: existing?.settings?.showScore ?? true,
          selectedQuestionIds: existing?.settings?.selectedQuestionIds || [],
        },
      };
      setEvents((prev) => prev.map((ev) => (ev.id === editingEventId ? updated : ev)));
      saveToFirestore('events', editingEventId, updated);
      notify(`Event ${updated.name} berhasil diperbarui!`, 'success');
      setEditingEventId(null);
    } else {
      const newEv = {
        id: genId('EV'),
        name: eventForm.name.trim(),
        startDate: eventForm.startDate,
        endDate: eventForm.endDate,
        registrationDeadline: eventForm.registrationDeadline,
        status: eventForm.status,
        settings: {
          durationMinutes: Number(eventForm.durationMinutes || 60),
          maxPerSession: Number(eventForm.maxPerSession || 20),
          showScore: true,
          selectedQuestionIds: [],
        },
      };
      setEvents((prev) => [...prev, newEv]);
      saveToFirestore('events', newEv.id, newEv);
      notify(`Event ${newEv.name} berhasil dibuat!`, 'success');
    }
    setEventForm({
      name: '',
      startDate: getTodayISO(),
      endDate: getOffsetDateISO(7),
      registrationDeadline: getOffsetDateISO(5),
      status: 'Active',
      durationMinutes: 60,
      maxPerSession: 20,
    });
  };

  const handleEditEvent = (ev) => {
    setEditingEventId(ev.id);
    setEventForm({
      name: ev.name || '',
      startDate: ev.startDate || getTodayISO(),
      endDate: ev.endDate || getOffsetDateISO(7),
      registrationDeadline: ev.registrationDeadline || ev.endDate || getTodayISO(),
      status: ev.status || 'Active',
      durationMinutes: ev.settings?.durationMinutes ?? 60,
      maxPerSession: ev.settings?.maxPerSession ?? 20,
    });
    notify(`Memuat event ${ev.name} untuk diedit.`, 'info');
  };

  const handleCancelEditEvent = () => {
    setEditingEventId(null);
    setEventForm({
      name: '',
      startDate: getTodayISO(),
      endDate: getOffsetDateISO(7),
      registrationDeadline: getOffsetDateISO(5),
      status: 'Active',
      durationMinutes: 60,
      maxPerSession: 20,
    });
  };

  const handleToggleEventStatus = (ev) => {
    const nextStatus = ev.status === 'Active' ? 'Non-Active' : 'Active';
    const updated = { ...ev, status: nextStatus };
    setEvents((prev) => prev.map((item) => (item.id === ev.id ? updated : item)));
    saveToFirestore('events', ev.id, updated);
    notify(
      nextStatus === 'Active'
        ? `Event "${ev.name}" diaktifkan kembali.`
        : `Event "${ev.name}" dinonaktifkan & disembunyikan dari Portal Informasi.`,
      'info'
    );
  };

  const handleToggleApproveParticipant = (p) => {
    const updated = { ...p, approved: !p.approved };
    setParticipants((prev) => prev.map((item) => (item.id === p.id ? updated : item)));
    saveToFirestore('participants', p.id, updated);
    notify(
      updated.approved
        ? `Pendaftaran ${p.name} disetujui.`
        : `Persetujuan ${p.name} dibatalkan.`,
      'success'
    );
  };

  const handleToggleActiveParticipant = (p) => {
    const nextActive = p.active === false ? true : false;
    const updated = { ...p, active: nextActive };
    setParticipants((prev) => prev.map((item) => (item.id === p.id ? updated : item)));
    saveToFirestore('participants', p.id, updated);
    notify(
      nextActive
        ? `Akun ${p.name} diaktifkan kembali.`
        : `Akun ${p.name} dinonaktifkan & tidak dapat login.`,
      'info'
    );
  };

  const handleSaveEditedParticipant = (e) => {
    e.preventDefault();
    if (!editingParticipant) return;
    if (!editingParticipant.name.trim() || !editingParticipant.username.trim()) {
      notify('Nama dan username peserta wajib diisi.', 'error');
      return;
    }
    const updated = {
      ...editingParticipant,
      name: editingParticipant.name.trim(),
      school: editingParticipant.school.trim() || '-',
      email: editingParticipant.email.trim() || '-',
      username: editingParticipant.username.trim(),
    };
    setParticipants((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
    saveToFirestore('participants', updated.id, updated);
    setEditingParticipant(null);
    notify(`Data akun ${updated.name} berhasil diperbarui!`, 'success');
  };

  const handleConfirmDelete = () => {
    if (!deleteConfirmTarget) return;
    const { type, id, label } = deleteConfirmTarget;
    if (type === 'event') {
      setEvents((prev) => prev.filter((ev) => ev.id !== id));
      deleteFromFirestore('events', id);
      if (manageEventId === id) {
        const remaining = events.filter((ev) => ev.id !== id);
        if (remaining[0]) setManageEventId(remaining[0].id);
      }
      notify(`Event "${label}" berhasil dihapus.`, 'success');
    } else if (type === 'participant') {
      setParticipants((prev) => prev.filter((p) => p.id !== id));
      deleteFromFirestore('participants', id);
      if (loggedInParticipantId === id) setLoggedInParticipantId(null);
      notify(`Akun peserta "${label}" berhasil dihapus.`, 'success');
    } else if (type === 'question') {
      handleDeleteQuestion(id);
    } else if (type === 'user') {
      const targetUser = users.find((u) => u.id === id);
      if (loggedInAdmin?.id === id) {
        notify('Tidak dapat menghapus akun Admin yang sedang digunakan.', 'error');
        setDeleteConfirmTarget(null);
        return;
      }
      if (targetUser?.role === 'admin' && targetUser.active !== false && activeAdminCount <= 1) {
        notify('Minimal harus ada 1 akun Admin aktif di sistem.', 'error');
        setDeleteConfirmTarget(null);
        return;
      }
      setUsers((prev) => prev.filter((u) => u.id !== id));
      deleteFromFirestore('users', id);
      if (editingUserId === id) {
        setEditingUserId(null);
        setUserForm({ name: '', role: 'mentor', username: '', password: '', active: true });
        setShowUserPassword(false);
      }
      if (loggedInMentor?.id === id) setLoggedInMentor(null);
      notify(`Berhasil menghapus ${label}.`, 'success');
    }
    setDeleteConfirmTarget(null);
  };

  // Kelola Akun Admin & Mentor (Tambah / Edit / Nonaktifkan / Aktifkan)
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

  const handleSaveUser = (e) => {
    e.preventDefault();
    const cleanName = userForm.name.trim();
    const cleanUsername = userForm.username.trim();
    const cleanPassword = userForm.password;

    if (!cleanName || !cleanUsername) {
      notify('Nama lengkap dan username wajib diisi.', 'error');
      return;
    }
    if (!editingUserId && !cleanPassword.trim()) {
      notify('Password wajib diisi untuk akun baru.', 'error');
      return;
    }

    const duplicate = users.some(
      (u) =>
        u.id !== editingUserId &&
        String(u.username || '').toLowerCase() === cleanUsername.toLowerCase()
    );
    if (duplicate) {
      notify('Username tersebut sudah digunakan oleh akun Admin/Mentor lain.', 'error');
      return;
    }

    if (editingUserId) {
      const existing = users.find((u) => u.id === editingUserId);
      if (!existing) {
        resetUserForm();
        return;
      }

      const isSelf = loggedInAdmin?.id === existing.id;
      const isLastActiveAdmin =
        existing.role === 'admin' && existing.active !== false && activeAdminCount <= 1;

      if (isSelf && !userForm.active) {
        notify(
          'Tidak dapat menonaktifkan akun Admin yang sedang digunakan. Buat akun Admin baru dan login terlebih dahulu.',
          'error'
        );
        return;
      }
      if (isSelf && userForm.role !== 'admin') {
        notify('Tidak dapat mengubah role akun Admin yang sedang digunakan menjadi Mentor.', 'error');
        return;
      }
      if (isLastActiveAdmin && (!userForm.active || userForm.role !== 'admin')) {
        notify('Minimal harus ada 1 akun Admin aktif di sistem.', 'error');
        return;
      }

      const updated = {
        ...existing,
        name: cleanName,
        role: userForm.role,
        username: cleanUsername,
        password: cleanPassword.trim() ? cleanPassword : existing.password,
        active: Boolean(userForm.active),
        isDefault: isDefaultUserAccount(existing),
      };

      setUsers((prev) => prev.map((u) => (u.id === existing.id ? updated : u)));
      saveToFirestore('users', updated.id, updated);
      if (isSelf) setLoggedInAdmin(updated);
      if (loggedInMentor?.id === updated.id) {
        setLoggedInMentor(updated.active === false || updated.role !== 'mentor' ? null : updated);
      }
      notify(`Akun "${updated.name}" (@${updated.username}) berhasil diperbarui!`, 'success');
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
      saveToFirestore('users', newUser.id, newUser);
      notify(
        `Akun ${newUser.role === 'admin' ? 'Admin' : 'Mentor'} "${newUser.name}" berhasil ditambahkan!`,
        'success'
      );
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
    notify(`Memuat akun "${u.name}" untuk diedit.`, 'info');
  };

  const handleToggleActiveUser = (u) => {
    const nextActive = u.active === false ? true : false;
    if (!nextActive) {
      if (loggedInAdmin?.id === u.id) {
        notify(
          'Tidak dapat menonaktifkan akun Admin yang sedang digunakan. Buat akun Admin baru, login dengannya, lalu nonaktifkan akun ini.',
          'error'
        );
        return;
      }
      if (u.role === 'admin' && activeAdminCount <= 1) {
        notify('Minimal harus ada 1 akun Admin aktif di sistem.', 'error');
        return;
      }
    }

    const updated = { ...u, active: nextActive, isDefault: isDefaultUserAccount(u) };
    setUsers((prev) => prev.map((item) => (item.id === u.id ? updated : item)));
    saveToFirestore('users', u.id, updated);
    if (!nextActive && loggedInMentor?.id === u.id) {
      setLoggedInMentor(null);
    }
    notify(
      nextActive
        ? `Akun "${u.name}" (@${u.username}) diaktifkan kembali.`
        : `Akun "${u.name}" (@${u.username}) dinonaktifkan dan tidak dapat login.`,
      'info'
    );
  };

  const handleGenerateSchedule = (e) => {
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

    const ev = eventMap[eventId];
    if (!ev) {
      notify('Event tidak ditemukan.', 'error');
      return;
    }

    const sessionsCount = Math.max(1, Number(sessionsPerDay) || 1);
    const durationMin = Math.max(10, Number(durationMinutes) || 60);
    const breakMin = Math.max(0, Number(breakMinutes) || 0);
    const capacity = Math.max(1, Number(capacityPerSession) || 1);
    const baseStartMin = parseTimeToMinutes(startTime) ?? 8 * 60;

    // Parsing tanggal lokal YYYY-MM-DD agar tidak bergeser zona waktu
    const dateParts = String(startDate || getTodayISO()).split('-').map(Number);
    const startYear = dateParts[0] || new Date().getFullYear();
    const startMonth = (dateParts[1] || 1) - 1;
    const startDay = dateParts[2] || 1;

    // Lewati peserta yang belum disetujui, non-aktif, atau sudah selesai ujian
    const eventParticipants = participants.filter((p) => p.eventId === eventId);
    const eligible = eventParticipants.filter(
      (p) => p.approved && p.active !== false && !p.submitted
    );
    const skippedCount = eventParticipants.filter(
      (p) => p.submitted || p.active === false
    ).length;

    if (eligible.length === 0) {
      notify(
        'Tidak ada peserta disetujui & aktif yang belum selesai untuk dijadwalkan pada event ini.',
        'info'
      );
      return;
    }

    const updatedById = {};
    let hasTimeOverflow = false;

    eligible.forEach((p, idx) => {
      const globalSessionIdx = Math.floor(idx / capacity);
      const dayOffset = Math.floor(globalSessionIdx / sessionsCount);
      const sessionOfDay = globalSessionIdx % sessionsCount;

      const sessionStartMin = baseStartMin + sessionOfDay * (durationMin + breakMin);
      const sessionEndMin = sessionStartMin + durationMin;
      if (sessionEndMin > 23 * 60 + 59) {
        hasTimeOverflow = true;
      }

      const sessionDate = toLocalISODate(
        new Date(startYear, startMonth, startDay + dayOffset)
      );

      updatedById[p.id] = {
        ...p,
        schedule: {
          date: sessionDate,
          session: `Sesi ${sessionOfDay + 1}`,
          timeRange: `${formatMinutesToHHMM(sessionStartMin)} - ${formatMinutesToHHMM(sessionEndMin)}`,
        },
      };
    });

    setParticipants((prev) => prev.map((p) => updatedById[p.id] || p));
    Object.values(updatedById).forEach((updated) => {
      saveToFirestore('participants', updated.id, { schedule: updated.schedule });
    });

    setAdminSchedulePage(1);

    if (hasTimeOverflow) {
      notify(
        `Jadwal ${eligible.length} peserta dibuat, namun ada sesi melewati 23:59. Kurangi sesi/hari atau durasi jika perlu.`,
        'info'
      );
    } else {
      notify(
        `Berhasil membuat jadwal untuk ${eligible.length} peserta${
          skippedCount > 0 ? ` (${skippedCount} peserta selesai/non-aktif dilewati)` : ''
        }.`,
        'success'
      );
    }
  };

  const handleSaveEditedSchedule = (e) => {
    e.preventDefault();
    if (!editingScheduleParticipant) return;
    if (editingScheduleParticipant.submitted) {
      notify('Jadwal peserta yang sudah selesai ujian tidak dapat diubah.', 'error');
      setEditingScheduleParticipant(null);
      return;
    }
    const targetId = editingScheduleParticipant.id;
    const newSchedule = {
      date: editingScheduleParticipant.scheduleDate,
      session: editingScheduleParticipant.sessionName.trim() || 'Sesi 1',
      timeRange: editingScheduleParticipant.timeRange.trim() || '08:00 - 09:00',
    };
    setParticipants((prev) =>
      prev.map((p) => {
        if (p.id !== targetId) return p;
        const updated = { ...p, schedule: newSchedule };
        saveToFirestore('participants', p.id, updated);
        return updated;
      })
    );
    setEditingScheduleParticipant(null);
    notify(`Jadwal ${editingScheduleParticipant.name} berhasil diperbarui.`, 'success');
  };

  // =========================================================================
  // HANDLERS: CETAK PDF & UNDUH CSV
  // =========================================================================
  const openPrintTable = (title, subtitle, rows, stats = null) => {
    setPrintPreviewData({
      mode: 'table',
      title,
      subtitle,
      rows,
      stats,
      printedAt: new Date().toLocaleString('id-ID'),
    });
  };

  const openPrintReceipt = (record) => {
    const ev = eventMap[record.eventId];
    const eventRanked = buildRankedRows(
      participants.filter((p) => p.eventId === record.eventId)
    );
    const rankRow = eventRanked.find((r) => r.id === record.id);
    setPrintPreviewData({
      mode: 'receipt',
      title: 'Bukti Hasil Ujian Peserta',
      subtitle: ev?.name || record.eventId,
      record,
      event: ev,
      rank: rankRow?.rank || '-',
      totalCompleted: eventRanked.length,
      showScore: ev?.settings?.showScore !== false,
      printedAt: new Date().toLocaleString('id-ID'),
    });
  };

  const exportResultsCSV = (filename, rows) => {
    const headers = ['Peringkat', 'Event', 'Nama Peserta', 'Sekolah', 'Jenjang', 'Tanggal Sesi', 'Sesi', 'Nilai'];
    const data = rows.map((r) => [
      r.rank,
      eventMap[r.eventId]?.name || r.eventId,
      r.name,
      r.school,
      r.level || 'SMP',
      r.schedule?.date || '-',
      r.schedule?.session || '-',
      r.score ?? 0,
    ]);
    triggerCsvDownload(filename, headers, data);
    notify(`Berhasil mengunduh ${filename}`, 'success');
  };

  // =========================================================================
  // RENDER UI
  // =========================================================================
  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 font-sans">
      {/* CSS khusus cetak agar hasil PDF/Print bersih tanpa navigasi */}
      <style>{`
        @media print {
          body * { visibility: hidden; }
          #eduspark-print-area, #eduspark-print-area * { visibility: visible; }
          #eduspark-print-area {
            position: fixed;
            left: 0;
            top: 0;
            width: 100%;
            background: white !important;
            box-shadow: none !important;
            border: none !important;
            padding: 16px !important;
          }
          .no-print { display: none !important; }
        }
      `}</style>

      {/* TOAST NOTIFICATION */}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 max-w-sm px-4 py-3 rounded-xl shadow-lg border text-sm font-medium flex items-start gap-2.5 no-print ${
            toast.type === 'success'
              ? 'bg-emerald-600 text-white border-emerald-700'
              : toast.type === 'error'
              ? 'bg-rose-600 text-white border-rose-700'
              : 'bg-slate-900 text-white border-slate-800'
          }`}
        >
          <span className="flex-1">{toast.message}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="opacity-80 hover:opacity-100 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* HEADER & NAVIGASI */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200 shadow-sm no-print">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          {/* Logo Brand */}
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white flex items-center justify-center shadow-sm">
              <GraduationCap className="w-6 h-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-extrabold text-lg leading-tight text-slate-900">EduSpark</h1>
                <span
                  className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                    firestoreStatus === 'connected'
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : firestoreStatus === 'connecting'
                      ? 'bg-amber-50 text-amber-700 border-amber-200'
                      : 'bg-slate-100 text-slate-600 border-slate-200'
                  }`}
                >
                  {firestoreStatus === 'connected' ? (
                    <>
                      <Wifi className="w-3 h-3" /> Firestore: daftar-nilai-smp
                    </>
                  ) : firestoreStatus === 'connecting' ? (
                    <>
                      <RefreshCw className="w-3 h-3 animate-spin" /> Menghubungkan...
                    </>
                  ) : (
                    <>
                      <WifiOff className="w-3 h-3" /> Mode Simulasi Lokal
                    </>
                  )}
                </span>
              </div>
              <p className="text-[11px] text-slate-500">
                Sistem Ujian &amp; Evaluasi Berbasis ANBK / TKA
              </p>
            </div>
          </div>

          {/* Menu Bar Atas: disembunyikan otomatis saat peserta sudah login */}
          {loggedInParticipant ? (
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-full border ${
                  examParticipantId
                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                    : 'bg-indigo-50 text-indigo-700 border-indigo-200'
                }`}
              >
                {examParticipantId ? (
                  <>
                    <Clock className="w-3.5 h-3.5" /> Mode Ujian Aktif
                  </>
                ) : (
                  <>
                    <UserCheck className="w-3.5 h-3.5" /> Mode Peserta Aktif
                  </>
                )}
              </span>
              <span className="text-xs font-semibold text-slate-700 hidden sm:inline">
                {loggedInParticipant.name}
              </span>
              {!examParticipantId && (
                <button
                  type="button"
                  onClick={handleParticipantLogout}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-2 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 transition"
                >
                  <LogOut className="w-3.5 h-3.5" /> Keluar
                </button>
              )}
            </div>
          ) : (
            <nav className="flex flex-wrap items-center gap-1.5 text-xs sm:text-sm">
              {[
                { id: 'pengumuman', label: 'Informasi', icon: BookOpen },
                { id: 'daftar', label: 'Pendaftaran', icon: UserPlus },
                { id: 'peserta', label: 'Login Peserta', icon: GraduationCap },
                { id: 'mentor', label: 'Mentor', icon: Settings },
                { id: 'admin', label: 'Admin', icon: Shield },
              ].map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveTab(item.id)}
                    className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl font-semibold transition ${
                      isActive
                        ? 'bg-indigo-600 text-white shadow-sm'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          )}
        </div>
      </header>

      {/* KONTEN UTAMA */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* ================================================================= */}
        {/* TAB 1: PORTAL INFORMASI (HANYA MENAMPILKAN EVENT BERSTATUS ACTIVE) */}
        {/* ================================================================= */}
        {activeTab === 'pengumuman' && !loggedInParticipant && (
          <div className="space-y-6">
            {/* Hero / Ringkasan */}
            <section className="bg-gradient-to-br from-indigo-600 via-indigo-700 to-violet-700 rounded-3xl p-6 sm:p-8 text-white shadow-md">
              <div className="max-w-3xl space-y-3">
                <span className="inline-block text-xs font-bold uppercase tracking-wider px-3 py-1 rounded-full bg-white/15 border border-white/25">
                  Portal Informasi Resmi
                </span>
                <h2 className="text-2xl sm:text-3xl font-extrabold leading-snug">
                  Platform Tryout &amp; Evaluasi Modern Berstandar ANBK / TKA
                </h2>
                <p className="text-sm sm:text-base text-indigo-100">
                  Pantau event tes yang sedang aktif, jadwal sesi peserta, dan hasil peringkat terbaru.
                  Mendukung soal Pilihan Ganda, PG Multi, dan Kategori Benar/Salah dengan persamaan matematika LaTeX.
                </p>
                <div className="flex flex-wrap gap-3 pt-2">
                  <button
                    type="button"
                    disabled={allActiveEventsRegClosed}
                    onClick={() => setActiveTab('daftar')}
                    className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-xl font-bold text-sm transition shadow-sm ${
                      allActiveEventsRegClosed
                        ? 'bg-slate-200/90 text-slate-500 cursor-not-allowed'
                        : 'bg-white text-indigo-700 hover:bg-indigo-50'
                    }`}
                  >
                    {allActiveEventsRegClosed ? (
                      <>
                        <Lock className="w-4 h-4" /> Pendaftaran Ditutup
                      </>
                    ) : (
                      <>
                        <UserPlus className="w-4 h-4" /> Daftar Event Sekarang
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('peserta')}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl font-bold text-sm bg-indigo-500/40 hover:bg-indigo-500/60 border border-white/30 text-white transition"
                  >
                    <GraduationCap className="w-4 h-4" /> Login Peserta
                  </button>
                </div>
              </div>
            </section>

            {/* Daftar Event Test Aktif */}
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-lg text-slate-900">Event Test Sedang Berlangsung</h3>
                <span className="text-xs font-semibold text-slate-500">
                  {activeEvents.length} Event Aktif
                </span>
              </div>

              {activeEvents.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-500">
                  Saat ini belum ada event tes yang berstatus aktif.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {activeEvents.map((ev) => {
                    const closed = isRegistrationClosed(ev, todayISO);
                    return (
                      <div
                        key={ev.id}
                        className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm flex flex-col justify-between gap-4"
                      >
                        <div className="space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                              Event Aktif
                            </span>
                            <span
                              className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${
                                closed
                                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                                  : 'bg-indigo-50 text-indigo-700 border-indigo-200'
                              }`}
                            >
                              {closed ? 'Pendaftaran Ditutup' : 'Pendaftaran Dibuka'}
                            </span>
                          </div>
                          <h4 className="font-bold text-base text-slate-900">{ev.name}</h4>
                          <div className="text-xs text-slate-600 space-y-1">
                            <p className="flex items-center gap-1.5">
                              <Calendar className="w-3.5 h-3.5 text-indigo-600" />
                              Pelaksanaan: {formatDateIndo(ev.startDate)} – {formatDateIndo(ev.endDate)}
                            </p>
                            <p className="flex items-center gap-1.5">
                              <Clock className="w-3.5 h-3.5 text-amber-600" />
                              Batas Pendaftaran:{' '}
                              <strong className={closed ? 'text-rose-700' : 'text-slate-800'}>
                                {formatDateIndo(ev.registrationDeadline)}
                              </strong>
                            </p>
                            <p className="flex items-center gap-1.5">
                              <BookOpen className="w-3.5 h-3.5 text-slate-500" />
                              Durasi: {ev.settings?.durationMinutes ?? 60} menit •{' '}
                              {ev.settings?.selectedQuestionIds?.length ?? 0} soal
                            </p>
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={closed}
                          onClick={() => {
                            setRegForm((prev) => ({ ...prev, eventId: ev.id }));
                            setActiveTab('daftar');
                          }}
                          className={`w-full py-2.5 rounded-xl font-semibold text-sm transition ${
                            closed
                              ? 'bg-slate-200 text-slate-500 cursor-not-allowed'
                              : 'bg-indigo-600 hover:bg-indigo-700 text-white'
                          }`}
                        >
                          {closed ? 'Pendaftaran Ditutup' : 'Daftar Event Ini'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Jadwal Pelaksanaan Peserta (Event Aktif Saja) */}
            <section className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-bold text-lg text-slate-900">Jadwal Pelaksanaan Peserta</h3>
                  <p className="text-xs text-slate-500">
                    Menampilkan jadwal peserta dari event yang sedang berstatus Active.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <select
                    value={infoEventFilter}
                    onChange={(e) => {
                      setInfoEventFilter(e.target.value);
                      setInfoSchedulePage(1);
                    }}
                    className="px-3 py-2 rounded-lg border border-slate-300 bg-white"
                  >
                    <option value="ALL">Semua Event Aktif</option>
                    {activeEvents.map((ev) => (
                      <option key={ev.id} value={ev.id}>
                        {ev.name}
                      </option>
                    ))}
                  </select>
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                    <input
                      placeholder="Cari peserta / sekolah..."
                      value={infoScheduleSearch}
                      onChange={(e) => {
                        setInfoScheduleSearch(e.target.value);
                        setInfoSchedulePage(1);
                      }}
                      className="pl-8 pr-3 py-2 rounded-lg border border-slate-300"
                    />
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left border-collapse">
                  <thead className="bg-slate-50 text-slate-600 text-xs uppercase border-b border-slate-200">
                    <tr>
                      <th className="py-2.5 px-3">Peserta</th>
                      <th className="py-2.5 px-3">Sekolah</th>
                      <th className="py-2.5 px-3">Event</th>
                      <th className="py-2.5 px-3">Tanggal</th>
                      <th className="py-2.5 px-3">Sesi &amp; Waktu</th>
                      <th className="py-2.5 px-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {pagedInfoSchedules.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-xs text-slate-500">
                          Belum ada jadwal peserta untuk event aktif.
                        </td>
                      </tr>
                    ) : (
                      pagedInfoSchedules.map((p) => (
                        <tr key={p.id} className="hover:bg-slate-50/70">
                          <td className="py-2.5 px-3 font-semibold text-slate-900">{p.name}</td>
                          <td className="py-2.5 px-3 text-slate-600">{p.school}</td>
                          <td className="py-2.5 px-3 text-xs text-slate-600">
                            {eventMap[p.eventId]?.name || p.eventId}
                          </td>
                          <td className="py-2.5 px-3 text-xs">{formatDateIndo(p.schedule?.date)}</td>
                          <td className="py-2.5 px-3 text-xs">
                            <span className="font-semibold text-indigo-700">
                              {p.schedule?.session}
                            </span>{' '}
                            ({p.schedule?.timeRange})
                          </td>
                          <td className="py-2.5 px-3">
                            {p.submitted ? (
                              <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                                Selesai
                              </span>
                            ) : (
                              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-sky-50 text-sky-700 border border-sky-200">
                                Terjadwal
                              </span>
                            )}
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
                totalItems={filteredInfoSchedules.length}
                pageSize={INFO_PAGE_SIZE}
                onPageChange={setInfoSchedulePage}
              />
            </section>

            {/* Hasil Event Test & Peringkat (Event Aktif Saja) */}
            <section className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-bold text-lg text-slate-900 flex items-center gap-2">
                    <Award className="w-5 h-5 text-amber-500" />
                    Hasil Event Test &amp; Peringkat
                  </h3>
                  <p className="text-xs text-slate-500">
                    Otomatis disembunyikan ketika event dinonaktifkan oleh Administrator.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <select
                    value={infoRankEventFilter}
                    onChange={(e) => {
                      setInfoRankEventFilter(e.target.value);
                      setInfoRankPage(1);
                    }}
                    className="px-3 py-2 rounded-lg border border-slate-300 bg-white"
                  >
                    <option value="ALL">Semua Event Aktif</option>
                    {activeEvents.map((ev) => (
                      <option key={ev.id} value={ev.id}>
                        {ev.name}
                      </option>
                    ))}
                  </select>
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                    <input
                      placeholder="Cari nama / sekolah..."
                      value={infoRankSearch}
                      onChange={(e) => {
                        setInfoRankSearch(e.target.value);
                        setInfoRankPage(1);
                      }}
                      className="pl-8 pr-3 py-2 rounded-lg border border-slate-300"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={filteredInfoRanks.length === 0}
                    onClick={() =>
                      openPrintTable(
                        'Pengumuman Hasil Event Test & Peringkat',
                        infoRankEventFilter === 'ALL'
                          ? 'Semua Event Aktif'
                          : eventMap[infoRankEventFilter]?.name || infoRankEventFilter,
                        filteredInfoRanks
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white font-semibold"
                  >
                    <Printer className="w-3.5 h-3.5" /> Cetak
                  </button>
                  <button
                    type="button"
                    disabled={filteredInfoRanks.length === 0}
                    onClick={() =>
                      exportResultsCSV(
                        `hasil-event-aktif-${todayISO}.csv`,
                        filteredInfoRanks
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white font-semibold"
                  >
                    <Download className="w-3.5 h-3.5" /> CSV
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left border-collapse">
                  <thead className="bg-slate-50 text-slate-600 text-xs uppercase border-b border-slate-200">
                    <tr>
                      <th className="py-2.5 px-3 w-20">Rank</th>
                      <th className="py-2.5 px-3">Peserta</th>
                      <th className="py-2.5 px-3">Sekolah</th>
                      <th className="py-2.5 px-3">Event</th>
                      <th className="py-2.5 px-3 text-right">Nilai</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {pagedInfoRanks.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-8 text-center text-xs text-slate-500">
                          Belum ada pengumuman hasil untuk event aktif.
                        </td>
                      </tr>
                    ) : (
                      pagedInfoRanks.map((r) => (
                        <tr key={r.id} className="hover:bg-slate-50/70">
                          <td className="py-2.5 px-3">
                            <span
                              className={`inline-flex items-center justify-center w-7 h-7 rounded-full text-xs font-extrabold ${
                                r.rank === 1
                                  ? 'bg-amber-100 text-amber-800 border border-amber-300'
                                  : r.rank === 2
                                  ? 'bg-slate-200 text-slate-800'
                                  : r.rank === 3
                                  ? 'bg-orange-100 text-orange-800'
                                  : 'bg-slate-100 text-slate-600'
                              }`}
                            >
                              {r.rank}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 font-semibold text-slate-900">{r.name}</td>
                          <td className="py-2.5 px-3 text-slate-600">{r.school}</td>
                          <td className="py-2.5 px-3 text-xs text-slate-600">
                            {eventMap[r.eventId]?.name || r.eventId}
                          </td>
                          <td className="py-2.5 px-3 text-right font-extrabold text-indigo-700">
                            {eventMap[r.eventId]?.settings?.showScore === false
                              ? 'Tersembunyi'
                              : r.score ?? 0}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              <PaginationBar
                page={Math.min(infoRankPage, infoRankTotalPages)}
                totalPages={infoRankTotalPages}
                totalItems={filteredInfoRanks.length}
                pageSize={INFO_PAGE_SIZE}
                onPageChange={setInfoRankPage}
              />
            </section>
          </div>
        )}

        {/* ================================================================= */}
        {/* TAB 2: PENDAFTARAN PESERTA                                         */}
        {/* ================================================================= */}
        {activeTab === 'daftar' && !loggedInParticipant && (
          <div className="max-w-3xl mx-auto space-y-6">
            <section className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
              <div>
                <h2 className="text-xl font-extrabold text-slate-900">Formulir Pendaftaran Peserta</h2>
                <p className="text-sm text-slate-500">
                  Pilih event tes yang masih membuka pendaftaran. Akun baru akan aktif setelah disetujui Administrator.
                </p>
              </div>

              <form onSubmit={handleRegisterParticipant} className="space-y-4 text-sm">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700">Pilih Event Test</label>
                  <select
                    required
                    value={regForm.eventId}
                    onChange={(e) => setRegForm({ ...regForm, eventId: e.target.value })}
                    className="w-full px-3 py-2.5 border border-slate-300 rounded-xl bg-white"
                  >
                    {activeEvents.map((ev) => {
                      const closed = isRegistrationClosed(ev, todayISO);
                      return (
                        <option key={ev.id} value={ev.id}>
                          {ev.name} {closed ? '(Pendaftaran Ditutup)' : `(Batas: ${formatDateIndo(ev.registrationDeadline)})`}
                        </option>
                      );
                    })}
                  </select>
                  {(() => {
                    const selectedEv = eventMap[regForm.eventId];
                    if (!selectedEv) return null;
                    const closed = isRegistrationClosed(selectedEv, todayISO);
                    return (
                      <p
                        className={`text-xs font-medium px-3 py-2 rounded-lg border ${
                          closed
                            ? 'bg-rose-50 text-rose-700 border-rose-200'
                            : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        }`}
                      >
                        {closed
                          ? `Pendaftaran untuk "${selectedEv.name}" telah ditutup pada ${formatDateIndo(selectedEv.registrationDeadline)}. Event tes tetap berjalan bagi peserta yang sudah terdaftar.`
                          : `Pendaftaran dibuka sampai ${formatDateIndo(selectedEv.registrationDeadline)}.`}
                      </p>
                    );
                  })()}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-700">Nama Lengkap *</label>
                    <input
                      required
                      placeholder="Nama sesuai identitas"
                      value={regForm.name}
                      onChange={(e) => setRegForm({ ...regForm, name: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-700">Jenis Kelamin</label>
                    <select
                      value={regForm.gender}
                      onChange={(e) => setRegForm({ ...regForm, gender: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="Laki-laki">Laki-laki</option>
                      <option value="Perempuan">Perempuan</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-700">Jenjang</label>
                    <select
                      value={regForm.level}
                      onChange={(e) => setRegForm({ ...regForm, level: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="SD">SD / Sederajat</option>
                      <option value="SMP">SMP / Sederajat</option>
                      <option value="SMA">SMA / Sederajat</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-700">Asal Sekolah</label>
                    <input
                      placeholder="Contoh: SMPN 1 Yogyakarta"
                      value={regForm.school}
                      onChange={(e) => setRegForm({ ...regForm, school: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div className="space-y-1 sm:col-span-2">
                    <label className="text-xs font-semibold text-slate-700">Email</label>
                    <input
                      type="email"
                      placeholder="nama@sekolah.sch.id"
                      value={regForm.email}
                      onChange={(e) => setRegForm({ ...regForm, email: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-700">Username *</label>
                    <input
                      required
                      placeholder="Buat username unik"
                      value={regForm.username}
                      onChange={(e) => setRegForm({ ...regForm, username: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-700">Password *</label>
                    <input
                      required
                      type="password"
                      placeholder="Buat password"
                      value={regForm.password}
                      onChange={(e) => setRegForm({ ...regForm, password: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>

                {(() => {
                  const selectedEv = eventMap[regForm.eventId];
                  const closed = isRegistrationClosed(selectedEv, todayISO);
                  return (
                    <button
                      type="submit"
                      disabled={closed}
                      className={`w-full py-3 rounded-xl font-bold text-sm transition ${
                        closed
                          ? 'bg-slate-200 text-slate-500 cursor-not-allowed'
                          : 'bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm'
                      }`}
                    >
                      {closed ? 'Pendaftaran Ditutup' : 'Daftar Event'}
                    </button>
                  );
                })()}
              </form>
            </section>
          </div>
        )}

        {/* ================================================================= */}
        {/* TAB 3: PORTAL PESERTA & RUANG UJIAN                                */}
        {/* ================================================================= */}
        {(activeTab === 'peserta' || loggedInParticipant) && (
          <div>
            {/* Halaman Login Peserta (Bersih tanpa akun demo) */}
            {!loggedInParticipant ? (
              <div className="max-w-md mx-auto bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-5">
                <div className="text-center space-y-1">
                  <div className="w-12 h-12 mx-auto rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                    <GraduationCap className="w-6 h-6" />
                  </div>
                  <h2 className="text-xl font-extrabold text-slate-900">Login Peserta</h2>
                  <p className="text-xs text-slate-500">
                    Masukkan username dan password akun peserta Anda untuk mengakses jadwal dan ruang ujian.
                  </p>
                </div>

                <form onSubmit={handleParticipantLogin} className="space-y-3 text-sm">
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-700">Username</label>
                    <input
                      required
                      placeholder="Masukkan username"
                      value={participantLoginForm.username}
                      onChange={(e) =>
                        setParticipantLoginForm({
                          ...participantLoginForm,
                          username: e.target.value,
                        })
                      }
                      className="w-full px-3 py-2.5 border border-slate-300 rounded-xl"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-700">Password</label>
                    <input
                      required
                      type="password"
                      placeholder="Masukkan password"
                      value={participantLoginForm.password}
                      onChange={(e) =>
                        setParticipantLoginForm({
                          ...participantLoginForm,
                          password: e.target.value,
                        })
                      }
                      className="w-full px-3 py-2.5 border border-slate-300 rounded-xl"
                    />
                  </div>
                  <button
                    type="submit"
                    className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold transition shadow-sm"
                  >
                    Masuk sebagai Peserta
                  </button>
                </form>
              </div>
            ) : activeExamRecord ? (
              /* RUANG UJIAN AKTIF */
              <div className="space-y-5">
                <div className="sticky top-[68px] z-20 bg-white border border-slate-200 rounded-2xl p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-indigo-600">
                      {eventMap[activeExamRecord.eventId]?.name || 'Ruang Ujian'}
                    </p>
                    <p className="text-sm font-bold text-slate-900">
                      Terjawab:{' '}
                      {
                        (downloadedQuestions.length > 0 ? downloadedQuestions : activeTestQuestions).filter((q) => {
                          const a = answers[q.id];
                          if (q.type === 'BS') {
                            return Array.isArray(a) && a.length >= q.options.length && a.every((v) => v === 0 || v === 1);
                          }
                          return Array.isArray(a) && a.length > 0;
                        }).length
                      }{' '}
                      / {(downloadedQuestions.length > 0 ? downloadedQuestions : activeTestQuestions).length} soal
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <div
                      className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl font-mono font-bold text-sm border ${
                        timeLeftSeconds <= 300
                          ? 'bg-rose-50 text-rose-700 border-rose-200'
                          : 'bg-indigo-50 text-indigo-700 border-indigo-200'
                      }`}
                    >
                      <Clock className="w-4 h-4" />
                      {formatTimer(timeLeftSeconds)}
                    </div>
                    <button
                      type="button"
                      onClick={() => setConfirmSubmitModal(true)}
                      className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm shadow-sm"
                    >
                      Kirim Jawaban
                    </button>
                  </div>
                </div>

                <div className="space-y-4">
                  {(downloadedQuestions.length > 0 ? downloadedQuestions : activeTestQuestions).map((q, idx) => {
                    const selected = answers[q.id] || [];
                    const parts = getQuestionParts(q);
                    return (
                      <section
                        key={q.id}
                        className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-3.5"
                      >
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-bold text-indigo-700">Soal #{idx + 1}</span>
                          <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-semibold">
                            {q.type === 'PG_MULTI'
                              ? 'PG Multi Jawaban'
                              : q.type === 'BS'
                              ? 'Kategori (ANBK / TKA)'
                              : 'Pilihan Ganda'}
                          </span>
                        </div>

                        {/* Kotak Stimulus */}
                        {parts.stimulus && (
                          <div className="p-3.5 rounded-xl bg-indigo-50/60 border-l-4 border-indigo-500 border border-indigo-100 space-y-1.5">
                            <p className="text-[10px] font-bold uppercase tracking-wider text-indigo-700">
                              Stimulus
                            </p>
                            {q.stimulusTitle && (
                              <p className="font-bold text-sm text-slate-900">{q.stimulusTitle}</p>
                            )}
                            <div className="text-sm text-slate-800">
                              <MathText text={parts.stimulus} />
                            </div>
                          </div>
                        )}

                        {q.imageUrl && (
                          <img
                            src={q.imageUrl}
                            alt={q.stimulusTitle || 'Gambar soal'}
                            loading="lazy"
                            decoding="async"
                            className="max-h-56 rounded-lg border border-slate-200"
                          />
                        )}

                        {/* Pertanyaan Utama */}
                        <div className="space-y-1">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                            Pertanyaan
                          </p>
                          <div className="text-sm sm:text-base font-medium text-slate-900">
                            <MathText text={parts.question} />
                          </div>
                        </div>

                        {q.type === 'BS' ? (
                          <div className="overflow-x-auto pt-1">
                            <table className="w-full text-sm text-left border border-slate-200 rounded-xl overflow-hidden">
                              <thead className="bg-slate-50 text-slate-700 text-xs">
                                <tr>
                                  <th className="p-3 border-b border-slate-200">Pernyataan</th>
                                  <th className="p-3 border-b border-l border-slate-200 text-center w-28">
                                    <MathText text={q.categoryLabels?.[0] || 'Benar'} />
                                  </th>
                                  <th className="p-3 border-b border-l border-slate-200 text-center w-28">
                                    <MathText text={q.categoryLabels?.[1] || 'Salah'} />
                                  </th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-200">
                                {q.options.map((stmt, stmtIdx) => {
                                  const chosen = Array.isArray(selected) ? selected[stmtIdx] : null;
                                  return (
                                    <tr key={stmtIdx} className="hover:bg-slate-50/70">
                                      <td className="p-3 text-slate-800">
                                        <MathText text={stmt} />
                                      </td>
                                      {[0, 1].map((catIdx) => {
                                        const isSelected = chosen === catIdx;
                                        return (
                                          <td
                                            key={catIdx}
                                            className="p-3 border-l border-slate-200 text-center"
                                          >
                                            <button
                                              type="button"
                                              onClick={() => handleSelectAnswer(q, stmtIdx, catIdx)}
                                              className={`w-7 h-7 rounded-full border inline-flex items-center justify-center transition ${
                                                isSelected
                                                  ? 'border-indigo-600 bg-indigo-600 text-white shadow-sm'
                                                  : 'border-slate-300 bg-white hover:border-indigo-400'
                                              }`}
                                              aria-label={`Pilih ${
                                                q.categoryLabels?.[catIdx] ||
                                                (catIdx === 0 ? 'Benar' : 'Salah')
                                              } untuk pernyataan ${stmtIdx + 1}`}
                                            >
                                              {isSelected && <Check className="w-4 h-4" />}
                                            </button>
                                          </td>
                                        );
                                      })}
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        ) : (
                          <div className="space-y-2 pt-1">
                            {q.options.map((opt, optIdx) => {
                              const checked = selected.includes(optIdx);
                              return (
                                <button
                                  key={optIdx}
                                  type="button"
                                  onClick={() => handleSelectAnswer(q, optIdx)}
                                  className={`w-full text-left px-4 py-2.5 rounded-xl border text-sm flex items-center justify-between gap-2 transition ${
                                    checked
                                      ? 'border-indigo-600 bg-indigo-50 text-indigo-900 font-semibold'
                                      : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                                  }`}
                                >
                                  <span className="flex items-start gap-2 min-w-0">
                                    <span className="font-bold shrink-0">
                                      {String.fromCharCode(65 + optIdx)}.
                                    </span>
                                    <MathText text={opt} />
                                  </span>
                                  {checked && <Check className="w-4 h-4 text-indigo-600 shrink-0" />}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </section>
                    );
                  })}
                </div>
              </div>
            ) : (
              /* DASHBOARD PESERTA (EVENT SAYA & DAFTAR EVENT LAIN) */
              <div className="space-y-6">
                <section className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-indigo-600">Dashboard Peserta</p>
                    <h2 className="text-xl font-extrabold text-slate-900">
                      {loggedInParticipant.name}
                    </h2>
                    <p className="text-xs text-slate-500">
                      {loggedInParticipant.school} • {loggedInParticipant.level} • @{loggedInParticipant.username}
                    </p>
                  </div>
                </section>

                {/* Event Saya */}
                <section className="space-y-3">
                  <h3 className="font-bold text-lg text-slate-900">Event Saya</h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {myParticipantRecords.map((rec) => {
                      const ev = eventMap[rec.eventId];
                      const schedStatus = getScheduleStatus(rec.schedule, nowTick);
                      const showScore = ev?.settings?.showScore !== false;

                      return (
                        <div
                          key={rec.id}
                          className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4 flex flex-col justify-between"
                        >
                          <div className="space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <h4 className="font-bold text-base text-slate-900">
                                {ev?.name || rec.eventId}
                              </h4>
                              {rec.submitted ? (
                                <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                                  Selesai
                                </span>
                              ) : rec.active === false ? (
                                <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200">
                                  Non-Aktif
                                </span>
                              ) : !rec.approved ? (
                                <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                                  Pending
                                </span>
                              ) : (
                                <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                                  Disetujui
                                </span>
                              )}
                            </div>

                            {/* Jika SUDAH SELESAI: langsung tampilkan status selesai tanpa peringatan jadwal */}
                            {rec.submitted ? (
                              <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 space-y-1">
                                <p className="font-bold flex items-center gap-1.5">
                                  <CheckCircle className="w-4 h-4 text-emerald-600" />
                                  Status: Ujian Telah Selesai
                                </p>
                                <p>
                                  {showScore ? (
                                    <>
                                      Nilai Akhir Anda: <strong className="text-base">{rec.score ?? 0}</strong>
                                    </>
                                  ) : (
                                    'Nilai disembunyikan oleh Mentor/Panitia.'
                                  )}
                                </p>
                              </div>
                            ) : rec.active === false ? (
                              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">
                                Pendaftaran akun ini sedang dinonaktifkan oleh Administrator.
                              </div>
                            ) : !rec.approved ? (
                              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800">
                                Menunggu persetujuan Administrator sebelum jadwal sesi diterbitkan.
                              </div>
                            ) : schedStatus === 'UNSCHEDULED' ? (
                              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600">
                                Jadwal sesi belum di-generate oleh Admin.
                              </div>
                            ) : (
                              <div className="p-3 rounded-xl bg-indigo-50/70 border border-indigo-100 text-xs text-slate-700 space-y-1">
                                <p>
                                  <strong>Jadwal:</strong> {formatDateIndo(rec.schedule?.date)} •{' '}
                                  {rec.schedule?.session} ({rec.schedule?.timeRange})
                                </p>
                                <p>
                                  Status Sesi:{' '}
                                  <strong
                                    className={
                                      schedStatus === 'ACTIVE'
                                        ? 'text-emerald-700'
                                        : schedStatus === 'UPCOMING'
                                        ? 'text-amber-700'
                                        : 'text-rose-700'
                                    }
                                  >
                                    {schedStatus === 'ACTIVE'
                                      ? 'Sesi Sedang Berlangsung'
                                      : schedStatus === 'UPCOMING'
                                      ? 'Belum Dimulai'
                                      : 'Sesi Telah Berakhir'}
                                  </strong>
                                </p>
                              </div>
                            )}
                          </div>

                          <div>
                            {rec.submitted ? (
                              <button
                                type="button"
                                onClick={() => openPrintReceipt(rec)}
                                className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm"
                              >
                                <Printer className="w-4 h-4" /> Cetak Bukti Hasil Ujian
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={
                                  rec.active === false ||
                                  !rec.approved ||
                                  schedStatus !== 'ACTIVE' ||
                                  ev?.status !== 'Active'
                                }
                                onClick={() => handleStartExam(rec)}
                                className={`w-full py-2.5 rounded-xl font-bold text-sm transition ${
                                  rec.active !== false &&
                                  rec.approved &&
                                  schedStatus === 'ACTIVE' &&
                                  ev?.status === 'Active'
                                    ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm'
                                    : 'bg-slate-200 text-slate-500 cursor-not-allowed'
                                }`}
                              >
                                {ev?.status !== 'Active'
                                  ? 'Event Non-Aktif'
                                  : schedStatus === 'ACTIVE' && rec.approved && rec.active !== false
                                  ? 'Mulai / Lanjutkan Ujian'
                                  : schedStatus === 'UPCOMING'
                                  ? 'Menunggu Jadwal Sesi'
                                  : schedStatus === 'ENDED'
                                  ? 'Waktu Sesi Berakhir'
                                  : 'Belum Siap'}
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>

                {/* Daftar Event Test Lain */}
                <section className="space-y-3">
                  <h3 className="font-bold text-lg text-slate-900">Daftar Event Test Lain</h3>
                  {activeEvents.filter((ev) => !myRegisteredEventIds.has(ev.id)).length === 0 ? (
                    <div className="bg-white border border-slate-200 rounded-2xl p-5 text-xs text-slate-500">
                      Tidak ada event aktif lain yang tersedia untuk pendaftaran baru.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {activeEvents
                        .filter((ev) => !myRegisteredEventIds.has(ev.id))
                        .map((ev) => {
                          const closed = isRegistrationClosed(ev, todayISO);
                          return (
                            <div
                              key={ev.id}
                              className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm flex flex-col justify-between gap-3"
                            >
                              <div className="space-y-1">
                                <h4 className="font-bold text-base text-slate-900">{ev.name}</h4>
                                <p className="text-xs text-slate-600">
                                  Pelaksanaan: {formatDateIndo(ev.startDate)} – {formatDateIndo(ev.endDate)}
                                </p>
                                <p className="text-xs text-slate-600">
                                  Batas Daftar:{' '}
                                  <strong className={closed ? 'text-rose-700' : 'text-emerald-700'}>
                                    {formatDateIndo(ev.registrationDeadline)}
                                  </strong>
                                </p>
                              </div>
                              <button
                                type="button"
                                disabled={closed}
                                onClick={() => handleRegisterOtherEvent(ev)}
                                className={`w-full py-2.5 rounded-xl font-semibold text-sm transition ${
                                  closed
                                    ? 'bg-slate-200 text-slate-500 cursor-not-allowed'
                                    : 'bg-indigo-600 hover:bg-indigo-700 text-white'
                                }`}
                              >
                                {closed ? 'Pendaftaran Ditutup' : 'Daftar Event Ini'}
                              </button>
                            </div>
                          );
                        })}
                    </div>
                  )}
                </section>
              </div>
            )}
          </div>
        )}

        {/* ================================================================= */}
        {/* TAB 4: PANEL MENTOR (BANK SOAL + LaTeX + KELOLA TEST)              */}
        {/* ================================================================= */}
        {activeTab === 'mentor' && !loggedInParticipant && (
          <div>
            {!loggedInMentor ? (
              <div className="max-w-md mx-auto bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
                <div className="text-center space-y-1">
                  <div className="w-12 h-12 mx-auto rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                    <Settings className="w-6 h-6" />
                  </div>
                  <h2 className="text-xl font-extrabold text-slate-900">Login Panel Mentor</h2>
                  <p className="text-xs text-slate-500">
                    Kelola bank soal (PG, PG Multi, Kategori ANBK/TKA + LaTeX) dan pengaturan ujian.
                  </p>
                </div>
                <form onSubmit={handleMentorLogin} className="space-y-3 text-sm">
                  <input
                    required
                    placeholder="Username Mentor"
                    value={mentorLoginForm.username}
                    onChange={(e) =>
                      setMentorLoginForm({ ...mentorLoginForm, username: e.target.value })
                    }
                    className="w-full px-3 py-2.5 border border-slate-300 rounded-xl"
                  />
                  <input
                    required
                    type="password"
                    placeholder="Password Mentor"
                    value={mentorLoginForm.password}
                    onChange={(e) =>
                      setMentorLoginForm({ ...mentorLoginForm, password: e.target.value })
                    }
                    className="w-full px-3 py-2.5 border border-slate-300 rounded-xl"
                  />
                  <button
                    type="submit"
                    className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                  >
                    Masuk sebagai Mentor
                  </button>
                  {showDefaultMentorHint && (
                    <p className="text-[11px] text-center text-slate-400">
                      Akun default: <code>mentor</code> / <code>mentor123</code>
                    </p>
                  )}
                </form>
              </div>
            ) : (
              <div className="space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-2 bg-white border border-slate-200 rounded-2xl px-5 py-3 shadow-sm">
                  <div>
                    <p className="text-xs text-emerald-600 font-bold">Panel Mentor Aktif</p>
                    <p className="text-sm font-bold text-slate-900">{loggedInMentor.name}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setLoggedInMentor(null)}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700"
                  >
                    <LogOut className="w-3.5 h-3.5" /> Logout Mentor
                  </button>
                </div>

                {/* 1. Input Bank Soal & Live Preview (Side-by-Side) */}
                <section className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="font-bold text-lg">
                      {editingQuestionId
                        ? `1. Edit Soal (${editingQuestionId})`
                        : '1. Input Bank Soal'}
                    </h2>
                    {editingQuestionId && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingQuestionId(null);
                          setQForm({
                            subject: qForm.subject,
                            grade: qForm.grade,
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
                        }}
                        className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-slate-300 bg-slate-100 hover:bg-slate-200 text-slate-700"
                      >
                        Batal Edit
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
                    <form onSubmit={handleAddQuestion} className="space-y-3 text-sm">
                      <div className="grid grid-cols-2 gap-3">
                        <input
                          placeholder="Mata Pelajaran"
                          value={qForm.subject}
                          onChange={(e) => setQForm({ ...qForm, subject: e.target.value })}
                          className="px-3 py-2 border border-slate-300 rounded-lg"
                        />
                        <input
                          placeholder="Kelas"
                          value={qForm.grade}
                          onChange={(e) => setQForm({ ...qForm, grade: e.target.value })}
                          className="px-3 py-2 border border-slate-300 rounded-lg"
                        />
                        <input
                          placeholder="Materi"
                          value={qForm.topic}
                          onChange={(e) => setQForm({ ...qForm, topic: e.target.value })}
                          className="px-3 py-2 border border-slate-300 rounded-lg"
                        />
                        <input
                          placeholder="Kompetensi"
                          value={qForm.competency}
                          onChange={(e) => setQForm({ ...qForm, competency: e.target.value })}
                          className="px-3 py-2 border border-slate-300 rounded-lg"
                        />
                      </div>
                      <select
                        value={qForm.type}
                        onChange={(e) => {
                          const nextType = e.target.value;
                          setQForm({
                            ...qForm,
                            type: nextType,
                            categoryLabels: ['Benar', 'Salah'],
                            options: nextType === 'BS' ? ['', '', ''] : ['', '', '', ''],
                            correctAnswers: nextType === 'BS' ? [0, 0, 0] : [0],
                          });
                        }}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-medium"
                      >
                        <option value="PG">Pilihan Ganda (PG)</option>
                        <option value="PG_MULTI">PG Multi Jawaban</option>
                        <option value="BS">Benar / Salah Berkategori (Model ANBK / TKA)</option>
                      </select>
                      {(qForm.type === 'BS' || qForm.type === 'PG_MULTI') && (
                        <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-1.5">
                          <strong>Aturan Penilaian Utuh:</strong> Jawaban peserta dinilai benar hanya jika seluruh pola jawaban persis sama dengan kunci (tidak dinilai parsial).
                        </p>
                      )}

                      {/* Quick Insert LaTeX Toolbar */}
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => setShowLatexDict((prev) => !prev)}
                            className="text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 px-3 py-1.5 rounded-lg transition"
                          >
                            {showLatexDict ? 'Tutup Toolbar LaTeX' : 'Buka Toolbar LaTeX'}
                          </button>
                          <span className="text-[11px] text-slate-500">
                            Target:{' '}
                            <strong className="text-indigo-700">
                              {activeLatexTarget.field === 'stimulus'
                                ? 'Stimulus'
                                : activeLatexTarget.field === 'option'
                                ? `Opsi/Pernyataan ${Number(activeLatexTarget.index) + 1}`
                                : activeLatexTarget.field === 'category'
                                ? `Kategori ${Number(activeLatexTarget.index) + 1}`
                                : 'Pertanyaan'}
                            </strong>
                          </span>
                        </div>

                        {showLatexDict && (
                          <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                            <p className="text-[11px] text-slate-600">
                              Klik kotak <strong>Stimulus</strong>, <strong>Pertanyaan</strong>, atau{' '}
                              <strong>Opsi</strong>, lalu klik tombol rumus di bawah:
                            </p>
                            <div className="flex flex-wrap gap-1.5">
                              {LATEX_SNIPPETS.map((item) => (
                                <button
                                  key={item.label}
                                  type="button"
                                  onClick={() => insertLatexSnippet(item.code)}
                                  title={`Sisipkan ${item.code}`}
                                  className="text-[11px] px-2 py-1 rounded-md bg-white border border-slate-300 hover:border-indigo-500 hover:bg-indigo-50 text-slate-700 font-medium transition"
                                >
                                  {item.label}{' '}
                                  <span className="font-mono text-[10px] text-indigo-600 ml-0.5">
                                    {item.code}
                                  </span>
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Field Stimulus (Opsional) */}
                      <div className="p-3 rounded-xl bg-indigo-50/50 border border-indigo-100 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <label className="text-xs font-bold text-indigo-900">
                            Stimulus (Opsional)
                          </label>
                          <span className="text-[10px] text-indigo-600">
                            Gunakan <code>$...$</code> inline atau <code>$$...$$</code> blok
                          </span>
                        </div>
                        <input
                          placeholder="Judul Stimulus (opsional)"
                          value={qForm.stimulusTitle}
                          onChange={(e) => setQForm({ ...qForm, stimulusTitle: e.target.value })}
                          className="w-full px-3 py-1.5 border border-slate-300 rounded-lg bg-white text-xs"
                        />
                        <textarea
                          rows={3}
                          placeholder="Tulis wacana, konteks, data, atau rumus pengantar sebelum pertanyaan..."
                          value={qForm.stimulus}
                          onFocus={() => setActiveLatexTarget({ field: 'stimulus', index: null })}
                          onChange={(e) => setQForm({ ...qForm, stimulus: e.target.value })}
                          className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                        />
                        {hasUnwrappedLatex(qForm.stimulus) && (
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                            <span>
                              Terdeteksi sintaks LaTeX di luar tanda <code>$...$</code> — bungkus dengan{' '}
                              <code>$ ... $</code> agar terkonversi menjadi equation.
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setQForm((prev) => ({
                                  ...prev,
                                  stimulus: wrapLatexText(prev.stimulus),
                                }))
                              }
                              className="shrink-0 px-2 py-0.5 rounded bg-amber-200 hover:bg-amber-300 text-amber-900 font-semibold"
                            >
                              Bungkus $...$
                            </button>
                          </div>
                        )}
                      </div>

                      {/* Field Pertanyaan (Wajib) */}
                      <div className="space-y-1.5">
                        <label className="text-xs font-bold text-slate-800">
                          Pertanyaan (Wajib) <span className="text-rose-600">*</span>
                        </label>
                        <textarea
                          required
                          rows={3}
                          placeholder="Tulis kalimat pertanyaan inti yang harus dijawab peserta (mendukung LaTeX $...$ dan $$...$$)..."
                          value={qForm.question}
                          onFocus={() => setActiveLatexTarget({ field: 'question', index: null })}
                          onChange={(e) => setQForm({ ...qForm, question: e.target.value })}
                          className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                        />
                        {hasUnwrappedLatex(qForm.question) && (
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                            <span>
                              Terdeteksi sintaks LaTeX di luar tanda <code>$...$</code> — bungkus dengan{' '}
                              <code>$ ... $</code> agar terkonversi menjadi equation.
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setQForm((prev) => ({
                                  ...prev,
                                  question: wrapLatexText(prev.question),
                                }))
                              }
                              className="shrink-0 px-2 py-0.5 rounded bg-amber-200 hover:bg-amber-300 text-amber-900 font-semibold"
                            >
                              Bungkus $...$
                            </button>
                          </div>
                        )}
                      </div>

                      <input
                        placeholder="URL Gambar (opsional)"
                        value={qForm.imageUrl}
                        onChange={(e) => setQForm({ ...qForm, imageUrl: e.target.value })}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                      />

                      {qForm.type === 'BS' ? (
                        <div className="space-y-3 p-3 rounded-xl bg-slate-50 border border-slate-200">
                          <div className="space-y-1.5">
                            <p className="font-semibold text-xs text-slate-700">
                              Label Kategori (Model ANBK / TKA):
                            </p>
                            <div className="grid grid-cols-2 gap-2">
                              <input
                                placeholder="Kategori 1 (mis. Benar / Sesuai)"
                                value={qForm.categoryLabels?.[0] ?? 'Benar'}
                                onFocus={() => setActiveLatexTarget({ field: 'category', index: 0 })}
                                onChange={(e) =>
                                  setQForm({
                                    ...qForm,
                                    categoryLabels: [
                                      e.target.value,
                                      qForm.categoryLabels?.[1] ?? 'Salah',
                                    ],
                                  })
                                }
                                className="px-3 py-1.5 border border-slate-300 rounded-lg bg-white text-xs"
                              />
                              <input
                                placeholder="Kategori 2 (mis. Salah / Tidak Sesuai)"
                                value={qForm.categoryLabels?.[1] ?? 'Salah'}
                                onFocus={() => setActiveLatexTarget({ field: 'category', index: 1 })}
                                onChange={(e) =>
                                  setQForm({
                                    ...qForm,
                                    categoryLabels: [
                                      qForm.categoryLabels?.[0] ?? 'Benar',
                                      e.target.value,
                                    ],
                                  })
                                }
                                className="px-3 py-1.5 border border-slate-300 rounded-lg bg-white text-xs"
                              />
                            </div>
                          </div>

                          <div className="space-y-2">
                            <div className="flex items-center justify-between">
                              <p className="font-semibold text-xs text-slate-700">
                                Daftar Pernyataan &amp; Kunci Jawaban:
                              </p>
                              <button
                                type="button"
                                onClick={() =>
                                  setQForm({
                                    ...qForm,
                                    options: [...qForm.options, ''],
                                    correctAnswers: [...qForm.correctAnswers, 0],
                                  })
                                }
                                className="text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-2.5 py-1 rounded-lg inline-flex items-center gap-1"
                              >
                                <Plus className="w-3.5 h-3.5" /> Tambah Pernyataan
                              </button>
                            </div>

                            <div className="space-y-2">
                              {qForm.options.map((stmt, idx) => (
                                <div
                                  key={idx}
                                  className="p-2.5 rounded-lg bg-white border border-slate-200 space-y-2"
                                >
                                  <div className="flex items-center gap-2">
                                    <span className="text-xs font-bold text-slate-500 w-5">
                                      {idx + 1}.
                                    </span>
                                    <input
                                      value={stmt}
                                      placeholder={`Tulis pernyataan ke-${idx + 1}... (mendukung LaTeX)`}
                                      onFocus={() =>
                                        setActiveLatexTarget({ field: 'option', index: idx })
                                      }
                                      onChange={(e) => {
                                        const nextOpts = [...qForm.options];
                                        nextOpts[idx] = e.target.value;
                                        setQForm({ ...qForm, options: nextOpts });
                                      }}
                                      className="flex-1 px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs"
                                    />
                                    {qForm.options.length > 1 && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          const nextOpts = qForm.options.filter((_, i) => i !== idx);
                                          const nextKeys = qForm.correctAnswers.filter(
                                            (_, i) => i !== idx
                                          );
                                          setQForm({
                                            ...qForm,
                                            options: nextOpts,
                                            correctAnswers: nextKeys,
                                          });
                                        }}
                                        className="px-2 py-1 rounded bg-rose-50 hover:bg-rose-100 text-rose-600 text-xs font-semibold"
                                      >
                                        Hapus
                                      </button>
                                    )}
                                  </div>
                                  {stmt && stmt.includes('$') && (
                                    <div className="pl-7 text-xs text-slate-700 bg-slate-50 rounded px-2 py-1 border border-slate-100">
                                      <MathText text={stmt} />
                                    </div>
                                  )}
                                  <div className="flex items-center gap-4 pl-7 text-xs">
                                    <span className="text-slate-500 font-medium">Kunci:</span>
                                    <label className="inline-flex items-center gap-1.5 cursor-pointer font-medium text-emerald-700">
                                      <input
                                        type="radio"
                                        name={`bs-key-${idx}`}
                                        checked={(qForm.correctAnswers[idx] ?? 0) === 0}
                                        onChange={() => {
                                          const nextKeys = [...qForm.correctAnswers];
                                          nextKeys[idx] = 0;
                                          setQForm({ ...qForm, correctAnswers: nextKeys });
                                        }}
                                      />
                                      <MathText text={qForm.categoryLabels?.[0] || 'Benar'} />
                                    </label>
                                    <label className="inline-flex items-center gap-1.5 cursor-pointer font-medium text-rose-700">
                                      <input
                                        type="radio"
                                        name={`bs-key-${idx}`}
                                        checked={qForm.correctAnswers[idx] === 1}
                                        onChange={() => {
                                          const nextKeys = [...qForm.correctAnswers];
                                          nextKeys[idx] = 1;
                                          setQForm({ ...qForm, correctAnswers: nextKeys });
                                        }}
                                      />
                                      <MathText text={qForm.categoryLabels?.[1] || 'Salah'} />
                                    </label>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <p className="font-medium text-xs text-slate-600">
                              Opsi Jawaban (centang kunci jawaban):
                            </p>
                            <button
                              type="button"
                              onClick={() =>
                                setQForm({
                                  ...qForm,
                                  options: [...qForm.options, ''],
                                })
                              }
                              className="text-[11px] font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 px-2 py-0.5 rounded inline-flex items-center gap-1"
                            >
                              <Plus className="w-3 h-3" /> Tambah Opsi
                            </button>
                          </div>
                          {qForm.options.map((opt, idx) => (
                            <div key={idx} className="space-y-1">
                              <div className="flex items-center gap-2">
                                <input
                                  type={qForm.type === 'PG_MULTI' ? 'checkbox' : 'radio'}
                                  name="correctKey"
                                  checked={qForm.correctAnswers.includes(idx)}
                                  onChange={() => {
                                    if (qForm.type === 'PG_MULTI') {
                                      const next = qForm.correctAnswers.includes(idx)
                                        ? qForm.correctAnswers.filter((i) => i !== idx)
                                        : [...qForm.correctAnswers, idx];
                                      setQForm({ ...qForm, correctAnswers: next });
                                    } else {
                                      setQForm({ ...qForm, correctAnswers: [idx] });
                                    }
                                  }}
                                />
                                <span className="text-xs font-bold text-slate-500 w-4">
                                  {String.fromCharCode(65 + idx)}.
                                </span>
                                <input
                                  value={opt}
                                  placeholder={`Opsi ${String.fromCharCode(65 + idx)} (mendukung LaTeX)`}
                                  onFocus={() =>
                                    setActiveLatexTarget({ field: 'option', index: idx })
                                  }
                                  onChange={(e) => {
                                    const nextOpts = [...qForm.options];
                                    nextOpts[idx] = e.target.value;
                                    setQForm({ ...qForm, options: nextOpts });
                                  }}
                                  className="flex-1 px-3 py-1.5 border border-slate-300 rounded-lg"
                                />
                                {qForm.options.length > 2 && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const nextOpts = qForm.options.filter((_, i) => i !== idx);
                                      const nextKeys = qForm.correctAnswers
                                        .filter((k) => k !== idx)
                                        .map((k) => (k > idx ? k - 1 : k));
                                      setQForm({
                                        ...qForm,
                                        options: nextOpts,
                                        correctAnswers: nextKeys.length > 0 ? nextKeys : [0],
                                      });
                                    }}
                                    className="px-2 py-1 rounded bg-rose-50 hover:bg-rose-100 text-rose-600 text-xs font-semibold"
                                  >
                                    Hapus
                                  </button>
                                )}
                              </div>
                              {opt && opt.includes('$') && (
                                <div className="ml-11 text-xs text-slate-700 bg-slate-50 rounded px-2 py-1 border border-slate-100">
                                  <MathText text={opt} />
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                      <button
                        type="submit"
                        className="w-full bg-emerald-600 hover:bg-emerald-700 text-white py-2.5 rounded-lg font-semibold"
                      >
                        {editingQuestionId
                          ? 'Simpan Perubahan Soal'
                          : 'Simpan Soal ke Bank Soal'}
                      </button>
                    </form>

                    {/* Live Preview Soal (Sebelah Kanan) */}
                    <div className="p-4 rounded-xl bg-slate-50 border border-dashed border-slate-300 space-y-3 lg:sticky lg:top-24">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-slate-700 uppercase tracking-wide">
                          Pratinjau Tampilan Peserta
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-semibold">
                          {qForm.type === 'BS' ? 'Berkategori ANBK/TKA' : qForm.type} •{' '}
                          {qForm.subject || 'Mata Pelajaran'}
                        </span>
                      </div>

                      {/* Preview Kotak Stimulus */}
                      {(qForm.stimulus || qForm.stimulusTitle) && (
                        <div className="p-3 rounded-xl bg-indigo-50/70 border-l-4 border-indigo-500 border border-indigo-100 space-y-1.5">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-indigo-700">
                            Stimulus
                          </p>
                          {qForm.stimulusTitle && (
                            <p className="font-bold text-sm text-slate-900">
                              {qForm.stimulusTitle}
                            </p>
                          )}
                          {qForm.stimulus && (
                            <div className="text-sm text-slate-800">
                              <MathText text={qForm.stimulus} />
                            </div>
                          )}
                        </div>
                      )}

                      {qForm.imageUrl && (
                        <img
                          src={qForm.imageUrl}
                          alt={qForm.stimulusTitle || 'Preview gambar soal'}
                          loading="lazy"
                          decoding="async"
                          className="max-h-48 rounded-lg border border-slate-200 bg-white"
                        />
                      )}

                      {/* Preview Pertanyaan Utama */}
                      <div className="space-y-1">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                          Pertanyaan
                        </p>
                        <div className="text-sm font-medium text-slate-900">
                          {qForm.question ? (
                            <MathText text={qForm.question} />
                          ) : (
                            <span className="text-slate-400 italic">
                              Teks pertanyaan akan tampil di sini saat Anda mengetik...
                            </span>
                          )}
                        </div>
                      </div>

                      {qForm.type === 'BS' ? (
                        <div className="overflow-x-auto pt-1">
                          <table className="w-full text-xs text-left border border-slate-200 rounded-lg overflow-hidden bg-white">
                            <thead className="bg-slate-100 text-slate-700">
                              <tr>
                                <th className="p-2.5 border-b border-slate-200">Pernyataan</th>
                                <th className="p-2.5 border-b border-l border-slate-200 text-center w-24">
                                  <MathText text={qForm.categoryLabels?.[0] || 'Benar'} />
                                </th>
                                <th className="p-2.5 border-b border-l border-slate-200 text-center w-24">
                                  <MathText text={qForm.categoryLabels?.[1] || 'Salah'} />
                                </th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200">
                              {qForm.options.map((stmt, idx) => {
                                const keyVal = qForm.correctAnswers[idx] ?? 0;
                                return (
                                  <tr key={idx}>
                                    <td className="p-2.5 text-slate-800">
                                      {stmt ? (
                                        <MathText text={stmt} />
                                      ) : (
                                        <span className="text-slate-400 italic">
                                          Pernyataan ke-{idx + 1}...
                                        </span>
                                      )}
                                    </td>
                                    <td className="p-2.5 border-l border-slate-200 text-center">
                                      {keyVal === 0 ? (
                                        <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-emerald-100 text-emerald-700">
                                          <Check className="w-3.5 h-3.5" />
                                        </span>
                                      ) : (
                                        <span className="inline-block w-4 h-4 rounded-full border border-slate-300" />
                                      )}
                                    </td>
                                    <td className="p-2.5 border-l border-slate-200 text-center">
                                      {keyVal === 1 ? (
                                        <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-rose-100 text-rose-700">
                                          <Check className="w-3.5 h-3.5" />
                                        </span>
                                      ) : (
                                        <span className="inline-block w-4 h-4 rounded-full border border-slate-300" />
                                      )}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      ) : (
                        <div className="space-y-1.5 pt-1">
                          {qForm.options.map((opt, idx) => {
                            const isCorrect = qForm.correctAnswers.includes(idx);
                            return (
                              <div
                                key={idx}
                                className={`px-3 py-2 rounded-lg border text-sm flex items-center justify-between gap-2 ${
                                  isCorrect
                                    ? 'border-emerald-500 bg-emerald-50 text-emerald-900 font-medium'
                                    : 'border-slate-200 bg-white text-slate-700'
                                }`}
                              >
                                <div className="flex items-start gap-2 min-w-0">
                                  <span className="font-bold shrink-0">
                                    {String.fromCharCode(65 + idx)}.
                                  </span>
                                  <div className="min-w-0">
                                    {opt ? (
                                      <MathText text={opt} />
                                    ) : (
                                      <span className="text-slate-400 italic">
                                        Opsi {String.fromCharCode(65 + idx)}
                                      </span>
                                    )}
                                  </div>
                                </div>
                                {isCorrect && (
                                  <span className="shrink-0 text-[11px] font-bold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full">
                                    Kunci
                                  </span>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                </section>

                {/* 2. Kelola Test */}
                <section className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h2 className="font-bold text-lg">2. Kelola Test &amp; Bank Soal Event</h2>
                    <select
                      value={managedEvent?.id || ''}
                      onChange={(e) => setManageEventId(e.target.value)}
                      className="px-3 py-2 border border-slate-300 rounded-lg bg-white text-sm font-medium"
                    >
                      {events.map((ev) => (
                        <option key={ev.id} value={ev.id}>
                          {ev.name} ({ev.status})
                        </option>
                      ))}
                    </select>
                  </div>

                  {managedEvent && (
                    <>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm bg-slate-50 border border-slate-200 rounded-xl p-4">
                        <div className="space-y-1">
                          <label className="text-xs font-semibold text-slate-600">
                            Durasi Ujian (menit)
                          </label>
                          <input
                            type="number"
                            min={5}
                            value={managedEvent.settings?.durationMinutes ?? 60}
                            onChange={(e) =>
                              updateEventSettings(managedEvent.id, {
                                durationMinutes: Number(e.target.value || 60),
                              })
                            }
                            className="w-full px-3 py-1.5 border border-slate-300 rounded-lg bg-white"
                          />
                        </div>
                        <div className="flex items-end pb-1">
                          <label className="inline-flex items-center gap-2 cursor-pointer font-semibold text-slate-700 text-xs">
                            <input
                              type="checkbox"
                              checked={managedEvent.settings?.showScore !== false}
                              onChange={(e) =>
                                updateEventSettings(managedEvent.id, {
                                  showScore: e.target.checked,
                                })
                              }
                            />
                            Tampilkan Nilai ke Peserta &amp; Portal Informasi
                          </label>
                        </div>
                        <div className="flex items-end justify-end pb-1 text-xs text-slate-600">
                          Terpilih:{' '}
                          <strong className="ml-1 text-indigo-700">
                            {managedEvent.settings?.selectedQuestionIds?.length || 0} soal
                          </strong>
                        </div>
                      </div>

                      <div className="space-y-2">
                        <p className="text-xs font-semibold text-slate-600">
                          Daftar Bank Soal — Pilih Soal untuk Event (
                          {managedEvent.settings?.selectedQuestionIds?.length || 0} terpilih):
                        </p>
                        <div className="max-h-[32rem] overflow-y-auto space-y-2.5">
                          {questions.map((q) => {
                            const checked = (
                              managedEvent.settings?.selectedQuestionIds || []
                            ).includes(q.id);
                            const parts = getQuestionParts(q);
                            return (
                              <div
                                key={q.id}
                                className={`p-3.5 rounded-xl border text-sm space-y-2 ${
                                  checked
                                    ? 'border-emerald-500 bg-emerald-50/60'
                                    : 'border-slate-200 bg-white'
                                }`}
                              >
                                <div className="flex items-start justify-between gap-3">
                                  <label className="flex items-start gap-2.5 cursor-pointer flex-1 min-w-0">
                                    <input
                                      type="checkbox"
                                      className="mt-1 shrink-0"
                                      checked={checked}
                                      onChange={() => toggleQuestionInEvent(q.id)}
                                    />
                                    <div className="space-y-1.5 min-w-0 flex-1">
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        <span className="font-bold text-slate-900">
                                          {q.id} • {q.stimulusTitle || q.topic || q.subject}
                                        </span>
                                        <span className="text-[10px] font-semibold px-2 py-0.5 bg-indigo-50 text-indigo-700 rounded-full border border-indigo-100">
                                          {q.type === 'BS'
                                            ? 'Berkategori'
                                            : q.type === 'PG_MULTI'
                                            ? 'PG-Multi'
                                            : 'PG'}
                                        </span>
                                      </div>
                                      {parts.stimulus && (
                                        <div className="p-2 rounded-lg bg-indigo-50/70 border border-indigo-100 text-xs text-slate-700">
                                          <span className="text-[10px] font-bold uppercase text-indigo-700 block mb-0.5">
                                            Stimulus
                                          </span>
                                          <MathText text={parts.stimulus} />
                                        </div>
                                      )}
                                      <div className="text-xs font-semibold text-slate-900">
                                        <MathText text={parts.question} />
                                      </div>
                                    </div>
                                  </label>
                                  <div className="flex items-center gap-1 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() => handleEditQuestion(q)}
                                      className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-1 rounded bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200"
                                    >
                                      <Pencil className="w-3 h-3" /> Edit
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setDeleteConfirmTarget({
                                          type: 'question',
                                          id: q.id,
                                          label: `${q.id} (${q.stimulusTitle || q.topic || q.subject})`,
                                        })
                                      }
                                      className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-1 rounded bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200"
                                    >
                                      <Trash2 className="w-3 h-3" /> Hapus
                                    </button>
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </>
                  )}
                </section>
              </div>
            )}
          </div>
        )}

        {/* ================================================================= */}
        {/* TAB 5: PANEL ADMINISTRATOR                                         */}
        {/* ================================================================= */}
        {activeTab === 'admin' && !loggedInParticipant && (
          <div>
            {!loggedInAdmin ? (
              <div className="max-w-md mx-auto bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
                <div className="text-center space-y-1">
                  <div className="w-12 h-12 mx-auto rounded-2xl bg-slate-900 text-white flex items-center justify-center">
                    <Shield className="w-6 h-6" />
                  </div>
                  <h2 className="text-xl font-extrabold text-slate-900">Login Panel Administrator</h2>
                  <p className="text-xs text-slate-500">
                    Kelola event, batas pendaftaran, akun peserta, akun Admin/Mentor, jadwal sesi, dan laporan cetak PDF/CSV.
                  </p>
                </div>
                <form onSubmit={handleAdminLogin} className="space-y-3 text-sm">
                  <input
                    required
                    placeholder="Username Admin"
                    value={adminLoginForm.username}
                    onChange={(e) =>
                      setAdminLoginForm({ ...adminLoginForm, username: e.target.value })
                    }
                    className="w-full px-3 py-2.5 border border-slate-300 rounded-xl"
                  />
                  <input
                    required
                    type="password"
                    placeholder="Password Admin"
                    value={adminLoginForm.password}
                    onChange={(e) =>
                      setAdminLoginForm({ ...adminLoginForm, password: e.target.value })
                    }
                    className="w-full px-3 py-2.5 border border-slate-300 rounded-xl"
                  />
                  <button
                    type="submit"
                    className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold"
                  >
                    Masuk sebagai Admin
                  </button>
                  {showDefaultAdminHint && (
                    <p className="text-[11px] text-center text-slate-400">
                      Akun default: <code>admin</code> / <code>admin123</code>
                    </p>
                  )}
                </form>
              </div>
            ) : (
              <div className="space-y-6">
                {/* Bar Atas Admin */}
                <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-2xl px-5 py-3 shadow-sm">
                  <div>
                    <p className="text-xs text-indigo-600 font-bold">Panel Administrator Aktif</p>
                    <p className="text-sm font-bold text-slate-900">{loggedInAdmin.name}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={isSeedingDemo}
                      onClick={handleSeedDemoToFirestore}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white"
                    >
                      <Database className="w-3.5 h-3.5" />
                      {isSeedingDemo ? 'Mengirim...' : 'Isi Data Demo ke Firestore'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setLoggedInAdmin(null)}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700"
                    >
                      <LogOut className="w-3.5 h-3.5" /> Logout Admin
                    </button>
                  </div>
                </div>

                {/* 1. Ringkasan Dashboard */}
                <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                  {[
                    { label: 'Total Event', val: events.length, icon: Calendar, cls: 'text-indigo-600 bg-indigo-50' },
                    { label: 'Event Aktif', val: activeEvents.length, icon: CheckCircle, cls: 'text-emerald-600 bg-emerald-50' },
                    { label: 'Total Peserta', val: participants.length, icon: Users, cls: 'text-sky-600 bg-sky-50' },
                    {
                      label: 'Menunggu Approval',
                      val: participants.filter((p) => !p.approved && p.active !== false).length,
                      icon: Clock,
                      cls: 'text-amber-600 bg-amber-50',
                    },
                    { label: 'Bank Soal', val: questions.length, icon: BookOpen, cls: 'text-violet-600 bg-violet-50' },
                  ].map((stat) => {
                    const Icon = stat.icon;
                    return (
                      <div
                        key={stat.label}
                        className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm flex items-center gap-3"
                      >
                        <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${stat.cls}`}>
                          <Icon className="w-5 h-5" />
                        </div>
                        <div>
                          <p className="text-[11px] text-slate-500 font-medium">{stat.label}</p>
                          <p className="text-xl font-extrabold text-slate-900">{stat.val}</p>
                        </div>
                      </div>
                    );
                  })}
                </section>

                {/* 2. Kelola Event Test */}
                <section className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="font-bold text-lg">
                      {editingEventId ? '2. Edit Event Test' : '2. Kelola Event Test'}
                    </h2>
                    {editingEventId && (
                      <button
                        type="button"
                        onClick={handleCancelEditEvent}
                        className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-slate-300 bg-slate-100 hover:bg-slate-200"
                      >
                        Batal Edit
                      </button>
                    )}
                  </div>

                  <form onSubmit={handleSaveEvent} className="grid grid-cols-1 md:grid-cols-6 gap-3 text-sm bg-slate-50 border border-slate-200 rounded-xl p-4">
                    <div className="md:col-span-2 space-y-1">
                      <label className="text-xs font-semibold text-slate-600">Nama Event *</label>
                      <input
                        required
                        placeholder="Nama Event Test"
                        value={eventForm.name}
                        onChange={(e) => setEventForm({ ...eventForm, name: e.target.value })}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-slate-600">Tgl Mulai Event</label>
                      <input
                        type="date"
                        value={eventForm.startDate}
                        onChange={(e) => setEventForm({ ...eventForm, startDate: e.target.value })}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-slate-600">Tgl Selesai Event</label>
                      <input
                        type="date"
                        value={eventForm.endDate}
                        onChange={(e) => setEventForm({ ...eventForm, endDate: e.target.value })}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-amber-800">
                        Batas Tanggal Pendaftaran
                      </label>
                      <input
                        type="date"
                        value={eventForm.registrationDeadline}
                        onChange={(e) =>
                          setEventForm({ ...eventForm, registrationDeadline: e.target.value })
                        }
                        className="w-full px-3 py-2 border border-amber-300 rounded-lg bg-white"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-slate-600">Status Event</label>
                      <select
                        value={eventForm.status}
                        onChange={(e) => setEventForm({ ...eventForm, status: e.target.value })}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="Active">Active</option>
                        <option value="Non-Active">Non-Active</option>
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-slate-600">Durasi (menit)</label>
                      <input
                        type="number"
                        min={5}
                        value={eventForm.durationMinutes}
                        onChange={(e) =>
                          setEventForm({ ...eventForm, durationMinutes: e.target.value })
                        }
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                    <div className="md:col-span-5 flex items-end justify-between gap-3">
                      <p className="text-[11px] text-slate-500">
                        Batas tanggal pendaftaran berdiri sendiri: jika terlewati, tombol daftar otomatis nonaktif tanpa menghentikan event yang sedang berlangsung.
                      </p>
                      <button
                        type="submit"
                        className="shrink-0 px-5 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold"
                      >
                        {editingEventId ? 'Simpan Perubahan Event' : 'Tambah Event'}
                      </button>
                    </div>
                  </form>

                  <div className="overflow-x-auto">
                    <table className="w-full text-sm text-left border-collapse">
                      <thead className="bg-slate-50 text-slate-600 text-xs uppercase border-b border-slate-200">
                        <tr>
                          <th className="py-2.5 px-3">Nama Event</th>
                          <th className="py-2.5 px-3">Pelaksanaan</th>
                          <th className="py-2.5 px-3">Batas Daftar</th>
                          <th className="py-2.5 px-3">Status</th>
                          <th className="py-2.5 px-3 text-right">Aksi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {events.map((ev) => {
                          const regClosed = isRegistrationClosed(ev, todayISO);
                          return (
                            <tr key={ev.id} className="hover:bg-slate-50/70">
                              <td className="py-2.5 px-3 font-semibold text-slate-900">
                                {ev.name}
                                <span className="block text-[11px] text-slate-500 font-normal">
                                  ID: {ev.id} • {ev.settings?.durationMinutes ?? 60} menit
                                </span>
                              </td>
                              <td className="py-2.5 px-3 text-xs">
                                {formatDateIndo(ev.startDate)} – {formatDateIndo(ev.endDate)}
                              </td>
                              <td className="py-2.5 px-3 text-xs">
                                <span className={regClosed ? 'text-rose-700 font-semibold' : 'text-slate-700'}>
                                  {formatDateIndo(ev.registrationDeadline)}
                                </span>
                                {ev.status === 'Active' && regClosed && (
                                  <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 font-bold">
                                    Ditutup
                                  </span>
                                )}
                              </td>
                              <td className="py-2.5 px-3">
                                <button
                                  type="button"
                                  onClick={() => handleToggleEventStatus(ev)}
                                  className={`text-[11px] font-bold px-2.5 py-1 rounded-full border ${
                                    ev.status === 'Active'
                                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                      : 'bg-slate-100 text-slate-600 border-slate-300'
                                  }`}
                                >
                                  {ev.status}
                                </button>
                              </td>
                              <td className="py-2.5 px-3 text-right space-x-1 whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => handleEditEvent(ev)}
                                  className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200"
                                >
                                  <Pencil className="w-3 h-3" /> Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setDeleteConfirmTarget({
                                      type: 'event',
                                      id: ev.id,
                                      label: ev.name,
                                    })
                                  }
                                  className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200"
                                >
                                  <Trash2 className="w-3 h-3" /> Hapus
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </section>

                {/* 3. Kelola & Validasi Akun Peserta */}
                <section className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="font-bold text-lg">3. Kelola &amp; Validasi Akun Peserta</h2>
                      <p className="text-xs text-slate-500">
                        Setujui pendaftaran, edit data akun, nonaktifkan sementara, atau hapus permanen.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <select
                        value={adminParticipantEventFilter}
                        onChange={(e) => {
                          setAdminParticipantEventFilter(e.target.value);
                          setAdminParticipantPage(1);
                        }}
                        className="px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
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
                        className="px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="ALL">Semua Status</option>
                        <option value="PENDING">Pending</option>
                        <option value="APPROVED">Approved</option>
                        <option value="INACTIVE">Non-Aktif</option>
                      </select>
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                        <input
                          placeholder="Cari nama/username..."
                          value={adminParticipantSearch}
                          onChange={(e) => {
                            setAdminParticipantSearch(e.target.value);
                            setAdminParticipantPage(1);
                          }}
                          className="pl-8 pr-3 py-2 border border-slate-300 rounded-lg"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-sm text-left border-collapse">
                      <thead className="bg-slate-50 text-slate-600 text-xs uppercase border-b border-slate-200">
                        <tr>
                          <th className="py-2.5 px-3">Peserta</th>
                          <th className="py-2.5 px-3">Event</th>
                          <th className="py-2.5 px-3">Username</th>
                          <th className="py-2.5 px-3">Status</th>
                          <th className="py-2.5 px-3 text-right">Aksi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {pagedAdminParticipants.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="py-8 text-center text-xs text-slate-500">
                              Tidak ada data peserta yang cocok dengan filter.
                            </td>
                          </tr>
                        ) : (
                          pagedAdminParticipants.map((p) => (
                            <tr key={p.id} className="hover:bg-slate-50/70">
                              <td className="py-2.5 px-3">
                                <p className="font-semibold text-slate-900">{p.name}</p>
                                <p className="text-[11px] text-slate-500">
                                  {p.school} • {p.level}
                                </p>
                              </td>
                              <td className="py-2.5 px-3 text-xs text-slate-600">
                                {eventMap[p.eventId]?.name || p.eventId}
                              </td>
                              <td className="py-2.5 px-3 text-xs font-mono text-slate-700">
                                @{p.username}
                              </td>
                              <td className="py-2.5 px-3">
                                <div className="flex flex-wrap gap-1">
                                  {p.active === false ? (
                                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200">
                                      Non-Aktif
                                    </span>
                                  ) : p.approved ? (
                                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                                      Approved
                                    </span>
                                  ) : (
                                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                                      Pending
                                    </span>
                                  )}
                                  {p.submitted && (
                                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                                      Selesai
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="py-2.5 px-3 text-right whitespace-nowrap space-x-1">
                                <button
                                  type="button"
                                  onClick={() => handleToggleApproveParticipant(p)}
                                  className={`text-[11px] font-semibold px-2 py-1 rounded border ${
                                    p.approved
                                      ? 'bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100'
                                      : 'bg-emerald-600 text-white border-emerald-700 hover:bg-emerald-700'
                                  }`}
                                >
                                  {p.approved ? 'Batalkan' : 'Approve'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingParticipant({ ...p })}
                                  className="text-[11px] font-semibold px-2 py-1 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100"
                                >
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleToggleActiveParticipant(p)}
                                  className="text-[11px] font-semibold px-2 py-1 rounded bg-slate-100 text-slate-700 border border-slate-300 hover:bg-slate-200 inline-flex items-center gap-1"
                                >
                                  <Ban className="w-3 h-3" />
                                  {p.active === false ? 'Aktifkan' : 'Nonaktifkan'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setDeleteConfirmTarget({
                                      type: 'participant',
                                      id: p.id,
                                      label: p.name,
                                    })
                                  }
                                  className="text-[11px] font-semibold px-2 py-1 rounded bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100"
                                >
                                  Hapus
                                </button>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>

                  <PaginationBar
                    page={Math.min(adminParticipantPage, adminParticipantTotalPages)}
                    totalPages={adminParticipantTotalPages}
                    totalItems={filteredAdminParticipants.length}
                    pageSize={ADMIN_PAGE_SIZE}
                    onPageChange={setAdminParticipantPage}
                  />
                </section>

                {/* 4. Generate Jadwal & Sesi */}
                <section className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4">
                  <div>
                    <h2 className="font-bold text-lg">4. Generate Jadwal &amp; Sesi</h2>
                    <p className="text-xs text-slate-500">
                      Peserta yang sudah berstatus <strong>Selesai</strong> atau{' '}
                      <strong>Non-Aktif</strong> otomatis dilewati agar tidak terjadwal ulang.
                    </p>
                  </div>

                  <form
                    onSubmit={handleGenerateSchedule}
                    className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-sm bg-slate-50 border border-slate-200 rounded-xl p-4"
                  >
                    <div className="sm:col-span-2 space-y-1">
                      <label className="text-xs font-semibold text-slate-600">Pilih Event</label>
                      <select
                        value={scheduleConfig.eventId}
                        onChange={(e) => {
                          setScheduleConfig({ ...scheduleConfig, eventId: e.target.value });
                          setAdminSchedulePage(1);
                        }}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                      >
                        {events.map((ev) => (
                          <option key={ev.id} value={ev.id}>
                            {ev.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-slate-600">Tanggal Mulai</label>
                      <input
                        type="date"
                        value={scheduleConfig.startDate}
                        onChange={(e) =>
                          setScheduleConfig({ ...scheduleConfig, startDate: e.target.value })
                        }
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-slate-600">Jam Mulai Sesi 1</label>
                      <input
                        type="time"
                        value={scheduleConfig.startTime}
                        onChange={(e) =>
                          setScheduleConfig({ ...scheduleConfig, startTime: e.target.value })
                        }
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-slate-600">Sesi per Hari</label>
                      <input
                        type="number"
                        min={1}
                        value={scheduleConfig.sessionsPerDay}
                        onChange={(e) =>
                          setScheduleConfig({ ...scheduleConfig, sessionsPerDay: e.target.value })
                        }
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-slate-600">Durasi (menit)</label>
                      <input
                        type="number"
                        min={10}
                        value={scheduleConfig.durationMinutes}
                        onChange={(e) =>
                          setScheduleConfig({ ...scheduleConfig, durationMinutes: e.target.value })
                        }
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-slate-600">Jeda (menit)</label>
                      <input
                        type="number"
                        min={0}
                        value={scheduleConfig.breakMinutes}
                        onChange={(e) =>
                          setScheduleConfig({ ...scheduleConfig, breakMinutes: e.target.value })
                        }
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-slate-600">Kapasitas / Sesi</label>
                      <input
                        type="number"
                        min={1}
                        value={scheduleConfig.capacityPerSession}
                        onChange={(e) =>
                          setScheduleConfig({
                            ...scheduleConfig,
                            capacityPerSession: e.target.value,
                          })
                        }
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                    <div className="sm:col-span-2 lg:col-span-4 flex justify-end">
                      <button
                        type="submit"
                        className="px-5 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold"
                      >
                        Generate Jadwal Otomatis
                      </button>
                    </div>
                  </form>

                  <div className="overflow-x-auto">
                    <table className="w-full text-sm text-left border-collapse">
                      <thead className="bg-slate-50 text-slate-600 text-xs uppercase border-b border-slate-200">
                        <tr>
                          <th className="py-2.5 px-3">Peserta</th>
                          <th className="py-2.5 px-3">Tanggal</th>
                          <th className="py-2.5 px-3">Sesi &amp; Jam</th>
                          <th className="py-2.5 px-3">Status</th>
                          <th className="py-2.5 px-3 text-right">Aksi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {pagedAdminSchedules.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="py-8 text-center text-xs text-slate-500">
                              Belum ada jadwal peserta pada event ini.
                            </td>
                          </tr>
                        ) : (
                          pagedAdminSchedules.map((p) => (
                            <tr key={p.id} className="hover:bg-slate-50/70">
                              <td className="py-2.5 px-3 font-semibold text-slate-900">
                                {p.name}
                                <span className="block text-[11px] font-normal text-slate-500">
                                  {p.school}
                                </span>
                              </td>
                              <td className="py-2.5 px-3 text-xs">
                                {formatDateIndo(p.schedule?.date)}
                              </td>
                              <td className="py-2.5 px-3 text-xs">
                                {p.schedule ? (
                                  <>
                                    <span className="font-semibold text-indigo-700">
                                      {p.schedule.session}
                                    </span>{' '}
                                    ({p.schedule.timeRange})
                                  </>
                                ) : (
                                  '-'
                                )}
                              </td>
                              <td className="py-2.5 px-3">
                                {p.submitted ? (
                                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                                    Selesai
                                  </span>
                                ) : p.active === false ? (
                                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200">
                                    Non-Aktif
                                  </span>
                                ) : (
                                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-sky-50 text-sky-700 border border-sky-200">
                                    Terjadwal
                                  </span>
                                )}
                              </td>
                              <td className="py-2.5 px-3 text-right">
                                <button
                                  type="button"
                                  disabled={p.submitted}
                                  onClick={() =>
                                    setEditingScheduleParticipant({
                                      id: p.id,
                                      name: p.name,
                                      submitted: p.submitted,
                                      scheduleDate: p.schedule?.date || getTodayISO(),
                                      sessionName: p.schedule?.session || 'Sesi 1',
                                      timeRange: p.schedule?.timeRange || '08:00 - 09:00',
                                    })
                                  }
                                  className={`text-xs font-semibold px-2.5 py-1 rounded border ${
                                    p.submitted
                                      ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                                      : 'bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100'
                                  }`}
                                >
                                  {p.submitted ? 'Terkunci' : 'Edit Jadwal'}
                                </button>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>

                  <PaginationBar
                    page={Math.min(adminSchedulePage, adminScheduleTotalPages)}
                    totalPages={adminScheduleTotalPages}
                    totalItems={adminScheduleParticipants.length}
                    pageSize={ADMIN_PAGE_SIZE}
                    onPageChange={setAdminSchedulePage}
                  />
                </section>

                {/* 5. Laporan & Cetak Hasil Event Test (Termasuk Arsip Non-Active) */}
                <section className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="font-bold text-lg">5. Laporan &amp; Cetak Hasil Event Test</h2>
                      <p className="text-xs text-slate-500">
                        Mencakup seluruh event termasuk arsip event berstatus Non-Active.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <select
                        value={reportEventFilter}
                        onChange={(e) => {
                          setReportEventFilter(e.target.value);
                          setAdminReportPage(1);
                        }}
                        className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="ALL">Semua Event (Aktif &amp; Arsip)</option>
                        {events.map((ev) => (
                          <option key={ev.id} value={ev.id}>
                            {ev.name} ({ev.status})
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={adminReportRows.length === 0}
                        onClick={() =>
                          openPrintTable(
                            'Laporan Hasil Event Test',
                            reportEventFilter === 'ALL'
                              ? 'Seluruh Event (Aktif & Arsip)'
                              : eventMap[reportEventFilter]?.name || reportEventFilter,
                            adminReportRows,
                            adminReportStats
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white font-semibold"
                      >
                        <Printer className="w-3.5 h-3.5" /> Pratinjau &amp; Cetak / PDF
                      </button>
                      <button
                        type="button"
                        disabled={adminReportRows.length === 0}
                        onClick={() =>
                          exportResultsCSV(`laporan-hasil-${todayISO}.csv`, adminReportRows)
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white font-semibold"
                      >
                        <Download className="w-3.5 h-3.5" /> Unduh CSV
                      </button>
                    </div>
                  </div>

                  {/* Ringkasan Statistik */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {[
                      { label: 'Peserta Selesai', value: adminReportStats.count },
                      { label: 'Nilai Rata-rata', value: adminReportStats.avg },
                      { label: 'Nilai Tertinggi', value: adminReportStats.max },
                      { label: 'Nilai Terendah', value: adminReportStats.min },
                    ].map((s) => (
                      <div
                        key={s.label}
                        className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-center"
                      >
                        <p className="text-[11px] font-medium text-slate-500">{s.label}</p>
                        <p className="text-xl font-extrabold text-slate-900">{s.value}</p>
                      </div>
                    ))}
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-sm text-left border-collapse">
                      <thead className="bg-slate-50 text-slate-600 text-xs uppercase border-b border-slate-200">
                        <tr>
                          <th className="py-2.5 px-3 w-16">Rank</th>
                          <th className="py-2.5 px-3">Peserta</th>
                          <th className="py-2.5 px-3">Sekolah</th>
                          <th className="py-2.5 px-3">Event</th>
                          <th className="py-2.5 px-3 text-right">Nilai</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {pagedAdminReportRows.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="py-8 text-center text-xs text-slate-500">
                              Belum ada peserta yang menyelesaikan ujian untuk filter ini.
                            </td>
                          </tr>
                        ) : (
                          pagedAdminReportRows.map((r) => (
                            <tr key={r.id} className="hover:bg-slate-50/70">
                              <td className="py-2.5 px-3 font-bold text-slate-700">#{r.rank}</td>
                              <td className="py-2.5 px-3 font-semibold text-slate-900">{r.name}</td>
                              <td className="py-2.5 px-3 text-slate-600">{r.school}</td>
                              <td className="py-2.5 px-3 text-xs text-slate-600">
                                {eventMap[r.eventId]?.name || r.eventId}{' '}
                                {eventMap[r.eventId]?.status === 'Non-Active' && (
                                  <span className="ml-1 text-[10px] px-1.5 py-0.5 rounded bg-slate-200 text-slate-700 font-semibold">
                                    Arsip
                                  </span>
                                )}
                              </td>
                              <td className="py-2.5 px-3 text-right font-extrabold text-indigo-700">
                                {r.score ?? 0}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>

                  <PaginationBar
                    page={Math.min(adminReportPage, adminReportTotalPages)}
                    totalPages={adminReportTotalPages}
                    totalItems={adminReportRows.length}
                    pageSize={ADMIN_PAGE_SIZE}
                    onPageChange={setAdminReportPage}
                  />
                </section>

                {/* 6. Kelola Akun Admin & Mentor */}
                <section className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="font-bold text-lg flex items-center gap-2">
                        <UserCog className="w-5 h-5 text-indigo-600" />
                        {editingUserId
                          ? '6. Edit Akun Admin / Mentor'
                          : '6. Kelola Akun Admin & Mentor'}
                      </h2>
                      <p className="text-xs text-slate-500">
                        Tambahkan akun baru, ubah data/password, atau nonaktifkan akun default demi keamanan sistem.
                      </p>
                    </div>
                    {editingUserId && (
                      <button
                        type="button"
                        onClick={resetUserForm}
                        className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-slate-300 bg-slate-100 hover:bg-slate-200 text-slate-700"
                      >
                        Batal Edit
                      </button>
                    )}
                  </div>

                  {hasActiveDefaultAccount && (
                    <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2.5">
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                      <p>
                        <strong>Rekomendasi Keamanan:</strong> Akun default (<code>admin</code> /{' '}
                        <code>mentor</code>) masih berstatus aktif. Buat akun baru dengan password kuat terlebih dahulu, lalu login dengan akun baru untuk menonaktifkan atau menghapus akun default.
                      </p>
                    </div>
                  )}

                  {/* Form Tambah / Edit Akun */}
                  <form
                    onSubmit={handleSaveUser}
                    className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 text-sm bg-slate-50 border border-slate-200 rounded-xl p-4"
                  >
                    <div className="lg:col-span-2 space-y-1">
                      <label className="text-xs font-semibold text-slate-600">Nama Lengkap *</label>
                      <input
                        required
                        placeholder="Contoh: Budi Raharjo"
                        value={userForm.name}
                        onChange={(e) => setUserForm({ ...userForm, name: e.target.value })}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-slate-600">Role *</label>
                      <select
                        value={userForm.role}
                        disabled={editingUserId === loggedInAdmin?.id}
                        onChange={(e) => setUserForm({ ...userForm, role: e.target.value })}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white disabled:bg-slate-100 disabled:text-slate-500"
                      >
                        <option value="mentor">Mentor</option>
                        <option value="admin">Administrator</option>
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-slate-600">Username *</label>
                      <input
                        required
                        placeholder="username_unik"
                        value={userForm.username}
                        onChange={(e) => setUserForm({ ...userForm, username: e.target.value })}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-mono text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-slate-600">
                        {editingUserId ? 'Password Baru' : 'Password *'}
                      </label>
                      <div className="relative">
                        <input
                          required={!editingUserId}
                          type={showUserPassword ? 'text' : 'password'}
                          placeholder={editingUserId ? 'Kosong = tetap' : 'Min. 6 karakter'}
                          value={userForm.password}
                          onChange={(e) => setUserForm({ ...userForm, password: e.target.value })}
                          className="w-full pl-3 pr-9 py-2 border border-slate-300 rounded-lg bg-white text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => setShowUserPassword((prev) => !prev)}
                          className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-700"
                          aria-label={showUserPassword ? 'Sembunyikan password' : 'Lihat password'}
                        >
                          {showUserPassword ? (
                            <EyeOff className="w-4 h-4" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-slate-600">Status</label>
                      <select
                        value={userForm.active ? 'ACTIVE' : 'INACTIVE'}
                        disabled={editingUserId === loggedInAdmin?.id}
                        onChange={(e) =>
                          setUserForm({ ...userForm, active: e.target.value === 'ACTIVE' })
                        }
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white disabled:bg-slate-100 disabled:text-slate-500"
                      >
                        <option value="ACTIVE">Aktif</option>
                        <option value="INACTIVE">Non-Aktif</option>
                      </select>
                    </div>
                    <div className="sm:col-span-2 lg:col-span-6 flex flex-wrap items-center justify-between gap-2 pt-1">
                      <p className="text-[11px] text-slate-500">
                        {editingUserId === loggedInAdmin?.id
                          ? 'Anda sedang mengedit akun yang aktif digunakan — role & status dikunci untuk mencegah terkunci dari sistem.'
                          : editingUserId
                          ? 'Kosongkan kolom password jika tidak ingin mengganti password saat ini.'
                          : 'Perubahan tersinkronisasi otomatis ke koleksi users pada Firestore.'}
                      </p>
                      <button
                        type="submit"
                        className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold"
                      >
                        {editingUserId ? (
                          'Simpan Perubahan Akun'
                        ) : (
                          <>
                            <Plus className="w-4 h-4" /> Tambah Akun
                          </>
                        )}
                      </button>
                    </div>
                  </form>

                  {/* Filter Akun */}
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-slate-500 font-medium">
                      Total: <strong>{users.length}</strong> akun ({activeAdminCount} Admin aktif)
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={adminUserRoleFilter}
                        onChange={(e) => setAdminUserRoleFilter(e.target.value)}
                        className="px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="ALL">Semua Role</option>
                        <option value="admin">Admin</option>
                        <option value="mentor">Mentor</option>
                      </select>
                      <select
                        value={adminUserStatusFilter}
                        onChange={(e) => setAdminUserStatusFilter(e.target.value)}
                        className="px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="ALL">Semua Status</option>
                        <option value="ACTIVE">Aktif</option>
                        <option value="INACTIVE">Non-Aktif</option>
                      </select>
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                        <input
                          placeholder="Cari nama/username..."
                          value={adminUserSearch}
                          onChange={(e) => setAdminUserSearch(e.target.value)}
                          className="pl-8 pr-3 py-2 border border-slate-300 rounded-lg"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Tabel Akun Admin & Mentor */}
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm text-left border-collapse">
                      <thead className="bg-slate-50 text-slate-600 text-xs uppercase border-b border-slate-200">
                        <tr>
                          <th className="py-2.5 px-3">Nama Akun</th>
                          <th className="py-2.5 px-3">Username</th>
                          <th className="py-2.5 px-3">Role</th>
                          <th className="py-2.5 px-3">Status</th>
                          <th className="py-2.5 px-3 text-right">Aksi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredAdminUsers.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="py-8 text-center text-xs text-slate-500">
                              Tidak ada akun Admin/Mentor yang cocok dengan filter.
                            </td>
                          </tr>
                        ) : (
                          filteredAdminUsers.map((u) => {
                            const isSelf = loggedInAdmin?.id === u.id;
                            const isDefault = isDefaultUserAccount(u);
                            const isLastActiveAdmin =
                              u.role === 'admin' && u.active !== false && activeAdminCount <= 1;
                            const lockDeactivate = u.active !== false && (isSelf || isLastActiveAdmin);
                            const lockDelete = isSelf || isLastActiveAdmin;

                            return (
                              <tr key={u.id} className="hover:bg-slate-50/70">
                                <td className="py-2.5 px-3">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="font-semibold text-slate-900">{u.name}</span>
                                    {isDefault && (
                                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                                        Default
                                      </span>
                                    )}
                                    {isSelf && (
                                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200">
                                        Sedang Login
                                      </span>
                                    )}
                                  </div>
                                  <span className="text-[10px] text-slate-400">ID: {u.id}</span>
                                </td>
                                <td className="py-2.5 px-3 text-xs font-mono text-slate-700">
                                  @{u.username}
                                </td>
                                <td className="py-2.5 px-3">
                                  <span
                                    className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${
                                      u.role === 'admin'
                                        ? 'bg-slate-900 text-white border-slate-900'
                                        : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                    }`}
                                  >
                                    {u.role === 'admin' ? 'Admin' : 'Mentor'}
                                  </span>
                                </td>
                                <td className="py-2.5 px-3">
                                  {u.active === false ? (
                                    <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200">
                                      Non-Aktif
                                    </span>
                                  ) : (
                                    <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                                      Aktif
                                    </span>
                                  )}
                                </td>
                                <td className="py-2.5 px-3 text-right whitespace-nowrap space-x-1">
                                  <button
                                    type="button"
                                    onClick={() => handleEditUser(u)}
                                    className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100"
                                  >
                                    <Pencil className="w-3 h-3" /> Edit
                                  </button>
                                  <button
                                    type="button"
                                    disabled={lockDeactivate}
                                    title={
                                      isSelf
                                        ? 'Tidak dapat menonaktifkan akun yang sedang digunakan'
                                        : isLastActiveAdmin
                                        ? 'Minimal harus ada 1 akun Admin aktif'
                                        : u.active === false
                                        ? 'Aktifkan akun ini'
                                        : 'Nonaktifkan akun ini'
                                    }
                                    onClick={() => handleToggleActiveUser(u)}
                                    className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded border ${
                                      lockDeactivate
                                        ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                                        : u.active === false
                                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                                        : 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
                                    }`}
                                  >
                                    <Ban className="w-3 h-3" />
                                    {u.active === false ? 'Aktifkan' : 'Nonaktifkan'}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={lockDelete}
                                    title={
                                      isSelf
                                        ? 'Tidak dapat menghapus akun yang sedang digunakan'
                                        : isLastActiveAdmin
                                        ? 'Minimal harus ada 1 akun Admin aktif'
                                        : 'Hapus akun secara permanen'
                                    }
                                    onClick={() =>
                                      setDeleteConfirmTarget({
                                        type: 'user',
                                        id: u.id,
                                        label: `akun ${u.role === 'admin' ? 'Admin' : 'Mentor'} "${u.name}" (@${u.username})`,
                                      })
                                    }
                                    className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded border ${
                                      lockDelete
                                        ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                                        : 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100'
                                    }`}
                                  >
                                    <Trash2 className="w-3 h-3" /> Hapus
                                  </button>
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </section>
              </div>
            )}
          </div>
        )}
      </main>

      {/* ================================================================= */}
      {/* MODAL: EDIT AKUN PESERTA (ADMIN)                                   */}
      {/* ================================================================= */}
      {editingParticipant && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 no-print">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-lg text-slate-900">Edit Akun Peserta</h3>
              <button
                type="button"
                onClick={() => setEditingParticipant(null)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveEditedParticipant} className="space-y-3 text-sm">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  required
                  placeholder="Nama Lengkap"
                  value={editingParticipant.name}
                  onChange={(e) =>
                    setEditingParticipant({ ...editingParticipant, name: e.target.value })
                  }
                  className="px-3 py-2 border border-slate-300 rounded-lg"
                />
                <select
                  value={editingParticipant.gender || 'Laki-laki'}
                  onChange={(e) =>
                    setEditingParticipant({ ...editingParticipant, gender: e.target.value })
                  }
                  className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="Laki-laki">Laki-laki</option>
                  <option value="Perempuan">Perempuan</option>
                </select>
                <select
                  value={editingParticipant.level || 'SMP'}
                  onChange={(e) =>
                    setEditingParticipant({ ...editingParticipant, level: e.target.value })
                  }
                  className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="SD">SD</option>
                  <option value="SMP">SMP</option>
                  <option value="SMA">SMA</option>
                </select>
                <input
                  placeholder="Asal Sekolah"
                  value={editingParticipant.school || ''}
                  onChange={(e) =>
                    setEditingParticipant({ ...editingParticipant, school: e.target.value })
                  }
                  className="px-3 py-2 border border-slate-300 rounded-lg"
                />
                <input
                  placeholder="Email"
                  value={editingParticipant.email || ''}
                  onChange={(e) =>
                    setEditingParticipant({ ...editingParticipant, email: e.target.value })
                  }
                  className="px-3 py-2 border border-slate-300 rounded-lg sm:col-span-2"
                />
                <input
                  required
                  placeholder="Username"
                  value={editingParticipant.username || ''}
                  onChange={(e) =>
                    setEditingParticipant({ ...editingParticipant, username: e.target.value })
                  }
                  className="px-3 py-2 border border-slate-300 rounded-lg"
                />
                <input
                  required
                  placeholder="Password"
                  value={editingParticipant.password || ''}
                  onChange={(e) =>
                    setEditingParticipant({ ...editingParticipant, password: e.target.value })
                  }
                  className="px-3 py-2 border border-slate-300 rounded-lg"
                />
                <select
                  value={editingParticipant.eventId}
                  onChange={(e) =>
                    setEditingParticipant({ ...editingParticipant, eventId: e.target.value })
                  }
                  className="px-3 py-2 border border-slate-300 rounded-lg bg-white sm:col-span-2"
                >
                  {events.map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      {ev.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingParticipant(null)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-slate-700 font-semibold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold"
                >
                  Simpan Perubahan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODAL: EDIT JADWAL PESERTA (ADMIN)                                 */}
      {/* ================================================================= */}
      {editingScheduleParticipant && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 no-print">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-lg text-slate-900">
                Edit Jadwal: {editingScheduleParticipant.name}
              </h3>
              <button
                type="button"
                onClick={() => setEditingScheduleParticipant(null)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveEditedSchedule} className="space-y-3 text-sm">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-600">Tanggal Sesi</label>
                <input
                  type="date"
                  required
                  value={editingScheduleParticipant.scheduleDate}
                  onChange={(e) =>
                    setEditingScheduleParticipant({
                      ...editingScheduleParticipant,
                      scheduleDate: e.target.value,
                    })
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-600">Nama Sesi</label>
                <input
                  required
                  value={editingScheduleParticipant.sessionName}
                  onChange={(e) =>
                    setEditingScheduleParticipant({
                      ...editingScheduleParticipant,
                      sessionName: e.target.value,
                    })
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-600">
                  Rentang Jam (contoh: 08:00 - 09:00)
                </label>
                <input
                  required
                  value={editingScheduleParticipant.timeRange}
                  onChange={(e) =>
                    setEditingScheduleParticipant({
                      ...editingScheduleParticipant,
                      timeRange: e.target.value,
                    })
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingScheduleParticipant(null)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-slate-700 font-semibold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold"
                >
                  Simpan Jadwal
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODAL: KONFIRMASI HAPUS (AMAN TANPA confirm())                     */}
      {/* ================================================================= */}
      {deleteConfirmTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 no-print">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3 className="font-bold text-base text-slate-900">Konfirmasi Hapus</h3>
                <p className="text-xs text-slate-600">
                  Yakin ingin menghapus secara permanen{' '}
                  <strong>{deleteConfirmTarget.label}</strong>? Tindakan ini tidak dapat dibatalkan.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteConfirmTarget(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 text-slate-700 text-sm font-semibold"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold"
              >
                Ya, Hapus
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODAL: KONFIRMASI KIRIM JAWABAN UJIAN                              */}
      {/* ================================================================= */}
      {confirmSubmitModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 no-print">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center shrink-0">
                <CheckCircle className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3 className="font-bold text-base text-slate-900">Kirim Jawaban Ujian?</h3>
                <p className="text-xs text-slate-600">
                  Setelah dikirim, status ujian Anda akan berubah menjadi <strong>Selesai</strong> dan jawaban tidak dapat diubah lagi.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmSubmitModal(false)}
                className="px-4 py-2 rounded-lg border border-slate-300 text-slate-700 text-sm font-semibold"
              >
                Kembali
              </button>
              <button
                type="button"
                onClick={() => handleFinalizeExam(false)}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold"
              >
                Ya, Kirim Sekarang
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODAL: PRATINJAU & CETAK PDF / PRINT                               */}
      {/* ================================================================= */}
      {printPreviewData && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-3xl w-full p-6 shadow-2xl space-y-4 my-auto">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 no-print">
              <div className="flex items-center gap-2">
                <FileText className="w-5 h-5 text-indigo-600" />
                <h3 className="font-bold text-base text-slate-900">Pratinjau Cetak / Simpan PDF</h3>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold"
                >
                  <Printer className="w-4 h-4" /> Cetak / Simpan PDF
                </button>
                <button
                  type="button"
                  onClick={() => setPrintPreviewData(null)}
                  className="px-3 py-2 rounded-lg border border-slate-300 text-slate-700 text-xs font-semibold"
                >
                  Tutup
                </button>
              </div>
            </div>

            <div id="eduspark-print-area" className="space-y-4 text-slate-900">
              <div className="text-center border-b-2 border-slate-800 pb-3 space-y-1">
                <p className="text-xs font-bold uppercase tracking-widest text-indigo-700">
                  EduSpark Learning Platform
                </p>
                <h2 className="text-xl font-extrabold">{printPreviewData.title}</h2>
                <p className="text-sm text-slate-600">{printPreviewData.subtitle}</p>
                <p className="text-[11px] text-slate-400">
                  Dicetak pada: {printPreviewData.printedAt}
                </p>
              </div>

              {printPreviewData.mode === 'receipt' ? (
                <div className="space-y-4 text-sm">
                  <div className="grid grid-cols-2 gap-3 p-4 rounded-xl bg-slate-50 border border-slate-200">
                    <div>
                      <p className="text-[11px] text-slate-500">Nama Peserta</p>
                      <p className="font-bold">{printPreviewData.record.name}</p>
                    </div>
                    <div>
                      <p className="text-[11px] text-slate-500">Asal Sekolah</p>
                      <p className="font-bold">{printPreviewData.record.school}</p>
                    </div>
                    <div>
                      <p className="text-[11px] text-slate-500">Username / Jenjang</p>
                      <p className="font-semibold">
                        @{printPreviewData.record.username} ({printPreviewData.record.level})
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-slate-500">Jadwal Sesi</p>
                      <p className="font-semibold">
                        {formatDateIndo(printPreviewData.record.schedule?.date)} •{' '}
                        {printPreviewData.record.schedule?.session || '-'}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-slate-500">Status Ujian</p>
                      <p className="font-bold text-emerald-700">Selesai</p>
                    </div>
                    <div>
                      <p className="text-[11px] text-slate-500">Nilai &amp; Peringkat</p>
                      <p className="font-extrabold text-indigo-700 text-lg">
                        {printPreviewData.showScore
                          ? `${printPreviewData.record.score ?? 0} (Rank #${printPreviewData.rank} / ${printPreviewData.totalCompleted})`
                          : 'Disembunyikan Panitia'}
                      </p>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  {printPreviewData.stats && (
                    <div className="grid grid-cols-4 gap-2 text-center text-xs">
                      <div className="p-2 border border-slate-200 rounded-lg bg-slate-50">
                        <span className="text-slate-500 block">Peserta Selesai</span>
                        <strong className="text-base">{printPreviewData.stats.count}</strong>
                      </div>
                      <div className="p-2 border border-slate-200 rounded-lg bg-slate-50">
                        <span className="text-slate-500 block">Rata-rata</span>
                        <strong className="text-base">{printPreviewData.stats.avg}</strong>
                      </div>
                      <div className="p-2 border border-slate-200 rounded-lg bg-slate-50">
                        <span className="text-slate-500 block">Tertinggi</span>
                        <strong className="text-base">{printPreviewData.stats.max}</strong>
                      </div>
                      <div className="p-2 border border-slate-200 rounded-lg bg-slate-50">
                        <span className="text-slate-500 block">Terendah</span>
                        <strong className="text-base">{printPreviewData.stats.min}</strong>
                      </div>
                    </div>
                  )}
                  <table className="w-full text-xs text-left border-collapse border border-slate-300">
                    <thead className="bg-slate-100">
                      <tr>
                        <th className="border border-slate-300 p-2 w-12 text-center">Rank</th>
                        <th className="border border-slate-300 p-2">Nama Peserta</th>
                        <th className="border border-slate-300 p-2">Sekolah</th>
                        <th className="border border-slate-300 p-2">Event</th>
                        <th className="border border-slate-300 p-2 text-right w-16">Nilai</th>
                      </tr>
                    </thead>
                    <tbody>
                      {printPreviewData.rows.map((r) => (
                        <tr key={r.id}>
                          <td className="border border-slate-300 p-2 text-center font-bold">
                            {r.rank}
                          </td>
                          <td className="border border-slate-300 p-2 font-semibold">{r.name}</td>
                          <td className="border border-slate-300 p-2">{r.school}</td>
                          <td className="border border-slate-300 p-2">
                            {eventMap[r.eventId]?.name || r.eventId}
                          </td>
                          <td className="border border-slate-300 p-2 text-right font-bold">
                            {r.score ?? 0}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}