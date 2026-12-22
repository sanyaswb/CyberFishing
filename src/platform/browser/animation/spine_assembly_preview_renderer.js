import { SpineStaticQuadComposer } from "./spine_static_quad_composer.js";

const DEFAULT_CANVAS_PX = 512;

// Progressive -l -> -h Canvas 2D renderer for Spine item assemblies in the inventory editor (spec 193 D1, D6).
// Draws only when mounted, when equipped attachments change, or when the high-res (-h) atlas arrives: 0 ms/frame at
// rest, zero extra WebGL contexts, zero rAF loops. Caches parsed bundles per asset id so tab switches and equips draw
// synchronously without re-fetching.
export class SpineAssemblyPreviewRenderer {
  #spineLoader;
  #windowRef;
  #cache = new Map();
  #activeMount = null;

  // spineLoader: SpineBundleLoader ({ load(descriptor, { priority, pages }) }); windowRef: Window (for devicePixelRatio).
  constructor({ spineLoader, windowRef = null }) {
    if (typeof spineLoader?.load !== "function") {
      throw new TypeError("SpineAssemblyPreviewRenderer requires spineLoader");
    }
    this.#spineLoader = spineLoader;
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
    const size = this.#canvasPixels();
    canvas.width = size;
    canvas.height = size;
    visual.appendChild(canvas);

    const extraVisibleSlots = SpineAssemblyPreviewRenderer.resolveActiveSlots(descriptor, sockets);
    const mountState = { asset, visual, canvas, extraVisibleSlots, cancelled: false };
    this.#activeMount = mountState;

    const entry = this.#ensureAsset(asset);
    if (entry.atlas && entry.skeleton && entry.pages) {
      this.#paint(mountState, entry);
    }
    return true;
  }

  detach() {
    if (this.#activeMount) {
      this.#activeMount.cancelled = true;
      this.#activeMount = null;
    }
  }

  dispose() {
    this.detach();
    for (const entry of this.#cache.values()) {
      entry.handle?.release?.();
    }
    this.#cache.clear();
  }

  #ensureAsset(asset) {
    let entry = this.#cache.get(asset);
    if (entry) return entry;
    entry = { asset, skeleton: null, bounds: null, atlas: null, pages: null, quality: "none", handle: null };
    this.#cache.set(asset, entry);
    const handle = this.#spineLoader.load({ asset }, { priority: "interactive", pages: "low" });
    entry.handle = handle;
    handle.result.then((outcome) => {
      if (this.#cache.get(asset) !== entry || outcome?.status !== "ready") return;
      entry.skeleton = outcome.bundle.skeleton;
      entry.bounds = SpineStaticQuadComposer.measureAllBounds(entry.skeleton);
      entry.atlas = outcome.bundle.atlas;
      entry.pages = outcome.bundle.pages;
      entry.quality = outcome.bundle.lowPages ? "low" : "full";
      this.#repaintIfActive(entry);
      if (outcome.bundle.lowPages) {
        handle.upgrade().then((upgraded) => {
          if (this.#cache.get(asset) !== entry || upgraded?.status !== "ready") return;
          if (upgraded.atlas) entry.atlas = upgraded.atlas;
          entry.pages = upgraded.pages;
          entry.quality = "full";
          this.#repaintIfActive(entry);
        });
      }
    });
    return entry;
  }

  #repaintIfActive(entry) {
    const current = this.#activeMount;
    if (!current || current.cancelled || current.asset !== entry.asset) return;
    this.#paint(current, entry);
  }

  #paint(mountState, entry) {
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

  #canvasPixels() {
    const dpr = Math.min(2, Math.max(1, Number(this.#windowRef?.devicePixelRatio) || 1));
    return Math.round(DEFAULT_CANVAS_PX * (dpr > 1 ? 1 : 0.75));
  }
}
