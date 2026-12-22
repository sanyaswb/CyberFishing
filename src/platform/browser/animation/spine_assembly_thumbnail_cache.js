import { SpineStaticQuadComposer } from "./spine_static_quad_composer.js";

const DEFAULT_THUMBNAIL_PX = 192;
const DEFAULT_MAX_SNAPSHOTS = 16;

// Shared snapshot cache for Spine item assemblies shown in inventory/equipment cards (spec 193 TK-430.1).
// Uses ONE reused offscreen 2D canvas to rasterize each unique (asset, activeSlots) combination once into a compact
// cached WebP DataURL, then assigns that URL to the card's existing <img> — zero per-card <canvas> nodes, zero
// per-frame work, zero extra WebGL contexts. Items without equipped attachments keep their static image untouched.
export class SpineAssemblyThumbnailCache {
  #spineLoader;
  #documentRef;
  #size;
  #maxEntries;
  #canvas = null;
  #bundles = new Map();
  #snapshots = new Map();
  #waiters = new Map();
  #disposed = false;

  constructor({ spineLoader, documentRef = null, size = DEFAULT_THUMBNAIL_PX, maxEntries = DEFAULT_MAX_SNAPSHOTS }) {
    if (typeof spineLoader?.load !== "function") {
      throw new TypeError("SpineAssemblyThumbnailCache requires spineLoader");
    }
    this.#spineLoader = spineLoader;
    this.#documentRef = documentRef;
    this.#size = Math.max(64, Math.round(Number(size) || DEFAULT_THUMBNAIL_PX));
    this.#maxEntries = Math.max(4, Math.round(Number(maxEntries) || DEFAULT_MAX_SNAPSHOTS));
  }

  // Returns { asset, slots } when an item has a Spine assembly and at least one attached Spine part, else null.
  static resolveForItem(item) {
    const descriptor = item?.skin?.assembly;
    const asset = descriptor?.animation?.asset;
    if (!asset || !Array.isArray(item?.attachments) || item.attachments.length === 0) return null;
    const slotId = descriptor.slotId || "";
    const suffixes = Array.isArray(descriptor.sideSuffixes) ? descriptor.sideSuffixes : [""];
    const slots = [];
    for (const attachment of item.attachments) {
      if (!attachment || attachment.empty === true) continue;
      if (slotId && attachment.kind !== slotId) continue;
      if (!attachment.spineAttachment) continue;
      const suffix = suffixes[attachment.slotIndex] ?? "";
      slots.push(`${attachment.spineAttachment}${suffix}`);
    }
    if (slots.length === 0) return null;
    return { asset, slots };
  }

  // Binds an existing card <img> to the cached assembled thumbnail (progressively -l -> -h). Returns true if handled.
  bind(image, item) {
    if (this.#disposed || !image) return false;
    const resolved = SpineAssemblyThumbnailCache.resolveForItem(item);
    if (!resolved) return false;
    const { asset, slots } = resolved;
    const cacheKey = `${asset}|${slots.join(",")}`;
    const cached = this.#snapshots.get(cacheKey);
    if (cached) {
      image.src = cached.url;
      if (cached.quality === "full") return true;
      this.#addWaiter(asset, { image, cacheKey, slots });
      return true;
    }
    const bundle = this.#ensureBundle(asset);
    if (bundle.atlas && bundle.skeleton && bundle.pages) {
      const snapshot = this.#renderSnapshot(cacheKey, bundle, slots);
      if (snapshot) image.src = snapshot.url;
      if (bundle.quality !== "full") this.#addWaiter(asset, { image, cacheKey, slots });
      return true;
    }
    this.#addWaiter(asset, { image, cacheKey, slots });
    return true;
  }

  dispose() {
    this.#disposed = true;
    this.#waiters.clear();
    this.#snapshots.clear();
    for (const bundle of this.#bundles.values()) {
      bundle.handle?.release?.();
    }
    this.#bundles.clear();
    this.#canvas = null;
  }

  #ensureBundle(asset) {
    let entry = this.#bundles.get(asset);
    if (entry) return entry;
    entry = { asset, skeleton: null, bounds: null, atlas: null, pages: null, quality: "none", handle: null };
    this.#bundles.set(asset, entry);
    const handle = this.#spineLoader.load({ asset }, { priority: "interactive", pages: "low" });
    entry.handle = handle;
    handle.result.then((outcome) => {
      if (this.#disposed || this.#bundles.get(asset) !== entry || outcome?.status !== "ready") return;
      entry.skeleton = outcome.bundle.skeleton;
      entry.bounds = SpineStaticQuadComposer.measureAllBounds(entry.skeleton);
      entry.atlas = outcome.bundle.atlas;
      entry.pages = outcome.bundle.pages;
      entry.quality = outcome.bundle.lowPages ? "low" : "full";
      this.#flushWaiters(entry, !outcome.bundle.lowPages);
      if (outcome.bundle.lowPages) {
        handle.upgrade().then((upgraded) => {
          if (this.#disposed || this.#bundles.get(asset) !== entry || upgraded?.status !== "ready") return;
          if (upgraded.atlas) entry.atlas = upgraded.atlas;
          entry.pages = upgraded.pages;
          entry.quality = "full";
          this.#invalidateLowSnapshots(asset);
          this.#flushWaiters(entry, true);
        });
      }
    });
    return entry;
  }

  #addWaiter(asset, waiter) {
    let list = this.#waiters.get(asset);
    if (!list) {
      list = [];
      this.#waiters.set(asset, list);
    }
    list.push(waiter);
  }

  #flushWaiters(bundle, clear) {
    const list = this.#waiters.get(bundle.asset);
    if (!list || list.length === 0) return;
    if (clear) this.#waiters.delete(bundle.asset);
    for (const waiter of list) {
      let snapshot = this.#snapshots.get(waiter.cacheKey);
      if (!snapshot || (bundle.quality === "full" && snapshot.quality !== "full")) {
        snapshot = this.#renderSnapshot(waiter.cacheKey, bundle, waiter.slots);
      }
      if (snapshot) waiter.image.src = snapshot.url;
    }
  }

  #invalidateLowSnapshots(asset) {
    const prefix = `${asset}|`;
    for (const [key, entry] of this.#snapshots) {
      if (key.startsWith(prefix) && entry.quality !== "full") this.#snapshots.delete(key);
    }
  }

  #renderSnapshot(cacheKey, bundle, slots) {
    const canvas = this.#scratchCanvas();
    const ctx = canvas?.getContext?.("2d");
    if (!ctx || !bundle.bounds) return null;
    const draws = SpineStaticQuadComposer.resolveDraws({
      skeleton: bundle.skeleton,
      atlas: bundle.atlas,
      extraVisibleSlots: slots,
    });
    const drawn = SpineStaticQuadComposer.drawToContext({
      ctx,
      width: canvas.width,
      height: canvas.height,
      bounds: bundle.bounds,
      draws,
      pages: bundle.pages,
    });
    if (!drawn || typeof canvas.toDataURL !== "function") return null;
    let url = "";
    try {
      url = canvas.toDataURL("image/webp", 0.85);
    } catch {
      url = "";
    }
    if (!url || !url.startsWith("data:image/")) {
      try {
        url = canvas.toDataURL("image/png");
      } catch {
        return null;
      }
    }
    if (!url) return null;
    if (this.#snapshots.size >= this.#maxEntries && !this.#snapshots.has(cacheKey)) {
      const oldest = this.#snapshots.keys().next().value;
      if (oldest !== undefined) this.#snapshots.delete(oldest);
    }
    const snapshot = Object.freeze({ url, quality: bundle.quality });
    this.#snapshots.set(cacheKey, snapshot);
    return snapshot;
  }

  #scratchCanvas() {
    if (this.#canvas) return this.#canvas;
    const doc = this.#documentRef;
    if (!doc?.createElement) return null;
    const canvas = doc.createElement("canvas");
    canvas.width = this.#size;
    canvas.height = this.#size;
    this.#canvas = canvas;
    return canvas;
  }
}
