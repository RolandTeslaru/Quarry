# Typography — Fonts, Text Roles and When to Use Them

_Applied 2026-11-15 to the shared parts (tokens, roles, dialogs, forms, tables, sidebar, Library); §7 lists what changed and what's left. Measured against Foundry's own screenshots (`~/Desktop/Palantir Foundry Gallery`) and Quarry's computed styles; the close-ups and side-by-side sheets are in `~/Desktop/Quarry Gallery/Typography`._

Quarry's text should read like Foundry's: few sizes, two text colours, bold only for titles, so the eye finds the title, then the label, then the value. The fonts stay; the scale, the colours and the weights change.

---

## 1. Fonts

| Font | Token | When | Never |
|---|---|---|---|
| **Geist Variable** | `--font-sans` (the default) | All interface text: titles, labels, values, tables, menus, buttons, API names | — |
| **JetBrains Mono** | `--font-mono` / `font-mono` | Code and literal values a user reads character by character: code, file contents, cell values in a dataset preview, IDs shown as data, log lines | API names, property names, type names, column headers, anything a user reads as a word |
| **Spaceman** | `--font-title` / `font-title` | The "quarry" wordmark only | Anything else: one weight, wide, all-caps |

Mono sits one size below the text around it (12px in 14px text), since its letters run wider. `font-roboto-mono` is a dead class (no such font is loaded); use `font-mono`.

Foundry's lettering is Source Sans (by its letter shapes; Blueprint itself ships no font and falls back to the system stack). Source Sans sets smaller than Geist at the same pixel size, which is why Foundry's sizes run one step up. No reason to switch: Geist is as legible at 12–14px, `Il1 0O rn` included.

---

## 2. Colours

Two text colours and a disabled one, from one cool palette (Blueprint's, which the dark theme already uses):

| Role | Light | Dark | When |
|---|---|---|---|
| **Primary** | `#1C2127` | light gray 5 | Everything a user reads as content: titles, labels, values, table cells, list rows, menu items |
| **Secondary** | `#5F6B7C` | light gray 1 | Everything that describes content: hints, descriptions, table headers, counts, timestamps beside a title, the API name under a name, placeholders |
| **Disabled** | `#ABB3BF` | gray 1 | A control or step that can't be used now |
| **Accent** | the primary blue | — | Only the current place (the active tab, the current wizard step) and links |

Tints behind things — hover, selected, highlighted — come from the same palette, Blueprint's light grays (the dark theme already uses its dark grays):

| Token | Light | Use | Foundry, measured |
|---|---|---|---|
| `--muted` | `#F6F7F9` (light gray 5) | Hover | `#F7F8FA` |
| `--accent`, `--secondary` | `#EDEFF2` (light gray 4) | Selected row, highlighted menu or select item, the wizard's current step | `#F0F1F4` |
| `--separator` | `#C5CBD3` (gray 5) | Lines between panels | — |
| Light dividers inside a list | `border-secondary` | Between a choice list's rows | `#EFF0F2` |

A list or a control people pick from sits on `surface` (white), like an input, not on a dialog's translucent body.

**Two kinds of hover.** The *active item* of a menu, select, command bar or picker — the one Enter would pick, which follows the pointer — is `bg-highlight text-highlight-foreground`: the primary tinted 10% (20% dark), with its text, description and icon in the primary's darker shade (Blueprint's selected menu item). Everything else people hover — table and list rows, choice rows, sidebar items, buttons — is the grey `--muted`. What's chosen is a tick, never a tint, so blue always means "Enter picks this".

Rules:
- **Content is never grey.** A table's cells, a list's rows and an input's value are primary, inside a card too (`--card-foreground` is primary, not a grey of its own).
- **One grey.** Secondary text is one colour everywhere, not a lighter grey for "even less important": hierarchy beyond that comes from size and position.
- **Colour isn't the only signal.** The current step is blue *and* has a filled number; an error is red *and* has its message.

---

## 3. Text roles

Seven sizes, each with one job. Each is one class in standard-ui's `styles.css` (last column): size, line height, weight and colour together. `type-`, not `text-`: tailwind-merge would read `text-label` as a colour and drop the real one. A colour class on the same element wins over the role's colour (`type-secondary text-destructive`); a size class would win over its size too, so an element never has both a role and a size.

| Role | Size / weight / colour | Where | Class |
|---|---|---|---|
| **Hero** | 48 / 600 / primary | An app home's name in its banner. Once per screen | `type-hero` |
| **Page title** | 20 / 600 / primary | A resource page's name (a folder, a dataset, an object type); a wizard step's title | `type-page-title` |
| **Section title** | 16 / 600 / primary | A dialog's title; a card's or a panel's title; a section of a page | `type-section-title` |
| **Body** | 14 / 400 / primary | Values, table cells, list rows, menu items, input text, sentences | `type-body` |
| **Label** | 14 / 400 / primary | A form field's label, above its input | `type-label` |
| **Secondary** | 12 / 400 / secondary | A field's hint (between its label and input), an option's or item's description, counts, timestamps, the API name under a name | `type-secondary` |
| **Column header** | 12 / 500 / secondary | A table's column headers; a small group heading in a list ("5 folders") | `type-column-header` |

And two special cases:

| Role | Size / weight / colour | Where | Class |
|---|---|---|---|
| **Eyebrow** | 12 / 600 / secondary, capitals, tracked | Above a title, to say what kind of thing it is: "OBJECT TYPE" over a resource's name. Optional | `type-eyebrow` |
| **Sidebar section** | 11 / 600 / secondary on dark, capitals, tracked | The shell sidebar's group headings ("Workspace", "Projects") | `text-[11px] font-semibold tracking-wider uppercase` |

Nothing is smaller than 11px. Nothing between 14 and 20 except 16, nothing between 20 and 48.

---

## 4. Where each surface uses them

| Surface | Title | Below it | Content |
|---|---|---|---|
| **App home** | Hero with “Welcome to” (18px, secondary colour) 4px above it. The description uses `type-body` (14px on a 20px line, secondary colour) 12px below the title. | Toolbar: tabs as body (the active one accent) | Tables: column headers and body |
| **Resource page** (a folder, a dataset) | The app navbar's title (`App.Nav.Title`, the page's `<h1>`, 14 / 600) at the end of its breadcrumbs (`ResourceBreadcrumbs`) | — | Section titles over each block; groups ("5 folders") as column headers |
| **Dialog** | Section title (16) in the header | — | Body and labels |
| **Wizard** | The dialog's title (section title) in the sidebar, beside the icon of what it creates (the New menu's) | Over the step's fields: its title (section title, an `<h3>`) and what it decides (secondary), with no rule under them, so they read as the form's start | Labels with a "?" (`Form.Label help`) where a newcomer can't guess the word: primary key, title, API name, mapping |
| **Form field** | Label | Hint (secondary), between label and input | Input text as body |
| **Table** | Column headers | — | Body; a second fact in a cell (an API name) as secondary |
| **Menu / picker** | — | — | Item as body; its description as secondary, aligned under the item's text (not its icon) |
| **Preview panel** (the picker's right side) | Section title for the name, secondary for the API name | Description as secondary | Lists as body |
| **Shell sidebar** | Wordmark (Spaceman) | Sidebar sections | Items at 13 / 400 on dark; the current one at 500 |

One title per surface: a dialog has its header's title; a wizard step adds its step title; nothing else in them is semibold except option titles in a choice list (14 / 500).

---

## 5. Weight, case and numbers

- **Weight:** 400 for everything a user reads; 600 for titles; 500 only for a thing that must lift out of a list of its own kind (the current sidebar item, an option's title in a choice list, column headers). Never 500 for labels or body.
- **Case:** sentence case everywhere ("Object types", "Save location"), including headings and buttons. Capitals only for the eyebrow and the sidebar sections.
- **Numbers:** `tabular-nums` in table columns of numbers, counts and dates, so digits line up.
- **Truncation:** a name that can be long truncates with an ellipsis on one line (`truncate`); descriptions wrap.

---

## 5a. Explaining things: step descriptions, tips, hints

Three ways to explain, each for one kind of thing. Foundry's dialogs work the same way: a "?" beside Primary key, Title, Aliases, Value type; a sentence introducing the step; almost nothing under its fields.

| Kind | Shows | Use it for | Example |
|---|---|---|---|
| **Step description** | Always, one line under a wizard step's title (secondary) | What this step decides, in plain words | "The dataset it's built from: each row becomes one object." |
| **Tip** (`HelpTip`, `Form.Label help`) | A "?" beside the label; the text on hover or focus | What a word means and why it matters: knowledge a newcomer needs once, an expert never | Primary key, title, API name, backing dataset, mapping |
| **Hint** (`Form.Description`) | Always, between the label and the field (secondary) | An instruction everyone needs at the moment of filling it in, that the field can't show or enforce itself | "Separate several with commas" |

Rules:

- **Never two that say the same thing.** A field with a tip has no hint repeating it, and the reverse.
- **No hint for a format the error message explains.** An API name's shape (PascalCase, unique) is the error's job when it's wrong; most of the time it's filled in for you anyway.
- **A tip defines; it doesn't instruct.** Start with what the thing is ("The property whose value is different for every object…"), then why it matters; an example if the word is abstract.
- **Not every field gets one.** Name, description: no "?". Only words a newcomer can't guess.
- Tips are 12px at weight 500: light text on a dark ground reads thinner than dark on light.

### Errors, empty states and destructive controls

| Situation | Use | Where | Example |
|---|---|---|---|
| The user's input is wrong | A field message (`Form.Message`, secondary in red), the field outlined red | Under the field, or under the list's buttons for a list | "Give it a name", "Add at least one property" |
| Something failed that the user didn't get wrong: a request, a server refusal | A danger banner (`ErrorNotice`: `Callout intent='danger'`) | Where the failed thing is: a dialog's footer for its submit, in place of the content that didn't load | "Couldn't create object type: …" |
| A region has nothing in it yet | `NonIdealState`: a small icon, one quiet line, the actions that fill it as real buttons (`solid`, the default, with depth), the same as under the list once it has rows. No title of its own when the step or section above already says what goes here | In place of the region's content | "No properties yet" with Add property / Add all columns |
| A whole area couldn't load | `NonIdealState` with the error and a retry | In place of the area | — |
| A control that depends on content that isn't there | Disabled, its placeholder saying what's missing | In place | Primary key: "Add a property first" |
| Removing a row from a form | `intent='danger'`, `variant='minimal'`, the circled minus (`remove`) | Beside the row | A property row |
| Deleting something that exists | `intent='danger'`, a trash icon | Its menu or toolbar | Delete a resource |

A banner is never the first thing a step shows for something the user hasn't done yet: validation waits for Next, then speaks at the field. ### Scrolling in dialogs

- **One scroll area per dialog, and the template owns it.** Everything that isn't the dialog's header or footer is in it; in a wizard that's the whole step, its title included, with only the footer (Cancel, Back, Next) fixed.
- **Full width, padding inside.** The scroll area runs edge to edge and pads its content itself, so its scrollbar always lies along the dialog's border, never floating in the padding.
- **Content never scrolls a box of its own.** A step's list, table or form just grows; the dialog scrolls it. No `overflow-y-auto` inside a dialog's content, so no inner scrollbar with a gap beside it and no cut halfway down the step.
- **Soft edges.** Content passing under the dialog's top or the footer fades over 16px (a mask inside the padding, so nothing fades at rest) instead of being sliced.
- **Which dialogs scroll?** Any of them can, so every template has its scroll area whether or not today's content needs it: a step that fits doesn't show a scrollbar, one that grows gets it in the right place.

---

## 6. Which element

The element says **what the text is**; the role (§3) says **how it looks**. They're chosen separately: an `<h2>` isn't big by being an `<h2>` (a dialog's is 16px, a page section's 20px), and a 12px column header is still a `<th>`. Quarry is behind a login, so this isn't for search engines: screen readers move by headings and landmarks, tests find things by role ("the dialog titled…", "the button named Next"), and one element per kind of text is what lets one place style it.

| The text is… | Element | Notes |
|---|---|---|
| The page's main title | `<h1>`, once per page | An app home: the app's name (`Home.Title`). A resource page: the resource's name |
| A section of the page | `<h2>`; `<h3>` inside it | Never skip a level for looks (h2 → h4): use the right level, give it the role |
| A dialog's title | The dialog's `Title` (Radix: an `<h2>` the dialog is labelled by) | Every dialog has one, visually hidden if need be |
| A dialog's one line of explanation | The dialog's `Description` | Read out when it opens |
| A sentence or paragraph | `<p>` | Descriptions, empty states, help |
| Inline text with no meaning of its own | `<span>` | A name beside its icon, a badge |
| A form field's name | `<label>` tied to its input: `Form.Label` | Clicking it focuses the input |
| A field's hint | `Form.Description` (a `<p>` the input points to, `aria-describedby`) | Read out with the field |
| A field's error | `Form.Message` | Linked the same way |
| A list | `<ul>` / `<li>`, `<ol>` when order matters; `role='listbox'` / `option` when it's for choosing | The sidebar's items, a picker's results |
| Pairs: "Status — Active" | `<dl>` / `<dt>` / `<dd>` | An overview's facts |
| Rows and columns | `<table>`, headers in `<th>` | Never a grid of divs |
| A date or time | `<time dateTime="…">` | Machine-readable; the exact time on hover |
| Code, a value read character by character | `<code>`; a block in `<pre><code>` | With `--font-mono` |
| A keyboard shortcut | `<kbd>` | ⌘K |
| Something that acts | `<button>` | Opens, submits, toggles |
| Something that goes somewhere | `<a>` (a router `Link`) | Navigates; opens in a new tab |
| The page's regions | `<nav>` (the sidebar), `<main>` (the content), `<header>`, `<section>` with a heading | Landmarks to jump between |
| Emphasis | `<strong>`, `<em>` | For meaning; for looks, a class |

### How the styles get applied

- **Not on bare elements.** No global `h2 { … }`: Tailwind's preflight resets headings to plain text on purpose, and the same element looks different in different places.
- **Roles as utilities.** Each role in §3 is one `@utility` in standard-ui's `styles.css`, beside `surface`: `type-hero`, `type-page-title`, `type-section-title`, `type-body`, `type-label`, `type-secondary`, `type-column-header`, `type-eyebrow`. Size, line height, weight and colour in one class, so an element takes a role, never a size: `<h2 className='type-section-title'>`.
- **Shared components carry both.** Most screens never choose either: the parts they're built from render the element and the role together — `Home.Title` an `<h1>` as the hero, a dialog's `Title` an `<h2>` as a section title,  `Form.Label` a `<label>` as a label, `Form.Description` a `<p>` as secondary, `Table.Head` a `<th>` as a column header. Fix the role there and every app follows.
- **Legacy.** standard-ui's `Text` predates this; it's rebuilt on the roles (`type-body`, `type-secondary`).

---

## 7. What changed, what's left

Done (2026-11-15):

| Where | Before | Now |
|---|---|---|
| Light theme text colours | Four families: brown `#2c1810`, stone-600 in cards, neutral-700, neutral-500 | `--foreground` `#1C2127`; card, popover, secondary and accent text all `--foreground`; `--muted-foreground` `#5F6B7C`; `--disabled-foreground` `#ABB3BF` (`text-disabled-foreground`) |
| Table cells / headers | Stone-600 / 14 medium grey | `Table.Root` `type-body tabular-nums` / `Table.Head` `type-column-header` |
| Dialog title and description | 14 or 16 medium / 14 grey | `Dialog.Title` `type-section-title`, `Dialog.Description` `type-secondary` (every dialog, alerts too) |
| Wizard step header | An `<h4>` at 14 / 600, a rule under it | The step's title as an `<h3>` (section title) and its description (secondary), no rule; the sidebar's title has the icon of what it creates (`icon` on `WizardTemplate`) |
| Form labels / hints / errors | 12 medium grey / 14 grey / 11px `font-roboto-mono` | `Form.Label` `type-label`, `Form.Description` `type-secondary`, `Form.Message` `type-secondary text-destructive` |
| App home | Ad-hoc classes | `Home.Title` `type-hero`, `Home.Section` titles `type-section-title` |
| Sidebar sections | 10px | 11px |
| Select items with an icon | The icon above the text in the trigger (svgs are blocks) | Every item a row (`select.tsx`), the Theme select included |
| Library folder page | No `<h1>`; groups as `<h3>` | `ResourceBreadcrumbs` with a Library root: the folder is the `<h1>`; groups `<h2>` `type-column-header` |
| Picker preview | An `<h3>` with no `<h2>` | The type's name as the `<h2>` |
| Dates in tables | Plain text | `DateTime`: a `<time dateTime>` |
| Help | None | `HelpTip` (a "?" with a tooltip) and `Form.Label`'s `help` |
| `font-roboto-mono`, `font-inter`, `<code>` | Dead classes; `<code>` in Menlo | Removed; `<code>` in `--font-mono` |

Left:

- Screens outside the shared parts still pick sizes by hand (`text-xs text-muted-foreground` and friends); each moves to a role when it's next touched.
- Body smoothing (`-webkit-font-smoothing: antialiased`): undecided.
- Dark theme: unchanged apart from the disabled token; it was already on Blueprint's palette.

### Foundry, measured

From its screenshots (sizes from cap heights, ±1px; colours sampled from the glyphs): dialog title 16 semibold `#1C2127`; eyebrow "STEP 2" 12–13 semibold `#5F6B7C`; step title 20 bold; field labels and input text 14 regular `#1C2127`; wizard steps 14 regular, current `#2D72D2`, later `#9CA3AE` on `#F6F7F9`; table headers 12 `#5F6B7C` on `#F6F7F9`; table body 14 regular `#1C2127`.
