// The game's assets by stable id (spec 157 R16, TK-178). Pure: built from the generated registry data, no browser.
// Code and configuration name an asset by its id; the place that loads it (an image element, an image or audio loader,
// the Spine loader) asks the registry for the file. An unknown id is an error, never a guessed path.
export class AssetRegistry {
  #entries;
  #idsByTag = null;
  #idsByPath = null;

  // entries: { id: { kind, path | json + atlas + textures, bytes, sha256, tags, label } } (ASSET_REGISTRY).
  constructor(entries) {
    if (!entries || typeof entries !== "object") throw new TypeError("AssetRegistry requires the registry entries");
    this.#entries = new Map(Object.entries(entries));
  }

  ids() {
    return [...this.#entries.keys()];
  }

  has(id) {
    return this.#entries.has(id);
  }

  entryOf(id) {
    const entry = this.#entries.get(id);
    if (!entry) throw new RangeError(`Unknown asset id "${id}"`);
    return entry;
  }

  // The file of an image, audio or data asset, relative to the site root.
  pathOf(id) {
    const entry = this.entryOf(id);
    if (entry.kind === "spine") throw new TypeError(`Asset "${id}" is a Spine package; read it with spineOf`);
    return entry.path;
  }

  // The low-quality copy of an image (spec 157 R17), or null (vectors, data maps, audio, Spine: spineOf().lowTextures).
  lowPathOf(id) {
    const entry = this.entryOf(id);
    return entry.kind === "image" ? entry.low ?? null : null;
  }

  // An image's size in pixels { width, height }, or null when the registry does not know it (vectors).
  sizeOf(id) {
    const entry = this.entryOf(id);
    return entry.width && entry.height ? { width: entry.width, height: entry.height } : null;
  }

  // The files of a Spine export: { skeleton, atlas, textures, lowTextures, [lowAtlas] } (lowAtlas: an authored -l.atlas
  // when exported separately, spec 193; lowTextures: the low-resolution pages in textures' order, spec 166/193, or null).
  spineOf(id) {
    const entry = this.entryOf(id);
    if (entry.kind !== "spine") throw new TypeError(`Asset "${id}" is not a Spine package`);
    return { skeleton: entry.json, atlas: entry.atlas, textures: entry.textures, lowTextures: entry.low ?? null,
      ...(entry.lowAtlas ? { lowAtlas: entry.lowAtlas } : {}) };
  }

  // The id of the asset whose file is path, or null. Only for paths that game state already holds (a caught fish's
  // image in a save); code and configuration name assets by id.
  idOfPath(path) {
    if (!this.#idsByPath) {
      this.#idsByPath = new Map();
      for (const [id, entry] of this.#entries) if (entry.path) this.#idsByPath.set(entry.path, id);
    }
    return this.#idsByPath.get(path) ?? null;
  }

  // Assets with the same content under different ids (TK-178 item 3): [[id, id, ...], ...].
  duplicates() {
    const byContent = new Map();
    for (const [id, entry] of this.#entries) {
      if (!byContent.has(entry.sha256)) byContent.set(entry.sha256, []);
      byContent.get(entry.sha256).push(id);
    }
    return [...byContent.values()].filter((ids) => ids.length > 1);
  }

  idsByTag(tag) {
    if (!this.#idsByTag) {
      this.#idsByTag = new Map();
      for (const [id, entry] of this.#entries) {
        for (const entryTag of entry.tags ?? []) {
          if (!this.#idsByTag.has(entryTag)) this.#idsByTag.set(entryTag, []);
          this.#idsByTag.get(entryTag).push(id);
        }
      }
      for (const [entryTag, ids] of this.#idsByTag) this.#idsByTag.set(entryTag, Object.freeze(ids));
    }
    return this.#idsByTag.get(tag) ?? Object.freeze([]);
  }
}
