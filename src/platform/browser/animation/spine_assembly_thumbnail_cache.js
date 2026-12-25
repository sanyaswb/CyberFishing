import { SpineStaticQuadComposer } from "./spine_static_quad_composer.js";
import { SpineAssemblyBundleCache } from "./spine_assembly_bundle_cache.js";

// Spec 193 / TK-431: thumbnail resolution follows the loaded atlas tier (-l: 360px fast preview -> -h: 512px crisp
// card art) and exports lossless PNG via canvas.toBlob + ObjectURL (revoked on replacement/eviction/dispose) so -h
// never suffers downscale blur or double lossy WebP compression.
const LOW_THUMBNAIL_PX = 360;
const FULL_THUMBNAIL_PX = 512;
const DEFAULT_MAX_SNAPSHOTS = 16;

// Shared snapshot cache for Spine item assemblies shown in inventory/equipment cards (spec 193 TK-430.1, TK-431).
// Uses ONE reused offscreen 2D canvas to rasterize each unique (asset, activeSlots) combination once, then assigns the
// cached URL to every matching card's existing <img> — zero per-card <canvas> nodes, zero per-frame work, zero WebGL.
export class SpineAssemblyThumbnailCache {
  #bundleCache;
  #ownsCache;
  #documentRef;
  #urlRef;
  #lowSize;
  #fullSize;
  #maxEntries;
  #canvas = null;
  #snapshots = new Map();
  #encoding = new Map();
  #waiters = new Map();
  #subscriptions = new Map();
  #disposed = false;

  constructor({
    bundleCache = null,
    spineLoader = null,
    documentRef = null,
    urlRef = null,
    lowSize = LOW_THUMBNAIL_PX,
    size = FULL_THUMBNAIL_PX,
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
    this.#urlRef = urlRef ?? globalThis.URL ?? null;
    this.#lowSize = Math.max(64, Math.round(Number(lowSize) || LOW_THUMBNAIL_PX));
    this.#fullSize = Math.max(this.#lowSize, Math.round(Number(size) || FULL_THUMBNAIL_PX));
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
      const bundle = this.#bundleCache.get(asset);
      if (bundle && bundle.quality === "full") {
        // -h bundle already landed while -h toBlob is encoding (or pending): attach directly to the -h encode.
        this.#deliverSnapshot(image, cacheKey, bundle, slots);
        return true;
      }
      this.#addWaiter(asset, { image, cacheKey, slots });
      this.#ensureSubscription(asset);
      return true;
    }
    const bundle = this.#bundleCache.get(asset);
    if (bundle) {
      this.#deliverSnapshot(image, cacheKey, bundle, slots);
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
    this.#encoding.clear();
    for (const snapshot of this.#snapshots.values()) this.#revoke(snapshot);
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
        const touchedKeys = this.#flushWaiters(event.entry, true);
        // Evict & revoke any remaining -l snapshots for this asset that had no active waiter to replace them.
        this.#evictUnwatchedLowSnapshots(asset, touchedKeys);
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
    const touchedKeys = new Set();
    if (!list || list.length === 0) return touchedKeys;
    if (clear) this.#waiters.delete(bundle.asset);
    for (const waiter of list) {
      if (waiter.image.isConnected === false) continue;
      touchedKeys.add(waiter.cacheKey);
      this.#deliverSnapshot(waiter.image, waiter.cacheKey, bundle, waiter.slots);
    }
    return touchedKeys;
  }

  #evictUnwatchedLowSnapshots(asset, touchedKeys) {
    const prefix = `${asset}|`;
    for (const [key, entry] of this.#snapshots) {
      if (key.startsWith(prefix) && entry.quality !== "full" && !touchedKeys.has(key)) {
        this.#snapshots.delete(key);
        this.#revoke(entry);
      }
    }
  }

  // Ensures a snapshot at `bundle.quality` exists for `cacheKey` and assigns it to `image` (sync on cache hit or
  // DataURL fallback, async off-main-thread via canvas.toBlob("image/png") + ObjectURL in browsers).
  #deliverSnapshot(image, cacheKey, bundle, slots) {
    const existing = this.#snapshots.get(cacheKey);
    if (existing && (existing.quality === "full" || existing.quality === bundle.quality)) {
      image.src = existing.url;
      return;
    }
    const encodeKey = `${cacheKey}@${bundle.quality}`;
    const inflight = this.#encoding.get(encodeKey);
    if (inflight) {
      inflight.add(image);
      return;
    }
    const targetPx = bundle.quality === "low" ? this.#lowSize : this.#fullSize;
    const canvas = this.#scratchCanvas(targetPx);
    const ctx = canvas?.getContext?.("2d");
    if (!ctx || !bundle.bounds) return;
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
    if (!drawn) return;

    const quality = bundle.quality;
    if (typeof canvas.toBlob === "function" && typeof this.#urlRef?.createObjectURL === "function") {
      const targets = new Set([image]);
      this.#encoding.set(encodeKey, targets);
      canvas.toBlob((blob) => {
        this.#encoding.delete(encodeKey);
        if (this.#disposed || !blob) return;
        // Discard a slower -l encode if -h already landed for the same key.
        const current = this.#snapshots.get(cacheKey);
        if (current && current.quality === "full" && quality !== "full") return;
        const url = this.#urlRef.createObjectURL(blob);
        const snapshot = Object.freeze({ url, quality, objectUrl: true });
        this.#storeSnapshot(cacheKey, snapshot, targets);
      }, "image/png");
      return;
    }

    if (typeof canvas.toDataURL !== "function") return;
    let url = "";
    try {
      url = canvas.toDataURL("image/png");
    } catch {
      return;
    }
    if (!url || !url.startsWith("data:image/")) return;
    const snapshot = Object.freeze({ url, quality, objectUrl: false });
    this.#storeSnapshot(cacheKey, snapshot, [image]);
  }

  #storeSnapshot(cacheKey, snapshot, targets) {
    const previous = this.#snapshots.get(cacheKey) ?? null;
    if (this.#snapshots.size >= this.#maxEntries && !previous) {
      const oldestKey = this.#snapshots.keys().next().value;
      if (oldestKey !== undefined) {
        const oldest = this.#snapshots.get(oldestKey);
        this.#snapshots.delete(oldestKey);
        this.#revoke(oldest);
      }
    }
    this.#snapshots.set(cacheKey, snapshot);
    for (const target of targets) {
      if (target && target.isConnected !== false) target.src = snapshot.url;
    }
    if (previous && previous.url !== snapshot.url) this.#revoke(previous);
  }

  #revoke(snapshot) {
    if (snapshot?.objectUrl && snapshot.url) {
      this.#urlRef?.revokeObjectURL?.(snapshot.url);
    }
  }

  #scratchCanvas(size) {
    if (!this.#canvas) {
      const doc = this.#documentRef;
      if (!doc?.createElement) return null;
      this.#canvas = doc.createElement("canvas");
    }
    if (this.#canvas.width !== size || this.#canvas.height !== size) {
      this.#canvas.width = size;
      this.#canvas.height = size;
    }
    return this.#canvas;
  }
}
