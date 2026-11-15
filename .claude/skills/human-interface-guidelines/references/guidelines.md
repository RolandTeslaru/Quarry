# Guidelines, condensed

The canonical, longer version is `docs/design/typography.md`. This file adds the component patterns and the reasons behind decisions, learned by comparing Quarry with Foundry screen by screen.

## Fonts

- **Geist Variable** (`--font-sans`): all interface text, API names included.
- **JetBrains Mono** (`font-mono`): only what's read character by character — code, file contents, dataset cell values, IDs shown as data. One size below the text around it. Never for API names, property names, type names, column headers.
- **Spaceman** (`font-title`): the "quarry" wordmark only.
- Foundry looks like Source Sans; it sets smaller at the same px, which is why Foundry's sizes run a step up. Geist is as legible; don't switch.
- Dead classes to avoid: `font-roboto-mono`, `font-inter` (never loaded).

## Text roles (`styles.css` `@utility type-*`)

| Role | Size / weight / colour | Where |
|---|---|---|
| `type-hero` | 48 / 600 / primary | App home title, once |
| `type-page-title` | 20 / 600 / primary | A page's main title in content |
| `type-section-title` | 16 / 600 / primary | Dialog title, card or panel title, wizard step title |
| `type-body` | 14 / 400 / primary | Values, table cells (`Table.Root`), rows, menu items |
| `type-label` | 14 / 400 / primary | `Form.Label` |
| `type-secondary` | 12 / 400 / secondary | Hints, descriptions, counts, timestamps, field errors (+ `text-destructive`) |
| `type-column-header` | 12 / 500 / secondary | `Table.Head`, group headings ("5 folders") |
| `type-eyebrow` | 12 / 600 / secondary, caps, tracked | Optional kind-of-thing label above a title |

Named `type-*`, not `text-*`: `cn` runs tailwind-merge, which reads an unknown `text-foo` as a colour and silently drops the real colour class. Shared components carry roles (Home, Dialog Title/Description, WizardTemplate, Form.Label/Description/Message, Table) — screens rarely pick one.

Apps with a navbar: the resource's name is `App.Nav.Title` (`<h1>`, 14/600) at the end of `ResourceBreadcrumbs`. Sidebar sections 11px caps.

## Colour

Blueprint's palette, one cool family. Light text: primary `#1C2127`, secondary `#5F6B7C`, disabled `#ABB3BF`. Tints: hover `#F6F7F9`, selected/highlighted `#EDEFF2`, dividers inside a list `border-secondary`, panel separators `#C5CBD3`. Dark theme already uses Blueprint dark grays. Card text is primary, not a grey of its own.

Object/action type icons: one accent per type gives the tile (`bg-{c}-500/15`) and glyph (`fill-{c}-600`) — `TypeIcon`, built on `App.Glyph`, always on its tile.

## Explaining things

| Kind | When |
|---|---|
| Step description | Always, one line under a wizard step's title: what the step decides, plain words |
| `?` tip | What a word means and why it matters, for newcomers: primary key, title, API name, backing dataset, mapping. Define first, then why, then an example |
| Hint under a field | Rare: an instruction everyone needs while filling it in, that the field can't show or enforce |

Never two saying the same thing. No hint for a format the error explains. Not every field gets a `?` — only words a newcomer can't guess. Foundry does the same: `?` beside Primary key, Title, Aliases, Value type; almost nothing under fields.

## Forms

- `useForm({ mode: 'onChange' })` in wizards: steps validate with `trigger()`, never a submit, so with the default `onSubmit` mode a fixed field stays red. Custom `setValue` paths (rename helpers) pass `shouldValidate: true`.
- Clearing a list on purpose: `form.setValue('list', [])` + `clearErrors`, not the field array's `replace` (it validates and flags the empty list before the user reaches it).
- Error messages say what to do: "Give it a name", "Add at least one property". An empty required format field says it's missing, not its format.
- No placeholders that look like real values ("Flight Alert"). Suggest real values instead: a name from the chosen dataset ("entities" → "Entity"), the plural and API name follow until typed over.
- Dependent controls disable until their source exists, with a placeholder saying what's missing.
- When a step has nothing to fill yet, Next checks only what's fillable (don't flag disabled fields).

## Errors and empty states

| Situation | Use |
|---|---|
| Input wrong | Field message, red, at the field (lists: under their buttons) |
| Request/server failure | `ErrorNotice` banner where it failed (dialog footer) |
| Empty region | `NonIdealState`: icon ~28px, one quiet line, solid buttons; no second title |
| Whole area failed to load | `NonIdealState` with the error and Retry |

A banner is never the first thing a step shows.

## Dialogs and wizards

- Template owns the only scroll area: full width, padding inside, scrollbar on the border, 16px edge fade (`[mask-image:linear-gradient(...)]`). Content never scrolls a box of its own.
- Wizard: sidebar title + icon of what it creates (`icon` prop, same as the New menu item); steps list; content starts with the step's title (`<h3>`, section title) and description, no rule under; one width (`w-[720px]`, sidebar `w-60`); ends with a Save location step; "pick one" is a `ChoiceList` (bordered, radio per row, white surface, light dividers).
- Dialog title `<h2>` (Radix), step title `<h3>` — don't skip levels.

## Lists, tables, pickers

- Tables: `whitespace-nowrap` where cells are short; body primary, headers 12 grey; digits `tabular-nums`; dates in `<time>` (`DateTime`). On app homes, the header row sticks under the toolbar (Home handles it).
- App homes scroll as one page; the toolbar sticks; the card is as tall as its content.
- Tabs in a bar sit on its bottom border: the underline replaces the border under the active tab, never floats above it (`Home.Toolbar` stretches its tab list to do this).
- Pickers for many items: Foundry-style popover — search, `X.Meta` list loaded a page at a time (`useInfiniteQuery`, `NextPage` sentinel), the active item in full beside it (fetched only for that one), arrow keys and Enter, pointer arrow kept. Wizards fetch only what's chosen (`query.objectType(rid)`), never the full list.
- PretzelGraph's Meta convention: `X.Meta.Schema = X.Schema.omit({ heavy fields })` (+ `.extend` for a count), `X.API.Meta.list` (`Query` with `offset`/`limit`, `nextOffset`), `Meta.getMany` by RIDs as a POST.
- Select items with an icon: the item text is a row (`select.tsx` does it once) — svgs are blocks otherwise and stack above the text.
- Property types: `PropertyTypeIcon` (boxed glyph, type name on hover) everywhere, never the word.

## Buttons and menus

- Default `solid` (depth) for real actions, incl. in empty states and under lists. `minimal` for row icons.
- Remove a row: `intent='danger'`, `variant='minimal'`, `icon='remove'` (circled minus). Delete a thing: danger + `trash`.
- One "New" dropdown with descriptions per item instead of a row of create buttons; action types use `take-action`.
- Popover/dropdown pointer arrow always on; clip an inner wrapper if needed, never `pointer={false}`.

## Components to reach for

| Need | Component | Where |
|---|---|---|
| Object/action/link type icon on its tile | `TypeIcon` | `platform/frontend/src/SDKs/OntologySDK/ui/TypeIcon.tsx` |
| A property's type | `PropertyTypeIcon` | `OntologySDK/ui/PropertyTypeIcon.tsx` |
| Pick one of a few options | `ChoiceList` | `OntologySDK/ui/ChoiceList.tsx` (move to standard-ui on a second user) |
| Pick one of many object types | `ObjectTypePicker` | `OntologySDK/ui/ObjectTypePicker/` |
| Load the next page on scroll | `NextPage` | `platform/frontend/src/components/NextPage.tsx` |
| A timestamp | `DateTime` | `platform/frontend/src/components/DateTime.tsx` |
| Path to a resource in an app's navbar | `ResourceBreadcrumbs` | `platform/frontend/src/components/ResourceBreadcrumbs.tsx` |
| "?" explaining a word | `HelpTip`, or `Form.Label help` | `libraries/standard-ui/src/foundations/helpTip.tsx`, `form.tsx` |
| Empty region / failed load | `NonIdealState` | standard-ui |
| System failure in a dialog | `ErrorNotice` | standard-ui |
| Multi-step create | `DialogSDK` `WizardTemplate` (`icon`, steps with title + description) | `libraries/standard-ui/src/SDKs/DialogSDK/ui/WizardTemplate.tsx` |
| App home (hero, toolbar, sticky table header) | AppKit `Home` | `platform/frontend/src/AppKit/home.tsx` |

## Semantic HTML (consistency and accessibility, not SEO — Quarry is behind a login)

`<h1>` once per page; `<h2>`/`<h3>` without skipping; dialog `Title`/`Description`; `<label>` via `Form.Label`; hints/errors linked via `Form.Description`/`Form.Message`; `<table>`/`<th>`; `<time dateTime>`; `<code>`/`<kbd>`; `<button>` acts, `<a>`/`Link` goes; landmarks `<nav>`/`<main>`. Tag = meaning, role class = look.
