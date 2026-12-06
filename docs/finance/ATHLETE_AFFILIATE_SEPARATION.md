# Athlete vs Affiliate separation

**Status:** Athlete is **not** implemented as a first-class product surface.  
**Do not** treat Affiliate hubs, partner profiles, or gifter pages as a substitute Athlete experience.

## Affiliate (existing)

- Dedicated `affiliate_communities` hubs with owners, moderators, members.
- Posts, Box Games (`host_page_type = affiliate`), gifts, Help programmes.
- Affiliate staff authorisation via `private.is_affiliate_staff`.

## Athlete (outstanding)

Future Athlete pages must be a **separate** identity and routing surface with:

- Dedicated profile page (not Affiliate hub reuse)
- Followers / subscriptions
- Posts and media
- Gifts and supporter recognition
- Birthday / Help campaigns
- Giveaways and Box Games under Athlete host context
- Comments and page-level controls appropriate to Athletes

Until Athlete schema, RPCs and UI exist, document Athlete work as incomplete rather than mapping it onto Affiliate permissions.
