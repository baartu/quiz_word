'use client';

import React, { useCallback, useEffect, useState } from 'react';
import type { DashboardStats, PdfSourceRecord } from '@/types/vocab';
import Navbar from '@/components/Navbar';
import PdfUploadView from '@/components/PdfUploadView';
import QuizView from '@/components/QuizView';
import VocabBankView from '@/components/VocabBankView';
import type { AppTab } from '@/components/utils';

export default function HomePage() {
  const [activeTab, setActiveTab] = useState<AppTab>('upload');

  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [statsLoading, setStatsLoading] = useState(true);

  const [pdfs, setPdfs] = useState<PdfSourceRecord[]>([]);
  const [pdfsLoading, setPdfsLoading] = useState(true);

  const [quizPreselectedPdfId, setQuizPreselectedPdfId] = useState<
    string | null
  >(null);
  const [wordsPreselectedPdfId, setWordsPreselectedPdfId] = useState<
    string | null
  >(null);

  const fetchStats = useCallback(async () => {
    setStatsLoading(true);
    try {
      const res = await fetch('/api/stats', { cache: 'no-store' });
      if (res.ok) {
        const data = (await res.json()) as DashboardStats;
        setStats(data);
      }
    } catch {
      // Non-blocking stats fetch
    } finally {
      setStatsLoading(false);
    }
  }, []);

  const fetchPdfs = useCallback(async () => {
    setPdfsLoading(true);
    try {
      const res = await fetch('/api/pdfs', { cache: 'no-store' });
      if (res.ok) {
        const data = (await res.json()) as PdfSourceRecord[];
        setPdfs(Array.isArray(data) ? data : []);
      }
    } catch {
      // Non-blocking pdfs fetch
    } finally {
      setPdfsLoading(false);
    }
  }, []);

  const refreshGlobalData = useCallback(async () => {
    await Promise.all([fetchStats(), fetchPdfs()]);
  }, [fetchStats, fetchPdfs]);

  useEffect(() => {
    void refreshGlobalData();
  }, [refreshGlobalData]);

  const handleStartQuizForPdf = useCallback((pdfId: string) => {
    setQuizPreselectedPdfId(pdfId);
    setActiveTab('quiz');
  }, []);

  const handleViewWordsForPdf = useCallback((pdfId: string) => {
    setWordsPreselectedPdfId(pdfId);
    setActiveTab('words');
  }, []);

  const handleClearQuizPreselect = useCallback(() => {
    setQuizPreselectedPdfId(null);
  }, []);

  const handleClearWordsPreselect = useCallback(() => {
    setWordsPreselectedPdfId(null);
  }, []);

  return (
    <div className="min-h-screen bg-slate-50">
      <Navbar
        activeTab={activeTab}
        onTabChange={setActiveTab}
        stats={stats}
        statsLoading={statsLoading}
      />

      <main className="mx-auto max-w-6xl px-4 py-7 sm:px-6">
        {activeTab === 'upload' && (
          <PdfUploadView
            pdfs={pdfs}
            pdfsLoading={pdfsLoading}
            onRefreshData={refreshGlobalData}
            onStartQuizForPdf={handleStartQuizForPdf}
            onViewWordsForPdf={handleViewWordsForPdf}
          />
        )}

        {activeTab === 'quiz' && (
          <QuizView
            pdfs={pdfs}
            preselectedPdfId={quizPreselectedPdfId}
            onClearPreselectedPdf={handleClearQuizPreselect}
            onQuizCompleted={fetchStats}
            onGoToUpload={() => setActiveTab('upload')}
          />
        )}

        {activeTab === 'words' && (
          <VocabBankView
            pdfs={pdfs}
            preselectedSourcePdfId={wordsPreselectedPdfId}
            onClearPreselectedSourcePdf={handleClearWordsPreselect}
            onWordsChanged={refreshGlobalData}
          />
        )}
      </main>
    </div>
  );
}
