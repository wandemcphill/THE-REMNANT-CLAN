export default function LiveDashboardLoading() {
  return (
    <div className="space-y-5" aria-busy="true" aria-live="polite">
      <section className="trc-card-glow rounded-3xl p-6 sm:p-8">
        <p className="text-sm font-semibold text-amber-200">Live dashboard</p>
        <h1 className="mt-2 text-2xl sm:text-3xl font-black text-white">
          Opening tonight&apos;s companion
        </h1>
        <p className="mt-2 max-w-xl text-sm text-zinc-300">
          Follower counts, the night&apos;s title, and the lounge are still loading.
        </p>
      </section>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 animate-pulse">
        <div className="trc-card h-36 rounded-3xl" />
        <div className="trc-card h-36 rounded-3xl" />
      </div>
    </div>
  );
}