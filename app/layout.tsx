import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Coin Peek — Every token move has a story',
  description:
    'Discover why Solana tokens move, backed by live market data and on-chain evidence.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
