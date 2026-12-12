import type { LucideIcon } from 'lucide-react';

interface Props {
  icon: LucideIcon;
  title: string;
  message: string;
}

/** Honest placeholder: shown wherever live data is not connected yet. */
export default function EmptyState({ icon: Icon, title, message }: Props) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-line bg-navy/50 px-6 py-10 text-center">
      <span className="mb-3 grid h-11 w-11 place-items-center rounded-full bg-panel-2 text-muted ring-1 ring-line">
        <Icon size={20} />
      </span>
      <p className="font-medium text-white">{title}</p>
      <p className="mt-1 max-w-sm text-sm leading-relaxed text-muted">{message}</p>
    </div>
  );
}
