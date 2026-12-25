import { SpineStaticQuadComposer } from "./spine_static_quad_composer.js";

// Shared progressive (-l -> -h) Spine bundle cache for static 2D item assemblies (spec 193, TK-430.2).
// Deduplicates network/decode/atlas-parse/bounds work between SpineAssemblyPreviewRenderer and
// SpineAssemblyThumbnailCache, evicts failed loads so later opens retry cleanly, and notifies listeners on failure or
// upgrade failure so waiters never leak DOM references.
export class SpineAssemblyBundleCache {
  #spineLoader;
  #entries = new Map();
  #listeners = new Map();
  #disposed = false;

  constructor({ spineLoader }) {
    if (typeof spineLoader?.load !== "function") {
      throw new TypeError("SpineAssemblyBundleCache requires spineLoader");
    }
    this.#spineLoader = spineLoader;
  }

  // Returns the ready entry for `asset` if already loaded, or null.
  get(asset) {
    const entry = this.#entries.get(asset);
    return entry && entry.atlas && entry.skeleton && entry.pages ? entry : null;
  }

  // Ensures `asset` is loading (or already loaded). Subscribes `listener(event)` while loading or upgrading to -h,
  // returning an unsubscribe function. Events: { status: "ready" | "upgraded" | "failed" | "upgrade-failed", asset, entry }.
  request(asset, listener = null) {
    if (this.#disposed || !asset) return () => {};
    let entry = this.#entries.get(asset);
    if (!entry) entry = this.#startLoad(asset);
    const shouldListen = typeof listener === "function" && (!entry.ready || entry.upgrading);
    if (!shouldListen) return () => {};
    let set = this.#listeners.get(asset);
    if (!set) {
      set = new Set();
      this.#listeners.set(asset, set);
    }
    set.add(listener);
    return () => {
      const current = this.#listeners.get(asset);
      if (!current) return;
      current.delete(listener);
      if (current.size === 0) this.#listeners.delete(asset);
    };
  }

  dispose() {
    this.#disposed = true;
    this.#listeners.clear();
    for (const entry of this.#entries.values()) {
      entry.handle?.release?.();
    }
    this.#entries.clear();
  }

  #startLoad(asset) {
    const entry = {
      asset,
      skeleton: null,
      bounds: null,
      atlas: null,
      pages: null,
      quality: "none",
      ready: false,
      upgrading: false,
      handle: null,
    };
    this.#entries.set(asset, entry);
    const handle = this.#spineLoader.load({ asset }, { priority: "interactive", pages: "low" });
    entry.handle = handle;
    handle.result.then((outcome) => {
      if (this.#disposed || this.#entries.get(asset) !== entry) return;
      if (outcome?.status !== "ready") {
        // Evict failed entry so a later open/bind retries cleanly instead of staying permanently blank.
        this.#entries.delete(asset);
        handle.release?.();
        this.#emit(asset, { status: "failed", asset, entry: null }, true);
        return;
      }
      entry.skeleton = outcome.bundle.skeleton;
      entry.bounds = SpineStaticQuadComposer.measureAllBounds(entry.skeleton);
      entry.atlas = outcome.bundle.atlas;
      entry.pages = outcome.bundle.pages;
      entry.quality = outcome.bundle.lowPages ? "low" : "full";
      entry.ready = true;
      entry.upgrading = Boolean(outcome.bundle.lowPages);
      this.#emit(asset, { status: "ready", asset, entry }, !entry.upgrading);
      if (entry.upgrading) {
        handle.upgrade().then((upgraded) => {
          if (this.#disposed || this.#entries.get(asset) !== entry) return;
          entry.upgrading = false;
          if (upgraded?.status !== "ready") {
            this.#emit(asset, { status: "upgrade-failed", asset, entry }, true);
            return;
          }
          if (upgraded.atlas) entry.atlas = upgraded.atlas;
          entry.pages = upgraded.pages;
          entry.quality = "full";
          this.#emit(asset, { status: "upgraded", asset, entry }, true);
        });
      }
    });
    return entry;
  }

  #emit(asset, event, clearListeners) {
    const set = this.#listeners.get(asset);
    if (!set || set.size === 0) return;
    const snapshot = [...set];
    if (clearListeners) this.#listeners.delete(asset);
    for (const listener of snapshot) listener(event);
  }
}
