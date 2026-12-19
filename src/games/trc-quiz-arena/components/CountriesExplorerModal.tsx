import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Compass,
  Flag,
  Globe,
  Play,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import { COUNTRY_SUBTOPICS } from '../data/countrySubtopics';
import { CATEGORY_LABEL_MAP } from '../data/categories';
import {
  loadBankManifest,
  loadCountriesRegistry,
  type BankManifest,
  type CountryRegistrySummary,
} from '../data/questionBankLoader';
import type { SpecificCategoryId } from '../types';

interface CountriesExplorerModalProps {
  selectedSubtopic?: string;
  onSelectSubtopicAndPlay: (subtopicId?: string) => void;
  onClose: () => void;
}

export const CountriesExplorerModal: React.FC<CountriesExplorerModalProps> = ({
  selectedSubtopic,
  onSelectSubtopicAndPlay,
  onClose,
}) => {
  const [tab, setTab] = useState<'countries' | 'subtopics' | 'coverage'>('countries');
  const [search, setSearch] = useState('');
  const [continentFilter, setContinentFilter] = useState<string>('ALL');
  const [countries, setCountries] = useState<CountryRegistrySummary[]>([]);
  const [manifest, setManifest] = useState<BankManifest | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    Promise.all([loadCountriesRegistry(), loadBankManifest()])
      .then(([reg, man]) => {
        if (!mounted) return;
        setCountries(reg);
        setManifest(man);
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const continents = useMemo(() => {
    const set = new Set(countries.map((c) => c.continent));
    return ['ALL', ...Array.from(set).sort()];
  }, [countries]);

  const filteredCountries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return countries.filter((c) => {
      if (continentFilter !== 'ALL' && c.continent !== continentFilter) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.capital.toLowerCase().includes(q) ||
        c.iso2.toLowerCase().includes(q) ||
        c.continent.toLowerCase().includes(q) ||
        c.languages.some((l) => l.toLowerCase().includes(q))
      );
    });
  }, [countries, search, continentFilter]);

  return (
    <div
      data-testid="countries-explorer-modal"
      role="dialog"
      aria-modal="true"
      aria-label="Countries and World Geography Explorer"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#040714]/85 p-3 sm:p-5 backdrop-blur-sm"
    >
      <div className="trc-panel-strong relative flex max-h-[90dvh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-sky-400/45 shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-white/10 p-4 sm:p-5">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-[0.2em] text-sky-300">
              <Globe className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Unified Category · All 195 Sovereign Countries</span>
            </div>
            <h2 className="trc-display mt-0.5 text-xl sm:text-2xl font-extrabold text-white">
              Countries &amp; World Geography Atlas
            </h2>
            <p className="mt-0.5 text-xs text-slate-300">
              Explore all 195 sovereign flags, capitals, languages &amp; 16 geography subtopics — or launch a focused round.
            </p>
          </div>

          <button
            type="button"
            data-testid="close-countries-explorer-btn"
            onClick={onClose}
            aria-label="Close Countries Explorer"
            className="trc-btn-ghost inline-flex h-10 w-10 items-center justify-center rounded-xl text-slate-300 hover:text-white cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#080E26]/90 px-4 py-2.5 sm:px-5">
          <div className="inline-flex items-center gap-1 rounded-xl border border-slate-700/70 bg-[#0B1330] p-1">
            <button
              type="button"
              data-testid="explorer-tab-countries"
              onClick={() => setTab('countries')}
              className={`min-h-[34px] rounded-lg px-3 text-xs font-bold cursor-pointer ${
                tab === 'countries' ? 'bg-[#17306B] text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              195 Countries ({countries.length || 195})
            </button>
            <button
              type="button"
              data-testid="explorer-tab-subtopics"
              onClick={() => setTab('subtopics')}
              className={`min-h-[34px] rounded-lg px-3 text-xs font-bold cursor-pointer ${
                tab === 'subtopics' ? 'bg-[#17306B] text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              16 Subtopics
            </button>
            <button
              type="button"
              data-testid="explorer-tab-coverage"
              onClick={() => setTab('coverage')}
              className={`min-h-[34px] rounded-lg px-3 text-xs font-bold cursor-pointer ${
                tab === 'coverage' ? 'bg-[#17306B] text-[#FDE68A]' : 'text-slate-400 hover:text-white'
              }`}
            >
              Coverage Report
            </button>
          </div>

          <button
            type="button"
            data-testid="explorer-play-all-countries-btn"
            onClick={() => onSelectSubtopicAndPlay(undefined)}
            className="trc-btn-gold inline-flex items-center gap-1.5 min-h-[36px] rounded-xl px-3.5 text-xs font-extrabold cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
            <span>Play All Countries &amp; World</span>
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5">
          {loading ? (
            <div className="py-12 text-center text-sm text-slate-300">
              Loading 195-country registry and verified bank report…
            </div>
          ) : tab === 'countries' ? (
            <div className="flex flex-col gap-3">
              <div className="flex flex-col sm:flex-row gap-2.5">
                <div className="relative flex-1">
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    data-testid="country-search-input"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search country, capital, language, or ISO code (e.g. Nigeria, Tokyo, Swahili)…"
                    className="min-h-[40px] w-full rounded-xl border border-slate-700/80 bg-[#0A112A] pl-9 pr-3 text-xs sm:text-sm text-white placeholder:text-slate-500"
                  />
                </div>
                <select
                  aria-label="Filter by continent"
                  value={continentFilter}
                  onChange={(e) => setContinentFilter(e.target.value)}
                  className="min-h-[40px] rounded-xl border border-slate-700/80 bg-[#0A112A] px-3 text-xs font-semibold text-white"
                >
                  {continents.map((c) => (
                    <option key={c} value={c}>
                      {c === 'ALL' ? 'All Continents' : c}
                    </option>
                  ))}
                </select>
              </div>

              <div className="text-xs text-slate-400">
                Showing <strong className="text-white">{filteredCountries.length}</strong> of{' '}
                <strong className="text-white">{countries.length}</strong> sovereign nations · Every flag rendered from local vector SVG assets
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {filteredCountries.map((c) => (
                  <div
                    key={c.iso2}
                    data-testid={`country-card-${c.iso2}`}
                    className="flex items-start gap-3 rounded-xl border border-slate-700/65 bg-[#0A112A]/90 p-3"
                  >
                    <img
                      src={c.flagAssetPath}
                      alt={`Flag of ${c.name}`}
                      loading="lazy"
                      className="h-10 w-14 shrink-0 rounded border border-white/15 object-cover bg-[#060A1C]"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1">
                        <span className="trc-display text-xs sm:text-sm font-bold text-white truncate">
                          {c.name}
                        </span>
                        <span className="trc-mono text-[10px] text-sky-300 shrink-0">
                          {c.iso2}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-300 truncate">
                        Capital: <strong className="text-white">{c.capital}</strong>
                      </div>
                      <div className="mt-0.5 text-[10px] text-slate-400 truncate">
                        {c.continent} · {c.languages.slice(0, 2).join(', ')}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : tab === 'subtopics' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {COUNTRY_SUBTOPICS.map((sub) => {
                const active = selectedSubtopic === sub.id;
                return (
                  <button
                    key={sub.id}
                    type="button"
                    data-testid={`country-subtopic-${sub.id}`}
                    onClick={() => onSelectSubtopicAndPlay(sub.id)}
                    className={`flex flex-col justify-between rounded-xl border p-3.5 text-left transition-all cursor-pointer ${
                      active
                        ? 'border-[#F5B731] bg-[#241C0F]/95 text-white'
                        : 'border-slate-700/70 bg-[#0A112A]/90 text-slate-200 hover:border-sky-400/70'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-1">
                        <Compass className="w-4 h-4 text-sky-300 shrink-0" aria-hidden="true" />
                        <span className="trc-mono text-[10px] text-emerald-300">
                          Play Focus
                        </span>
                      </div>
                      <div className="mt-2 trc-display text-sm font-bold text-white">
                        {sub.label}
                      </div>
                      <p className="mt-1 text-[11px] text-slate-300 leading-snug">
                        {sub.description}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <div data-testid="coverage-report-panel" className="flex flex-col gap-4">
              {manifest ? (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="rounded-xl border border-emerald-400/45 bg-[#0A2520]/85 p-3">
                      <div className="text-[11px] text-emerald-200">Published Unique Qs</div>
                      <div className="trc-mono mt-1 text-2xl font-extrabold text-white">
                        {manifest.totalPublishedQuestions.toLocaleString()}
                      </div>
                    </div>
                    <div className="rounded-xl border border-sky-400/45 bg-[#0C1D42]/85 p-3">
                      <div className="text-[11px] text-sky-200">Sovereign Countries</div>
                      <div className="trc-mono mt-1 text-2xl font-extrabold text-white">
                        {manifest.countriesCoverage.representedCountries}/
                        {manifest.countriesCoverage.totalSovereignCountries}
                      </div>
                    </div>
                    <div className="rounded-xl border border-[#F5B731]/45 bg-[#241B0D]/85 p-3">
                      <div className="text-[11px] text-[#FDE68A]">Local SVG Flags</div>
                      <div className="trc-mono mt-1 text-2xl font-extrabold text-white">
                        {manifest.countriesCoverage.flagAssetsGenerated}/195
                      </div>
                    </div>
                    <div className="rounded-xl border border-purple-400/45 bg-[#1B123A]/85 p-3">
                      <div className="text-[11px] text-purple-200">Source Provenance</div>
                      <div className="trc-mono mt-1 text-2xl font-extrabold text-white">
                        {manifest.provenanceCoveragePercent}%
                      </div>
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-700/70 bg-[#0A112A]/90 p-4">
                    <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-sky-300">
                      <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                      <span>All 13 Verified Category Shards</span>
                    </div>
                    <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                      {(Object.entries(manifest.categoryCounts) as Array<[SpecificCategoryId, number]>).map(
                        ([catId, count]) => {
                          const meta = CATEGORY_LABEL_MAP[catId];
                          return (
                            <div
                              key={catId}
                              className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#070D24] px-3 py-2 text-xs"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                                <span className="font-semibold text-white truncate">
                                  {meta?.label ?? catId}
                                </span>
                              </div>
                              <span className="trc-mono font-bold text-[#FDE68A] shrink-0">
                                {count.toLocaleString()}
                              </span>
                            </div>
                          );
                        }
                      )}
                    </div>
                  </div>

                  <div className="rounded-xl border border-emerald-500/35 bg-[#09201D]/85 p-3 text-xs text-emerald-100 flex items-center gap-2">
                    <Flag className="w-4 h-4 text-emerald-300 shrink-0" aria-hidden="true" />
                    <span>
                      Min questions per country: <strong>{manifest.countriesCoverage.minQuestionsPerCountry}</strong> ·
                      Missing countries: <strong>{manifest.countriesCoverage.missingCountries.length}</strong> ·
                      Validation errors: <strong>{manifest.invalidCount}</strong>
                    </span>
                  </div>
                </>
              ) : (
                <div className="text-sm text-slate-300">
                  Manifest not available in this environment.
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
