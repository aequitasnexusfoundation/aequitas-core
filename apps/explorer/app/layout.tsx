import type { Metadata, Viewport } from 'next';
import { Suspense } from 'react';
import { PolkadotRpcProvider } from '@/lib/rpc/PolkadotRpcContext';
import { ExplorerHeader } from '@/components/layout/ExplorerHeader';
import { ExplorerFooter } from '@/components/layout/ExplorerFooter';
import './globals.css';

export const metadata: Metadata = {
  title: 'Aequitas Nexus Civic Blockchain Explorer | Statutory Audit Portal',
  description:
    'Open-access civic blockchain explorer and zero-trust verification portal for anonymous ballot receipts, SHA-256 statutory documents, HOA governance tracks, and Substrate WASM runtime integrity.',
  icons: {
    icon: [
      { url: '/icon.svg', type: 'image/svg+xml' },
      { url: '/favicon.ico', sizes: '32x32' },
    ],
    shortcut: '/favicon.ico',
    apple: '/apple-touch-icon.png',
  },
  robots: {
    index: false,
    follow: false,
    nocache: true,
    googleBot: {
      index: false,
      follow: false,
      noimageindex: true,
    },
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  viewportFit: 'cover',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="bg-canvas text-text-primary min-h-screen flex flex-col">
        <Suspense fallback={null}>
          <PolkadotRpcProvider>
            <ExplorerHeader />
            <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 py-6">
              {children}
            </main>
            <ExplorerFooter />
          </PolkadotRpcProvider>
        </Suspense>
      </body>
    </html>
  );
}
