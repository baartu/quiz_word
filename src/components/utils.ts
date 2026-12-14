import type { WordHistoryEventType } from '@/types/vocab';

export type AppTab = 'upload' | 'quiz' | 'words';

export const PART_OF_SPEECH_SUGGESTIONS = [
  'n.',
  'v.',
  'adj.',
  'adv.',
  'phr.',
  'prep.',
  'conj.',
];

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(2)} MB`;
}

export function formatDateTr(iso: string | null): string {
  if (!iso) return 'Henüz yok';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('tr-TR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export async function extractApiError(
  response: Response,
  fallbackMessage: string
): Promise<string> {
  try {
    const data = (await response.json()) as { error?: string };
    if (data && typeof data.error === 'string' && data.error.trim().length > 0) {
      return data.error;
    }
  } catch {
    // Ignore non-JSON error body
  }
  return fallbackMessage;
}

function normalizeForComparison(text: string): string {
  return text
    .trim()
    .toLocaleLowerCase('tr-TR')
    .replace(/ı/g, 'i')
    .replace(/İ/g, 'i')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Client-side preview matcher for typing mode instant feedback.
 * Authoritative grading happens on the server at POST /api/quiz/submit.
 */
export function isTypingAnswerMatch(
  userAnswer: string,
  correctAnswer: string
): boolean {
  const normalizedUser = normalizeForComparison(userAnswer);
  if (!normalizedUser) return false;

  const normalizedFull = normalizeForComparison(correctAnswer);
  if (normalizedUser === normalizedFull) return true;

  const parts = correctAnswer
    .split(/[;,/]+/)
    .map((part) => normalizeForComparison(part))
    .filter(Boolean);

  return parts.some((part) => part === normalizedUser);
}

export function getHistoryEventMeta(eventType: WordHistoryEventType): {
  label: string;
  badgeClass: string;
} {
  switch (eventType) {
    case 'added':
      return {
        label: 'Eklendi',
        badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      };
    case 'source_linked':
      return {
        label: 'Kaynak Bağlandı',
        badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
      };
    case 'meaning_merged':
      return {
        label: 'Anlam Birleştirildi',
        badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
      };
    case 'edited':
      return {
        label: 'Düzenlendi',
        badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
      };
  }
}
