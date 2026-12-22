"use strict";

// npm run assets:sync (spec 157 R16, TK-178): keeps src/game/config/generated/asset_registry.js in step with the tracked
// files under assets/. The matching itself lives in src/engine/assets/asset_registry_sync.js (pure, checked without a
// file system); this tool only reads git and the files and writes the registry.
//   npm run assets:sync                       update the registry and print what changed
//   npm run assets:sync -- --check            fail if the registry is out of date (runs in Full)
//   npm run assets:sync -- --moved <old> <new>   name a move the sync cannot tell (repeatable)
//   npm run assets:sync -- --prune            drop assets whose files are gone and nothing references
//   npm run assets:sync -- --rename-id <old> <new>   rename an id in the registry and in every src/ reference
// Content hashes are the first 16 hex digits of SHA-256 (enough to tell files apart, small in the registry).
// Low-quality copies (spec 157 R17, TK-179): every raster image except depth maps has one beside it (name--low.webp, TK-221), made by
// utils/convert-images.js --low-copies (a quarter of the longest side, at most 256 px, WebP Low); the registry keeps the
// image's width/height, its copy (low) and the source hash it was made from (lowSource). The sync makes missing or stale
// copies (stage the new files); --check fails on a missing, untracked or stale one.

const crypto = require("node:crypto");
const os = require("node:os");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { pathToFileURL } = require("node:url");

const ROOT = path.resolve(__dirname, "..");
const REGISTRY_FILE = "src/game/config/generated/asset_registry.js";
const ENGINE_MODULE = "src/engine/assets/asset_registry_sync.js";

function git(args) {
  const result = spawnSync("git", args, { cwd: ROOT, maxBuffer: 256 * 1024 * 1024 });
  if (result.status !== 0) throw new Error(`git ${args.join(" ")} failed: ${result.stderr.toString("utf8").trim()}`);
  return result.stdout.toString("utf8");
}

function readOptions(argv) {
  const pairs = (flag) => argv.flatMap((value, index) => (value === flag ? [[argv[index + 1], argv[index + 2]]] : []));
  const options = { check: argv.includes("--check"), prune: argv.includes("--prune"), moved: pairs("--moved"),
    renameId: pairs("--rename-id")[0] ?? null };
  for (const [from, to] of [...options.moved, ...(options.renameId ? [options.renameId] : [])]) {
    if (!from || !to) throw new Error("--moved and --rename-id take two values");
  }
  return options;
}

function trackedFileList() {
  return git(["ls-files", "-z", "assets"]).split("\0").filter(Boolean).filter((file) => fs.existsSync(path.join(ROOT, file)));
}

async function trackedAssetFiles(needsLowCopy) {
  const sharp = require("sharp");
  const files = [];
  for (const file of trackedFileList()) {
    const bytes = fs.readFileSync(path.join(ROOT, file));
    const entry = { path: file, bytes: bytes.length, sha256: crypto.createHash("sha256").update(bytes).digest("hex").slice(0, 16) };
    if (needsLowCopy(file)) Object.assign(entry, await sharp(bytes).metadata().then(({ width, height }) => ({ width, height })));
    files.push(entry);
  }
  return files;
}

// Missing or stale low copies are made (or, with --check, reported); the entries get low and lowSource.
function syncLowCopies(registry, previous, { check, lowCopyPath, needsLowCopy, isLowCopy }) {
  const tracked = new Set(trackedFileList());
  const make = [];
  const problems = [];
  for (const [id, entry] of Object.entries(registry)) {
    // Spec 166 / Spec 193: Spine exports with an authored low atlas (-l.atlas + -l.webp) keep their authored low pages;
    // classic single-atlas exports get an auto-generated half-size copy (name--low.webp beside each page).
    if (entry.kind === "spine") {
      if (entry.lowAtlas) {
        if (check) {
          for (const authored of [entry.lowAtlas, ...(entry.low ?? [])]) {
            if (!tracked.has(authored)) problems.push(`${authored} is not tracked (Pages ships tracked files only)`);
          }
        }
        continue;
      }
      const lows = entry.textures.map((texture) => lowCopyPath(texture));
      const source = spinePagesSource(entry);
      const stale = previous[id]?.lowSource !== source || lows.some((low) => !fs.existsSync(path.join(ROOT, low)));
      if (stale) {
        if (check) problems.push(`${lows.join(", ")} missing or older than ${entry.textures.join(", ")}`);
        else entry.textures.forEach((texture, index) => make.push({ input: texture, output: lows[index], scale: 0.5, quality: "low", alphaQuality: 50 }));
      } else if (check) for (const low of lows) if (!tracked.has(low)) problems.push(`${low} is not tracked (Pages ships tracked files only)`);
      entry.low = lows;
      entry.lowSource = source;
      continue;
    }
    if (entry.kind !== "image" || !needsLowCopy(entry.path)) continue;
    const low = lowCopyPath(entry.path);
    const stale = previous[id]?.lowSource !== entry.sha256 || !fs.existsSync(path.join(ROOT, low));
    if (stale) {
      if (check) problems.push(`${low} is missing or older than ${entry.path}`);
      else make.push({ input: entry.path, output: low });
    } else if (check && !tracked.has(low)) problems.push(`${low} is not tracked (Pages ships tracked files only)`);
    entry.low = low;
    entry.lowSource = entry.sha256;
  }
  // A copy whose image is gone (moved out of assets/ or removed) goes with it.
  const kept = new Set(Object.values(registry).flatMap((entry) => [].concat(entry.low ?? [])));
  const orphans = [...tracked].filter((file) => isLowCopy(file) && !kept.has(file));
  if (check) for (const orphan of orphans) problems.push(`${orphan} has no image any more`);
  else {
    for (const orphan of orphans) {
      fs.rmSync(path.join(ROOT, orphan), { force: true });
      console.log(`removed ${orphan} (stage the deletion)`);
    }
  }
  if (problems.length > 0) throw new Error(`${problems.join("\n")}\nrun npm run assets:sync and stage the --low copies`);
  if (make.length === 0) return 0;
  const manifest = path.join(os.tmpdir(), `cyber-fishing-low-copies-${process.pid}.json`);
  fs.writeFileSync(manifest, JSON.stringify(make), "utf8");
  const result = spawnSync(process.execPath, [path.join(ROOT, "utils/convert-images.js"), "--low-copies", "--manifest", manifest],
    { cwd: ROOT, stdio: "inherit" });
  fs.rmSync(manifest, { force: true });
  if (result.status !== 0) throw new Error("utils/convert-images.js --low-copies failed");
  return make.length;
}

// The content a Spine package's page copies are made from: its pages' hashes (the sha256 parts after json and atlas), so a
// new skeleton JSON alone does not remake them.
function spinePagesSource(entry) {
  return entry.sha256.split("+").slice(2).join("+");
}

// Renames git sees between the commit that last wrote the registry and the working tree.
function gitRenames() {
  const commit = git(["log", "-1", "--format=%H", "--", REGISTRY_FILE]).trim();
  if (!commit) return [];
  const fields = git(["diff", "-M", "--name-status", "-z", commit, "--", "assets"]).split("\0");
  const renames = [];
  for (let index = 0; index < fields.length; index += 1) {
    if (/^R\d*$/u.test(fields[index])) { renames.push([fields[index + 1], fields[index + 2]]); index += 2; }
  }
  return renames;
}

function sourceFiles() {
  return git(["ls-files", "-z", "src"]).split("\0").filter((file) => file.endsWith(".js") && file !== REGISTRY_FILE
    && fs.existsSync(path.join(ROOT, file)));
}

// Ids of the previous registry that src/ (code, configuration, the load plan) names as a string literal.
function referencedIds(previous) {
  const ids = new Set(Object.keys(previous));
  const found = new Set();
  for (const file of sourceFiles()) {
    for (const [, literal] of fs.readFileSync(path.join(ROOT, file), "utf8").matchAll(/["'`]([A-Za-z0-9._-]+)["'`]/gu)) {
      if (ids.has(literal)) found.add(literal);
    }
  }
  return found;
}

async function loadPrevious() {
  const file = path.join(ROOT, REGISTRY_FILE);
  if (!fs.existsSync(file)) return {};
  const module = await import(`${pathToFileURL(file).href}?read=${Date.now()}`);
  return JSON.parse(JSON.stringify(module.ASSET_REGISTRY));
}

function render(registry) {
  const value = (entry) => {
    const fields = entry.kind === "spine"
      ? [`kind: "spine"`, `json: ${JSON.stringify(entry.json)}`, `atlas: ${JSON.stringify(entry.atlas)}`,
        `textures: Object.freeze(${JSON.stringify(entry.textures)})`,
        ...(entry.lowAtlas ? [`lowAtlas: ${JSON.stringify(entry.lowAtlas)}`] : []),
        ...(entry.low ? [`low: Object.freeze(${JSON.stringify(entry.low)})`,
          ...(entry.lowSource ? [`lowSource: ${JSON.stringify(entry.lowSource)}`] : [])] : [])]
      : [`kind: ${JSON.stringify(entry.kind)}`, `path: ${JSON.stringify(entry.path)}`,
        ...(entry.width ? [`width: ${entry.width}`, `height: ${entry.height}`] : []),
        ...(entry.low ? [`low: ${JSON.stringify(entry.low)}`, `lowSource: ${JSON.stringify(entry.lowSource)}`] : [])];
    fields.push(`bytes: ${entry.bytes}`, `sha256: ${JSON.stringify(entry.sha256)}`,
      `tags: Object.freeze(${JSON.stringify(entry.tags)})`, `label: ${JSON.stringify(entry.label)}`);
    return `Object.freeze({ ${fields.join(", ")} })`;
  };
  const lines = Object.entries(registry).map(([id, entry]) => `  ${JSON.stringify(id)}: ${value(entry)},`);
  return `// Generated by \`npm run assets:sync\` (utils/assets-sync.js; spec 157 R16, TK-178). Every asset the game shows or
// plays by its stable id: the path is where its file is now, bytes and sha256 (first 16 hex digits) are its content.
// Do not edit by hand except \`tags\` and \`label\`, which the sync keeps; a moved file keeps its id.
export const ASSET_REGISTRY = Object.freeze({
${lines.join("\n")}
});
`;
}

async function main() {
  const options = readOptions(process.argv.slice(2));
  const { collectAssets, syncAssetRegistry, atlasTextureNames, lowCopyPath, needsLowCopy, isLowCopy } =
    await import(pathToFileURL(path.join(ROOT, ENGINE_MODULE)).href);
  let previous = await loadPrevious();
  if (options.renameId) previous = renameId(previous, ...options.renameId, options.check);
  const files = await trackedAssetFiles(needsLowCopy);
  const atlasTextures = Object.fromEntries(files.filter((file) => file.path.endsWith(".atlas"))
    .map((file) => [file.path, atlasTextureNames(fs.readFileSync(path.join(ROOT, file.path), "utf8"))]));
  const result = syncAssetRegistry({ previous, assets: collectAssets(files, atlasTextures), moved: options.moved,
    renames: gitRenames(), referencedIds: referencedIds(previous), prune: options.prune });
  const { report, errors } = result;
  for (const [first, second] of report.duplicates) console.log(`warning: ${first} and ${second} have the same content`);
  if (errors.length > 0) throw new Error(errors.join("\n"));
  const madeLowCopies = syncLowCopies(result.registry, previous, { check: options.check, lowCopyPath, needsLowCopy, isLowCopy });
  const text = render(result.registry);
  const file = path.join(ROOT, REGISTRY_FILE);
  const current = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
  const summary = `${Object.keys(result.registry).length} assets: ${report.added.length} added, ${report.moved.length} moved, `
    + `${report.updated.length} updated, ${report.removed.length} removed`;
  if (options.check) {
    if (current !== text) throw new Error(`${REGISTRY_FILE} is out of date (${summary}); run npm run assets:sync`);
    console.log(`Asset registry up to date: ${summary}.`);
    return;
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (current !== text) fs.writeFileSync(file, text, "utf8");
  for (const { id, from, to } of report.moved) console.log(`moved ${id}: ${from} -> ${to}`);
  for (const id of report.added) console.log(`added ${id}`);
  for (const id of report.removed) console.log(`removed ${id}`);
  if (madeLowCopies > 0) console.log(`made ${madeLowCopies} low copies beside their images (stage them)`);
  console.log(`${current === text ? "Unchanged" : "Wrote"} ${REGISTRY_FILE}: ${summary}.`);
}

// --rename-id old new: the registry entry and every string literal "old" in src/ become "new".
function renameId(previous, from, to, check) {
  if (check) throw new Error("--rename-id cannot run with --check");
  if (!previous[from]) throw new Error(`No asset ${from} in the registry`);
  if (previous[to]) throw new Error(`The id ${to} is taken`);
  const renamed = Object.fromEntries(Object.entries(previous).map(([id, entry]) => [id === from ? to : id, entry]));
  for (const file of sourceFiles()) {
    const target = path.join(ROOT, file);
    const text = fs.readFileSync(target, "utf8");
    const next = text.replace(new RegExp(`(["'\`])${from.replace(/[.]/gu, "\\.")}\\1`, "gu"), `$1${to}$1`);
    if (next !== text) { fs.writeFileSync(target, next, "utf8"); console.log(`renamed ${from} -> ${to} in ${file}`); }
  }
  return renamed;
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

module.exports = { REGISTRY_FILE, render };
