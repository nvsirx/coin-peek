import { Sparkles } from 'lucide-react';
import SectionCard from '@/components/dashboard/SectionCard';
import EmptyState from '@/components/dashboard/EmptyState';

export default function WhyItMoved() {
  return (
    <SectionCard
      icon={Sparkles}
      title="Why it moved"
      subtitle="AI explanation grounded only in retrieved evidence — never guesswork dressed as fact"
    >
      <EmptyState
        icon={Sparkles}
        title="Explanation will appear here"
        message="After analysis, Coin Peek explains the move using price action, volume changes and large on-chain trades. If the evidence is not enough to name a cause, it will say so plainly."
      />
    </SectionCard>
  );
}
