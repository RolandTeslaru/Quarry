# Proposal · Selecting in the Library Explorer

> Not built. Today [`LibraryExplorer`](../../platform/frontend/src/SDKs/LibrarySDK/ui/LibraryExplorer/index.ts) only
> browses, and the [library selector dialog](../../platform/frontend/src/SDKs/LibrarySDK/dialogs/library-selector-dialog.tsx)
> keeps its own ticks. Start after the object selector and the object filters are committed.

Selecting becomes part of the Explorer, so the Library app and the dialogs that pick resources share it. The Explorer
stays a set of blocks that each screen arranges. Each screen brings its own footer.

## 1. Where it's used

| Use | Selects several | A click on a file | Footer |
|---|---|---|---|
| Library app | yes | opens it | none; Move and Trash show with a selection |
| Select resources, such as a schedule's datasets | yes | selects it, or unselects it | Cancel, Select (3) |
| Select one resource, such as an object type's dataset | no | picks it and closes | Cancel |
| Select a location, or Move to | no | – | Cancel, Select “My project” |

Projects and folders always open on a click: they're the way to what's inside.

## 2. Props

```tsx
// Library app
<LibraryExplorer.Root cwd={cwd} setCwd={setCwd} onItemClick={open}>

// Select resources
<LibraryExplorer.Root cwd={cwd} setCwd={setCwd} accept='dataset' onItemClick={toggle}>

// Select a location
<LibraryExplorer.Root cwd={cwd} setCwd={setCwd} accept={['project', 'folder']} multiselect={false}>
```

- `accept`: what can be selected. Everything, unless said otherwise. A file that can't be is disabled.
- `multiselect`: on, unless turned off.
- `onItemClick`: what a plain click on a file does, as today.

`cwd` stays with the screen: in the URL for the app, in local state for a dialog.

## 3. Selecting

| Input | Does |
|---|---|
| ⌘-click (Ctrl-click on Windows) | adds an item, or takes it out |
| Shift-click | selects the range from the last one selected |
| Dragging from an empty spot | selects what the rectangle touches |
| Escape | clears the selection |

On a Mac, Ctrl-click is a right click and opens the menu, so it can't select.

- **Highlight, no checkmarks.** A selected item has the primary tint, a hovered one is grey. The two must be easy to tell
  apart, as nothing else marks a selection.
- **A plain click adds to the selection** in a dialog. Replacing it, as Finder does, would lose what was selected in other
  folders.
- **The selection survives opening another folder**, in the app too.

## 4. The Selected tab

All and Selected (3) belong to the Explorer. Selected lists every selected item, wherever it is, with its location. It has
its own search, and items can be taken out there.

- In the app, the tabs show from the first selected item, and go when there's none.
- In a dialog that selects several, they always show.

## 5. State

One `LibraryExplorerLocalSDK` for each `Root`, built as `ObjectSelectorLocalSDK` is and read through
`LibraryExplorerContext.useStore`. It takes over the two searches and the view options that `Root` holds today.

```ts
currentTab:   'all' | 'selected'
searchText:   string                          // the open folder's
treeText:     string
selectedText: string
selection:    Set<Library.Resource.Rid>
lastSelected: Library.Resource.Rid | null     // where a Shift-click's range starts

actions.view.setTab(tab)
actions.selection.toggle(rid)
actions.selection.select(rids)                // a range, a drag, Select all
actions.selection.clear()
```

Resources stay in `LibrarySDK`'s store.

## 6. Moving and trashing several

`LibrarySDK.actions.resource.move` and `trash` take one resource each. They need to take several, on the server too, so
that either all of them move or none do.

Selected items can be in folders that aren't on screen. Each action says how many it's about, and the confirmation lists
them. The selection clears once it's done.

## 7. Steps

1. Add the local SDK behind `Root`. Nothing looks different.
2. Move the selection and the tabs in from the dialog. Split the dialog into `dialogs/ResourceSelector/`, laid out as
   `dialogs/ObjectSelector/` is, and drop its checkmarks.
3. Select in the Library app with ⌘-click and Shift-click. Add Move and Trash for several.
4. Select by dragging.

## Open questions

- Whether dragging from an item should move it to a folder, as in Finder. The rectangle starts from an empty spot, which
  leaves room for it.
- Whether the trash, which keeps its own ticks, should use the same selection.
