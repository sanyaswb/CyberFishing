import { SpineStaticQuadComposer } from "./spine_static_quad_composer.js";
import { SpineAssemblyBundleCache } from "./spine_assembly_bundle_cache.js";

// Spec 193 / TK-431: canvas resolution follows the loaded Spine atlas tier so first paint stays light (-l: 360px,
// ~1:1 with the 285x343 mask region in gasmask--1-l.webp) and the full upgrade renders crisp 1:1 (-h: 720px, ~564x681
// mask against 569x687 in gasmask--1-h.webp).
const LOW_CANVAS_PX = 360;
const FULL_CANVAS_PX = 720;

// Progressive -l -> -h Canvas 2D renderer for Spine item assemblies in the inventory editor (spec 193 D1, D6, TK-431).
// Draws only when mounted, when equipped attachments change, or when the high-res (-h) atlas arrives: 0 ms/frame at
// rest, zero extra WebGL contexts, zero rAF loops. Shares a SpineAssemblyBundleCache with card thumbnails when composed.
export class SpineAssemblyPreviewRenderer {
  #bundleCache;
  #ownsCache;
  #windowRef;
  #activeMount = null;

  // Accepts either a shared `bundleCache` (SpineAssemblyBundleCache) or a `spineLoader` (creates an owned cache).
  constructor({ bundleCache = null, spineLoader = null, windowRef = null }) {
    if (bundleCache && typeof bundleCache.request === "function") {
      this.#bundleCache = bundleCache;
      this.#ownsCache = false;
    } else if (typeof spineLoader?.load === "function") {
      this.#bundleCache = new SpineAssemblyBundleCache({ spineLoader });
      this.#ownsCache = true;
    } else {
      throw new TypeError("SpineAssemblyPreviewRenderer requires bundleCache or spineLoader");
    }
    this.#windowRef = windowRef;
  }

  supports(item) {
    return Boolean(item?.skin?.assembly?.animation?.asset);
  }

  // Resolves the list of Spine attachment slot names enabled by the currently equipped sockets.
  static resolveActiveSlots(descriptor, sockets = []) {
    const slotId = descriptor?.slotId || "";
    const suffixes = Array.isArray(descriptor?.sideSuffixes) ? descriptor.sideSuffixes : [""];
    const active = new Set();
    for (const socket of sockets) {
      if (!socket || (slotId && socket.slotId !== slotId)) continue;
      const base = socket.item?.spineAttachment;
      if (!base) continue;
      const suffix = suffixes[socket.slotIndex] ?? "";
      active.add(`${base}${suffix}`);
    }
    return active;
  }

  // Mounts a progressive 2D canvas preview inside an assembly-root item card's .inventory-item-card__visual box.
  mount(card, { rootItem, sockets = [] } = {}) {
    this.detach();
    const descriptor = rootItem?.skin?.assembly;
    const asset = descriptor?.animation?.asset;
    if (!card || !asset) return false;
    const visual = card.querySelector?.(".inventory-item-card__visual")
      ?? card.children?.find?.((child) => child.className?.includes("inventory-item-card__content"))
        ?.children?.find?.((child) => child.className?.includes("inventory-item-card__visual"));
    if (!visual) return false;
    const doc = card.ownerDocument ?? this.#windowRef?.document;
    if (!doc?.createElement) return false;

    const canvas = doc.createElement("canvas");
    canvas.className = "inventory-item-card__canvas";
    canvas.setAttribute("aria-hidden", "true");
    canvas.width = LOW_CANVAS_PX;
    canvas.height = LOW_CANVAS_PX;
    visual.appendChild(canvas);

    const extraVisibleSlots = SpineAssemblyPreviewRenderer.resolveActiveSlots(descriptor, sockets);
    const mountState = { asset, visual, canvas, extraVisibleSlots, cancelled: false, unsubscribe: null };
    this.#activeMount = mountState;

    const ready = this.#bundleCache.get(asset);
    if (ready) this.#paint(mountState, ready);
    mountState.unsubscribe = this.#bundleCache.request(asset, (event) => {
      if (mountState.cancelled || this.#activeMount !== mountState) return;
      if ((event.status === "ready" || event.status === "upgraded") && event.entry) {
        this.#paint(mountState, event.entry);
      }
    });
    return true;
  }

  detach() {
    if (this.#activeMount) {
      this.#activeMount.cancelled = true;
      this.#activeMount.unsubscribe?.();
      this.#activeMount = null;
    }
  }

  dispose() {
    this.detach();
    if (this.#ownsCache) this.#bundleCache.dispose();
  }

  #paint(mountState, entry) {
    const targetPx = entry.quality === "low" ? LOW_CANVAS_PX : FULL_CANVAS_PX;
    if (mountState.canvas.width !== targetPx || mountState.canvas.height !== targetPx) {
      mountState.canvas.width = targetPx;
      mountState.canvas.height = targetPx;
    }
    const ctx = mountState.canvas.getContext?.("2d");
    if (!ctx || !entry.bounds) return;
    const draws = SpineStaticQuadComposer.resolveDraws({
      skeleton: entry.skeleton,
      atlas: entry.atlas,
      extraVisibleSlots: mountState.extraVisibleSlots,
    });
    const drawn = SpineStaticQuadComposer.drawToContext({
      ctx,
      width: mountState.canvas.width,
      height: mountState.canvas.height,
      bounds: entry.bounds,
      draws,
      pages: entry.pages,
    });
    if (drawn) {
      mountState.visual.classList.add("inventory-item-card__visual--spine-ready");
      mountState.canvas.dataset.spineQuality = entry.quality;
    }
  }
}
