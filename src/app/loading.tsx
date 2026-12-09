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

      <div className="trc-card rounded-3xl p-5 sm:p-6">
        {Array.from({ length: 4 }).map((_, idx) => (
          <div key={idx} className="trc-row space-y-2.5">
            <div className="h-3 w-24 rounded bg-amber-400/20" />
            <div className="h-5 w-40 rounded-lg bg-white/10" />
          </div>
        ))}
      </div>
    </div>
    </PageFrame>
  );
}
