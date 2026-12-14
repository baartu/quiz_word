import crypto from 'node:crypto';
import { getDb, listWords } from '@/lib/db';
import type {
  QuizDirection,
  QuizMode,
  QuizQuestion,
  QuizQuestionResult,
  QuizSessionStartRequest,
  QuizSessionStartResponse,
  QuizSubmitRequest,
  QuizSubmitResponse,
  WordRecord,
} from '@/types/vocab';

const FALLBACK_TR_DISTRACTORS = [
  'erteleme, geciktirme',
  'önemli, kayda değer',
  'azaltmak, hafifletmek',
  'kaçınmak, uzak durmak',
  'teşvik etmek, özendirmek',
  'engel, mani',
  'uygulanabilir, makul',
  'yaygın, genel',
];

const FALLBACK_EN_DISTRACTORS = [
  'mitigate',
  'feasible',
  'ubiquitous',
  'reluctant',
  'enhance',
  'inevitable',
  'obstacle',
  'scarce',
];

interface QuizSessionRow {
  id: string;
  source_pdf_ids_json: string;
  direction: QuizDirection;
  mode: QuizMode;
  questions_json: string;
  status: string;
  score: number;
  total_questions: number;
  created_at: string;
  completed_at: string | null;
}

export function calculateWordWeight(word: {
  wrongCount: number;
  correctCount: number;
  streak: number;
}): number {
  const attempts = word.correctCount + word.wrongCount;
  const accuracyBonus =
    word.wrongCount > 0 && attempts > 0
      ? (1 - word.correctCount / attempts) * 2
      : 0;
  const weight =
    1 +
    word.wrongCount * 3 +
    accuracyBonus -
    Math.min(word.streak, 3) * 0.25;
  return Math.max(0.5, weight);
}

export function selectWeightedWords<
  T extends { wrongCount: number; correctCount: number; streak: number }
>(
  pool: T[],
  count: number,
  rng: () => number = Math.random
): T[] {
  if (pool.length === 0 || count <= 0) return [];
  const targetCount = Math.min(count, pool.length);
  const remaining = [...pool];
  const selected: T[] = [];

  for (let i = 0; i < targetCount; i++) {
    const weights = remaining.map((w) => calculateWordWeight(w));
    const totalWeight = weights.reduce((sum, w) => sum + w, 0);
    let threshold = rng() * totalWeight;
    let chosenIdx = remaining.length - 1;

    for (let j = 0; j < remaining.length; j++) {
      threshold -= weights[j];
      if (threshold <= 0) {
        chosenIdx = j;
        break;
      }
    }

    selected.push(remaining[chosenIdx]);
    remaining.splice(chosenIdx, 1);
  }

  return selected;
}

function shuffleArray<T>(items: T[], rng: () => number = Math.random): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function normalizeAnswerText(input: string): string {
  const turkishFolded = input
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/İ/g, 'i')
    .replace(/I/g, 'ı')
    .toLowerCase()
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ı/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .replace(/â/g, 'a')
    .replace(/î/g, 'i')
    .replace(/û/g, 'u');

  return turkishFolded
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/^[.,;:!?'"-]+|[.,;:!?'"-]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractAcceptedAnswers(correctAnswer: string): string[] {
  const accepted = new Set<string>();
  const wholeNorm = normalizeAnswerText(correctAnswer);
  if (wholeNorm) accepted.add(wholeNorm);

  const parts = correctAnswer.split(/[;,/]+/);
  for (const rawPart of parts) {
    const partNorm = normalizeAnswerText(rawPart);
    if (partNorm) accepted.add(partNorm);

    const withoutParens = rawPart.replace(/\([^)]*\)/g, ' ');
    const parenNorm = normalizeAnswerText(withoutParens);
    if (parenNorm) accepted.add(parenNorm);
  }

  return Array.from(accepted);
}

export function evaluateAnswer(
  userAnswer: string,
  correctAnswer: string,
  _direction: 'en-tr' | 'tr-en',
  mode: QuizMode
): boolean {
  const normalizedUser = normalizeAnswerText(userAnswer);
  if (!normalizedUser) return false;

  if (mode === 'multiple-choice') {
    return normalizedUser === normalizeAnswerText(correctAnswer);
  }

  const accepted = extractAcceptedAnswers(correctAnswer);
  return accepted.includes(normalizedUser);
}

function buildDistractors(
  targetWord: WordRecord,
  correctAnswer: string,
  direction: 'en-tr' | 'tr-en',
  allWords: WordRecord[],
  rng: () => number
): string[] {
  const seenNormalized = new Set<string>([normalizeAnswerText(correctAnswer)]);
  const distractors: string[] = [];

  const candidatePool = shuffleArray(
    allWords.filter((w) => w.id !== targetWord.id),
    rng
  );

  for (const candidate of candidatePool) {
    if (distractors.length >= 3) break;
    const text = direction === 'en-tr' ? candidate.turkish : candidate.english;
    const norm = normalizeAnswerText(text);
    if (!norm || seenNormalized.has(norm)) continue;
    seenNormalized.add(norm);
    distractors.push(text);
  }

  if (distractors.length < 3) {
    const fallbacks = shuffleArray(
      direction === 'en-tr'
        ? FALLBACK_TR_DISTRACTORS
        : FALLBACK_EN_DISTRACTORS,
      rng
    );
    for (const fb of fallbacks) {
      if (distractors.length >= 3) break;
      const norm = normalizeAnswerText(fb);
      if (seenNormalized.has(norm)) continue;
      seenNormalized.add(norm);
      distractors.push(fb);
    }
  }

  return shuffleArray([correctAnswer, ...distractors], rng);
}

function getAvailableWordsForSources(
  sourcePdfIds: string[] | 'all'
): WordRecord[] {
  const allWords = listWords();
  if (sourcePdfIds === 'all') {
    return allWords;
  }

  const targetIds = new Set(sourcePdfIds.filter(Boolean));
  if (targetIds.size === 0) {
    return [];
  }

  return allWords.filter((word) =>
    word.sources.some((s) => targetIds.has(s.sourcePdfId))
  );
}

export function startQuizSession(
  req: QuizSessionStartRequest,
  rng: () => number = Math.random
): QuizSessionStartResponse {
  const db = getDb();
  const allWords = listWords();
  const availableWords = getAvailableWordsForSources(req.sourcePdfIds);
  const totalAvailableWords = availableWords.length;

  if (totalAvailableWords === 0) {
    throw new Error('NO_WORDS_AVAILABLE');
  }

  const requestedCount = Math.max(1, Math.floor(req.questionCount || 10));
  const selectedWords = selectWeightedWords(availableWords, requestedCount, rng);

  const questions: QuizQuestion[] = selectedWords.map((word) => {
    const resolvedDirection: 'en-tr' | 'tr-en' =
      req.direction === 'mixed'
        ? rng() < 0.5
          ? 'en-tr'
          : 'tr-en'
        : req.direction;

    const prompt =
      resolvedDirection === 'en-tr' ? word.english : word.turkish;
    const correctAnswer =
      resolvedDirection === 'en-tr' ? word.turkish : word.english;

    const sourcePdfNames = Array.from(
      new Set(word.sources.map((s) => s.sourcePdfName))
    );

    const question: QuizQuestion = {
      questionId: crypto.randomUUID(),
      wordId: word.id,
      prompt,
      correctAnswer,
      direction: resolvedDirection,
      mode: req.mode,
      sourcePdfNames,
      partOfSpeech: word.partOfSpeech,
    };

    if (req.mode === 'multiple-choice') {
      question.options = buildDistractors(
        word,
        correctAnswer,
        resolvedDirection,
        allWords,
        rng
      );
    }

    return question;
  });

  const sessionId = crypto.randomUUID();
  const createdAt = new Date().toISOString();

  db.prepare(
    `INSERT INTO quiz_sessions (
      id, source_pdf_ids_json, direction, mode, questions_json, status, score, total_questions, created_at, completed_at
    ) VALUES (?, ?, ?, ?, ?, 'in_progress', 0, ?, ?, NULL)`
  ).run(
    sessionId,
    JSON.stringify(req.sourcePdfIds),
    req.direction,
    req.mode,
    JSON.stringify(questions),
    questions.length,
    createdAt
  );

  return {
    sessionId,
    questions,
    totalAvailableWords,
  };
}

export function submitQuizSession(req: QuizSubmitRequest): QuizSubmitResponse {
  const db = getDb();

  const runSubmit = db.transaction((): QuizSubmitResponse => {
    const session = db
      .prepare(`SELECT * FROM quiz_sessions WHERE id = ?`)
      .get(req.sessionId) as QuizSessionRow | undefined;

    if (!session) {
      throw new Error('SESSION_NOT_FOUND');
    }

    if (session.status === 'completed') {
      throw new Error('SESSION_ALREADY_COMPLETED');
    }

    const questions = JSON.parse(session.questions_json) as QuizQuestion[];
    const answersByQuestionId = new Map(
      req.answers.map((a) => [a.questionId, a])
    );

    const now = new Date().toISOString();
    const updateCorrectStmt = db.prepare(`
      UPDATE words
      SET correct_count = correct_count + 1,
          streak = streak + 1,
          last_reviewed_at = ?,
          updated_at = ?
      WHERE id = ?
    `);
    const updateWrongStmt = db.prepare(`
      UPDATE words
      SET wrong_count = wrong_count + 1,
          streak = 0,
          last_reviewed_at = ?,
          updated_at = ?
      WHERE id = ?
    `);

    let score = 0;
    const results: QuizQuestionResult[] = [];

    for (const q of questions) {
      const submitted = answersByQuestionId.get(q.questionId);
      const userAnswer = submitted?.userAnswer ?? '';
      const isCorrect = evaluateAnswer(
        userAnswer,
        q.correctAnswer,
        q.direction,
        q.mode
      );

      if (isCorrect) {
        score += 1;
        updateCorrectStmt.run(now, now, q.wordId);
      } else {
        updateWrongStmt.run(now, now, q.wordId);
      }

      results.push({
        questionId: q.questionId,
        wordId: q.wordId,
        prompt: q.prompt,
        correctAnswer: q.correctAnswer,
        userAnswer,
        isCorrect,
        direction: q.direction,
        sourcePdfNames: q.sourcePdfNames,
      });
    }

    const totalQuestions = questions.length;
    const accuracy =
      totalQuestions > 0
        ? Math.round((score / totalQuestions) * 1000) / 10
        : 0;

    db.prepare(
      `UPDATE quiz_sessions
       SET status = 'completed',
           score = ?,
           completed_at = ?
       WHERE id = ?`
    ).run(score, now, session.id);

    return {
      sessionId: session.id,
      score,
      totalQuestions,
      accuracy,
      results,
    };
  });

  return runSubmit();
}
