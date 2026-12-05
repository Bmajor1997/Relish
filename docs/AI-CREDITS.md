# AI credits

"Create a recipe" (Explore → Create, or "Create a recipe" when a search finds nothing) writes a new meal or cocktail
with AI from the person's description. It uses **AI credits**. Nothing else does: photo scans keep their own allowance
(3 free, unlimited with Premium), diet versions and the other Premium tools are unchanged, and editing a recipe or
making a personal copy is free.

## How it works

- The server holds the balance (`server/credits.js`). The app only shows it (Settings → Plan & usage, and the create
  screen).
- Each account gets an allowance every calendar month (UTC). Unused credits don't roll over.
- Before any AI request the cost is **held**. It is **charged** when a checked recipe comes back and **refunded** when
  the request fails, can't be used, or the person cancels (the connection closes and the server stops).
- Each attempt carries a `request_key`. Sending it again returns the recipe already made and never charges twice; while
  it is still running, a second send gets `409 CREATE_IN_PROGRESS`. A held cost from a server that stopped mid-request
  stops counting after 5 minutes.
- Not enough credits: `402 NO_CREDITS`, before any AI request.

## Product decisions still needed

The amounts below are placeholders. Set the real ones with `MM_CREDIT_RULES_JSON` once decided:

| Setting | Placeholder | Question |
| --- | --- | --- |
| `free_monthly` | 0 | Do free accounts get any credits to try it? |
| `premium_monthly` | 20 | How many credits does Premium include each month? |
| `costs.meal` / `costs.cocktail` | 2 / 2 | What does each creation cost? |
| Refill | Calendar month (UTC) | Monthly from the 1st, or from each subscriber's billing date? |
| Top-ups | None | Can people buy more credits? |

```
MM_CREDIT_RULES_JSON={"free_monthly":0,"premium_monthly":20,"costs":{"meal":2,"cocktail":2}}
```
