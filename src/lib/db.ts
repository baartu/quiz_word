import Database from 'better-sqlite3';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  CommitUploadPayload,
  CommitUploadResult,
  DashboardStats,
  PdfSourceRecord,
  WordHistoryEvent,
  WordHistoryEventType,
  WordRecord,
  WordSourceLink,
} from '@/types/vocab';

export type WordFilter = 'all' | 'weak' | 'mastered';

interface DbGlobalState {
  __vocabDbInstance?: Database.Database;
  __vocabDbPath?: string;
}

const globalState = globalThis as unknown as DbGlobalState;

export function resolveDbPath(): string {
  return process.env.DB_PATH || path.join(process.cwd(), 'data', 'vocab.db');
}

function initSchema(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS pdf_sources (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      uploaded_at TEXT NOT NULL,
      file_size INTEGER NOT NULL,
      word_count INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS words (
      id TEXT PRIMARY KEY,
      english TEXT NOT NULL,
      english_normalized TEXT NOT NULL UNIQUE,
      turkish TEXT NOT NULL,
      part_of_speech TEXT,
      notes TEXT,
      correct_count INTEGER NOT NULL DEFAULT 0,
      wrong_count INTEGER NOT NULL DEFAULT 0,
      streak INTEGER NOT NULL DEFAULT 0,
      last_reviewed_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS word_sources (
      id TEXT PRIMARY KEY,
      word_id TEXT NOT NULL REFERENCES words(id) ON DELETE CASCADE,
      source_pdf_id TEXT NOT NULL REFERENCES pdf_sources(id) ON DELETE CASCADE,
      source_pdf_name TEXT NOT NULL,
      extracted_english TEXT NOT NULL,
      extracted_turkish TEXT NOT NULL,
      added_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS word_history (
      id TEXT PRIMARY KEY,
      word_id TEXT NOT NULL REFERENCES words(id) ON DELETE CASCADE,
      source_pdf_id TEXT REFERENCES pdf_sources(id) ON DELETE SET NULL,
      source_pdf_name TEXT,
      event_type TEXT NOT NULL,
      previous_turkish TEXT,
      new_turkish TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS quiz_sessions (
      id TEXT PRIMARY KEY,
      source_pdf_ids_json TEXT NOT NULL,
      direction TEXT NOT NULL,
      mode TEXT NOT NULL,
      questions_json TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'in_progress',
      score INTEGER NOT NULL DEFAULT 0,
      total_questions INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      completed_at TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_words_normalized ON words(english_normalized);
    CREATE INDEX IF NOT EXISTS idx_word_sources_word ON word_sources(word_id);
    CREATE INDEX IF NOT EXISTS idx_word_sources_pdf ON word_sources(source_pdf_id);
    CREATE INDEX IF NOT EXISTS idx_word_history_word ON word_history(word_id);
  `);
}

export function getDb(): Database.Database {
  const targetPath = resolveDbPath();

  if (
    globalState.__vocabDbInstance &&
    globalState.__vocabDbInstance.open &&
    globalState.__vocabDbPath === targetPath
  ) {
    return globalState.__vocabDbInstance;
  }

  if (globalState.__vocabDbInstance && globalState.__vocabDbInstance.open) {
    globalState.__vocabDbInstance.close();
  }

  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  const db = new Database(targetPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.pragma('busy_timeout = 5000');
  initSchema(db);

  globalState.__vocabDbInstance = db;
  globalState.__vocabDbPath = targetPath;
  return db;
}

export function closeDb(): void {
  if (globalState.__vocabDbInstance && globalState.__vocabDbInstance.open) {
    globalState.__vocabDbInstance.close();
  }
  globalState.__vocabDbInstance = undefined;
  globalState.__vocabDbPath = undefined;
}

export function normalizeEnglish(text: string): string {
  return text.trim().replace(/\s+/g, ' ').toLowerCase();
}

function cleanText(text: string): string {
  return text.trim().replace(/\s+/g, ' ');
}

function normalizeTurkishForCompare(text: string): string {
  return text
    .trim()
    .replace(/\s+/g, ' ')
    .toLocaleLowerCase('tr-TR')
    .normalize('NFC');
}

function stripPunctuationForBoundary(text: string): string {
  return text.replace(/[()[\]{}"'.,:;!?]/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Merges incoming Turkish meanings into an existing meaning string without
 * duplicating meanings already present (case-insensitive token/phrase check).
 */
export function mergeTurkishMeanings(
  existingTurkish: string,
  incomingTurkish: string
): { merged: string; changed: boolean } {
  const existingCleaned = cleanText(existingTurkish);
  const incomingCleaned = cleanText(incomingTurkish);
  if (!incomingCleaned) {
    return { merged: existingCleaned, changed: false };
  }

  const existingParts = existingCleaned
    .split(/[;,]+/)
    .map((p) => cleanText(p))
    .filter(Boolean);
  const existingNormParts = existingParts.map(normalizeTurkishForCompare);
  const existingBoundaryParts = existingNormParts.map((ep) =>
    stripPunctuationForBoundary(ep)
  );

  const incomingParts = incomingCleaned
    .split(/[;,]+/)
    .map((p) => cleanText(p))
    .filter(Boolean);

  const additions: string[] = [];

  for (const part of incomingParts) {
    const partNorm = normalizeTurkishForCompare(part);
    if (!partNorm) continue;

    const alreadyInExisting = existingNormParts.some((ep, idx) => {
      if (ep === partNorm) return true;
      const epBoundary = ` ${existingBoundaryParts[idx]} `;
      const partBoundary = ` ${stripPunctuationForBoundary(partNorm)} `;
      return partBoundary.trim().length > 0 && epBoundary.includes(partBoundary);
    });

    const alreadyInAdditions = additions.some(
      (added) => normalizeTurkishForCompare(added) === partNorm
    );

    if (!alreadyInExisting && !alreadyInAdditions) {
      additions.push(part);
    }
  }

  if (additions.length === 0) {
    return { merged: existingCleaned, changed: false };
  }

  const merged = existingCleaned
    ? `${existingCleaned}; ${additions.join('; ')}`
    : additions.join('; ');
  return { merged, changed: true };
}

interface PdfSourceRow {
  id: string;
  name: string;
  uploaded_at: string;
  file_size: number;
  word_count: number;
}

interface WordRow {
  id: string;
  english: string;
  english_normalized: string;
  turkish: string;
  part_of_speech: string | null;
  notes: string | null;
  correct_count: number;
  wrong_count: number;
  streak: number;
  last_reviewed_at: string | null;
  created_at: string;
  updated_at: string;
}

interface WordSourceRow {
  id: string;
  word_id: string;
  source_pdf_id: string;
  source_pdf_name: string;
  extracted_english: string;
  extracted_turkish: string;
  added_at: string;
}

interface WordHistoryRow {
  id: string;
  word_id: string;
  source_pdf_id: string | null;
  source_pdf_name: string | null;
  event_type: WordHistoryEventType;
  previous_turkish: string | null;
  new_turkish: string;
  created_at: string;
}

function mapPdfSourceRow(row: PdfSourceRow): PdfSourceRecord {
  return {
    id: row.id,
    name: row.name,
    uploadedAt: row.uploaded_at,
    fileSize: row.file_size,
    wordCount: row.word_count,
  };
}

function mapWordSourceRow(row: WordSourceRow): WordSourceLink {
  return {
    id: row.id,
    wordId: row.word_id,
    sourcePdfId: row.source_pdf_id,
    sourcePdfName: row.source_pdf_name,
    extractedEnglish: row.extracted_english,
    extractedTurkish: row.extracted_turkish,
    addedAt: row.added_at,
  };
}

function mapWordHistoryRow(row: WordHistoryRow): WordHistoryEvent {
  return {
    id: row.id,
    wordId: row.word_id,
    sourcePdfId: row.source_pdf_id,
    sourcePdfName: row.source_pdf_name,
    eventType: row.event_type,
    previousTurkish: row.previous_turkish,
    newTurkish: row.new_turkish,
    createdAt: row.created_at,
  };
}

function hydrateWordRows(db: Database.Database, rows: WordRow[]): WordRecord[] {
  if (rows.length === 0) return [];

  const wordIds = rows.map((r) => r.id);
  const placeholders = wordIds.map(() => '?').join(',');

  const sourceRows = db
    .prepare(
      `SELECT * FROM word_sources WHERE word_id IN (${placeholders}) ORDER BY added_at ASC`
    )
    .all(...wordIds) as WordSourceRow[];

  const historyRows = db
    .prepare(
      `SELECT * FROM word_history WHERE word_id IN (${placeholders}) ORDER BY created_at ASC`
    )
    .all(...wordIds) as WordHistoryRow[];

  const sourcesByWord = new Map<string, WordSourceLink[]>();
  for (const row of sourceRows) {
    const list = sourcesByWord.get(row.word_id) ?? [];
    list.push(mapWordSourceRow(row));
    sourcesByWord.set(row.word_id, list);
  }

  const historyByWord = new Map<string, WordHistoryEvent[]>();
  for (const row of historyRows) {
    const list = historyByWord.get(row.word_id) ?? [];
    list.push(mapWordHistoryRow(row));
    historyByWord.set(row.word_id, list);
  }

  return rows.map((row) => ({
    id: row.id,
    english: row.english,
    englishNormalized: row.english_normalized,
    turkish: row.turkish,
    partOfSpeech: row.part_of_speech,
    notes: row.notes,
    correctCount: row.correct_count,
    wrongCount: row.wrong_count,
    streak: row.streak,
    lastReviewedAt: row.last_reviewed_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    sources: sourcesByWord.get(row.id) ?? [],
    history: historyByWord.get(row.id) ?? [],
  }));
}

export function isWeakWord(row: {
  correct_count: number;
  wrong_count: number;
  streak: number;
}): boolean {
  return (
    row.wrong_count > 0 &&
    (row.streak === 0 || row.wrong_count > row.correct_count)
  );
}

export function isMasteredWord(row: {
  correct_count: number;
  wrong_count: number;
  streak: number;
}): boolean {
  return (
    row.correct_count >= 2 &&
    row.streak >= 2 &&
    row.correct_count > row.wrong_count
  );
}

function recalculatePdfWordCount(
  db: Database.Database,
  pdfId: string
): number {
  const row = db
    .prepare(
      `SELECT COUNT(DISTINCT word_id) AS cnt FROM word_sources WHERE source_pdf_id = ?`
    )
    .get(pdfId) as { cnt: number };
  db.prepare(`UPDATE pdf_sources SET word_count = ? WHERE id = ?`).run(
    row.cnt,
    pdfId
  );
  return row.cnt;
}

export function listPdfSources(): PdfSourceRecord[] {
  const db = getDb();
  const rows = db
    .prepare(`SELECT * FROM pdf_sources ORDER BY uploaded_at DESC`)
    .all() as PdfSourceRow[];
  return rows.map(mapPdfSourceRow);
}

export function getPdfSourceById(id: string): PdfSourceRecord | null {
  const db = getDb();
  const row = db
    .prepare(`SELECT * FROM pdf_sources WHERE id = ?`)
    .get(id) as PdfSourceRow | undefined;
  return row ? mapPdfSourceRow(row) : null;
}

/**
 * Commits parsed PDF word candidates into SQLite while strictly preserving all
 * existing words, stats, and meanings from prior PDFs.
 */
export function commitUploads(
  payload: CommitUploadPayload
): CommitUploadResult {
  const db = getDb();

  const insertPdfStmt = db.prepare(`
    INSERT INTO pdf_sources (id, name, uploaded_at, file_size, word_count)
    VALUES (?, ?, ?, ?, 0)
  `);

  const findWordStmt = db.prepare(
    `SELECT * FROM words WHERE english_normalized = ?`
  );

  const insertWordStmt = db.prepare(`
    INSERT INTO words (
      id, english, english_normalized, turkish, part_of_speech, notes,
      correct_count, wrong_count, streak, last_reviewed_at, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, 0, 0, 0, NULL, ?, ?)
  `);

  const updateWordMeaningStmt = db.prepare(`
    UPDATE words
    SET turkish = ?,
        part_of_speech = COALESCE(part_of_speech, ?),
        notes = COALESCE(notes, ?),
        updated_at = ?
    WHERE id = ?
  `);

  const insertWordSourceStmt = db.prepare(`
    INSERT INTO word_sources (
      id, word_id, source_pdf_id, source_pdf_name, extracted_english, extracted_turkish, added_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  const insertHistoryStmt = db.prepare(`
    INSERT INTO word_history (
      id, word_id, source_pdf_id, source_pdf_name, event_type, previous_turkish, new_turkish, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const runCommit = db.transaction((): CommitUploadResult => {
    const sources: PdfSourceRecord[] = [];
    let addedCount = 0;
    let linkedExistingCount = 0;
    let mergedMeaningCount = 0;
    let skippedDuplicatesInSamePdf = 0;

    for (const upload of payload.uploads) {
      const sourcePdfId = crypto.randomUUID();
      const uploadedAt = new Date().toISOString();
      const sourcePdfName = cleanText(upload.sourcePdfName) || 'untitled.pdf';
      const fileSize = Number.isFinite(upload.fileSize) ? upload.fileSize : 0;

      insertPdfStmt.run(sourcePdfId, sourcePdfName, uploadedAt, fileSize);

      const seenInThisPdf = new Set<string>();

      for (const item of upload.items) {
        const english = cleanText(item.english ?? '');
        const turkish = cleanText(item.turkish ?? '');
        if (!english || !turkish) continue;

        const englishNormalized = normalizeEnglish(english);
        if (seenInThisPdf.has(englishNormalized)) {
          skippedDuplicatesInSamePdf += 1;
          continue;
        }
        seenInThisPdf.add(englishNormalized);

        const partOfSpeech = item.partOfSpeech
          ? cleanText(item.partOfSpeech) || null
          : null;
        const notes = item.notes ? cleanText(item.notes) || null : null;
        const now = new Date().toISOString();

        const existingWord = findWordStmt.get(englishNormalized) as
          | WordRow
          | undefined;

        if (!existingWord) {
          const wordId = crypto.randomUUID();
          insertWordStmt.run(
            wordId,
            english,
            englishNormalized,
            turkish,
            partOfSpeech,
            notes,
            now,
            now
          );
          insertWordSourceStmt.run(
            crypto.randomUUID(),
            wordId,
            sourcePdfId,
            sourcePdfName,
            english,
            turkish,
            now
          );
          insertHistoryStmt.run(
            crypto.randomUUID(),
            wordId,
            sourcePdfId,
            sourcePdfName,
            'added',
            null,
            turkish,
            now
          );
          addedCount += 1;
        } else {
          insertWordSourceStmt.run(
            crypto.randomUUID(),
            existingWord.id,
            sourcePdfId,
            sourcePdfName,
            english,
            turkish,
            now
          );

          const { merged, changed } = mergeTurkishMeanings(
            existingWord.turkish,
            turkish
          );

          if (changed) {
            updateWordMeaningStmt.run(
              merged,
              partOfSpeech,
              notes,
              now,
              existingWord.id
            );
            insertHistoryStmt.run(
              crypto.randomUUID(),
              existingWord.id,
              sourcePdfId,
              sourcePdfName,
              'meaning_merged',
              existingWord.turkish,
              merged,
              now
            );
            mergedMeaningCount += 1;
          } else {
            insertHistoryStmt.run(
              crypto.randomUUID(),
              existingWord.id,
              sourcePdfId,
              sourcePdfName,
              'source_linked',
              existingWord.turkish,
              existingWord.turkish,
              now
            );
            linkedExistingCount += 1;
          }
        }
      }

      const wordCount = recalculatePdfWordCount(db, sourcePdfId);
      sources.push({
        id: sourcePdfId,
        name: sourcePdfName,
        uploadedAt,
        fileSize,
        wordCount,
      });
    }

    return {
      sources,
      addedCount,
      linkedExistingCount,
      mergedMeaningCount,
      skippedDuplicatesInSamePdf,
    };
  });

  return runCommit();
}

export function deletePdfSource(
  pdfId: string,
  options?: { keepOrphans?: boolean }
): {
  found: boolean;
  deletedOrphanWordsCount: number;
  preservedSharedWordsCount: number;
} {
  const db = getDb();
  const keepOrphans = options?.keepOrphans === true;

  const runDelete = db.transaction(() => {
    const existing = db
      .prepare(`SELECT id FROM pdf_sources WHERE id = ?`)
      .get(pdfId) as { id: string } | undefined;

    if (!existing) {
      return {
        found: false,
        deletedOrphanWordsCount: 0,
        preservedSharedWordsCount: 0,
      };
    }

    const linkedWordRows = db
      .prepare(
        `SELECT DISTINCT word_id FROM word_sources WHERE source_pdf_id = ?`
      )
      .all(pdfId) as { word_id: string }[];
    const affectedWordIds = linkedWordRows.map((r) => r.word_id);

    // Deleting pdf_sources cascades to word_sources and sets word_history.source_pdf_id to NULL
    db.prepare(`DELETE FROM pdf_sources WHERE id = ?`).run(pdfId);

    let deletedOrphanWordsCount = 0;
    let preservedSharedWordsCount = 0;

    if (affectedWordIds.length > 0) {
      const checkRemainingStmt = db.prepare(
        `SELECT COUNT(*) AS cnt FROM word_sources WHERE word_id = ?`
      );
      const deleteWordStmt = db.prepare(`DELETE FROM words WHERE id = ?`);

      for (const wordId of affectedWordIds) {
        const { cnt } = checkRemainingStmt.get(wordId) as { cnt: number };
        if (cnt === 0 && !keepOrphans) {
          deleteWordStmt.run(wordId);
          deletedOrphanWordsCount += 1;
        } else {
          preservedSharedWordsCount += 1;
        }
      }
    }

    return {
      found: true,
      deletedOrphanWordsCount,
      preservedSharedWordsCount,
    };
  });

  return runDelete();
}

export function listWords(params?: {
  sourcePdfId?: string;
  search?: string;
  filter?: WordFilter;
}): WordRecord[] {
  const db = getDb();
  const sourcePdfId = params?.sourcePdfId?.trim();
  const filter = params?.filter ?? 'all';
  const search = params?.search?.trim() ?? '';

  let rows: WordRow[];
  if (sourcePdfId && sourcePdfId !== 'all') {
    rows = db
      .prepare(
        `SELECT DISTINCT w.*
         FROM words w
         INNER JOIN word_sources ws ON ws.word_id = w.id
         WHERE ws.source_pdf_id = ?
         ORDER BY w.created_at DESC, w.english_normalized ASC`
      )
      .all(sourcePdfId) as WordRow[];
  } else {
    rows = db
      .prepare(
        `SELECT * FROM words ORDER BY created_at DESC, english_normalized ASC`
      )
      .all() as WordRow[];
  }

  let filtered = rows;
  if (filter === 'weak') {
    filtered = filtered.filter(isWeakWord);
  } else if (filter === 'mastered') {
    filtered = filtered.filter(isMasteredWord);
  }

  if (search) {
    const q = search.toLocaleLowerCase('tr-TR').normalize('NFC');
    filtered = filtered.filter((row) => {
      const en = row.english.toLocaleLowerCase('tr-TR').normalize('NFC');
      const tr = row.turkish.toLocaleLowerCase('tr-TR').normalize('NFC');
      const notes = (row.notes ?? '').toLocaleLowerCase('tr-TR').normalize('NFC');
      return en.includes(q) || tr.includes(q) || notes.includes(q);
    });
  }

  return hydrateWordRows(db, filtered);
}

export function getWordById(id: string): WordRecord | null {
  const db = getDb();
  const row = db.prepare(`SELECT * FROM words WHERE id = ?`).get(id) as
    | WordRow
    | undefined;
  if (!row) return null;
  return hydrateWordRows(db, [row])[0];
}

export function createManualWord(input: {
  english: string;
  turkish: string;
  partOfSpeech?: string;
  notes?: string;
  sourcePdfId?: string;
}): WordRecord {
  const db = getDb();
  const english = cleanText(input.english);
  const turkish = cleanText(input.turkish);
  const englishNormalized = normalizeEnglish(english);
  const partOfSpeech = input.partOfSpeech
    ? cleanText(input.partOfSpeech) || null
    : null;
  const notes = input.notes ? cleanText(input.notes) || null : null;
  const sourcePdfId = input.sourcePdfId?.trim() || null;

  const runCreate = db.transaction((): string => {
    let pdfSource: PdfSourceRow | undefined;
    if (sourcePdfId) {
      pdfSource = db
        .prepare(`SELECT * FROM pdf_sources WHERE id = ?`)
        .get(sourcePdfId) as PdfSourceRow | undefined;
      if (!pdfSource) {
        throw new Error(`PDF_NOT_FOUND:${sourcePdfId}`);
      }
    }

    const now = new Date().toISOString();
    const existing = db
      .prepare(`SELECT * FROM words WHERE english_normalized = ?`)
      .get(englishNormalized) as WordRow | undefined;

    if (!existing) {
      const wordId = crypto.randomUUID();
      db.prepare(
        `INSERT INTO words (
          id, english, english_normalized, turkish, part_of_speech, notes,
          correct_count, wrong_count, streak, last_reviewed_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, 0, 0, 0, NULL, ?, ?)`
      ).run(
        wordId,
        english,
        englishNormalized,
        turkish,
        partOfSpeech,
        notes,
        now,
        now
      );

      if (pdfSource) {
        db.prepare(
          `INSERT INTO word_sources (
            id, word_id, source_pdf_id, source_pdf_name, extracted_english, extracted_turkish, added_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?)`
        ).run(
          crypto.randomUUID(),
          wordId,
          pdfSource.id,
          pdfSource.name,
          english,
          turkish,
          now
        );
        recalculatePdfWordCount(db, pdfSource.id);
      }

      db.prepare(
        `INSERT INTO word_history (
          id, word_id, source_pdf_id, source_pdf_name, event_type, previous_turkish, new_turkish, created_at
        ) VALUES (?, ?, ?, ?, 'added', NULL, ?, ?)`
      ).run(
        crypto.randomUUID(),
        wordId,
        pdfSource?.id ?? null,
        pdfSource?.name ?? null,
        turkish,
        now
      );

      return wordId;
    }

    // Existing word: preserve stats and merge any new meaning cleanly
    if (pdfSource) {
      const alreadyLinked = db
        .prepare(
          `SELECT id FROM word_sources WHERE word_id = ? AND source_pdf_id = ?`
        )
        .get(existing.id, pdfSource.id);
      if (!alreadyLinked) {
        db.prepare(
          `INSERT INTO word_sources (
            id, word_id, source_pdf_id, source_pdf_name, extracted_english, extracted_turkish, added_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?)`
        ).run(
          crypto.randomUUID(),
          existing.id,
          pdfSource.id,
          pdfSource.name,
          english,
          turkish,
          now
        );
        recalculatePdfWordCount(db, pdfSource.id);
      }
    }

    const { merged, changed } = mergeTurkishMeanings(existing.turkish, turkish);
    if (changed) {
      db.prepare(
        `UPDATE words
         SET turkish = ?,
             part_of_speech = COALESCE(part_of_speech, ?),
             notes = COALESCE(notes, ?),
             updated_at = ?
         WHERE id = ?`
      ).run(merged, partOfSpeech, notes, now, existing.id);

      db.prepare(
        `INSERT INTO word_history (
          id, word_id, source_pdf_id, source_pdf_name, event_type, previous_turkish, new_turkish, created_at
        ) VALUES (?, ?, ?, ?, 'meaning_merged', ?, ?, ?)`
      ).run(
        crypto.randomUUID(),
        existing.id,
        pdfSource?.id ?? null,
        pdfSource?.name ?? null,
        existing.turkish,
        merged,
        now
      );
    } else if (pdfSource) {
      db.prepare(
        `INSERT INTO word_history (
          id, word_id, source_pdf_id, source_pdf_name, event_type, previous_turkish, new_turkish, created_at
        ) VALUES (?, ?, ?, ?, 'source_linked', ?, ?, ?)`
      ).run(
        crypto.randomUUID(),
        existing.id,
        pdfSource.id,
        pdfSource.name,
        existing.turkish,
        existing.turkish,
        now
      );
    }

    return existing.id;
  });

  const wordId = runCreate();
  return getWordById(wordId)!;
}

export function updateWord(
  id: string,
  patch: {
    english?: string;
    turkish?: string;
    partOfSpeech?: string | null;
    notes?: string | null;
  }
): WordRecord | null {
  const db = getDb();

  const runUpdate = db.transaction((): boolean => {
    const existing = db
      .prepare(`SELECT * FROM words WHERE id = ?`)
      .get(id) as WordRow | undefined;

    if (!existing) return false;

    const nextEnglish =
      patch.english !== undefined ? cleanText(patch.english) : existing.english;
    const nextTurkish =
      patch.turkish !== undefined ? cleanText(patch.turkish) : existing.turkish;

    if (!nextEnglish || !nextTurkish) {
      throw new Error('INVALID_WORD_FIELDS');
    }

    const nextNormalized = normalizeEnglish(nextEnglish);
    if (nextNormalized !== existing.english_normalized) {
      const conflict = db
        .prepare(`SELECT id FROM words WHERE english_normalized = ? AND id != ?`)
        .get(nextNormalized, id);
      if (conflict) {
        throw new Error('DUPLICATE_WORD');
      }
    }

    const nextPos =
      patch.partOfSpeech !== undefined
        ? patch.partOfSpeech
          ? cleanText(patch.partOfSpeech)
          : null
        : existing.part_of_speech;
    const nextNotes =
      patch.notes !== undefined
        ? patch.notes
          ? cleanText(patch.notes)
          : null
        : existing.notes;
    const now = new Date().toISOString();

    db.prepare(
      `UPDATE words
       SET english = ?,
           english_normalized = ?,
           turkish = ?,
           part_of_speech = ?,
           notes = ?,
           updated_at = ?
       WHERE id = ?`
    ).run(
      nextEnglish,
      nextNormalized,
      nextTurkish,
      nextPos,
      nextNotes,
      now,
      id
    );

    db.prepare(
      `INSERT INTO word_history (
        id, word_id, source_pdf_id, source_pdf_name, event_type, previous_turkish, new_turkish, created_at
      ) VALUES (?, ?, NULL, NULL, 'edited', ?, ?, ?)`
    ).run(crypto.randomUUID(), id, existing.turkish, nextTurkish, now);

    return true;
  });

  const found = runUpdate();
  return found ? getWordById(id) : null;
}

export function deleteWord(id: string): boolean {
  const db = getDb();

  const runDelete = db.transaction((): boolean => {
    const existing = db
      .prepare(`SELECT id FROM words WHERE id = ?`)
      .get(id) as { id: string } | undefined;
    if (!existing) return false;

    const affectedPdfs = db
      .prepare(
        `SELECT DISTINCT source_pdf_id FROM word_sources WHERE word_id = ?`
      )
      .all(id) as { source_pdf_id: string }[];

    db.prepare(`DELETE FROM words WHERE id = ?`).run(id);

    for (const row of affectedPdfs) {
      recalculatePdfWordCount(db, row.source_pdf_id);
    }

    return true;
  });

  return runDelete();
}

export function getDashboardStats(): DashboardStats {
  const db = getDb();

  const pdfCountRow = db
    .prepare(`SELECT COUNT(*) AS cnt FROM pdf_sources`)
    .get() as { cnt: number };

  const wordRows = db
    .prepare(`SELECT correct_count, wrong_count, streak FROM words`)
    .all() as { correct_count: number; wrong_count: number; streak: number }[];

  let totalCorrect = 0;
  let totalWrong = 0;
  let weakWordsCount = 0;

  for (const row of wordRows) {
    totalCorrect += row.correct_count;
    totalWrong += row.wrong_count;
    if (isWeakWord(row)) {
      weakWordsCount += 1;
    }
  }

  const totalAttempts = totalCorrect + totalWrong;
  const overallAccuracy =
    totalAttempts > 0
      ? Math.round((totalCorrect / totalAttempts) * 1000) / 10
      : 0;

  return {
    totalWords: wordRows.length,
    totalPdfs: pdfCountRow.cnt,
    totalAttempts,
    overallAccuracy,
    weakWordsCount,
  };
}
