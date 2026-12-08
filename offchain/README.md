# Vellfire — $20 Single Leg Global Plan

Full-stack implementation of the compensation plan: compensation engine, member dashboard and admin console.

- **server/**: Node.js (22.13+) + Express, using Node's built-in SQLite, so there are no native dependencies. JWT auth.
- **client/**: React + Vite.

## Run it

```bash
npm run setup                     # install server + client deps
cp server/.env.example server/.env  # then edit secrets / deposit address

# development (two terminals)
npm run dev:server                # API on :4000
npm run dev:client                # UI on :5173 (proxies /api)

# production
npm run build && npm start        # server also serves client/dist on :4000
```

On first start the server creates the root/company ID (`ADMIN_USERNAME` / `ADMIN_PASSWORD`) at position 1 of the single leg and the matrix. New members register under a sponsor (`/register?ref=username`), or under the company ID if they give none.

```bash
npm test                 # engine tests
npm run simulate 5000    # 5,000 random joinings + money audit
```

Set `ALLOW_SIMULATION=true` to get an "Add demo members" button in Admin → Overview (password for demo users: `demo12345`).

## How $20 is split

All rules live in [server/src/config.js](server/src/config.js). The server refuses to start if the allocations do not add up to the joining amount.

| Income | Share | Amount | Implementation |
|---|---|---|---|
| Direct referral | 10% | $2 | To the sponsor. Unlimited directs. |
| Community single leg | 40% | $8 | 40 shares × $0.20, see below |
| Level income | 20% | $4 | Sponsor levels 1–10: 7/4/2/1/1/1/1/1/1/1 % |
| Matrix auto upgrade | 20% | $4 | Global 2-wide forced matrix, 12 levels |
| Royalty club | 10% | $2 | Weekly fund, 3 pools 40/30/30 |

Every joining runs in one database transaction. The admin dashboard shows a live audit: money in equals member balances plus system wallets.

## Rules the plan did not define (assumptions, all configurable)

1. **Community per-level amount.** The plan doesn't give per-level amounts. $8 is split into 20 upline + 20 downline shares of $0.20. When member *P* joins, each of P's uplines (levels 1–20) earns $0.20 from P. P in turn receives $0.20 from each upline's reserved share.
2. **Direct qualification applies to the single leg.** Members start with 10 up + 10 down levels open, get 15 + 15 at 5 directs, and 20 + 20 at 10 directs.
   - *Upline* income on locked levels is held and released when the member qualifies. A new member always starts with 0 directs, so without the hold this income could never be earned.
   - *Downline* income on locked levels lapses to the company wallet.
3. **Matrix.** Level N costs $4 × 2^(N-1) and is paid to the N-th upline in the matrix. The first 2 receipts at each level are held and pay automatically for the next upgrade. The rest are withdrawable. At level 12 every receipt is withdrawable.
4. **Royalty.** Pools are cumulative: a 10-direct member shares in all three. Each pool is split equally among its qualifiers. A pool with no qualifiers carries over to the next week. Distribution runs automatically every 7 days and can also be triggered from Admin → Royalty.
5. **Unclaimed income.** Missing uplines, inactive uplines and matrix payments above the root go to the company wallet.
6. **Withdrawals.** $10 minimum, 0% fee. Admin pays out manually and records the tx hash.

## USDT payments

- With `CHAIN_RPC_URL` and `DEPOSIT_ADDRESS` set, a submitted tx hash is verified on chain: a USDT Transfer to the deposit address, with enough confirmations and at least $20. A verified deposit activates the ID automatically.
- Without them, deposits wait for admin approval.
- Members can also activate themselves or others from their available balance.
- Payouts are not sent automatically. The server never holds a private key.

## Before going live

- Set a strong `JWT_SECRET` and `ADMIN_PASSWORD`.
- Keep `ALLOW_SIMULATION=false`.
- Run behind HTTPS.
- Get legal review: multi-level and matrix compensation schemes are restricted or banned in many jurisdictions, including under India's Prize Chits and Money Circulation Schemes (Banning) Act.
