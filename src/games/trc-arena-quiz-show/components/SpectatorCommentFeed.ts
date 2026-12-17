import { SpectatorActivityItem, SpectatorComment } from '../types/contracts';

export interface SpectatorCommentFeedProps {
  comments: SpectatorComment[];
  activityFeed: SpectatorActivityItem[];
}

/**
 * Spectator-Only Comment Stream & Activity Feed.
 * Private to the Spectator Broadcast — zero pathway to the Contestant Stage.
 */
export class SpectatorCommentFeed {
  public readonly el: HTMLElement;
  private tabCommentsBtn: HTMLButtonElement;
  private tabActivityBtn: HTMLButtonElement;
  private listEl: HTMLDivElement;
  private formEl: HTMLFormElement;
  private inputEl: HTMLInputElement;
  private activeTab: 'comments' | 'activity' = 'comments';
  private lastProps: SpectatorCommentFeedProps = { comments: [], activityFeed: [] };

  constructor(onPostComment: (text: string) => void) {
    this.el = document.createElement('section');
    this.el.className = 'epa-comment-feed';
    this.el.setAttribute('aria-label', 'Spectator Community Stream');
    this.el.innerHTML = `
      <div class="epa-panel-head">
        <div class="epa-feed-tabs" role="tablist">
          <button type="button" class="epa-feed-tab is-active" data-tab="comments" role="tab" aria-selected="true">SPECTATOR CHAT</button>
          <button type="button" class="epa-feed-tab" data-tab="activity" role="tab" aria-selected="false">ACTIVITY</button>
        </div>
        <span class="epa-feed-note">SPECTATOR ONLY</span>
      </div>
      <div class="epa-feed-list" role="log" aria-live="polite"></div>
      <form class="epa-feed-form">
        <input type="text" class="epa-feed-input" maxlength="120" placeholder="Cheer with spectators (never sent to contestants)..." aria-label="Spectator chat message" />
        <button type="submit" class="epa-feed-send">SEND</button>
      </form>
    `;

    this.tabCommentsBtn = this.el.querySelector('[data-tab="comments"]') as HTMLButtonElement;
    this.tabActivityBtn = this.el.querySelector('[data-tab="activity"]') as HTMLButtonElement;
    this.listEl = this.el.querySelector('.epa-feed-list') as HTMLDivElement;
    this.formEl = this.el.querySelector('.epa-feed-form') as HTMLFormElement;
    this.inputEl = this.el.querySelector('.epa-feed-input') as HTMLInputElement;

    this.tabCommentsBtn.addEventListener('click', () => {
      this.activeTab = 'comments';
      this.syncTabs();
      this.renderList();
    });
    this.tabActivityBtn.addEventListener('click', () => {
      this.activeTab = 'activity';
      this.syncTabs();
      this.renderList();
    });

    this.formEl.addEventListener('submit', (e) => {
      e.preventDefault();
      const text = this.inputEl.value.trim();
      if (!text) return;
      this.inputEl.value = '';
      onPostComment(text);
    });
  }

  private syncTabs(): void {
    const isComments = this.activeTab === 'comments';
    this.tabCommentsBtn.classList.toggle('is-active', isComments);
    this.tabCommentsBtn.setAttribute('aria-selected', String(isComments));
    this.tabActivityBtn.classList.toggle('is-active', !isComments);
    this.tabActivityBtn.setAttribute('aria-selected', String(!isComments));
  }

  public update(props: SpectatorCommentFeedProps): void {
    this.lastProps = props;
    this.renderList();
  }

  private renderList(): void {
    this.listEl.innerHTML = '';
    if (this.activeTab === 'comments') {
      this.lastProps.comments.forEach((c) => {
        const item = document.createElement('div');
        item.className = 'epa-comment-item';
        const head = document.createElement('div');
        head.className = 'epa-comment-item__head';

        const author = document.createElement('span');
        author.className = 'epa-comment-item__author';
        author.textContent = c.senderName;
        head.appendChild(author);

        if (c.senderBadge) {
          const badge = document.createElement('span');
          badge.className = 'epa-comment-item__badge';
          badge.textContent = c.senderBadge;
          head.appendChild(badge);
        }

        const time = document.createElement('span');
        time.className = 'epa-comment-item__time';
        time.textContent = c.timestamp;
        head.appendChild(time);

        const body = document.createElement('div');
        body.className = 'epa-comment-item__text';
        body.textContent = c.text;

        item.appendChild(head);
        item.appendChild(body);
        this.listEl.appendChild(item);
      });
    } else {
      this.lastProps.activityFeed.forEach((act) => {
        const item = document.createElement('div');
        item.className = `epa-activity-item kind-${act.kind.toLowerCase()}`;
        const tag = document.createElement('span');
        tag.className = 'epa-activity-item__tag';
        tag.textContent = act.kind;
        const txt = document.createElement('span');
        txt.className = 'epa-activity-item__text';
        txt.textContent = act.text;
        const time = document.createElement('span');
        time.className = 'epa-activity-item__time';
        time.textContent = act.timestamp;

        item.appendChild(tag);
        item.appendChild(txt);
        item.appendChild(time);
        this.listEl.appendChild(item);
      });
    }
    this.listEl.scrollTop = this.listEl.scrollHeight;
  }
}
