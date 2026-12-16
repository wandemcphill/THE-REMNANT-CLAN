import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Compass,
  MessageSquare,
  Mic,
  Radio,
  Send,
  Smartphone,
  Users,
  X,
} from 'lucide-react';
import { CityId } from '../contracts/types';
import {
  LocationShareScope,
  Phase5ActionResult,
  PhoneSectionTab,
  PresenceStatus,
  SocialPhoneState,
} from '@/lib/japa/phase5';

interface JapaPhonePanelProps {
  cityId: CityId;
  activeTab: PhoneSectionTab;
  socialState: SocialPhoneState;
  authorityMode: 'local_predictive' | 'trc_authoritative';
  onSelectTab: (tab: PhoneSectionTab) => void;
  onUpdatePresence: (patch: {
    status?: PresenceStatus;
    discoverable?: boolean;
    locationSharing?: LocationShareScope;
    locationDurationMinutes?: number;
  }) => Promise<Phase5ActionResult | null>;
  onCheckinLobbyNode: (lobbyNodeLabel?: string) => Promise<Phase5ActionResult | null>;
  onIntroducePeer: (peerId: string) => Promise<Phase5ActionResult | null>;
  onExchangePeerContact: (peerId: string) => Promise<Phase5ActionResult | null>;
  onDeclinePeer: (peerId: string) => Promise<Phase5ActionResult | null>;
  onSendMessage: (
    contactId: string,
    body: string,
    kind?: 'text' | 'voice_note',
  ) => Promise<Phase5ActionResult | null>;
  onMarkThreadRead: (contactId: string) => Promise<Phase5ActionResult | null>;
  onSendInvitation: (
    contactId: string,
    title: string,
    venueLabel: string,
    note?: string,
  ) => Promise<Phase5ActionResult | null>;
  onRespondInvitation: (
    invitationId: string,
    response: 'accepted' | 'declined',
  ) => Promise<Phase5ActionResult | null>;
  onToggleMuteContact: (contactId: string) => Promise<Phase5ActionResult | null>;
  onToggleBlockContact: (contactId: string) => Promise<Phase5ActionResult | null>;
  onReportContact: (contactId: string, reason?: string) => Promise<Phase5ActionResult | null>;
  onClose: () => void;
}

export const JapaPhonePanel: React.FC<JapaPhonePanelProps> = ({
  cityId,
  activeTab,
  socialState,
  authorityMode,
  onSelectTab,
  onUpdatePresence,
  onCheckinLobbyNode,
  onIntroducePeer,
  onExchangePeerContact,
  onDeclinePeer,
  onSendMessage,
  onMarkThreadRead,
  onSendInvitation,
  onRespondInvitation,
  onToggleMuteContact,
  onToggleBlockContact,
  onReportContact,
  onClose,
}) => {
  const { phoneIdentity, presence, contacts, threads, discoverablePeers, invitations, lobbyPeers } =
    socialState;

  const activeContacts = useMemo(() => contacts.filter((c) => !c.blocked), [contacts]);

  const [selectedContactId, setSelectedContactId] = useState<string>(
    threads[0]?.contactId ?? activeContacts[0]?.contactId ?? '',
  );
  const [messageInput, setMessageInput] = useState('');

  // Send invitation form state
  const [inviteContactId, setInviteContactId] = useState<string>(
    activeContacts[0]?.contactId ?? '',
  );
  const [inviteTitle, setInviteTitle] = useState('');
  const [inviteVenue, setInviteVenue] = useState('');
  const [inviteNote, setInviteNote] = useState('');

  // Presence location duration selector
  const [locationDuration, setLocationDuration] = useState<number>(30);

  useEffect(() => {
    if (
      !contacts.some((c) => c.contactId === selectedContactId) &&
      (threads[0]?.contactId || activeContacts[0]?.contactId)
    ) {
      setSelectedContactId(threads[0]?.contactId ?? activeContacts[0]?.contactId ?? '');
    }
  }, [contacts, threads, activeContacts, selectedContactId]);

  useEffect(() => {
    if (!activeContacts.some((c) => c.contactId === inviteContactId) && activeContacts[0]) {
      setInviteContactId(activeContacts[0].contactId);
    }
  }, [activeContacts, inviteContactId]);

  const activeThread = useMemo(
    () => threads.find((t) => t.contactId === selectedContactId),
    [threads, selectedContactId],
  );

  useEffect(() => {
    if (
      activeTab === 'messages' &&
      activeThread &&
      activeThread.messages.some((m) => !m.read)
    ) {
      void onMarkThreadRead(activeThread.contactId);
    }
  }, [activeTab, activeThread, onMarkThreadRead]);

  const cityPeers = useMemo(
    () => discoverablePeers.filter((p) => p.cityId === cityId && !p.blocked),
    [discoverablePeers, cityId],
  );

  const cityLobbyPeers = useMemo(
    () => lobbyPeers.filter((p) => p.cityId === cityId),
    [lobbyPeers, cityId],
  );

  const handleSendText = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedContactId || !messageInput.trim()) return;
    const res = await onSendMessage(selectedContactId, messageInput.trim(), 'text');
    if (res?.ok) {
      setMessageInput('');
    }
  };

  const handleSendVoiceNote = async () => {
    if (!selectedContactId) return;
    const body = messageInput.trim() || 'Quick voice check-in from the district.';
    const res = await onSendMessage(selectedContactId, body, 'voice_note');
    if (res?.ok) {
      setMessageInput('');
    }
  };

  const handleSendInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteContactId || !inviteTitle.trim() || !inviteVenue.trim()) return;
    const res = await onSendInvitation(
      inviteContactId,
      inviteTitle.trim(),
      inviteVenue.trim(),
      inviteNote.trim() || undefined,
    );
    if (res?.ok) {
      setInviteTitle('');
      setInviteVenue('');
      setInviteNote('');
    }
  };

  const tabs: ReadonlyArray<{
    id: PhoneSectionTab;
    label: string;
    Icon: React.FC<{ className?: string }>;
  }> = [
    { id: 'contacts', label: 'Contacts', Icon: Users },
    { id: 'messages', label: 'Messages', Icon: MessageSquare },
    { id: 'discover', label: 'Discover', Icon: Compass },
    { id: 'events', label: 'Meetups', Icon: Calendar },
    { id: 'presence', label: 'Presence', Icon: Radio },
  ];

  const locationExpiryLabel = presence.locationExpiresAtIso
    ? new Date(presence.locationExpiresAtIso).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      })
    : null;

  return (
    <div
      role="dialog"
      aria-label="In-World JAPA Phone"
      data-testid="japa-phone-panel"
      className="pointer-events-auto w-[min(94vw,460px)] max-h-[min(58vh,520px)] flex flex-col rounded-md border border-[#d99b43]/55 text-[#f4f1ea] shadow-2xl"
      style={{ backgroundColor: 'rgba(13, 16, 22, 0.96)' }}
    >
      {/* Phone Top Header */}
      <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-white/10 shrink-0">
        <div className="min-w-0 flex items-center gap-2.5">
          <Smartphone className="w-4 h-4 text-[#d99b43] shrink-0" />
          <div className="min-w-0">
            <div className="flex items-baseline gap-2 flex-wrap">
              <h2 className="font-display font-semibold text-sm sm:text-base text-[#f7f4ec]">
                JAPA Phone
              </h2>
              <span
                className="text-xs font-mono-num text-[#e6b15c] truncate"
                data-testid="phone-virtual-handle"
              >
                {phoneIdentity.handle}
              </span>
            </div>
            <div className="text-[11px] font-mono-num text-[#aba598] truncate">
              {phoneIdentity.virtualCode} · Virtual In-World ID ·{' '}
              <span className="capitalize">{presence.status}</span>
            </div>
          </div>
        </div>
        <button
          type="button"
          tabIndex={-1}
          aria-label="Close JAPA Phone"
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

      {/* Section Tabs */}
      <div className="flex items-center border-b border-white/10 px-1.5 overflow-x-auto shrink-0">
        {tabs.map(({ id, label, Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              tabIndex={-1}
              data-phone-tab={id}
              onClick={(e) => {
                e.currentTarget.blur();
                onSelectTab(id);
              }}
              className={`px-2.5 py-2.5 text-xs font-medium flex items-center gap-1 border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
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

      {/* Scrollable Body */}
      <div className="p-3.5 overflow-y-auto flex-1 flex flex-col gap-3">
        {activeTab === 'contacts' && (
          <div className="flex flex-col gap-2" data-testid="phone-contacts-list">
            {contacts.map((contact) => (
              <div
                key={contact.contactId}
                className={`p-2.5 rounded border flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2 ${
                  contact.blocked
                    ? 'border-white/8 bg-white/[0.01] opacity-60'
                    : 'border-white/12 bg-white/[0.02]'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-baseline gap-1.5 flex-wrap">
                    <span className="text-xs sm:text-sm font-medium text-[#f7f4ec]">
                      {contact.displayName}
                    </span>
                    <span className="text-[11px] font-mono-num text-[#d9a654]">
                      {contact.handle}
                    </span>
                  </div>
                  <div className="text-[11px] text-[#aba598]">
                    Age {contact.ageYears} · {contact.occupation} ·{' '}
                    <span className="capitalize">{contact.cityId}</span>
                    {contact.muted ? ' · Muted' : ''}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {!contact.blocked && (
                    <button
                      type="button"
                      tabIndex={-1}
                      onClick={(e) => {
                        e.currentTarget.blur();
                        setSelectedContactId(contact.contactId);
                        onSelectTab('messages');
                      }}
                      className="px-2 py-1 rounded bg-[#d99b43] text-[#111317] text-[11px] font-semibold hover:bg-[#e5aa54] cursor-pointer whitespace-nowrap"
                    >
                      Message
                    </button>
                  )}
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      void onToggleMuteContact(contact.contactId);
                    }}
                    className="px-2 py-1 rounded border border-white/15 text-[11px] text-[#cfc9bc] hover:text-white cursor-pointer whitespace-nowrap"
                  >
                    {contact.muted ? 'Unmute' : 'Mute'}
                  </button>
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      void onToggleBlockContact(contact.contactId);
                    }}
                    className="px-2 py-1 rounded border border-white/15 text-[11px] text-[#cfc9bc] hover:border-[#c95b4b] hover:text-[#f09b8e] cursor-pointer whitespace-nowrap"
                  >
                    {contact.blocked ? 'Unblock' : 'Block'}
                  </button>
                  {!contact.reported && (
                    <button
                      type="button"
                      tabIndex={-1}
                      onClick={(e) => {
                        e.currentTarget.blur();
                        void onReportContact(contact.contactId, 'Unwanted contact');
                      }}
                      className="px-1.5 py-1 rounded border border-white/12 text-[11px] text-[#9d978b] hover:text-white cursor-pointer"
                    >
                      Report
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {activeTab === 'messages' && (
          <>
            <label className="flex flex-col gap-1 text-xs">
              <span className="text-[#aba598]">Conversation Thread</span>
              <select
                value={selectedContactId}
                onChange={(e) => setSelectedContactId(e.target.value)}
                data-testid="phone-thread-select"
                className="px-2.5 py-1.5 rounded bg-[#181d26] border border-white/15 text-xs text-[#f7f4ec] focus:outline-none focus:border-[#d99b43]"
              >
                {activeContacts.map((c) => (
                  <option key={c.contactId} value={c.contactId}>
                    {c.displayName} ({c.handle})
                  </option>
                ))}
              </select>
            </label>

            <div
              className="flex flex-col gap-2 min-h-[140px] max-h-[210px] overflow-y-auto p-2.5 rounded border border-white/10 bg-black/25"
              data-testid="phone-messages-list"
            >
              {!activeThread || activeThread.messages.length === 0 ? (
                <p className="text-xs text-[#9b9589]">
                  No messages yet. Send a note or voice check-in below.
                </p>
              ) : (
                activeThread.messages.map((msg) => {
                  const isSelf = msg.senderId === socialState.characterId;
                  return (
                    <div
                      key={msg.messageId}
                      className={`p-2 rounded text-xs max-w-[88%] ${
                        isSelf
                          ? 'self-end bg-[#d99b43]/20 border border-[#d99b43]/40 text-[#f7f4ec]'
                          : 'self-start bg-white/[0.06] border border-white/10 text-[#e9e4d9]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-[10px] text-[#b4aea2] mb-0.5">
                        <span>{isSelf ? 'You' : msg.senderName}</span>
                        <span>
                          {msg.kind === 'voice_note'
                            ? 'Voice Note'
                            : msg.kind === 'meetup_card'
                              ? 'Meetup'
                              : 'Text'}
                        </span>
                      </div>
                      <div>{msg.body}</div>
                    </div>
                  );
                })
              )}
            </div>

            <form onSubmit={handleSendText} className="flex items-center gap-1.5">
              <input
                type="text"
                value={messageInput}
                onChange={(e) => setMessageInput(e.target.value)}
                placeholder="Write a message..."
                maxLength={220}
                data-testid="phone-message-input"
                className="flex-1 px-2.5 py-2 rounded bg-[#181d26] border border-white/15 text-xs text-[#f7f4ec] focus:outline-none focus:border-[#d99b43]"
              />
              <button
                type="submit"
                data-testid="phone-send-msg-btn"
                className="px-2.5 py-2 rounded bg-[#d99b43] text-[#111317] text-xs font-semibold hover:bg-[#e5aa54] flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Send</span>
              </button>
              <button
                type="button"
                tabIndex={-1}
                title="Send voice note"
                onClick={(e) => {
                  e.currentTarget.blur();
                  void handleSendVoiceNote();
                }}
                className="px-2 py-2 rounded border border-white/15 text-xs text-[#dcd6c9] hover:border-[#d99b43] hover:text-white cursor-pointer"
              >
                <Mic className="w-3.5 h-3.5" />
              </button>
            </form>
          </>
        )}

        {activeTab === 'discover' && (
          <div className="flex flex-col gap-2" data-testid="phone-discover-list">
            <div className="text-[11px] text-[#aba598]">
              Adult residents nearby in <span className="capitalize text-[#e6b15c]">{cityId}</span>{' '}
              (18+ verified · Mutual handle exchange required)
            </div>
            {cityPeers.length === 0 ? (
              <p className="text-xs text-[#9b9589]">
                No new discoverable residents in this district right now.
              </p>
            ) : (
              cityPeers.map((peer) => (
                <div
                  key={peer.peerId}
                  data-discover-peer={peer.peerId}
                  className="p-2.5 rounded border border-white/12 bg-white/[0.02] flex flex-col gap-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-baseline gap-1.5 flex-wrap">
                        <span className="text-xs sm:text-sm font-medium text-[#f7f4ec]">
                          {peer.displayName}
                        </span>
                        <span className="text-[11px] font-mono-num text-[#aba598]">
                          Age {peer.ageYears} · {peer.handle}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#aba598]">
                        {peer.occupation} · {peer.lobbyNodeLabel}
                      </div>
                      <div className="text-[11px] text-[#cfc9bc] mt-0.5">{peer.activityHint}</div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 flex-wrap">
                    {peer.contactExchanged ? (
                      <span className="text-[11px] font-mono-num text-[#7ec99b]">
                        Handle Exchanged · In Contacts
                      </span>
                    ) : peer.declined ? (
                      <span className="text-[11px] text-[#9b9589]">Declined</span>
                    ) : (
                      <>
                        {!peer.introduced ? (
                          <button
                            type="button"
                            tabIndex={-1}
                            data-introduce-peer={peer.peerId}
                            onClick={(e) => {
                              e.currentTarget.blur();
                              void onIntroducePeer(peer.peerId);
                            }}
                            className="px-2.5 py-1 rounded bg-[#d99b43] text-[#111317] text-xs font-semibold hover:bg-[#e5aa54] cursor-pointer whitespace-nowrap"
                          >
                            Introduce
                          </button>
                        ) : (
                          <button
                            type="button"
                            tabIndex={-1}
                            data-exchange-peer={peer.peerId}
                            onClick={(e) => {
                              e.currentTarget.blur();
                              void onExchangePeerContact(peer.peerId);
                            }}
                            className="px-2.5 py-1 rounded bg-[#569470] text-white text-xs font-semibold hover:bg-[#65a881] cursor-pointer whitespace-nowrap"
                          >
                            Exchange Handle
                          </button>
                        )}
                        <button
                          type="button"
                          tabIndex={-1}
                          onClick={(e) => {
                            e.currentTarget.blur();
                            void onDeclinePeer(peer.peerId);
                          }}
                          className="px-2.5 py-1 rounded border border-white/15 text-xs text-[#cfc9bc] hover:text-white cursor-pointer whitespace-nowrap"
                        >
                          Decline
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {activeTab === 'events' && (
          <>
            <div className="flex flex-col gap-2" data-testid="phone-invitations-list">
              <div className="text-[11px] uppercase tracking-[0.12em] text-[#a59f92]">
                Meetup Invitations
              </div>
              {invitations.map((inv) => {
                const expLabel = new Date(inv.expiresAtIso).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                });
                return (
                  <div
                    key={inv.invitationId}
                    data-invitation-id={inv.invitationId}
                    className="p-2.5 rounded border border-white/12 bg-white/[0.02] flex flex-col gap-1.5"
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-xs font-semibold text-[#f7f4ec]">{inv.title}</span>
                      <span className="text-[10px] font-mono-num uppercase text-[#d9a654]">
                        {inv.status}
                      </span>
                    </div>
                    <div className="text-[11px] text-[#aba598]">
                      From {inv.fromName} · {inv.venueLabel} · Expires {expLabel}
                    </div>
                    {inv.note && <div className="text-[11px] text-[#d5cfc3]">{inv.note}</div>}
                    {inv.status === 'pending' && (
                      <div className="flex items-center gap-1.5 pt-0.5">
                        <button
                          type="button"
                          tabIndex={-1}
                          data-accept-invite={inv.invitationId}
                          onClick={(e) => {
                            e.currentTarget.blur();
                            void onRespondInvitation(inv.invitationId, 'accepted');
                          }}
                          className="px-2.5 py-1 rounded bg-[#569470] text-white text-xs font-semibold hover:bg-[#65a881] cursor-pointer"
                        >
                          Accept
                        </button>
                        <button
                          type="button"
                          tabIndex={-1}
                          data-decline-invite={inv.invitationId}
                          onClick={(e) => {
                            e.currentTarget.blur();
                            void onRespondInvitation(inv.invitationId, 'declined');
                          }}
                          className="px-2.5 py-1 rounded border border-white/15 text-xs text-[#cfc9bc] hover:text-white cursor-pointer"
                        >
                          Decline
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <form
              onSubmit={handleSendInvite}
              className="p-3 rounded border border-white/10 bg-white/[0.02] flex flex-col gap-2"
            >
              <div className="text-[11px] uppercase tracking-[0.12em] text-[#a59f92]">
                Send Meetup Invitation
              </div>
              <select
                value={inviteContactId}
                onChange={(e) => setInviteContactId(e.target.value)}
                className="px-2.5 py-1.5 rounded bg-[#181d26] border border-white/15 text-xs text-[#f7f4ec]"
              >
                {activeContacts.map((c) => (
                  <option key={c.contactId} value={c.contactId}>
                    {c.displayName} ({c.handle})
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={inviteTitle}
                onChange={(e) => setInviteTitle(e.target.value)}
                placeholder="Meetup title (e.g. Evening Espresso)"
                required
                className="px-2.5 py-1.5 rounded bg-[#181d26] border border-white/15 text-xs text-[#f7f4ec]"
              />
              <input
                type="text"
                value={inviteVenue}
                onChange={(e) => setInviteVenue(e.target.value)}
                placeholder="Venue (e.g. District Plaza Board)"
                required
                className="px-2.5 py-1.5 rounded bg-[#181d26] border border-white/15 text-xs text-[#f7f4ec]"
              />
              <input
                type="text"
                value={inviteNote}
                onChange={(e) => setInviteNote(e.target.value)}
                placeholder="Optional note"
                className="px-2.5 py-1.5 rounded bg-[#181d26] border border-white/15 text-xs text-[#f7f4ec]"
              />
              <button
                type="submit"
                className="self-end px-3 py-1.5 rounded bg-[#d99b43] text-[#111317] text-xs font-semibold hover:bg-[#e5aa54] cursor-pointer"
              >
                Send Invite
              </button>
            </form>
          </>
        )}

        {activeTab === 'presence' && (
          <>
            <div className="p-3 rounded border border-white/10 bg-white/[0.02] flex flex-col gap-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] uppercase tracking-[0.12em] text-[#a59f92]">
                  Presence &amp; Visibility
                </span>
                <span className="text-[11px] font-mono-num text-[#e6b15c]">
                  {authorityMode === 'trc_authoritative'
                    ? 'TRC Realtime'
                    : 'Local Predictive Lobby'}
                </span>
              </div>

              <div className="grid grid-cols-4 gap-1.5">
                {(['available', 'busy', 'away', 'invisible'] as const).map((status) => (
                  <button
                    key={status}
                    type="button"
                    tabIndex={-1}
                    data-presence-status-btn={status}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      void onUpdatePresence({ status });
                    }}
                    className={`py-1.5 rounded text-xs capitalize cursor-pointer ${
                      presence.status === status
                        ? 'bg-[#d99b43] text-[#111317] font-semibold'
                        : 'border border-white/12 text-[#cfc9bc] hover:text-white'
                    }`}
                  >
                    {status}
                  </button>
                ))}
              </div>

              <label className="flex items-center justify-between gap-2 text-xs text-[#ebe7de] cursor-pointer pt-1">
                <span>Discoverable by nearby adults (18+)</span>
                <input
                  type="checkbox"
                  checked={presence.discoverable}
                  onChange={(e) =>
                    void onUpdatePresence({ discoverable: e.target.checked })
                  }
                  className="w-4 h-4 accent-[#d99b43]"
                />
              </label>

              <div className="grid grid-cols-2 gap-2 pt-1">
                <label className="flex flex-col gap-1 text-xs">
                  <span className="text-[#aba598]">Revocable Location Share</span>
                  <select
                    value={presence.locationSharing}
                    onChange={(e) =>
                      void onUpdatePresence({
                        locationSharing: e.target.value as LocationShareScope,
                        locationDurationMinutes: locationDuration,
                      })
                    }
                    data-testid="presence-location-select"
                    className="px-2 py-1.5 rounded bg-[#181d26] border border-white/15 text-xs text-[#f7f4ec]"
                  >
                    <option value="off">Off (Revoked)</option>
                    <option value="contacts_only">Contacts Only</option>
                    <option value="district_lobby">District Lobby</option>
                  </select>
                </label>

                <label className="flex flex-col gap-1 text-xs">
                  <span className="text-[#aba598]">Auto-Expiry Window</span>
                  <select
                    value={locationDuration}
                    onChange={(e) => {
                      const mins = Number(e.target.value);
                      setLocationDuration(mins);
                      if (presence.locationSharing !== 'off') {
                        void onUpdatePresence({
                          locationSharing: presence.locationSharing,
                          locationDurationMinutes: mins,
                        });
                      }
                    }}
                    className="px-2 py-1.5 rounded bg-[#181d26] border border-white/15 text-xs font-mono-num text-[#f7f4ec]"
                  >
                    <option value={15}>15 min</option>
                    <option value={30}>30 min</option>
                    <option value={60}>60 min</option>
                  </select>
                </label>
              </div>

              {presence.locationSharing !== 'off' && locationExpiryLabel && (
                <div className="flex items-center justify-between text-[11px] text-[#d9a654]">
                  <span>Sharing active until {locationExpiryLabel}</span>
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      void onUpdatePresence({ locationSharing: 'off' });
                    }}
                    className="underline hover:text-white cursor-pointer"
                  >
                    Revoke now
                  </button>
                </div>
              )}
            </div>

            {/* Active Lobby Node */}
            <div className="p-3 rounded border border-white/10 bg-white/[0.02] flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-[10px] uppercase tracking-[0.12em] text-[#a59f92]">
                    District Presence Node
                  </div>
                  <div className="text-xs font-semibold text-[#f7f4ec]">
                    {presence.activeLobbyNode}
                  </div>
                </div>
                <button
                  type="button"
                  tabIndex={-1}
                  data-testid="presence-checkin-btn"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    void onCheckinLobbyNode(presence.activeLobbyNode);
                  }}
                  className="px-2.5 py-1.5 rounded bg-[#d99b43] text-[#111317] text-xs font-semibold hover:bg-[#e5aa54] cursor-pointer whitespace-nowrap"
                >
                  Check In
                </button>
              </div>

              <div className="flex flex-col gap-1.5 pt-1">
                {cityLobbyPeers.map((lp) => (
                  <div
                    key={lp.peerId}
                    className="flex items-center justify-between text-xs px-2 py-1.5 rounded bg-black/25 border border-white/8"
                  >
                    <span className="text-[#ebe7de]">
                      {lp.displayName}{' '}
                      <span className="text-[#9e988c] font-mono-num text-[11px]">
                        {lp.handle}
                      </span>
                    </span>
                    <span className="text-[11px] font-mono-num text-[#7ec99b] capitalize">
                      {lp.status}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
