// Generates src/assets/floor.svg, the floor behind the content footer.
//
// The floor is a grid of triangles. Some triangles form NixOS snowflakes.
// The lambda and snowflake geometry follow nixoslogo/logomark.py in
// https://github.com/NixOS/branding: the lambda has its corners on a grid of
// triangles with an edge of radius × thickness. Without the gap, 1 lambda
// covers 43 triangles of that grid.
//
// Run from site/: node scripts/floor.mjs > src/assets/floor.svg

const H = Math.sqrt(3) / 2;

// Edge of 1 triangle in px.
const EDGE = 8;
// Distance between snowflake centers in triangle edges. 18 is the smallest
// distance on this grid at which 2 snowflakes do not overlap.
const SPACING = 18;
const WIDTH = 3360;
// Height of the desktop footer: 3.5rem.
const HEIGHT = 56;
// Snowflake centers are in the middle of the footer.
const CENTER_Y = 28;

const COLORS = {
  up: "#e9f0fe",
  down: "#e5edfd",
  lambda: ["#d8e4f8", "#e1e9fb"],
};

const cos = (deg) => Math.cos((deg * Math.PI) / 180);
const sin = (deg) => Math.sin((deg * Math.PI) / 180);

// `Lambda.make_lambda_points` with radius 4, thickness 1/4 and no gap, so 1
// grid edge is 1 unit. The y axis points down, as in SVG.
function lambdaPoints() {
  const radius = 4;
  const thickness = 1 / 4;
  const hexagon = [0, 60, 120, 180, 240, 300].map((a) => [
    radius * cos(a),
    radius * sin(a),
  ]);
  const vector = (a) => [
    radius * thickness * cos(a),
    radius * thickness * sin(a),
  ];
  const add = (p, q) => [p[0] + q[0], p[1] + q[1]];
  const sub = (p, q) => [p[0] - q[0], p[1] - q[1]];
  const v270 = vector(270);
  const points = [
    sub(hexagon[2], vector(60)),
    add(hexagon[2], vector(60)),
    add(hexagon[5], vector(0)),
    sub(hexagon[5], vector(0)),
    [Math.sqrt(3) * v270[0], Math.sqrt(3) * v270[1]],
    add(hexagon[4], vector(0)),
    hexagon[4],
    sub(hexagon[4], vector(300)),
    [-vector(0)[0], -vector(0)[1]],
  ];
  return points.map(([x, y]) => [x, -y]);
}

// A triangle of the grid is [i, j, up]. i and j count along the axes at 0°
// and 60°. Each grid rhombus has 1 triangle that points up and 1 that points
// down.
const centroid = ([i, j, up]) => {
  const x = i + 0.5 * j;
  const y = j * H;
  return up ? [x + 0.5, y + H / 3] : [x + 1, y + (2 * H) / 3];
};

function triangleAt(x, y) {
  const sy = y / H;
  const sx = x - 0.5 * sy;
  const i = Math.floor(sx + 1e-9);
  const j = Math.floor(sy + 1e-9);
  return [i, j, sx - i + (sy - j) < 1 ? 1 : 0];
}

function inside([x, y], polygon) {
  let result = false;
  for (let k = 0; k < polygon.length; k++) {
    const [x1, y1] = polygon[k];
    const [x2, y2] = polygon[(k + 1) % polygon.length];
    if (y1 > y !== y2 > y && x < x1 + ((y - y1) * (x2 - x1)) / (y2 - y1))
      result = !result;
  }
  return result;
}

const key = ([i, j, up]) => `${i},${j},${up}`;

// `Logomark.make_flake_points`: move the lambda so that its apex (without the
// gap) is 1 radius left of the center, then rotate it in steps of 60°.
const points = lambdaPoints();
const [apexX, apexY] = points[1];
const lambda = points.map(([x, y]) => [x - apexX - 4, y - apexY]);

const lambdaTriangles = [];
for (let i = -40; i < 40; i++) {
  for (let j = -40; j < 40; j++) {
    for (const up of [0, 1]) {
      if (inside(centroid([i, j, up]), lambda))
        lambdaTriangles.push([i, j, up]);
    }
  }
}

// Which lambda of a snowflake at the origin covers a triangle: 0 to 5.
const owner = new Map();
for (let k = 0; k < 6; k++) {
  for (const triangle of lambdaTriangles) {
    const [x, y] = centroid(triangle);
    const a = 60 * k;
    owner.set(
      key(triangleAt(x * cos(a) - y * sin(a), x * sin(a) + y * cos(a))),
      k,
    );
  }
}

// Snowflake centers form a hexagonal grid. The pattern tile holds 2 of them
// and repeats every SPACING edges across and 2 rows of snowflakes down.
const tileWidth = SPACING;
const tileHeight = 2 * SPACING * H;
const centers = [];
for (let m = -3; m < 5; m++) {
  for (let k = -3; k < 5; k++) centers.push([m * SPACING, k * SPACING]);
}

const paths = { up: [], down: [], lambda0: [], lambda1: [] };
for (let j = -2; j < 2 * SPACING + 3; j++) {
  for (let i = -2 * SPACING - 4; i < 2 * SPACING + 4; i++) {
    for (const up of [0, 1]) {
      const x = i + 0.5 * j;
      const y = j * H;
      // Also draw the triangles that cross the edge of the tile.
      if (x + 1.5 < 0 || x > tileWidth || y + H < 0 || y > tileHeight) continue;
      let fill = up ? "up" : "down";
      for (const [ci, cj] of centers) {
        const k = owner.get(key([i - ci, j - cj, up]));
        if (k !== undefined) {
          fill = `lambda${k % 2}`;
          break;
        }
      }
      const corners = up
        ? [
            [x, y],
            [x + 1, y],
            [x + 0.5, y + H],
          ]
        : [
            [x + 1, y],
            [x + 1.5, y + H],
            [x + 0.5, y + H],
          ];
      paths[fill].push(
        "M" +
          corners
            .map(
              ([cx, cy]) =>
                `${(cx * EDGE).toFixed(2)} ${(cy * EDGE).toFixed(2)}`,
            )
            .join("L") +
          "Z",
      );
    }
  }
}

const fills = {
  up: COLORS.up,
  down: COLORS.down,
  lambda0: COLORS.lambda[0],
  lambda1: COLORS.lambda[1],
};
const tile = Object.entries(paths)
  .map(([name, d]) => `<path fill="${fills[name]}" d="${d.join("")}"/>`)
  .join("");

process.stdout.write(
  `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}">` +
    `<defs><pattern id="floor-tiles" width="${(tileWidth * EDGE).toFixed(3)}" height="${(tileHeight * EDGE).toFixed(3)}" ` +
    `patternUnits="userSpaceOnUse" patternTransform="translate(0 ${CENTER_Y})">${tile}</pattern></defs>` +
    `<rect width="100%" height="100%" fill="url(#floor-tiles)"/></svg>\n`,
);
