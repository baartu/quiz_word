import assert from 'node:assert/strict';
import test from 'node:test';
import {
  extractTextFromPdfBuffer,
  parsePdfBuffer,
  parseVocabularyText,
} from '../src/lib/pdf-parser';
import { createSyntheticVocabPdf } from './fixtures/pdf-generator';

test('parses dash, en-dash, em-dash, colon, equals, and arrow separators', () => {
  const input = [
    'abandon - terk etmek',
    'vivid – canlı',
    'elusive — yakalanması zor',
    'meticulous: titiz, özenli',
    'feasible = uygulanabilir',
    'mitigate -> hafifletmek',
    'well-known - iyi bilinen',
  ].join('\n');

  const results = parseVocabularyText(input);
  assert.equal(results.length, 7);

  assert.deepEqual(
    results.map((r) => ({ english: r.english, turkish: r.turkish, needsReview: r.needsReview })),
    [
      { english: 'abandon', turkish: 'terk etmek', needsReview: false },
      { english: 'vivid', turkish: 'canlı', needsReview: false },
      { english: 'elusive', turkish: 'yakalanması zor', needsReview: false },
      { english: 'meticulous', turkish: 'titiz, özenli', needsReview: false },
      { english: 'feasible', turkish: 'uygulanabilir', needsReview: false },
      { english: 'mitigate', turkish: 'hafifletmek', needsReview: false },
      { english: 'well-known', turkish: 'iyi bilinen', needsReview: false },
    ]
  );
  assert.ok(results.every((r) => r.confidence === 'high' && r.tempId.length > 0));
});

test('parses tabular multi-space and tab-delimited columns including POS column', () => {
  const input = [
    'Word\tPOS\tMeaning',
    'abundant\tbol, bereketli',
    'abstain    kaçınmak, uzak durmak',
    '1\tacquire\tv.\tedinmek, kazanmak',
    '2   resilient   adj.   dayanıklı, esnek',
    '3 | deteriorate | v. | kötüleşmek, bozulmak',
  ].join('\n');

  const results = parseVocabularyText(input);
  assert.equal(results.length, 5);

  assert.equal(results[0].english, 'abundant');
  assert.equal(results[0].turkish, 'bol, bereketli');
  assert.equal(results[0].partOfSpeech, undefined);

  assert.equal(results[1].english, 'abstain');
  assert.equal(results[1].turkish, 'kaçınmak, uzak durmak');

  assert.equal(results[2].english, 'acquire');
  assert.equal(results[2].partOfSpeech, 'v.');
  assert.equal(results[2].turkish, 'edinmek, kazanmak');

  assert.equal(results[3].english, 'resilient');
  assert.equal(results[3].partOfSpeech, 'adj.');
  assert.equal(results[3].turkish, 'dayanıklı, esnek');

  assert.equal(results[4].english, 'deteriorate');
  assert.equal(results[4].partOfSpeech, 'v.');
  assert.equal(results[4].turkish, 'kötüleşmek, bozulmak');
});

test('parses bulleted and numbered lists and extracts part-of-speech markers cleanly', () => {
  const input = [
    '• 1. acquire (v.) - edinmek, kazanmak',
    '- [n] obstacle : engel',
    '2) ubiquitous (adj) – her yerde bulunan',
    '* inevitably (adv.) => kaçınılmaz olarak',
    '3. take over (phr. v.) -> devralmak',
    '4. verb - fiil',
  ].join('\n');

  const results = parseVocabularyText(input);
  assert.equal(results.length, 6);

  assert.equal(results[0].english, 'acquire');
  assert.equal(results[0].partOfSpeech, 'v.');
  assert.equal(results[0].turkish, 'edinmek, kazanmak');

  assert.equal(results[1].english, 'obstacle');
  assert.equal(results[1].partOfSpeech, 'n.');
  assert.equal(results[1].turkish, 'engel');

  assert.equal(results[2].english, 'ubiquitous');
  assert.equal(results[2].partOfSpeech, 'adj.');
  assert.equal(results[2].turkish, 'her yerde bulunan');

  assert.equal(results[3].english, 'inevitably');
  assert.equal(results[3].partOfSpeech, 'adv.');
  assert.equal(results[3].turkish, 'kaçınılmaz olarak');

  assert.equal(results[4].english, 'take over');
  assert.equal(results[4].partOfSpeech, 'phr.');
  assert.equal(results[4].turkish, 'devralmak');

  // Ensure a headword that is itself a POS word ("verb") is not stripped empty
  assert.equal(results[5].english, 'verb');
  assert.equal(results[5].turkish, 'fiil');
});

test('handles multi-line wrapped Turkish meanings and filters noisy headers/page numbers', () => {
  const input = [
    'YDS Vocabulary',
    'https://example.com/yds-words',
    '14.12.2026',
    'Unit 1: Academic Words',
    '',
    '1. meticulous : titiz, aşırı derecede özenli,',
    'ayrıntılara dikkat eden',
    'Sayfa 1 / 5',
    '2. bolster - desteklemek, güçlendirmek ve',
    'ayakta tutmak',
    '2',
    '-- 2 of 5 --',
    '3. concise = özlü, kısa ve net',
  ].join('\n');

  const results = parseVocabularyText(input);
  assert.equal(results.length, 3);

  assert.equal(results[0].english, 'meticulous');
  assert.equal(
    results[0].turkish,
    'titiz, aşırı derecede özenli, ayrıntılara dikkat eden'
  );
  assert.equal(results[0].needsReview, false);

  assert.equal(results[1].english, 'bolster');
  assert.equal(results[1].turkish, 'desteklemek, güçlendirmek ve ayakta tutmak');
  assert.equal(results[1].needsReview, false);

  assert.equal(results[2].english, 'concise');
  assert.equal(results[2].turkish, 'özlü, kısa ve net');
});

test('flags suspicious lines with needsReview and Turkish reason', () => {
  const input = [
    '1. orphanword',
    'This is an unusually long English sentence from a paragraph that has too many words - uzun cümle',
    'garbled\uFFFDword - bozuk karakter',
    'ambiguous : part1 - anlam',
    'normal - normal anlam',
  ].join('\n');

  const results = parseVocabularyText(input);
  assert.equal(results.length, 5);

  // Missing Turkish
  assert.equal(results[0].english, 'orphanword');
  assert.equal(results[0].turkish, '');
  assert.equal(results[0].needsReview, true);
  assert.equal(results[0].confidence, 'low');
  assert.ok(results[0].reason && results[0].reason.includes('Türkçe'));

  // Long English side
  assert.equal(results[1].needsReview, true);
  assert.equal(results[1].confidence, 'low');
  assert.ok(results[1].reason && results[1].reason.includes('uzun'));

  // Non-Latin / replacement char anomaly
  assert.equal(results[2].needsReview, true);
  assert.equal(results[2].confidence, 'low');
  assert.ok(results[2].reason && results[2].reason.includes('karakter'));

  // Ambiguous split
  assert.equal(results[3].needsReview, true);
  assert.ok(results[3].reason && results[3].reason.includes('ayırıcı'));

  // Clean entry
  assert.equal(results[4].needsReview, false);
  assert.equal(results[4].confidence, 'high');
  assert.equal(results[4].reason, undefined);
});

test('end-to-end: generates real binary PDF with pdf-lib and parses via parsePdfBuffer', async () => {
  const pdfBuffer = await createSyntheticVocabPdf([
    {
      lines: [
        'YDS Vocabulary',
        'Page 1 of 2',
        '• 1. acquire (v.) - edinmek, kazanmak',
        '- [n] obstacle : engel',
        'feasible = uygulanabilir',
        'mitigate -> hafifletmek, azaltmak',
        'meticulous : titiz, son derece özenli,',
        'detaylara önem veren',
      ],
    },
    {
      lines: ['Sayfa 2', '14.12.2026'],
      tableRows: [
        { col1: 'abundant', col2: 'bol, bereketli' },
        { col1: 'vivid', col2: 'adj.', col3: 'güçlü, belirgin' },
      ],
    },
  ]);

  const extracted = await extractTextFromPdfBuffer(pdfBuffer);
  assert.equal(extracted.pageCount, 2);
  assert.equal(extracted.pages.length, 2);
  assert.ok(extracted.text.includes('acquire'));
  assert.ok(extracted.text.includes('abundant'));

  const preview = await parsePdfBuffer(pdfBuffer, 'yds-deneme.pdf');
  assert.equal(preview.sourcePdfName, 'yds-deneme.pdf');
  assert.equal(preview.fileSize, pdfBuffer.byteLength);
  assert.equal(preview.pageCount, 2);
  assert.ok(preview.rawTextSample.length > 0);
  assert.equal(preview.candidates.length, 7);

  const byWord = new Map(preview.candidates.map((c) => [c.english, c]));

  assert.equal(byWord.get('acquire')?.partOfSpeech, 'v.');
  assert.equal(byWord.get('acquire')?.turkish, 'edinmek, kazanmak');

  assert.equal(byWord.get('obstacle')?.partOfSpeech, 'n.');
  assert.equal(byWord.get('obstacle')?.turkish, 'engel');

  assert.equal(byWord.get('feasible')?.turkish, 'uygulanabilir');
  assert.equal(byWord.get('mitigate')?.turkish, 'hafifletmek, azaltmak');
  assert.equal(
    byWord.get('meticulous')?.turkish,
    'titiz, son derece özenli, detaylara önem veren'
  );
  assert.equal(byWord.get('abundant')?.turkish, 'bol, bereketli');
  assert.equal(byWord.get('vivid')?.partOfSpeech, 'adj.');
  assert.equal(byWord.get('vivid')?.turkish, 'güçlü, belirgin');
});

test('rejects empty or invalid PDF buffer cleanly in extractTextFromPdfBuffer', async () => {
  await assert.rejects(
    () => extractTextFromPdfBuffer(Buffer.alloc(0)),
    /boş PDF/i
  );

  await assert.rejects(() =>
    extractTextFromPdfBuffer(Buffer.from('not-a-valid-pdf-file', 'utf8'))
  );
});
