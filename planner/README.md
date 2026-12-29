# Planmint

**Plan less. Do more.** Live at https://planmint.vercel.app

A planner for meetings, tasks, habits, goals and notes. Everything finished in a day adds a shape to the header.

No build step. Without an account, plans stay in the visitor's browser (`localStorage`). With one, they sync through a small API backed by Postgres.

- `logic.mjs`: dates, repeats, quick-add parsing, saved-data checks, calendar export. No DOM.
- `app.mjs`: views and interaction.
- `words.mjs`: the daily mantras and quotes, picked by date.
- `extension/`: the Chrome extension: this same planner on every new tab, a toolbar popup, right-click saving and background reminders. `planmint-new-tab.zip` is the packed copy, for download and for the Chrome Web Store; rebuild it with `python3 test/pack-extension.py`.
- `store/`: text and pictures for the Chrome Web Store listing. `privacy.html` is the privacy policy it links to.
- `home.mjs`: the start screen that a new tab opens on, with the daily landscape, one focus and shortcuts.
- `tour.mjs`: the first-time walkthrough. Its words are the lists at the top.
- `sounds.mjs`: the focus sounds, calculated rather than recorded.
- `bridge.mjs`: passes plans between the pages and the extension's background worker. Does nothing on the website.
- `account-ui.mjs`: sign-in screens and background sync.
- `server/account.mjs`, `api/[action].mjs`: accounts, sessions and sync. Tables are created on first use.
- `server/widget.mjs`, `api/widget/[key].mjs`: read-only JSON of one account's upcoming meetings and open tasks. Needs `WIDGET_KEY` (32 characters or more) and `WIDGET_USER_ID`; replace the key and redeploy to cut off an old address.
- `styles.css`, `index.html`, `icon.svg`, `fonts/` (Bricolage Grotesque, DM Sans, Space Mono; all SIL Open Font License).

Run it with `npm install`, then `node test/dev-server.mjs` (uses a throwaway in-memory Postgres). Test with `npm test`.

**Sync.** Each device remembers the last copy it agreed on with the server. A save only succeeds if nobody saved since; otherwise the device merges the newer copy with its own changes and tries again. Edits beat deletes. Sample plans and the reminder setting are never uploaded.

**Time.** A timed plan stores the zone it was made in, and every device shows it in its own zone and its own 12 or 24 hour format. Plans without a time stay on their day everywhere.

**Accounts.** Username and password, with a one-time recovery code instead of email reset. Passwords are hashed with scrypt; session tokens and recovery codes are stored only as hashes. Plans are readable by whoever runs the database.

**Database.** Set `DATABASE_URL` (Neon Postgres, from the Vercel project's Storage tab), then redeploy. Without it the sign-in button stays hidden.

It is hosted as its own Vercel project (still called `shapeday`, its first name; that address works too), separate from the apps at the root of this repository.
