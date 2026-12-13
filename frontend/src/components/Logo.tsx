import { Map } from "lucide-react";

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-3 text-white">
      <div className="grid h-9 w-9 place-items-center rounded-md bg-blue-600" aria-hidden="true">
        <Map size={19} strokeWidth={2.2} />
      </div>
      {!compact && (
        <div>
          <p className="text-sm font700 font-semibold tracking-tight">MarketScout</p>
          <p className="text-[11px] text-slate-400">Job market research</p>
        </div>
      )}
    </div>
  );
}
