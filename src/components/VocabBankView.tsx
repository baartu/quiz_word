'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Clock,
  Edit3,
  FileText,
  History,
  Loader2,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { PdfSourceRecord, WordRecord } from '@/types/vocab';
import {
  extractApiError,
  formatDateTr,
  getHistoryEventMeta,
  PART_OF_SPEECH_SUGGESTIONS,
} from './utils';

type StatusFilter = 'all' | 'weak' | 'mastered';

interface VocabBankViewProps {
  pdfs: PdfSourceRecord[];
  preselectedSourcePdfId: string | null;
  onClearPreselectedSourcePdf: () => void;
  onWordsChanged: () => Promise<void>;
}

export default function VocabBankView({
  pdfs,
  preselectedSourcePdfId,
  onClearPreselectedSourcePdf,
  onWordsChanged,
}: VocabBankViewProps) {
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [sourcePdfId, setSourcePdfId] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  const [words, setWords] = useState<WordRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Add manual word modal
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [addEnglish, setAddEnglish] = useState('');
  const [addTurkish, setAddTurkish] = useState('');
  const [addPos, setAddPos] = useState('');
  const [addNotes, setAddNotes] = useState('');
  const [addSourcePdfId, setAddSourcePdfId] = useState('');
  const [isAdding, setIsAdding] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);

  // Edit word modal
  const [editingWord, setEditingWord] = useState<WordRecord | null>(null);
  const [editEnglish, setEditEnglish] = useState('');
  const [editTurkish, setEditTurkish] = useState('');
  const [editPos, setEditPos] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  // Delete word confirmation
  const [deleteTarget, setDeleteTarget] = useState<WordRecord | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // History & Sources drawer
  const [drawerWord, setDrawerWord] = useState<WordRecord | null>(null);

  useEffect(() => {
    if (preselectedSourcePdfId) {
      setSourcePdfId(preselectedSourcePdfId);
      onClearPreselectedSourcePdf();
    }
  }, [preselectedSourcePdfId, onClearPreselectedSourcePdf]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 200);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const fetchWords = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (sourcePdfId) params.set('sourcePdfId', sourcePdfId);
      if (debouncedSearch) params.set('search', debouncedSearch);
      params.set('filter', statusFilter);

      const response = await fetch(`/api/words?${params.toString()}`, {
        cache: 'no-store',
      });

      if (!response.ok) {
        const msg = await extractApiError(
          response,
          'Kelimeler yüklenirken bir hata oluştu.'
        );
        setError(msg);
        return;
      }

      const data = (await response.json()) as WordRecord[];
      setWords(Array.isArray(data) ? data : []);
    } catch {
      setError('Kelimeler yüklenirken ağ hatası oluştu.');
    } finally {
      setLoading(false);
    }
  }, [sourcePdfId, debouncedSearch, statusFilter]);

  useEffect(() => {
    void fetchWords();
  }, [fetchWords]);

  const openAddModal = () => {
    setAddEnglish('');
    setAddTurkish('');
    setAddPos('');
    setAddNotes('');
    setAddSourcePdfId(sourcePdfId || '');
    setAddError(null);
    setIsAddOpen(true);
  };

  const handleAddWord = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addEnglish.trim() || !addTurkish.trim()) {
      setAddError('İngilizce kelime ve Türkçe anlam zorunludur.');
      return;
    }

    setIsAdding(true);
    setAddError(null);

    try {
      const response = await fetch('/api/words', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          english: addEnglish.trim(),
          turkish: addTurkish.trim(),
          partOfSpeech: addPos.trim() || undefined,
          notes: addNotes.trim() || undefined,
          sourcePdfId: addSourcePdfId || undefined,
        }),
      });

      if (!response.ok) {
        const msg = await extractApiError(
          response,
          'Kelime eklenirken bir hata oluştu.'
        );
        setAddError(msg);
        return;
      }

      setIsAddOpen(false);
      await fetchWords();
      await onWordsChanged();
    } catch {
      setAddError('Kelime eklenirken ağ hatası oluştu.');
    } finally {
      setIsAdding(false);
    }
  };

  const openEditModal = (word: WordRecord) => {
    setEditingWord(word);
    setEditEnglish(word.english);
    setEditTurkish(word.turkish);
    setEditPos(word.partOfSpeech ?? '');
    setEditNotes(word.notes ?? '');
    setEditError(null);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingWord) return;
    if (!editEnglish.trim() || !editTurkish.trim()) {
      setEditError('İngilizce kelime ve Türkçe anlam boş bırakılamaz.');
      return;
    }

    setIsSavingEdit(true);
    setEditError(null);

    try {
      const response = await fetch(`/api/words/${editingWord.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          english: editEnglish.trim(),
          turkish: editTurkish.trim(),
          partOfSpeech: editPos.trim() || null,
          notes: editNotes.trim() || null,
        }),
      });

      if (!response.ok) {
        const msg = await extractApiError(
          response,
          'Kelime güncellenirken bir hata oluştu.'
        );
        setEditError(msg);
        return;
      }

      const updated = (await response.json()) as WordRecord;
      setWords((prev) =>
        prev.map((w) => (w.id === updated.id ? updated : w))
      );
      if (drawerWord?.id === updated.id) {
        setDrawerWord(updated);
      }
      setEditingWord(null);
      await onWordsChanged();
    } catch {
      setEditError('Kelime güncellenirken ağ hatası oluştu.');
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleConfirmDeleteWord = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    setDeleteError(null);

    try {
      const response = await fetch(`/api/words/${deleteTarget.id}`, {
        method: 'DELETE',
      });

      if (!response.ok) {
        const msg = await extractApiError(
          response,
          'Kelime silinirken bir hata oluştu.'
        );
        setDeleteError(msg);
        return;
      }

      if (drawerWord?.id === deleteTarget.id) {
        setDrawerWord(null);
      }
      setDeleteTarget(null);
      await fetchWords();
      await onWordsChanged();
    } catch {
      setDeleteError('Silme sırasında ağ hatası oluştu.');
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Filter & Action Toolbar */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Kelime Bankası &amp; Sözlük ({words.length})
            </h2>
            <p className="text-sm text-slate-600">
              Kelimeleri arayabilir, PDF kaynaklarına göre filtreleyebilir ve
              değişiklik geçmişini inceleyebilirsiniz.
            </p>
          </div>
          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" />
            Manuel Kelime Ekle
          </button>
        </div>

        <div className="mt-5 grid gap-3 lg:grid-cols-12">
          {/* Search Input */}
          <div className="relative lg:col-span-5">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="İngilizce veya Türkçe ara..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2.5 pr-9 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-100 focus:outline-none"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => setSearchInput('')}
                aria-label="Aramayı temizle"
                className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:text-slate-600"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {/* Source PDF Dropdown */}
          <div className="lg:col-span-4">
            <select
              aria-label="PDF kaynağına göre filtrele"
              value={sourcePdfId}
              onChange={(e) => setSourcePdfId(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm text-slate-800 focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-100 focus:outline-none"
            >
              <option value="">Tüm Kaynaklar (Tümü)</option>
              {pdfs.map((pdf) => (
                <option key={pdf.id} value={pdf.id}>
                  {pdf.name} ({pdf.wordCount})
                </option>
              ))}
            </select>
          </div>

          {/* Status Filter Pills */}
          <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-100/70 p-1 lg:col-span-3">
            {(
              [
                { id: 'all', label: 'Tümü' },
                { id: 'weak', label: 'Zorlanılanlar' },
                { id: 'mastered', label: 'Öğrenilenler' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`flex-1 rounded-lg px-2 py-1.5 text-xs font-semibold transition ${
                  statusFilter === tab.id
                    ? 'bg-white text-indigo-700 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Error State */}
      {error && (
        <div className="flex items-center gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
          <span>{error}</span>
        </div>
      )}

      {/* Word List / Table */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        {loading && words.length === 0 ? (
          <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            Kelimeler yükleniyor...
          </div>
        ) : words.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <BookOpen className="mx-auto mb-2.5 h-9 w-9 text-slate-300" />
            <p className="text-sm font-medium text-slate-700">
              Eşleşen kelime bulunamadı.
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Arama filtresini temizleyebilir, PDF yükleyebilir veya manuel
              kelime ekleyebilirsiniz.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <th className="px-5 py-3">İngilizce</th>
                  <th className="px-4 py-3">Türkçe Karşılık</th>
                  <th className="px-4 py-3">Durum / Başarı</th>
                  <th className="px-4 py-3">Kaynak PDF&apos;ler</th>
                  <th className="px-5 py-3 text-right">İşlemler</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {words.map((word) => {
                  const total = word.correctCount + word.wrongCount;
                  const accuracy =
                    total > 0
                      ? Math.round((word.correctCount / total) * 100)
                      : null;

                  return (
                    <tr
                      key={word.id}
                      className="transition-colors hover:bg-slate-50/70"
                    >
                      <td className="px-5 py-3.5 align-top">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-slate-900">
                            {word.english}
                          </span>
                          {word.partOfSpeech && (
                            <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600">
                              {word.partOfSpeech}
                            </span>
                          )}
                        </div>
                        {word.notes && (
                          <p className="mt-1 max-w-xs truncate text-xs text-slate-500">
                            {word.notes}
                          </p>
                        )}
                      </td>

                      <td className="px-4 py-3.5 align-top text-slate-800">
                        <p className="max-w-md leading-relaxed">
                          {word.turkish}
                        </p>
                      </td>

                      <td className="px-4 py-3.5 align-top">
                        {total === 0 ? (
                          <span className="inline-flex rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
                            Henüz çözülmedi
                          </span>
                        ) : (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums ${
                                (accuracy ?? 0) >= 75
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : (accuracy ?? 0) >= 50
                                    ? 'bg-amber-50 text-amber-800'
                                    : 'bg-rose-50 text-rose-700'
                              }`}
                            >
                              %{accuracy}
                            </span>
                            <span className="text-xs tabular-nums text-slate-500">
                              ({word.correctCount}D / {word.wrongCount}Y)
                            </span>
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-3.5 align-top">
                        {word.sources.length === 0 ? (
                          <span className="inline-flex rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs text-slate-500">
                            Manuel
                          </span>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {word.sources.map((src) => (
                              <button
                                key={src.id}
                                type="button"
                                onClick={() => setSourcePdfId(src.sourcePdfId)}
                                title={`"${src.sourcePdfName}" kaynağına göre filtrele`}
                                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium transition ${
                                  sourcePdfId === src.sourcePdfId
                                    ? 'border-indigo-400 bg-indigo-50 text-indigo-700'
                                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-indigo-300 hover:bg-indigo-50/60 hover:text-indigo-700'
                                }`}
                              >
                                <FileText className="h-3 w-3 shrink-0 opacity-70" />
                                <span className="max-w-[140px] truncate">
                                  {src.sourcePdfName}
                                </span>
                              </button>
                            ))}
                          </div>
                        )}
                      </td>

                      <td className="px-5 py-3.5 align-top text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setDrawerWord(word)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:border-indigo-300 hover:bg-indigo-50/50 hover:text-indigo-700"
                          >
                            <History className="h-3.5 w-3.5" />
                            <span className="hidden xl:inline">
                              Geçmiş &amp; Kaynaklar
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(word)}
                            aria-label={`${word.english} kelimesini düzenle`}
                            className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:border-indigo-300 hover:text-indigo-700"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setDeleteError(null);
                              setDeleteTarget(word);
                            }}
                            aria-label={`${word.english} kelimesini sil`}
                            className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Add Manual Word Modal */}
      {isAddOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-word-title"
        >
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h3
                id="add-word-title"
                className="text-lg font-semibold text-slate-900"
              >
                Manuel Kelime Ekle
              </h3>
              <button
                type="button"
                onClick={() => setIsAddOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleAddWord} className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  İngilizce Kelime *
                </label>
                <input
                  type="text"
                  required
                  value={addEnglish}
                  onChange={(e) => setAddEnglish(e.target.value)}
                  placeholder="ör. meticulous"
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Türkçe Karşılık *
                </label>
                <input
                  type="text"
                  required
                  value={addTurkish}
                  onChange={(e) => setAddTurkish(e.target.value)}
                  placeholder="ör. titiz, özenli"
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 focus:outline-none"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Kelime Türü
                  </label>
                  <input
                    type="text"
                    list="bank-pos-suggestions"
                    value={addPos}
                    onChange={(e) => setAddPos(e.target.value)}
                    placeholder="adj. / n. / v."
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    PDF Kaynağı (İsteğe Bağlı)
                  </label>
                  <select
                    value={addSourcePdfId}
                    onChange={(e) => setAddSourcePdfId(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-800 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 focus:outline-none"
                  >
                    <option value="">Kaynaksız (Manuel)</option>
                    {pdfs.map((pdf) => (
                      <option key={pdf.id} value={pdf.id}>
                        {pdf.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Notlar (İsteğe Bağlı)
                </label>
                <textarea
                  rows={2}
                  value={addNotes}
                  onChange={(e) => setAddNotes(e.target.value)}
                  placeholder="Örnek cümle veya eş anlamlılar..."
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 focus:outline-none"
                />
              </div>

              {addError && (
                <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">
                  {addError}
                </p>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsAddOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  İptal
                </button>
                <button
                  type="submit"
                  disabled={isAdding}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                >
                  {isAdding && <Loader2 className="h-4 w-4 animate-spin" />}
                  Kaydet
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Word Modal */}
      {editingWord && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-word-title"
        >
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h3
                id="edit-word-title"
                className="text-lg font-semibold text-slate-900"
              >
                Kelimeyi Düzenle
              </h3>
              <button
                type="button"
                onClick={() => setEditingWord(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  İngilizce *
                </label>
                <input
                  type="text"
                  required
                  value={editEnglish}
                  onChange={(e) => setEditEnglish(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm font-medium text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Türkçe Karşılık *
                </label>
                <input
                  type="text"
                  required
                  value={editTurkish}
                  onChange={(e) => setEditTurkish(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Kelime Türü
                </label>
                <input
                  type="text"
                  list="bank-pos-suggestions"
                  value={editPos}
                  onChange={(e) => setEditPos(e.target.value)}
                  placeholder="n. / v. / adj."
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Notlar
                </label>
                <textarea
                  rows={2}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 focus:outline-none"
                />
              </div>

              {editError && (
                <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">
                  {editError}
                </p>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingWord(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  İptal
                </button>
                <button
                  type="submit"
                  disabled={isSavingEdit}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                >
                  {isSavingEdit && <Loader2 className="h-4 w-4 animate-spin" />}
                  Değişiklikleri Kaydet
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Word Confirmation Modal */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <h3 className="text-base font-semibold text-slate-900">
              Kelimeyi Sil
            </h3>
            <p className="mt-2 text-sm text-slate-600">
              <strong className="font-semibold text-slate-900">
                {deleteTarget.english}
              </strong>{' '}
              kelimesini sözlükten kalıcı olarak silmek istediğinize emin
              misiniz?
            </p>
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
                className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Vazgeç
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteWord}
                disabled={isDeleting}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
              >
                {isDeleting && <Loader2 className="h-4 w-4 animate-spin" />}
                Sil
              </button>
            </div>
          </div>
        </div>
      )}

      {/* History & Sources Slide-Over Drawer */}
      {drawerWord && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-slate-900/35 backdrop-blur-xs"
          onClick={() => setDrawerWord(null)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="drawer-word-title"
        >
          <div
            className="flex h-full w-full max-w-lg flex-col bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Drawer Header */}
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-5">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3
                    id="drawer-word-title"
                    className="text-xl font-bold text-slate-900"
                  >
                    {drawerWord.english}
                  </h3>
                  {drawerWord.partOfSpeech && (
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                      {drawerWord.partOfSpeech}
                    </span>
                  )}
                </div>
                <p className="mt-1 text-sm text-slate-700">
                  {drawerWord.turkish}
                </p>
                {drawerWord.notes && (
                  <p className="mt-1.5 text-xs text-slate-500">
                    Not: {drawerWord.notes}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setDrawerWord(null)}
                aria-label="Paneli kapat"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Drawer Body */}
            <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
              {/* Stats Summary */}
              <div className="grid grid-cols-3 gap-2.5">
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-center">
                  <p className="text-[11px] font-medium text-slate-500">Doğru</p>
                  <p className="text-lg font-bold tabular-nums text-emerald-700">
                    {drawerWord.correctCount}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-center">
                  <p className="text-[11px] font-medium text-slate-500">
                    Yanlış
                  </p>
                  <p className="text-lg font-bold tabular-nums text-rose-700">
                    {drawerWord.wrongCount}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-center">
                  <p className="text-[11px] font-medium text-slate-500">Seri</p>
                  <p className="text-lg font-bold tabular-nums text-indigo-700">
                    {drawerWord.streak}
                  </p>
                </div>
              </div>

              {/* Word Sources */}
              <div>
                <h4 className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <FileText className="h-3.5 w-3.5 text-indigo-600" />
                  Kaynak PDF&apos;ler ({drawerWord.sources.length})
                </h4>
                {drawerWord.sources.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-slate-200 px-4 py-3 text-xs text-slate-500">
                    Bu kelime manuel olarak eklenmiş (bağlı PDF kaynağı yok).
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {drawerWord.sources.map((src) => (
                      <div
                        key={src.id}
                        className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-slate-900">
                            {src.sourcePdfName}
                          </span>
                          <span className="text-[11px] text-slate-500">
                            {formatDateTr(src.addedAt)}
                          </span>
                        </div>
                        <p className="mt-1.5 text-xs text-slate-600">
                          Çıkarılan:{' '}
                          <strong className="font-medium text-slate-800">
                            {src.extractedEnglish}
                          </strong>{' '}
                          → {src.extractedTurkish}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Word History Timeline */}
              <div>
                <h4 className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <Clock className="h-3.5 w-3.5 text-indigo-600" />
                  Değişiklik ve Birleştirme Geçmişi (
                  {drawerWord.history.length})
                </h4>
                {drawerWord.history.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-slate-200 px-4 py-3 text-xs text-slate-500">
                    Henüz kayıtlı geçmiş olayı bulunmuyor.
                  </p>
                ) : (
                  <div className="space-y-3 border-l-2 border-slate-200 pl-4">
                    {drawerWord.history.map((ev) => {
                      const meta = getHistoryEventMeta(ev.eventType);
                      return (
                        <div
                          key={ev.id}
                          className="relative rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span
                              className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold ${meta.badgeClass}`}
                            >
                              {meta.label}
                            </span>
                            <span className="text-[11px] text-slate-400">
                              {formatDateTr(ev.createdAt)}
                            </span>
                          </div>

                          {ev.sourcePdfName && (
                            <p className="mt-1.5 text-xs font-medium text-indigo-700">
                              Kaynak: {ev.sourcePdfName}
                            </p>
                          )}

                          <div className="mt-1.5 space-y-1 text-xs text-slate-700">
                            {ev.previousTurkish !== null && (
                              <p className="text-slate-500">
                                Önceki:{' '}
                                <span className="line-through">
                                  {ev.previousTurkish}
                                </span>
                              </p>
                            )}
                            <p>
                              Güncel:{' '}
                              <strong className="font-medium text-slate-900">
                                {ev.newTurkish}
                              </strong>
                            </p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      <datalist id="bank-pos-suggestions">
        {PART_OF_SPEECH_SUGGESTIONS.map((pos) => (
          <option key={pos} value={pos} />
        ))}
      </datalist>
    </div>
  );
}
