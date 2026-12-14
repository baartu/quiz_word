import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'YDS Kelime Stüdyosu — PDF Kelime & Quiz Uygulaması',
  description:
    'PDF kelime listelerinden otomatik kelime çıkarımı, kaynak takibi ve akıllı quiz çalışma platformu.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="tr">
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased selection:bg-indigo-100 selection:text-indigo-900">
        {children}
      </body>
    </html>
  );
}
