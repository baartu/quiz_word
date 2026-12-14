import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { GET as getHealth } from '../src/app/api/health/route';
import { GET as getPdfs } from '../src/app/api/pdfs/route';
import { DELETE as deletePdfRoute } from '../src/app/api/pdfs/[id]/route';
import { POST as parsePdfRoute } from '../src/app/api/pdfs/parse/route';
import { POST as commitPdfRoute } from '../src/app/api/pdfs/commit/route';
import { GET as getWordsRoute, POST as createWordRoute } from '../src/app/api/words/route';
import { PATCH as patchWordRoute, DELETE as deleteWordRoute } from '../src/app/api/words/[id]/route';
import { POST as startQuizRoute } from '../src/app/api/quiz/start/route';
import { POST as submitQuizRoute } from '../src/app/api/quiz/submit/route';
import { GET as getStatsRoute } from '../src/app/api/stats/route';
import {
  closeDb,
  commitUploads,
  createManualWord,
  deletePdfSource,
  deleteWord,
  getDashboardStats,
  listPdfSources,
  listWords,
  mergeTurkishMeanings,
  updateWord,
} from '../src/lib/db';
import {
  calculateWordWeight,
  evaluateAnswer,
  selectWeightedWords,
  startQuizSession,
  submitQuizSession,
} from '../src/lib/quiz-engine';

let tempDir: string;

beforeEach(() => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ecehocayds-test-'));
  process.env.DB_PATH = path.join(tempDir, 'vocab.db');
});

afterEach(() => {
  closeDb();
  delete process.env.DB_PATH;
  fs.rmSync(tempDir, { recursive: true, force: true });
});

describe('mergeTurkishMeanings', () => {
  it('avoids duplicating identical or case-variant meanings', () => {
    assert.deepEqual(mergeTurkishMeanings('terk etmek; bırakmak', 'Bırakmak'), {
      merged: 'terk etmek; bırakmak',
      changed: false,
    });
    assert.deepEqual(
      mergeTurkishMeanings('terk etmek (bir yeri)', 'terk etmek'),
      {
        merged: 'terk etmek (bir yeri)',
        changed: false,
      }
    );
  });

  it('merges genuinely new meanings cleanly without substring false positives', () => {
    assert.deepEqual(mergeTurkishMeanings('açıklamak', 'açık'), {
      merged: 'açıklamak; açık',
      changed: true,
    });
    assert.deepEqual(
      mergeTurkishMeanings('terk etmek', 'terk etmek, vazgeçmek'),
      {
        merged: 'terk etmek; vazgeçmek',
        changed: true,
      }
    );
  });
});

describe('DB persistence & non-overwrite isolation', () => {
  it('preserves PDF #1 words, stats, and merges new meanings from PDF #2', () => {
    const res1 = commitUploads({
      uploads: [
        {
          sourcePdfName: 'yds-hafta-1.pdf',
          fileSize: 1200,
          items: [
            { english: 'abandon', turkish: 'terk etmek', partOfSpeech: 'v.' },
            { english: 'abundant', turkish: 'bol, bereketli', partOfSpeech: 'adj.' },
            { english: 'Abandon', turkish: 'bırakmak' }, // duplicate in same PDF
          ],
        },
      ],
    });

    assert.equal(res1.sources.length, 1);
    assert.equal(res1.addedCount, 2);
    assert.equal(res1.skippedDuplicatesInSamePdf, 1);
    assert.equal(res1.sources[0].wordCount, 2);

    // Simulate quiz attempt on 'abandon' so we verify stats are preserved across PDF #2 upload
    const initialWords = listWords();
    const abandon = initialWords.find((w) => w.englishNormalized === 'abandon')!;
    const session = startQuizSession({
      sourcePdfIds: [res1.sources[0].id],
      direction: 'en-tr',
      mode: 'typing',
      questionCount: 2,
    });
    const abandonQuestion = session.questions.find(
      (q) => q.wordId === abandon.id
    )!;
    submitQuizSession({
      sessionId: session.sessionId,
      answers: [
        {
          questionId: abandonQuestion.questionId,
          wordId: abandon.id,
          userAnswer: 'terk etmek',
          direction: 'en-tr',
        },
      ],
    });

    // Commit PDF #2 with overlapping words (one identical meaning, one new meaning) + 1 new word
    const res2 = commitUploads({
      uploads: [
        {
          sourcePdfName: 'yds-hafta-2.pdf',
          fileSize: 2400,
          items: [
            { english: 'abandon', turkish: 'vazgeçmek' },
            { english: 'abundant', turkish: 'bol' },
            { english: 'mitigate', turkish: 'hafifletmek', partOfSpeech: 'v.' },
          ],
        },
      ],
    });

    assert.equal(res2.addedCount, 1);
    assert.equal(res2.mergedMeaningCount, 1);
    assert.equal(res2.linkedExistingCount, 1);
    assert.equal(res2.sources[0].wordCount, 3);

    const allWords = listWords();
    assert.equal(allWords.length, 3);

    const abandonAfter = allWords.find(
      (w) => w.englishNormalized === 'abandon'
    )!;
    assert.equal(abandonAfter.turkish, 'terk etmek; vazgeçmek');
    assert.equal(abandonAfter.correctCount, 1);
    assert.equal(abandonAfter.streak, 1);
    assert.equal(abandonAfter.sources.length, 2);
    assert.deepEqual(
      abandonAfter.history.map((h) => h.eventType),
      ['added', 'meaning_merged']
    );

    const abundantAfter = allWords.find(
      (w) => w.englishNormalized === 'abundant'
    )!;
    assert.equal(abundantAfter.sources.length, 2);
    assert.deepEqual(
      abundantAfter.history.map((h) => h.eventType),
      ['added', 'source_linked']
    );

    // Filter by PDF #1 vs PDF #2
    assert.equal(listWords({ sourcePdfId: res1.sources[0].id }).length, 2);
    assert.equal(listWords({ sourcePdfId: res2.sources[0].id }).length, 3);
  });

  it('deletes PDF source without deleting words shared with other PDFs or manual words', () => {
    const manual = createManualWord({
      english: 'ubiquitous',
      turkish: 'her yerde bulunan',
    });

    const res1 = commitUploads({
      uploads: [
        {
          sourcePdfName: 'pdf1.pdf',
          fileSize: 500,
          items: [
            { english: 'shared', turkish: 'paylaşılan' },
            { english: 'only-pdf1', turkish: 'sadece bir' },
          ],
        },
      ],
    });
    const res2 = commitUploads({
      uploads: [
        {
          sourcePdfName: 'pdf2.pdf',
          fileSize: 500,
          items: [{ english: 'shared', turkish: 'paylaşılan' }],
        },
      ],
    });

    const delResult = deletePdfSource(res1.sources[0].id);
    assert.equal(delResult.found, true);
    assert.equal(delResult.deletedOrphanWordsCount, 1);
    assert.equal(delResult.preservedSharedWordsCount, 1);

    const remainingWords = listWords();
    assert.equal(remainingWords.length, 2);
    assert.ok(remainingWords.some((w) => w.id === manual.id));
    const sharedWord = remainingWords.find(
      (w) => w.englishNormalized === 'shared'
    )!;
    assert.equal(sharedWord.sources.length, 1);
    assert.equal(sharedWord.sources[0].sourcePdfId, res2.sources[0].id);
    assert.equal(listPdfSources().length, 1);
  });

  it('supports manual edit and delete with history tracking', () => {
    const created = createManualWord({
      english: 'feasible',
      turkish: 'yapılabilir',
    });
    const updated = updateWord(created.id, {
      turkish: 'uygulanabilir; makul',
      notes: 'YDS sık çıkan',
    })!;
    assert.equal(updated.turkish, 'uygulanabilir; makul');
    assert.equal(updated.notes, 'YDS sık çıkan');
    assert.equal(updated.history.at(-1)?.eventType, 'edited');

    assert.equal(deleteWord(created.id), true);
    assert.equal(listWords().length, 0);
  });
});

describe('Quiz Engine', () => {
  it('supports diacritic-tolerant and multi-meaning typing evaluation', () => {
    assert.equal(
      evaluateAnswer('birakmak', 'terk etmek; bırakmak', 'en-tr', 'typing'),
      true
    );
    assert.equal(
      evaluateAnswer('  TERK ETMEK ', 'terk etmek; bırakmak', 'en-tr', 'typing'),
      true
    );
    assert.equal(
      evaluateAnswer('ogrenmek', 'öğrenmek, kavramak', 'en-tr', 'typing'),
      true
    );
    assert.equal(
      evaluateAnswer('yanlis', 'terk etmek; bırakmak', 'en-tr', 'typing'),
      false
    );
  });

  it('prioritizes words with mistakes in weighted selection', () => {
    const mastered = { id: 'm', wrongCount: 0, correctCount: 5, streak: 3 };
    const weak = { id: 'w', wrongCount: 4, correctCount: 1, streak: 0 };

    assert.equal(calculateWordWeight(mastered), 0.5);
    assert.ok(calculateWordWeight(weak) > 10);

    let weakFirstCount = 0;
    for (let i = 0; i < 200; i++) {
      const picked = selectWeightedWords([mastered, weak], 1);
      if (picked[0].id === 'w') weakFirstCount += 1;
    }
    assert.ok(weakFirstCount > 150);
  });

  it('isolates quiz_start stats until quiz_submit is called', () => {
    commitUploads({
      uploads: [
        {
          sourcePdfName: 'quiz.pdf',
          fileSize: 300,
          items: [
            { english: 'enhance', turkish: 'artırmak; geliştirmek' },
            { english: 'scarce', turkish: 'kıt, nadir' },
          ],
        },
      ],
    });

    const started = startQuizSession({
      sourcePdfIds: 'all',
      direction: 'en-tr',
      mode: 'multiple-choice',
      questionCount: 2,
    });

    assert.equal(started.questions.length, 2);
    assert.equal(started.questions[0].options?.length, 4);

    // Stats must still be 0 before submit
    const statsBefore = getDashboardStats();
    assert.equal(statsBefore.totalAttempts, 0);

    const answers = started.questions.map((q, idx) => ({
      questionId: q.questionId,
      wordId: q.wordId,
      userAnswer: idx === 0 ? q.correctAnswer : 'yanlış cevap',
      direction: q.direction,
    }));

    const submitted = submitQuizSession({
      sessionId: started.sessionId,
      answers,
    });

    assert.equal(submitted.score, 1);
    assert.equal(submitted.totalQuestions, 2);
    assert.equal(submitted.accuracy, 50);

    const statsAfter = getDashboardStats();
    assert.equal(statsAfter.totalAttempts, 2);
    assert.equal(statsAfter.overallAccuracy, 50);
    assert.equal(statsAfter.weakWordsCount, 1);

    // Prevent double submission
    assert.throws(() =>
      submitQuizSession({ sessionId: started.sessionId, answers })
    );
  });
});

async function createSamplePdfBytes(lines: string[]): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([600, 800]);
  let y = 740;
  for (const line of lines) {
    page.drawText(line, { x: 48, y, size: 12, font });
    y -= 20;
  }
  return await doc.save();
}

describe('Next.js API route handlers integration', () => {
  it('handles parse -> commit -> words -> quiz -> stats -> delete end-to-end', async () => {
    const healthRes = await getHealth();
    assert.equal(healthRes.status, 200);
    const healthJson = (await healthRes.json()) as { ok: boolean };
    assert.equal(healthJson.ok, true);

    const pdfBytes = await createSamplePdfBytes([
      'abandon - terk etmek',
      'feasible = uygulanabilir',
      'mitigate: hafifletmek',
    ]);
    const formData = new FormData();
    formData.append(
      'files',
      new File([Buffer.from(pdfBytes)], 'yds-sample.pdf', {
        type: 'application/pdf',
      })
    );

    const parseRes = await parsePdfRoute(
      new Request('http://localhost/api/pdfs/parse', {
        method: 'POST',
        body: formData,
      })
    );
    assert.equal(parseRes.status, 200);
    const parseJson = (await parseRes.json()) as {
      previews: { sourcePdfName: string; candidates: { english: string; turkish: string }[] }[];
    };
    assert.equal(parseJson.previews.length, 1);
    assert.equal(parseJson.previews[0].sourcePdfName, 'yds-sample.pdf');
    assert.ok(parseJson.previews[0].candidates.length >= 3);

    const commitRes = await commitPdfRoute(
      new Request('http://localhost/api/pdfs/commit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          uploads: [
            {
              sourcePdfName: 'yds-sample.pdf',
              fileSize: pdfBytes.byteLength,
              items: parseJson.previews[0].candidates.map((c) => ({
                english: c.english,
                turkish: c.turkish,
              })),
            },
          ],
        }),
      })
    );
    assert.equal(commitRes.status, 201);
    const commitJson = (await commitRes.json()) as {
      sources: { id: string }[];
      addedCount: number;
    };
    assert.equal(commitJson.addedCount, 3);
    const pdfId = commitJson.sources[0].id;

    const pdfsRes = await getPdfs();
    assert.equal(pdfsRes.status, 200);
    const pdfsJson = (await pdfsRes.json()) as { id: string }[];
    assert.equal(pdfsJson.length, 1);

    const manualRes = await createWordRoute(
      new Request('http://localhost/api/words', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          english: 'scarce',
          turkish: 'kit, nadir',
          partOfSpeech: 'adj.',
        }),
      })
    );
    assert.equal(manualRes.status, 201);
    const manualWord = (await manualRes.json()) as { id: string };

    const patchRes = await patchWordRoute(
      new Request(`http://localhost/api/words/${manualWord.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ turkish: 'kıt, nadir' }),
      }),
      { params: Promise.resolve({ id: manualWord.id }) }
    );
    assert.equal(patchRes.status, 200);

    const wordsFilteredRes = await getWordsRoute(
      new Request(`http://localhost/api/words?sourcePdfId=${pdfId}&search=mitigate`)
    );
    const wordsFiltered = (await wordsFilteredRes.json()) as { english: string }[];
    assert.equal(wordsFiltered.length, 1);
    assert.equal(wordsFiltered[0].english, 'mitigate');

    const startRes = await startQuizRoute(
      new Request('http://localhost/api/quiz/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sourcePdfIds: [pdfId],
          direction: 'en-tr',
          mode: 'typing',
          questionCount: 2,
        }),
      })
    );
    assert.equal(startRes.status, 201);
    const startJson = (await startRes.json()) as {
      sessionId: string;
      questions: { questionId: string; wordId: string; correctAnswer: string; direction: 'en-tr' | 'tr-en' }[];
    };
    assert.equal(startJson.questions.length, 2);

    const submitRes = await submitQuizRoute(
      new Request('http://localhost/api/quiz/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: startJson.sessionId,
          answers: startJson.questions.map((q) => ({
            questionId: q.questionId,
            wordId: q.wordId,
            userAnswer: q.correctAnswer,
            direction: q.direction,
          })),
        }),
      })
    );
    assert.equal(submitRes.status, 200);
    const submitJson = (await submitRes.json()) as { score: number; accuracy: number };
    assert.equal(submitJson.score, 2);
    assert.equal(submitJson.accuracy, 100);

    const statsRes = await getStatsRoute();
    const statsJson = (await statsRes.json()) as { totalWords: number; totalPdfs: number };
    assert.equal(statsJson.totalWords, 4);
    assert.equal(statsJson.totalPdfs, 1);

    const delPdfRes = await deletePdfRoute(
      new Request(`http://localhost/api/pdfs/${pdfId}`, { method: 'DELETE' }),
      { params: Promise.resolve({ id: pdfId }) }
    );
    assert.equal(delPdfRes.status, 200);

    const delWordRes = await deleteWordRoute(
      new Request(`http://localhost/api/words/${manualWord.id}`, { method: 'DELETE' }),
      { params: Promise.resolve({ id: manualWord.id }) }
    );
    assert.equal(delWordRes.status, 200);
  });
});
