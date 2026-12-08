export default function LiveDashboardLoading() {
  return (
    <div className="space-y-5" aria-busy="true" aria-live="polite">
      <section className="trc-card-glow rounded-3xl p-6 sm:p-8">
        <p className="trc-eyebrow">Live companion</p>
        <h1 className="mt-2 font-display text-2xl font-bold text-white sm:text-3xl">
          Opening tonight&apos;s companion
        </h1>
        <p className="mt-2 max-w-xl text-sm text-zinc-300">
          Follower counts, the night&apos;s title, and the lounge are still loading.
        </p>
      </section>
      <div className="grid grid-cols-1 gap-4 animate-pulse md:grid-cols-12">
        <div className="trc-card h-64 rounded-3xl md:col-span-8" />
        <div className="space-y-4 md:col-span-4">
          <div className="trc-card h-28 rounded-3xl" />
          <div className="trc-card h-28 rounded-3xl" />
        </div>
      </div>
    </div>
  );
}
