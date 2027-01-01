import { DETAIL_THRESHOLD, TERRAIN_FADE_END } from "../config.js";
import { clamp } from "../math.js";

function indexPaths(paths) {
  return paths.map(points => {
    const bounds = [Infinity, Infinity, -Infinity, -Infinity];
    for (const [x, y] of points) {
      bounds[0] = Math.min(bounds[0], x); bounds[1] = Math.min(bounds[1], y);
      bounds[2] = Math.max(bounds[2], x); bounds[3] = Math.max(bounds[3], y);
    }
    return {points, bounds};
  });
}

// Keep the surviving sections of an inter-town road even when a demolition
// removes its through route from the directory. Local streets have no town IDs.
export function mainRoadOverlay(roadManager) {
  const towns = new Map();
  const paths = new Map();
  for (const section of roadManager.sections) {
    const {road, points, minX, minY, maxX, maxY} = section;
    if (!road.from || !road.to) continue;
    towns.set(road.from, road.points[0]);
    towns.set(road.to, road.points.at(-1));
    paths.set(section, {points, bounds: [minX, minY, maxX, maxY]});
  }
  roadManager.addEventListener("roaddemolished", ({detail}) => paths.delete(detail));

  return (ink, camera, trace) => {
    if (camera.zoom > DETAIL_THRESHOLD) return;
    const width = clamp(1.1 + Math.log2(camera.zoom / .008) * .27, .85, 2.6);
    trace(paths.values());
    ink.strokeStyle = "#60371e";
    ink.lineWidth = width + 1.4;
    ink.stroke();
    ink.strokeStyle = "#ffda87";
    ink.lineWidth = width;
    ink.stroke();

    // Countryside has its own town banners. Mark the junctions on the atlas.
    if (camera.zoom >= TERRAIN_FADE_END) return;
    const radius = width + 1.25;
    ink.beginPath();
    for (const point of towns.values()) {
      const [x, y] = camera.screenAt(...point);
      ink.moveTo(x + radius, y);
      ink.arc(x, y, radius, 0, 2 * Math.PI);
    }
    ink.fillStyle = "#ffedbc";
    ink.fill();
    ink.lineWidth = 1.35;
    ink.strokeStyle = "#60371e";
    ink.stroke();
  };
}

export function makeRealmBorders(map, borders, roadManager) {
  const canvas = document.createElement("canvas");
  canvas.className = "realm-borders";
  canvas.setAttribute("aria-hidden", "true");
  map.appendChild(canvas);
  const ink = canvas.getContext("2d");
  const realmPaths = indexPaths(borders);
  const drawMainRoads = mainRoadOverlay(roadManager);
  const highlightPaths = new WeakMap();
  let subregionPaths = [];
  function draw(camera, showSubregions, highlight) {
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    const width = Math.ceil(camera.width * ratio), height = Math.ceil(camera.height * ratio);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    ink.setTransform(ratio, 0, 0, ratio, 0, 0);
    ink.clearRect(0, 0, camera.width, camera.height);
    if (highlight) {
      let shape = highlightPaths.get(highlight);
      if (!shape) {
        shape = new Path2D();
        for (const {rings} of highlight.polygons) for (const ring of rings) {
          shape.moveTo(...ring[0]);
          for (const point of ring.slice(1)) shape.lineTo(...point);
          shape.closePath();
        }
        highlightPaths.set(highlight, shape);
      }
      const [a, b, c, d] = camera.projection;
      const [x, y] = camera.screenAt(0, 0);
      const scale = ratio * camera.zoom;
      ink.save();
      ink.setTransform(a * scale, b * scale, c * scale, d * scale, x * ratio, y * ratio);
      ink.fillStyle = "#f6ca5c65";
      ink.fill(shape, "evenodd");
      ink.restore();
    }
    ink.lineCap = "round";
    ink.lineJoin = "round";
    const thickness = clamp(1.22 + Math.log2(camera.zoom / .01) * .34, 1, 4.4);
    const [left, top, right, bottom] = camera.bounds();
    const gutter = 8 / camera.zoom;
    function trace(paths) {
      ink.beginPath();
      for (const {points, bounds: [l, t, r, b]} of paths) {
        if (r < left - gutter || l > right + gutter || b < top - gutter || t > bottom + gutter) continue;
        let drawing = false;
        for (let i = 1; i < points.length; i++) {
          const a = points[i - 1], b = points[i];
          if (Math.max(a[0], b[0]) < left - gutter || Math.min(a[0], b[0]) > right + gutter
            || Math.max(a[1], b[1]) < top - gutter || Math.min(a[1], b[1]) > bottom + gutter) {
            drawing = false;
            continue;
          }
          if (!drawing) ink.moveTo(...camera.screenAt(...a));
          ink.lineTo(...camera.screenAt(...b));
          drawing = true;
        }
      }
    }
    if (showSubregions && subregionPaths.length) {
      trace(subregionPaths);
      ink.lineWidth = Math.max(.72, thickness * .54);
      ink.strokeStyle = "#594a39";
      ink.globalAlpha = clamp(.55 + camera.zoom * 18, .55, .9);
      ink.stroke();
      ink.globalAlpha = 1;
    }
    trace(realmPaths);
    ink.lineWidth = thickness;
    ink.strokeStyle = "#353535";
    ink.stroke();
    drawMainRoads(ink, camera, trace);
  }
  return {draw, setSubregions: paths => { subregionPaths = indexPaths(paths); }};
}
