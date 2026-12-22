// Pure 2D quad pose composer for static Spine 4.x item assemblies (spec 193 D1, D6).
// Reads bones, slots and 4-vertex quad meshes (or regions) from a Spine skeleton JSON and a parsed SpineAtlasTextReader
// atlas, returning world-space (y-down) draw descriptors and a stable union bounding box across all slots so toggling
// attachments (e.g. left/right gas mask filters) never shifts or rescales the root item.
export class SpineStaticQuadComposer {
  // Computes the union bounding box across every slot attachment in the default skin (y-down world units).
  static measureAllBounds(skeleton) {
    const bones = SpineStaticQuadComposer.#boneWorldTransforms(skeleton?.bones);
    const attachments = SpineStaticQuadComposer.#defaultAttachments(skeleton);
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const slot of skeleton?.slots ?? []) {
      const quad = SpineStaticQuadComposer.#slotQuad(slot, bones, attachments);
      if (!quad) continue;
      for (let index = 0; index < 4; index += 1) {
        const px = quad.points[index * 2];
        const py = quad.points[index * 2 + 1];
        if (px < minX) minX = px;
        if (py < minY) minY = py;
        if (px > maxX) maxX = px;
        if (py > maxY) maxY = py;
      }
    }
    if (!Number.isFinite(minX)) return null;
    return Object.freeze({ minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY });
  }

  // Returns ordered draw commands [{ slotName, pageName, region, p00, p10, p01 }] for slots that should be visible:
  // every slot with visible !== false plus every slot named in extraVisibleSlots.
  static resolveDraws({ skeleton, atlas, extraVisibleSlots = null }) {
    const bones = SpineStaticQuadComposer.#boneWorldTransforms(skeleton?.bones);
    const attachments = SpineStaticQuadComposer.#defaultAttachments(skeleton);
    const regionMap = SpineStaticQuadComposer.#indexRegions(atlas);
    const extra = extraVisibleSlots instanceof Set ? extraVisibleSlots : new Set(extraVisibleSlots ?? []);
    const draws = [];
    for (const slot of skeleton?.slots ?? []) {
      if (slot.visible === false && !extra.has(slot.name)) continue;
      const quad = SpineStaticQuadComposer.#slotQuad(slot, bones, attachments);
      if (!quad) continue;
      const found = regionMap.get(quad.regionName);
      if (!found) continue;
      draws.push({
        slotName: slot.name,
        pageName: found.pageName,
        region: found.region,
        p00: quad.p00,
        p10: quad.p10,
        p01: quad.p01,
      });
    }
    return draws;
  }

  // Draws resolved commands into a 2D canvas context, fitting `bounds` cleanly inside (width, height) with `padding`.
  static drawToContext({ ctx, width, height, bounds, draws, pages, padding = 0.04 }) {
    if (!ctx || !bounds || !(bounds.width > 0) || !(bounds.height > 0)) return false;
    ctx.clearRect(0, 0, width, height);
    const padX = width * padding;
    const padY = height * padding;
    const availW = Math.max(1, width - padX * 2);
    const availH = Math.max(1, height - padY * 2);
    const scale = Math.min(availW / bounds.width, availH / bounds.height);
    const offsetX = (width - bounds.width * scale) / 2 - bounds.minX * scale;
    const offsetY = (height - bounds.height * scale) / 2 - bounds.minY * scale;

    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.translate(offsetX, offsetY);
    ctx.scale(scale, scale);

    for (const draw of draws) {
      const image = pages?.get(draw.pageName);
      if (!image) continue;
      const { region, p00, p10, p01 } = draw;
      const ux = p10[0] - p00[0];
      const uy = p10[1] - p00[1];
      const vx = p01[0] - p00[0];
      const vy = p01[1] - p00[1];
      ctx.save();
      if (region.rotate === 90) {
        // Spine 4.x packs rotate:90 regions rotated 90° CCW, so atlas width/height are swapped and (0,0) is top-right.
        ctx.transform(vx, vy, -ux, -uy, p10[0], p10[1]);
        ctx.drawImage(image, region.x, region.y, region.height, region.width, 0, 0, 1, 1);
      } else {
        ctx.transform(ux, uy, vx, vy, p00[0], p00[1]);
        ctx.drawImage(image, region.x, region.y, region.width, region.height, 0, 0, 1, 1);
      }
      ctx.restore();
    }
    ctx.restore();
    return true;
  }

  static #boneWorldTransforms(boneList) {
    const worlds = new Map();
    for (const bone of boneList ?? []) {
      const parent = bone.parent ? worlds.get(bone.parent) : null;
      const rad = (Number(bone.rotation) || 0) * Math.PI / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      const sx = bone.scaleX === undefined ? 1 : Number(bone.scaleX);
      const sy = bone.scaleY === undefined ? 1 : Number(bone.scaleY);
      const x = Number(bone.x) || 0;
      const y = Number(bone.y) || 0;
      const la = cos * sx;
      const lb = sin * sx;
      const lc = -sin * sy;
      const ld = cos * sy;
      if (!parent) {
        worlds.set(bone.name, [la, lb, lc, ld, x, y]);
      } else {
        const [pa, pb, pc, pd, ptx, pty] = parent;
        worlds.set(bone.name, [
          pa * la + pc * lb,
          pb * la + pd * lb,
          pa * lc + pc * ld,
          pb * lc + pd * ld,
          pa * x + pc * y + ptx,
          pb * x + pd * y + pty,
        ]);
      }
    }
    return worlds;
  }

  static #defaultAttachments(skeleton) {
    const skins = skeleton?.skins;
    if (Array.isArray(skins)) {
      const found = skins.find((skin) => skin?.name === "default") ?? skins[0];
      return found?.attachments ?? {};
    }
    if (skins && typeof skins === "object") return skins.default ?? {};
    return {};
  }

  static #indexRegions(atlas) {
    const map = new Map();
    for (const page of atlas?.pages ?? []) {
      for (const region of page.regions ?? []) {
        map.set(region.name, { pageName: page.name, region });
      }
    }
    return map;
  }

  static #slotQuad(slot, bones, attachments) {
    const attachmentName = slot?.attachment;
    if (!attachmentName) return null;
    const entry = attachments?.[slot.name]?.[attachmentName];
    if (!entry) return null;
    const bone = bones.get(slot.bone) ?? [1, 0, 0, 1, 0, 0];
    const regionName = entry.path || entry.name || attachmentName;
    if (entry.type === "mesh" && Array.isArray(entry.uvs) && Array.isArray(entry.vertices) && entry.uvs.length === 8) {
      const world = new Array(8);
      for (let index = 0; index < 4; index += 1) {
        const lx = entry.vertices[index * 2];
        const ly = entry.vertices[index * 2 + 1];
        const wx = bone[0] * lx + bone[2] * ly + bone[4];
        const wy = bone[1] * lx + bone[3] * ly + bone[5];
        // Spine world is y-up; negate y for Canvas 2D y-down.
        world[index * 2] = wx;
        world[index * 2 + 1] = -wy;
      }
      let p00 = null;
      let p10 = null;
      let p01 = null;
      for (let index = 0; index < 4; index += 1) {
        const u = entry.uvs[index * 2];
        const v = entry.uvs[index * 2 + 1];
        const pt = [world[index * 2], world[index * 2 + 1]];
        if (u <= 0.01 && v <= 0.01) p00 = pt;
        else if (u >= 0.99 && v <= 0.01) p10 = pt;
        else if (u <= 0.01 && v >= 0.99) p01 = pt;
      }
      if (!p00 || !p10 || !p01) return null;
      return { regionName, points: world, p00, p10, p01 };
    }
    // Classic region attachment fallback (rect centered at entry.x/y with entry.width/height).
    const halfW = (Number(entry.width) || 0) * (entry.scaleX === undefined ? 1 : Number(entry.scaleX)) / 2;
    const halfH = (Number(entry.height) || 0) * (entry.scaleY === undefined ? 1 : Number(entry.scaleY)) / 2;
    if (!(halfW > 0 && halfH > 0)) return null;
    const rad = (Number(entry.rotation) || 0) * Math.PI / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const cx = Number(entry.x) || 0;
    const cy = Number(entry.y) || 0;
    const localCorners = [[-halfW, halfH], [halfW, halfH], [-halfW, -halfH], [halfW, -halfH]];
    const world = [];
    for (const [dx, dy] of localCorners) {
      const lx = dx * cos - dy * sin + cx;
      const ly = dx * sin + dy * cos + cy;
      world.push(bone[0] * lx + bone[2] * ly + bone[4], -(bone[1] * lx + bone[3] * ly + bone[5]));
    }
    return {
      regionName,
      points: world,
      p00: [world[0], world[1]],
      p10: [world[2], world[3]],
      p01: [world[4], world[5]],
    };
  }
}
