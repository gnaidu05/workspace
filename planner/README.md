# Shapeday

A planner for meetings, tasks, habits, goals and notes. Everything finished in a day adds a shape to the header.

Static files, no build step and no dependencies. Plans are saved in the visitor's browser (`localStorage`), so they do not sync between devices; the menu exports and imports a backup.

- `logic.mjs`: dates, repeats, quick-add parsing, saved-data checks, calendar export. No DOM.
- `app.mjs`: views and interaction.
- `styles.css`, `index.html`, `icon.svg`, `fonts/` (Bricolage Grotesque, DM Sans, Space Mono; all SIL Open Font License).

Run it with any static server, for example `python3 -m http.server` in this folder. Test the rules with `node --test`.

It is hosted as its own Vercel project, separate from the apps at the root of this repository.
