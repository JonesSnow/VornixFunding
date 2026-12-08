# Community referrals and announcements

## What is active

- An existing signed-in trader can copy a personal registration link from **Trader → Referrals**. The link attaches the referrer to a new account only after email OTP verification. No purchase is required. Existing users and self-registration do not count.
- Admin can enable or pause signup attribution, inspect counts, and configure the Telegram campaign in **Admin → Referrals**.
- Admin can draft, schedule, publish and unpublish public or trader-only notices in **Admin → Announcements**. Published notices show on the homepage and/or trader dashboard. Links must point to internal pages.
- The homepage opening screen runs once per browser tab for about 2.3 seconds. Reduced-motion visitors skip it.

## Telegram setup on the local Windows PC

1. The Telegram bot token is configured in the local ignored `.env.local` file. Never send it in chat or commit it.
2. The bot has been verified as an administrator of `VORNIX Traders Community` with invite permission. Its numeric group ID is `-1003509522788`. The member worker requests `chat_member` updates through Bot API long polling; do not set a webhook on the same bot.
3. The Neon development campaign is configured for 10 active verified joins and the published Beginner $5K programme. The admin can edit or pause it in **Admin → Referrals**; the API verifies the bot's membership and invite permission before enabling. Personal Telegram invite links are now available to verified customers.
4. Use `Start-VORNIX.cmd`. When the token exists, it opens a separate **Telegram community** log window as well as the website, MT5 monitor and live status windows. Keep it running while referrals are active.
5. Traders create a personal invite from **Trader → Referrals**. The worker counts unique Telegram user IDs only when the bot observes a real join via that invite and the user remains in the group. Leaving removes the active count and puts an ungranted reward on hold if the owner falls below its threshold. Rejoining through another trader's link does not transfer credit.

## Admin reward fulfillment

At each threshold (default: 10 active members), the Telegram worker records an `ELIGIBLE` reward. An administrator must review duplicate/fraud concerns, then choose **Grant 5K account** in **Admin → Referrals**. Granting rechecks the owner's verified customer status and the active join count against that reward's milestone. Rejected or held rewards cannot be granted. Restoring a review does not bypass the active membership check.

`POST /api/admin/referrals` accepts `{ "rewardId": "…", "action": "GRANT" }` for `ADMIN` and `SUPER_ADMIN` sessions. The actor, owner, programme and checkout reference come from the server; caller-supplied alternatives are not used. The existing `status: ELIGIBLE | REJECTED` review API remains available, with guarded writes that cannot overwrite a concurrent grant.

The referral fulfillment service atomically creates and links:

- A zero-cost `PAID` order using the unique `Order.checkoutKey` reference `referral_reward_<rewardId>`.
- A completed zero-cost `PROMO_CODE` payment, with `noTransferRequired: true`, source `TELEGRAM_REFERRAL`, reward ID, milestone and granting administrator. This is an administrator-approved complimentary entitlement; no reusable customer coupon is issued and no transfer is collected.
- A terms snapshot in `Payment.providerPayload.termsSnapshot`, including capture time, programme ID, category, size, currency, original fee, product terms, loss/target settings, reward share and stage rules. The normal product-management service prevents editing a programme with order history.
- The existing unique `ReferralReward.grantedOrderId`, `GRANTED` status, `grantedAt`, administrator audit record, customer/admin in-app notifications and queued email messages. Email uses the existing durable outbox and its delivery worker.

The transaction locks the reward row, uses serializable isolation and a conditional ungranted-state update, and retries serialization conflicts up to three times. Retrying an already granted reward validates and reuses its linked zero-cost order, without creating another order or repeating the grant notices. Missing or conflicting grant records fail closed for administrator review; an order with only a matching checkout key is never adopted. No schema change is required.

Account preparation uses the existing checkout eligibility helper and respects stock owed to older confirmed orders. After the grant commits, the order passes to the existing `fulfillPaidOrder` service. That service creates the pending evaluation and allocation, starts monitoring at assignment, and preserves the fresh post-assignment checks before activation and credential access. The referral service never manually assigns or activates an MT5 account.

If no matching verified stock is available, the granted zero-cost order remains `PAID` in **Admin → Payments**. The existing stock-verification and purchase-maintenance flow assigns the oldest matching confirmed order when stock becomes available. The admin referral queue shows the linked order and whether preparation is pending or an account has been assigned. **Retry fulfillment** reuses the same order; it does not create a replacement grant. `GRANTED` means the complimentary entitlement was recorded, not that trading access is active. The customer referral API returns only the customer's own linked order status and evaluation link; it does not expose payment payloads or MT5 credentials.

## Verification and operational status

Implementation checks use mocked database boundaries and an isolated browser API. They cover grant proof and terms, duplicate retries, membership/product/customer validation, reference conflicts, serialization conflicts, grant/review races, owner-scoped order visibility, and the admin grant/retry/error controls. Existing purchase and activation tests cover allocation, pending stock, monitoring startup and activation guards. No real customer grant, database write, migration, Telegram event or email delivery was performed for this change.

The bot identity, group, invite permission, and absence of a webhook were verified against Telegram on 27 November 2026. The campaign is enabled in Neon development and the Telegram worker is running. No real join event, earned reward, or customer account grant has been tested live. A controlled join is still required to verify the end-to-end referral path.

Changing the membership target after rewards have been earned can produce inconsistent milestones; keep the target fixed once the campaign begins. Telegram user IDs provide uniqueness within this bot's observed group, but do not prove that ten people are independent humans. Review reward eligibility before granting an account.
