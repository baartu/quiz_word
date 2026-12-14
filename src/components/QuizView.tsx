'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Award,
  BookOpen,
  BrainCircuit,
  CheckCircle2,
  FileText,
  Info,
  Keyboard,
  ListChecks,
  Loader2,
  RotateCcw,
  Sparkles,
  XCircle,
} from 'lucide-react';
import type {
  PdfSourceRecord,
  QuizAnswerInput,
  QuizDirection,
  QuizMode,
  QuizQuestion,
  QuizQuestionResult,
  QuizSessionStartRequest,
  QuizSessionStartResponse,
  QuizSubmitResponse,
} from '@/types/vocab';
import { extractApiError, isTypingAnswerMatch } from './utils';

interface QuizViewProps {
  pdfs: PdfSourceRecord[];
  preselectedPdfId: string | null;
  onClearPreselectedPdf: () => void;
  onQuizCompleted: () => Promise<void>;
  onGoToUpload: () => void;
}

type QuizPhase = 'setup' | 'active' | 'summary';

const QUESTION_COUNT_OPTIONS: { label: string; value: number }[] = [
  { label: '5 Soru', value: 5 },
  { label: '10 Soru', value: 10 },
  { label: '15 Soru', value: 15 },
  { label: '20 Soru', value: 20 },
  { label: 'Tümü', value: 9999 },
];

export default function QuizView({
  pdfs,
  preselectedPdfId,
  onClearPreselectedPdf,
  onQuizCompleted,
  onGoToUpload,
}: QuizViewProps) {
  const [phase, setPhase] = useState<QuizPhase>('setup');

  // Setup state
  const [sourceMode, setSourceMode] = useState<'all' | 'specific'>('all');
  const [selectedPdfIds, setSelectedPdfIds] = useState<string[]>([]);
  const [direction, setDirection] = useState<QuizDirection>('en-tr');
  const [mode, setMode] = useState<QuizMode>('multiple-choice');
  const [questionCount, setQuestionCount] = useState<number>(10);

  const [isStarting, setIsStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);

  // Active session state
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [isPracticeRetry, setIsPracticeRetry] = useState(false);
  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<QuizAnswerInput[]>([]);

  // Per-question interaction state
  const [typingInput, setTypingInput] = useState('');
  const [currentFeedback, setCurrentFeedback] = useState<{
    userAnswer: string;
    isCorrect: boolean;
  } | null>(null);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Summary state
  const [summary, setSummary] = useState<QuizSubmitResponse | null>(null);

  const typingInputRef = useRef<HTMLInputElement | null>(null);

  // Apply preselected PDF from "Bu PDF ile Quiz Başlat"
  useEffect(() => {
    if (preselectedPdfId) {
      setSourceMode('specific');
      setSelectedPdfIds([preselectedPdfId]);
      setPhase('setup');
      setStartError(null);
      onClearPreselectedPdf();
    }
  }, [preselectedPdfId, onClearPreselectedPdf]);

  // Focus typing input on new question
  useEffect(() => {
    if (phase === 'active' && !currentFeedback) {
      const currentQ = questions[currentIndex];
      if (currentQ?.mode === 'typing') {
        typingInputRef.current?.focus();
      }
    }
  }, [phase, currentIndex, currentFeedback, questions]);

  const currentQuestion = questions[currentIndex] ?? null;

  const togglePdfSelection = (pdfId: string) => {
    setSelectedPdfIds((prev) =>
      prev.includes(pdfId)
        ? prev.filter((id) => id !== pdfId)
        : [...prev, pdfId]
    );
  };

  const handleStartQuiz = async () => {
    if (sourceMode === 'specific' && selectedPdfIds.length === 0) {
      setStartError('Lütfen en az bir PDF kaynağı seçin veya "Tüm Kelimeler" seçeneğini kullanın.');
      return;
    }

    setIsStarting(true);
    setStartError(null);

    try {
      const payload: QuizSessionStartRequest = {
        sourcePdfIds: sourceMode === 'all' ? 'all' : selectedPdfIds,
        direction,
        mode,
        questionCount,
      };

      const response = await fetch('/api/quiz/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        const msg = await extractApiError(
          response,
          'Quiz başlatılırken bir hata oluştu.'
        );
        setStartError(msg);
        return;
      }

      const data = (await response.json()) as QuizSessionStartResponse;
      if (!data.questions || data.questions.length === 0) {
        setStartError('Seçilen kaynaklarda quiz için uygun kelime bulunamadı.');
        return;
      }

      setSessionId(data.sessionId);
      setIsPracticeRetry(false);
      setQuestions(data.questions);
      setCurrentIndex(0);
      setAnswers([]);
      setTypingInput('');
      setCurrentFeedback(null);
      setSummary(null);
      setSubmitError(null);
      setPhase('active');
    } catch {
      setStartError('Quiz başlatılırken ağ hatası oluştu.');
    } finally {
      setIsStarting(false);
    }
  };

  const recordAnswer = (userAnswer: string) => {
    if (!currentQuestion || currentFeedback) return;

    const trimmed = userAnswer.trim();
    const isCorrect =
      currentQuestion.mode === 'multiple-choice'
        ? trimmed === currentQuestion.correctAnswer
        : isTypingAnswerMatch(trimmed, currentQuestion.correctAnswer);

    setCurrentFeedback({
      userAnswer: trimmed,
      isCorrect,
    });

    setAnswers((prev) => [
      ...prev,
      {
        questionId: currentQuestion.questionId,
        wordId: currentQuestion.wordId,
        userAnswer: trimmed,
        direction: currentQuestion.direction,
      },
    ]);
  };

  const handleNextOrFinish = async () => {
    if (!currentFeedback) return;

    const isLastQuestion = currentIndex >= questions.length - 1;
    if (!isLastQuestion) {
      setCurrentIndex((prev) => prev + 1);
      setTypingInput('');
      setCurrentFeedback(null);
      return;
    }

    // Finish quiz
    if (isPracticeRetry || !sessionId) {
      const localResults: QuizQuestionResult[] = questions.map((q) => {
        const ans = answers.find((a) => a.questionId === q.questionId);
        const userAns = ans?.userAnswer ?? '';
        const isCorrect =
          q.mode === 'multiple-choice'
            ? userAns === q.correctAnswer
            : isTypingAnswerMatch(userAns, q.correctAnswer);
        return {
          questionId: q.questionId,
          wordId: q.wordId,
          prompt: q.prompt,
          correctAnswer: q.correctAnswer,
          userAnswer: userAns,
          isCorrect,
          direction: q.direction,
          sourcePdfNames: q.sourcePdfNames,
        };
      });
      const score = localResults.filter((r) => r.isCorrect).length;
      setSummary({
        sessionId: 'practice-retry',
        score,
        totalQuestions: localResults.length,
        accuracy:
          localResults.length > 0
            ? Math.round((score / localResults.length) * 100)
            : 0,
        results: localResults,
      });
      setPhase('summary');
      return;
    }

    setIsSubmitting(true);
    setSubmitError(null);

    try {
      const response = await fetch('/api/quiz/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId,
          answers,
        }),
      });

      if (!response.ok) {
        const msg = await extractApiError(
          response,
          'Quiz sonuçları kaydedilirken bir hata oluştu.'
        );
        setSubmitError(msg);
        return;
      }

      const result = (await response.json()) as QuizSubmitResponse;
      setSummary(result);
      setPhase('summary');
      await onQuizCompleted();
    } catch {
      setSubmitError('Sonuçlar gönderilirken ağ hatası oluştu.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Keyboard shortcuts during Active Quiz: 1-4 for MC options, Enter to advance
  useEffect(() => {
    if (phase !== 'active' || !currentQuestion) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (currentFeedback) {
        if (e.key === 'Enter' && !isSubmitting) {
          e.preventDefault();
          void handleNextOrFinish();
        }
        return;
      }

      if (
        currentQuestion.mode === 'multiple-choice' &&
        currentQuestion.options &&
        ['1', '2', '3', '4'].includes(e.key)
      ) {
        const idx = Number(e.key) - 1;
        const chosen = currentQuestion.options[idx];
        if (chosen !== undefined) {
          e.preventDefault();
          recordAnswer(chosen);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  });

  const handleRetryWrong = () => {
    if (!summary) return;
    const wrongIds = new Set(
      summary.results.filter((r) => !r.isCorrect).map((r) => r.questionId)
    );
    const wrongQuestions = questions.filter((q) => wrongIds.has(q.questionId));
    if (wrongQuestions.length === 0) return;

    setIsPracticeRetry(true);
    setSessionId(null);
    setQuestions(wrongQuestions);
    setCurrentIndex(0);
    setAnswers([]);
    setTypingInput('');
    setCurrentFeedback(null);
    setSummary(null);
    setSubmitError(null);
    setPhase('active');
  };

  const resetToSetup = () => {
    setPhase('setup');
    setSessionId(null);
    setQuestions([]);
    setAnswers([]);
    setCurrentFeedback(null);
    setSummary(null);
    setStartError(null);
    setSubmitError(null);
  };

  // =========================
  // PHASE 1: SETUP PANEL
  // =========================
  if (phase === 'setup') {
    const totalWordPool =
      sourceMode === 'all'
        ? pdfs.reduce((acc, p) => acc + p.wordCount, 0)
        : pdfs
            .filter((p) => selectedPdfIds.includes(p.id))
            .reduce((acc, p) => acc + p.wordCount, 0);

    return (
      <div className="mx-auto max-w-3xl space-y-6">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
          <div className="mb-6 flex items-start justify-between gap-4">
            <div>
              <h2 className="text-xl font-semibold text-slate-900">
                Quiz Ayarları
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                Çalışmak istediğiniz PDF kaynaklarını, soru yönünü ve quiz
                modunu seçerek başlayın.
              </p>
            </div>
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
              <BrainCircuit className="h-6 w-6" />
            </div>
          </div>

          {/* Info Banner */}
          <div className="mb-6 flex items-start gap-3 rounded-xl border border-indigo-200/80 bg-indigo-50/60 px-4 py-3 text-xs leading-relaxed text-indigo-950">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
            <p>
              <strong>Akıllı Önceliklendirme:</strong> Daha önce yanlış
              cevapladığınız kelimeler otomatik olarak daha sık sorulur.
              İstatistikleriniz <strong>yalnızca quiz tamamlandığında</strong>{' '}
              veritabanına kaydedilir; yarıda bırakılan oturumlar istatistikleri
              etkilemez.
            </p>
          </div>

          <div className="space-y-6">
            {/* 1. Source Selection */}
            <div>
              <label className="mb-2.5 block text-sm font-semibold text-slate-800">
                1. Kaynak Seçimi
              </label>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => setSourceMode('all')}
                  className={`flex items-center justify-between rounded-xl border px-4 py-3 text-left transition ${
                    sourceMode === 'all'
                      ? 'border-indigo-600 bg-indigo-50/70 ring-2 ring-indigo-100'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      Tüm Kelimeler
                    </p>
                    <p className="text-xs text-slate-500">
                      Tüm PDF ve manuel kelimeler dahil
                    </p>
                  </div>
                  <BookOpen
                    className={`h-4 w-4 ${
                      sourceMode === 'all'
                        ? 'text-indigo-600'
                        : 'text-slate-400'
                    }`}
                  />
                </button>

                <button
                  type="button"
                  onClick={() => setSourceMode('specific')}
                  className={`flex items-center justify-between rounded-xl border px-4 py-3 text-left transition ${
                    sourceMode === 'specific'
                      ? 'border-indigo-600 bg-indigo-50/70 ring-2 ring-indigo-100'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      Belirli PDF&apos;leri Seç
                    </p>
                    <p className="text-xs text-slate-500">
                      {selectedPdfIds.length > 0
                        ? `${selectedPdfIds.length} PDF seçili`
                        : 'Bir veya birden fazla PDF'}
                    </p>
                  </div>
                  <FileText
                    className={`h-4 w-4 ${
                      sourceMode === 'specific'
                        ? 'text-indigo-600'
                        : 'text-slate-400'
                    }`}
                  />
                </button>
              </div>

              {sourceMode === 'specific' && (
                <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5">
                  {pdfs.length === 0 ? (
                    <div className="flex items-center justify-between text-xs text-slate-600">
                      <span>Henüz yüklü PDF bulunmuyor.</span>
                      <button
                        type="button"
                        onClick={onGoToUpload}
                        className="font-semibold text-indigo-600 hover:underline"
                      >
                        PDF Yükle →
                      </button>
                    </div>
                  ) : (
                    <div className="grid gap-2 sm:grid-cols-2">
                      {pdfs.map((pdf) => {
                        const checked = selectedPdfIds.includes(pdf.id);
                        return (
                          <label
                            key={pdf.id}
                            className={`flex cursor-pointer items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs transition ${
                              checked
                                ? 'border-indigo-400 bg-white text-indigo-950 shadow-2xs'
                                : 'border-slate-200 bg-white/70 text-slate-700 hover:bg-white'
                            }`}
                          >
                            <span className="flex min-w-0 items-center gap-2">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => togglePdfSelection(pdf.id)}
                                className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                              />
                              <span className="truncate font-medium">
                                {pdf.name}
                              </span>
                            </span>
                            <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                              {pdf.wordCount}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* 2. Direction */}
            <div>
              <label className="mb-2.5 block text-sm font-semibold text-slate-800">
                2. Soru Yönü
              </label>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                {(
                  [
                    {
                      id: 'en-tr',
                      title: 'İngilizce → Türkçe',
                      desc: 'Anlamını bul',
                    },
                    {
                      id: 'tr-en',
                      title: 'Türkçe → İngilizce',
                      desc: 'Kelimeyi hatırla',
                    },
                    {
                      id: 'mixed',
                      title: 'Karışık',
                      desc: 'Her iki yönden',
                    },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setDirection(opt.id)}
                    className={`rounded-xl border px-3.5 py-2.5 text-left transition ${
                      direction === opt.id
                        ? 'border-indigo-600 bg-indigo-50/70 ring-2 ring-indigo-100'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <p className="text-sm font-semibold text-slate-900">
                      {opt.title}
                    </p>
                    <p className="text-xs text-slate-500">{opt.desc}</p>
                  </button>
                ))}
              </div>
            </div>

            {/* 3. Quiz Mode */}
            <div>
              <label className="mb-2.5 block text-sm font-semibold text-slate-800">
                3. Quiz Modu
              </label>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => setMode('multiple-choice')}
                  className={`flex items-center gap-3 rounded-xl border px-4 py-3 text-left transition ${
                    mode === 'multiple-choice'
                      ? 'border-indigo-600 bg-indigo-50/70 ring-2 ring-indigo-100'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <ListChecks
                    className={`h-5 w-5 shrink-0 ${
                      mode === 'multiple-choice'
                        ? 'text-indigo-600'
                        : 'text-slate-400'
                    }`}
                  />
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      Çoktan Seçmeli (4 Şık)
                    </p>
                    <p className="text-xs text-slate-500">
                      1-4 klavye kısayolları ile hızlı cevaplama
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setMode('typing')}
                  className={`flex items-center gap-3 rounded-xl border px-4 py-3 text-left transition ${
                    mode === 'typing'
                      ? 'border-indigo-600 bg-indigo-50/70 ring-2 ring-indigo-100'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <Keyboard
                    className={`h-5 w-5 shrink-0 ${
                      mode === 'typing' ? 'text-indigo-600' : 'text-slate-400'
                    }`}
                  />
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      Yazarak Cevaplama
                    </p>
                    <p className="text-xs text-slate-500">
                      Anlamlardan herhangi birini yazmak yeterlidir
                    </p>
                  </div>
                </button>
              </div>
            </div>

            {/* 4. Question Count */}
            <div>
              <label className="mb-2.5 block text-sm font-semibold text-slate-800">
                4. Soru Sayısı
              </label>
              <div className="flex flex-wrap gap-2">
                {QUESTION_COUNT_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setQuestionCount(opt.value)}
                    className={`rounded-xl border px-4 py-2 text-sm font-medium transition ${
                      questionCount === opt.value
                        ? 'border-indigo-600 bg-indigo-600 text-white shadow-xs'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              {sourceMode === 'specific' && selectedPdfIds.length > 0 && (
                <p className="mt-2 text-xs text-slate-500">
                  Seçili kaynaklarda yaklaşık {totalWordPool} kelime bağlantısı
                  mevcut.
                </p>
              )}
            </div>
          </div>

          {startError && (
            <div className="mt-6 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              <span>{startError}</span>
            </div>
          )}

          <div className="mt-7 flex justify-end border-t border-slate-100 pt-5">
            <button
              type="button"
              onClick={handleStartQuiz}
              disabled={isStarting}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isStarting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Quiz Hazırlanıyor...
                </>
              ) : (
                <>
                  Quizi Başlat
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // =========================
  // PHASE 2: ACTIVE QUIZ PANEL
  // =========================
  if (phase === 'active' && currentQuestion) {
    const progressPct = Math.round(
      ((currentIndex + (currentFeedback ? 1 : 0)) / questions.length) * 100
    );
    const isLastQuestion = currentIndex >= questions.length - 1;

    return (
      <div className="mx-auto max-w-2xl space-y-5">
        {/* Progress Header */}
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold text-slate-800 tabular-nums">
              Soru {currentIndex + 1} / {questions.length}
            </span>
            {isPracticeRetry && (
              <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-900">
                Alıştırma Tekrarı (İstatistiklere işlenmez)
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={resetToSetup}
            className="text-xs font-medium text-slate-500 hover:text-rose-600"
          >
            Quizi İptal Et
          </button>
        </div>

        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
          <div
            className="h-full rounded-full bg-indigo-600 transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        {/* Centered Question Card */}
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          {/* Metadata pills */}
          <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700">
                {currentQuestion.direction === 'en-tr'
                  ? 'İngilizce → Türkçe'
                  : 'Türkçe → İngilizce'}
              </span>
              {currentQuestion.partOfSpeech && (
                <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">
                  {currentQuestion.partOfSpeech}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {currentQuestion.sourcePdfNames.map((pdfName) => (
                <span
                  key={pdfName}
                  className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-600"
                >
                  <FileText className="h-3 w-3 text-slate-400" />
                  {pdfName}
                </span>
              ))}
            </div>
          </div>

          {/* Prompt */}
          <div className="my-6 text-center">
            <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
              {currentQuestion.direction === 'en-tr'
                ? 'Türkçe karşılığı nedir?'
                : 'İngilizce kelimesi nedir?'}
            </p>
            <h3 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              {currentQuestion.prompt}
            </h3>
          </div>

          {/* Interaction Area */}
          {currentQuestion.mode === 'multiple-choice' &&
          currentQuestion.options ? (
            <div className="mt-6 grid gap-3">
              {currentQuestion.options.map((option, idx) => {
                const isChosen = currentFeedback?.userAnswer === option;
                const isCorrectOpt = option === currentQuestion.correctAnswer;

                let btnStyle =
                  'border-slate-200 bg-white text-slate-800 hover:border-indigo-300 hover:bg-indigo-50/40';
                if (currentFeedback) {
                  if (isCorrectOpt) {
                    btnStyle =
                      'border-emerald-500 bg-emerald-50 text-emerald-950 ring-2 ring-emerald-200';
                  } else if (isChosen && !isCorrectOpt) {
                    btnStyle =
                      'border-rose-400 bg-rose-50 text-rose-950 ring-2 ring-rose-200';
                  } else {
                    btnStyle = 'border-slate-200 bg-slate-50/60 text-slate-400';
                  }
                }

                return (
                  <button
                    key={`${currentQuestion.questionId}-opt-${idx}`}
                    type="button"
                    disabled={!!currentFeedback}
                    onClick={() => recordAnswer(option)}
                    className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3.5 text-left text-sm font-medium transition ${btnStyle}`}
                  >
                    <span className="flex items-center gap-3">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-current/20 bg-white/70 text-xs font-semibold tabular-nums">
                        {idx + 1}
                      </span>
                      <span>{option}</span>
                    </span>
                    {currentFeedback && isCorrectOpt && (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                    )}
                    {currentFeedback && isChosen && !isCorrectOpt && (
                      <XCircle className="h-4 w-4 shrink-0 text-rose-600" />
                    )}
                  </button>
                );
              })}
              {!currentFeedback && (
                <p className="mt-1 text-center text-xs text-slate-400">
                  İpucu: Klavyeden 1–4 tuşları ile şık seçebilirsiniz.
                </p>
              )}
            </div>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!currentFeedback && typingInput.trim()) {
                  recordAnswer(typingInput);
                } else if (currentFeedback && !isSubmitting) {
                  void handleNextOrFinish();
                }
              }}
              className="mt-6 space-y-3"
            >
              <div className="flex gap-2">
                <input
                  ref={typingInputRef}
                  type="text"
                  value={typingInput}
                  disabled={!!currentFeedback}
                  onChange={(e) => setTypingInput(e.target.value)}
                  placeholder="Cevabınızı yazın ve Enter'a basın..."
                  className="flex-1 rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 focus:outline-none disabled:bg-slate-50"
                />
                {!currentFeedback && (
                  <button
                    type="submit"
                    disabled={!typingInput.trim()}
                    className="rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Kontrol Et
                  </button>
                )}
              </div>
            </form>
          )}

          {/* Instant Feedback Banner */}
          {currentFeedback && (
            <div
              className={`mt-6 rounded-xl border p-4 ${
                currentFeedback.isCorrect
                  ? 'border-emerald-200 bg-emerald-50/90 text-emerald-950'
                  : 'border-rose-200 bg-rose-50/90 text-rose-950'
              }`}
            >
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                <div className="flex items-start gap-2.5">
                  {currentFeedback.isCorrect ? (
                    <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                  ) : (
                    <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
                  )}
                  <div>
                    <p className="text-sm font-semibold">
                      {currentFeedback.isCorrect
                        ? 'Doğru cevap!'
                        : 'Yanlış cevap'}
                    </p>
                    <p className="mt-0.5 text-sm">
                      Doğru karşılık:{' '}
                      <strong className="font-semibold">
                        {currentQuestion.correctAnswer}
                      </strong>
                    </p>
                    {currentQuestion.sourcePdfNames.length > 0 && (
                      <p className="mt-1 text-xs opacity-80">
                        Kaynak: {currentQuestion.sourcePdfNames.join(', ')}
                      </p>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleNextOrFinish}
                  disabled={isSubmitting}
                  className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:opacity-60"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Kaydediliyor...
                    </>
                  ) : isLastQuestion ? (
                    <>
                      {isPracticeRetry ? 'Özeti Gör' : 'Quizi Bitir & Kaydet'}
                      <Sparkles className="h-4 w-4" />
                    </>
                  ) : (
                    <>
                      Sonraki Soru
                      <ArrowRight className="h-4 w-4" />
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {submitError && (
            <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
              {submitError}
            </div>
          )}
        </div>
      </div>
    );
  }

  // =========================
  // PHASE 3: SUMMARY PANEL
  // =========================
  if (phase === 'summary' && summary) {
    const wrongCount = summary.results.filter((r) => !r.isCorrect).length;

    return (
      <div className="mx-auto max-w-3xl space-y-6">
        {/* Score Banner */}
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
          <div className="flex flex-col items-center justify-between gap-6 sm:flex-row">
            <div className="flex items-center gap-4">
              <div
                className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl ${
                  summary.accuracy >= 70
                    ? 'bg-emerald-50 text-emerald-600'
                    : 'bg-indigo-50 text-indigo-600'
                }`}
              >
                <Award className="h-7 w-7" />
              </div>
              <div>
                <h2 className="text-xl font-bold text-slate-900">
                  {isPracticeRetry
                    ? 'Yanlış Tekrarı Tamamlandı'
                    : 'Quiz Tamamlandı!'}
                </h2>
                <p className="mt-0.5 text-sm text-slate-600">
                  {summary.totalQuestions} sorudan{' '}
                  <strong className="font-semibold text-slate-900">
                    {summary.score}
                  </strong>{' '}
                  doğru cevap verdiniz.
                  {!isPracticeRetry &&
                    ' Kelime istatistikleriniz güncellendi.'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-4">
              <div className="rounded-2xl border border-slate-200 bg-slate-50 px-5 py-3 text-center">
                <p className="text-xs font-medium text-slate-500">Başarı</p>
                <p className="text-2xl font-bold tabular-nums text-indigo-700">
                  %{Math.round(summary.accuracy)}
                </p>
              </div>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap gap-3 border-t border-slate-100 pt-5">
            {wrongCount > 0 && (
              <button
                type="button"
                onClick={handleRetryWrong}
                className="inline-flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm font-semibold text-rose-700 transition hover:bg-rose-100"
              >
                <RotateCcw className="h-4 w-4" />
                Yanlışları Tekrarla ({wrongCount})
              </button>
            )}
            <button
              type="button"
              onClick={resetToSetup}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700"
            >
              <BrainCircuit className="h-4 w-4" />
              Yeni Quiz
            </button>
          </div>
        </div>

        {/* All Answered Items */}
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
          <div className="border-b border-slate-200 bg-slate-50/70 px-5 py-3.5">
            <h3 className="text-sm font-semibold text-slate-800">
              Soru Bazlı Sonuçlar ({summary.results.length})
            </h3>
          </div>
          <div className="divide-y divide-slate-100">
            {summary.results.map((item, idx) => (
              <div
                key={`${item.questionId}-${idx}`}
                className="flex flex-col justify-between gap-3 px-5 py-4 sm:flex-row sm:items-center"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {item.isCorrect ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                    ) : (
                      <XCircle className="h-4 w-4 shrink-0 text-rose-600" />
                    )}
                    <span className="font-semibold text-slate-900">
                      {item.prompt}
                    </span>
                    <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600">
                      {item.direction === 'en-tr' ? 'EN → TR' : 'TR → EN'}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pl-6 text-xs">
                    <span className="text-slate-600">
                      Doğru Cevap:{' '}
                      <strong className="font-semibold text-emerald-700">
                        {item.correctAnswer}
                      </strong>
                    </span>
                    {!item.isCorrect && (
                      <span className="text-rose-700">
                        Sizin Cevabınız:{' '}
                        <strong>{item.userAnswer || '(Boş)'}</strong>
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 pl-6 sm:pl-0">
                  {item.sourcePdfNames.map((pdfName) => (
                    <span
                      key={pdfName}
                      className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-600"
                    >
                      {pdfName}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return null;
}
