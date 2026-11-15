# Browser tricks (Claude in Chrome, the user's Brave)

- **Batch.** `browser_batch` for click → wait → screenshot/zoom sequences; coordinates in a batch refer to the screenshot taken before it.
- **Scale.** `screenshot` with `scale: 0.6` to look around cheaply; coordinates stay in the full frame (divide what you see by the scale). Viewport and sidebar state change when the user resizes or expands things — re-screenshot before clicking.
- **Radix menus open on pointer-down.** Clicking a `find` ref sometimes doesn't open a DropdownMenu (no pointer events); click its coordinates instead. Not an app bug.
- **Vite hot reload closes open dialogs.** Every edit to a file a dialog imports re-mounts it. Batch edits, then reopen the dialog once to verify. Also expect the page to reload after `styles.css` changes.
- **Reaching a wizard step** (object type): New → Object type → click the dataset field → double-click OSINT → double-click Clean → single-click a dataset (it selects and closes) → Next → Next. Single-click picks, double-click opens folders.
- **Pickers with search**: click the trigger, type, Enter — the keyboard path is faster and tests it too.
- **Hover states / tooltips**: `computer` `hover`, wait 1s, zoom. `LazyTooltip` only mounts on the first hover, so its tooltip may need a second.
- **JavaScript output** can be blocked when it contains cookie/query-like strings (long `className`s); return compact fields only.
- **Tab group can vanish** (the user closed it): `tabs_context_mcp` with `createIfEmpty: true`, navigate again. Don't reuse old tab IDs.
- **Requests**: `read_network_requests` starts tracking on first call — call it (with `clear: true`) before the action you want to observe.
- **Font comparison**: inject a fixed panel rendering the same UI text in several families (load extra ones from Google Fonts, which the app already uses), zoom, remove the panel.
- **Don't** press Create/Delete/Submit to test unless asked; cancel at the last step. Never `pointer={false}` to make a screenshot tidy.
