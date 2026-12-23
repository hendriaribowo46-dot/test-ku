import React, { useState, useMemo, useEffect } from 'react';
import {
  GraduationCap,
  ShieldCheck,
  BookOpenCheck,
  Users,
  Megaphone,
  Plus,
  CheckCircle2,
  XCircle,
  Clock,
  Calendar,
  Trophy,
  Play,
  Settings,
  FileText,
  Sparkles,
  Check,
  Printer,
  Download,
  X,
  Pencil,
  Trash2
} from 'lucide-react';
import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth, signInAnonymously, onAuthStateChanged } from 'firebase/auth';
import { getFirestore, doc, setDoc, deleteDoc, collection, onSnapshot, writeBatch } from 'firebase/firestore';

// Konfigurasi Firebase daftar-nilai-smp
const firebaseConfig = {
  apiKey: "AIzaSyDvB1kcVLghVC8FQIlEL9y5oFEbxUBbSfs",
  authDomain: "daftar-nilai-smp.firebaseapp.com",
  projectId: "daftar-nilai-smp",
  storageBucket: "daftar-nilai-smp.firebasestorage.app",
  messagingSenderId: "846029631030",
  appId: "1:846029631030:web:77e1a78954e88fedabf297"
};

const firebaseApp = getApps().length ? getApp() : initializeApp(firebaseConfig);
const auth = getAuth(firebaseApp);
const db = getFirestore(firebaseApp);

// Helper tanggal & rentang jam aktif saat ini untuk akun demo siap uji
const getTodayActiveWindow = () => {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const startH = String(Math.max(0, now.getHours() - 1)).padStart(2, '0');
  const endH = String(Math.min(23, now.getHours() + 2)).padStart(2, '0');
  return {
    date: `${yyyy}-${mm}-${dd}`,
    session: 1,
    time: `${startH}:00 - ${endH}:59`,
  };
};

// Initial seed data simulating Firebase collections
const INITIAL_USERS = [
  { id: 'ADM-1001', name: 'Admin Utama', gender: 'L', role: 'admin', username: 'admin', password: '123', active: true, isDefault: true },
  { id: 'MNT-2001', name: 'Budi Mentor', gender: 'L', role: 'mentor', username: 'mentor', password: '123', active: true, isDefault: true },
];

const INITIAL_EVENTS = [
  {
    id: 'EVT-2026-01',
    name: 'Try Out Matematika SMA 2026',
    duration: 60,
    active: true,
    date: '2026-12-25',
    endDate: '2026-12-27',
    registrationDeadline: '2026-12-24',
    time: '08:00',
    description: 'Uji kemampuan Matematika SMA Anda melalui soal-soal HOTS terbaru. Peserta terbaik akan mendapatkan sertifikat dan beasiswa pembinaan.',
    infographicUrl: 'https://images.unsplash.com/photo-1635070041078-e363dbe005cb?auto=format&fit=crop&w=900&q=80',
    settings: {
      questionCount: 3,
      shuffleQuestions: false,
      shuffleOptions: false,
      showScore: true,
      selectedQuestionIds: ['Q-1', 'Q-2', 'Q-3'],
    },
  },
];

const INITIAL_QUESTIONS = [
  {
    id: 'Q-1',
    subject: 'Matematika',
    grade: 'SMA / SMK',
    topic: 'Aljabar',
    competency: 'Menyelesaikan persamaan linear',
    type: 'PG', // 'PG' | 'PG_MULTI' | 'BS'
    stimulusTitle: 'Persamaan Sederhana',
    stimulus: 'Jika 2x + 4 = 10, berapakah nilai x?',
    imageUrl: '',
    options: ['2', '3', '4', '5'],
    correctAnswers: [1],
  },
  {
    id: 'Q-2',
    subject: 'Matematika',
    grade: 'SMA / SMK',
    topic: 'Bilangan',
    competency: 'Mengidentifikasi bilangan prima',
    type: 'PG_MULTI',
    stimulusTitle: 'Bilangan Prima',
    stimulus: 'Pilihlah semua bilangan prima di bawah ini!',
    imageUrl: '',
    options: ['2', '4', '7', '9'],
    correctAnswers: [0, 2],
  },
  {
    id: 'Q-3',
    subject: 'Matematika',
    grade: 'SMA / SMK',
    topic: 'Geometri',
    competency: 'Memahami sifat segitiga',
    type: 'BS',
    stimulusTitle: 'Sifat-Sifat Segitiga',
    stimulus: 'Tentukan apakah setiap pernyataan mengenai segitiga berikut Benar atau Salah!',
    imageUrl: '',
    categoryLabels: ['Benar', 'Salah'],
    options: [
      'Jumlah ketiga sudut dalam pada segitiga siku-siku adalah 180 derajat.',
      'Segitiga sama sisi memiliki tiga sudut yang masing-masing besarnya 60 derajat.',
      'Sebuah segitiga dapat memiliki dua buah sudut tumpul sekaligus.',
    ],
    correctAnswers: [0, 0, 1],
  },
];

const INITIAL_PARTICIPANTS = [
  {
    regNumber: 'EDU-2026-1001',
    name: 'Andi Pratama',
    gender: 'L',
    grade: 'SMA / SMK',
    school: 'SMAN 1 Yogyakarta',
    username: 'andi',
    password: '123',
    email: 'andi@email.com',
    eventId: 'EVT-2026-01',
    approved: true,
    active: true,
    schedule: getTodayActiveWindow(),
    score: null,
    submitted: false,
  },
  {
    regNumber: 'EDU-2026-1002',
    name: 'Budi Santoso',
    gender: 'L',
    grade: 'SMA / SMK',
    school: 'SMAN 3 Yogyakarta',
    username: 'budi',
    password: '123',
    email: 'budi@email.com',
    eventId: 'EVT-2026-01',
    approved: true,
    active: true,
    schedule: { date: '2026-12-25', session: 1, time: '08:00 - 09:00' },
    score: null,
    submitted: false,
  },
  {
    regNumber: 'EDU-2026-1003',
    name: 'Citra Lestari',
    gender: 'P',
    grade: 'SMA / SMK',
    school: 'SMAN 2 Yogyakarta',
    username: 'citra',
    password: '123',
    email: 'citra@email.com',
    eventId: 'EVT-2026-01',
    approved: true,
    active: true,
    schedule: { date: '2026-12-20', session: 1, time: '08:00 - 09:00' },
    score: 100,
    submitted: true,
  },
  {
    regNumber: 'EDU-2026-1004',
    name: 'Eko Nugroho',
    gender: 'L',
    grade: 'SMA / SMK',
    school: 'SMAN 5 Yogyakarta',
    username: 'eko',
    password: '123',
    email: 'eko@email.com',
    eventId: 'EVT-2026-01',
    approved: false,
    active: true,
    schedule: null,
    score: null,
    submitted: false,
  },
];

// Helper untuk membuat ID unik di sisi klien tanpa membebani read/write database
// Menggabungkan timestamp base-36 (waktu sekarang) + 3 karakter acak base-36
const genId = (prefix) => {
  const timePart = Date.now().toString(36).slice(-5).toUpperCase();
  const randPart = Math.random().toString(36).substring(2, 5).toUpperCase();
  return `${prefix}-${timePart}${randPart}`;
};

export default function App() {
  const [activeTab, setActiveTab] = useState('pengumuman'); // 'pengumuman' | 'daftar' | 'peserta' | 'mentor' | 'admin'
  const [toast, setToast] = useState(null);
  const [firebaseUser, setFirebaseUser] = useState(null);
  const [fbStatus, setFbStatus] = useState({
    connected: false,
    label: 'Menghubungkan ke Firestore...',
    error: null,
  });

  const notify = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  };

  // Inisialisasi Autentikasi Firebase (Anonymous Sign-In)
  useEffect(() => {
    const initAuth = async () => {
      try {
        await signInAnonymously(auth);
      } catch (err) {
        console.error('Gagal autentikasi Firebase:', err);
        setFbStatus({
          connected: false,
          label: 'Mode Simulasi Lokal',
          error: 'Auth Anonymous belum aktif / offline',
        });
      }
    };
    initAuth();
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
    });
    return () => unsubscribe();
  }, []);

  // Setup PWA manifest & theme color agar aplikasi dapat di-install ke layar utama HP/Desktop
  // Simulated Firebase collections (sinkronisasi dengan Cloud Firestore daftar-nilai-smp)
  const [users, setUsers] = useState(INITIAL_USERS);
  const [events, setEvents] = useState(INITIAL_EVENTS);
  const [questions, setQuestions] = useState(INITIAL_QUESTIONS);
  const [participants, setParticipants] = useState(INITIAL_PARTICIPANTS);
  const [platformSubtitle, setPlatformSubtitle] = useState('EduSpark Platform');
  const [subtitleInput, setSubtitleInput] = useState('EduSpark Platform');

  // Sinkronisasi Real-Time koleksi datar Firestore ('events', 'participants', 'questions', 'users', 'settings')
  useEffect(() => {
    const markConnected = () =>
      setFbStatus({
        connected: true,
        label: `Firestore: ${firebaseConfig.projectId}`,
        error: null,
      });

    const markFallback = (err) => {
      console.error('Firestore fallback ke Mode Simulasi Lokal:', err);
      setFbStatus({
        connected: false,
        label: 'Mode Simulasi Lokal',
        error: err?.code || 'Akses Firestore dibatasi Rules / offline',
      });
    };

    const unsubSettings = onSnapshot(
      doc(db, 'settings', 'general'),
      (snap) => {
        markConnected();
        if (snap.exists() && snap.data().platformSubtitle) {
          const val = snap.data().platformSubtitle;
          setPlatformSubtitle(val);
          setSubtitleInput(val);
        }
      },
      markFallback
    );

    const unsubUsers = onSnapshot(
      collection(db, 'users'),
      (snap) => {
        markConnected();
        if (!snap.empty) {
          setUsers(snap.docs.map((d) => ({ ...d.data(), id: d.id })));
        }
      },
      markFallback
    );

    const unsubEvents = onSnapshot(
      collection(db, 'events'),
      (snap) => {
        markConnected();
        if (!snap.empty) {
          setEvents(snap.docs.map((d) => ({ ...d.data(), id: d.id })));
        }
      },
      markFallback
    );

    const unsubQuestions = onSnapshot(
      collection(db, 'questions'),
      (snap) => {
        markConnected();
        if (!snap.empty) {
          setQuestions(snap.docs.map((d) => ({ ...d.data(), id: d.id })));
        }
      },
      markFallback
    );

    const unsubParticipants = onSnapshot(
      collection(db, 'participants'),
      (snap) => {
        markConnected();
        if (!snap.empty) {
          setParticipants(snap.docs.map((d) => ({ ...d.data(), regNumber: d.id })));
        }
      },
      markFallback
    );

    return () => {
      unsubSettings();
      unsubUsers();
      unsubEvents();
      unsubQuestions();
      unsubParticipants();
    };
  }, [firebaseUser]);

  // Helper untuk menyimpan dokumen ke Firestore (koleksi datar)
  const saveToFirestore = async (colName, docId, data) => {
    try {
      await setDoc(doc(db, colName, docId), data, { merge: true });
    } catch (err) {
      console.error(`Gagal menyimpan ke ${colName}/${docId}:`, err);
    }
  };

  // Helper untuk menghapus dokumen dari Firestore (koleksi datar)
  const deleteFromFirestore = async (colName, docId) => {
    try {
      await deleteDoc(doc(db, colName, docId));
    } catch (err) {
      console.error(`Gagal menghapus ${colName}/${docId}:`, err);
    }
  };

  // Isi Data Demo Awal ke Firestore (daftar-nilai-smp) menggunakan writeBatch
  const handleSeedFirestore = async () => {
    try {
      const batch = writeBatch(db);
      INITIAL_USERS.forEach((u) => batch.set(doc(db, 'users', u.id), u, { merge: true }));
      INITIAL_EVENTS.forEach((ev) => batch.set(doc(db, 'events', ev.id), ev, { merge: true }));
      INITIAL_QUESTIONS.forEach((q) => batch.set(doc(db, 'questions', q.id), q, { merge: true }));
      INITIAL_PARTICIPANTS.forEach((p) =>
        batch.set(doc(db, 'participants', p.regNumber), p, { merge: true })
      );
      batch.set(doc(db, 'settings', 'general'), { platformSubtitle }, { merge: true });
      await batch.commit();
      setFbStatus({
        connected: true,
        label: `Firestore: ${firebaseConfig.projectId}`,
        error: null,
      });
      notify(`Data demo berhasil diisi ke Firestore (${firebaseConfig.projectId})!`);
    } catch (err) {
      console.error('Gagal mengisi data demo ke Firestore:', err);
      notify(`Gagal menulis ke Firestore (${err?.code || 'permission-denied'}). Cek Rules di Firebase Console.`);
    }
  };

  const handleSavePlatformSubtitle = (e) => {
    e.preventDefault();
    const cleaned = subtitleInput.trim();
    if (!cleaned) return;
    setPlatformSubtitle(cleaned);
    saveToFirestore('settings', 'general', { platformSubtitle: cleaned });
    notify(`Nama platform berhasil diubah menjadi "${cleaned}"!`);
  };

  // --- ADMIN STATE ---
  const [adminLoginForm, setAdminLoginForm] = useState({ username: '', password: '' });
  const [loggedInAdmin, setLoggedInAdmin] = useState(null);
  const [userForm, setUserForm] = useState({
    name: '',
    gender: 'L',
    role: 'mentor',
    username: '',
    password: '',
  });
  const [eventForm, setEventForm] = useState({
    name: '',
    duration: 60,
    active: true,
    date: '2026-12-26',
    endDate: '2026-12-28',
    registrationDeadline: '2026-12-25',
    time: '08:00',
    description: '',
    infographicUrl: '',
  });
  const [editingEventId, setEditingEventId] = useState(null);
  const [genConfig, setGenConfig] = useState({
    eventId: INITIAL_EVENTS[0].id,
    sessionsPerDay: 2,
    totalDays: 1,
    sessionTimes: [
      { start: '08:00', end: '09:00' },
      { start: '10:00', end: '11:00' },
    ],
  });

  // Update jumlah input waktu sesi saat jumlah sesi per hari berubah
  const handleSessionsPerDayChange = (val) => {
    const count = Math.max(1, Math.min(10, Number(val) || 1));
    setGenConfig((prev) => {
      const nextTimes = [...prev.sessionTimes];
      while (nextTimes.length < count) {
        const idx = nextTimes.length;
        const startH = String(8 + idx * 2).padStart(2, '0');
        const endH = String(9 + idx * 2).padStart(2, '0');
        nextTimes.push({ start: `${startH}:00`, end: `${endH}:00` });
      }
      return {
        ...prev,
        sessionsPerDay: count,
        sessionTimes: nextTimes.slice(0, count),
      };
    });
  };

  const handleSessionTimeChange = (idx, field, value) => {
    setGenConfig((prev) => {
      const nextTimes = prev.sessionTimes.map((st, i) =>
        i === idx ? { ...st, [field]: value } : st
      );
      return { ...prev, sessionTimes: nextTimes };
    });
  };

  // --- EDIT HASIL GENERATE JADWAL STATE ---
  const [editingScheduleReg, setEditingScheduleReg] = useState(null);
  const [editScheduleForm, setEditScheduleForm] = useState({
    date: '',
    session: 1,
    time: '',
  });

  // --- KELOLA (EDIT & HAPUS) AKUN PESERTA STATE ---
  const [editingParticipantReg, setEditingParticipantReg] = useState(null);
  const [editParticipantForm, setEditParticipantForm] = useState({
    name: '',
    gender: 'L',
    grade: 'SMA / SMK',
    school: '',
    email: '',
    username: '',
    password: '',
    eventId: '',
  });
  const [deletingParticipant, setDeletingParticipant] = useState(null);

  // --- FILTER & PENCARIAN PESERTA STATE ---
  const [adminRegSearch, setAdminRegSearch] = useState('');
  const [adminRegStatus, setAdminRegStatus] = useState('all'); // 'all' | 'approved' | 'pending' | 'inactive'
  const [adminRegEvent, setAdminRegEvent] = useState('all');
  const [scheduleSearch, setScheduleSearch] = useState('');
  const [infoScheduleSearch, setInfoScheduleSearch] = useState('');
  const [infoRankSearch, setInfoRankSearch] = useState('');
  const [infoRankEventId, setInfoRankEventId] = useState('all');
  const [adminReportEventId, setAdminReportEventId] = useState(INITIAL_EVENTS[0].id);
  const [printReportData, setPrintReportData] = useState(null);

  // --- PAGINATION STATE (Tampilkan 10 data per halaman agar ringan) ---
  const PAGE_SIZE = 10;
  const [adminRegPage, setAdminRegPage] = useState(1);
  const [schedulePage, setSchedulePage] = useState(1);
  const [infoSchedulePage, setInfoSchedulePage] = useState(1);
  const [infoRankPage, setInfoRankPage] = useState(1);

  // Reset halaman ke 1 saat filter/pencarian berubah
  useEffect(() => setAdminRegPage(1), [adminRegSearch, adminRegStatus, adminRegEvent]);
  useEffect(() => setSchedulePage(1), [scheduleSearch, genConfig.eventId]);
  useEffect(() => setInfoSchedulePage(1), [infoScheduleSearch]);
  useEffect(() => setInfoRankPage(1), [infoRankSearch, infoRankEventId]);

  const startEditSchedule = (participant) => {
    if (participant.submitted) {
      notify('Peserta ini sudah menyelesaikan ujian sehingga jadwal tidak dapat diubah lagi.');
      return;
    }
    setEditingScheduleReg(participant.regNumber);
    setEditScheduleForm({
      date: participant.schedule?.date || '',
      session: participant.schedule?.session || 1,
      time: participant.schedule?.time || '',
    });
  };

  const handleSaveScheduleEdit = (regNumber) => {
    const nextSchedule = {
      date: editScheduleForm.date,
      session: Number(editScheduleForm.session),
      time: editScheduleForm.time,
    };
    setParticipants((prev) =>
      prev.map((p) =>
        p.regNumber === regNumber && !p.submitted
          ? {
              ...p,
              schedule: nextSchedule,
            }
          : p
      )
    );
    saveToFirestore('participants', regNumber, { schedule: nextSchedule });
    setEditingScheduleReg(null);
    notify('Jadwal sesi peserta berhasil diperbarui!');
  };

  // --- MENTOR STATE ---
  const [mentorLoginForm, setMentorLoginForm] = useState({ username: '', password: '' });
  const [loggedInMentor, setLoggedInMentor] = useState(null);
  const [qForm, setQForm] = useState({
    subject: 'Matematika',
    grade: 'SMA / SMK',
    topic: '',
    competency: '',
    type: 'PG',
    stimulusTitle: '',
    stimulus: '',
    imageUrl: '',
    categoryLabels: ['Benar', 'Salah'],
    options: ['', '', '', ''],
    correctAnswers: [0],
  });
  const [manageEventId, setManageEventId] = useState(INITIAL_EVENTS[0].id);
  const [showLatexDict, setShowLatexDict] = useState(false);

  const LATEX_SNIPPETS = [
    { label: 'Pecahan', code: '$\\frac{a}{b}$' },
    { label: 'Akar', code: '$\\sqrt{x}$' },
    { label: 'Akar n', code: '$\\sqrt[n]{x}$' },
    { label: 'Pangkat', code: '$x^{2}$' },
    { label: 'Indeks', code: '$x_{1}$' },
    { label: 'Plus Minus', code: '$\\pm$' },
    { label: 'Kali / Bagi', code: '$\\times$ / $\\div$' },
    { label: 'Kurang/Lebih =', code: '$\\leq$ / $\\geq$' },
    { label: 'Tidak Sama', code: '$\\neq$' },
    { label: 'Pi', code: '$\\pi$' },
    { label: 'Derajat', code: '$30^{\\circ}$' },
    { label: 'Sigma', code: '$\\sum_{i=1}^{n} x_i$' },
    { label: 'Integral', code: '$\\int_{a}^{b} f(x)\\,dx$' },
    { label: 'Limit', code: '$\\lim_{x \\to 0} f(x)$' },
    { label: 'Baris Baru (Block)', code: '$$\\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}$$' },
  ];

  const insertLatexSnippet = (code) => {
    setQForm((prev) => ({
      ...prev,
      stimulus: prev.stimulus ? `${prev.stimulus} ${code}` : code,
    }));
  };

  // --- PESERTA STATE ---
  const [regForm, setRegForm] = useState({
    eventId: INITIAL_EVENTS[0].id,
    name: '',
    gender: 'L',
    grade: 'SMA / SMK',
    school: '',
    username: '',
    password: '',
    email: '',
  });
  const [loginForm, setLoginForm] = useState({ username: '', password: '' });
  const [loggedInUsername, setLoggedInUsername] = useState(null);
  const [loggedInParticipantReg, setLoggedInParticipantReg] = useState(null);
  const [activeParticipantReg, setActiveParticipantReg] = useState(null);
  const [isTakingTest, setIsTakingTest] = useState(false);
  const [testStage, setTestStage] = useState('idle'); // 'idle' | 'confirm' | 'downloading' | 'ready' | 'submitted'
  const [showSubmitConfirm, setShowSubmitConfirm] = useState(false);
  const [timeLeft, setTimeLeft] = useState(0); // in seconds
  const [downloadedQuestions, setDownloadedQuestions] = useState([]);
  const [answers, setAnswers] = useState({});
  const [nowTick, setNowTick] = useState(() => Date.now());

  // Perbarui waktu saat ini secara berkala agar tombol ujian otomatis aktif/nonaktif sesuai jadwal sesi
  useEffect(() => {
    const timer = setInterval(() => {
      setNowTick(Date.now());
    }, 10000);
    return () => clearInterval(timer);
  }, []);

  // Hitung mundur timer ujian saat peserta sedang mengerjakan
  useEffect(() => {
    if (testStage !== 'ready' || timeLeft <= 0) return;
    const countdown = setInterval(() => {
      setTimeLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(countdown);
  }, [testStage, timeLeft > 0]);

  const formatTime = (seconds) => {
    const safe = Math.max(0, Number(seconds) || 0);
    const hrs = Math.floor(safe / 3600);
    const mins = Math.floor((safe % 3600) / 60);
    const secs = safe % 60;
    if (hrs > 0) {
      return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    }
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  const handleAddUser = (e) => {
    e.preventDefault();
    if (!userForm.name || !userForm.username || !userForm.password) return;
    const prefix = userForm.role === 'admin' ? 'ADM' : 'MNT';
    const newUser = {
      id: genId(prefix),
      ...userForm,
      active: true,
      isDefault: false,
    };
    setUsers((prev) => [...prev, newUser]);
    saveToFirestore('users', newUser.id, newUser);
    setUserForm({ name: '', gender: 'L', role: 'mentor', username: '', password: '' });
    notify(`Akun ${newUser.name} (${newUser.id}) berhasil ditambahkan!`);
  };

  // Toggle status aktif/nonaktif akun Admin atau Mentor
  const handleToggleUserActive = (userId) => {
    const target = users.find((u) => u.id === userId);
    if (!target) return;
    if (loggedInAdmin?.id === userId && target.active) {
      notify('Anda tidak dapat menonaktifkan akun yang sedang digunakan login.');
      return;
    }
    setUsers((prev) =>
      prev.map((u) => (u.id === userId ? { ...u, active: u.active === false ? true : false } : u))
    );
    notify(
      target.active === false
        ? `Akun ${target.name} kembali diaktifkan.`
        : `Akun ${target.name} berhasil dinonaktifkan.`
    );
  };

  const handleAdminLogin = (e) => {
    e.preventDefault();
    const found = users.find(
      (u) =>
        u.role === 'admin' &&
        u.username === adminLoginForm.username &&
        u.password === adminLoginForm.password
    );
    if (!found) {
      notify('Username atau password Admin tidak sesuai!');
      return;
    }
    if (found.active === false) {
      notify('Akun Admin ini telah dinonaktifkan!');
      return;
    }
    setLoggedInAdmin(found);
    setAdminLoginForm({ username: '', password: '' });
    notify(`Selamat datang di Panel Admin, ${found.name}!`);
  };

  const handleMentorLogin = (e) => {
    e.preventDefault();
    const found = users.find(
      (u) =>
        u.role === 'mentor' &&
        u.username === mentorLoginForm.username &&
        u.password === mentorLoginForm.password
    );
    if (!found) {
      notify('Username atau password Mentor tidak sesuai!');
      return;
    }
    if (found.active === false) {
      notify('Akun Mentor ini telah dinonaktifkan!');
      return;
    }
    setLoggedInMentor(found);
    setMentorLoginForm({ username: '', password: '' });
    notify(`Selamat datang di Panel Mentor, ${found.name}!`);
  };

  const handleParticipantLogin = (e) => {
    e.preventDefault();
    const matching = participants.filter(
      (p) => p.username === loginForm.username && p.password === loginForm.password
    );
    if (matching.length === 0) {
      notify('Username atau password tidak ditemukan!');
      return;
    }
    const found = matching.find((p) => p.active !== false);
    if (!found) {
      notify('Akun peserta ini telah dinonaktifkan oleh Admin!');
      return;
    }
    setLoggedInUsername(found.username);
    setLoggedInParticipantReg(found.regNumber);
    setActiveParticipantReg(found.regNumber);
    setLoginForm({ username: '', password: '' });
    notify(`Selamat datang, ${found.name}!`);
  };

  // Daftar ke event test lain menggunakan akun peserta yang sudah login
  const handleEnrollAnotherEvent = (eventId) => {
    if (!activeParticipant) return;
    const targetEvent = events.find((ev) => ev.id === eventId);
    const regStatus = isRegistrationOpen(targetEvent);
    if (!regStatus.open) {
      notify(regStatus.label);
      return;
    }
    const alreadyEnrolled = participants.some(
      (p) => p.username === activeParticipant.username && p.eventId === eventId
    );
    if (alreadyEnrolled) {
      notify('Anda sudah terdaftar pada event ini.');
      return;
    }
    const newEnrollment = {
      regNumber: genId('EDU-2026'),
      name: activeParticipant.name,
      gender: activeParticipant.gender,
      grade: activeParticipant.grade,
      school: activeParticipant.school,
      username: activeParticipant.username,
      password: activeParticipant.password,
      email: activeParticipant.email,
      eventId,
      approved: false,
      active: true,
      schedule: null,
      score: null,
      submitted: false,
    };
    setParticipants((prev) => [...prev, newEnrollment]);
    saveToFirestore('participants', newEnrollment.regNumber, newEnrollment);
    setActiveParticipantReg(newEnrollment.regNumber);
    setLoggedInParticipantReg(newEnrollment.regNumber);
    notify(`Berhasil mendaftar event baru! No. Pendaftar: ${newEnrollment.regNumber}.`);
  };

  const handleAddEvent = (e) => {
    e.preventDefault();
    if (!eventForm.name) return;

    if (editingEventId) {
      setEvents((prev) =>
        prev.map((ev) => {
          if (ev.id !== editingEventId) return ev;
          const updated = {
            ...ev,
            ...eventForm,
            duration: Number(eventForm.duration),
          };
          saveToFirestore('events', updated.id, updated);
          return updated;
        })
      );
      notify(`Event "${eventForm.name}" (${editingEventId}) berhasil diperbarui!`);
      setEditingEventId(null);
    } else {
      const newEvent = {
        id: genId('EVT-2026'),
        ...eventForm,
        duration: Number(eventForm.duration),
        settings: {
          questionCount: 5,
          shuffleQuestions: false,
          shuffleOptions: false,
          showScore: true,
          selectedQuestionIds: [],
        },
      };
      setEvents((prev) => [...prev, newEvent]);
      saveToFirestore('events', newEvent.id, newEvent);
      notify(`Event "${newEvent.name}" (${newEvent.id}) berhasil dibuat!`);
    }

    setEventForm({
      name: '',
      duration: 60,
      active: true,
      date: '2026-12-26',
      endDate: '2026-12-28',
      registrationDeadline: '2026-12-25',
      time: '08:00',
      description: '',
      infographicUrl: '',
    });
  };

  const handleEditEvent = (ev) => {
    setEditingEventId(ev.id);
    setEventForm({
      name: ev.name || '',
      duration: ev.duration || 60,
      active: ev.active !== false,
      date: ev.date || '2026-12-26',
      endDate: ev.endDate || ev.date || '2026-12-28',
      registrationDeadline: ev.registrationDeadline || '',
      time: ev.time || '08:00',
      description: ev.description || '',
      infographicUrl: ev.infographicUrl || '',
    });
  };

  const handleCancelEditEvent = () => {
    setEditingEventId(null);
    setEventForm({
      name: '',
      duration: 60,
      active: true,
      date: '2026-12-26',
      endDate: '2026-12-28',
      registrationDeadline: '2026-12-25',
      time: '08:00',
      description: '',
      infographicUrl: '',
    });
  };

  const handleToggleEventActive = (eventId) => {
    const target = events.find((ev) => ev.id === eventId);
    if (!target) return;
    const nextActive = !target.active;
    const updated = { ...target, active: nextActive };
    setEvents((prev) => prev.map((ev) => (ev.id === eventId ? updated : ev)));
    saveToFirestore('events', eventId, { active: nextActive });
    notify(
      nextActive
        ? `Event "${target.name}" berhasil diaktifkan.`
        : `Event "${target.name}" berhasil dinonaktifkan.`
    );
  };

  const handleInfographicUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setEventForm((prev) => ({ ...prev, infographicUrl: String(reader.result || '') }));
    };
    reader.readAsDataURL(file);
  };

  const handleToggleApprove = (regNumber) => {
    const target = participants.find((p) => p.regNumber === regNumber);
    if (!target) return;
    const nextApproved = !target.approved;
    setParticipants((prev) =>
      prev.map((p) => (p.regNumber === regNumber ? { ...p, approved: nextApproved } : p))
    );
    saveToFirestore('participants', regNumber, { approved: nextApproved });
  };

  // Toggle status aktif / nonaktif akun peserta oleh Admin
  const handleToggleParticipantActive = (regNumber) => {
    const target = participants.find((p) => p.regNumber === regNumber);
    if (!target) return;
    const nextActive = target.active === false ? true : false;
    setParticipants((prev) =>
      prev.map((p) => (p.regNumber === regNumber ? { ...p, active: nextActive } : p))
    );
    saveToFirestore('participants', regNumber, { active: nextActive });
    notify(
      nextActive
        ? `Akun peserta ${target.name} (${regNumber}) berhasil diaktifkan kembali.`
        : `Akun peserta ${target.name} (${regNumber}) berhasil dinonaktifkan.`
    );
  };

  // Buka modal edit akun peserta
  const handleOpenEditParticipant = (participant) => {
    setEditingParticipantReg(participant.regNumber);
    setEditParticipantForm({
      name: participant.name || '',
      gender: participant.gender || 'L',
      grade: participant.grade || 'SMA / SMK',
      school: participant.school || '',
      email: participant.email || '',
      username: participant.username || '',
      password: participant.password || '',
      eventId: participant.eventId || events[0]?.id || '',
    });
  };

  // Simpan perubahan data akun peserta
  const handleSaveEditParticipant = (e) => {
    e.preventDefault();
    if (!editingParticipantReg) return;
    const cleaned = {
      name: editParticipantForm.name.trim(),
      gender: editParticipantForm.gender,
      grade: editParticipantForm.grade,
      school: editParticipantForm.school.trim(),
      email: editParticipantForm.email.trim(),
      username: editParticipantForm.username.trim(),
      password: editParticipantForm.password,
      eventId: editParticipantForm.eventId,
    };
    if (!cleaned.name || !cleaned.username || !cleaned.password) {
      notify('Nama, username, dan password peserta wajib diisi.');
      return;
    }
    setParticipants((prev) =>
      prev.map((p) => (p.regNumber === editingParticipantReg ? { ...p, ...cleaned } : p))
    );
    saveToFirestore('participants', editingParticipantReg, cleaned);
    setEditingParticipantReg(null);
    notify(`Data akun peserta ${cleaned.name} (${editingParticipantReg}) berhasil diperbarui!`);
  };

  // Konfirmasi hapus akun peserta secara permanen
  const handleConfirmDeleteParticipant = () => {
    if (!deletingParticipant) return;
    const { regNumber, name } = deletingParticipant;
    setParticipants((prev) => prev.filter((p) => p.regNumber !== regNumber));
    deleteFromFirestore('participants', regNumber);
    try {
      localStorage.removeItem(getStorageKey(regNumber));
    } catch (err) {
      // ignore storage error
    }
    if (activeParticipantReg === regNumber) {
      setActiveParticipantReg(null);
      setLoggedInParticipantReg(null);
      setLoggedInUsername(null);
      setIsTakingTest(false);
    }
    setDeletingParticipant(null);
    notify(`Akun peserta ${name} (${regNumber}) berhasil dihapus.`);
  };

  const handleGenerateSchedule = () => {
    const targetEvent = events.find((ev) => ev.id === genConfig.eventId);
    if (!targetEvent) return;
    const sessionsPerDay = Math.max(1, Number(genConfig.sessionsPerDay));
    const totalDays = Math.max(1, Number(genConfig.totalDays));
    const approvedList = participants.filter(
      (p) => p.eventId === genConfig.eventId && p.approved && p.active !== false
    );
    if (approvedList.length === 0) {
      notify('Belum ada peserta aktif yang di-approve untuk event ini.');
      return;
    }

    // Hanya peserta aktif yang sudah di-approve DAN belum menyelesaikan ujian yang ikut di-generate
    const eligibleList = approvedList.filter((p) => !p.submitted);
    const finishedCount = approvedList.length - eligibleList.length;

    if (eligibleList.length === 0) {
      notify(
        'Semua peserta yang di-approve pada event ini sudah menyelesaikan ujian, sehingga tidak perlu di-generate ulang.'
      );
      return;
    }

    const baseDate = new Date(targetEvent.date || '2026-12-25');
    const updatedMap = {};
    eligibleList.forEach((p, idx) => {
      const slot = idx % (sessionsPerDay * totalDays);
      const dayOffset = Math.floor(slot / sessionsPerDay);
      const sessionNum = (slot % sessionsPerDay) + 1;
      const d = new Date(baseDate);
      d.setDate(d.getDate() + dayOffset);
      const dateStr = d.toISOString().split('T')[0];
      const customTime = genConfig.sessionTimes[sessionNum - 1];
      const startHour = 8 + (sessionNum - 1) * 2;
      const timeLabel = customTime && customTime.start && customTime.end
        ? `${customTime.start} - ${customTime.end}`
        : `${String(startHour).padStart(2, '0')}:00 - ${String(startHour + 1).padStart(2, '0')}:00`;
      updatedMap[p.regNumber] = {
        date: dateStr,
        session: sessionNum,
        time: timeLabel,
      };
    });

    // Simpan konfigurasi sesi ke event terkait
    setEvents((prev) =>
      prev.map((ev) =>
        ev.id === targetEvent.id
          ? { ...ev, sessionsPerDay, sessionTimes: genConfig.sessionTimes }
          : ev
      )
    );
    saveToFirestore('events', targetEvent.id, {
      sessionsPerDay,
      sessionTimes: genConfig.sessionTimes,
    });

    setParticipants((prev) =>
      prev.map((p) =>
        !p.submitted && updatedMap[p.regNumber]
          ? { ...p, schedule: updatedMap[p.regNumber] }
          : p
      )
    );
    Object.entries(updatedMap).forEach(([regNum, sched]) => {
      saveToFirestore('participants', regNum, { schedule: sched });
    });

    notify(
      finishedCount > 0
        ? `Jadwal berhasil di-generate untuk ${eligibleList.length} peserta (${finishedCount} peserta yang sudah selesai ujian dilewati).`
        : `Jadwal berhasil di-generate untuk ${eligibleList.length} peserta!`
    );
  };

  // --- HANDLERS: MENTOR ---
  const managedEvent = events.find((ev) => ev.id === manageEventId) || events[0] || null;

  const updateEventSettings = (patch) => {
    if (!managedEvent) return;
    setEvents((prev) =>
      prev.map((ev) => {
        if (ev.id !== managedEvent.id) return ev;
        const nextSettings = { ...ev.settings, ...patch };
        saveToFirestore('events', ev.id, { settings: nextSettings });
        return { ...ev, settings: nextSettings };
      })
    );
  };

  const handleAddQuestion = (e) => {
    e.preventDefault();
    if (!qForm.stimulus.trim()) return;
    const cleanedOptions = qForm.options.map((o) => o.trim());
    if (qForm.type === 'BS' && cleanedOptions.some((o) => !o)) {
      notify('Mohon lengkapi semua teks pernyataan sebelum menyimpan soal.');
      return;
    }
    const newQ = {
      id: genId('Q'),
      subject: qForm.subject || 'Umum',
      grade: qForm.grade || 'Umum',
      topic: qForm.topic,
      competency: qForm.competency,
      type: qForm.type,
      stimulusTitle: qForm.stimulusTitle,
      stimulus: qForm.stimulus,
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
    setQuestions((prev) => [...prev, newQ]);
    saveToFirestore('questions', newQ.id, newQ);
    setQForm({
      subject: qForm.subject,
      grade: qForm.grade,
      topic: '',
      competency: '',
      type: 'PG',
      stimulusTitle: '',
      stimulus: '',
      imageUrl: '',
      categoryLabels: ['Benar', 'Salah'],
      options: ['', '', '', ''],
      correctAnswers: [0],
    });
    notify(`Soal ${newQ.id} berhasil ditambahkan ke Bank Soal!`);
  };

  const toggleQuestionInEvent = (qId) => {
    if (!managedEvent) return;
    const exists = managedEvent.settings.selectedQuestionIds.includes(qId);
    const nextIds = exists
      ? managedEvent.settings.selectedQuestionIds.filter((id) => id !== qId)
      : [...managedEvent.settings.selectedQuestionIds, qId];
    updateEventSettings({ selectedQuestionIds: nextIds });
  };

  // --- HANDLERS: PESERTA ---
  const handleRegisterParticipant = (e) => {
    e.preventDefault();
    if (!regForm.name || !regForm.username || !regForm.password) return;
    const targetEvent = events.find((ev) => ev.id === regForm.eventId);
    const regStatus = isRegistrationOpen(targetEvent);
    if (!regStatus.open) {
      notify(regStatus.label);
      return;
    }
    const newP = {
      regNumber: genId('EDU-2026'),
      ...regForm,
      approved: false,
      active: true,
      schedule: null,
      score: null,
      submitted: false,
    };
    setParticipants((prev) => [...prev, newP]);
    saveToFirestore('participants', newP.regNumber, newP);
    setActiveParticipantReg(newP.regNumber);
    setRegForm({
      eventId: events[0]?.id || '',
      name: '',
      gender: 'L',
      grade: 'SMA / SMK',
      school: '',
      username: '',
      password: '',
      email: '',
    });
    setActiveTab('peserta');
    notify(`Registrasi berhasil! No. Pendaftar: ${newP.regNumber}. Silakan login setelah divalidasi Admin.`);
  };

  const activeParticipant = participants.find((p) => p.regNumber === activeParticipantReg) || null;
  const activeParticipantEvent = activeParticipant
    ? events.find((ev) => ev.id === activeParticipant.eventId)
    : null;
  const activeTestQuestions = useMemo(() => {
    if (!activeParticipantEvent) return [];
    return questions.filter((q) => activeParticipantEvent.settings.selectedQuestionIds.includes(q.id));
  }, [activeParticipantEvent, questions]);

  // Storage key untuk paket soal & jawaban di localStorage
  const getStorageKey = (reg) => `testq_exam_${reg}`;

  // Cek apakah ada sesi ujian tersimpan di localStorage untuk auto-resume
  const getSavedSession = (reg) => {
    if (!reg) return null;
    try {
      const raw = localStorage.getItem(getStorageKey(reg));
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !parsed.questions || !parsed.downloadedAt) return null;
      const elapsed = Math.floor((Date.now() - new Date(parsed.downloadedAt).getTime()) / 1000);
      const remaining = Math.max(0, (parsed.durationSeconds || 0) - elapsed);
      return { ...parsed, remaining };
    } catch (err) {
      return null;
    }
  };

  // Lanjutkan ujian dari sesi localStorage (Auto-Resume)
  const handleResumeTest = (targetParticipant = activeParticipant) => {
    if (!targetParticipant) return;
    const sched = checkScheduleStatus(targetParticipant.schedule);
    if (!sched.canStart) {
      notify(sched.label);
      return;
    }
    const saved = getSavedSession(targetParticipant.regNumber);
    if (!saved) return;
    setActiveParticipantReg(targetParticipant.regNumber);
    setDownloadedQuestions(saved.questions);
    setAnswers(saved.answers || {});
    setTimeLeft(saved.remaining);
    setIsTakingTest(true);
    setTestStage('ready');
    notify('Sesi ujian dilanjutkan! Jawaban sebelumnya telah dipulihkan.');
  };

  // Unduh paket soal ke localStorage setelah konfirmasi data test
  const handleConfirmAndDownloadTest = () => {
    if (!activeParticipant || !activeParticipantEvent) return;
    const sched = checkScheduleStatus(activeParticipant.schedule);
    if (!sched.canStart) {
      notify(sched.label);
      return;
    }
    setTestStage('downloading');
    setTimeout(() => {
      // Ambil paket soal sesuai jumlah yang diatur mentor (mis. 30 dari 40 soal)
      const pool = [...activeTestQuestions];
      const desiredCount = Math.min(
        pool.length,
        Math.max(1, Number(activeParticipantEvent.settings?.questionCount) || pool.length)
      );

      // Acak urutan soal jika shuffleQuestions aktif atau jika mengambil subset soal
      if (activeParticipantEvent.settings?.shuffleQuestions || desiredCount < pool.length) {
        for (let i = pool.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [pool[i], pool[j]] = [pool[j], pool[i]];
        }
      }

      const finalQuestions = pool.slice(0, desiredCount);

      const payload = {
        regNumber: activeParticipant.regNumber,
        eventId: activeParticipantEvent.id,
        durationSeconds: (activeParticipantEvent.duration || 60) * 60,
        questions: finalQuestions,
        answers: {},
        downloadedAt: new Date().toISOString(),
      };
      try {
        localStorage.setItem(getStorageKey(activeParticipant.regNumber), JSON.stringify(payload));
      } catch (err) {
        // Fallback jika localStorage dibatasi browser
      }
      setDownloadedQuestions(finalQuestions);
      setAnswers({});
      setTimeLeft(payload.durationSeconds);
      setTestStage('ready');
      notify(`Semua soal siap! ${finalQuestions.length} soal berhasil diunduh ke perangkat. Waktu berjalan.`);
    }, 600);
  };

  // Simpan perubahan jawaban ke localStorage saat ujian berlangsung
  useEffect(() => {
    if (testStage === 'ready' && activeParticipant) {
      try {
        const key = getStorageKey(activeParticipant.regNumber);
        const existing = localStorage.getItem(key);
        if (existing) {
          const parsed = JSON.parse(existing);
          parsed.answers = answers;
          localStorage.setItem(key, JSON.stringify(parsed));
        }
      } catch (err) {
        // ignore storage error
      }
    }
  }, [answers, testStage, activeParticipant]);

  const handleSelectAnswer = (q, optIdx, catIdx = null) => {
    setAnswers((prev) => {
      if (q.type === 'BS') {
        const current = Array.isArray(prev[q.id])
          ? [...prev[q.id]]
          : Array(q.options.length).fill(null);
        current[optIdx] = catIdx;
        return { ...prev, [q.id]: current };
      }
      if (q.type === 'PG_MULTI') {
        const current = Array.isArray(prev[q.id]) ? prev[q.id] : [];
        const next = current.includes(optIdx) ? current.filter((i) => i !== optIdx) : [...current, optIdx];
        return { ...prev, [q.id]: next };
      }
      return { ...prev, [q.id]: [optIdx] };
    });
  };

  const handleSubmitTest = () => {
    const questionList = downloadedQuestions.length > 0 ? downloadedQuestions : activeTestQuestions;
    if (!activeParticipant || questionList.length === 0) return;
    let correctCount = 0;
    questionList.forEach((q) => {
      if (q.type === 'BS') {
        // Penilaian utuh (all-or-nothing): seluruh pernyataan harus cocok persis dengan pola kunci
        const userArr = Array.isArray(answers[q.id]) ? answers[q.id] : [];
        const keyArr = Array.isArray(q.correctAnswers) ? q.correctAnswers : [];
        const isAllMatch =
          keyArr.length > 0 &&
          userArr.length === keyArr.length &&
          keyArr.every(
            (keyVal, idx) =>
              userArr[idx] !== null &&
              userArr[idx] !== undefined &&
              userArr[idx] === keyVal
          );
        if (isAllMatch) correctCount += 1;
      } else if (q.type === 'PG_MULTI') {
        // Penilaian utuh (all-or-nothing): seluruh pilihan harus persis sama dengan pola kunci (tidak parsial)
        const userSorted = Array.from(
          new Set(Array.isArray(answers[q.id]) ? answers[q.id] : [])
        ).sort((a, b) => a - b);
        const keySorted = Array.from(
          new Set(Array.isArray(q.correctAnswers) ? q.correctAnswers : [])
        ).sort((a, b) => a - b);
        const isExactPattern =
          keySorted.length > 0 &&
          userSorted.length === keySorted.length &&
          keySorted.every((val, idx) => userSorted[idx] === val);
        if (isExactPattern) correctCount += 1;
      } else {
        // Pilihan Ganda tunggal (PG)
        const userAns = Array.isArray(answers[q.id]) ? answers[q.id][0] : undefined;
        const keyAns = Array.isArray(q.correctAnswers) ? q.correctAnswers[0] : undefined;
        if (userAns !== undefined && userAns === keyAns) correctCount += 1;
      }
    });
    const finalScore = Math.round((correctCount / questionList.length) * 100);
    setParticipants((prev) =>
      prev.map((p) =>
        p.regNumber === activeParticipant.regNumber ? { ...p, score: finalScore, submitted: true } : p
      )
    );
    saveToFirestore('participants', activeParticipant.regNumber, {
      score: finalScore,
      submitted: true,
    });
    // Hapus data paket soal & jawaban dari localStorage
    try {
      localStorage.removeItem(getStorageKey(activeParticipant.regNumber));
    } catch (err) {
      // ignore
    }
    setShowSubmitConfirm(false);
    setTestStage('submitted');
    setDownloadedQuestions([]);
    setAnswers({});
    notify('Jawaban berhasil dikirim! Data ujian di perangkat telah dihapus.');
  };

  const handleLogoutAfterSubmit = () => {
    setIsTakingTest(false);
    setTestStage('idle');
    setLoggedInUsername(null);
    setLoggedInParticipantReg(null);
    setActiveParticipantReg(null);
    setActiveTab('pengumuman');
  };

  // Leaderboard for Pengumuman
  const rankedResults = useMemo(() => {
    return participants
      .filter((p) => p.submitted && p.score !== null)
      .sort((a, b) => b.score - a.score);
  }, [participants]);

  // Daftar ID event yang sedang aktif (untuk menyaring tampilan Portal Informasi publik)
  const activeEventIds = useMemo(
    () => new Set(events.filter((ev) => ev.active).map((ev) => ev.id)),
    [events]
  );

  // Reset filter event di Portal Informasi jika event yang dipilih baru saja dinonaktifkan
  useEffect(() => {
    if (infoRankEventId !== 'all' && !activeEventIds.has(infoRankEventId)) {
      setInfoRankEventId('all');
    }
  }, [activeEventIds, infoRankEventId]);

  // Daftar terfilter + pagination untuk tabel-tabel utama
  const filteredAdminRegs = useMemo(() => {
    const q = adminRegSearch.trim().toLowerCase();
    return participants.filter((p) => {
      const matchText =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.regNumber.toLowerCase().includes(q) ||
        p.school.toLowerCase().includes(q) ||
        p.username.toLowerCase().includes(q);
      const matchStatus =
        adminRegStatus === 'all' ||
        (adminRegStatus === 'approved' && p.approved && p.active !== false) ||
        (adminRegStatus === 'pending' && !p.approved && p.active !== false) ||
        (adminRegStatus === 'inactive' && p.active === false);
      const matchEvent = adminRegEvent === 'all' || p.eventId === adminRegEvent;
      return matchText && matchStatus && matchEvent;
    });
  }, [participants, adminRegSearch, adminRegStatus, adminRegEvent]);

  const pagedAdminRegs = useMemo(() => {
    const start = (adminRegPage - 1) * PAGE_SIZE;
    return filteredAdminRegs.slice(start, start + PAGE_SIZE);
  }, [filteredAdminRegs, adminRegPage]);

  const filteredSchedules = useMemo(() => {
    const q = scheduleSearch.trim().toLowerCase();
    return participants.filter((p) => {
      if (p.eventId !== genConfig.eventId || !p.schedule) return false;
      return (
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.regNumber.toLowerCase().includes(q) ||
        (p.school || '').toLowerCase().includes(q)
      );
    });
  }, [participants, genConfig.eventId, scheduleSearch]);

  const pagedSchedules = useMemo(() => {
    const start = (schedulePage - 1) * PAGE_SIZE;
    return filteredSchedules.slice(start, start + PAGE_SIZE);
  }, [filteredSchedules, schedulePage]);

  const filteredInfoSchedules = useMemo(() => {
    const q = infoScheduleSearch.trim().toLowerCase();
    return participants.filter((p) => {
      if (!p.schedule || !activeEventIds.has(p.eventId)) return false;
      return !q || p.name.toLowerCase().includes(q) || (p.school || '').toLowerCase().includes(q);
    });
  }, [participants, infoScheduleSearch, activeEventIds]);

  const pagedInfoSchedules = useMemo(() => {
    const start = (infoSchedulePage - 1) * PAGE_SIZE;
    return filteredInfoSchedules.slice(start, start + PAGE_SIZE);
  }, [filteredInfoSchedules, infoSchedulePage]);

  const filteredInfoRanks = useMemo(() => {
    const q = infoRankSearch.trim().toLowerCase();
    return rankedResults.filter((p) => {
      if (!activeEventIds.has(p.eventId)) return false;
      const matchEvent = infoRankEventId === 'all' || p.eventId === infoRankEventId;
      const matchQuery =
        !q || p.name.toLowerCase().includes(q) || (p.school || '').toLowerCase().includes(q);
      return matchEvent && matchQuery;
    });
  }, [rankedResults, infoRankSearch, infoRankEventId, activeEventIds]);

  const pagedInfoRanks = useMemo(() => {
    const start = (infoRankPage - 1) * PAGE_SIZE;
    return filteredInfoRanks.slice(start, start + PAGE_SIZE);
  }, [filteredInfoRanks, infoRankPage]);

  // --- LAPORAN, CETAK PDF & EKSPOR CSV HASIL EVENT TEST ---
  const buildEventReport = (eventId, onlyActiveEvents = false) => {
    const targetEvent = eventId === 'all' ? null : events.find((ev) => ev.id === eventId) || null;
    const allInScope = participants.filter((p) => {
      if (onlyActiveEvents && !activeEventIds.has(p.eventId)) return false;
      return eventId === 'all' || p.eventId === eventId;
    });
    const rows = allInScope
      .filter((p) => p.submitted && p.score !== null)
      .sort((a, b) => b.score - a.score);
    const scores = rows.map((r) => Number(r.score) || 0);
    const avgScore =
      scores.length > 0 ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10 : 0;
    const maxScore = scores.length > 0 ? Math.max(...scores) : 0;
    const minScore = scores.length > 0 ? Math.min(...scores) : 0;

    return {
      mode: 'event',
      event: targetEvent,
      eventId,
      rows,
      stats: {
        totalRegistered: allInScope.length,
        totalSubmitted: rows.length,
        avgScore,
        maxScore,
        minScore,
      },
      printedAt: new Date().toLocaleString('id-ID', {
        dateStyle: 'long',
        timeStyle: 'short',
      }),
    };
  };

  const adminEventReport = useMemo(
    () => buildEventReport(adminReportEventId, false),
    [participants, events, adminReportEventId]
  );

  const handleOpenEventPrintPreview = (eventId, onlyActiveEvents = false) => {
    const report = buildEventReport(eventId, onlyActiveEvents);
    if (report.rows.length === 0) {
      notify('Belum ada hasil ujian yang selesai untuk dicetak pada event ini.');
      return;
    }
    setPrintReportData(report);
  };

  const handleOpenParticipantPrintPreview = (participant) => {
    if (!participant || !participant.submitted) return;
    const ev = events.find((e) => e.id === participant.eventId) || null;
    const eventRanked = participants
      .filter((p) => p.eventId === participant.eventId && p.submitted && p.score !== null)
      .sort((a, b) => b.score - a.score);
    const rankIdx = eventRanked.findIndex((p) => p.regNumber === participant.regNumber);

    setPrintReportData({
      mode: 'participant',
      event: ev,
      participant,
      rank: rankIdx >= 0 ? rankIdx + 1 : null,
      totalInEvent: eventRanked.length,
      printedAt: new Date().toLocaleString('id-ID', {
        dateStyle: 'long',
        timeStyle: 'short',
      }),
    });
  };

  const handleExportEventCSV = (eventId, onlyActiveEvents = false) => {
    const report = buildEventReport(eventId, onlyActiveEvents);
    if (report.rows.length === 0) {
      notify('Belum ada hasil ujian yang selesai untuk diunduh.');
      return;
    }
    const escapeCsv = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;
    const headers = [
      'Peringkat',
      'No. Registrasi',
      'Nama Peserta',
      'L/P',
      'Jenjang',
      'Asal Sekolah',
      'Event',
      'Tanggal Sesi',
      'Nilai',
    ];
    const lines = [
      headers.map(escapeCsv).join(','),
      ...report.rows.map((p, idx) => {
        const evName = events.find((e) => e.id === p.eventId)?.name || p.eventId;
        const schedText = p.schedule
          ? `${p.schedule.date} (Sesi ${p.schedule.session} • ${p.schedule.time})`
          : '-';
        return [
          idx + 1,
          p.regNumber,
          p.name,
          p.gender,
          p.grade,
          p.school,
          evName,
          schedText,
          p.score,
        ]
          .map(escapeCsv)
          .join(',');
      }),
    ];
    const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const safeFileName = (report.event?.name || 'Semua_Event').replace(/[^a-zA-Z0-9_-]+/g, '_');
    link.href = url;
    link.download = `Hasil_Event_${safeFileName}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    notify(`File CSV hasil "${report.event?.name || 'Semua Event'}" berhasil diunduh!`);
  };

  const PaginationBar = ({ page, totalItems, onPageChange }) => {
    const totalPages = Math.max(1, Math.ceil(totalItems / PAGE_SIZE));
    if (totalItems <= PAGE_SIZE) return null;
    return (
      <div className="flex items-center justify-between pt-2 text-xs text-slate-600">
        <span>
          Halaman {page} dari {totalPages} ({totalItems} data)
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => onPageChange(page - 1)}
            className="px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-40"
          >
            Prev
          </button>
          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => onPageChange(page + 1)}
            className="px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-40"
          >
            Next
          </button>
        </div>
      </div>
    );
  };

  // Helper: cek apakah pendaftaran untuk sebuah event masih dibuka berdasarkan batas tanggal pendaftaran
  const isRegistrationOpen = (ev) => {
    if (!ev) {
      return {
        open: false,
        label: 'Belum ada event test yang dipilih.',
        buttonLabel: 'Event Tidak Tersedia',
      };
    }
    if (!ev.active) {
      return {
        open: false,
        label: 'Event test ini sedang tidak aktif.',
        buttonLabel: 'Event Non-Aktif',
      };
    }
    const deadline = String(ev.registrationDeadline || '').trim();
    if (!deadline) {
      return {
        open: true,
        label: 'Pendaftaran dibuka (tanpa batas tanggal).',
        buttonLabel: 'Daftar Event',
      };
    }
    const now = new Date(nowTick);
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    if (todayStr > deadline) {
      return {
        open: false,
        label: `Batas pendaftaran telah berakhir pada ${deadline}. Event test tetap berlangsung bagi peserta yang sudah terdaftar.`,
        buttonLabel: 'Pendaftaran Ditutup',
      };
    }
    return {
      open: true,
      label: `Pendaftaran dibuka sampai tanggal ${deadline}.`,
      buttonLabel: 'Daftar Event',
    };
  };

  const hasOpenRegistrationEvent = events.some((ev) => isRegistrationOpen(ev).open);

  // Helper: cek apakah hari, tanggal, dan jam sesi peserta sesuai dengan waktu sekarang
  const checkScheduleStatus = (schedule) => {
    if (!schedule || !schedule.date || !schedule.time) {
      return {
        canStart: false,
        status: 'unscheduled',
        label: 'Jadwal sesi belum di-generate oleh Admin.',
        buttonLabel: 'Menunggu Jadwal Sesi',
      };
    }

    const now = new Date(nowTick);
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const scheduleDate = String(schedule.date).trim();

    if (todayStr < scheduleDate) {
      return {
        canStart: false,
        status: 'upcoming',
        label: `Ujian belum dimulai. Jadwal Anda pada tanggal ${scheduleDate} pukul ${schedule.time}.`,
        buttonLabel: 'Ujian Belum Dimulai',
      };
    }
    if (todayStr > scheduleDate) {
      return {
        canStart: false,
        status: 'ended',
        label: `Jadwal sesi Anda (${scheduleDate}, ${schedule.time}) telah berakhir.`,
        buttonLabel: 'Jadwal Sesi Telah Berakhir',
      };
    }

    // Parsing fleksibel untuk format waktu seperti "08:00 - 09:00", "08:00-09:00", atau "08.00 - 09.00"
    const timeParts = String(schedule.time)
      .split(/[-–—]/)
      .map((s) => s.trim().replace('.', ':'))
      .filter(Boolean);

    if (timeParts.length < 2) {
      return {
        canStart: false,
        status: 'invalid',
        label: `Format waktu sesi tidak valid (${schedule.time}). Hubungi Admin.`,
        buttonLabel: 'Jadwal Tidak Valid',
      };
    }

    const [startStr, endStr] = timeParts;
    const [sh, sm] = startStr.split(':').map(Number);
    const [eh, em] = endStr.split(':').map(Number);

    if ([sh, sm, eh, em].some((n) => Number.isNaN(n))) {
      return {
        canStart: false,
        status: 'invalid',
        label: `Format jam sesi tidak valid (${schedule.time}). Hubungi Admin.`,
        buttonLabel: 'Jadwal Tidak Valid',
      };
    }

    const currentMinutes = now.getHours() * 60 + now.getMinutes();
    const startMinutes = sh * 60 + sm;
    const endMinutes = eh * 60 + em;

    if (currentMinutes < startMinutes) {
      return {
        canStart: false,
        status: 'upcoming',
        label: `Hari sudah sesuai, silakan tunggu sesi dimulai pukul ${startStr}.`,
        buttonLabel: `Mulai Pukul ${startStr}`,
      };
    }
    if (currentMinutes > endMinutes) {
      return {
        canStart: false,
        status: 'ended',
        label: `Waktu sesi Anda (${schedule.time}) telah berakhir.`,
        buttonLabel: 'Waktu Sesi Berakhir',
      };
    }

    return {
      canStart: true,
      status: 'active',
      label: `Sesi aktif sekarang (${scheduleDate}, Sesi ${schedule.session || 1} • ${schedule.time}).`,
      buttonLabel: 'Mulai Ujian',
    };
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-950 via-indigo-950 to-slate-900 text-slate-100 flex flex-col font-sans">
      <style>{`
        @media print {
          .app-print-hide { display: none !important; }
          .print-modal-overlay {
            position: static !important;
            inset: auto !important;
            background: #ffffff !important;
            padding: 0 !important;
            display: block !important;
            overflow: visible !important;
          }
          .print-sheet-card {
            max-width: 100% !important;
            width: 100% !important;
            max-height: none !important;
            overflow: visible !important;
            box-shadow: none !important;
            border: none !important;
            border-radius: 0 !important;
          }
          body {
            background: #ffffff !important;
            color: #0f172a !important;
          }
        }
      `}</style>
      {/* Header Navigation */}
      <header className="app-print-hide sticky top-0 z-20 bg-slate-950/80 backdrop-blur-md border-b border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-500 to-cyan-400 flex items-center justify-center text-white shadow-lg shadow-indigo-500/30">
              <GraduationCap className="w-5 h-5" />
            </div>
            <div>
              <span className="font-bold text-lg tracking-tight text-white">TestQ</span>
              <span className="hidden sm:inline-block ml-2 text-xs font-medium px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-200 border border-indigo-400/20">
                {platformSubtitle}
              </span>
              <span
                title={fbStatus.error || fbStatus.label}
                className={`hidden md:inline-flex items-center gap-1.5 ml-2 text-[11px] font-medium px-2 py-0.5 rounded-full border ${
                  fbStatus.connected
                    ? 'bg-emerald-500/15 text-emerald-200 border-emerald-400/30'
                    : 'bg-amber-500/15 text-amber-200 border-amber-400/30'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    fbStatus.connected ? 'bg-emerald-400' : 'bg-amber-400'
                  }`}
                />
                {fbStatus.label}
              </span>
            </div>
          </div>

          {!loggedInUsername ? (
            <nav className="flex items-center gap-1.5 overflow-x-auto">
              {[
                { id: 'pengumuman', label: 'Informasi', icon: Megaphone },
                { id: 'daftar', label: 'Pendaftaran', icon: FileText },
                { id: 'peserta', label: 'Login Peserta', icon: Users },
                { id: 'mentor', label: 'Mentor', icon: BookOpenCheck },
                { id: 'admin', label: 'Admin', icon: ShieldCheck },
              ].map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    onClick={() => {
                      setActiveTab(tab.id);
                      setIsTakingTest(false);
                    }}
                    className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition ${
                      active
                        ? 'bg-gradient-to-r from-indigo-500 to-cyan-500 text-white shadow-md shadow-indigo-500/30'
                        : 'text-slate-300 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span className="hidden sm:inline">{tab.label}</span>
                  </button>
                );
              })}
            </nav>
          ) : (
            <div className="flex items-center gap-2 text-xs sm:text-sm text-indigo-100">
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-indigo-500/20 border border-indigo-400/30 font-medium">
                <Users className="w-3.5 h-3.5 text-cyan-300" />
                <span>{isTakingTest ? 'Mode Ujian Aktif' : 'Mode Peserta'}</span>
              </span>
            </div>
          )}
        </div>
      </header>

      {/* Toast Notification */}
      {toast && (
        <div className="app-print-hide fixed bottom-5 right-5 z-50 bg-indigo-600 text-white text-sm font-medium px-4 py-3 rounded-xl shadow-xl shadow-indigo-950/50 border border-indigo-400/30 flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-amber-300" />
          {toast}
        </div>
      )}

      <main className="app-print-hide flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-8 space-y-8 text-slate-900">
        {/* ================= ADMINISTRATOR ================= */}
        {activeTab === 'admin' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h1 className="text-2xl font-bold flex items-center gap-2 text-white">
                <ShieldCheck className="w-6 h-6 text-rose-400" />
                Panel Administrator
              </h1>
              {loggedInAdmin && (
                <div className="flex items-center gap-3 text-sm text-indigo-100">
                  <span>
                    Login sebagai: <strong>{loggedInAdmin.name}</strong>
                  </span>
                  <button
                    onClick={() => {
                      setLoggedInAdmin(null);
                      notify('Anda telah keluar dari Panel Admin.');
                    }}
                    className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-semibold border border-white/20 transition"
                  >
                    Keluar
                  </button>
                </div>
              )}
            </div>

            {!loggedInAdmin ? (
              <div className="max-w-md mx-auto">
                <section className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-600 flex items-center justify-center">
                      <ShieldCheck className="w-5 h-5" />
                    </div>
                    <div>
                      <h2 className="font-bold text-lg text-slate-900">Login Administrator</h2>
                      <p className="text-xs text-slate-500">
                        Masuk untuk mengelola akun, event test, validasi, dan jadwal.
                      </p>
                    </div>
                  </div>
                  <form onSubmit={handleAdminLogin} className="space-y-3 text-sm">
                    <input
                      required
                      placeholder="Username Admin"
                      value={adminLoginForm.username}
                      onChange={(e) =>
                        setAdminLoginForm({ ...adminLoginForm, username: e.target.value })
                      }
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    />
                    <input
                      required
                      type="password"
                      placeholder="Password"
                      value={adminLoginForm.password}
                      onChange={(e) =>
                        setAdminLoginForm({ ...adminLoginForm, password: e.target.value })
                      }
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    />
                    <button className="w-full bg-rose-600 hover:bg-rose-700 text-white py-2.5 rounded-lg font-semibold transition">
                      Masuk sebagai Admin
                    </button>
                  </form>
                  <p className="text-[11px] text-slate-500 text-center">
                    Akun default demo: <span className="font-mono">admin</span> /{' '}
                    <span className="font-mono">123</span>
                  </p>
                </section>
              </div>
            ) : (
              <>
            {/* Pengaturan Teks Brand / Nama Platform */}
            <section className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">
              <form
                onSubmit={handleSavePlatformSubtitle}
                className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 text-sm"
              >
                <div className="flex-1">
                  <label className="block font-bold text-slate-900 mb-1">
                    Nama / Label Platform (di samping logo TestQ)
                  </label>
                  <input
                    required
                    placeholder="Contoh: EduSpark Platform / CBT Sekolahku"
                    value={subtitleInput}
                    onChange={(e) => setSubtitleInput(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <button
                  type="submit"
                  className="bg-indigo-600 hover:bg-indigo-700 text-white px-5 py-2 rounded-lg font-semibold whitespace-nowrap transition"
                >
                  Simpan Nama Platform
                </button>
                <button
                  type="button"
                  onClick={handleSeedFirestore}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded-lg font-semibold whitespace-nowrap transition"
                >
                  Isi Data Demo ke Firestore
                </button>
              </form>
            </section>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* 1. Akun Pengguna */}
              <section className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4">
                <h2 className="font-bold text-lg">1. Akun Pengguna (Admin / Mentor)</h2>
                <form onSubmit={handleAddUser} className="grid grid-cols-2 gap-3 text-sm">
                  <input
                    required
                    placeholder="Nama Lengkap"
                    value={userForm.name}
                    onChange={(e) => setUserForm({ ...userForm, name: e.target.value })}
                    className="col-span-2 px-3 py-2 border border-slate-300 rounded-lg"
                  />
                  <select
                    value={userForm.gender}
                    onChange={(e) => setUserForm({ ...userForm, gender: e.target.value })}
                    className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="L">Laki-laki (L)</option>
                    <option value="P">Perempuan (P)</option>
                  </select>
                  <select
                    value={userForm.role}
                    onChange={(e) => setUserForm({ ...userForm, role: e.target.value })}
                    className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="mentor">Mentor</option>
                    <option value="admin">Admin</option>
                  </select>
                  <input
                    required
                    placeholder="Username"
                    value={userForm.username}
                    onChange={(e) => setUserForm({ ...userForm, username: e.target.value })}
                    className="px-3 py-2 border border-slate-300 rounded-lg"
                  />
                  <input
                    required
                    type="password"
                    placeholder="Password"
                    value={userForm.password}
                    onChange={(e) => setUserForm({ ...userForm, password: e.target.value })}
                    className="px-3 py-2 border border-slate-300 rounded-lg"
                  />
                  <button className="col-span-2 bg-rose-600 text-white py-2 rounded-lg font-semibold hover:bg-rose-700 inline-flex items-center justify-center gap-1.5">
                    <Plus className="w-4 h-4" /> Tambah Akun (ID Otomatis)
                  </button>
                </form>
                <div className="max-h-48 overflow-y-auto divide-y divide-slate-100 text-sm">
                  {users.map((u) => (
                    <div key={u.id} className="py-2 flex justify-between items-center gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className={`font-semibold ${u.active === false ? 'line-through text-slate-400' : ''}`}>
                            {u.name}
                          </span>
                          <span className="text-xs text-slate-500">({u.id})</span>
                          {u.isDefault && (
                            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">
                              Default
                            </span>
                          )}
                          {u.active === false && (
                            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-rose-100 text-rose-700">
                              Non-Aktif
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="text-xs font-semibold uppercase px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                          {u.role}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleToggleUserActive(u.id)}
                          className={`text-[11px] font-semibold px-2.5 py-1 rounded-lg transition ${
                            u.active === false
                              ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                              : 'bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200'
                          }`}
                        >
                          {u.active === false ? 'Aktifkan' : 'Nonaktifkan'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              {/* 2. Event Test */}
              <section className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4">
                <h2 className="font-bold text-lg">2. Kelola Event Test</h2>
                <form onSubmit={handleAddEvent} className="grid grid-cols-2 gap-3 text-sm">
                  <input
                    required
                    placeholder="Nama Event Test"
                    value={eventForm.name}
                    onChange={(e) => setEventForm({ ...eventForm, name: e.target.value })}
                    className="col-span-2 px-3 py-2 border border-slate-300 rounded-lg"
                  />
                  <input
                    type="number"
                    min="10"
                    placeholder="Durasi (menit)"
                    value={eventForm.duration}
                    onChange={(e) => setEventForm({ ...eventForm, duration: e.target.value })}
                    className="px-3 py-2 border border-slate-300 rounded-lg"
                  />
                  <select
                    value={eventForm.active ? 'active' : 'inactive'}
                    onChange={(e) => setEventForm({ ...eventForm, active: e.target.value === 'active' })}
                    className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="active">Active</option>
                    <option value="inactive">Non-Active</option>
                  </select>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                      Tanggal Mulai Event
                    </label>
                    <input
                      type="date"
                      title="Tanggal Mulai"
                      value={eventForm.date}
                      onChange={(e) => setEventForm({ ...eventForm, date: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                      Tanggal Selesai Event
                    </label>
                    <input
                      type="date"
                      title="Tanggal Selesai"
                      value={eventForm.endDate}
                      onChange={(e) => setEventForm({ ...eventForm, endDate: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                      Batas Tanggal Pendaftaran
                    </label>
                    <input
                      type="date"
                      title="Batas Tanggal Pendaftaran (kosongkan jika tanpa batas)"
                      value={eventForm.registrationDeadline}
                      onChange={(e) =>
                        setEventForm({ ...eventForm, registrationDeadline: e.target.value })
                      }
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                      Jam Mulai Event
                    </label>
                    <input
                      type="time"
                      value={eventForm.time}
                      onChange={(e) => setEventForm({ ...eventForm, time: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    />
                  </div>
                  <textarea
                    rows={2}
                    placeholder="Deskripsi teks tentang event yang akan dilaksanakan..."
                    value={eventForm.description}
                    onChange={(e) => setEventForm({ ...eventForm, description: e.target.value })}
                    className="col-span-2 px-3 py-2 border border-slate-300 rounded-lg"
                  />
                  <input
                    placeholder="URL Gambar Infografis (opsional)"
                    value={eventForm.infographicUrl}
                    onChange={(e) => setEventForm({ ...eventForm, infographicUrl: e.target.value })}
                    className="col-span-2 px-3 py-2 border border-slate-300 rounded-lg"
                  />
                  <div className="col-span-2">
                    <label className="block text-xs text-slate-500 mb-1">Atau unggah file gambar infografis:</label>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleInfographicUpload}
                      className="w-full text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-indigo-50 file:text-indigo-700 file:font-semibold hover:file:bg-indigo-100"
                    />
                  </div>
                  <div className="col-span-2 flex gap-2">
                    <button
                      type="submit"
                      className={`flex-1 text-white py-2 rounded-lg font-semibold inline-flex items-center justify-center gap-1.5 ${
                        editingEventId
                          ? 'bg-emerald-600 hover:bg-emerald-700'
                          : 'bg-indigo-600 hover:bg-indigo-700'
                      }`}
                    >
                      {editingEventId ? (
                        <>
                          <Check className="w-4 h-4" /> Simpan Perubahan Event
                        </>
                      ) : (
                        <>
                          <Plus className="w-4 h-4" /> Buat Event (ID Otomatis)
                        </>
                      )}
                    </button>
                    {editingEventId && (
                      <button
                        type="button"
                        onClick={handleCancelEditEvent}
                        className="px-4 py-2 rounded-lg border border-slate-300 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold"
                      >
                        Batal
                      </button>
                    )}
                  </div>
                </form>
                <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 text-sm">
                  {events.map((ev) => {
                    const regStatus = isRegistrationOpen(ev);
                    return (
                    <div key={ev.id} className="py-2.5 flex justify-between items-center gap-2">
                      <div className="min-w-0">
                        <p className={`font-semibold truncate ${!ev.active ? 'text-slate-400' : ''}`}>
                          {ev.name}
                        </p>
                        <p className="text-xs text-slate-500">
                          {ev.id} • {ev.date} s/d {ev.endDate || ev.date} • {ev.time} ({ev.duration} mnt)
                        </p>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          Batas Daftar:{' '}
                          <span className="font-medium text-slate-700">
                            {ev.registrationDeadline || 'Tanpa batas'}
                          </span>
                          {ev.active && !regStatus.open && (
                            <span className="ml-1.5 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-semibold">
                              Pendaftaran Ditutup
                            </span>
                          )}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span
                          className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                            ev.active ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-600'
                          }`}
                        >
                          {ev.active ? 'Active' : 'Non-Active'}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleEditEvent(ev)}
                          className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 transition"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleEventActive(ev.id)}
                          className={`text-[11px] font-semibold px-2.5 py-1 rounded-lg transition ${
                            ev.active
                              ? 'bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200'
                              : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                          }`}
                        >
                          {ev.active ? 'Nonaktifkan' : 'Aktifkan'}
                        </button>
                      </div>
                    </div>
                    );
                  })}
                </div>
              </section>
            </div>

            {/* 3. Validation User */}
            <section className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h2 className="font-bold text-lg">3. Kelola &amp; Validasi Akun Peserta</h2>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <input
                    type="text"
                    placeholder="Cari nama, no. reg, sekolah..."
                    value={adminRegSearch}
                    onChange={(e) => setAdminRegSearch(e.target.value)}
                    className="px-3 py-1.5 border border-slate-300 rounded-lg w-full sm:w-52"
                  />
                  <select
                    value={adminRegStatus}
                    onChange={(e) => setAdminRegStatus(e.target.value)}
                    className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="all">Semua Status</option>
                    <option value="approved">Approved</option>
                    <option value="pending">Pending</option>
                    <option value="inactive">Non-Aktif</option>
                  </select>
                  <select
                    value={adminRegEvent}
                    onChange={(e) => setAdminRegEvent(e.target.value)}
                    className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="all">Semua Event</option>
                    {events.map((ev) => (
                      <option key={ev.id} value={ev.id}>
                        {ev.id}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 text-slate-600">
                    <tr>
                      <th className="p-3 rounded-l-lg">No. Reg</th>
                      <th className="p-3">Nama (L/P)</th>
                      <th className="p-3">Username</th>
                      <th className="p-3">Password</th>
                      <th className="p-3">Asal Sekolah</th>
                      <th className="p-3">Event</th>
                      <th className="p-3">Status Akun</th>
                      <th className="p-3">Status Ujian</th>
                      <th className="p-3 rounded-r-lg text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {pagedAdminRegs.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="p-4 text-center text-xs text-slate-500">
                          Tidak ada data peserta yang sesuai dengan filter.
                        </td>
                      </tr>
                    ) : (
                      pagedAdminRegs.map((p) => {
                        const isInactive = p.active === false;
                        return (
                          <tr key={p.regNumber} className={isInactive ? 'bg-slate-50/70' : ''}>
                            <td className="p-3 font-mono text-xs font-semibold">{p.regNumber}</td>
                            <td className="p-3">
                              <span
                                className={`font-medium ${
                                  isInactive ? 'line-through text-slate-400' : 'text-slate-900'
                                }`}
                              >
                                {p.name}
                              </span>{' '}
                              <span className="text-xs text-slate-500">({p.gender})</span>
                              <p className="text-[11px] text-slate-500">{p.grade}</p>
                            </td>
                            <td className="p-3 font-mono text-xs text-slate-700">{p.username}</td>
                            <td className="p-3 font-mono text-xs text-slate-500">{p.password}</td>
                            <td className="p-3 text-xs text-slate-700">{p.school}</td>
                            <td className="p-3 text-xs font-medium text-slate-700">{p.eventId}</td>
                            <td className="p-3">
                              {isInactive ? (
                                <span className="inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full bg-rose-100 text-rose-700">
                                  <XCircle className="w-3.5 h-3.5" /> Non-Aktif
                                </span>
                              ) : p.approved ? (
                                <span className="inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700">
                                  <CheckCircle2 className="w-3.5 h-3.5" /> Approved
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                                  Pending
                                </span>
                              )}
                            </td>
                            <td className="p-3">
                              {p.submitted ? (
                                <span className="inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-700">
                                  Selesai ({p.score})
                                </span>
                              ) : (
                                <span className="text-xs text-slate-500">Belum</span>
                              )}
                            </td>
                            <td className="p-3 text-right">
                              <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  disabled={isInactive}
                                  onClick={() => handleToggleApprove(p.regNumber)}
                                  className={`text-[11px] font-semibold px-2.5 py-1 rounded-lg transition ${
                                    isInactive
                                      ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                                      : p.approved
                                      ? 'bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200'
                                      : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                                  }`}
                                >
                                  {p.approved ? 'Batalkan' : 'Approve'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleOpenEditParticipant(p)}
                                  className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 transition"
                                >
                                  <Pencil className="w-3 h-3" /> Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleToggleParticipantActive(p.regNumber)}
                                  className={`text-[11px] font-semibold px-2.5 py-1 rounded-lg transition ${
                                    isInactive
                                      ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                                      : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300'
                                  }`}
                                >
                                  {isInactive ? 'Aktifkan' : 'Nonaktifkan'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeletingParticipant(p)}
                                  className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 transition"
                                >
                                  <Trash2 className="w-3 h-3" /> Hapus
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
              <PaginationBar
                page={adminRegPage}
                totalItems={filteredAdminRegs.length}
                onPageChange={setAdminRegPage}
              />
            </section>

            {/* 4. Generate Jadwal & Sesi */}
            <section className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4">
              <h2 className="font-bold text-lg flex items-center gap-2">
                <Calendar className="w-5 h-5 text-indigo-600" />
                4. Generate Jadwal &amp; Sesi
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-sm">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Pilih Event Test
                  </label>
                  <select
                    value={genConfig.eventId}
                    onChange={(e) => setGenConfig({ ...genConfig, eventId: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    {events.map((ev) => (
                      <option key={ev.id} value={ev.id}>
                        {ev.name} ({ev.id})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Jumlah Sesi per Hari
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="10"
                    value={genConfig.sessionsPerDay}
                    onChange={(e) => handleSessionsPerDayChange(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Jumlah Hari Pelaksanaan
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="14"
                    value={genConfig.totalDays}
                    onChange={(e) =>
                      setGenConfig({ ...genConfig, totalDays: Math.max(1, Number(e.target.value) || 1) })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              {/* Pengaturan Waktu Tiap Sesi */}
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2">
                <p className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-indigo-600" />
                  Atur Waktu Mulai &amp; Selesai per Sesi:
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
                  {genConfig.sessionTimes.map((st, idx) => (
                    <div
                      key={idx}
                      className="flex items-center gap-2 bg-white border border-slate-200 rounded-lg px-2.5 py-2"
                    >
                      <span className="font-bold text-indigo-700 whitespace-nowrap">
                        Sesi {idx + 1}
                      </span>
                      <input
                        type="time"
                        value={st.start}
                        onChange={(e) => handleSessionTimeChange(idx, 'start', e.target.value)}
                        className="px-2 py-1 border border-slate-300 rounded flex-1"
                      />
                      <span>-</span>
                      <input
                        type="time"
                        value={st.end}
                        onChange={(e) => handleSessionTimeChange(idx, 'end', e.target.value)}
                        className="px-2 py-1 border border-slate-300 rounded flex-1"
                      />
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-slate-500">
                  Peserta yang sudah <strong>Selesai Ujian</strong> atau berstatus{' '}
                  <strong>Non-Aktif</strong> otomatis dilewati saat generate ulang.
                </p>
                <button
                  type="button"
                  onClick={handleGenerateSchedule}
                  className="bg-indigo-600 hover:bg-indigo-700 text-white px-5 py-2 rounded-lg text-sm font-semibold transition"
                >
                  Generate Jadwal Peserta
                </button>
              </div>

              {/* Tabel Hasil Generate Jadwal */}
              <div className="pt-2 border-t border-slate-100 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <h3 className="font-semibold text-sm text-slate-800">
                    Hasil Generate Jadwal &amp; Sesi ({filteredSchedules.length} peserta)
                  </h3>
                  <input
                    type="text"
                    placeholder="Cari nama, no. reg, sekolah..."
                    value={scheduleSearch}
                    onChange={(e) => setScheduleSearch(e.target.value)}
                    className="px-3 py-1.5 border border-slate-300 rounded-lg text-xs w-full sm:w-56"
                  />
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead className="bg-slate-50 text-slate-600">
                      <tr>
                        <th className="p-2.5 rounded-l-lg">No. Reg</th>
                        <th className="p-2.5">Nama Peserta</th>
                        <th className="p-2.5">Tanggal</th>
                        <th className="p-2.5">Sesi</th>
                        <th className="p-2.5">Waktu</th>
                        <th className="p-2.5 rounded-r-lg text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {pagedSchedules.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="p-4 text-center text-xs text-slate-500">
                            Belum ada jadwal sesi yang di-generate untuk event ini.
                          </td>
                        </tr>
                      ) : (
                        pagedSchedules.map((p) => {
                          const isEditing = editingScheduleReg === p.regNumber;
                          return (
                            <tr key={p.regNumber}>
                              <td className="p-2.5 font-mono text-xs">{p.regNumber}</td>
                              <td className="p-2.5">
                                <span className="font-medium">{p.name}</span>
                                {p.submitted && (
                                  <span className="ml-2 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700">
                                    Selesai
                                  </span>
                                )}
                              </td>
                              <td className="p-2.5 text-xs">
                                {isEditing ? (
                                  <input
                                    type="date"
                                    value={editScheduleForm.date}
                                    onChange={(e) =>
                                      setEditScheduleForm({ ...editScheduleForm, date: e.target.value })
                                    }
                                    className="px-2 py-1 border border-slate-300 rounded"
                                  />
                                ) : (
                                  p.schedule.date
                                )}
                              </td>
                              <td className="p-2.5 text-xs">
                                {isEditing ? (
                                  <input
                                    type="number"
                                    min="1"
                                    value={editScheduleForm.session}
                                    onChange={(e) =>
                                      setEditScheduleForm({
                                        ...editScheduleForm,
                                        session: e.target.value,
                                      })
                                    }
                                    className="w-16 px-2 py-1 border border-slate-300 rounded"
                                  />
                                ) : (
                                  `Sesi ${p.schedule.session}`
                                )}
                              </td>
                              <td className="p-2.5 text-xs">
                                {isEditing ? (
                                  <input
                                    value={editScheduleForm.time}
                                    onChange={(e) =>
                                      setEditScheduleForm({ ...editScheduleForm, time: e.target.value })
                                    }
                                    className="w-32 px-2 py-1 border border-slate-300 rounded"
                                  />
                                ) : (
                                  p.schedule.time
                                )}
                              </td>
                              <td className="p-2.5 text-right">
                                {p.submitted ? (
                                  <span className="text-[11px] font-semibold text-slate-400">
                                    Terkunci (Selesai)
                                  </span>
                                ) : isEditing ? (
                                  <div className="inline-flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => handleSaveScheduleEdit(p.regNumber)}
                                      className="text-xs font-semibold px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white"
                                    >
                                      Simpan
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setEditingScheduleReg(null)}
                                      className="text-xs font-semibold px-2.5 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700"
                                    >
                                      Batal
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => startEditSchedule(p)}
                                    className="text-xs font-semibold px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200"
                                  >
                                    Edit
                                  </button>
                                )}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
                <PaginationBar
                  page={schedulePage}
                  totalItems={filteredSchedules.length}
                  onPageChange={setSchedulePage}
                />
              </div>
            </section>

            {/* 5. Laporan & Cetak Hasil Event Test */}
            <section className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h2 className="font-bold text-lg flex items-center gap-2">
                  <Trophy className="w-5 h-5 text-amber-500" />
                  5. Laporan &amp; Cetak Hasil Event Test
                </h2>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={adminReportEventId}
                    onChange={(e) => setAdminReportEventId(e.target.value)}
                    className="px-3 py-1.5 border border-slate-300 rounded-lg bg-white text-xs"
                  >
                    <option value="all">Semua Event (Termasuk Arsip)</option>
                    {events.map((ev) => (
                      <option key={ev.id} value={ev.id}>
                        {ev.name} ({ev.active ? 'Aktif' : 'Non-Aktif'})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => handleOpenEventPrintPreview(adminReportEventId, false)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition"
                  >
                    <Printer className="w-3.5 h-3.5" /> Cetak / Simpan PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExportEventCSV(adminReportEventId, false)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition"
                  >
                    <Download className="w-3.5 h-3.5" /> Unduh CSV
                  </button>
                </div>
              </div>

              {/* Ringkasan Statistik Nilai */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <p className="text-[11px] font-semibold text-slate-500 uppercase">Peserta Selesai</p>
                  <p className="text-lg font-extrabold text-slate-900">
                    {adminEventReport.stats.totalSubmitted} / {adminEventReport.stats.totalRegistered}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <p className="text-[11px] font-semibold text-slate-500 uppercase">Rata-rata</p>
                  <p className="text-lg font-extrabold text-indigo-700">
                    {adminEventReport.stats.avgScore}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <p className="text-[11px] font-semibold text-slate-500 uppercase">Tertinggi</p>
                  <p className="text-lg font-extrabold text-emerald-700">
                    {adminEventReport.stats.maxScore}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <p className="text-[11px] font-semibold text-slate-500 uppercase">Terendah</p>
                  <p className="text-lg font-extrabold text-rose-700">
                    {adminEventReport.stats.minScore}
                  </p>
                </div>
              </div>

              {/* Pratinjau Tabel Hasil */}
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 text-slate-600">
                    <tr>
                      <th className="p-2.5 rounded-l-lg">Peringkat</th>
                      <th className="p-2.5">No. Reg</th>
                      <th className="p-2.5">Nama Peserta</th>
                      <th className="p-2.5">Asal Sekolah</th>
                      <th className="p-2.5">Event</th>
                      <th className="p-2.5 rounded-r-lg text-right">Nilai</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {adminEventReport.rows.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="p-4 text-center text-xs text-slate-500">
                          Belum ada peserta yang menyelesaikan ujian pada pilihan event ini.
                        </td>
                      </tr>
                    ) : (
                      adminEventReport.rows.map((p, idx) => (
                        <tr key={p.regNumber}>
                          <td className="p-2.5 font-bold text-indigo-600">#{idx + 1}</td>
                          <td className="p-2.5 font-mono text-xs">{p.regNumber}</td>
                          <td className="p-2.5 font-medium">{p.name}</td>
                          <td className="p-2.5 text-xs text-slate-600">{p.school}</td>
                          <td className="p-2.5 text-xs text-slate-600">
                            {events.find((e) => e.id === p.eventId)?.name || p.eventId}
                          </td>
                          <td className="p-2.5 text-right font-bold">{p.score}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
              </>
            )}
          </div>
        )}

        {/* ================= MENTOR ================= */}
        {activeTab === 'mentor' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h1 className="text-2xl font-bold flex items-center gap-2 text-white">
                <BookOpenCheck className="w-6 h-6 text-emerald-400" />
                Panel Mentor
              </h1>
              {loggedInMentor && (
                <div className="flex items-center gap-3 text-sm text-indigo-100">
                  <span>
                    Login sebagai: <strong>{loggedInMentor.name}</strong>
                  </span>
                  <button
                    onClick={() => {
                      setLoggedInMentor(null);
                      notify('Anda telah keluar dari Panel Mentor.');
                    }}
                    className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-semibold border border-white/20 transition"
                  >
                    Keluar
                  </button>
                </div>
              )}
            </div>

            {!loggedInMentor ? (
              <div className="max-w-md mx-auto">
                <section className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-600 flex items-center justify-center">
                      <BookOpenCheck className="w-5 h-5" />
                    </div>
                    <div>
                      <h2 className="font-bold text-lg text-slate-900">Login Mentor</h2>
                      <p className="text-xs text-slate-500">
                        Masuk untuk menginput bank soal dan mengatur paket event test.
                      </p>
                    </div>
                  </div>
                  <form onSubmit={handleMentorLogin} className="space-y-3 text-sm">
                    <input
                      required
                      placeholder="Username Mentor"
                      value={mentorLoginForm.username}
                      onChange={(e) =>
                        setMentorLoginForm({ ...mentorLoginForm, username: e.target.value })
                      }
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    />
                    <input
                      required
                      type="password"
                      placeholder="Password"
                      value={mentorLoginForm.password}
                      onChange={(e) =>
                        setMentorLoginForm({ ...mentorLoginForm, password: e.target.value })
                      }
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    />
                    <button className="w-full bg-emerald-600 hover:bg-emerald-700 text-white py-2.5 rounded-lg font-semibold transition">
                      Masuk sebagai Mentor
                    </button>
                  </form>
                  <p className="text-[11px] text-slate-500 text-center">
                    Akun default demo: <span className="font-mono">mentor</span> /{' '}
                    <span className="font-mono">123</span>
                  </p>
                </section>
              </div>
            ) : (
            <div className="space-y-6">
              {/* 1. Input Soal & Live Preview (Side-by-Side) */}
              <section className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4">
                <h2 className="font-bold text-lg">1. Input Bank Soal</h2>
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
                  <input
                    placeholder="Judul Stimulus"
                    value={qForm.stimulusTitle}
                    onChange={(e) => setQForm({ ...qForm, stimulusTitle: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                  <textarea
                    required
                    rows={3}
                    placeholder="Isi Stimulus / Pertanyaan (mendukung rumus LaTeX, mis. $\frac{a}{b}$)"
                    value={qForm.stimulus}
                    onChange={(e) => setQForm({ ...qForm, stimulus: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />

                  {/* Tombol & Kamus LaTeX untuk Mentor */}
                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={() => setShowLatexDict((prev) => !prev)}
                      className="text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 px-3 py-1.5 rounded-lg transition"
                    >
                      {showLatexDict ? 'Tutup Kamus LaTeX' : 'Buka Kamus LaTeX (Bantuan Rumus)'}
                    </button>

                    {showLatexDict && (
                      <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                        <p className="text-[11px] text-slate-600">
                          Klik tombol rumus di bawah untuk menyisipkannya ke kolom pertanyaan:
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {LATEX_SNIPPETS.map((item) => (
                            <button
                              key={item.label}
                              type="button"
                              onClick={() => insertLatexSnippet(item.code)}
                              title={`Sisipkan ${item.code}`}
                              className="text-[11px] px-2.5 py-1 rounded-md bg-white border border-slate-300 hover:border-indigo-500 hover:bg-indigo-50 text-slate-700 font-medium transition"
                            >
                              {item.label}{' '}
                              <span className="font-mono text-[10px] text-indigo-600 ml-1">
                                {item.code}
                              </span>
                            </button>
                          ))}
                        </div>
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
                            onChange={(e) =>
                              setQForm({
                                ...qForm,
                                categoryLabels: [e.target.value, qForm.categoryLabels?.[1] ?? 'Salah'],
                              })
                            }
                            className="px-3 py-1.5 border border-slate-300 rounded-lg bg-white text-xs"
                          />
                          <input
                            placeholder="Kategori 2 (mis. Salah / Tidak Sesuai)"
                            value={qForm.categoryLabels?.[1] ?? 'Salah'}
                            onChange={(e) =>
                              setQForm({
                                ...qForm,
                                categoryLabels: [qForm.categoryLabels?.[0] ?? 'Benar', e.target.value],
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
                                  placeholder={`Tulis pernyataan ke-${idx + 1}...`}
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
                                      const nextKeys = qForm.correctAnswers.filter((_, i) => i !== idx);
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
                                  {qForm.categoryLabels?.[0] || 'Benar'}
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
                                  {qForm.categoryLabels?.[1] || 'Salah'}
                                </label>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <p className="font-medium text-xs text-slate-600">
                        Opsi Jawaban (centang kunci jawaban):
                      </p>
                      {qForm.options.map((opt, idx) => (
                        <div key={idx} className="flex items-center gap-2">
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
                          <input
                            value={opt}
                            placeholder={`Opsi ${idx + 1}`}
                            onChange={(e) => {
                              const nextOpts = [...qForm.options];
                              nextOpts[idx] = e.target.value;
                              setQForm({ ...qForm, options: nextOpts });
                            }}
                            className="flex-1 px-3 py-1.5 border border-slate-300 rounded-lg"
                          />
                        </div>
                      ))}
                    </div>
                  )}
                  <button className="w-full bg-emerald-600 hover:bg-emerald-700 text-white py-2.5 rounded-lg font-semibold">
                    Simpan Soal ke Bank Soal
                  </button>
                </form>

                {/* Live Preview Soal (Sebelah Kanan) */}
                <div className="p-4 rounded-xl bg-slate-50 border border-dashed border-slate-300 space-y-3 lg:sticky lg:top-24">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-700 uppercase tracking-wide">
                      Preview Soal
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-semibold">
                      {qForm.type === 'BS' ? 'Kategori ANBK/TKA' : qForm.type} • {qForm.subject || 'Mata Pelajaran'}
                    </span>
                  </div>

                  {qForm.stimulusTitle && (
                    <p className="font-bold text-sm text-slate-900">{qForm.stimulusTitle}</p>
                  )}

                  <p className="text-sm text-slate-800 whitespace-pre-wrap">
                    {qForm.stimulus || 'Teks pertanyaan akan tampil di sini saat Anda mengetik...'}
                  </p>

                  {qForm.imageUrl && (
                    <img
                      src={qForm.imageUrl}
                      alt={qForm.stimulusTitle || 'Preview gambar soal'}
                      loading="lazy"
                      decoding="async"
                      className="max-h-48 rounded-lg border border-slate-200 bg-white"
                    />
                  )}

                  {qForm.type === 'BS' ? (
                    <div className="overflow-x-auto pt-1">
                      <table className="w-full text-xs text-left border border-slate-200 rounded-lg overflow-hidden bg-white">
                        <thead className="bg-slate-100 text-slate-700">
                          <tr>
                            <th className="p-2.5 border-b border-slate-200">Pernyataan</th>
                            <th className="p-2.5 border-b border-l border-slate-200 text-center w-20">
                              {qForm.categoryLabels?.[0] || 'Benar'}
                            </th>
                            <th className="p-2.5 border-b border-l border-slate-200 text-center w-20">
                              {qForm.categoryLabels?.[1] || 'Salah'}
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {qForm.options.map((stmt, idx) => {
                            const keyVal = qForm.correctAnswers[idx] ?? 0;
                            return (
                              <tr key={idx}>
                                <td className="p-2.5 text-slate-800">
                                  {stmt || `Pernyataan ke-${idx + 1}...`}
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
                            className={`px-3 py-2 rounded-lg border text-sm flex items-center justify-between ${
                              isCorrect
                                ? 'border-emerald-500 bg-emerald-50 text-emerald-900 font-medium'
                                : 'border-slate-200 bg-white text-slate-700'
                            }`}
                          >
                            <span>
                              {String.fromCharCode(65 + idx)}. {opt || `Opsi ${idx + 1}`}
                            </span>
                            {isCorrect && (
                              <span className="text-[11px] font-bold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full">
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
                <h2 className="font-bold text-lg flex items-center gap-2">
                  <Settings className="w-5 h-5 text-slate-600" />
                  2. Kelola Test
                </h2>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Pilih Test</label>
                  <select
                    value={manageEventId}
                    onChange={(e) => setManageEventId(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-sm"
                  >
                    {events.map((ev) => (
                      <option key={ev.id} value={ev.id}>
                        {ev.name} ({ev.id})
                      </option>
                    ))}
                  </select>
                </div>

                {managedEvent && (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm bg-slate-50 p-3 rounded-xl">
                      <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200">
                        <div>
                          <label className="block font-medium text-slate-700">
                            Jumlah Soal yang Diambil per Peserta
                          </label>
                          <p className="text-xs text-slate-500">
                            Contoh: isi 30 dari 40 soal terpilih agar setiap peserta mendapat paket acak berbeda.
                          </p>
                        </div>
                        <input
                          type="number"
                          min="1"
                          max={Math.max(1, managedEvent.settings.selectedQuestionIds.length)}
                          value={managedEvent.settings.questionCount}
                          onChange={(e) =>
                            updateEventSettings({
                              questionCount: Math.max(1, Number(e.target.value) || 1),
                            })
                          }
                          className="w-24 px-3 py-1.5 border border-slate-300 rounded-lg bg-white text-sm font-semibold"
                        />
                      </div>
                      <label className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={managedEvent.settings.shuffleQuestions}
                          onChange={(e) => updateEventSettings({ shuffleQuestions: e.target.checked })}
                        />
                        Acak Soal
                      </label>
                      <label className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={managedEvent.settings.shuffleOptions}
                          onChange={(e) => updateEventSettings({ shuffleOptions: e.target.checked })}
                        />
                        Acak Jawaban
                      </label>
                      <label className="flex items-center gap-2 sm:col-span-2">
                        <input
                          type="checkbox"
                          checked={managedEvent.settings.showScore}
                          onChange={(e) => updateEventSettings({ showScore: e.target.checked })}
                        />
                        Tampilkan Nilai Setelah Selesai
                      </label>
                    </div>

                    <div className="space-y-2">
                      <p className="text-xs font-semibold text-slate-600">
                        Pilih Soal ({managedEvent.settings.selectedQuestionIds.length} terpilih):
                      </p>
                      <div className="max-h-72 overflow-y-auto space-y-2">
                        {questions.map((q) => {
                          const checked = managedEvent.settings.selectedQuestionIds.includes(q.id);
                          return (
                            <label
                              key={q.id}
                              className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer text-sm ${
                                checked ? 'border-emerald-500 bg-emerald-50' : 'border-slate-200'
                              }`}
                            >
                              <input
                                type="checkbox"
                                className="mt-1"
                                checked={checked}
                                onChange={() => toggleQuestionInEvent(q.id)}
                              />
                              <div>
                                <p className="font-semibold">
                                  {q.id} • {q.stimulusTitle || q.topic}{' '}
                                  <span className="text-xs font-normal px-1.5 py-0.5 bg-white rounded border">
                                    {q.type}
                                  </span>
                                </p>
                                <p className="text-xs text-slate-600 line-clamp-2">{q.stimulus}</p>
                              </div>
                            </label>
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

        {/* ================= PENDAFTARAN PESERTA ================= */}
        {activeTab === 'daftar' && (() => {
          const activeEvents = events.filter((ev) => ev.active);
          const selectedEvent =
            activeEvents.find((ev) => ev.id === regForm.eventId) || activeEvents[0] || null;
          const selectedRegStatus = isRegistrationOpen(selectedEvent);
          return (
          <div className="space-y-6 max-w-2xl mx-auto">
            <h1 className="text-2xl font-bold flex items-center gap-2 text-white">
              <FileText className="w-6 h-6 text-cyan-400" />
              Portal Pendaftaran Peserta
            </h1>
            <section className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
              <p className="text-sm text-slate-600">
                Silakan pilih event test dan lengkapi biodata Anda. Nomor pendaftar akan dibuat otomatis oleh sistem.
              </p>
              <form onSubmit={handleRegisterParticipant} className="grid grid-cols-2 gap-3 text-sm">
                <div className="col-span-2 space-y-1.5">
                  <label className="block text-xs font-medium text-slate-600">Pilih Event Test</label>
                  <select
                    value={selectedEvent?.id || ''}
                    onChange={(e) => setRegForm({ ...regForm, eventId: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    {activeEvents.map((ev) => {
                      const evReg = isRegistrationOpen(ev);
                      return (
                        <option key={ev.id} value={ev.id}>
                          {ev.name} ({ev.date} s/d {ev.endDate || ev.date})
                          {!evReg.open ? ' — [Pendaftaran Ditutup]' : ''}
                        </option>
                      );
                    })}
                  </select>
                  <p
                    className={`text-xs font-medium px-3 py-1.5 rounded-lg border ${
                      selectedRegStatus.open
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : 'bg-amber-50 text-amber-800 border-amber-200'
                    }`}
                  >
                    {selectedRegStatus.label}
                  </p>
                </div>
                <input
                  required
                  placeholder="Nama Lengkap"
                  value={regForm.name}
                  onChange={(e) => setRegForm({ ...regForm, name: e.target.value })}
                  className="col-span-2 px-3 py-2 border border-slate-300 rounded-lg"
                />
                <select
                  value={regForm.gender}
                  onChange={(e) => setRegForm({ ...regForm, gender: e.target.value })}
                  className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="L">Laki-laki (L)</option>
                  <option value="P">Perempuan (P)</option>
                </select>
                <select
                  value={regForm.grade}
                  onChange={(e) => setRegForm({ ...regForm, grade: e.target.value })}
                  className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="SD / Sederajat">SD / Sederajat</option>
                  <option value="SMP / Sederajat">SMP / Sederajat</option>
                  <option value="SMA / SMK">SMA / SMK</option>
                  <option value="Umum">Umum</option>
                </select>
                <input
                  required
                  placeholder="Asal Sekolah"
                  value={regForm.school}
                  onChange={(e) => setRegForm({ ...regForm, school: e.target.value })}
                  className="col-span-2 px-3 py-2 border border-slate-300 rounded-lg"
                />
                <input
                  required
                  type="email"
                  placeholder="Email"
                  value={regForm.email}
                  onChange={(e) => setRegForm({ ...regForm, email: e.target.value })}
                  className="col-span-2 px-3 py-2 border border-slate-300 rounded-lg"
                />
                <input
                  required
                  placeholder="Username"
                  value={regForm.username}
                  onChange={(e) => setRegForm({ ...regForm, username: e.target.value })}
                  className="px-3 py-2 border border-slate-300 rounded-lg"
                />
                <input
                  required
                  type="password"
                  placeholder="Password"
                  value={regForm.password}
                  onChange={(e) => setRegForm({ ...regForm, password: e.target.value })}
                  className="px-3 py-2 border border-slate-300 rounded-lg"
                />
                <button
                  type="submit"
                  disabled={!selectedRegStatus.open}
                  className={`col-span-2 py-2.5 rounded-lg font-semibold transition ${
                    selectedRegStatus.open
                      ? 'bg-indigo-600 hover:bg-indigo-700 text-white'
                      : 'bg-slate-200 text-slate-500 cursor-not-allowed'
                  }`}
                >
                  {selectedRegStatus.open
                    ? 'Daftar Event (No. Pendaftar Otomatis)'
                    : selectedRegStatus.buttonLabel}
                </button>
              </form>
            </section>
          </div>
          );
        })()}

        {/* ================= PORTAL PESERTA ================= */}
        {activeTab === 'peserta' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h1 className="text-2xl font-bold flex items-center gap-2 text-white">
                <Users className="w-6 h-6 text-indigo-400" />
                Portal Peserta
              </h1>
              {loggedInUsername && !isTakingTest && (
                <div className="flex items-center gap-3 text-sm text-indigo-100">
                  <span>
                    Login sebagai: <strong>{activeParticipant?.name || loggedInUsername}</strong>
                  </span>
                  <button
                    onClick={() => {
                      setLoggedInUsername(null);
                      setLoggedInParticipantReg(null);
                      setActiveParticipantReg(null);
                      notify('Anda telah keluar dari Portal Peserta.');
                    }}
                    className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-semibold border border-white/20 transition"
                  >
                    Keluar
                  </button>
                </div>
              )}
            </div>

            {!loggedInUsername ? (
              <div className="max-w-md mx-auto">
                <section className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-indigo-100 text-indigo-600 flex items-center justify-center">
                      <Users className="w-5 h-5" />
                    </div>
                    <div>
                      <h2 className="font-bold text-lg text-slate-900">Login Peserta</h2>
                      <p className="text-xs text-slate-500">
                        Masuk untuk melihat jadwal sesi, event Anda, dan mengerjakan ujian.
                      </p>
                    </div>
                  </div>
                  <form onSubmit={handleParticipantLogin} className="space-y-3 text-sm">
                    <input
                      required
                      placeholder="Username Peserta"
                      value={loginForm.username}
                      onChange={(e) => setLoginForm({ ...loginForm, username: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    />
                    <input
                      required
                      type="password"
                      placeholder="Password"
                      value={loginForm.password}
                      onChange={(e) => setLoginForm({ ...loginForm, password: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    />
                    <button className="w-full bg-indigo-600 hover:bg-indigo-700 text-white py-2.5 rounded-lg font-semibold transition">
                      Masuk sebagai Peserta
                    </button>
                  </form>
                </section>
              </div>
            ) : isTakingTest && activeParticipant && activeParticipantEvent ? (
              <div className="space-y-6">
                {/* Tahap Konfirmasi Data Sebelum Unduh Soal */}
                {testStage === 'confirm' && (() => {
                  const confirmSched = checkScheduleStatus(activeParticipant.schedule);
                  return (
                    <section className="max-w-xl mx-auto bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
                      <h2 className="font-bold text-lg text-slate-900">Konfirmasi Data Peserta &amp; Ujian</h2>
                      <div className="bg-slate-50 rounded-xl p-4 text-sm space-y-1.5 border border-slate-200">
                        <p>Nama: <strong>{activeParticipant.name}</strong></p>
                        <p>No. Registrasi: <strong className="font-mono">{activeParticipant.regNumber}</strong></p>
                        <p>Event: <strong>{activeParticipantEvent.name}</strong></p>
                        <p>
                          Jadwal Sesi:{' '}
                          <strong>
                            {activeParticipant.schedule
                              ? `${activeParticipant.schedule.date} (Sesi ${activeParticipant.schedule.session} • ${activeParticipant.schedule.time})`
                              : 'Belum dijadwalkan'}
                          </strong>
                        </p>
                        <p>Durasi: <strong>{activeParticipantEvent.duration} menit</strong></p>
                        <p>Jumlah Soal: <strong>{Math.min(activeTestQuestions.length, activeParticipantEvent.settings?.questionCount || activeTestQuestions.length)} soal</strong></p>
                      </div>
                      <div
                        className={`text-xs font-medium px-3 py-2 rounded-lg border ${
                          confirmSched.canStart
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : 'bg-amber-50 text-amber-800 border-amber-200'
                        }`}
                      >
                        {confirmSched.label}
                      </div>
                      <p className="text-xs text-slate-600">
                        Setelah menekan tombol di bawah, seluruh paket soal akan diunduh <strong>1 kali ke penyimpanan perangkat (localStorage)</strong> agar ujian tetap lancar dan mendukung auto-resume jika browser tertutup.
                      </p>
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          disabled={!confirmSched.canStart}
                          onClick={handleConfirmAndDownloadTest}
                          className={`flex-1 py-2.5 rounded-lg font-semibold text-sm inline-flex items-center justify-center gap-2 transition ${
                            confirmSched.canStart
                              ? 'bg-indigo-600 hover:bg-indigo-700 text-white'
                              : 'bg-slate-200 text-slate-500 cursor-not-allowed'
                          }`}
                        >
                          <Play className="w-4 h-4" />{' '}
                          {confirmSched.canStart ? 'Unduh Soal & Mulai Ujian' : confirmSched.buttonLabel}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setIsTakingTest(false);
                            setTestStage('idle');
                          }}
                          className="px-4 py-2.5 rounded-lg border border-slate-300 text-slate-700 text-sm font-semibold hover:bg-slate-50"
                        >
                          Batal
                        </button>
                      </div>
                    </section>
                  );
                })()}

                {testStage === 'downloading' && (
                  <section className="max-w-md mx-auto bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-3">
                    <Clock className="w-8 h-8 text-indigo-600 mx-auto animate-spin" />
                    <p className="font-bold text-slate-900">Mengunduh Paket Soal...</p>
                    <p className="text-xs text-slate-500">Menyimpan soal ke penyimpanan lokal perangkat.</p>
                  </section>
                )}

                {testStage === 'ready' && (
                  <div className="space-y-4">
                    <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 sticky top-20 z-10 shadow-sm">
                      <div>
                        <p className="font-bold text-slate-900">{activeParticipantEvent.name}</p>
                        <p className="text-xs text-slate-500">{activeParticipant.name} • {activeParticipant.regNumber}</p>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-50 text-amber-800 border border-amber-200 font-mono font-bold text-sm">
                          <Clock className="w-4 h-4" /> {formatTime(timeLeft)}
                        </span>
                        <button
                          onClick={() => setShowSubmitConfirm(true)}
                          className="bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded-lg text-sm font-semibold"
                        >
                          Selesai &amp; Kirim
                        </button>
                      </div>
                    </div>

                    {(downloadedQuestions.length > 0 ? downloadedQuestions : activeTestQuestions).map((q, idx) => {
                      const selected = answers[q.id] || [];
                      return (
                        <section key={q.id} className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-3">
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
                          {q.stimulusTitle && <p className="font-bold text-slate-900">{q.stimulusTitle}</p>}
                          <p className="text-sm text-slate-800 whitespace-pre-wrap">{q.stimulus}</p>
                          {q.imageUrl && (
                            <img
                              src={q.imageUrl}
                              alt={q.stimulusTitle || 'Gambar soal'}
                              loading="lazy"
                              decoding="async"
                              className="max-h-56 rounded-lg border border-slate-200"
                            />
                          )}
                          {q.type === 'BS' ? (
                            <div className="overflow-x-auto pt-1">
                              <table className="w-full text-sm text-left border border-slate-200 rounded-xl overflow-hidden">
                                <thead className="bg-slate-50 text-slate-700 text-xs">
                                  <tr>
                                    <th className="p-3 border-b border-slate-200">Pernyataan</th>
                                    <th className="p-3 border-b border-l border-slate-200 text-center w-28">
                                      {q.categoryLabels?.[0] || 'Benar'}
                                    </th>
                                    <th className="p-3 border-b border-l border-slate-200 text-center w-28">
                                      {q.categoryLabels?.[1] || 'Salah'}
                                    </th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-200">
                                  {q.options.map((stmt, stmtIdx) => {
                                    const chosen = Array.isArray(selected) ? selected[stmtIdx] : null;
                                    return (
                                      <tr key={stmtIdx} className="hover:bg-slate-50/70">
                                        <td className="p-3 text-slate-800">{stmt}</td>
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
                                                aria-label={`Pilih ${q.categoryLabels?.[catIdx] || (catIdx === 0 ? 'Benar' : 'Salah')} untuk pernyataan ${stmtIdx + 1}`}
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
                                    className={`w-full text-left px-4 py-2.5 rounded-xl border text-sm flex items-center justify-between transition ${
                                      checked
                                        ? 'border-indigo-600 bg-indigo-50 text-indigo-900 font-semibold'
                                        : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                                    }`}
                                  >
                                    <span>{String.fromCharCode(65 + optIdx)}. {opt}</span>
                                    {checked && <Check className="w-4 h-4 text-indigo-600" />}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </section>
                      );
                    })}

                    {showSubmitConfirm && (
                      <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
                        <div className="bg-white rounded-2xl max-w-sm w-full p-6 space-y-4 shadow-xl">
                          <h3 className="font-bold text-lg text-slate-900">Kirim Jawaban?</h3>
                          <p className="text-sm text-slate-600">
                            Pastikan semua soal sudah diperiksa. Setelah dikirim, paket soal di perangkat akan dihapus.
                          </p>
                          <div className="flex items-center gap-2 justify-end">
                            <button
                              onClick={() => setShowSubmitConfirm(false)}
                              className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-semibold text-slate-700"
                            >
                              Batal
                            </button>
                            <button
                              onClick={handleSubmitTest}
                              className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold"
                            >
                              Ya, Kirim Sekarang
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {testStage === 'submitted' && (
                  <section className="max-w-md mx-auto bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-4 shadow-sm">
                    <CheckCircle2 className="w-12 h-12 text-emerald-500 mx-auto" />
                    <h2 className="font-bold text-xl text-slate-900">Ujian Selesai!</h2>
                    <p className="text-sm text-slate-600">
                      Jawaban Anda telah terkirim dan data ujian lokal pada perangkat telah dibersihkan.
                    </p>
                    {activeParticipantEvent.settings?.showScore && activeParticipant.score !== null && (
                      <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-4">
                        <p className="text-xs text-indigo-700 font-semibold">Nilai Anda</p>
                        <p className="text-3xl font-extrabold text-indigo-900">{activeParticipant.score}</p>
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => handleOpenParticipantPrintPreview(activeParticipant)}
                      className="w-full bg-emerald-600 hover:bg-emerald-700 text-white py-2.5 rounded-lg font-semibold text-sm inline-flex items-center justify-center gap-2 transition"
                    >
                      <Printer className="w-4 h-4" /> Cetak Bukti Hasil Ujian
                    </button>
                    <button
                      onClick={handleLogoutAfterSubmit}
                      className="w-full bg-indigo-600 hover:bg-indigo-700 text-white py-2.5 rounded-lg font-semibold text-sm"
                    >
                      Kembali ke Portal Informasi
                    </button>
                  </section>
                )}
              </div>
            ) : (
              <div className="space-y-6">
                {/* Event Saya */}
                <section className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4">
                  <h2 className="font-bold text-lg text-slate-900">Event Saya</h2>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {participants
                      .filter((p) => p.username === loggedInUsername)
                      .map((enr) => {
                        const ev = events.find((e) => e.id === enr.eventId);
                        const sched = checkScheduleStatus(enr.schedule);
                        const saved = getSavedSession(enr.regNumber);
                        return (
                          <div
                            key={enr.regNumber}
                            className="border border-slate-200 rounded-xl p-4 space-y-2.5 flex flex-col justify-between"
                          >
                            <div className="space-y-1.5">
                              <div className="flex items-start justify-between gap-2">
                                <p className="font-bold text-slate-900">
                                  {ev?.name || enr.eventId}
                                </p>
                                {enr.active === false ? (
                                  <span className="shrink-0 inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-rose-100 text-rose-700">
                                    <XCircle className="w-3 h-3" /> Non-Aktif
                                  </span>
                                ) : enr.submitted ? (
                                  <span className="shrink-0 inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-700">
                                    <CheckCircle2 className="w-3 h-3" /> Selesai
                                  </span>
                                ) : enr.approved ? (
                                  <span className="shrink-0 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700">
                                    Approved
                                  </span>
                                ) : (
                                  <span className="shrink-0 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-amber-100 text-amber-700">
                                    Menunggu Validasi
                                  </span>
                                )}
                              </div>
                              <p className="text-xs text-slate-500 font-mono">
                                No. Reg: {enr.regNumber}
                              </p>
                              {enr.submitted ? (
                                enr.schedule && (
                                  <p className="text-xs text-slate-600">
                                    Riwayat Sesi: {enr.schedule.date} • Sesi {enr.schedule.session} ({enr.schedule.time})
                                  </p>
                                )
                              ) : (
                                <p className="text-xs text-slate-600">
                                  Jadwal:{' '}
                                  {enr.schedule
                                    ? `${enr.schedule.date} • Sesi ${enr.schedule.session} (${enr.schedule.time})`
                                    : 'Belum dijadwalkan'}
                                </p>
                              )}
                            </div>
                            {enr.active === false ? (
                              <p className="text-xs font-medium px-3 py-2 rounded-lg bg-rose-50 text-rose-700 border border-rose-200">
                                Pendaftaran akun Anda pada event ini telah dinonaktifkan oleh Admin.
                              </p>
                            ) : enr.submitted ? (
                              <div className="space-y-2">
                                <div className="text-xs font-semibold text-indigo-800 bg-indigo-50 border border-indigo-200 px-3 py-2.5 rounded-lg flex items-center justify-between gap-2">
                                  <span className="inline-flex items-center gap-1.5">
                                    <CheckCircle2 className="w-4 h-4 text-indigo-600 shrink-0" />
                                    Status: Ujian Telah Selesai
                                  </span>
                                  {ev?.settings?.showScore !== false && enr.score !== null && (
                                    <span className="px-2 py-0.5 rounded bg-indigo-600 text-white font-bold">
                                      Nilai: {enr.score}
                                    </span>
                                  )}
                                </div>
                                <button
                                  type="button"
                                  onClick={() => handleOpenParticipantPrintPreview(enr)}
                                  className="w-full py-2 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white inline-flex items-center justify-center gap-1.5 transition"
                                >
                                  <Printer className="w-3.5 h-3.5" /> Cetak Bukti Hasil Ujian
                                </button>
                              </div>
                            ) : (
                              <>
                                <p
                                  className={`text-xs font-medium px-2.5 py-1.5 rounded-lg border ${
                                    sched.canStart
                                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                      : 'bg-amber-50 text-amber-800 border-amber-200'
                                  }`}
                                >
                                  {sched.label}
                                </p>
                                {enr.approved ? (
                                  saved ? (
                                    <button
                                      type="button"
                                      disabled={!sched.canStart}
                                      onClick={() => {
                                        if (!sched.canStart) {
                                          notify(sched.label);
                                          return;
                                        }
                                        handleResumeTest(enr);
                                      }}
                                      className={`w-full py-2 rounded-lg text-xs font-semibold transition ${
                                        sched.canStart
                                          ? 'bg-amber-500 hover:bg-amber-600 text-white'
                                          : 'bg-slate-200 text-slate-500 cursor-not-allowed'
                                      }`}
                                    >
                                      {sched.canStart
                                        ? 'Lanjutkan Ujian (Auto-Resume)'
                                        : sched.buttonLabel}
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      disabled={!sched.canStart}
                                      onClick={() => {
                                        if (!sched.canStart) {
                                          notify(sched.label);
                                          return;
                                        }
                                        setActiveParticipantReg(enr.regNumber);
                                        setIsTakingTest(true);
                                        setTestStage('confirm');
                                      }}
                                      className={`w-full py-2 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition ${
                                        sched.canStart
                                          ? 'bg-indigo-600 hover:bg-indigo-700 text-white'
                                          : 'bg-slate-200 text-slate-500 cursor-not-allowed'
                                      }`}
                                    >
                                      <Play className="w-3.5 h-3.5" />{' '}
                                      {sched.canStart ? 'Mulai Ujian' : sched.buttonLabel}
                                    </button>
                                  )
                                ) : null}
                              </>
                            )}
                          </div>
                        );
                      })}
                  </div>
                </section>

                {/* Daftar Event Test Lain */}
                <section className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4">
                  <h2 className="font-bold text-lg text-slate-900">Daftar Event Test Lain</h2>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {events
                      .filter(
                        (ev) =>
                          ev.active &&
                          !participants.some(
                            (p) => p.username === loggedInUsername && p.eventId === ev.id
                          )
                      )
                      .map((ev) => {
                        const regStatus = isRegistrationOpen(ev);
                        return (
                          <div
                            key={ev.id}
                            className="border border-slate-200 rounded-xl p-4 space-y-2.5 flex flex-col justify-between"
                          >
                            <div className="space-y-1">
                              <p className="font-bold text-slate-900">{ev.name}</p>
                              <p className="text-xs text-slate-500">
                                Pelaksanaan: {ev.date} s/d {ev.endDate || ev.date} • {ev.time} ({ev.duration} mnt)
                              </p>
                              <p className="text-xs text-slate-500">{regStatus.label}</p>
                            </div>
                            <button
                              type="button"
                              disabled={!regStatus.open}
                              onClick={() => handleEnrollAnotherEvent(ev.id)}
                              className={`w-full py-2 rounded-lg text-xs font-semibold transition ${
                                regStatus.open
                                  ? 'bg-indigo-600 hover:bg-indigo-700 text-white'
                                  : 'bg-slate-200 text-slate-500 cursor-not-allowed'
                              }`}
                            >
                              {regStatus.open ? 'Daftar Event Ini' : regStatus.buttonLabel}
                            </button>
                          </div>
                        );
                      })}
                    {events.filter(
                      (ev) =>
                        ev.active &&
                        !participants.some(
                          (p) => p.username === loggedInUsername && p.eventId === ev.id
                        )
                    ).length === 0 && (
                      <p className="text-xs text-slate-500 md:col-span-2">
                        Saat ini tidak ada event aktif lain yang tersedia untuk didaftarkan.
                      </p>
                    )}
                  </div>
                </section>
              </div>
            )}
          </div>
        )}

        {/* ================= PORTAL INFORMASI ================= */}
        {activeTab === 'pengumuman' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h1 className="text-2xl font-bold flex items-center gap-2 text-white">
                <Megaphone className="w-6 h-6 text-amber-400" />
                Portal Informasi &amp; Pengumuman
              </h1>
              <button
                type="button"
                disabled={!hasOpenRegistrationEvent}
                onClick={() => setActiveTab('daftar')}
                className={`px-4 py-2 rounded-xl text-sm font-semibold transition ${
                  hasOpenRegistrationEvent
                    ? 'bg-gradient-to-r from-indigo-500 to-cyan-500 hover:opacity-95 text-white shadow-md shadow-indigo-500/30'
                    : 'bg-slate-700 text-slate-300 cursor-not-allowed'
                }`}
              >
                {hasOpenRegistrationEvent ? 'Daftar Event Sekarang' : 'Pendaftaran Ditutup'}
              </button>
            </div>

            {events.filter((ev) => ev.active).length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {events
                  .filter((ev) => ev.active)
                  .map((ev) => {
                    const regStatus = isRegistrationOpen(ev);
                    return (
                      <article
                        key={ev.id}
                        className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm flex flex-col"
                      >
                        {ev.infographicUrl && (
                          <img
                            src={ev.infographicUrl}
                            alt={ev.name}
                            loading="lazy"
                            decoding="async"
                            className="w-full h-48 object-cover border-b border-slate-100"
                          />
                        )}
                        <div className="p-5 flex-1 flex flex-col gap-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700">
                                Event Aktif
                              </span>
                              {!regStatus.open && (
                                <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800">
                                  Pendaftaran Ditutup
                                </span>
                              )}
                            </div>
                            <span className="text-xs text-slate-500">
                              {ev.date} s/d {ev.endDate || ev.date} • {ev.time}
                            </span>
                          </div>
                          <h2 className="font-bold text-lg text-slate-900">{ev.name}</h2>
                          <p className="text-sm text-slate-600 flex-1">
                            {ev.description || 'Informasi lengkap mengenai pelaksanaan event ini akan segera diperbarui.'}
                          </p>
                          <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2 text-xs">
                            <span className="text-slate-500">
                              Batas Daftar: <strong>{ev.registrationDeadline || 'Tanpa batas'}</strong>
                            </span>
                            <button
                              type="button"
                              disabled={!regStatus.open}
                              onClick={() => {
                                setRegForm((prev) => ({ ...prev, eventId: ev.id }));
                                setActiveTab('daftar');
                              }}
                              className={`px-3 py-1.5 rounded-lg font-semibold transition ${
                                regStatus.open
                                  ? 'bg-indigo-600 hover:bg-indigo-700 text-white'
                                  : 'bg-slate-200 text-slate-500 cursor-not-allowed'
                              }`}
                            >
                              {regStatus.open ? 'Daftar' : 'Ditutup'}
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  })}
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Jadwal Pelaksanaan */}
              <section className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <h2 className="font-bold text-lg flex items-center gap-2">
                    <Calendar className="w-5 h-5 text-indigo-600" />
                    Jadwal Pelaksanaan
                  </h2>
                  <input
                    type="text"
                    placeholder="Cari nama / sekolah..."
                    value={infoScheduleSearch}
                    onChange={(e) => setInfoScheduleSearch(e.target.value)}
                    className="px-3 py-1.5 border border-slate-300 rounded-lg text-xs w-full sm:w-44"
                  />
                </div>
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 text-slate-600">
                    <tr>
                      <th className="p-2.5">Nama Peserta</th>
                      <th className="p-2.5">Tanggal</th>
                      <th className="p-2.5">Sesi</th>
                      <th className="p-2.5">Waktu</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {pagedInfoSchedules.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="p-4 text-center text-xs text-slate-500">
                          Belum ada jadwal pelaksanaan untuk event aktif saat ini.
                        </td>
                      </tr>
                    ) : (
                      pagedInfoSchedules.map((p) => (
                        <tr key={p.regNumber}>
                          <td className="p-2.5 font-medium">{p.name}</td>
                          <td className="p-2.5">{p.schedule.date}</td>
                          <td className="p-2.5">Sesi {p.schedule.session}</td>
                          <td className="p-2.5 text-xs">{p.schedule.time}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
                <PaginationBar
                  page={infoSchedulePage}
                  totalItems={filteredInfoSchedules.length}
                  onPageChange={setInfoSchedulePage}
                />
              </section>

              {/* Hasil Event Test */}
              <section className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4">
                <div className="flex flex-col gap-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="font-bold text-lg flex items-center gap-2">
                      <Trophy className="w-5 h-5 text-amber-500" />
                      Hasil Event Test &amp; Peringkat
                    </h2>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleOpenEventPrintPreview(infoRankEventId, true)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition"
                      >
                        <Printer className="w-3.5 h-3.5" /> Cetak
                      </button>
                      <button
                        type="button"
                        onClick={() => handleExportEventCSV(infoRankEventId, true)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition"
                      >
                        <Download className="w-3.5 h-3.5" /> CSV
                      </button>
                    </div>
                  </div>
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                    <select
                      value={infoRankEventId}
                      onChange={(e) => setInfoRankEventId(e.target.value)}
                      className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white text-xs flex-1"
                    >
                      <option value="all">Semua Event Aktif</option>
                      {events
                        .filter((ev) => ev.active)
                        .map((ev) => (
                          <option key={ev.id} value={ev.id}>
                            {ev.name}
                          </option>
                        ))}
                    </select>
                    <input
                      type="text"
                      placeholder="Cari nama / sekolah..."
                      value={infoRankSearch}
                      onChange={(e) => setInfoRankSearch(e.target.value)}
                      className="px-3 py-1.5 border border-slate-300 rounded-lg text-xs w-full sm:w-44"
                    />
                  </div>
                </div>
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 text-slate-600">
                    <tr>
                      <th className="p-2.5">Peringkat</th>
                      <th className="p-2.5">Peserta</th>
                      <th className="p-2.5">Asal Sekolah</th>
                      <th className="p-2.5 text-right">Nilai</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {pagedInfoRanks.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="p-4 text-center text-xs text-slate-500">
                          Belum ada pengumuman hasil untuk event aktif saat ini.
                        </td>
                      </tr>
                    ) : (
                      pagedInfoRanks.map((p, idx) => (
                        <tr key={p.regNumber}>
                          <td className="p-2.5 font-bold text-indigo-600">
                            #{(infoRankPage - 1) * PAGE_SIZE + idx + 1}
                          </td>
                          <td className="p-2.5 font-medium">{p.name}</td>
                          <td className="p-2.5 text-xs text-slate-600">{p.school}</td>
                          <td className="p-2.5 text-right font-bold">{p.score}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
                <PaginationBar
                  page={infoRankPage}
                  totalItems={filteredInfoRanks.length}
                  onPageChange={setInfoRankPage}
                />
              </section>
            </div>
          </div>
        )}
      </main>

      {/* Modal Pratinjau & Cetak Laporan Hasil Event / Bukti Hasil Peserta */}
      {printReportData && (
        <div className="print-modal-overlay fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="print-sheet-card bg-white text-slate-900 rounded-2xl shadow-2xl max-w-4xl w-full max-h-[90vh] overflow-y-auto border border-slate-200">
            {/* Bar Aksi Modal (tersembunyi saat dicetak) */}
            <div className="app-print-hide sticky top-0 z-10 bg-slate-50 border-b border-slate-200 px-5 py-3 flex items-center justify-between gap-3">
              <p className="font-bold text-sm text-slate-800 flex items-center gap-2">
                <Printer className="w-4 h-4 text-indigo-600" />
                Pratinjau Cetak Laporan
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition"
                >
                  <Printer className="w-3.5 h-3.5" /> Cetak / Simpan PDF
                </button>
                <button
                  type="button"
                  onClick={() => setPrintReportData(null)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold transition"
                >
                  <X className="w-3.5 h-3.5" /> Tutup
                </button>
              </div>
            </div>

            {/* Konten Dokumen yang Dicetak */}
            <div className="p-6 sm:p-8 space-y-6">
              {/* Kop Laporan */}
              <div className="border-b-2 border-slate-800 pb-4 flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-indigo-700">
                    TestQ • {platformSubtitle}
                  </p>
                  <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 mt-1">
                    {printReportData.mode === 'participant'
                      ? 'Bukti Hasil Pelaksanaan Event Test'
                      : 'Laporan Hasil & Peringkat Event Test'}
                  </h2>
                  <p className="text-sm font-semibold text-slate-700 mt-0.5">
                    {printReportData.event
                      ? `${printReportData.event.name} (${printReportData.event.id})`
                      : 'Rekap Seluruh Event Test'}
                  </p>
                </div>
                <div className="text-xs text-slate-600 sm:text-right space-y-0.5">
                  {printReportData.event && (
                    <p>
                      Pelaksanaan: <strong>{printReportData.event.date}</strong> s/d{' '}
                      <strong>{printReportData.event.endDate || printReportData.event.date}</strong>
                    </p>
                  )}
                  <p>Dicetak: {printReportData.printedAt}</p>
                </div>
              </div>

              {printReportData.mode === 'event' ? (
                <>
                  {/* Ringkasan Statistik */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
                    <div className="p-3 rounded-xl border border-slate-300 bg-slate-50">
                      <p className="text-[11px] text-slate-500 uppercase font-semibold">Peserta Selesai</p>
                      <p className="text-xl font-extrabold text-slate-900">
                        {printReportData.stats.totalSubmitted} / {printReportData.stats.totalRegistered}
                      </p>
                    </div>
                    <div className="p-3 rounded-xl border border-slate-300 bg-slate-50">
                      <p className="text-[11px] text-slate-500 uppercase font-semibold">Rata-rata Nilai</p>
                      <p className="text-xl font-extrabold text-slate-900">
                        {printReportData.stats.avgScore}
                      </p>
                    </div>
                    <div className="p-3 rounded-xl border border-slate-300 bg-slate-50">
                      <p className="text-[11px] text-slate-500 uppercase font-semibold">Nilai Tertinggi</p>
                      <p className="text-xl font-extrabold text-slate-900">
                        {printReportData.stats.maxScore}
                      </p>
                    </div>
                    <div className="p-3 rounded-xl border border-slate-300 bg-slate-50">
                      <p className="text-[11px] text-slate-500 uppercase font-semibold">Nilai Terendah</p>
                      <p className="text-xl font-extrabold text-slate-900">
                        {printReportData.stats.minScore}
                      </p>
                    </div>
                  </div>

                  {/* Tabel Hasil Peringkat */}
                  <table className="w-full text-xs sm:text-sm text-left border-collapse border border-slate-300">
                    <thead className="bg-slate-100 text-slate-800">
                      <tr>
                        <th className="p-2.5 border border-slate-300 text-center w-16">Rank</th>
                        <th className="p-2.5 border border-slate-300">No. Reg</th>
                        <th className="p-2.5 border border-slate-300">Nama Peserta</th>
                        <th className="p-2.5 border border-slate-300">Asal Sekolah</th>
                        {!printReportData.event && (
                          <th className="p-2.5 border border-slate-300">Event</th>
                        )}
                        <th className="p-2.5 border border-slate-300 text-right w-20">Nilai</th>
                      </tr>
                    </thead>
                    <tbody>
                      {printReportData.rows.map((p, idx) => (
                        <tr key={p.regNumber}>
                          <td className="p-2.5 border border-slate-300 text-center font-bold">
                            #{idx + 1}
                          </td>
                          <td className="p-2.5 border border-slate-300 font-mono text-xs">
                            {p.regNumber}
                          </td>
                          <td className="p-2.5 border border-slate-300 font-medium">
                            {p.name} ({p.gender})
                          </td>
                          <td className="p-2.5 border border-slate-300">{p.school}</td>
                          {!printReportData.event && (
                            <td className="p-2.5 border border-slate-300 text-xs">
                              {events.find((e) => e.id === p.eventId)?.name || p.eventId}
                            </td>
                          )}
                          <td className="p-2.5 border border-slate-300 text-right font-bold">
                            {p.score}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </>
              ) : (
                /* Bukti Hasil Individual Peserta */
                <div className="space-y-5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm bg-slate-50 border border-slate-300 rounded-xl p-4">
                    <p>
                      No. Registrasi:{' '}
                      <strong className="font-mono">{printReportData.participant.regNumber}</strong>
                    </p>
                    <p>
                      Nama Peserta: <strong>{printReportData.participant.name}</strong>
                    </p>
                    <p>
                      Asal Sekolah: <strong>{printReportData.participant.school}</strong>
                    </p>
                    <p>
                      Jenjang: <strong>{printReportData.participant.grade}</strong>
                    </p>
                    <p className="sm:col-span-2">
                      Jadwal Sesi:{' '}
                      <strong>
                        {printReportData.participant.schedule
                          ? `${printReportData.participant.schedule.date} • Sesi ${printReportData.participant.schedule.session} (${printReportData.participant.schedule.time})`
                          : '-'}
                      </strong>
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-center">
                    <div className="p-5 rounded-xl border-2 border-indigo-200 bg-indigo-50/60">
                      <p className="text-xs font-semibold uppercase text-indigo-700">Nilai Akhir</p>
                      <p className="text-4xl font-extrabold text-indigo-900 mt-1">
                        {printReportData.event?.settings?.showScore !== false &&
                        printReportData.participant.score !== null
                          ? printReportData.participant.score
                          : 'Tersimpan'}
                      </p>
                    </div>
                    <div className="p-5 rounded-xl border-2 border-amber-200 bg-amber-50/60">
                      <p className="text-xs font-semibold uppercase text-amber-800">
                        Peringkat Sementara
                      </p>
                      <p className="text-4xl font-extrabold text-amber-900 mt-1">
                        {printReportData.rank
                          ? `#${printReportData.rank}`
                          : '-'}
                        {printReportData.totalInEvent > 0 && (
                          <span className="text-sm font-medium text-amber-700">
                            {' '}dari {printReportData.totalInEvent}
                          </span>
                        )}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* Footer Dokumen */}
              <div className="pt-6 border-t border-slate-200 flex justify-between items-end text-xs text-slate-500">
                <p>Dokumen ini dihasilkan secara otomatis oleh sistem TestQ ({platformSubtitle}).</p>
                <div className="text-right">
                  <p>Panitia Pelaksana,</p>
                  <p className="mt-10 font-bold text-slate-800">{platformSubtitle}</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Edit Akun Peserta (Admin) */}
      {editingParticipantReg && (
        <div className="app-print-hide fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white text-slate-900 rounded-2xl shadow-2xl max-w-lg w-full p-6 space-y-4 border border-slate-200">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h3 className="font-bold text-lg text-slate-900">Edit Akun Peserta</h3>
                <p className="text-xs text-slate-500 font-mono">No. Reg: {editingParticipantReg}</p>
              </div>
              <button
                type="button"
                onClick={() => setEditingParticipantReg(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveEditParticipant} className="grid grid-cols-2 gap-3 text-sm">
              <div className="col-span-2">
                <label className="block text-xs font-medium text-slate-600 mb-1">Nama Lengkap</label>
                <input
                  required
                  value={editParticipantForm.name}
                  onChange={(e) =>
                    setEditParticipantForm({ ...editParticipantForm, name: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Jenis Kelamin</label>
                <select
                  value={editParticipantForm.gender}
                  onChange={(e) =>
                    setEditParticipantForm({ ...editParticipantForm, gender: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="L">Laki-laki (L)</option>
                  <option value="P">Perempuan (P)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Jenjang</label>
                <select
                  value={editParticipantForm.grade}
                  onChange={(e) =>
                    setEditParticipantForm({ ...editParticipantForm, grade: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="SD / Sederajat">SD / Sederajat</option>
                  <option value="SMP / Sederajat">SMP / Sederajat</option>
                  <option value="SMA / SMK">SMA / SMK</option>
                  <option value="Umum">Umum</option>
                </select>
              </div>
              <div className="col-span-2">
                <label className="block text-xs font-medium text-slate-600 mb-1">Asal Sekolah</label>
                <input
                  required
                  value={editParticipantForm.school}
                  onChange={(e) =>
                    setEditParticipantForm({ ...editParticipantForm, school: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div className="col-span-2">
                <label className="block text-xs font-medium text-slate-600 mb-1">Email</label>
                <input
                  type="email"
                  value={editParticipantForm.email}
                  onChange={(e) =>
                    setEditParticipantForm({ ...editParticipantForm, email: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Username</label>
                <input
                  required
                  value={editParticipantForm.username}
                  onChange={(e) =>
                    setEditParticipantForm({ ...editParticipantForm, username: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Password</label>
                <input
                  required
                  value={editParticipantForm.password}
                  onChange={(e) =>
                    setEditParticipantForm({ ...editParticipantForm, password: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div className="col-span-2">
                <label className="block text-xs font-medium text-slate-600 mb-1">Event Test</label>
                <select
                  value={editParticipantForm.eventId}
                  onChange={(e) =>
                    setEditParticipantForm({ ...editParticipantForm, eventId: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  {events.map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      {ev.name} ({ev.id})
                    </option>
                  ))}
                </select>
              </div>
              <div className="col-span-2 flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingParticipantReg(null)}
                  className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold"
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

      {/* Modal Konfirmasi Hapus Akun Peserta (Admin) */}
      {deletingParticipant && (
        <div className="app-print-hide fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white text-slate-900 rounded-2xl shadow-2xl max-w-sm w-full p-6 space-y-4 border border-slate-200">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-base text-slate-900">Hapus Akun Peserta?</h3>
                <p className="text-xs text-slate-500 font-mono">{deletingParticipant.regNumber}</p>
              </div>
            </div>
            <p className="text-sm text-slate-600">
              Anda yakin ingin menghapus akun <strong>{deletingParticipant.name}</strong>? Data registrasi, jadwal, dan hasil ujian peserta ini akan dihapus secara permanen.
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeletingParticipant(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteParticipant}
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold"
              >
                Ya, Hapus
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}