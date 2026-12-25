# CyberFishing changelog

Latest 10 releases. Older entries: [CHANGELOG_ARCHIVE.md](<D:/dev/cyber fishing/CHANGELOG_ARCHIVE.md>).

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

## v0.52.115 - Review before push: live gas-filter remaining time and immediate break fade (spec 193, TK-429.1)

- Fixed `gas_filter` remaining seconds never updating in inventory/editor parameters or card charge bars: included `gas_filter` in `BatteryRuntimeDisplayStatsResolver`, `InventoryItemTreeViewFactory.#createDeviceCharge`, and `game_composition_root`'s `deviceChargeProvider`.
- Fixed `GasMaskProtection.update()` using a pre-wear `working` flag on the exact frame the mask cracks to 0 %: re-checks mask durability after `#wear()` and clears `activeFilterId` immediately when protection ends.

## v0.52.114 - Inventory cards: cached assembled gas mask snapshot with equipped filters (spec 193, TK-430.1)

- Added `SpineAssemblyThumbnailCache` (lazy-loaded with the item editor, sharing one `SpineBundleLoader` and a single 192×192 offscreen canvas): when a gas mask has equipped filters, its backpack, equipment-slot and editor-tab cards reuse one cached WebP DataURL snapshot (`-l` → `-h`) in their existing `<img>` with zero per-card canvases and zero per-frame work.

## v0.52.113 - Inventory editor: progressive Spine gas mask preview with equipped filters (spec 193 stage C, TK-430)

- Added a lightweight Canvas 2D Spine assembly preview (`SpineStaticQuadComposer`, `SpineAssemblyPreviewRenderer`) loaded lazily with the item editor: renders `gasmask--1.json` in `assembly-root` (`-l` atlas first, seamless upgrade to `-h`), toggling left (`slot 0`) and right (`slot 1`) filter attachments with zero per-frame work and no second WebGL context.

## v0.52.112 - Gas mask filters: 3 rarity tiers, differentiated stats and strongest-filter protection (spec 193 stage B, TK-429)

- Added the 3rd gas-mask filter (`gas_filter_titan`) and gave all three filters green/blue/purple rarity frames (`tier` 2/3/4 on `maxTier` 5), WebP icons, and differentiated stats: 3 min / −50 % rad (`gas_filter_coal`), 5 min / −70 % rad (`gas_filter_ash`), 8 min / −90 % rad (`gas_filter_titan`), with live remaining seconds and resistance stats in the editor and DEV grants/shop.
- Updated `GasMaskProtection` to drain the live filter with the fewest remaining seconds (instead of percent) while applying the strongest protection among all equipped live filters (G-159).

## v0.52.111 - Assets & Smart Loader: gas mask Spine (-l/-h), WebP filter icons, SVG empty slot (spec 193 stage A, TK-428)

- Converted the three gas-mask filter icons to WebP (~52–88 KB, masters archived in `asset-sources/`), extracted upright `gas-mask--1.webp` from `gasmask--1-h.atlas`, and switched the empty gas-mask equipment slot to the new `#gas-mask` sprite symbol (old `gas-mask.svg` archived).
- Added dual-atlas progressive Spine (`-l.atlas`/`-l.webp` first → `-h.atlas`/`-h.webp` upgrade) to `asset_registry_sync`, `assets-sync`, `SpineBundleLoader`, and the smart loader (`GameAssetPreloadFacade`, `asset_load_plan.js`).
