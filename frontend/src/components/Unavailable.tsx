import { LockKeyhole } from "lucide-react";

export function Unavailable({ feature, detail }: { feature: string; detail: string }) {
  return (
    <div className="rounded-lg border border-dashed border-slate-300 bg-white p-7 text-center dark:border-slate-700 dark:bg-slate-900">
      <LockKeyhole className="mx-auto mb-3 text-slate-400" size={22} />
      <h3 className="font-semibold text-slate-800 dark:text-slate-100">{feature} is unavailable</h3>
      <p className="mx-auto mt-2 max-w-xl text-sm leading-6 text-slate-500 dark:text-slate-400">{detail}</p>
    </div>
  );
}
