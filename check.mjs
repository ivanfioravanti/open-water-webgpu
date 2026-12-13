// Geometry and playback checks that can run without a WebGPU adapter.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInThisContext } from 'node:vm';

for (const file of ['waves.js', 'journey.js', 'marine.js', 'rigging.js', 'galleon.js', 'reef.js', 'render.js', 'rope.js', 'finale.js']) {
  runInThisContext(readFileSync(new URL(file, import.meta.url), 'utf8'), { filename: file });
}

const waves = spectrum();
const { terrain, pieces, wreck } = sanctuary();
const { floor } = reefHeights(pieces);
const residents = reefResidents(floor);
const fish = Array.from({ length: 5 }, (_, i) => reefFish(i));
const shapes = [humpback(), greenTurtle(), reefShark(), ...fish, terrain, wreck.mesh, ...pieces.map(p => p.mesh)];
for (const mesh of shapes) {
  assert(mesh.vertices.subarray(0, mesh.size * 13).every(Number.isFinite));
  assert(mesh.indices.subarray(0, mesh.count).every(k => k < mesh.size));
  const lod = mesh.distantIndices();
  assert(lod.length <= mesh.count && lod.every(k => k < mesh.size));
}

// Check both the neutral mesh proportions and the scaled animals in the water.
// Each vertex carries a local position in metres and a material ID at offset 11.
function bounds(mesh, axis, select = () => true) {
  let min = Infinity, max = -Infinity;
  const v = mesh.vertices;
  for (let i = 0; i < mesh.size * 13; i += 13) {
    if (!select(v[i], v[i + 11])) continue;
    min = Math.min(min, v[i + axis]);
    max = Math.max(max, v[i + axis]);
  }
  assert(min <= max);
  return { min, max, span: max - min };
}
function within(label, value, low, high) {
  assert(value >= low && value <= high, `${label} = ${value} outside [${low}, ${high}]`);
}
const [whaleMesh, turtleMesh, sharkMesh] = shapes;
const whaleLength = bounds(whaleMesh, 0).span;
const shell = (_, material) => material === 6;
const carapace = bounds(turtleMesh, 0, shell);
const sharkLength = bounds(sharkMesh, 0).span;
within('Humpback length', whaleLength, 13, 14.5);
within('Fluke span / length', bounds(whaleMesh, 2, x => x < -5).span / whaleLength, .32, .4);
within('Shell width / length', bounds(turtleMesh, 2, shell).span / carapace.span, .78, .89);
within('Head projection / shell length', (bounds(turtleMesh, 0).max - carapace.max) / carapace.span, .18, .25);
within('Flipper span / shell length', bounds(turtleMesh, 2).span / carapace.span, 1.55, 1.85);
within('Shark fin span / length', bounds(sharkMesh, 2).span / sharkLength, .32, .4);
within('Shark height / length', bounds(sharkMesh, 1).span / sharkLength, .21, .27);
const crossing = residents(24, [36, -9, 31]);
for (const p of crossing.turtles) within('Shell length', carapace.span * p[3], .8, 1.1);
for (const p of crossing.sharks) within('Shark length', sharkLength * p[3], 1.69, 2.01);
fish.forEach((mesh, i) => {
  const length = bounds(mesh, 0).span;
  for (const p of crossing.fish[i]) within('Schooling fish length', length * p[3], .08, .27);
});

const dot = (a, b) => a.reduce((sum, n, i) => sum + n * b[i], 0);
const distance = (a, b) => Math.hypot(...V3.sub(a, b));
const settings = { height: 1.35, swell: .85, pitch: -.098, yaw: 0, zoom: 1 };
const ship = wreck.mesh;
within('Length with bowsprit', bounds(ship, 0).span, 27, 30);
const flag = [];
let highest = -Infinity;
for (let i = 0; i < ship.size * 13; i += 13) {
  const w = wreckPoint(ship.vertices.subarray(i, i + 3));
  highest = Math.max(highest, w[1]);
  if (ship.vertices[i + 11] === 22) flag.push(w);
}
assert(highest < -1.4 && flag.length > 0, 'Expected a fully submerged ship with a flag');
for (const x of [-8, 0, 8]) {
  const [u, y, v] = wreckPoint([x, 0, 0]);
  assert(y < reefFloor(u, v), 'Keel must rest in the sand');
}
assert(whalePose(4.1).pos[1] > 4);
assert(whalePose(7.5).pos[1] < -3);

assert.equal(oceanTime(revealTime), revealTime);
assert.equal(oceanTime(impactTime), oceanTime(filmEnd));
assert.equal(filmFade(impactTime, false, false).title, 0);
assert.equal(filmFade(filmEnd, false, false).title, 1);
assert.equal(filmFade(filmEnd, false, false).scene, 0);
assert.equal(filmFade(filmEnd - .01, true, false).title, 0);
assert.equal(filmFade(0, true, true).scene, 0);
assert.equal(filmFade(1.1, true, true).scene, 1);

for (const aspect of [16 / 9, 1, 9 / 19.5]) {
  let previous, crossings = 0, submerged = false;
  for (let frame = 0; frame < 2400; frame++) {
    const t = frame / 24;
    const { eye, right, up, forward, whale, under, fov } = journey(waves, t, aspect, settings);
    if (previous) assert(distance(eye, previous) < .32, 'Camera jumped at ' + t);
    previous = eye;
    assert(Math.abs(dot(forward, up)) + Math.abs(dot(right, up)) + Math.abs(dot(right, forward)) < 1e-6);
    if (under !== submerged) {
      assert(t > 7 && t < 8);
      submerged = under;
      crossings++;
    }
    if (t >= 9 && t <= 16) assert(dot(V3.unit(V3.sub(whale.pos, eye)), forward) > .97);
    if (t === 23) assert(dot(V3.sub(whale.pos, eye), forward) < 0);
    if (!under) continue;
    assert(eye[1] > reefFloor(eye[0], eye[2]) + 1);
    if (frame % 12 !== 0) continue;
    const { sharks, turtles, fish } = residents(t, eye);
    assert(sharks.length === 5 && turtles.length === 3);
    assert(sharks.every(p => distance(eye, p) > 2));
    assert(turtles.every(p => distance(eye, p) > 1.2));
    const project = p => {
      const relative = V3.sub(p, eye);
      const depth = dot(relative, forward);
      assert(depth > 0);
      return [dot(relative, right) / (aspect * fov * depth), dot(relative, up) / (fov * depth)];
    };
    if (t === 33.5) {
      const shark = sharks[3];
      const ends = [-1.01, .69].map(x => project(V3.add(shark, V3.scale(shark.slice(4, 7), shark[3] * x))));
      within('Shark fraction of screen width', Math.abs(ends[1][0] - ends[0][0]) / 2, .51, .91);
      assert(ends.flat().every(n => Math.abs(n) < 1));
    }
    if (t === 44) assert(flag.every(p => project(p).every(n => Math.abs(n) < .97)));
    for (const group of [sharks, turtles, ...fish]) {
      assert(group.every(p => p.length === 16 && p.every(Number.isFinite)));
    }
    if (t === 24) assert(fish.every(group => group.length > 0));
  }
  assert.equal(crossings, 1);

  // The moving reunion must stay inside the short-axis crop while the
  // lens appears. Check both noses and flukes, including portrait screens.
  for (let s = revealTime; s < impactTime; s += 1 / 24) {
    const time = oceanTime(s);
    within('Ocean playback speed', (time - oceanTime(s - .01)) * 100, .099, 1.001);
    const { eye, forward, right, up, fov } = journey(waves, time, aspect, settings);
    const pair = reunionPoses(time);
    assert.equal(pair.length, 2);
    assert(pair[1][1] > pair[0][1] && distance(pair[0], pair[1]) > 3);
    within('Calf length', whaleLength * pair[1][3], 5, 6);
    for (const p of pair) {
      assert(p.length === 16 && p.every(Number.isFinite));
      for (const end of [-7.01, 6.72]) {
        const offset = V3.scale(p.slice(4, 7), p[3] * end);
        const v = V3.sub(V3.add(p, offset), eye);
        const depth = dot(v, forward);
        assert(depth > 0);
        const radial = Math.hypot(dot(v, right), dot(v, up)) / (2 * fov * depth * Math.min(1, aspect));
        within('Whale distance from center at ' + s, radial, 0, .46);
      }
    }
  }
}
console.log('Passed geometry, camera, wildlife, wreck and finale checks in landscape, square and portrait.');
