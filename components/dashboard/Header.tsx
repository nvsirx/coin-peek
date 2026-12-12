import { Eye, Github } from 'lucide-react';

export default function Header() {
  return (
    <header className="sticky top-0 z-20 border-b border-line/70 bg-ink/85 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
        <a href="#" className="flex items-center gap-2.5" aria-label="Coin Peek home">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-accent/15 text-accent ring-1 ring-accent/30">
            <Eye size={19} strokeWidth={2.2} />
          </span>
          <span className="text-lg font-semibold tracking-tight">
            Coin<span className="text-accent">Peek</span>
          </span>
        </a>
        <nav className="flex items-center gap-5 text-sm text-muted">
          <a href="#analyzer" className="hidden transition hover:text-white sm:block">Analyzer</a>
          <a href="#sources" className="hidden transition hover:text-white sm:block">Data sources</a>
          <span className="hidden items-center gap-1.5 rounded-full border border-line bg-panel px-3 py-1 text-xs sm:flex">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            Solana mainnet
          </span>
          <a href="#sources" aria-label="Project repository" className="transition hover:text-white">
            <Github size={18} />
          </a>
        </nav>
      </div>
    </header>
  );
}
