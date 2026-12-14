'use client';

import React from 'react';
import {
  BookOpen,
  BrainCircuit,
  FileUp,
  GraduationCap,
  Sparkles,
  AlertCircle,
  FileText,
} from 'lucide-react';
import type { DashboardStats } from '@/types/vocab';
import type { AppTab } from './utils';

interface NavbarProps {
  activeTab: AppTab;
  onTabChange: (tab: AppTab) => void;
  stats: DashboardStats | null;
  statsLoading: boolean;
}

const NAV_ITEMS: {
  id: AppTab;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  {
    id: 'upload',
    label: 'PDF Yükle & Kaynaklar',
    shortLabel: 'PDF Yükle',
    icon: FileUp,
  },
  {
    id: 'quiz',
    label: 'Quiz Ekranı',
    shortLabel: 'Quiz',
    icon: BrainCircuit,
  },
  {
    id: 'words',
    label: 'Kelime Bankası',
    shortLabel: 'Kelimeler',
    icon: BookOpen,
  },
];

export default function Navbar({
  activeTab,
  onTabChange,
  stats,
  statsLoading,
}: NavbarProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-3 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
        {/* Brand + Navigation Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
              <GraduationCap className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-semibold tracking-tight text-slate-900">
                YDS Kelime Stüdyosu
              </h1>
              <p className="text-xs text-slate-500">
                Akıllı PDF çıkarımı &amp; tekrar
              </p>
            </div>
          </div>

          <nav
            aria-label="Ana gezinme"
            className="flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-100/70 p-1"
          >
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onTabChange(item.id)}
                  className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-all ${
                    isActive
                      ? 'bg-white text-indigo-700 shadow-xs ring-1 ring-slate-200/70'
                      : 'text-slate-600 hover:bg-white/60 hover:text-slate-900'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="hidden sm:inline">{item.label}</span>
                  <span className="sm:hidden">{item.shortLabel}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Live Stats Pill from GET /api/stats */}
        <div
          aria-label="Canlı istatistik özeti"
          className="flex flex-wrap items-center gap-2 rounded-full border border-slate-200 bg-slate-50/90 px-3 py-1.5 text-xs font-medium text-slate-700"
        >
          {statsLoading && !stats ? (
            <span className="px-2 text-slate-400">İstatistikler yükleniyor...</span>
          ) : stats ? (
            <>
              <span className="inline-flex items-center gap-1 text-slate-700">
                <BookOpen className="h-3.5 w-3.5 text-indigo-600" />
                <strong className="tabular-nums font-semibold text-slate-900">
                  {stats.totalWords}
                </strong>{' '}
                kelime
              </span>
              <span className="text-slate-300">•</span>
              <span className="inline-flex items-center gap-1 text-slate-700">
                <FileText className="h-3.5 w-3.5 text-slate-500" />
                <strong className="tabular-nums font-semibold text-slate-900">
                  {stats.totalPdfs}
                </strong>{' '}
                PDF
              </span>
              <span className="text-slate-300">•</span>
              <span className="inline-flex items-center gap-1 text-emerald-700">
                <Sparkles className="h-3.5 w-3.5 text-emerald-600" />
                <strong className="tabular-nums font-semibold">
                  {stats.totalAttempts > 0
                    ? `%${Math.round(stats.overallAccuracy)}`
                    : '—'}
                </strong>{' '}
                başarı
              </span>
              {stats.weakWordsCount > 0 && (
                <>
                  <span className="text-slate-300">•</span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2 py-0.5 text-rose-700 ring-1 ring-rose-200/70">
                    <AlertCircle className="h-3 w-3" />
                    <strong className="tabular-nums font-semibold">
                      {stats.weakWordsCount}
                    </strong>{' '}
                    zorlanılan
                  </span>
                </>
              )}
            </>
          ) : (
            <span className="px-2 text-slate-400">Hazır</span>
          )}
        </div>
      </div>
    </header>
  );
}
