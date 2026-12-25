// Asset registry synchronisation (spec 157 R16, TK-178): pure functions, no file system, no hashing (the tool hands in
// the tracked files with their sizes and content hashes). Every asset keeps the id it got when its file first appeared;
// a later move or rename of the file changes only its path. Matching a file that is no longer at its registered path:
//   1. an explicit hint (moved: [[oldPath, newPath]]);
//   2. the same content hash as exactly one vanished asset (two candidates: an error, never a guess);
//   3. a rename that git reports (renames: [[oldPath, newPath]]);
//   otherwise it is a new asset with a new id, and the vanished one is an error (referenced) or needs prune.
// A Spine export (name.json + name.atlas, its textures named in the atlas) is one asset of kind "spine".
// Folders (owner, TK-221): every file of one item lives in its type's folder; a variant is a suffix of the name, never a
// folder of its own: float-day.webp, float-day--low.webp (its low copy), float-day--scene.webp (drawn in the scene).
// Spine exports (owner, TK-250) lie together in assets/animations/<type>/: animations/rods/bamboo-rod-v1.json/.atlas/.webp.

const MEDIA_KINDS = Object.freeze({
  webp: "image", png: "image", jpg: "image", jpeg: "image", svg: "image", avif: "image", gif: "image",
  mp3: "audio", m4a: "audio", ogg: "audio", wav: "audio",
  json: "data", atlas: "data",
});
const ASSETS_PREFIX = "assets/";
// Generated low-quality copies (spec 157 R17): derived files beside their image, never assets of their own.
const LOW_COPY = /--low\.[^./]+$/u;
const RASTER = new Set(["webp", "png", "jpg", "jpeg", "avif", "gif"]);
// Name suffix of a separately rendered variant; it adds the tags "<variant>" and "<folder>-<variant>".
const VARIANT = /--(scene)$/u;
// The one folder of Spine exports (owner, TK-250).
export const ANIMATIONS_PREFIX = "assets/animations/";

// A generated low copy (name--low.webp).
export function isLowCopy(path) {
  return LOW_COPY.test(path);
}

// The low-quality copy of an image: beside it, name--low.webp.
export function lowCopyPath(path) {
  return `${path.replace(/\.[^./]+$/u, "")}--low.webp`;
}

// Raster images get a low copy; vectors, audio, Spine data and exact data maps (a location's depth map) do not.
export function needsLowCopy(path) {
  return path.startsWith(ASSETS_PREFIX) && !isLowCopy(path) && RASTER.has(extensionOf(path))
    && !/-depth\.[^./]+$/u.test(path);
}

function extensionOf(path) {
  return path.match(/\.([^./]+)$/u)?.[1]?.toLowerCase() ?? "";
}

function stem(path) {
  return path.slice(ASSETS_PREFIX.length).replace(/\.[^./]+$/u, "");
}

// The readable id a new file gets: its path under assets/ without the extension, "/" -> "."; the extension is added
// only when another asset would share that id (taken: ids already in use).
export function assetIdForPath(path, taken = new Set()) {
  const base = stem(path).split("/").join(".");
  return taken.has(base) ? `${base}.${extensionOf(path)}` : base;
}

// Files of the working tree (tracked, under assets/) -> assets keyed by their path (a Spine package by its .json).
// files: [{ path, bytes, sha256 }]; atlasTextures: { atlasPath: ["texture.webp", ...] } (names relative to the atlas).
export function collectAssets(files, atlasTextures = {}) {
  const byPath = new Map(files.filter((file) => file.path.startsWith(ASSETS_PREFIX) && !isLowCopy(file.path)
    && MEDIA_KINDS[extensionOf(file.path)]).map((file) => [file.path, file]));
  const assets = new Map();
  const packaged = new Set();
  for (const file of byPath.values()) {
    if (extensionOf(file.path) !== "json") continue;
    // Classic single-atlas Spine (<name>.atlas) or dual-atlas progressive Spine (<name>-h.atlas + <name>-l.atlas, spec 193).
    const plainAtlas = file.path.replace(/\.json$/u, ".atlas");
    const highAtlas = file.path.replace(/\.json$/u, "-h.atlas");
    const atlasPath = byPath.has(plainAtlas) ? plainAtlas : (byPath.has(highAtlas) ? highAtlas : null);
    if (!atlasPath) continue;
    const lowCandidate = atlasPath === highAtlas ? file.path.replace(/\.json$/u, "-l.atlas") : null;
    const lowAtlas = lowCandidate && byPath.has(lowCandidate) ? lowCandidate : null;
    const directory = file.path.slice(0, file.path.lastIndexOf("/") + 1);
    const textures = (atlasTextures[atlasPath] ?? []).map((name) => `${directory}${name}`);
    const missing = textures.find((texture) => !byPath.has(texture));
    if (missing) throw new Error(`${atlasPath} names ${missing}, which is not a tracked asset`);
    const low = lowAtlas ? (atlasTextures[lowAtlas] ?? []).map((name) => `${directory}${name}`) : null;
    if (low) {
      const missingLow = low.find((texture) => !byPath.has(texture));
      if (missingLow) throw new Error(`${lowAtlas} names ${missingLow}, which is not a tracked asset`);
    }
    const parts = [file, byPath.get(atlasPath), ...textures.map((texture) => byPath.get(texture)),
      ...(lowAtlas ? [byPath.get(lowAtlas), ...low.map((texture) => byPath.get(texture))] : [])];
    for (const part of parts) packaged.add(part.path);
    const entry = { kind: "spine", json: file.path, atlas: atlasPath, textures,
      ...(lowAtlas ? { lowAtlas, low } : {}),
      bytes: parts.reduce((sum, part) => sum + part.bytes, 0), sha256: parts.map((part) => part.sha256).join("+") };
    assets.set(file.path, entry);
  }
  for (const file of byPath.values()) {
    if (packaged.has(file.path)) continue;
    const entry = { kind: MEDIA_KINDS[extensionOf(file.path)], path: file.path, bytes: file.bytes, sha256: file.sha256 };
    if (file.width && file.height) Object.assign(entry, { width: file.width, height: file.height });
    assets.set(file.path, entry);
  }
  return assets;
}

function keyOf(entry) {
  return entry.kind === "spine" ? entry.json : entry.path;
}

// The folders of a path, then its variant: items/floats/float-day--scene.webp -> items, floats, scene, floats-scene.
export function tagsOf(key) {
  const parts = stem(key).split("/");
  const folders = parts.slice(0, -1);
  const variant = parts[parts.length - 1].match(VARIANT)?.[1];
  return variant ? [...folders, variant, `${folders[folders.length - 1]}-${variant}`] : folders;
}

function sameTags(first, second) {
  return first.length === second.length && first.every((tag, index) => tag === second[index]);
}

// previous: { id: entry } (the registry as committed); referencedIds: ids used by code, configuration or the load plan.
// Returns the new registry (ids sorted), what changed, duplicate contents and the errors that stop the sync.
export function syncAssetRegistry({ previous = {}, assets, moved = [], renames = [], referencedIds = new Set(), prune = false }) {
  const registry = {};
  const report = { added: [], moved: [], updated: [], removed: [], duplicates: [] };
  const errors = [];
  const previousByKey = new Map(Object.entries(previous).map(([id, entry]) => [keyOf(entry), id]));
  const keep = (id, key, entry, from) => {
    const old = previous[id];
    // Tags the owner edited stay; tags that only named the folders follow the file (TK-221).
    const tags = old && !sameTags(old.tags, tagsOf(keyOf(old))) ? old.tags : tagsOf(key);
    registry[id] = { ...entry, tags, label: old?.label ?? "" };
    if (from) report.moved.push({ id, from, to: key });
    else if (old && (old.sha256 !== entry.sha256 || old.bytes !== entry.bytes)) report.updated.push(id);
  };
  const fresh = [];
  for (const [key, entry] of assets) {
    if (previousByKey.has(key)) keep(previousByKey.get(key), key, entry, null);
    else fresh.push([key, entry]);
  }
  const vanished = new Map([...previousByKey].filter(([key]) => !assets.has(key)).map(([key, id]) => [id, key]));
  const claim = (id, key, entry) => {
    keep(id, key, entry, vanished.get(id));
    vanished.delete(id);
  };
  const findVanished = (pairs, key) => {
    const pair = pairs.find(([, to]) => to === key);
    return pair ? [...vanished].find(([, from]) => from === pair[0])?.[0] ?? null : null;
  };
  const added = [];
  for (const [key, entry] of fresh) {
    const hinted = findVanished(moved, key);
    if (hinted) { claim(hinted, key, entry); continue; }
    const sameContent = [...vanished.keys()].filter((id) => previous[id].sha256 === entry.sha256);
    if (sameContent.length > 1) {
      errors.push(`${key} has the content of ${sameContent.join(", ")}; name the move with --moved <old> ${key}`);
      continue;
    }
    if (sameContent.length === 1) { claim(sameContent[0], key, entry); continue; }
    const renamed = findVanished(renames, key);
    if (renamed) { claim(renamed, key, entry); continue; }
    added.push([key, entry]);
  }
  const stems = new Map();
  for (const key of assets.keys()) stems.set(stem(key), (stems.get(stem(key)) ?? 0) + 1);
  for (const [key, entry] of added) {
    const shared = stems.get(stem(key)) > 1 ? new Set([stem(key).split("/").join(".")]) : new Set();
    const id = assetIdForPath(key, shared);
    if (registry[id] || vanished.has(id)) {
      errors.push(`${key} would take the id ${id} of another asset; name the move with --moved, or --prune the old one`);
      continue;
    }
    registry[id] = { ...entry, tags: tagsOf(key), label: "" };
    report.added.push(id);
  }
  for (const [id, key] of vanished) {
    if (referencedIds.has(id)) errors.push(`${key} (${id}) is gone but still referenced; restore it or name its move with --moved`);
    else if (prune) report.removed.push(id);
    else errors.push(`${key} (${id}) is gone; name its move with --moved <old> <new>, or remove it with --prune`);
  }
  const sorted = Object.fromEntries(Object.keys(registry).sort().map((id) => [id, registry[id]]));
  const byContent = new Map();
  for (const [id, entry] of Object.entries(sorted)) {
    if (byContent.has(entry.sha256)) report.duplicates.push([byContent.get(entry.sha256), id]);
    else byContent.set(entry.sha256, id);
  }
  return { registry: sorted, report, errors };
}

// The texture file names an atlas declares (the first line of each page: a name with an image extension).
export function atlasTextureNames(atlasText) {
  return String(atlasText).split(/\r?\n/u).map((line) => line.trim())
    .filter((line) => /^[^:\s][^:]*\.(?:webp|png|jpg|jpeg)$/iu.test(line));
}
