export interface ParsedWordCandidate {
  tempId: string;
  english: string;
  turkish: string;
  partOfSpeech?: string;
  rawLine: string;
  confidence: 'high' | 'medium' | 'low';
  needsReview: boolean;
  reason?: string;
}

export interface PdfParsePreview {
  tempId: string;
  sourcePdfName: string;
  fileSize: number;
  pageCount: number;
  candidates: ParsedWordCandidate[];
  rawTextSample: string;
}

export interface PdfSourceRecord {
  id: string;
  name: string;
  uploadedAt: string;
  fileSize: number;
  wordCount: number;
}

export interface WordSourceLink {
  id: string;
  wordId: string;
  sourcePdfId: string;
  sourcePdfName: string;
  extractedEnglish: string;
  extractedTurkish: string;
  addedAt: string;
}

export type WordHistoryEventType =
  | 'added'
  | 'source_linked'
  | 'meaning_merged'
  | 'edited';

export interface WordHistoryEvent {
  id: string;
  wordId: string;
  sourcePdfId: string | null;
  sourcePdfName: string | null;
  eventType: WordHistoryEventType;
  previousTurkish: string | null;
  newTurkish: string;
  createdAt: string;
}

export interface WordRecord {
  id: string;
  english: string;
  englishNormalized: string;
  turkish: string;
  partOfSpeech: string | null;
  notes: string | null;
  correctCount: number;
  wrongCount: number;
  streak: number;
  lastReviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
  sources: WordSourceLink[];
  history: WordHistoryEvent[];
}

export interface CommitUploadItem {
  english: string;
  turkish: string;
  partOfSpeech?: string;
  notes?: string;
}

export interface CommitUploadPayload {
  uploads: {
    sourcePdfName: string;
    fileSize: number;
    items: CommitUploadItem[];
  }[];
}

export interface CommitUploadResult {
  sources: PdfSourceRecord[];
  addedCount: number;
  linkedExistingCount: number;
  mergedMeaningCount: number;
  skippedDuplicatesInSamePdf: number;
}

export type QuizDirection = 'en-tr' | 'tr-en' | 'mixed';

export type QuizMode = 'multiple-choice' | 'typing';

export interface QuizQuestion {
  questionId: string;
  wordId: string;
  prompt: string;
  correctAnswer: string;
  direction: 'en-tr' | 'tr-en';
  mode: QuizMode;
  options?: string[];
  sourcePdfNames: string[];
  partOfSpeech: string | null;
}

export interface QuizSessionStartRequest {
  sourcePdfIds: string[] | 'all';
  direction: QuizDirection;
  mode: QuizMode;
  questionCount: number;
}

export interface QuizSessionStartResponse {
  sessionId: string;
  questions: QuizQuestion[];
  totalAvailableWords: number;
}

export interface QuizAnswerInput {
  questionId: string;
  wordId: string;
  userAnswer: string;
  direction: 'en-tr' | 'tr-en';
}

export interface QuizSubmitRequest {
  sessionId: string;
  answers: QuizAnswerInput[];
}

export interface QuizQuestionResult {
  questionId: string;
  wordId: string;
  prompt: string;
  correctAnswer: string;
  userAnswer: string;
  isCorrect: boolean;
  direction: 'en-tr' | 'tr-en';
  sourcePdfNames: string[];
}

export interface QuizSubmitResponse {
  sessionId: string;
  score: number;
  totalQuestions: number;
  accuracy: number;
  results: QuizQuestionResult[];
}

export interface DashboardStats {
  totalWords: number;
  totalPdfs: number;
  totalAttempts: number;
  overallAccuracy: number;
  weakWordsCount: number;
}
