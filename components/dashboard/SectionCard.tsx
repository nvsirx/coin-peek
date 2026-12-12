import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

interface Props {
  icon: LucideIcon;
  title: string;
  subtitle?: string;
  children: ReactNode;
}

export default function SectionCard({ icon: Icon, title, subtitle, children }: Props) {
  return (
    <section className="rounded-2xl border border-line bg-panel p-5 shadow-[0_18px_50px_-24px_rgba(0,0,0,.8)] sm:p-6">
      <div className="mb-4 flex items-start gap-3">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-accent/12 text-accent ring-1 ring-accent/25">
          <Icon size={17} />
        </span>
        <div>
          <h2 className="font-semibold tracking-tight">{title}</h2>
          {subtitle && <p className="mt-0.5 text-sm text-muted">{subtitle}</p>}
        </div>
      </div>
      {children}
    </section>
  );
}
