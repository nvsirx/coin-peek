import { Wallet } from 'lucide-react';
import SectionCard from '@/components/dashboard/SectionCard';
import EmptyState from '@/components/dashboard/EmptyState';

export default function WalletImpact() {
  return (
    <SectionCard
      icon={Wallet}
      title="Your wallet impact"
      subtitle="Optional — add a wallet address above to see what this move meant for you"
    >
      <EmptyState
        icon={Wallet}
        title="No wallet checked"
        message="If you add a wallet, Coin Peek checks whether it holds this token and estimates the value change over the selected window. Estimates and their limits will be explained, never invented."
      />
    </SectionCard>
  );
}
