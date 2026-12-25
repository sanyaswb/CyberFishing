import { SpineStaticQuadComposer } from "./spine_static_quad_composer.js";
import { SpineAssemblyBundleCache } from "./spine_assembly_bundle_cache.js";

const DEFAULT_THUMBNAIL_PX = 192;
const DEFAULT_MAX_SNAPSHOTS = 16;

// Shared snapshot cache for Spine item assemblies shown in inventory/equipment cards (spec 193 TK-430.1, TK-430.2).
// Uses ONE reused offscreen 2D canvas to rasterize each unique (asset, activeSlots) combination once into a compact
// cached WebP DataURL, then assigns that URL to the card's existing <img> — zero per-card <canvas> nodes, zero
// per-frame work, zero extra WebGL contexts. Items without equipped attachments keep their static image untouched.
export class SpineAssemblyThumbnailCache {
  #bundleCache;
  #ownsCache;
  #documentRef;
  #size;
  #maxEntries;
  #canvas = null;
  #snapshots = new Map();
  #waiters = new Map();
  #subscriptions = new Map();
  #disposed = false;

  constructor({
    bundleCache = null,
    spineLoader = null,
    documentRef = null,
    size = DEFAULT_THUMBNAIL_PX,
    maxEntries = DEFAULT_MAX_SNAPSHOTS,
  }) {
    if (bundleCache && typeof bundleCache.request === "function") {
      this.#bundleCache = bundleCache;
      this.#ownsCache = false;
    } else if (typeof spineLoader?.load === "function") {
      this.#bundleCache = new SpineAssemblyBundleCache({ spineLoader });
      this.#ownsCache = true;
    } else {
      throw new TypeError("SpineAssemblyThumbnailCache requires bundleCache or spineLoader");
    }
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
      this.#ensureSubscription(asset);
      return true;
    }
    const bundle = this.#bundleCache.get(asset);
    if (bundle) {
      const snapshot = this.#renderSnapshot(cacheKey, bundle, slots);
      if (snapshot) image.src = snapshot.url;
      if (bundle.quality !== "full" && bundle.upgrading) {
        this.#addWaiter(asset, { image, cacheKey, slots });
        this.#ensureSubscription(asset);
      }
      return true;
    }
    this.#addWaiter(asset, { image, cacheKey, slots });
    this.#ensureSubscription(asset);
    return true;
  }

  dispose() {
    this.#disposed = true;
    for (const unsubscribe of this.#subscriptions.values()) unsubscribe?.();
    this.#subscriptions.clear();
    this.#waiters.clear();
    this.#snapshots.clear();
    if (this.#ownsCache) this.#bundleCache.dispose();
    this.#canvas = null;
  }

  #ensureSubscription(asset) {
    if (this.#subscriptions.has(asset)) return;
    let active = true;
    const unsubscribe = this.#bundleCache.request(asset, (event) => {
      if (this.#disposed) return;
      if (event.status === "failed" || event.status === "upgrade-failed") {
        active = false;
        this.#subscriptions.delete(asset);
        this.#waiters.delete(asset);
        return;
      }
      if (event.status === "ready" && event.entry) {
        const done = !event.entry.upgrading;
        if (done) {
          active = false;
          this.#subscriptions.delete(asset);
        }
        this.#flushWaiters(event.entry, done);
        return;
      }
      if (event.status === "upgraded" && event.entry) {
        active = false;
        this.#subscriptions.delete(asset);
        this.#invalidateLowSnapshots(asset);
        this.#flushWaiters(event.entry, true);
      }
    });
    if (active) this.#subscriptions.set(asset, unsubscribe);
  }

  #addWaiter(asset, waiter) {
    if (waiter.image.isConnected === false) return;
    let list = this.#waiters.get(asset);
    if (!list) {
      list = [];
      this.#waiters.set(asset, list);
    } else if (list.length >= 16) {
      // Prune detached DOM nodes accumulated across rapid re-renders before -h arrives.
      const connected = list.filter((entry) => entry.image.isConnected !== false);
      list.length = 0;
      list.push(...connected);
    }
    list.push(waiter);
  }

  #flushWaiters(bundle, clear) {
    const list = this.#waiters.get(bundle.asset);
    if (!list || list.length === 0) return;
    if (clear) this.#waiters.delete(bundle.asset);
    for (const waiter of list) {
      if (waiter.image.isConnected === false) continue;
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
