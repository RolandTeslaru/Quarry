---
name: human-interface-guidelines
description: Quarry's human interface guidelines and the method for judging UI quality — use whenever building, changing or reviewing any Quarry UI (dialogs, wizards, forms, tables, menus, pickers, empty states, typography, colour), and whenever the user asks whether something "looks right", wants a UI polished, compared with Palantir Foundry, walked through as a newcomer, or close-up screenshots. Covers the rules (text roles, the two-colour palette, help text, errors and empty states, dialog scrolling, buttons) and the loop that finds problems: use the real app in the browser as a newcomer, take close-ups, measure, compare against Foundry's screenshots, fix, verify.
---

# Human interface guidelines

Quarry should read like Foundry: few sizes, two text colours, light cool tints, one way to do each thing. Not a replica — a consistent design language with nothing broken.

The rules live in three places; read the one you need before touching UI:

- `docs/design/typography.md` — the canonical guide: fonts, colours and tints, text roles (`type-*`), surfaces, help text, errors and empty states, dialog scrolling, which HTML element. Kept current; when a rule changes, change it there.
- `references/guidelines.md` (this skill) — the same rules condensed, plus the component patterns built so far (TypeIcon, PropertyTypeIcon, ChoiceList, ObjectTypePicker, NextPage, DateTime, HelpTip) and when to reach for each.
- `references/review-method.md` — how to find what's wrong: the newcomer walkthrough, close-ups, DOM measurement, Foundry comparison, comparison sheets.

Browser quirks that cost time are in `references/browser-tricks.md`. Scripts are in `scripts/`.

## The ten rules that catch most problems

1. **Pick a text role, never a size.** `type-hero`, `type-page-title`, `type-section-title`, `type-body`, `type-label`, `type-secondary`, `type-column-header`, `type-eyebrow`. Never combine a role with `text-xs`/`text-sm` on one element (the size class wins). A colour class may override a role's colour.
2. **Two text colours.** Content is `--foreground` (`#1C2127`), everywhere, inside cards too; what describes content is `--muted-foreground` (`#5F6B7C`). One grey, not shades of grey. Disabled `#ABB3BF`.
3. **Light cool tints only; two hovers.** Hover `--muted` `#F6F7F9`, selected `--accent` `#EDEFF2`. The active item of a menu, select or picker (Enter picks it) is `bg-highlight text-highlight-foreground`, primary-tinted; chosen is a tick, not a tint. Never Tailwind `neutral-*`/`stone-*` greys in light mode. Lists people pick from sit on `surface` (white), like inputs.
4. **Weight 400 for reading, 600 for titles,** 500 rarely (current item, option title, column header). Sentence case. Nothing under 11px. Tooltips at 500 (light on dark reads thin).
5. **Explain with the right tool.** Step description: what the step decides (one line). `?` tip (`Form.Label help`, `HelpTip`): what a word means, for newcomers. Hint (`Form.Description`): only an instruction everyone needs that the field can't enforce. Never two saying the same thing; no hint for a format the error explains.
6. **Errors where they belong.** Wrong input → red message at the field, after Next, never on arrival. System failure → `ErrorNotice` banner where the failure is (a dialog's footer). Empty region → `NonIdealState`: small icon, one quiet line, solid buttons, no second title. Control with nothing to choose → disabled, placeholder "Add a … first".
7. **Dialogs own one scroll area.** Everything but header/footer scrolls in the template's body, full width with padding inside, so the scrollbar lies on the border; 16px edge fade. Content never adds `overflow-y-auto`.
8. **Wizards:** dialog title with the icon of what it creates (the New menu's) in the sidebar; over the step's fields its title (section title, `<h3>`) and description, no rule under them; one size (720 wide); a final Save location step; one `ChoiceList` for "pick one".
9. **Buttons and intents.** Real actions are `solid` (the default, with depth). Remove a row: `intent='danger'` minimal circled minus. Delete something real: danger + trash. Popovers and menus always keep their pointer arrow.
10. **Load slim, show full on demand.** Lists and pickers load `X.Meta` a page at a time (`useInfiniteQuery` + `NextPage`); one item in full only when previewed or chosen.

## The loop

When asked to polish, review or "make it look right", don't reason from code alone — use the app:

1. **Walk it as a newcomer** in Brave (Claude in Chrome): open the flow, read every label and hint, press Next with nothing filled in, fix one field and see if its error clears, hover every `?`. Note where you'd stop and wonder. Don't press Create/Delete unless asked; cancel at the last step.
2. **Close-ups.** `computer` → `zoom` with `save_to_disk: true` on each region; copy the keepers to `~/Desktop/Quarry Gallery/Close-ups/` with numbered, descriptive names ("21 AFTER link wizard - names, api name.png").
3. **Measure, don't guess.** Run `scripts/type-scan.js` in the page for every distinct (font, size, weight, line height, colour) and where it's used. Check computed styles for a specific element.
4. **Compare with Foundry.** Screenshots are in `~/Desktop/Palantir Foundry Gallery/` (docs captures in its `(docs)` folders; the user's own captures). Measure them with `scripts/measure_text.py` (scale from a known Blueprint size: inputs are 30px tall; colours sampled from glyph pixels). Pull more from palantir.com docs pages when needed.
5. **Sheets.** `scripts/compare_sheets.py` builds side-by-side Foundry | Quarry before | Quarry after images into `~/Desktop/Quarry Gallery/Comparisons/` (or `Typography/`). Read them back to check the crops.
6. **Fix in the shared layer first** (standard-ui tokens and components, AppKit, DialogSDK templates), then the screen. Typecheck (`npx tsc --noEmit` in `platform/frontend`), re-verify in the browser, save after close-ups.
7. **Write the rule down** in `docs/design/typography.md` (and stage it) when the fix is a pattern, so the next screen gets it for free.

Report findings as specific, visible problems with the close-up that shows them and the Foundry equivalent, then the fix — not general advice.
