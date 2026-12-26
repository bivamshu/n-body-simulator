import test from 'node:test'
import assert from 'node:assert/strict'
import { Bodies, Simulation, directForces, treeForces } from '../src/physics.js'
import { random, scenes } from '../src/scenes.js'

const cloud = (n, seed = 1) => {
  const r = random(seed)
  return Array.from({ length: n }, () => ({ x: r() * 10 - 5, y: r() * 10 - 5, m: 0.5 + r() }))
}

/** Root-mean-square difference between tree and exact forces, as a fraction. */
function treeError(list, theta) {
  const a = new Bodies(list), b = new Bodies(list)
  directForces(a, { softening: 0.05 }); treeForces(b, { softening: 0.05, theta })
  let diff = 0, size = 0
  for (let i = 0; i < a.n; i++) {
    diff += (a.ax[i] - b.ax[i]) ** 2 + (a.ay[i] - b.ay[i]) ** 2
    size += a.ax[i] ** 2 + a.ay[i] ** 2
  }
  return Math.sqrt(diff / size)
}

test('two bodies pull each other by the inverse square law', () => {
  const b = new Bodies([{ x: 0, y: 0, m: 2 }, { x: 3, y: 4, m: 10 }])
  directForces(b)
  assert.ok(Math.abs(Math.hypot(b.ax[0], b.ay[0]) - 10 / 25) < 1e-12)
  assert.ok(Math.abs(Math.hypot(b.ax[1], b.ay[1]) - 2 / 25) < 1e-12)
})

test('a circular orbit comes back after one Kepler period', () => {
  const M = 1000, r = 2
  const s = new Simulation([{ x: 0, y: 0, m: M }, { x: r, y: 0, vy: Math.sqrt(M / r), m: 1e-9 }])
  const period = 2 * Math.PI * Math.sqrt(r ** 3 / M), steps = 5000
  for (let i = 0; i < steps; i++) s.step(period / steps)
  assert.ok(Math.hypot(s.bodies.x[1] - r, s.bodies.y[1]) < 1e-4)
})

test('the figure eight repeats after its known period', () => {
  const s = new Simulation(scenes.eight.make()), start = s.bodies.toList()
  const period = 6.32591398, steps = 6000
  for (let i = 0; i < steps; i++) s.step(period / steps)
  s.bodies.toList().forEach((b, i) => assert.ok(Math.hypot(b.x - start[i].x, b.y - start[i].y) < 1e-3))
})

test('exact forces keep momentum', () => {
  const s = new Simulation(cloud(40), { softening: 0.05 })
  for (let i = 0; i < 300; i++) s.step(0.005)
  const { px, py } = s.momentum()
  assert.ok(Math.hypot(px, py) < 1e-10)
})

test('the tree is exact at angle 0, and gets worse as the angle grows', () => {
  const list = cloud(400)
  assert.ok(treeError(list, 0) < 1e-12)
  const [fine, coarse] = [treeError(list, 0.3), treeError(list, 1)]
  assert.ok(fine < 0.001, `error ${fine}`)
  assert.ok(coarse < 0.02 && coarse > fine, `error ${coarse}`)
})

test('bodies in the same place do not break the tree', () => {
  const b = new Bodies([{ x: 1, y: 1 }, { x: 1, y: 1 }, { x: 1, y: 1 }, { x: 5, y: 5 }])
  treeForces(b)
  assert.ok([...b.ax, ...b.ay].every(Number.isFinite))
})

test('one body, or none, is fine', () => {
  for (const method of ['direct', 'tree']) for (const list of [[], [{ x: 0, y: 0, vx: 1 }]]) {
    const s = new Simulation(list, { method })
    s.step(1)
    if (list.length) assert.equal(s.bodies.x[0], 1)
  }
})

// The step size each scene ships with has to be small enough for it.
for (const [id, limit] of Object.entries({ eight: 1e-5, planets: 1e-4, chaos: 0.01, galaxies: 0.005, collapse: 0.001 })) {
  test(`the ${id} scene keeps its energy`, () => {
    const scene = scenes[id], s = new Simulation(scene.make(), scene)
    const steps = s.bodies.n > 100 ? Math.round(3 / scene.dt) : scene.steps * 1200
    for (let i = 0; i < steps; i++) s.step(scene.dt)
    assert.ok(Math.abs(s.drift()) < limit, `drift ${s.drift()}`)
  })
}

test('a body thrown into the figure eight does not blow up', () => {
  const scene = scenes.eight
  for (const [x, y] of [[0.5, -0.3], [0.8, 0.1], [-0.2, 0.4]]) {
    const s = new Simulation([...scene.make(), { x, y, vx: 0.2, vy: -0.1, m: 1 }], { ...scene, softening: 0.05 })
    for (let i = 0; i < 12000; i++) s.step(scene.dt)
    assert.ok(Math.abs(s.drift()) < 0.01, `drift ${s.drift()}`)
  }
})
