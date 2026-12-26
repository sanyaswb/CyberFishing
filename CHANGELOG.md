# CyberFishing changelog

Latest 10 releases. Older entries: [CHANGELOG_ARCHIVE.md](<D:/dev/cyber fishing/CHANGELOG_ARCHIVE.md>).

## v0.52.128 - Review before push: wide-portrait left toolbar mirroring and editor rod-removal tab cleanup (TK-437.2, TK-435.1)

- Moved horizontal-row `.inventory-selector--slot-left` mirroring in `toolbar.css` into the base horizontal-row rules (with right-aligned depth-track reset inside portrait `≤820 px` compact), fixing wide portrait screens (`>820 px`) where `corner-left` geometry previously sat in the bottom-right corner and opened off-screen.
- Updated `InventoryAssemblyEditorRenderer.render()` to detach any active Spine preview and dispose `InventoryEditorTabsRenderer` immediately when switching to `rodRemovalStep` (and deduplicated `InventoryEditorTabsRenderer.render()` cleanup through `dispose()`, including empty-tab renders).

## v0.52.127 - Inventory selector: enlarge portrait sector artwork within petal borders (TK-438)

- Added per-layout `artSize` in `INVENTORY_SELECTOR_CONFIG`, `InventorySelectorGeometry`, and `InventorySelectorRenderer` instead of sizing every layout by `radius / 4`: portrait `half` petals grow from `0.40` to `0.68` (+70 %) and `arc` from `0.40` to `0.44` while keeping every corner strictly inside the 0.05 petal stroke; `corner`/`corner-left` remain `0.525`.

## v0.52.126 - Toolbar: horizontal row beside corner selector in landscape at any width (TK-437.1)

- Scoped the compact vertical-column toolbar grid in `toolbar.css` to `@container ui-surface (orientation: portrait)` + `@container game-toolbar (max-width: 820px)` so rotated phones under 845 logical px keep action buttons in one horizontal row beside the right-corner selector instead of stacking them on the left edge.
- Switched left-side horizontal mirroring (`.inventory-selector--slot-left`) to `@container ui-surface (orientation: landscape)` across all landscape widths and updated the DevTools `compactPlacement` description.

## v0.52.125 - Inventory selector: shift centred mobile selector to right/left corner in landscape (TK-437)

- Subscribed `composeInventorySelector` to `uiSurface` orientation changes so `compactPlacement: "center"` shifts from the bottom centre in portrait to the bottom-right corner (`corner` fan) in landscape, returning to centre in portrait; `compactPlacement: "left"` keeps the bottom-left corner (`corner-left` fan) in both compact (`≤820 px`) and wide (`>820 px`) landscape toolbars.
- Updated `InventorySelectorRenderer` wide geometry selection, `toolbar.css` (`@container game-toolbar (min-width: 821px)` left-side mirroring), `inventory-selector.css` (`.inventory-selector--corner-left .inventory-selector__stage` bottom-left anchor) and DevTools `compactPlacement` description.

## v0.52.124 - Inventory: exclude equipped live bait from backpack stack count (TK-436)

- Filtered the live bait currently equipped on the single hook (`liveBaitHook.preview().fishId`) out of backpack live-bait stacks in `InventoryViewModelFactory`, so equipping 1 from a stack of 4 updates the backpack stack to 3 (and hides a 1-fish stack until unequipped), matching regular baits without double-subtracting during a cast.

## v0.52.123 - Inventory editor: trigger clicks and long-presses across the entire tab surface (TK-435)

- Moved click and filled-socket long-press ownership in `InventoryEditorTabsRenderer` onto the whole `.inventory-editor-tabs__tab` element (with `progressHost` anchored on the inner card and `longPressController` injected via `InventoryUiBootstrap` → `composeItemEditorRenderer`), so clicking or holding anywhere on an expanded active or inactive tab triggers its action once.
- Added `cursor: pointer` and `.inventory-press--fired` brightness styling for `.inventory-editor-tabs__tab` in `assembly-editor.css`, plus tab-listener cleanup in `InventoryEditorTabsRenderer.dispose()`.

## v0.52.122 - Inventory editor: RMB cancel on selected card and LMB replace on highlighted filled socket (TK-434)

- Included `.inventory-list-item--selected` in `InventoryPickCancelController` so right-clicking (or holding 200 ms on touch) a selected item card in the right inventory list cancels the selection and clears highlighted target sockets.
- Updated `InventoryEditorTabsRenderer` so clicking a highlighted filled socket tab (`filled && highlighted`) dispatches `ASSEMBLY_SOCKET_ACTIVATE` to replace that socket with the selected item (unhighlighted filled tabs continue to only show parameters per spec 092).

## v0.52.121 - Release chunk budget: share rod SpineBundleLoader with item-editor (spec 193, TK-430.3)

- Reused `composeRodAnimation`'s `SpineBundleLoader` inside `InventoryUiBootstrap` and `item_editor_feature_composition` instead of importing `AssetLoadQueue`/`BrowserAssetTransport`/`SpineBundleLoader` in the lazy `item-editor` chunk: removes an extra esbuild split chunk so `index.html` stays within the 10-JS-file startup cap (spec 160) and shares one Spine load queue/transport across rod and gas mask.

## v0.52.120 - Review before push: prevent stale progressive upgrade on classic backpack button (TK-433.1)

- Fixed `InventoryUI.#buildShell()` leaving a `#showLowFirst` `load` listener on `#backpackShortcutImage` that still called `progressive.request` and overwrote `src` with the full 1024 px image even when `useLowShortcutIcons` was `true`.
- Guarded `InventorySelectorRenderer.showSectionArtwork()`'s initial backpack swap callback against a mid-load `useLowShortcutIcons` toggle.

## v0.52.119 - UI: compact --low.webp for auto-switch circles and DevTools toggle for toolbar/selector icons (TK-433)

- Switched header bait/chum circles in `UiAutoSwitchRenderer` to `{ preferLow: true }` (`--low.webp` without forcing full-resolution requests); confirmed `RadioHudIndicator` already uses vector SVG `ui.inventory.radio`.
- Added `CONFIG.ui.inventorySelector.useLowShortcutIcons` (default `true`, live DevTools switcher under `UI → Селектор інвентарю`), switching radial selector sectors (`InventorySelectorRenderer`) and classic toolbar backpack/keepnet buttons (`InventoryUI`, `KeepnetSectionView`) between `--low.webp` and full images in real time.
