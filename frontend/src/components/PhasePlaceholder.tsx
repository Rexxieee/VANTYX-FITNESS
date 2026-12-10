import Link from "next/link";
import { ArrowLeft, type LucideIcon } from "lucide-react";

interface PhasePlaceholderProps {
  title: string;
  phaseLabel: string;
  summary: string;
  icon: LucideIcon;
  capabilities: string[];
}

export function PhasePlaceholder({
  title,
  phaseLabel,
  summary,
  icon: Icon,
  capabilities,
}: PhasePlaceholderProps) {
  return (
    <div className="space-y-5 px-4 py-5">
      <header className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#222228] bg-[#121215]">
            <Icon className="h-5 w-5 text-[#FF2E4C]" />
          </div>
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#FF2E4C]">
              {phaseLabel}
            </p>
            <h1 className="text-lg font-bold tracking-tight text-[#FAFAFA]">
              {title}
            </h1>
          </div>
        </div>

        <Link
          href="/"
          className="flex items-center gap-1.5 rounded-xl border border-[#222228] bg-[#121215] px-3 py-2 text-xs font-medium text-[#A1A1AA] transition-colors hover:text-[#FAFAFA]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Today</span>
        </Link>
      </header>

      <section className="rounded-2xl border border-[#222228] bg-[#121215] p-5">
        <div className="inline-flex items-center gap-2 rounded-lg border border-[#FF2E4C]/30 bg-[#FF2E4C]/[0.14] px-2.5 py-1 font-mono text-[11px] font-semibold uppercase tracking-wider text-[#FF2E4C]">
          <span className="h-1.5 w-1.5 rounded-full bg-[#FF2E4C]" />
          <span>Ready for {phaseLabel}</span>
        </div>

        <p className="mt-3 text-xs leading-relaxed text-[#A1A1AA]">{summary}</p>

        <div className="my-4 h-px bg-[#222228]" />

        <p className="mb-2.5 text-[11px] font-medium uppercase tracking-wider text-[#A1A1AA]">
          Queued Module Scope
        </p>
        <ul className="space-y-2">
          {capabilities.map((item) => (
            <li
              key={item}
              className="flex items-center gap-2.5 rounded-xl border border-[#222228] bg-[#18181C] px-3 py-2.5 text-xs text-[#FAFAFA]"
            >
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#22C55E]" />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
