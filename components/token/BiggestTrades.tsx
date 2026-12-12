import { ArrowLeftRight } from 'lucide-react';
import SectionCard from '@/components/dashboard/SectionCard';
import EmptyState from '@/components/dashboard/EmptyState';

export default function BiggestTrades() {
  return (
    <SectionCard
      icon={ArrowLeftRight}
      title="Biggest wallets & trades"
      subtitle="Largest recent transactions, each linked to its real Solscan page"
    >
      <EmptyState
        icon={ArrowLeftRight}
        title="No trades loaded yet"
        message="Significant transactions and wallet activity for the selected window will be listed here with amounts, timestamps and Solscan links. Buys and sells are only labelled when the evidence supports it."
      />
    </SectionCard>
  );
}
