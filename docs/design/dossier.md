# Dossier

Dossier uses Tiptap for rich-text editing and stores the document as JSON. The first version
supports writing, saving and reading documents. The references and previews below are planned.

A dossier is a document an analyst writes around Quarry data. It can start as a page of notes and
become a report someone else can check. A reader can inspect a company mentioned in a sentence,
follow the specific relationship behind a claim, explore the graph in a figure and open the
original filing that supports it.

A dossier is a [Library resource](../../libraries/shared/domain/Library/Resource.ts) with its own
RID, name, location and permissions. Anyone who can create resources in a folder can start a blank
dossier there. No investigation, subject or template is required. An investigation could later
collect several dossiers, and the same dossier could be relevant to several investigations.

## 1. Writing a dossier

An analyst opens a saved Constellation of company appointments. Two companies appear to have
shared a director. The analyst starts a dossier, mentions both companies, cites the appointments
and drops the graph and a filing into the document.

This example shows the author’s shortcuts and selections. Each completed selection inserts a
typed node in the document (§5).

```md
## Shared directorship

[[Meridian Holdings]] and [[Atlantic Trust]] both appointed [[Alex Morgan]].
The [[Meridian appointment]] ended in June 2024. The [[Atlantic appointment]]
began in September 2024. The records show no overlap.

![[Board appointments]]
Figure 1. The same director appears on both boards at different times.

![[Annual filing.pdf#page=3]]
```

The first three mentions show object icons and titles. Each appointment names one link instance.
The first embed shows the saved Constellation. The second opens the filing at the cited page.
The dates, conclusion and caption are the analyst’s words. Updating the source leaves that prose
intact, so the analyst can revisit the conclusion if the evidence changes.

## 2. Editor

### Navbar and ribbon

Follow the [Mediaset Viewer navbar](../../platform/frontend/src/apps/mediasets/components/MediasetNav.tsx).
The first row of [App.Nav](../../platform/frontend/src/AppKit/nav.tsx) shows the dossier’s Library
breadcrumb. The second row holds the File, Edit, Format and View dropdown menus. Save status,
Undo, Redo and the Edit and Read tabs stay at the right. The tabs change
the mode of the same editor so the document and its undo history stay in place.

The formatting ribbon floats below the navbar with an 8 px margin. It uses Quarry’s
[`Overlay.Panel`](../../platform/frontend/src/components/overlay/panel.tsx) so the document
scrolls behind a translucent, blurred surface. Keep three groups in a familiar left-to-right
order, with thin dividers and a label beneath each group.

| Group | Controls |
| --- | --- |
| Font | Family, size, clear formatting, bold, italic, underline, strikethrough, inline code, highlight and text color |
| Paragraph | Bullets, numbering, line spacing and alignment |
| Styles | A gallery of type samples for Normal, Headings 1–3, Quote and Code |

Highlight the current paragraph style. Applying a heading changes its place in the outline.
Increasing the font size alone leaves the outline unchanged. On narrower screens the ribbon
scrolls horizontally. View lets the writer hide the ribbon without leaving editing mode.

### Page and panels

Center the page on a neutral workspace. **View → Document outline** lists headings on the left and lets
the reader jump to a section. Reading mode hides editing controls and keeps the outline available.
Use Quarry’s [text roles](typography.md) for the interface. Document styles apply only to the page.

When references arrive, add a right panel with **Selection** and **Document** tabs. Selection
shows the source of a reference or display options for a figure. Document shows dossier details
and sources.

### Keyboard and drag and drop

Markdown shortcuts turn typed prefixes and delimiters into headings, lists, quotes, code and
emphasis. A shortcut and its ribbon button invoke the same editor command.

With references enabled, typing `[[` opens a picker for an inline mention. Typing `![[` opens it for an embed. The `/` menu
offers the same insertions by name. A pasted Quarry link or a drop from another app should resolve
to the same target as a picker selection. Show enough context to disambiguate identical names
before insertion. Let the author switch between a mention and a preview without picking again.

## 3. References and previews

| Target | What the reader sees | What identifies it |
| --- | --- | --- |
| Object instance | Inline type icon and title, with details on selection | [Ontology.Object.Reference](../../libraries/shared/domain/Ontology/Object.ts) with object type RID and primary key |
| Link instance | A relationship label with both endpoints and any supporting record available on inspection | The complete [Ontology.Wayfinder.Link](../../libraries/shared/domain/Ontology/Wayfinder.ts) |
| Constellation | Named link or interactive figure with a caption and an action to open the full graph | [Constellation.Rid](../../libraries/shared/domain/Constellation/Constellation.ts) |
| Mediaset item | File mention or image, PDF, audio or video preview | [Mediaset.Item.Rid](../../libraries/shared/domain/Mediaset/Item.ts) and an optional location within the item |

### Objects and links

Resolve mentions using the reader’s access. The [Wayfinder API](ontology-query.md)
can resolve titles and recheck saved links in batches. Load full object details on inspection.
A single drawn edge can group multiple links. Let the author choose the specific link and keep
its endpoints, link type, `via` and `fromVia` where present. Two appointments between the same
person and company may have different dates. A reference to one must never resolve to the other.
Mentioning two objects together creates no relationship in the ontology.

### Constellations

Show the saved placements and links. Fit the figure to its space and let
readers pan, zoom and inspect objects. Those interactions belong to the preview. They do not
rearrange the saved graph, run its searches or change another reader’s view. Keep captions and
figure annotations in the dossier. Opening the full graph takes the reader to Constellation.

### Media

Cite the exact item. [Replacing a file at the same path](mediasets.md) creates a new
item, so an earlier citation still points to the filing the author read. A PDF page, selected
region or time range locates the evidence within that item. An excerpt should open the original
at that location and retain its attribution.

## 4. Reading, sharing and publishing

Working documents follow the latest saved graph and current ontology data when reopened or
refreshed. A renamed object keeps its identity. If a link no longer resolves, preserve the
reference in the document and show that the reader cannot inspect it.

[Gatekeeper](gatekeeper.md) controls access to the dossier. Each referenced resource keeps its
own access rules. Sharing a dossier grants no access to its sources. Readers without access see
an unavailable reference. This applies to the JSON returned to clients and copied text too, since even an
object’s primary key can reveal sensitive information. Text an author explicitly writes or quotes
is part of the dossier and visible to its readers.

An analyst publishing a report needs a fixed account of what they reviewed. A saved revision of
the prose alone cannot reproduce a changing graph or object property. Publication should pin the
document and the material presented with it. Where a source cannot be reopened at a specific
version, decide how to preserve the reviewed representation and its permissions before promising
reproducible publication. An export must respect the exporting reader’s access.

## 5. Document format and ownership

Tiptap edits a ProseMirror document. Persist the result of `editor.getJSON()` as the dossier’s
`content` in PostgreSQL `jsonb`. Define the supported nodes, marks and attributes in
`@quarry/shared`. Markdown is an input convenience and an export format.

Custom nodes hold the identities in §3 and any presentation choices specific to that occurrence.
A React node view renders the referenced data. Names and paths help people find things. A rename,
move or duplicate title must never redirect a reference. A graph node’s temporary RID belongs
only to the open canvas.

Tiptap owns the current selection, undo history and formatting state. The ribbon reads that state
and issues editor commands. Toggling the ribbon and opening the outline are
local UI changes. DossierSDK coordinates loading and saving the document.

Follow the [Constellation resource](../../applications/constellation/microservice/src/) and
[app route](../../platform/frontend/src/apps/constellation/routes/$rid.tsx) patterns. Dossier owns
the document, editing commands, reference placement and captions. The owning SDKs supply target
selection and rendering. Reuse [Mediaset previews](../../platform/frontend/src/SDKs/MediasetsSDK/ui/MediaPreview.tsx)
and draw the read-only graph with the same node and edge components as the
[Constellation canvas](../../platform/frontend/src/SDKs/ConstellationSDK/ui/Canvas).
An inline preview is a read. Following it into the target app records the [open](audit.md).

## 6. Delivery

Start with a standalone Library document. A writer can create a blank document, format text,
save and reopen it. A reader can navigate the same document using its heading outline.

Next, add an Insert menu and the four reference types in §3. Use the shared-directorship
example to check the workflow from writing through review by a second reader.
Use two identically named objects and two links
between the same endpoints to check that copying, renaming and reopening preserve the intended
references. Check what a reader without source access can see.

Subsequent work includes property mentions, dataset and object set previews, links to other
dossiers and their headings, backlinks, and excerpts with precise source locations. A backlink
should only list dossiers the reader can open.

For collaboration, add simultaneous editing, presence, comments, authorship and revision history.
Quarry’s [realtime events](realtime.md) can notify clients of changes. Concurrent text editing also
needs a way to reconcile edits and persist the resulting document.

Introduce Design with document themes and Layout with page setup. For recurring reports, let
teams share templates containing headings, prompts and places to insert objects or figures.
For publication, add reviewed versions and exports to Markdown, standalone HTML, Word and PDF.
A figure in a static export should retain its caption and source attribution.
