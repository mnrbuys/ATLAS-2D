import { CHUNK_SIZE, TILE_WIDTH, TILE_HEIGHT, project } from "../world/grid.js";

// Generators let the live renderer pause between strips. Other callers
// (including static renders) can still paint a whole surface in one call.
export function stripPainter(steps) {
  function paint(...args) {
    const work = steps(...args);
    let result;
    do { result = work.next(); } while (!result.done);
    return result.value;
  }
  paint.steps = steps;
  return paint;
}

// A chunk is clipped to a diamond. Keep a padded band for filtering,
// the antialiased edge and objects that extend beyond their origin.
export function chunkMask(left, top, right, bottom, padding) {
  const cx = (left + right) / 2, cy = (top + bottom) / 2;
  const slope = TILE_WIDTH / TILE_HEIGHT;
  const limit = (right - left) / 2 + padding;
  return (x,y) => Math.abs(x-cx) + slope * Math.abs(y-cy) <= limit;
}

export function path(context, points, close = false) {
  context.beginPath();
  for (let i = 0; i < points.length; i++) {
    if (i === 0) context.moveTo(...points[i]);
    else context.lineTo(...points[i]);
  }
  if (close) context.closePath();
}

export function polygon(context, points, fill, stroke) {
  path(context, points, true);
  context.fillStyle = fill;
  context.fill();
  if (stroke) {
    context.strokeStyle = stroke;
    context.stroke();
  }
}

// Clip at the actual chunk footprint rather than overlapping adjacent seasonal
// rasters. The former two-world-unit bleed produced faint white winter seams.
export function makeChunkSurface(chunkU, chunkV, resolution, chunkSize = CHUNK_SIZE, canvas = document.createElement("canvas")) {
  const [x, y] = project(chunkU * chunkSize, chunkV * chunkSize);
  const halfWidth = chunkSize * TILE_WIDTH / 2;
  const halfHeight = chunkSize * TILE_HEIGHT / 2;
  const gutter = 4;
  const width = halfWidth * 2 + gutter * 2;
  const height = halfHeight * 2 + gutter * 2;
  const left = x - halfWidth - gutter;
  const top = y - gutter;
  canvas.width = Math.ceil(width * resolution);
  canvas.height = Math.ceil(height * resolution);
  const context = canvas.getContext("2d");
  context.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
  context.translate(-left, -top);
  // Half a source pixel of overlap avoids raster gaps without showing
  // a visible second strip of snow when seasonal layers are blended.
  const bleed = Math.min(.5 / resolution, .4);
  path(context, [[x, y - bleed], [x + halfWidth + bleed, y + halfHeight],
    [x, y + halfHeight * 2 + bleed], [x - halfWidth - bleed, y + halfHeight]], true);
  context.clip();
  return {canvas, context, bounds: [left, top, left + width, top + height], left, top, width, height};
}
