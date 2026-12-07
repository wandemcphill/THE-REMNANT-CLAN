import { PageFrame } from "@/components/layout/PageChrome";

export default function RootLoading() {
  return (
    <PageFrame>
    <div className="space-y-6 animate-pulse">
      <div className="trc-card-glow rounded-3xl p-6 sm:p-8 space-y-4">
        <div className="h-5 w-44 rounded-full bg-amber-400/15" />
        <div className="h-8 w-3/4 max-w-lg rounded-2xl bg-white/10" />
        <div className="h-4 w-2/3 max-w-md rounded-xl bg-white/5" />
        <div className="flex gap-3 pt-2">
          <div className="h-10 w-36 rounded-xl bg-amber-400/25" />
          <div className="h-10 w-32 rounded-xl bg-white/10" />
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {Array.from({ length: 4 }).map((_, idx) => (
          <div key={idx} className="trc-card rounded-2xl p-4 space-y-2.5">
            <div className="h-4 w-4 rounded bg-amber-400/20" />
            <div className="h-7 w-20 rounded-lg bg-white/10" />
            <div className="h-3 w-28 rounded bg-white/5" />
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {Array.from({ length: 2 }).map((_, idx) => (
          <div key={idx} className="trc-card rounded-3xl p-6 space-y-3">
            <div className="h-5 w-48 rounded-lg bg-white/10" />
            <div className="h-16 w-full rounded-2xl bg-white/5" />
            <div className="h-16 w-full rounded-2xl bg-white/5" />
          </div>
        ))}
      </div>
    </div>
    </PageFrame>
  );
}
