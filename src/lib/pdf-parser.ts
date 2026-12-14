import { randomUUID } from 'node:crypto';
import { VerbosityLevel } from 'pdf-parse';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { ParsedWordCandidate, PdfParsePreview } from '@/types/vocab';

export interface ExtractedPdfText {
  text: string;
  pageCount: number;
  pages: string[];
}

const POS_CANONICAL_MAP: Record<string, string> = {
  n: 'n.',
  noun: 'n.',
  isim: 'n.',
  i: 'n.',
  v: 'v.',
  verb: 'v.',
  fiil: 'v.',
  f: 'v.',
  vt: 'v.',
  vi: 'v.',
  adj: 'adj.',
  adjective: 'adj.',
  sifat: 'adj.',
  sıfat: 'adj.',
  s: 'adj.',
  adv: 'adv.',
  adverb: 'adv.',
  zarf: 'adv.',
  z: 'adv.',
  prep: 'prep.',
  preposition: 'prep.',
  edat: 'prep.',
  conj: 'conj.',
  conjunction: 'conj.',
  baglac: 'conj.',
  bağlaç: 'conj.',
  pron: 'pron.',
  pronoun: 'pron.',
  zamir: 'pron.',
  phr: 'phr.',
  'phr v': 'phr.',
  'phrasal verb': 'phr.',
  'phrasal v': 'phr.',
  pv: 'phr.',
  idiom: 'idiom',
  deyim: 'idiom',
  interj: 'interj.',
  det: 'det.',
  aux: 'aux.',
};

const HEADER_NOISE_PATTERNS: RegExp[] = [
  /^(yds|yökdil|yokdil|toefl|ielts|kpds|üds|uds)?\s*(vocabulary|vocab|kelime(\s+listesi)?|words|word\s+list|dictionary|sözlük)(\s+(list|listesi|set|part|unit|bölüm)?\s*\d*)?$/i,
  /^(?:(?:no|#|sıra)(?:\s*[-–—:|/\t ]+|\s{2,}))?(?:english|ingilizce|İngilizce|word|words|kelime|kelimeler|headword)(?:\s*[-–—:|/\t ]+|\s{2,})(?:(?:pos|type|tür|türü|part\s*of\s*speech)(?:\s*[-–—:|/\t ]+|\s{2,}))?(?:turkish|türkçe|meaning|meanings|anlam|anlamı|anlamları|definition|definitions|çeviri)(?:(?:\s*[-–—:|/\t ]+|\s{2,})(?:example|örnek|notes|not))?$/i,
  /^(no|#|sıra)\s*[-–—:|/\t ]+(english|ingilizce|İngilizce|word|kelime)\b/i,
  /^(unit|chapter|lesson|module|section|part|week|test|bölüm|ünite|ders|konu)\s+\d+(\s*[:\-–—].*)?$/i,
  /^(sayfa|page|pg|p\.|s\.)\s*\d+(\s*(\/|of|\/)\s*\d+)?$/i,
  /^\d+\s*(\/|of)\s*\d+$/i,
  /^[-–—\s]*\d{1,4}[-–—\s]*$/,
  /^--\s*\d+\s+of\s+\d+\s*--$/i,
  /^[-–—=_*~•·.]{3,}$/,
  /^(https?:\/\/|www\.)\S+$/i,
  /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i,
  /^\d{1,2}[./-]\d{1,2}[./-]\d{2,4}$/,
  /^\d{4}[./-]\d{1,2}[./-]\d{1,2}$/,
  /^\d{1,2}\s+(?:ocak|şubat|mart|nisan|mayıs|haziran|temmuz|ağustos|eylül|ekim|kasım|aralık|jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+\d{4}$/i,
  /^(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+\d{1,2},?\s+\d{4}$/i,
  /^©.*$/,
  /^(hazırlayan|kaynak|source|author|copyright)\s*:/i,
];

const BULLET_PREFIX_RE = /^[\s•●○▪▫‣⁃*✓✔➢➤➔→·]+/;
const DASH_BULLET_PREFIX_RE = /^[-–—]\s+/;
const NUMBER_PREFIX_RE = /^(?:\(?\d{1,4}\)?[.)]|\[\d{1,4}\])\s+/;

const EXPLICIT_SEPARATORS: RegExp[] = [
  /\s*(?:->|=>|→|⇒|➜)\s*/,
  /\s+[–—―]\s+/,
  /\s+-\s+/,
  /[–—―]/,
  /\s*:\s*/,
  /\s*=\s*/,
  /\s+\|\s+/,
];

const NON_LATIN_ANOMALY_RE = /[\uFFFD\u0400-\u04FF\u0370-\u03FF\u0600-\u06FF\u0590-\u05FF\u4E00-\u9FFF\u3040-\u30FF\uAC00-\uD7AF]/;
const GARBLED_SYMBOL_RE = /[@#$%^*~`\\{}[\]<>]/;
const TURKISH_SPECIFIC_CHAR_RE = /[çğıöşüÇĞİÖŞÜ]/;

function normalizeLine(raw: string): string {
  return raw
    .replace(/[\u00A0\u2007\u202F]/g, ' ')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .trim();
}

function normalizePosToken(rawToken: string): string | undefined {
  const cleaned = rawToken
    .toLowerCase()
    .replace(/\./g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) return undefined;
  if (POS_CANONICAL_MAP[cleaned]) {
    return POS_CANONICAL_MAP[cleaned];
  }

  // Handle combined POS markers like "n./v." or "adj/adv"
  if (cleaned.includes('/')) {
    const parts = cleaned
      .split('/')
      .map((p) => POS_CANONICAL_MAP[p.trim()])
      .filter(Boolean);
    if (parts.length > 0 && parts.length === cleaned.split('/').length) {
      return parts.join('/');
    }
  }

  return undefined;
}

function stripLeadingMarkers(line: string): { cleaned: string; hadListMarker: boolean } {
  let current = line.trim();
  let hadListMarker = false;

  for (let i = 0; i < 4; i++) {
    const before = current;
    current = current.replace(BULLET_PREFIX_RE, '').trim();
    if (current !== before) {
      hadListMarker = true;
      continue;
    }

    if (DASH_BULLET_PREFIX_RE.test(current)) {
      current = current.replace(DASH_BULLET_PREFIX_RE, '').trim();
      hadListMarker = true;
      continue;
    }

    if (NUMBER_PREFIX_RE.test(current)) {
      current = current.replace(NUMBER_PREFIX_RE, '').trim();
      hadListMarker = true;
      continue;
    }

    break;
  }

  return { cleaned: current, hadListMarker };
}

function isNoiseLine(line: string): boolean {
  if (!line) return true;
  if (HEADER_NOISE_PATTERNS.some((pattern) => pattern.test(line))) {
    return true;
  }
  // Single URL embedded in header/footer line with no other vocabulary separator
  if (/https?:\/\/\S+|www\.\S+/i.test(line) && !/\s[-–—:=]\s/.test(line)) {
    return true;
  }
  return false;
}

function extractPosFromEnglishSide(rawEnglish: string): {
  english: string;
  partOfSpeech?: string;
} {
  let text = rawEnglish.trim();
  let partOfSpeech: string | undefined;

  // Pattern 1: leading "(v.) word" or "[n] word"
  const leadingBracketMatch = text.match(/^(?:\(([^()]{1,20})\)|\[([^\[\]]{1,20})\])\s+(.+)$/);
  if (leadingBracketMatch) {
    const token = leadingBracketMatch[1] ?? leadingBracketMatch[2];
    const mapped = normalizePosToken(token);
    if (mapped) {
      partOfSpeech = mapped;
      text = leadingBracketMatch[3].trim();
    }
  }

  // Pattern 2: trailing "word (v.)" or "word [n]"
  const trailingBracketMatch = text.match(/^(.+?)\s*(?:\(([^()]{1,20})\)|\[([^\[\]]{1,20})\])$/);
  if (trailingBracketMatch) {
    const token = trailingBracketMatch[2] ?? trailingBracketMatch[3];
    const mapped = normalizePosToken(token);
    if (mapped) {
      partOfSpeech = partOfSpeech ?? mapped;
      text = trailingBracketMatch[1].trim();
    }
  }

  // Pattern 3: bare trailing POS token like "acquire v." or "acquire adj."
  if (!partOfSpeech) {
    const bareTrailingMatch = text.match(/^(.+?)\s+([a-zA-ZçğıöşüÇĞİÖŞÜ]{1,12}\.?)$/);
    if (bareTrailingMatch) {
      const candidateRest = bareTrailingMatch[1].trim();
      const token = bareTrailingMatch[2];
      const mapped = normalizePosToken(token);
      // Require dot or longer abbreviation so common words like "in"/"on"/"is" aren't confused,
      // and ensure the remaining English headword is non-empty.
      if (mapped && candidateRest.length > 0 && (token.endsWith('.') || token.length >= 3)) {
        partOfSpeech = mapped;
        text = candidateRest;
      }
    }
  }

  return { english: text, partOfSpeech };
}

function extractPosFromTurkishSide(rawTurkish: string): {
  turkish: string;
  partOfSpeech?: string;
} {
  const text = rawTurkish.trim();
  const leadingMatch = text.match(/^(?:\(([^()]{1,20})\)|\[([^\[\]]{1,20})\])\s*(.+)$/);
  if (leadingMatch) {
    const token = leadingMatch[1] ?? leadingMatch[2];
    const mapped = normalizePosToken(token);
    if (mapped) {
      return {
        turkish: leadingMatch[3].trim(),
        partOfSpeech: mapped,
      };
    }
  }

  return { turkish: text };
}

function isPureSeparatorCell(cell: string): boolean {
  return /^(?:[-–—―:=|]+|->|=>|→|⇒|➜)$/.test(cell.trim());
}

interface SplitResult {
  englishRaw: string;
  turkishRaw: string;
  posFromColumn?: string;
  splitMethod: 'tab' | 'multispace' | 'explicit' | 'none';
}

function parseTableCells(
  rawCells: string[],
  splitMethod: 'tab' | 'multispace' | 'explicit',
  stripLeadingTurkishSep = false
): SplitResult | null {
  let cells = rawCells
    .map((c) => c.trim())
    .filter((c) => c.length > 0 && !isPureSeparatorCell(c));

  if (cells.length >= 2 && /^\d{1,4}[.)]?$/.test(cells[0])) {
    cells = cells.slice(1);
  }

  if (cells.length < 2) {
    return null;
  }

  let posFromColumn: string | undefined;
  if (cells.length >= 3) {
    const maybePos = normalizePosToken(cells[1].replace(/[()[\]]/g, ''));
    if (maybePos) {
      posFromColumn = maybePos;
      cells = [cells[0], ...cells.slice(2)];
    }
  }

  let turkishRaw = cells.slice(1).join(' ');
  if (stripLeadingTurkishSep) {
    turkishRaw = turkishRaw.replace(/^[-–—:=|>]+\s*/, '').trim();
  }

  return {
    englishRaw: cells[0],
    turkishRaw,
    posFromColumn,
    splitMethod,
  };
}

function splitLineIntoSides(cleaned: string): SplitResult {
  // 1. Tab-delimited layout
  if (cleaned.includes('\t')) {
    const tabSplit = parseTableCells(cleaned.split(/\t+/), 'tab');
    if (tabSplit) return tabSplit;
  }

  // 2. Pipe-delimited table layout (e.g. "1 | acquire | v. | edinmek")
  if (cleaned.includes('|')) {
    const pipeSplit = parseTableCells(cleaned.split(/\|/), 'explicit');
    if (pipeSplit) return pipeSplit;
  }

  // 3. Wide multi-space columns (3+ spaces) before checking punctuation inside Turkish meaning
  if (/\s{3,}/.test(cleaned)) {
    const wideSplit = parseTableCells(cleaned.split(/\s{3,}/), 'multispace', true);
    if (wideSplit) return wideSplit;
  }

  // 4. Explicit separators (arrows, dashes, colons, equals, pipe)
  for (const sep of EXPLICIT_SEPARATORS) {
    const match = sep.exec(cleaned);
    if (match && match.index !== undefined) {
      const left = cleaned.slice(0, match.index).trim();
      const right = cleaned.slice(match.index + match[0].length).trim();
      if (left.length > 0) {
        return {
          englishRaw: left,
          turkishRaw: right,
          splitMethod: 'explicit',
        };
      }
    }
  }

  // 5. Two-space column fallback
  if (/\s{2,}/.test(cleaned)) {
    const twoSpaceSplit = parseTableCells(cleaned.split(/\s{2,}/), 'multispace');
    if (twoSpaceSplit) return twoSpaceSplit;
  }

  return {
    englishRaw: cleaned,
    turkishRaw: '',
    splitMethod: 'none',
  };
}

function evaluateCandidateQuality(
  english: string,
  turkish: string,
  rawLine: string,
  splitMethod: SplitResult['splitMethod']
): {
  confidence: 'high' | 'medium' | 'low';
  needsReview: boolean;
  reason?: string;
} {
  const reasons: string[] = [];
  let severity: 'high' | 'medium' | 'low' = 'high';

  const downgrade = (level: 'medium' | 'low', reason: string) => {
    if (level === 'low' || severity === 'high') {
      severity = level;
    }
    reasons.push(reason);
  };

  if (!english) {
    downgrade('low', 'İngilizce kelime bulunamadı; lütfen kontrol edin.');
  }

  if (!turkish) {
    downgrade('low', 'Türkçe karşılık bulunamadı; lütfen anlamı girin.');
  }

  if (NON_LATIN_ANOMALY_RE.test(english) || NON_LATIN_ANOMALY_RE.test(turkish)) {
    downgrade('low', 'Bozuk veya Latin dışı karakter tespit edildi.');
  } else if (GARBLED_SYMBOL_RE.test(english)) {
    downgrade('low', 'İngilizce kelimede beklenmeyen sembol tespit edildi.');
  }

  if (english && TURKISH_SPECIFIC_CHAR_RE.test(english)) {
    downgrade(
      'medium',
      'İngilizce alanda Türkçe karakter var; sütunlar yer değiştirmiş olabilir.'
    );
  }

  if (english && /\d/.test(english)) {
    downgrade('medium', 'İngilizce kelimede sayı tespit edildi.');
  }

  const englishWordCount = english ? english.split(/\s+/).length : 0;
  if (english.length > 45 || englishWordCount > 5) {
    downgrade(
      english.length > 65 || englishWordCount > 7 ? 'low' : 'medium',
      'İngilizce ifade olağandışı derecede uzun; ayırıcı hatalı olabilir.'
    );
  }

  if (turkish.length > 180) {
    downgrade('medium', 'Türkçe anlam çok uzun; birden fazla satır birleşmiş olabilir.');
  }

  if ((english && english.length <= 1) || (turkish && turkish.length <= 1)) {
    downgrade('low', 'Kelime veya anlam çok kısa; hatalı bölünme olabilir.');
  }

  // Ambiguous extra separator left inside English side or entry-like delimiter inside Turkish side
  if (english && /(?:\s[-–—]\s|[:=]|->|=>)/.test(english)) {
    downgrade('medium', 'İngilizce tarafta fazladan ayırıcı var; bölünme belirsiz olabilir.');
  } else if (turkish && /(?:->|=>|→|=)/.test(turkish)) {
    downgrade('medium', 'Türkçe tarafta fazladan ayırıcı var; birden fazla satır birleşmiş olabilir.');
  }

  if (splitMethod === 'none' && turkish) {
    downgrade('medium', 'Ayırıcı belirsiz; lütfen kelime ve anlamı doğrulayın.');
  }

  // Unbalanced parentheses in raw result
  const openParens = (turkish.match(/\(/g) ?? []).length;
  const closeParens = (turkish.match(/\)/g) ?? []).length;
  if (openParens !== closeParens) {
    downgrade('medium', 'Türkçe anlamda kapanmamış parantez var; satır kesilmiş olabilir.');
  }

  if (reasons.length === 0) {
    // Check rawLine length/structure sanity
    void rawLine;
    return { confidence: 'high', needsReview: false };
  }

  return {
    confidence: severity,
    needsReview: true,
    reason: reasons.join(' '),
  };
}

function shouldMergeAsContinuation(
  prev: ParsedWordCandidate | undefined,
  cleanedLine: string,
  hadListMarker: boolean,
  hadBlankLineBefore: boolean,
  split: SplitResult
): boolean {
  if (!prev) return false;
  if (hadListMarker) return false;
  if (split.splitMethod !== 'none') return false;
  if (!prev.turkish) return false;

  const prevTurkishTrimmed = prev.turkish.trim();
  const prevEndsWithContinuationSignal =
    /[,;/(\-]$/.test(prevTurkishTrimmed) ||
    /\b(?:ve|veya|ile|ya da)$/i.test(prevTurkishTrimmed) ||
    (prevTurkishTrimmed.match(/\(/g)?.length ?? 0) >
      (prevTurkishTrimmed.match(/\)/g)?.length ?? 0);

  if (hadBlankLineBefore && !prevEndsWithContinuationSignal) {
    return false;
  }

  if (prevEndsWithContinuationSignal) {
    return true;
  }

  // Line has Turkish diacritics or starts with lowercase / closing punctuation
  if (TURKISH_SPECIFIC_CHAR_RE.test(cleanedLine)) {
    return true;
  }

  if (/^[,;.)]/.test(cleanedLine)) {
    return true;
  }

  // Multiple lowercase words without separator (typical wrapped Turkish phrase)
  const words = cleanedLine.split(/\s+/);
  if (words.length >= 2 && /^[a-zçğıöşü]/.test(cleanedLine)) {
    return true;
  }

  return false;
}

function appendTurkishContinuation(existing: string, continuation: string): string {
  const left = existing.trim();
  const right = continuation.trim();

  if (left.endsWith('-') && !left.endsWith(' -')) {
    return `${left.slice(0, -1)}${right}`;
  }
  if (/^[,;.)]/.test(right)) {
    return `${left}${right}`;
  }
  return `${left} ${right}`;
}

interface PositionedTextItem {
  str: string;
  x: number;
  y: number;
  width: number;
  fontSize: number;
}

function reconstructPageLines(rawItems: unknown[]): string {
  const items: PositionedTextItem[] = [];

  for (const raw of rawItems) {
    if (!raw || typeof raw !== 'object' || !('str' in raw)) continue;
    const item = raw as {
      str: string;
      transform?: number[];
      width?: number;
      height?: number;
    };
    if (!item.str) continue;

    const transform = item.transform ?? [10, 0, 0, 10, 0, 0];
    const x = transform[4] ?? 0;
    const y = transform[5] ?? 0;
    const scaleY = Math.hypot(transform[2] ?? 0, transform[3] ?? 0);
    const fontSize = scaleY || item.height || 10;

    items.push({
      str: item.str,
      x,
      y,
      width: item.width ?? 0,
      fontSize,
    });
  }

  if (items.length === 0) return '';

  // Sort top-to-bottom (higher PDF y first), then left-to-right (lower x first)
  items.sort((a, b) => {
    const yTol = Math.max(Math.min(a.fontSize, b.fontSize) * 0.45, 3);
    if (Math.abs(a.y - b.y) > yTol) {
      return b.y - a.y;
    }
    return a.x - b.x;
  });

  // Group into visual lines
  const lines: PositionedTextItem[][] = [];
  for (const item of items) {
    const currentLine = lines[lines.length - 1];
    if (!currentLine) {
      lines.push([item]);
      continue;
    }
    const ref = currentLine[0];
    const yTol = Math.max(Math.min(ref.fontSize, item.fontSize) * 0.45, 3);
    if (Math.abs(ref.y - item.y) <= yTol) {
      currentLine.push(item);
    } else {
      lines.push([item]);
    }
  }

  return lines
    .map((lineItems) => {
      lineItems.sort((a, b) => a.x - b.x);
      let lineText = '';
      let cursorX: number | undefined;
      let prevFontSize = 10;

      for (const item of lineItems) {
        // Ignore pure synthetic whitespace items so column gap math uses real glyphs
        if (item.str.trim() === '') {
          continue;
        }

        const effectiveFontSize = item.fontSize || prevFontSize;
        if (cursorX !== undefined) {
          const gap = item.x - cursorX;
          const tabThreshold = Math.max(effectiveFontSize * 1.15, 10);
          const spaceThreshold = effectiveFontSize * 0.15;

          if (gap > tabThreshold) {
            lineText = lineText.replace(/ +$/, '') + '\t';
          } else if (
            gap > spaceThreshold &&
            !lineText.endsWith(' ') &&
            !lineText.endsWith('\t') &&
            !item.str.startsWith(' ')
          ) {
            lineText += ' ';
          }
        }

        lineText += item.str;
        cursorX = item.x + item.width;
        prevFontSize = effectiveFontSize;
      }

      return lineText.trim();
    })
    .filter((line) => line.length > 0)
    .join('\n');
}

/**
 * Extracts plain text and per-page strings from a PDF Buffer, preserving tabular column gaps as tabs.
 */
export async function extractTextFromPdfBuffer(buffer: Buffer): Promise<ExtractedPdfText> {
  if (!Buffer.isBuffer(buffer) || buffer.byteLength === 0) {
    throw new Error('Geçersiz veya boş PDF dosyası.');
  }

  const loadingTask = getDocument({
    data: new Uint8Array(buffer),
    verbosity: VerbosityLevel.ERRORS,
  });

  const doc = await loadingTask.promise;
  try {
    const pages: string[] = [];
    for (let pageNum = 1; pageNum <= doc.numPages; pageNum++) {
      const page = await doc.getPage(pageNum);
      const textContent = await page.getTextContent();
      pages.push(reconstructPageLines(textContent.items));
      page.cleanup();
    }

    return {
      text: pages.filter((p) => p.length > 0).join('\n\n'),
      pageCount: doc.numPages,
      pages,
    };
  } finally {
    await doc.destroy();
  }
}

/**
 * Parses extracted vocabulary text into structured candidates with POS,
 * multi-line continuation merging, noise filtering, and review flags.
 */
export function parseVocabularyText(text: string): ParsedWordCandidate[] {
  if (!text || !text.trim()) {
    return [];
  }

  const rawLines = text.split(/\r?\n/);
  const candidates: ParsedWordCandidate[] = [];
  let hadBlankLineBefore = false;

  for (const rawLineOriginal of rawLines) {
    const normalized = normalizeLine(rawLineOriginal);
    if (!normalized) {
      hadBlankLineBefore = true;
      continue;
    }

    if (isNoiseLine(normalized)) {
      hadBlankLineBefore = true;
      continue;
    }

    const { cleaned, hadListMarker } = stripLeadingMarkers(normalized);
    if (!cleaned || isNoiseLine(cleaned)) {
      hadBlankLineBefore = true;
      continue;
    }

    const split = splitLineIntoSides(cleaned);
    const previous = candidates[candidates.length - 1];

    if (shouldMergeAsContinuation(previous, cleaned, hadListMarker, hadBlankLineBefore, split)) {
      const mergedTurkish = appendTurkishContinuation(previous.turkish, cleaned);
      const mergedRawLine = `${previous.rawLine}\n${normalized}`;
      const quality = evaluateCandidateQuality(
        previous.english,
        mergedTurkish,
        mergedRawLine,
        'explicit'
      );

      previous.turkish = mergedTurkish;
      previous.rawLine = mergedRawLine;
      previous.confidence = quality.confidence;
      previous.needsReview = quality.needsReview;
      if (quality.reason) {
        previous.reason = quality.reason;
      } else {
        delete previous.reason;
      }

      hadBlankLineBefore = false;
      continue;
    }

    const englishExtracted = extractPosFromEnglishSide(split.englishRaw);
    const turkishExtracted = extractPosFromTurkishSide(split.turkishRaw);

    const english = englishExtracted.english.trim();
    const turkish = turkishExtracted.turkish.trim();
    const partOfSpeech =
      split.posFromColumn ?? englishExtracted.partOfSpeech ?? turkishExtracted.partOfSpeech;

    const quality = evaluateCandidateQuality(english, turkish, normalized, split.splitMethod);

    const candidate: ParsedWordCandidate = {
      tempId: randomUUID(),
      english,
      turkish,
      rawLine: normalized,
      confidence: quality.confidence,
      needsReview: quality.needsReview,
    };

    if (partOfSpeech) {
      candidate.partOfSpeech = partOfSpeech;
    }
    if (quality.reason) {
      candidate.reason = quality.reason;
    }

    candidates.push(candidate);
    hadBlankLineBefore = false;
  }

  return candidates;
}

/**
 * Extracts text from a PDF buffer and returns a full preview object ready for the upload UI.
 */
export async function parsePdfBuffer(buffer: Buffer, fileName: string): Promise<PdfParsePreview> {
  const extracted = await extractTextFromPdfBuffer(buffer);
  const candidates = parseVocabularyText(extracted.text);

  return {
    tempId: randomUUID(),
    sourcePdfName: fileName,
    fileSize: buffer.byteLength,
    pageCount: extracted.pageCount,
    candidates,
    rawTextSample: extracted.text.trim().slice(0, 2000),
  };
}
