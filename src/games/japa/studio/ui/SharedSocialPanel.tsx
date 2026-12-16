import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarPlus,
  Gift,
  HeartHandshake,
  ScrollText,
  X,
} from 'lucide-react';
import { CityId } from '../contracts/types';
import {
  listSoftGiftsForCity,
  PHASE6_HOST_EVENT_FAVOR_AWARD,
  Phase6ActionResult,
  SharedEventCategory,
  SharedSocialHubTab,
  SharedSocialState,
} from '@/lib/japa/phase6';

export interface SoftGiftRecipientOption {
  id: string;
  name: string;
  cityId: CityId;
}

interface SharedSocialPanelProps {
  cityId: CityId;
  activeTab: SharedSocialHubTab;
  sharedState: SharedSocialState;
  recipientOptions: SoftGiftRecipientOption[];
  onSelectTab: (tab: SharedSocialHubTab) => void;
  onHostEvent: (payload: {
    title: string;
    venueLabel: string;
    category: SharedEventCategory;
    description: string;
    startsLabel?: string;
  }) => Promise<Phase6ActionResult | null>;
  onAttendEvent: (eventId: string) => Promise<Phase6ActionResult | null>;
  onSendSoftGift: (
    giftId: string,
    recipientId: string,
    recipientName: string,
    note?: string,
  ) => Promise<Phase6ActionResult | null>;
  onClose: () => void;
}

const CATEGORY_LABELS: Record<SharedEventCategory, string> = {
  community_circle: 'Community Circle',
  food_and_coffee: 'Food & Coffee',
  arts_and_music: 'Arts & Music',
  wellness_group: 'Wellness Group',
  career_salon: 'Career Salon',
};

export const SharedSocialPanel: React.FC<SharedSocialPanelProps> = ({
  cityId,
  activeTab,
  sharedState,
  recipientOptions,
  onSelectTab,
  onHostEvent,
  onAttendEvent,
  onSendSoftGift,
  onClose,
}) => {
  const { favorBalance, favorEarnedTotal, favorSharedTotal, events, ledger, characterId } =
    sharedState;

  // Host event form state
  const [hostFormOpen, setHostFormOpen] = useState(false);
  const [eventTitle, setEventTitle] = useState('');
  const [eventVenue, setEventVenue] = useState('');
  const [eventCategory, setEventCategory] = useState<SharedEventCategory>('community_circle');
  const [eventDescription, setEventDescription] = useState('');

  // Soft gift form state
  const [recipientId, setRecipientId] = useState<string>(recipientOptions[0]?.id ?? '');
  const [giftNote, setGiftNote] = useState('');

  useEffect(() => {
    if (!recipientOptions.some((r) => r.id === recipientId) && recipientOptions[0]) {
      setRecipientId(recipientOptions[0].id);
    }
  }, [recipientOptions, recipientId]);

  const sortedEvents = useMemo(
    () =>
      [...events].sort(
        (a, b) => (a.cityId === cityId ? -1 : 0) - (b.cityId === cityId ? -1 : 0),
      ),
    [events, cityId],
  );

  const cityGifts = useMemo(
    () =>
      listSoftGiftsForCity(cityId).sort(
        (a, b) => (a.cityScope === cityId ? -1 : 0) - (b.cityScope === cityId ? -1 : 0),
      ),
    [cityId],
  );

  const selectedRecipient = recipientOptions.find((r) => r.id === recipientId);

  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!eventTitle.trim() || !eventVenue.trim()) return;
    const res = await onHostEvent({
      title: eventTitle.trim(),
      venueLabel: eventVenue.trim(),
      category: eventCategory,
      description:
        eventDescription.trim() || 'Open neighborhood gathering hosted for district residents.',
      startsLabel: 'Open Today · Async Welcome',
    });
    if (res?.ok) {
      setEventTitle('');
      setEventVenue('');
      setEventDescription('');
      setHostFormOpen(false);
    }
  };

  const tabs: ReadonlyArray<{
    id: SharedSocialHubTab;
    label: string;
    Icon: React.FC<{ className?: string }>;
  }> = [
    { id: 'events', label: 'Shared Events', Icon: CalendarPlus },
    { id: 'gifts', label: 'Soft Gifts', Icon: Gift },
    { id: 'ledger', label: 'Favor Ledger', Icon: ScrollText },
  ];

  return (
    <div
      role="dialog"
      aria-label="Shared Events, Soft Gifts and Favor Ledger"
      data-testid="japa-shared-panel"
      className="pointer-events-auto w-[min(94vw,650px)] max-h-[min(56vh,500px)] flex flex-col rounded-md border border-[#d99b43]/55 text-[#f4f1ea] shadow-2xl"
      style={{ backgroundColor: 'rgba(13, 16, 22, 0.95)' }}
    >
      {/* Header with Soft Favor Counter (Strictly Favor, never Coin/wallet) */}
      <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-white/10 shrink-0">
        <div className="min-w-0">
          <div className="flex items-baseline gap-2.5 flex-wrap">
            <h2 className="font-display font-semibold text-base text-[#f7f4ec] flex items-center gap-1.5">
              <HeartHandshake className="w-4 h-4 text-[#d99b43]" />
              <span>Shared Social Life</span>
            </h2>
            <span
              className="font-mono-num text-sm font-semibold text-[#e6b15c]"
              data-testid="shared-favor-balance"
            >
              {favorBalance} Favor
            </span>
          </div>
          <p className="text-xs text-[#aba598] font-mono-num">
            Goodwill Earned +{favorEarnedTotal} Favor · Shared -{favorSharedTotal} Favor · Non-monetary social reciprocity
          </p>
        </div>

        <button
          type="button"
          tabIndex={-1}
          aria-label="Close Shared Social Hub"
          onClick={(e) => {
            e.currentTarget.blur();
            onClose();
          }}
          className="h-7 px-2 rounded border border-white/12 text-xs text-[#c7c1b5] hover:text-white hover:border-white/30 flex items-center gap-1 cursor-pointer shrink-0"
        >
          <X className="w-3.5 h-3.5" />
          <span>Esc</span>
        </button>
      </div>

      {/* Tab Bar */}
      <div className="flex items-center border-b border-white/10 px-2 overflow-x-auto shrink-0">
        {tabs.map(({ id, label, Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              tabIndex={-1}
              data-phase6-tab={id}
              onClick={(e) => {
                e.currentTarget.blur();
                onSelectTab(id);
              }}
              className={`px-3 py-2.5 text-xs font-medium flex items-center gap-1.5 border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? 'border-[#d99b43] text-[#f7f4ec]'
                  : 'border-transparent text-[#a8a295] hover:text-[#ebe7de]'
              }`}
            >
              <Icon className="w-3.5 h-3.5 text-[#d99b43]" />
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {/* Content */}
      <div className="p-4 overflow-y-auto flex-1 flex flex-col gap-3.5">
        {activeTab === 'events' && (
          <>
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs text-[#aba598]">
                Attend or host async-friendly gatherings in your district to build goodwill Favor.
              </span>
              <button
                type="button"
                tabIndex={-1}
                data-testid="toggle-host-event-btn"
                onClick={(e) => {
                  e.currentTarget.blur();
                  setHostFormOpen((prev) => !prev);
                }}
                className="px-3 py-1.5 rounded bg-[#d99b43] text-[#111317] text-xs font-semibold hover:bg-[#e5aa54] cursor-pointer whitespace-nowrap shrink-0"
              >
                {hostFormOpen
                  ? 'Cancel Form'
                  : `Host Event (+${PHASE6_HOST_EVENT_FAVOR_AWARD} Favor)`}
              </button>
            </div>

            {hostFormOpen && (
              <form
                onSubmit={handleCreateEvent}
                data-testid="host-event-form"
                className="p-3 rounded border border-[#d99b43]/45 bg-[#d99b43]/[0.06] flex flex-col gap-2.5"
              >
                <div className="text-xs font-semibold text-[#f7f4ec]">
                  Host a Shared District Gathering (<span className="capitalize">{cityId}</span>)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={eventTitle}
                    onChange={(e) => setEventTitle(e.target.value)}
                    placeholder="Gathering title"
                    required
                    maxLength={72}
                    data-testid="host-event-title-input"
                    className="px-2.5 py-1.5 rounded bg-[#181d26] border border-white/15 text-xs text-[#f7f4ec]"
                  />
                  <input
                    type="text"
                    value={eventVenue}
                    onChange={(e) => setEventVenue(e.target.value)}
                    placeholder="District venue (e.g. Plaza Board)"
                    required
                    maxLength={64}
                    data-testid="host-event-venue-input"
                    className="px-2.5 py-1.5 rounded bg-[#181d26] border border-white/15 text-xs text-[#f7f4ec]"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <select
                    value={eventCategory}
                    onChange={(e) => setEventCategory(e.target.value as SharedEventCategory)}
                    className="px-2.5 py-1.5 rounded bg-[#181d26] border border-white/15 text-xs text-[#f7f4ec]"
                  >
                    {(Object.keys(CATEGORY_LABELS) as SharedEventCategory[]).map((cat) => (
                      <option key={cat} value={cat}>
                        {CATEGORY_LABELS[cat]}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={eventDescription}
                    onChange={(e) => setEventDescription(e.target.value)}
                    placeholder="Short description for neighbors"
                    maxLength={140}
                    className="px-2.5 py-1.5 rounded bg-[#181d26] border border-white/15 text-xs text-[#f7f4ec]"
                  />
                </div>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    data-testid="submit-host-event-btn"
                    className="px-3.5 py-1.5 rounded bg-[#569470] text-white text-xs font-semibold hover:bg-[#65a881] cursor-pointer"
                  >
                    Publish Gathering (+{PHASE6_HOST_EVENT_FAVOR_AWARD} Favor)
                  </button>
                </div>
              </form>
            )}

            <div className="flex flex-col gap-2" data-testid="shared-events-list">
              {sortedEvents.map((evt) => {
                const isAttending = evt.attendeeIds.includes(characterId);
                const isLocal = evt.cityId === cityId;
                return (
                  <div
                    key={evt.eventId}
                    data-shared-event={evt.eventId}
                    className="p-3 rounded border border-white/10 bg-white/[0.02] flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-baseline gap-2 flex-wrap">
                        <span className="text-xs sm:text-sm font-semibold text-[#f5f2eb]">
                          {evt.title}
                        </span>
                        <span className="text-[11px] text-[#d9a654]">
                          {CATEGORY_LABELS[evt.category]}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#aba598] mt-0.5">
                        Host: {evt.hostName} · {evt.venueLabel} ·{' '}
                        <span className="capitalize">{evt.cityId}</span> · {evt.startsLabel}
                      </div>
                      <p className="text-[11px] text-[#cfc9bc] mt-1">{evt.description}</p>
                      <div className="text-[11px] font-mono-num text-[#9f998d] mt-1">
                        {evt.attendeeIds.length} attending · +{evt.attendanceFavorAward} Favor
                      </div>
                    </div>

                    <button
                      type="button"
                      tabIndex={-1}
                      disabled={isAttending || !isLocal}
                      data-attend-event={evt.eventId}
                      onClick={(e) => {
                        e.currentTarget.blur();
                        void onAttendEvent(evt.eventId);
                      }}
                      className={`px-3 py-1.5 rounded text-xs font-semibold shrink-0 whitespace-nowrap ${
                        isAttending
                          ? 'border border-[#6db589]/55 text-[#7ec99b] cursor-default'
                          : !isLocal
                            ? 'border border-white/10 text-[#868177] cursor-not-allowed'
                            : 'bg-[#d99b43] text-[#111317] hover:bg-[#e5aa54] cursor-pointer'
                      }`}
                    >
                      {isAttending
                        ? 'Checked In'
                        : !isLocal
                          ? `In ${evt.cityId}`
                          : `Attend (+${evt.attendanceFavorAward} Favor)`}
                    </button>
                  </div>
                );
              })}
            </div>
          </>
        )}

        {activeTab === 'gifts' && (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 p-3 rounded border border-white/10 bg-white/[0.02]">
              <label className="flex flex-col gap-1 text-xs">
                <span className="text-[#c5bfb2]">Adult Recipient (18+)</span>
                <select
                  value={recipientId}
                  onChange={(e) => setRecipientId(e.target.value)}
                  data-testid="soft-gift-recipient-select"
                  className="px-2.5 py-1.5 rounded bg-[#181d26] border border-white/15 text-xs text-[#f7f4ec]"
                >
                  {recipientOptions.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} ({r.cityId})
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1 text-xs">
                <span className="text-[#c5bfb2]">Personal Note (Optional)</span>
                <input
                  type="text"
                  value={giftNote}
                  onChange={(e) => setGiftNote(e.target.value)}
                  placeholder="Thanks for welcoming me to the block!"
                  maxLength={120}
                  data-testid="soft-gift-note-input"
                  className="px-2.5 py-1.5 rounded bg-[#181d26] border border-white/15 text-xs text-[#f7f4ec]"
                />
              </label>
            </div>

            <div className="flex flex-col gap-2" data-testid="soft-gifts-list">
              {cityGifts.map((gift) => {
                const canAfford = favorBalance >= gift.favorCost && Boolean(selectedRecipient);
                return (
                  <div
                    key={gift.giftId}
                    className="p-3 rounded border border-white/10 bg-white/[0.02] flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-baseline gap-2 flex-wrap">
                        <span className="text-xs sm:text-sm font-medium text-[#f5f2eb]">
                          {gift.name}
                        </span>
                        <span className="text-[11px] font-mono-num text-[#e6b15c]">
                          {gift.favorCost} Favor
                        </span>
                      </div>
                      <div className="text-[11px] text-[#aba598] mt-0.5">{gift.description}</div>
                    </div>

                    <button
                      type="button"
                      tabIndex={-1}
                      disabled={!canAfford}
                      data-send-gift={gift.giftId}
                      onClick={(e) => {
                        e.currentTarget.blur();
                        if (selectedRecipient) {
                          void onSendSoftGift(
                            gift.giftId,
                            selectedRecipient.id,
                            selectedRecipient.name,
                            giftNote.trim() || undefined,
                          ).then((res) => {
                            if (res?.ok) setGiftNote('');
                          });
                        }
                      }}
                      className={`px-3 py-1.5 rounded text-xs font-semibold shrink-0 whitespace-nowrap ${
                        canAfford
                          ? 'bg-[#d99b43] text-[#111317] hover:bg-[#e5aa54] cursor-pointer'
                          : 'border border-white/10 text-[#858076] cursor-not-allowed'
                      }`}
                    >
                      Share ({gift.favorCost} Favor)
                    </button>
                  </div>
                );
              })}
            </div>
          </>
        )}

        {activeTab === 'ledger' && (
          <div className="flex flex-col gap-2" data-testid="favor-ledger-list">
            <div className="text-[11px] text-[#aba598]">
              Immutable audit history of social Favor earned and shared across JAPA districts.
            </div>
            {[...ledger].reverse().map((entry) => {
              const shortTime = new Date(entry.atIso).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              });
              const positive = entry.deltaFavor >= 0;
              return (
                <div
                  key={entry.entryId}
                  className="px-3 py-2.5 rounded border border-white/10 bg-white/[0.02] flex items-start justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.12em] text-[#d99b43]">
                      <span>{entry.kind.replace('_', ' ')}</span>
                      <span aria-hidden="true">·</span>
                      <span className="text-[#aba598]">{entry.cityId}</span>
                      <span aria-hidden="true">·</span>
                      <span className="text-[#cfc9bc]">{entry.counterpartyName}</span>
                    </div>
                    <div className="text-xs text-[#ebe7de] mt-0.5">{entry.note}</div>
                  </div>
                  <div className="text-right font-mono-num shrink-0">
                    <div
                      className={`text-xs font-semibold ${
                        positive ? 'text-[#7ec99b]' : 'text-[#e6b15c]'
                      }`}
                    >
                      {positive ? `+${entry.deltaFavor}` : entry.deltaFavor} Favor
                    </div>
                    <div className="text-[10px] text-[#9b9589]">
                      {entry.resultingFavor} Favor · {shortTime}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
