# CyberFishing changelog

Latest 10 releases. Older entries: [CHANGELOG_ARCHIVE.md](<D:/dev/cyber fishing/CHANGELOG_ARCHIVE.md>).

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

## v0.52.118 - Inventory: use compact --low.webp for mini attachment badges (TK-432)

- Added `{ preferLow: true }` to `InventoryDomFactory.image()` so tiny attachment badges (`inventory-attachment-badge` in `inventory-attachments--bottom` and side slots, 26–36 CSS px) load existing `--low.webp` copies directly without triggering `progressive.request` for full 1024 px textures (falling back to full only on error).

## v0.52.117 - Spine gas mask: atlas-matched -l/-h canvas resolution and lossless PNG thumbnails (TK-431)

- Matched canvas resolution in `SpineAssemblyPreviewRenderer` (`360 px` on `-l` → `720 px` on `-h`, 1:1 with `gasmask--1-h.webp`) and `SpineAssemblyThumbnailCache` (`360 px` on `-l` → `512 px` on `-h`) to the active atlas tier instead of capping `-h` at `192 px` / `384–512 px`.
- Replaced lossy `toDataURL("image/webp", 0.85)` thumbnail encoding with lossless `canvas.toBlob("image/png")` + `URL.createObjectURL` (with `revokeObjectURL` on upgrade/eviction/`dispose`, in-flight deduplication and PNG DataURL fallback), eliminating double lossy compression while keeping 0 ms/frame at rest.

## v0.52.116 - Review before push: shared Spine assembly bundle cache, single editor mount and lifecycle cleanup (spec 193, TK-430.2)

- Extracted `SpineAssemblyBundleCache` (lazy with `item-editor`, 0 bytes at startup) shared between `SpineAssemblyPreviewRenderer` and `SpineAssemblyThumbnailCache`: one Spine load/parse/bounds pass serves both, failed loads are evicted for retry, waiter lists clear on load/upgrade failure, and disconnected `<img>` waiters are skipped.
- Eliminated duplicate root card/`<canvas>` creation and double Spine paint on every `InventoryAssemblyEditorRenderer.render()` (tabs already paint the active tab synchronously via `onTabSelect`); wired `InventoryItemCardRenderer.dispose()` into `InventoryUI.dispose()`, added failed dynamic-import recovery in `LazyAssemblyThumbnailBinder`, and fixed multi-page `--region` page tracking in `utils/convert-images.js`.
