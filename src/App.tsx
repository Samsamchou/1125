import React, { useState, useEffect, useRef } from 'react';
import { initializeApp } from 'firebase/app';
import {
  getFirestore,
  collection,
  addDoc,
  query,
  orderBy,
  onSnapshot,
  serverTimestamp,
  getDocs,
  writeBatch,
} from 'firebase/firestore';
import {
  getAuth,
  signInAnonymously,
  signInWithCustomToken,
  onAuthStateChanged,
} from 'firebase/auth';
import {
  Trophy,
  RotateCcw,
  User,
  CheckCircle,
  XCircle,
  Settings,
  Play,
  Volume2,
  Gamepad,
  Lock,
  Trash2,
  X,
} from 'lucide-react';

// --- Firebase Configuration 設定區域 ---

// 1. 手動設定區 (Manual Config)
// ★ 請小心填入資料，不要刪除行尾的逗號
const manualConfig = {
  apiKey: 'AIzaSyDKX-m9TImekQVi0IX74IQztc859n-Me5I',
  authDomain: 'hwg7-u03-words.firebaseapp.com',
  projectId: 'hwg7-u03-words',
  storageBucket: 'hwg7-u03-words.firebasestorage.app',
  messagingSenderId: '776697146714',
  appId: '1:776697146714:web:3ac4a160c524d75ac51763',
};

// 2. 自動偵測邏輯 (Auto-switch Logic)
let firebaseConfig = manualConfig;
// 修正：確保 appId 不包含特殊字元，並使用簡單的字串
let currentAppId = 'word_arcade_v1';

try {
  // @ts-ignore
  if (typeof __firebase_config !== 'undefined') {
    // @ts-ignore
    firebaseConfig = JSON.parse(__firebase_config);
    // @ts-ignore
    if (typeof __app_id !== 'undefined') {
      // 修正：Firebase 路徑不能包含某些特殊字元，這裡做一個簡單的處理
      // @ts-ignore
      currentAppId = __app_id.replace(/[^a-zA-Z0-9_]/g, '_');
    }
  }
} catch (e) {
  console.log('Using manual configuration for deployment.');
}

// 初始化 Firebase
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const appId = currentAppId;

// --- Game Data ---
const GAME_WORDS = [
  { id: 1, word: 'play baseball', image: '⚾', hint: '打棒球' },
  { id: 2, word: 'play basketball', image: '🏀', hint: '打籃球' },
  { id: 3, word: 'listen to music', image: '🎧', hint: '聽音樂' },
  { id: 4, word: 'go jogging', image: '🏃', hint: '去慢跑' },
  { id: 5, word: 'surf the Internet', image: '🌐', hint: '上網' },
  { id: 6, word: 'study English', image: '📚', hint: '讀英文' },
  { id: 7, word: 'watch TV', image: '📺', hint: '看電視' },
  { id: 8, word: 'ride a bike', image: '🚲', hint: '騎腳踏車' },
  { id: 9, word: 'play video games', image: '🎮', hint: '玩電動' },
  { id: 10, word: 'go camping', image: '⛺', hint: '去露營' },
];

// --- Audio System ---
const playSound = (
  type: 'correct' | 'wrong' | 'spin-clack' | 'win' | 'click' | 'delete'
) => {
  try {
    const AudioContext =
      window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioContext) return;

    const ctx = new AudioContext();
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    if (type === 'correct') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(523.25, now);
      osc.frequency.linearRampToValueAtTime(1046.5, now + 0.1);
      gain.gain.setValueAtTime(0.1, now);
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.4);
      osc.start(now);
      osc.stop(now + 0.4);
    } else if (type === 'wrong') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(150, now);
      osc.frequency.linearRampToValueAtTime(100, now + 0.3);
      gain.gain.setValueAtTime(0.1, now);
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.3);
      osc.start(now);
      osc.stop(now + 0.3);
    } else if (type === 'spin-clack') {
      osc.type = 'square';
      osc.frequency.setValueAtTime(200, now);
      gain.gain.setValueAtTime(0.05, now);
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.05);
      osc.start(now);
      osc.stop(now + 0.05);
    } else if (type === 'win') {
      const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51];
      notes.forEach((freq, i) => {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.connect(g);
        g.connect(ctx.destination);
        o.type = 'sine';
        o.frequency.value = freq;
        g.gain.setValueAtTime(0.1, now + i * 0.1);
        g.gain.exponentialRampToValueAtTime(0.01, now + i * 0.1 + 0.3);
        o.start(now + i * 0.1);
        o.stop(now + i * 0.1 + 0.3);
      });
    } else {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(800, now);
      gain.gain.setValueAtTime(0.05, now);
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.1);
      osc.start(now);
      osc.stop(now + 0.1);
    }
  } catch (e) {
    console.error('Audio error', e);
  }
};

const speakWord = (text: string) => {
  if (!('speechSynthesis' in window)) return;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = 'en-US';
  window.speechSynthesis.speak(utterance);
};

// --- Types ---
type GameState = 'LOGIN' | 'PLAYING' | 'SLOT_MACHINE' | 'SUMMARY' | 'ADMIN';

interface StudentResult {
  id?: string;
  studentId: string;
  totalScore: number;
  correctWords: string[];
  incorrectWords: string[];
  timestamp: any;
}

// --- Components ---

const SlotMachine = ({
  onComplete,
}: {
  onComplete: (score: number) => void;
}) => {
  const [spinning, setSpinning] = useState(false);
  const [reels, setReels] = useState(['❓', '❓', '❓']);
  const [message, setMessage] = useState('PRESS SPIN!');
  const symbols = ['💎', '7️⃣', '🔔', '🍒', '🍇', '🍋'];
  const intervalRef = useRef<any>(null);

  const spin = () => {
    if (spinning) return;
    setSpinning(true);
    setMessage('GOOD LUCK!');

    let count = 0;
    intervalRef.current = setInterval(() => {
      playSound('spin-clack');
      setReels([
        symbols[Math.floor(Math.random() * symbols.length)],
        symbols[Math.floor(Math.random() * symbols.length)],
        symbols[Math.floor(Math.random() * symbols.length)],
      ]);
      count++;
      if (count > 25) {
        clearInterval(intervalRef.current);
        finalizeSpin();
      }
    }, 80);
  };

  const finalizeSpin = () => {
    const finalReels = [
      symbols[Math.floor(Math.random() * symbols.length)],
      symbols[Math.floor(Math.random() * symbols.length)],
      symbols[Math.floor(Math.random() * symbols.length)],
    ];
    setReels(finalReels);
    setSpinning(false);

    let points = 0;
    const [r1, r2, r3] = finalReels;

    if (r1 === r2 && r2 === r3) {
      points = 1000;
      setMessage('JACKPOT! +1000');
      playSound('win');
    } else if (r1 === r2 || r2 === r3 || r1 === r3) {
      points = 200;
      setMessage('NICE PAIR! +200');
      playSound('win');
    } else {
      points = 50;
      setMessage('KEEP GOING! +50');
      playSound('correct');
    }

    setTimeout(() => {
      onComplete(points);
    }, 3000);
  };

  useEffect(() => {
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, []);

  return (
    <div className="flex flex-col items-center justify-center p-8 bg-purple-900 border-4 border-yellow-400 rounded-3xl shadow-2xl w-full max-w-lg mx-auto">
      <div className="text-4xl font-black text-yellow-400 mb-6 drop-shadow-md">
        LUCKY 777
      </div>
      <div className="flex gap-2 mb-6 bg-black p-4 rounded-xl border-4 border-purple-500 shadow-inner">
        {reels.map((symbol, i) => (
          <div
            key={i}
            className="w-20 h-24 bg-white rounded-lg flex items-center justify-center text-5xl shadow-md"
          >
            {symbol}
          </div>
        ))}
      </div>
      <div className="text-2xl text-yellow-300 font-bold mb-8 animate-pulse">
        {message}
      </div>
      <button
        onClick={spin}
        disabled={spinning}
        className={`px-10 py-4 rounded-full text-2xl font-black text-white shadow-lg transform transition-all 
          ${
            spinning
              ? 'bg-gray-600 scale-95'
              : 'bg-red-600 hover:bg-red-700 hover:scale-105 active:scale-95'
          }`}
      >
        {spinning ? 'SPINNING...' : 'SPIN! 🎰'}
      </button>
    </div>
  );
};

const SpellingGame = ({
  wordData,
  onCorrect,
}: {
  wordData: { id: number; word: string; image: string; hint: string };
  onCorrect: (wasFirstTry: boolean) => void;
}) => {
  const [pool, setPool] = useState<{ char: string; id: number }[]>([]);
  const [slots, setSlots] = useState<
    ({ char: string; sourceId: number } | null)[]
  >([]);
  const [attempts, setAttempts] = useState(0);
  const [shake, setShake] = useState(false);
  const [isSpace, setIsSpace] = useState<boolean[]>([]);

  useEffect(() => {
    const chars = wordData.word.split('');
    const spaceIndices = chars.map((c) => c === ' ');
    setIsSpace(spaceIndices);
    const letterObjs = chars
      .map((char, i) => ({ char, id: i }))
      .filter((item) => item.char !== ' ');
    const shuffled = [...letterObjs].sort(() => Math.random() - 0.5);
    setPool(shuffled);
    setSlots(
      chars.map((c) => (c === ' ' ? { char: ' ', sourceId: -1 } : null))
    );
    setAttempts(0);
  }, [wordData]);

  const moveToSlot = (charObj: { char: string; id: number }) => {
    playSound('click');
    const firstEmptyIndex = slots.findIndex(
      (s, i) => s === null && !isSpace[i]
    );
    if (firstEmptyIndex !== -1) {
      const newSlots = [...slots];
      newSlots[firstEmptyIndex] = { char: charObj.char, sourceId: charObj.id };
      setSlots(newSlots);
    }
  };

  const returnToPool = (slotIndex: number) => {
    if (isSpace[slotIndex]) return;
    playSound('click');
    const newSlots = [...slots];
    newSlots[slotIndex] = null;
    setSlots(newSlots);
  };

  const currentWord = slots.map((s) => (s ? s.char : '')).join('');
  const isFull = slots.every((s, i) => isSpace[i] || s !== null);

  const handleCheck = () => {
    if (currentWord.toLowerCase() === wordData.word.toLowerCase()) {
      playSound('correct');
      onCorrect(attempts === 0);
    } else {
      playSound('wrong');
      setShake(true);
      setAttempts((prev) => prev + 1);
      setTimeout(() => setShake(false), 500);
      const resetSlots = slots.map((s, i) => (isSpace[i] ? s : null));
      setSlots(resetSlots);
    }
  };

  return (
    <div className="flex flex-col items-center w-full px-4">
      <div className="bg-white/90 backdrop-blur p-6 rounded-3xl shadow-xl mb-8 flex flex-col items-center border-b-8 border-blue-200 w-full max-w-md relative animate-fade-in-up">
        <button
          onClick={() => speakWord(wordData.word)}
          className="absolute top-4 right-4 bg-blue-100 p-2 rounded-full text-blue-600 hover:bg-blue-200 transition-colors"
          title="Listen"
        >
          <Volume2 size={24} />
        </button>
        <div className="text-8xl mb-4 transform hover:scale-110 transition-transform cursor-default">
          {wordData.image}
        </div>
        <div className="bg-blue-100 text-blue-800 px-6 py-2 rounded-full font-bold text-xl shadow-inner">
          {wordData.hint}
        </div>
      </div>

      <div
        className={`flex flex-wrap justify-center gap-2 mb-8 ${
          shake ? 'animate-shake' : ''
        }`}
      >
        {slots.map((slot, i) => {
          if (isSpace[i]) {
            return <div key={i} className="w-4 sm:w-8" />;
          }
          return (
            <button
              key={i}
              onClick={() => slot && returnToPool(i)}
              className={`w-12 h-14 sm:w-14 sm:h-16 rounded-xl flex items-center justify-center text-2xl font-bold border-b-4 transition-all transform hover:-translate-y-1
                ${
                  slot
                    ? 'bg-orange-500 text-white border-orange-700 shadow-lg'
                    : 'bg-white/50 border-2 border-dashed border-gray-300 text-transparent'
                }`}
            >
              {slot?.char}
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap justify-center gap-3 mb-8 max-w-lg bg-black/10 p-6 rounded-2xl">
        {pool.map((item) => {
          const isUsed = slots.some((s) => s?.sourceId === item.id);
          return (
            <button
              key={item.id}
              onClick={() => !isUsed && moveToSlot(item)}
              disabled={isUsed}
              className={`w-12 h-14 sm:w-14 sm:h-16 rounded-xl flex items-center justify-center text-2xl font-bold border-b-4 transition-all shadow-md
                ${
                  isUsed
                    ? 'opacity-0 scale-75'
                    : 'bg-blue-500 text-white border-blue-700 hover:bg-blue-400 hover:scale-105 active:scale-95'
                }`}
            >
              {item.char}
            </button>
          );
        })}
      </div>

      <button
        onClick={handleCheck}
        disabled={!isFull}
        className={`px-12 py-4 rounded-full text-2xl font-black shadow-xl transition-all transform
          ${
            isFull
              ? 'bg-green-500 hover:bg-green-400 text-white border-b-8 border-green-700 hover:scale-105 active:scale-95 active:translate-y-1'
              : 'bg-gray-300 text-gray-500 border-b-8 border-gray-400 cursor-not-allowed'
          }`}
      >
        檢查 CHECK
      </button>
    </div>
  );
};

// --- Main App Component ---
export default function App() {
  const [user, setUser] = useState<any>(null);
  const [gameState, setGameState] = useState<GameState>('LOGIN');

  const [studentId, setStudentId] = useState('');
  const [currentWordIndex, setCurrentWordIndex] = useState(0);
  const [score, setScore] = useState(0);
  const [mistakes, setMistakes] = useState<Set<number>>(new Set());
  const [adminRecords, setAdminRecords] = useState<StudentResult[]>([]);

  // UI State
  const [showAdminLogin, setShowAdminLogin] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [adminPassword, setAdminPassword] = useState('');
  const [loginError, setLoginError] = useState('');

  // Auth Init
  useEffect(() => {
    const initAuth = async () => {
      try {
        // @ts-ignore
        if (
          typeof __initial_auth_token !== 'undefined' &&
          __initial_auth_token
        ) {
          // @ts-ignore
          await signInWithCustomToken(auth, __initial_auth_token);
        } else {
          await signInAnonymously(auth);
        }
      } catch (err) {
        console.error('Auth Error:', err);
      }
    };
    initAuth();
    const unsubscribe = onAuthStateChanged(auth, setUser);
    return () => unsubscribe();
  }, []);

  // Data Sync
  useEffect(() => {
    if (!user) return;
    // 修正路徑問題：確保路徑結構正確 'artifacts/{appId}/public/data/game_results'
    const safeAppId = appId.replace(/\//g, '_'); // 再次確保不含斜線
    const q = query(
      collection(db, 'artifacts', safeAppId, 'public', 'data', 'game_results'),
      orderBy('timestamp', 'desc')
    );
    return onSnapshot(
      q,
      (snapshot) => {
        const records = snapshot.docs.map(
          (doc) => ({ id: doc.id, ...doc.data() } as StudentResult)
        );
        setAdminRecords(records);
      },
      (err) => {
        console.error('Firestore Error:', err);
      }
    );
  }, [user]);

  // Game Logic
  const handleStartGame = () => {
    if (!studentId.trim()) return;
    playSound('click');
    setScore(0);
    setCurrentWordIndex(0);
    setMistakes(new Set());
    setGameState('PLAYING');
  };

  const handleWordCorrect = (firstTry: boolean) => {
    if (!firstTry) {
      setMistakes((prev) => new Set(prev).add(GAME_WORDS[currentWordIndex].id));
    }
    setTimeout(() => {
      setGameState('SLOT_MACHINE');
    }, 1000);
  };

  const handleSlotComplete = (points: number) => {
    const newScore = score + points;
    setScore(newScore);
    if (currentWordIndex < GAME_WORDS.length - 1) {
      setCurrentWordIndex((prev) => prev + 1);
      setGameState('PLAYING');
    } else {
      finishGame(newScore);
    }
  };

  const finishGame = async (finalScore: number) => {
    setGameState('SUMMARY');
    playSound('win');

    const correctWordsList = GAME_WORDS.filter((w) => !mistakes.has(w.id)).map(
      (w) => w.word
    );
    const incorrectWordsList = GAME_WORDS.filter((w) => mistakes.has(w.id)).map(
      (w) => w.word
    );

    if (user && studentId) {
      try {
        // 修正寫入路徑
        const safeAppId = appId.replace(/\//g, '_');
        await addDoc(
          collection(
            db,
            'artifacts',
            safeAppId,
            'public',
            'data',
            'game_results'
          ),
          {
            studentId,
            totalScore: finalScore,
            correctWords: correctWordsList,
            incorrectWords: incorrectWordsList,
            timestamp: serverTimestamp(),
          }
        );
      } catch (e) {
        console.error('Save error', e);
      }
    }
  };

  const handleAdminLoginSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (adminPassword === '1234') {
      playSound('correct');
      setGameState('ADMIN');
      setShowAdminLogin(false);
      setAdminPassword('');
      setLoginError('');
    } else {
      playSound('wrong');
      setLoginError('密碼錯誤 (Wrong Password)');
    }
  };

  const clearAllRecords = async () => {
    setShowDeleteConfirm(false);
    playSound('delete');
    try {
      // 修正刪除路徑
      const safeAppId = appId.replace(/\//g, '_');
      const q = query(
        collection(db, 'artifacts', safeAppId, 'public', 'data', 'game_results')
      );
      const snapshot = await getDocs(q);
      const batch = writeBatch(db);
      snapshot.docs.forEach((doc) => batch.delete(doc.ref));
      await batch.commit();
    } catch (e) {
      console.error('Delete error', e);
    }
  };

  // Render Helpers
  const renderLogin = () => (
    <div className="flex flex-col items-center justify-center min-h-screen p-4 relative overflow-hidden">
      {/* Background decoration */}
      <div className="absolute inset-0 bg-gradient-to-br from-blue-400 to-purple-500 opacity-20 z-0"></div>

      <div className="bg-white/95 backdrop-blur-xl p-10 rounded-3xl shadow-2xl max-w-md w-full text-center border-8 border-blue-400 relative z-10 animate-fade-in-up">
        <div className="mb-6 inline-block p-4 bg-blue-100 rounded-full text-blue-600 shadow-inner">
          <Gamepad size={48} />
        </div>
        <h1 className="text-5xl font-black text-transparent bg-clip-text bg-gradient-to-r from-blue-600 to-purple-600 mb-2">
          WORD ARCADE
        </h1>
        <p className="text-gray-500 font-bold tracking-wide uppercase mb-8">
          Interactive Learning
        </p>

        <div className="space-y-4">
          <div className="relative group">
            <User
              className="absolute left-4 top-4 text-gray-400 group-focus-within:text-blue-500 transition-colors"
              size={24}
            />
            <input
              type="text"
              placeholder="輸入學號 Enter Student ID"
              className="w-full pl-12 pr-4 py-4 rounded-xl border-4 border-gray-100 focus:border-blue-400 focus:ring-4 focus:ring-blue-100 transition-all text-xl font-bold text-gray-700 outline-none bg-gray-50"
              value={studentId}
              onChange={(e) => setStudentId(e.target.value)}
            />
          </div>
          <button
            onClick={handleStartGame}
            className="w-full bg-gradient-to-r from-blue-500 to-indigo-600 hover:from-blue-600 hover:to-indigo-700 text-white font-black py-4 rounded-xl shadow-lg transform transition-all hover:scale-105 active:scale-95 flex items-center justify-center gap-2 text-2xl border-b-4 border-blue-800"
          >
            <Play size={24} fill="currentColor" /> START
          </button>
          <div className="pt-6 mt-2 border-t border-gray-100">
            <button
              onClick={() => {
                playSound('click');
                setShowAdminLogin(true);
              }}
              className="text-gray-400 hover:text-blue-500 text-sm flex items-center justify-center gap-1 w-full font-bold transition-colors group"
            >
              <Lock size={16} className="group-hover:text-blue-500" /> TEACHER
              ADMIN
            </button>
          </div>
        </div>
      </div>

      {showAdminLogin && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-white p-8 rounded-3xl shadow-2xl w-full max-w-sm border-4 border-gray-100 animate-zoom-in">
            <div className="flex justify-between items-center mb-6">
              <h3 className="text-xl font-bold text-gray-700 flex items-center gap-2">
                <Lock size={20} /> Teacher Access
              </h3>
              <button
                onClick={() => setShowAdminLogin(false)}
                className="text-gray-400 hover:text-red-500 transition-colors"
              >
                <X size={24} />
              </button>
            </div>
            <form onSubmit={handleAdminLoginSubmit}>
              <input
                type="password"
                placeholder="Password (1234)"
                autoFocus
                className={`w-full px-4 py-3 rounded-xl border-2 outline-none text-lg mb-4 transition-all ${
                  loginError
                    ? 'border-red-500 bg-red-50'
                    : 'border-gray-300 focus:border-blue-500'
                }`}
                value={adminPassword}
                onChange={(e) => setAdminPassword(e.target.value)}
              />
              {loginError && (
                <p className="text-red-500 text-sm font-bold mb-4">
                  {loginError}
                </p>
              )}
              <button
                type="submit"
                className="w-full bg-gray-800 hover:bg-gray-900 text-white font-bold py-3 rounded-xl transition-all shadow-lg"
              >
                Login
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );

  const renderPlaying = () => (
    <div className="min-h-screen flex flex-col p-4 items-center relative overflow-hidden">
      {/* Background */}
      <div className="absolute inset-0 bg-gradient-to-br from-indigo-50 to-blue-100 z-0"></div>

      <div className="w-full max-w-4xl flex justify-between items-center mb-6 bg-white/90 backdrop-blur-md p-4 rounded-2xl shadow-lg relative z-10 border border-white/50">
        <div className="flex items-center gap-2">
          <div className="bg-blue-100 p-2 rounded-lg text-blue-600">
            <User size={20} />
          </div>
          <span className="font-bold text-gray-700 text-lg">{studentId}</span>
        </div>
        <div className="flex items-center gap-2 bg-yellow-50 px-4 py-2 rounded-xl border border-yellow-200">
          <Trophy className="text-yellow-500" fill="currentColor" />
          <span className="font-black text-2xl text-yellow-600">
            {score.toString().padStart(4, '0')}
          </span>
        </div>
        <div className="bg-gray-100 px-4 py-2 rounded-full text-sm font-bold text-gray-500 border border-gray-200">
          LEVEL {currentWordIndex + 1} / {GAME_WORDS.length}
        </div>
      </div>
      <div className="flex-1 w-full flex items-center justify-center relative z-10">
        <SpellingGame
          wordData={GAME_WORDS[currentWordIndex]}
          onCorrect={handleWordCorrect}
        />
      </div>
    </div>
  );

  const renderSummary = () => (
    <div className="min-h-screen flex items-center justify-center p-4 bg-gradient-to-br from-purple-500 to-indigo-600">
      <div className="bg-white/95 backdrop-blur-xl p-8 rounded-[2rem] shadow-2xl max-w-md w-full text-center border-8 border-yellow-400 animate-zoom-in">
        <div className="bg-yellow-400 -mx-8 -mt-8 p-6 mb-8">
          <h2 className="text-5xl font-black text-white drop-shadow-md">
            GAME OVER
          </h2>
          <p className="text-yellow-800 font-bold text-lg opacity-75 mt-2">
            Amazing Job!
          </p>
        </div>

        <div className="bg-gray-50 rounded-2xl p-6 border-2 border-dashed border-gray-200 mb-8">
          <p className="text-gray-400 text-sm uppercase tracking-widest font-bold mb-2">
            Final Score
          </p>
          <p className="text-7xl font-black text-transparent bg-clip-text bg-gradient-to-b from-yellow-400 to-orange-500">
            {score}
          </p>
        </div>

        <button
          onClick={() => {
            playSound('click');
            setStudentId('');
            setGameState('LOGIN');
          }}
          className="w-full bg-blue-500 hover:bg-blue-600 text-white py-4 rounded-xl font-black flex items-center justify-center gap-2 text-xl shadow-lg border-b-4 border-blue-700 active:border-b-0 active:translate-y-1 transition-all"
        >
          <RotateCcw size={24} /> PLAY AGAIN
        </button>
      </div>
    </div>
  );

  const renderAdmin = () => (
    <div className="min-h-screen bg-gray-50 p-4 md:p-8">
      <div className="max-w-5xl mx-auto">
        <div className="flex justify-between items-center mb-8">
          <h1 className="text-3xl font-black text-gray-800 flex items-center gap-3">
            <div className="bg-blue-600 text-white p-2 rounded-xl shadow-md">
              <Settings size={24} />
            </div>
            Teacher Dashboard
          </h1>
          <div className="flex gap-3">
            <button
              onClick={() => setShowDeleteConfirm(true)}
              className="bg-white text-red-500 hover:bg-red-50 hover:text-red-600 px-4 py-2 rounded-xl font-bold flex items-center gap-2 shadow-sm border border-gray-200 transition-all"
            >
              <Trash2 size={18} /> Clear Data
            </button>
            <button
              onClick={() => {
                playSound('click');
                setGameState('LOGIN');
              }}
              className="bg-gray-800 text-white hover:bg-gray-700 px-6 py-2 rounded-xl font-bold shadow-md transition-all"
            >
              Exit
            </button>
          </div>
        </div>

        <div className="bg-white rounded-2xl shadow-xl overflow-hidden border border-gray-200">
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead className="bg-gray-50 border-b-2 border-gray-100">
                <tr>
                  <th className="p-4 px-6 text-sm font-bold text-gray-400 uppercase tracking-wider">
                    Time
                  </th>
                  <th className="p-4 px-6 text-sm font-bold text-gray-400 uppercase tracking-wider">
                    Student ID
                  </th>
                  <th className="p-4 px-6 text-sm font-bold text-gray-400 uppercase tracking-wider">
                    Score
                  </th>
                  <th className="p-4 px-6 text-sm font-bold text-gray-400 uppercase tracking-wider">
                    Details
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {adminRecords.length === 0 ? (
                  <tr>
                    <td
                      colSpan={4}
                      className="p-8 text-center text-gray-400 font-medium"
                    >
                      No records found.
                    </td>
                  </tr>
                ) : (
                  adminRecords.map((r) => (
                    <tr
                      key={r.id}
                      className="hover:bg-blue-50/50 transition-colors"
                    >
                      <td className="p-4 px-6 text-sm text-gray-500 font-medium">
                        {r.timestamp?.seconds
                          ? new Date(r.timestamp.seconds * 1000).toLocaleString(
                              'zh-TW',
                              {
                                month: 'numeric',
                                day: 'numeric',
                                hour: '2-digit',
                                minute: '2-digit',
                              }
                            )
                          : '-'}
                      </td>
                      <td className="p-4 px-6 font-bold text-gray-800 text-lg">
                        {r.studentId}
                      </td>
                      <td className="p-4 px-6">
                        <span className="inline-block bg-yellow-100 text-yellow-700 px-3 py-1 rounded-full font-bold shadow-sm border border-yellow-200">
                          {r.totalScore}
                        </span>
                      </td>
                      <td className="p-4 px-6 text-sm">
                        <div className="flex gap-2 text-xs">
                          <span className="text-green-600 font-bold bg-green-50 px-2 py-1 rounded border border-green-100 flex items-center gap-1">
                            <CheckCircle size={12} /> {r.correctWords.length}
                          </span>
                          {r.incorrectWords.length > 0 && (
                            <span className="text-red-500 font-bold bg-red-50 px-2 py-1 rounded border border-red-100 flex items-center gap-1">
                              <XCircle size={12} /> {r.incorrectWords.length}
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {showDeleteConfirm && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-white p-8 rounded-3xl shadow-2xl max-w-md w-full animate-zoom-in">
            <h3 className="text-xl font-bold text-red-600 mb-2 flex items-center gap-2">
              <Trash2 /> Confirm Deletion
            </h3>
            <p className="text-gray-600 mb-6">
              Are you sure you want to delete ALL student records? This action
              cannot be undone.
            </p>
            <div className="flex gap-3">
              <button
                onClick={() => setShowDeleteConfirm(false)}
                className="flex-1 border-2 border-gray-200 py-3 rounded-xl font-bold text-gray-500 hover:bg-gray-50 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={clearAllRecords}
                className="flex-1 bg-red-500 hover:bg-red-600 text-white py-3 rounded-xl font-bold shadow-lg transition-colors"
              >
                Delete All
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <>
      <style>{`
        @keyframes shake { 0%, 100% { transform: translateX(0); } 25% { transform: translateX(-6px); } 75% { transform: translateX(6px); } }
        .animate-shake { animation: shake 0.4s cubic-bezier(.36,.07,.19,.97) both; }
        @keyframes zoom-in { from { opacity: 0; transform: scale(0.95); } to { opacity: 1; transform: scale(1); } }
        .animate-zoom-in { animation: zoom-in 0.3s cubic-bezier(0.16, 1, 0.3, 1); }
        @keyframes fade-in-up { from { opacity: 0; transform: translateY(20px); } to { opacity: 1; transform: translateY(0); } }
        .animate-fade-in-up { animation: fade-in-up 0.5s ease-out; }
      `}</style>
      {gameState === 'LOGIN' && renderLogin()}
      {gameState === 'PLAYING' && renderPlaying()}
      {gameState === 'SLOT_MACHINE' && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center p-4 z-50 backdrop-blur-sm animate-fade-in-up">
          <div className="w-full max-w-lg">
            <SlotMachine onComplete={handleSlotComplete} />
          </div>
        </div>
      )}
      {gameState === 'SUMMARY' && renderSummary()}
      {gameState === 'ADMIN' && renderAdmin()}
    </>
  );
}
