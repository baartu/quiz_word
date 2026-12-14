# EceHoca YDS — PDF Kelime Bankası ve Akıllı Quiz Uygulaması

**EceHoca YDS**, YDS / YÖKDİL / TOEFL kelime PDF'lerinizi yükleyip otomatik olarak ayrıştıran, önceki PDF'lerden gelen kelimeleri **asla ezmeden** tek bir kalıcı SQLite veritabanında birleştiren, kaynak geçmişini takip eden ve yanlış yaptığınız kelimelere öncelik veren akıllı quiz uygulamasıdır.

> **English Summary:** EceHoca YDS is a Next.js + SQLite (better-sqlite3) vocabulary study app built for Turkish learners preparing for YDS/academic English exams. It parses multi-format PDF word lists, previews and edits extracted pairs before saving, merges overlapping words non-destructively with full per-PDF provenance (`word_sources` & `word_history`), and runs adaptive weighted quizzes (`en-tr`, `tr-en`, `mixed`; multiple-choice & typing).

---

## Temel Özellikler / Key Features

- **Çoklu PDF Yükleme ve Düzenlenebilir Önizleme (`PDF Yükle & Kaynaklar`)**:
  - Aynı anda birden fazla `.pdf` dosyasını sürükleyip bırakarak tarayın (`POST /api/pdfs/parse`).
  - Ayrıştırılan İngilizce–Türkçe çiftlerini veritabanına kaydetmeden önce tabloda düzenleyin, eksik satır ekleyin veya hatalı/gürültü satırları silin.
  - Şüpheli satırlar `needsReview: true` ve Türkçe açıklama (`reason`) ile vurgulanır.
- **Üzerine Yazmayan (Non-Destructive) Veri İzolasyonu**:
  - Her PDF kaydı benzersiz bir `source_pdf_id` (UUID) alır (`POST /api/pdfs/commit`).
  - Yeni bir PDF yüklendiğinde önceki PDF'lerdeki kelimeler **silinmez veya üzerine yazılmaz**.
  - Aynı İngilizce kelime (`english_normalized`) başka bir PDF'te de varsa mevcut istatistikler (`correct_count`, `wrong_count`, `streak`) korunur, yeni PDF `word_sources` tablosuna bağlanır (`source_linked`) ve farklı bir Türkçe anlam varsa anlamlar birleştirilir (`meaning_merged`), tüm değişiklikler `word_history` tablosuna işlenir.
  - Bir PDF silindiğinde (`DELETE /api/pdfs/[id]`), başka PDF'lerle paylaşılan kelimeler korunur; yalnızca hiçbir kaynağı kalmayan yetim kelimeler temizlenir (`?keepOrphans=true` ile onlar da saklanabilir).
- **Akıllı ve İzole Quiz Motoru (`Quiz Ekranı`)**:
  - **Kaynak Filtresi:** Tüm kelimeler veya seçili bir/birkaç PDF.
  - **Soru Yönü:** İngilizce → Türkçe (`en-tr`), Türkçe → İngilizce (`tr-en`) veya Karışık (`mixed`).
  - **Mod:** Çoktan Seçmeli (`multiple-choice`, 4 şık, 1–4 klavye kısayolları) veya Yazarak Cevaplama (`typing`, Türkçe karakter/büyük-küçük harf ve `;` / `,` ile ayrılmış çoklu anlam toleranslı).
  - **Ağırlıklı Seçim:** Yanlış sayısı yüksek ve serisi (`streak`) düşük kelimeler otomatik olarak daha sık sorulur (`calculateWordWeight`).
  - **Oturum İzolasyonu:** `POST /api/quiz/start` soruları `quiz_sessions` tablosuna kaydeder ancak kelime istatistiklerini değiştirmez; istatistikler yalnızca `POST /api/quiz/submit` çağrıldığında güncellenir.
- **Kelime Bankası ve Kaynak Geçmişi (`Kelime Bankası / Sözlük`)**:
  - İngilizce/Türkçe arama, PDF kaynağı filtresi ve durum filtresi (`Tümü`, `Zorlanılanlar`, `Öğrenilenler`).
  - Manuel kelime ekleme (`POST /api/words`), satır içi düzenleme (`PATCH /api/words/[id]`) ve her kelimenin `sources[]` + `history[]` zaman çizelgesini gösteren **Geçmiş & Kaynaklar** çekmecesi.

---

## Mimari ve Dizin Yapısı / Architecture

- **Framework:** Next.js 16 (`App Router`, `output: "standalone"`) + React 19 + TypeScript
- **Stil:** Tailwind CSS v4 (`@tailwindcss/postcss`, `src/app/globals.css`) + `lucide-react`
- **Veritabanı:** SQLite (`better-sqlite3`, WAL modu + `foreign_keys = ON`) — `DB_PATH` ortam değişkeni veya varsayılan `./data/vocab.db`
- **PDF Ayrıştırma:** `pdf-parse` v2 (`pdfjs-dist/legacy/build/pdf.mjs` ile koordinat/sütun farkındalıklı metin çıkarımı)
- **Testler:** `tsx --test` (`node:test` + `pdf-lib` ile gerçek ikili PDF üretimi)

```text
ecehocayds/
├── src/
│   ├── types/vocab.ts               # Paylaşılan TypeScript veri sözleşmeleri
│   ├── lib/
│   │   ├── pdf-parser.ts            # extractTextFromPdfBuffer, parseVocabularyText, parsePdfBuffer
│   │   ├── db.ts                    # SQLite şeması, commit/merge mantığı, kelime & kaynak CRUD
│   │   ├── quiz-engine.ts           # Ağırlıklı seçim, çoktan seçmeli/yazma değerlendirme
│   │   └── api-helpers.ts           # Ortak HTTP yanıt/hata yardımcıları
│   ├── app/
│   │   ├── layout.tsx, globals.css, page.tsx
│   │   └── api/
│   │       ├── health/route.ts      # GET /api/health
│   │       ├── stats/route.ts       # GET /api/stats
│   │       ├── pdfs/route.ts        # GET /api/pdfs
│   │       ├── pdfs/parse/route.ts  # POST /api/pdfs/parse
│   │       ├── pdfs/commit/route.ts # POST /api/pdfs/commit
│   │       ├── pdfs/[id]/route.ts   # DELETE /api/pdfs/[id]
│   │       ├── words/route.ts       # GET, POST /api/words
│   │       ├── words/[id]/route.ts  # PATCH, DELETE /api/words/[id]
│   │       ├── quiz/start/route.ts  # POST /api/quiz/start
│   │       └── quiz/submit/route.ts # POST /api/quiz/submit
│   └── components/
│       ├── Navbar.tsx               # Üst gezinme + canlı istatistik rozeti
│       ├── PdfUploadView.tsx        # Çoklu PDF tarama, önizleme düzenleme, commit, kaynak listesi
│       ├── QuizView.tsx             # Quiz kurulum, aktif soru kartı, sonuç özeti
│       ├── VocabBankView.tsx        # Arama, filtre, manuel ekleme, geçmiş çekmecesi
│       └── utils.ts
├── tests/
│   ├── fixtures/pdf-generator.ts    # pdf-lib ile sentetik PDF üreticisi
│   ├── pdf-parser.test.ts           # Ayrıştırıcı birim & gerçek PDF testleri
│   └── backend.test.ts              # DB izolasyon, quiz motoru & API testleri
├── Dockerfile
├── docker-compose.yml
├── next.config.mjs
└── postcss.config.mjs
```

### SQLite Tabloları (`src/lib/db.ts`)

- `pdf_sources`: Yüklenen PDF kaynakları (`id`, `name`, `uploaded_at`, `file_size`, `word_count`)
- `words`: Tekil kelimeler (`english_normalized` `UNIQUE`, `turkish`, `part_of_speech`, `notes`, `correct_count`, `wrong_count`, `streak`, `last_reviewed_at`)
- `word_sources`: Kelime–PDF ilişkisi (`word_id`, `source_pdf_id`, `extracted_english`, `extracted_turkish`)
- `word_history`: Denetim kaydı (`added`, `source_linked`, `meaning_merged`, `edited`)
- `quiz_sessions`: Başlatılan ve tamamlanan quiz oturumları

---

## Kurulum ve Çalıştırma / Local Setup

### Gereksinimler / Prerequisites
- **Node.js** `>= 20` (v24 LTS ile doğrulanmıştır) ve **npm**

### Adım Adım Yerel Kurulum / Step-by-Step Local Setup

```bash
# 1. Bağımlılıkları yükleyin / Install dependencies
npm install

# 2. Geliştirme sunucusunu başlatın / Start development server
npm run dev
```

Tarayıcıda `http://localhost:3000` adresini açın.

### Production Build & Start

```bash
# Tip kontrolü / Typecheck
npx tsc --noEmit

# Testleri çalıştır / Run unit & integration tests
npm test

# Production derleme / Build production bundle
npm run build

# Production sunucusunu başlat / Start production server
npm start
```

> **Windows Notu:** `package.json` içindeki `dev` ve `build` betikleri `--webpack` bayrağını (`next dev --webpack`, `next build --webpack`) kullanır. Bu sayede `better-sqlite3` ve `pdfjs-dist` gibi `serverExternalPackages` bağımlılıklarında Turbopack'in Windows'ta junction/symlink oluştururken verdiği `os error 5` hatası önlenir.

### Ortam Değişkenleri / Environment Variables

| Değişken | Varsayılan | Açıklama |
| --- | --- | --- |
| `DB_PATH` | `./data/vocab.db` | SQLite veritabanı dosya yolu (üst klasör otomatik oluşturulur). |
| `PORT` | `3000` | Next.js sunucu portu (`next start` / Docker). |

---

## Docker ile Çalıştırma / Docker Setup

`Dockerfile` çok aşamalı (`node:22-bookworm-slim` + Next.js `standalone` çıktısı) yapılandırılmıştır ve `docker-compose.yml` SQLite veritabanını `./data:/app/data` kalıcı hacmine bağlar.

```bash
# İmajı derle ve başlat / Build and start container
docker compose up --build -d

# Logları izle / Follow logs
docker compose logs -f

# Sağlık kontrolü / Healthcheck
curl http://localhost:3000/api/health

# Durdur (veriler ./data içinde korunur) / Stop (data persists in ./data)
docker compose down
```

---

## Desteklenen PDF Formatları ve Testler / Supported PDF Formats & Testing

`src/lib/pdf-parser.ts` aşağıdaki tüm biçimleri otomatik olarak tanır:

1. **Tire / Uzun Tire:** `abandon - terk etmek`, `vivid – canlı`, `feasible — uygulanabilir`
2. **İki Nokta Üst Üste:** `meticulous: titiz, özenli`
3. **Eşittir / Ok İşaretleri:** `feasible = uygulanabilir`, `mitigate -> hafifletmek`, `enhance => geliştirmek`
4. **Tablo / Çoklu Boşluk Sütunları:** `abundant    bol, bereketli` veya `abundant\tbol`
5. **Madde İşareti ve Numaralı Listeler:** `• 1. acquire (v.) - edinmek, kazanmak`, `- [n] obstacle : engel`
6. **Sözcük Türü (POS) Etiketleri:** `(v.)`, `[n]`, `adj.`, `adv.`, `phr.`, `prep.`, `conj.`, `idiom` vb. etiketler `partOfSpeech` alanına ayrıştırılır; İngilizce kelime ve Türkçe anlam temiz kalır.
7. **Çok Satırlı Devamlar & Gürültü Filtreleme:** Başında yeni İngilizce kelime olmadan alt satıra sarkan Türkçe anlamlar bir önceki adayla birleştirilir; sayfa numaraları (`1`, `Sayfa 2`, `2 / 10`, `-- 1 of 2 --`), başlıklar (`YDS Vocabulary`, tablo başlık satırları), URL'ler ve tarihler elenir.

### Kendi PDF Formatınızı Test Etme / Testing PDF Formats

Test paketi `pdf-lib` kullanarak bellek içinde gerçek ikili PDF dosyaları oluşturur ve hem ayrıştırıcıyı hem de API/veritabanı izolasyonunu doğrular:

```bash
# Tüm testleri çalıştır (parser + backend)
npm test

# Yalnızca PDF ayrıştırıcı testlerini çalıştır
npx tsx --test tests/pdf-parser.test.ts
```

Uygulama arayüzünden yeni bir PDF formatını test etmek için **PDF Yükle & Kaynaklar** sekmesinden dosyayı seçip **"PDF'leri Tara"** butonuna tıklayın; her kartın altındaki **"Ham Metin Örneği"** bölümü PDF'ten çıkarılan ham satırları incelemenize yardımcı olur.

---

## Sorun Giderme / Troubleshooting

| Sorun | Olası Neden | Çözüm |
| --- | --- | --- |
| PDF taramasında hiç kelime çıkmıyor veya `rawTextSample` boş | PDF taranmış bir görüntü (image-only / OCR yapılmamış PDF) olabilir. | Metin seçilebilir (text-layer içeren) bir PDF kullanın veya önce OCR uygulayın; uygulama görüntüler üzerinde OCR çalıştırmaz. |
| `"geçerli bir PDF başlığına (%PDF-) sahip değil"` hatası | Dosya `.pdf` uzantılı olsa da içeriği gerçek bir PDF değil veya bozuk. | Dosyayı bir PDF görüntüleyicide açıp tekrar PDF olarak dışa aktarın; dosya boyutunun 0 byte olmadığından emin olun. |
| Bazı satırlar sarı renkle **"İnceleme Gerekli (`needsReview`)"** işaretleniyor | Ayrıştırıcı ayırıcıyı belirsiz bulmuş, İngilizce kısım aşırı uzun kalmış veya Türkçe anlamda bozuk/Latin dışı karakter tespit etmiş olabilir. | Önizleme tablosunda ilgili satırın `İngilizce` / `Türkçe` / `Tür` alanlarını doğrudan düzeltin veya gürültü satırı silin; ardından **"Veritabanına Kaydet"** butonuna tıklayın. |
| Sütunlu tabloda İngilizce ve Türkçe kelimeler bitişik veya ters ayrılmış | PDF'teki sütun boşlukları çok dar veya aynı satırda birden fazla sütun yan yana dizilmiş olabilir. | Önizleme tablosunda satırı düzenleyin; ham metni kontrol etmek için karttaki ham metin önizlemesini açın. |
| `npm run build` Windows'ta `os error 5` / symlink hatası veriyor | Next.js Turbopack Windows'ta `serverExternalPackages` için junction oluşturma yetkisi isteyebilir. | `package.json` içindeki `next build --webpack` komutunu kullanın (varsayılan olarak yapılandırılmıştır). |
| Veritabanı yazılamıyor (`SQLITE_CANTOPEN` / izin hatası) | `DB_PATH` dizini yazılabilir değil veya Docker hacmi salt-okunur bağlanmış. | `data/` klasörünün yazma izinlerini kontrol edin veya geçerli bir `DB_PATH` yolu tanımlayın. |
