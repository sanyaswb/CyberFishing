import { AssetLoadQueue } from "../../engine/assets/asset_load_queue.js";
import { BrowserAssetTransport } from "../../platform/browser/assets/browser_asset_transport.js";
import { SpineBundleLoader } from "../../platform/browser/animation/spine_bundle_loader.js";
import { SpineAssemblyPreviewRenderer } from "../../platform/browser/animation/spine_assembly_preview_renderer.js";
import { SpineAssemblyThumbnailCache } from "../../platform/browser/animation/spine_assembly_thumbnail_cache.js";
import { HorizontalScrollController } from "../../platform/browser/dom/horizontal_scroll_controller.js";
import { SwipePagerController } from "../../platform/browser/dom/swipe_pager_controller.js";
import { ScrollContainerAligner } from "../../platform/browser/dom/scroll_container_aligner.js";
import { InventoryLongPressController as LongPressController } from "../../platform/browser/dom/inventory_long_press_controller.js";
import { InventoryAssemblyEditorRenderer } from "../../game/presentation/inventory/inventory_assembly_editor_renderer.js";
import { InventoryEditorTabsRenderer } from "../../game/presentation/inventory/inventory_editor_tabs_renderer.js";
import { InventoryEditorTabsResolver } from "../../game/presentation/inventory/inventory_editor_tabs_resolver.js";
import { INVENTORY_EDITOR_TABS_LABELS } from "../../game/presentation/inventory/inventory_editor_tabs_labels.js";
import { INVENTORY_EDITOR_CONFIG } from "../../game/presentation/inventory/inventory_editor_config.js";
import { InventoryRodRemovalRenderer } from "../../game/presentation/inventory/inventory_rod_removal_renderer.js";

// Shared Spine loader/queue per editor instance so card thumbnails and assembly-root share one network/cache pipeline.
export function composeAssemblySpineLoader({ assets, windowRef }) {
  if (typeof assets?.spineOf !== "function" || typeof windowRef?.setTimeout !== "function") return null;
  const queue = new AssetLoadQueue({
    scheduler: {
      setTimeout: (callback, delayMs) => windowRef.setTimeout(callback, delayMs),
      clearTimeout: (id) => windowRef.clearTimeout(id),
    },
  });
  const spineLoader = new SpineBundleLoader({ queue, transport: new BrowserAssetTransport(), assets });
  return { spineLoader, dispose: () => queue.dispose() };
}

export function composeAssemblyThumbnailCache({ assets, documentRef, windowRef, sharedLoader = null }) {
  const owned = sharedLoader ? null : composeAssemblySpineLoader({ assets, windowRef });
  const loader = sharedLoader?.spineLoader ?? owned?.spineLoader;
  if (!loader) return null;
  const cache = new SpineAssemblyThumbnailCache({ spineLoader: loader, documentRef });
  return {
    bind: (image, item) => cache.bind(image, item),
    dispose: () => {
      cache.dispose();
      owned?.dispose();
    },
  };
}

function createAssemblyPreviewRenderer({ assets, windowRef, sharedLoader = null }) {
  const owned = sharedLoader ? null : composeAssemblySpineLoader({ assets, windowRef });
  const loader = sharedLoader?.spineLoader ?? owned?.spineLoader;
  if (!loader) return null;
  const preview = new SpineAssemblyPreviewRenderer({ spineLoader: loader, windowRef });
  return {
    supports: (item) => preview.supports(item),
    mount: (card, context) => preview.mount(card, context),
    detach: () => preview.detach(),
    dispose: () => {
      preview.dispose();
      owned?.dispose();
    },
  };
}

// Composition of the item assembly editor (spec 091, 094, 142, 193) as a feature loaded after ready (spec 157 R12, TK-184).
export function composeItemEditorRenderer({
  domFactory,
  itemRenderer,
  parametersRenderer,
  deviceControlsRenderer,
  uiSurface,
  swipeEnabled = null,
  assets = null,
  sharedLoader = null,
}) {
  return new InventoryAssemblyEditorRenderer({
    domFactory,
    scrollbarEnabled: INVENTORY_EDITOR_CONFIG.scrollbar.enabled,
    itemRenderer,
    parametersRenderer,
    deviceControlsRenderer,
    assemblyPreviewRenderer: createAssemblyPreviewRenderer({ assets, windowRef: domFactory?.view, sharedLoader }),
    rodRemovalRenderer: new InventoryRodRemovalRenderer({ domFactory }),
    tabsRenderer: new InventoryEditorTabsRenderer({
      domFactory,
      resolver: new InventoryEditorTabsResolver(),
      itemRenderer,
      parametersRenderer,
      swipeController: new SwipePagerController({
        isEnabled: swipeEnabled ?? ((node) => domFactory.view.getComputedStyle(node).getPropertyValue("--inventory-editor-swipe").trim() === "on"),
        positionProperty: null,
        draggingClassName: "inventory-editor-tabs__panel--dragging",
      }),
      rowScrollController: new HorizontalScrollController({ uiSurface }),
      labels: INVENTORY_EDITOR_TABS_LABELS,
      longPressDurationMs: LongPressController.EQUIPPED_DURATION_MS,
      scrollAligner: new ScrollContainerAligner({ windowRef: domFactory.view }),
    }),
  });
}
