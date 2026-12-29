# Chrome Web Store listing for Planmint

Copy each part into the matching box at https://chrome.google.com/webstore/devconsole

Upload first: `planmint-new-tab.zip`, still zipped. The name and short summary come from that file.

- **Name:** Planmint: tasks, reminders and new tab
- **Summary:** Save any page as a task, get reminded before meetings, and see your day on every new tab. Plan less. Do more.

---

## Tab: Store listing

### Description

Planmint is a planner that works wherever you are in Chrome. Save what you are reading as a task, get reminded before meetings, and start every new tab with a calm page and one clear focus.

A CALM NEW TAB
• The time, a greeting with your name, and one question: what is your main focus today?
• In the evening, choose tomorrow's focus and it is waiting for you in the morning
• A new landscape, mantra and quote each day, with a night sky after 7pm
• Or choose your favourite landscape and colour, and keep it
• Shortcuts to your favourite sites, and search with the search engine you already use
• One click to your full planner
• A friendly walkthrough the first time you open it, in very simple words. Skip it whenever you like

ON ANY PAGE
• Click the Planmint button to add a task, tick one off or join your next meeting
• Save the page you are on to today, with a link back to it
• Select text, right-click and add it. "Call with Dr Rao Friday 4pm" goes to Friday at 4pm

NEVER MISS A MEETING
• Reminders 10 minutes before, even when Planmint is closed
• Join a meeting, finish a task or ask for 5 more minutes, straight from the reminder
• The button shows how many tasks are left, then counts down to your next meeting

SEE IT YOUR WAY
• Day: your tasks and the next seven days of meetings
• Week: drag plans to a new time
• Month: the big picture
• Board: pending, ongoing and done, side by side

GET IT DONE
• A 25-minute focus timer for the task you are on
• Focus sounds that keep playing while you work in other tabs: rain, waves, a fireplace or soft noise
• Habits, weekly goals and a notes box for each day
• Every finished item adds a colourful shape to your page

USE IT ANYWHERE
Planmint works offline and without an account. Create a free account, with no email needed, and your plans sync to planmint.vercel.app and your other devices, shown in each device's own time zone.

PRIVATE
No ads and no tracking. Planmint sees a page only when you click its button or its right-click menu, and keeps only what you add. It cannot read your browsing history.

This extension changes your new tab page. Remove the extension at any time to get Chrome's page back.

### Other fields

- **Category:** Workflow & Planning (under Productivity)
- **Language:** English
- **Store icon:** `icon-128.png`
- **Screenshots, in order:** `screenshot-1.png` to `screenshot-5.png`
- **Small promo tile:** `promo-small-440x280.png`
- **Marquee promo tile:** `promo-marquee-1400x560.png`
- **Homepage URL:** https://planmint.vercel.app
- **Mature content:** No

---

## Tab: Privacy

### Single purpose

Planmint is a personal planner: it lets the user save, view and be reminded of their own tasks and meetings from the toolbar, the right-click menu and the new tab page.

### Permission justifications

- **activeTab:** Reads the title and address of the current page, only when the user clicks the Planmint button or its right-click menu, so the page can be saved as a task.
- **alarms:** Checks once a minute for a meeting or task that is about to start, and ends the focus timer on time.
- **contextMenus:** Adds the right-click items that save selected text, a link or a page as a task.
- **notifications:** Confirms when something is saved from a page, and shows a reminder if Planmint's own reminder window cannot open.
- **offscreen:** Opens a hidden page for a moment to sync the user's saved plans, which only a page can read, so reminders are right with no Planmint page open. The same page plays the user's chosen focus sound while the focus timer runs. Sounds are generated on the device.
- **search:** Sends what the user types in the new tab's search box to their own default search engine.
- **storage:** Keeps plans on the device so reminders and the toolbar count work with no page open.

### Host permission justification (planmint.vercel.app)

Used for the user's Planmint account. A small script on planmint.vercel.app itself tells the extension when plans have synced there, so reminders are up to date. The extension contacts planmint.vercel.app to sign the user in and to sync their planner between devices. No other site is accessed, and the planner works fully without signing in.

### Remote code

**No, I am not using remote code.** All scripts, styles and fonts are inside the package. Only the user's own planner data is exchanged with the server.

### Data usage

Tick these three:

- **Personally identifiable information** (the username, and the name used in the greeting)
- **Authentication information** (the password, sent only to sign in, and stored only as a hash)
- **Website content** (the title, address or text of a page, only when the user saves it as a task)

If the form offers a box for content the user writes, tick that too, because plans and notes are synced for people with an account. Leave the rest empty: Planmint does not collect health records, payments, location, web history or clicks.

Then tick all three statements: data is not sold, not used for unrelated purposes, and not used to judge creditworthiness.

### Privacy policy URL

https://planmint.vercel.app/privacy.html

---

## Tab: Distribution

- **Payments:** Free of charge
- **Visibility:** Public
- **Regions:** All regions

## Tab: Test instructions

No sign-in is needed. Install the extension and open a new tab: the start screen appears. Choose Open planner, at the top right, for the full planner. On any website, click the Planmint button and choose Add this page to today, or select text and use the right-click menu. For a reminder, click Test in the popup, or add a meeting that starts within 10 minutes. To test syncing, choose Sign in, then Create account, with any username and a password of at least 10 characters. No email is required. The same account works at https://planmint.vercel.app.
