'use client';

import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  BrainCircuit,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileText,
  FileUp,
  Loader2,
  Plus,
  ScanSearch,
  ShieldCheck,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import type {
  CommitUploadPayload,
  CommitUploadResult,
  ParsedWordCandidate,
  PdfParsePreview,
  PdfSourceRecord,
} from '@/types/vocab';
import {
  extractApiError,
  formatBytes,
  formatDateTr,
  PART_OF_SPEECH_SUGGESTIONS,
} from './utils';

interface PdfUploadViewProps {
  pdfs: PdfSourceRecord[];
  pdfsLoading: boolean;
  onRefreshData: () => Promise<void>;
  onStartQuizForPdf: (pdfId: string) => void;
  onViewWordsForPdf: (pdfId: string) => void;
}

export default function PdfUploadView({
  pdfs,
  pdfsLoading,
  onRefreshData,
  onStartQuizForPdf,
  onViewWordsForPdf,
}: PdfUploadViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [isDragging, setIsDragging] = useState(false);

  const [isParsing, setIsParsing] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [previews, setPreviews] = useState<PdfParsePreview[]>([]);
  const [expandedRawIds, setExpandedRawIds] = useState<Record<string, boolean>>({});

  const [isCommitting, setIsCommitting] = useState(false);
  const [commitError, setCommitError] = useState<string | null>(null);
  const [commitResult, setCommitResult] = useState<CommitUploadResult | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<PdfSourceRecord | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteBanner, setDeleteBanner] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const addFiles = (incoming: FileList | File[]) => {
    const arr = Array.from(incoming).filter(
      (f) =>
        f.type === 'application/pdf' ||
        f.name.toLowerCase().endsWith('.pdf')
    );

    if (arr.length === 0) {
      setParseError('Lütfen yalnızca .pdf uzantılı dosyalar seçin.');
      return;
    }

    setParseError(null);
    setCommitResult(null);
    setSelectedFiles((prev) => {
      const existingKeys = new Set(prev.map((f) => `${f.name}-${f.size}`));
      const uniqueNew = arr.filter(
        (f) => !existingKeys.has(`${f.name}-${f.size}`)
      );
      return [...prev, ...uniqueNew];
    });
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      addFiles(e.dataTransfer.files);
    }
  };

  const removeQueuedFile = (index: number) => {
    setSelectedFiles((prev) => prev.filter((_, i) => i !== index));
  };

  const handleScanPdfs = async () => {
    if (selectedFiles.length === 0) return;

    setIsParsing(true);
    setParseError(null);
    setCommitError(null);
    setCommitResult(null);

    try {
      const formData = new FormData();
      selectedFiles.forEach((file) => {
        formData.append('files', file);
      });

      const response = await fetch('/api/pdfs/parse', {
        method: 'POST',
        body: formData,
      });

      if (!response.ok) {
        const msg = await extractApiError(
          response,
          "PDF dosyaları taranırken bir hata oluştu."
        );
        setParseError(msg);
        return;
      }

      const data = (await response.json()) as { previews?: PdfParsePreview[] };
      const parsedPreviews = Array.isArray(data.previews) ? data.previews : [];
      setPreviews(parsedPreviews);
    } catch {
      setParseError('Sunucuya bağlanırken ağ hatası oluştu.');
    } finally {
      setIsParsing(false);
    }
  };

  const updateCandidate = (
    previewTempId: string,
    candidateTempId: string,
    field: 'english' | 'turkish' | 'partOfSpeech',
    value: string
  ) => {
    setPreviews((prev) =>
      prev.map((preview) => {
        if (preview.tempId !== previewTempId) return preview;
        return {
          ...preview,
          candidates: preview.candidates.map((cand) => {
            if (cand.tempId !== candidateTempId) return cand;
            const updated: ParsedWordCandidate = {
              ...cand,
              [field]: value,
            };
            // Once user edits both English and Turkish to non-empty, clear review warning if desired?
            // Actually keep needsReview indicator visible or clear only if it was missing field, let's keep user aware or clear when both valid:
            if (
              updated.english.trim().length > 0 &&
              updated.turkish.trim().length > 0 &&
              cand.needsReview
            ) {
              updated.needsReview = false;
              updated.reason = undefined;
            }
            return updated;
          }),
        };
      })
    );
  };

  const addEmptyRow = (previewTempId: string) => {
    const newRow: ParsedWordCandidate = {
      tempId: `manual-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      english: '',
      turkish: '',
      partOfSpeech: '',
      rawLine: '',
      confidence: 'high',
      needsReview: false,
    };

    setPreviews((prev) =>
      prev.map((preview) =>
        preview.tempId === previewTempId
          ? { ...preview, candidates: [...preview.candidates, newRow] }
          : preview
      )
    );
  };

  const deleteCandidateRow = (previewTempId: string, candidateTempId: string) => {
    setPreviews((prev) =>
      prev.map((preview) =>
        preview.tempId === previewTempId
          ? {
              ...preview,
              candidates: preview.candidates.filter(
                (c) => c.tempId !== candidateTempId
              ),
            }
          : preview
      )
    );
  };

  const toggleRawSample = (previewTempId: string) => {
    setExpandedRawIds((prev) => ({
      ...prev,
      [previewTempId]: !prev[previewTempId],
    }));
  };

  const totalValidCandidates = previews.reduce(
    (sum, p) =>
      sum +
      p.candidates.filter(
        (c) => c.english.trim().length > 0 && c.turkish.trim().length > 0
      ).length,
    0
  );

  const handleCommitToDb = async () => {
    if (previews.length === 0) return;

    const payload: CommitUploadPayload = {
      uploads: previews.map((p) => ({
        sourcePdfName: p.sourcePdfName,
        fileSize: p.fileSize,
        items: p.candidates
          .filter(
            (c) => c.english.trim().length > 0 && c.turkish.trim().length > 0
          )
          .map((c) => ({
            english: c.english.trim(),
            turkish: c.turkish.trim(),
            partOfSpeech: c.partOfSpeech?.trim() || undefined,
          })),
      })),
    };

    const nonEmptyUploads = payload.uploads.filter((u) => u.items.length > 0);
    if (nonEmptyUploads.length === 0) {
      setCommitError(
        'Kaydedilecek geçerli İngilizce–Türkçe kelime çifti bulunamadı.'
      );
      return;
    }

    setIsCommitting(true);
    setCommitError(null);

    try {
      const response = await fetch('/api/pdfs/commit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ uploads: nonEmptyUploads }),
      });

      if (!response.ok) {
        const msg = await extractApiError(
          response,
          'Kelimeler veritabanına kaydedilirken bir hata oluştu.'
        );
        setCommitError(msg);
        return;
      }

      const result = (await response.json()) as CommitUploadResult;
      setCommitResult(result);
      setPreviews([]);
      setSelectedFiles([]);
      await onRefreshData();
    } catch {
      setCommitError('Kaydetme sırasında ağ hatası oluştu.');
    } finally {
      setIsCommitting(false);
    }
  };

  const handleConfirmDeletePdf = async () => {
    if (!deleteTarget) return;

    setIsDeleting(true);
    setDeleteError(null);

    try {
      const response = await fetch(`/api/pdfs/${deleteTarget.id}`, {
        method: 'DELETE',
      });

      if (!response.ok) {
        const msg = await extractApiError(
          response,
          'PDF kaynağı silinirken bir hata oluştu.'
        );
        setDeleteError(msg);
        return;
      }

      const data = (await response.json()) as {
        deletedPdfId: string;
        deletedOrphanWordsCount: number;
        preservedSharedWordsCount: number;
      };

      setDeleteBanner(
        `"${deleteTarget.name}" silindi. Başka PDF'lerle paylaşılan ${data.preservedSharedWordsCount} kelime korundu; yalnızca bu PDF'e ait ${data.deletedOrphanWordsCount} kelime kaldırıldı.`
      );
      setDeleteTarget(null);
      await onRefreshData();
    } catch {
      setDeleteError('Silme işlemi sırasında ağ hatası oluştu.');
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Top Hero / Upload Dropzone Card */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="mb-5 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              PDF Kelime Listesi Yükle
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Bir veya birden fazla PDF seçip tarayın. Kaydetmeden önce çıkarılan
              kelimeleri düzenleyebilir, yeni satır ekleyebilir veya hatalı
              satırları silebilirsiniz.
            </p>
          </div>
          <div className="inline-flex items-center gap-1.5 self-start rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-800">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
            Mevcut kelimeler korunur, asla silinmez
          </div>
        </div>

        {/* Drag and Drop Area */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors ${
            isDragging
              ? 'border-indigo-500 bg-indigo-50/70'
              : 'border-slate-300 bg-slate-50/70 hover:border-indigo-400 hover:bg-indigo-50/30'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,application/pdf"
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files) {
                addFiles(e.target.files);
                e.target.value = '';
              }
            }}
          />
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-indigo-100 text-indigo-600">
            <UploadCloud className="h-6 w-6" />
          </div>
          <p className="text-sm font-medium text-slate-800">
            PDF dosyalarını buraya sürükleyip bırakın veya{' '}
            <span className="text-indigo-600 underline decoration-indigo-300 underline-offset-2">
              dosya seçin
            </span>
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Çoklu PDF desteği (.pdf) • Tablo, tire (-), iki nokta (:), ok (→) ve
            madde işaretli listeler otomatik algılanır
          </p>
        </div>

        {/* Selected Files Queue */}
        {selectedFiles.length > 0 && (
          <div className="mt-5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Seçilen Dosyalar ({selectedFiles.length})
              </span>
              <button
                type="button"
                onClick={() => setSelectedFiles([])}
                className="text-xs font-medium text-slate-500 hover:text-rose-600"
              >
                Listeyi Temizle
              </button>
            </div>

            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {selectedFiles.map((file, idx) => (
                <div
                  key={`${file.name}-${file.size}-${idx}`}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <FileText className="h-4 w-4 shrink-0 text-indigo-600" />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-slate-800">
                        {file.name}
                      </p>
                      <p className="text-xs text-slate-500">
                        {formatBytes(file.size)}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeQueuedFile(idx)}
                    aria-label={`${file.name} dosyasını kaldır`}
                    className="rounded-lg p-1 text-slate-400 hover:bg-slate-200/70 hover:text-rose-600"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={handleScanPdfs}
                disabled={isParsing}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isParsing ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    PDF&apos;ler Taranıyor...
                  </>
                ) : (
                  <>
                    <ScanSearch className="h-4 w-4" />
                    PDF&apos;leri Tara
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        {parseError && (
          <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            <span>{parseError}</span>
          </div>
        )}
      </section>

      {/* Non-destructive Commit Result Banner */}
      {commitResult && (
        <section className="rounded-2xl border border-emerald-200 bg-emerald-50/80 p-5 shadow-xs">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
              <div>
                <h3 className="text-sm font-semibold text-emerald-950">
                  Veritabanına Kaydedildi — Mevcut Kelimeleriniz Korundu
                </h3>
                <p className="mt-1 text-sm text-emerald-800">
                  {commitResult.sources.length} PDF kaynağı işlendi.
                </p>
                <div className="mt-3 flex flex-wrap gap-2 text-xs font-medium">
                  <span className="rounded-lg bg-white px-3 py-1.5 text-emerald-800 ring-1 ring-emerald-200">
                    <strong className="tabular-nums font-semibold">
                      {commitResult.addedCount}
                    </strong>{' '}
                    yeni kelime eklendi
                  </span>
                  <span className="rounded-lg bg-white px-3 py-1.5 text-indigo-800 ring-1 ring-indigo-200">
                    <strong className="tabular-nums font-semibold">
                      {commitResult.linkedExistingCount}
                    </strong>{' '}
                    mevcut kelime bu PDF&apos;e bağlandı
                  </span>
                  <span className="rounded-lg bg-white px-3 py-1.5 text-amber-800 ring-1 ring-amber-200">
                    <strong className="tabular-nums font-semibold">
                      {commitResult.mergedMeaningCount}
                    </strong>{' '}
                    kelimenin anlamı birleştirildi
                  </span>
                  {commitResult.skippedDuplicatesInSamePdf > 0 && (
                    <span className="rounded-lg bg-white px-3 py-1.5 text-slate-700 ring-1 ring-slate-200">
                      <strong className="tabular-nums font-semibold">
                        {commitResult.skippedDuplicatesInSamePdf}
                      </strong>{' '}
                      aynı PDF içi tekrar atlandı
                    </span>
                  )}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setCommitResult(null)}
              aria-label="Bildirimi kapat"
              className="self-start rounded-lg p-1 text-emerald-700 hover:bg-emerald-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </section>
      )}

      {/* Preview Panels for Parsed PDFs */}
      {previews.length > 0 && (
        <section className="space-y-5">
          <div className="flex flex-col justify-between gap-3 rounded-2xl border border-indigo-200/80 bg-indigo-50/50 p-4 sm:flex-row sm:items-center">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Önizleme ve Düzenleme ({previews.length} PDF •{' '}
                {totalValidCandidates} geçerli kelime)
              </h3>
              <p className="text-xs text-slate-600">
                Sarı ile işaretlenen satırları kontrol edip düzeltebilir, eksik
                satır ekleyebilir veya gürültü satırlarını silebilirsiniz.
              </p>
            </div>

            <button
              type="button"
              onClick={handleCommitToDb}
              disabled={isCommitting || totalValidCandidates === 0}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isCommitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Kaydediliyor...
                </>
              ) : (
                <>
                  <ShieldCheck className="h-4 w-4" />
                  Veritabanına Kaydet (Mevcutları Koru)
                </>
              )}
            </button>
          </div>

          {commitError && (
            <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              <span>{commitError}</span>
            </div>
          )}

          {previews.map((preview) => {
            const reviewCount = preview.candidates.filter(
              (c) => c.needsReview
            ).length;
            const isRawOpen = !!expandedRawIds[preview.tempId];

            return (
              <div
                key={preview.tempId}
                className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs"
              >
                {/* Preview Card Header */}
                <div className="flex flex-col justify-between gap-3 border-b border-slate-200 bg-slate-50/80 px-5 py-4 sm:flex-row sm:items-center">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <FileUp className="h-4 w-4 text-indigo-600" />
                    <span className="font-semibold text-slate-900">
                      {preview.sourcePdfName}
                    </span>
                    <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-medium text-slate-600 ring-1 ring-slate-200">
                      {preview.pageCount} sayfa
                    </span>
                    <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700 ring-1 ring-indigo-200">
                      {preview.candidates.length} aday kelime
                    </span>
                    {reviewCount > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800 ring-1 ring-amber-200">
                        <AlertTriangle className="h-3 w-3 text-amber-600" />
                        {reviewCount} kontrol gerekli
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    {preview.rawTextSample && (
                      <button
                        type="button"
                        onClick={() => toggleRawSample(preview.tempId)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        Ham Metin
                        {isRawOpen ? (
                          <ChevronUp className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5" />
                        )}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => addEmptyRow(preview.tempId)}
                      className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Satır Ekle
                    </button>
                  </div>
                </div>

                {isRawOpen && preview.rawTextSample && (
                  <div className="border-b border-slate-200 bg-slate-900 px-5 py-3">
                    <p className="mb-1 text-[11px] font-medium uppercase tracking-wider text-slate-400">
                      PDF Ham Metin Örneği
                    </p>
                    <pre className="max-h-44 overflow-auto whitespace-pre-wrap font-mono text-xs text-slate-200">
                      {preview.rawTextSample}
                    </pre>
                  </div>
                )}

                {/* Editable Table */}
                {preview.candidates.length === 0 ? (
                  <div className="px-5 py-8 text-center text-sm text-slate-500">
                    Bu PDF&apos;den otomatik kelime adayı çıkarılamadı.{' '}
                    <button
                      type="button"
                      onClick={() => addEmptyRow(preview.tempId)}
                      className="font-semibold text-indigo-600 hover:underline"
                    >
                      Manuel satır ekleyebilirsiniz
                    </button>
                    .
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-left text-sm">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50/50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                          <th className="w-10 px-4 py-2.5 text-center">#</th>
                          <th className="min-w-[180px] px-3 py-2.5">
                            İngilizce
                          </th>
                          <th className="min-w-[220px] px-3 py-2.5">
                            Türkçe Karşılık
                          </th>
                          <th className="w-28 px-3 py-2.5">Tür</th>
                          <th className="min-w-[160px] px-3 py-2.5">Durum</th>
                          <th className="w-14 px-3 py-2.5 text-right">Sil</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {preview.candidates.map((cand, index) => (
                          <tr
                            key={cand.tempId}
                            className={
                              cand.needsReview
                                ? 'bg-amber-50/70 transition-colors'
                                : 'hover:bg-slate-50/70'
                            }
                          >
                            <td className="px-4 py-2 text-center text-xs tabular-nums text-slate-400">
                              {index + 1}
                            </td>
                            <td className="px-3 py-2">
                              <input
                                type="text"
                                value={cand.english}
                                onChange={(e) =>
                                  updateCandidate(
                                    preview.tempId,
                                    cand.tempId,
                                    'english',
                                    e.target.value
                                  )
                                }
                                placeholder="İngilizce kelime"
                                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm font-medium text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 focus:outline-none"
                              />
                            </td>
                            <td className="px-3 py-2">
                              <input
                                type="text"
                                value={cand.turkish}
                                onChange={(e) =>
                                  updateCandidate(
                                    preview.tempId,
                                    cand.tempId,
                                    'turkish',
                                    e.target.value
                                  )
                                }
                                placeholder="Türkçe anlam"
                                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-800 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 focus:outline-none"
                              />
                            </td>
                            <td className="px-3 py-2">
                              <input
                                type="text"
                                list="pos-suggestions"
                                value={cand.partOfSpeech ?? ''}
                                onChange={(e) =>
                                  updateCandidate(
                                    preview.tempId,
                                    cand.tempId,
                                    'partOfSpeech',
                                    e.target.value
                                  )
                                }
                                placeholder="n. / v."
                                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 focus:outline-none"
                              />
                            </td>
                            <td className="px-3 py-2">
                              {cand.needsReview ? (
                                <span
                                  title={cand.rawLine}
                                  className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-900"
                                >
                                  <AlertTriangle className="h-3 w-3 shrink-0 text-amber-700" />
                                  {cand.reason || 'Kontrol Gerekli'}
                                </span>
                              ) : (
                                <span className="inline-flex items-center rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
                                  Hazır
                                </span>
                              )}
                            </td>
                            <td className="px-3 py-2 text-right">
                              <button
                                type="button"
                                onClick={() =>
                                  deleteCandidateRow(preview.tempId, cand.tempId)
                                }
                                aria-label="Satırı sil"
                                className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <datalist id="pos-suggestions">
                      {PART_OF_SPEECH_SUGGESTIONS.map((pos) => (
                        <option key={pos} value={pos} />
                      ))}
                    </datalist>
                  </div>
                )}
              </div>
            );
          })}
        </section>
      )}

      {/* Uploaded PDFs List (from GET /api/pdfs) */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="mb-4 flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Yüklü PDF Kaynakları ({pdfs.length})
            </h2>
            <p className="text-sm text-slate-600">
              Her PDF kaynağı ayrı izlenir. Bir PDF&apos;den doğrudan quiz
              başlatabilir veya kelimelerini inceleyebilirsiniz.
            </p>
          </div>
        </div>

        {deleteBanner && (
          <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700">
            <span>{deleteBanner}</span>
            <button
              type="button"
              onClick={() => setDeleteBanner(null)}
              className="rounded-lg p-1 text-slate-400 hover:text-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {pdfsLoading && pdfs.length === 0 ? (
          <div className="flex items-center justify-center gap-2 py-12 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            PDF kaynakları yükleniyor...
          </div>
        ) : pdfs.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-6 py-10 text-center">
            <FileText className="mx-auto mb-2 h-8 w-8 text-slate-300" />
            <p className="text-sm font-medium text-slate-700">
              Henüz yüklenmiş bir PDF kaynağı yok.
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Yukarıdaki alandan ilk PDF listenizi yükleyip kelimeleri
              çıkarabilirsiniz.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
            {pdfs.map((pdf) => (
              <div
                key={pdf.id}
                className="flex flex-col justify-between gap-4 px-4 py-3.5 transition-colors hover:bg-slate-50/70 sm:flex-row sm:items-center"
              >
                <div className="flex min-w-0 items-start gap-3">
                  <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                    <FileText className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate font-medium text-slate-900">
                      {pdf.name}
                    </p>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                      <span>{formatDateTr(pdf.uploadedAt)}</span>
                      <span>•</span>
                      <span>{formatBytes(pdf.fileSize)}</span>
                      <span>•</span>
                      <span className="font-medium text-indigo-700">
                        {pdf.wordCount} kelime
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onViewWordsForPdf(pdf.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <BookOpen className="h-3.5 w-3.5 text-slate-500" />
                    Kelimeleri Gör
                  </button>
                  <button
                    type="button"
                    onClick={() => onStartQuizForPdf(pdf.id)}
                    disabled={pdf.wordCount === 0}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <BrainCircuit className="h-3.5 w-3.5" />
                    Bu PDF ile Quiz Başlat
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDeleteError(null);
                      setDeleteTarget(pdf);
                    }}
                    aria-label={`${pdf.name} kaynağını sil`}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-rose-600 hover:border-rose-200 hover:bg-rose-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Sil
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-pdf-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-rose-50 text-rose-600">
                <Trash2 className="h-5 w-5" />
              </div>
              <div>
                <h3
                  id="delete-pdf-title"
                  className="text-base font-semibold text-slate-900"
                >
                  PDF Kaynağını Sil
                </h3>
                <p className="mt-1.5 text-sm text-slate-600">
                  <strong className="font-semibold text-slate-900">
                    {deleteTarget.name}
                  </strong>{' '}
                  kaynağını silmek üzeresiniz.
                </p>
                <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs leading-relaxed text-emerald-900">
                  <strong>Önemli:</strong> Başka PDF&apos;lerle ortak olan
                  kelimeler ve çalışma istatistikleri{' '}
                  <strong>kesinlikle korunur</strong>. Yalnızca bu PDF&apos;e
                  özgü (başka hiçbir PDF&apos;de geçmeyen) kelimeler kaldırılır.
                </div>
              </div>
            </div>

            {deleteError && (
              <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {deleteError}
              </p>
            )}

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                disabled={isDeleting}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Vazgeç
              </button>
              <button
                type="button"
                onClick={handleConfirmDeletePdf}
                disabled={isDeleting}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
              >
                {isDeleting && <Loader2 className="h-4 w-4 animate-spin" />}
                Evet, Kaynağı Sil
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
