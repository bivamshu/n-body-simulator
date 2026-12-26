// Gravity between point masses, in 2D. Units are arbitrary, with G = 1 unless a scene says otherwise.
// Bodies live in flat typed arrays so tens of thousands of force sums per frame stay cheap.

export class Bodies {
  constructor(list = []) {
    this.n = list.length
    for (const k of ['x', 'y', 'vx', 'vy', 'ax', 'ay', 'm']) this[k] = new Float64Array(this.n)
    list.forEach((b, i) => {
      this.x[i] = b.x; this.y[i] = b.y
      this.vx[i] = b.vx ?? 0; this.vy[i] = b.vy ?? 0
      this.m[i] = b.m ?? 1
    })
  }

  toList() {
    return Array.from({ length: this.n }, (_, i) => ({ x: this.x[i], y: this.y[i], vx: this.vx[i], vy: this.vy[i], m: this.m[i] }))
  }
}

/** Every pair, exactly. O(n²), but uses Newton's third law so each pair is visited once. */
export function directForces(b, { G = 1, softening = 0 } = {}) {
  const { n, x, y, ax, ay, m } = b
  const e2 = softening * softening
  ax.fill(0); ay.fill(0)
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const dx = x[j] - x[i], dy = y[j] - y[i]
      const r2 = dx * dx + dy * dy + e2
      if (r2 === 0) continue
      const k = G / (r2 * Math.sqrt(r2))
      ax[i] += k * m[j] * dx; ay[i] += k * m[j] * dy
      ax[j] -= k * m[i] * dx; ay[j] -= k * m[i] * dy
    }
  }
}

const MAX_DEPTH = 40

/**
 * A Barnes-Hut quadtree. Far-away groups of bodies are treated as one body at their centre of mass, with a
 * quadrupole correction for the group's shape, which takes the work per step from O(n²) to about O(n log n).
 */
export class QuadTree {
  constructor(b) {
    this.b = b
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
    for (let i = 0; i < b.n; i++) {
      x0 = Math.min(x0, b.x[i]); x1 = Math.max(x1, b.x[i])
      y0 = Math.min(y0, b.y[i]); y1 = Math.max(y1, b.y[i])
    }
    this.nodes = []
    const half = Math.max(x1 - x0, y1 - y0, 1e-9) / 2 * 1.0001
    this.root = this.node((x0 + x1) / 2, (y0 + y1) / 2, half)
    for (let i = 0; i < b.n; i++) this.insert(this.root, i, 0)
    if (b.n) this.summarise(this.root)
  }

  node(cx, cy, half) {
    const nd = { cx, cy, half, m: 0, mx: 0, my: 0, qxx: 0, qxy: 0, qyy: 0, kids: null, items: [] }
    this.nodes.push(nd)
    return nd
  }

  child(nd, i) {
    const right = this.b.x[i] >= nd.cx, down = this.b.y[i] >= nd.cy
    const q = (right ? 1 : 0) + (down ? 2 : 0)
    if (!nd.kids[q]) {
      const h = nd.half / 2
      nd.kids[q] = this.node(nd.cx + (right ? h : -h), nd.cy + (down ? h : -h), h)
    }
    return nd.kids[q]
  }

  insert(nd, i, depth) {
    while (true) {
      if (!nd.kids) {
        // Bodies in the same place can't be split apart, so past MAX_DEPTH they share a leaf.
        if (nd.items.length === 0 || depth >= MAX_DEPTH) { nd.items.push(i); return }
        const old = nd.items
        nd.items = []
        nd.kids = [null, null, null, null]
        for (const j of old) this.child(nd, j).items.push(j)
      }
      nd = this.child(nd, i)
      depth++
    }
  }

  summarise(nd) {
    const { x, y, m } = this.b
    let mass = 0, mx = 0, my = 0
    if (nd.kids) {
      for (const k of nd.kids) {
        if (!k) continue
        this.summarise(k)
        mass += k.m; mx += k.m * k.mx; my += k.m * k.my
      }
    } else {
      for (const i of nd.items) { mass += m[i]; mx += m[i] * x[i]; my += m[i] * y[i] }
    }
    nd.m = mass
    nd.mx = mass ? mx / mass : nd.cx
    nd.my = mass ? my / mass : nd.cy

    // The quadrupole: how the mass is spread about its centre. qxx, qxy and qyy of 3dd - d�.
    let qxx = 0, qxy = 0, qyy = 0
    const spread = (w, dx, dy) => {
      const d2 = dx * dx + dy * dy
      qxx += w * (3 * dx * dx - d2); qxy += w * 3 * dx * dy; qyy += w * (3 * dy * dy - d2)
    }
    if (nd.kids) {
      for (const k of nd.kids) {
        if (!k) continue
        qxx += k.qxx; qxy += k.qxy; qyy += k.qyy
        spread(k.m, k.mx - nd.mx, k.my - nd.my)
      }
    } else for (const i of nd.items) spread(m[i], x[i] - nd.mx, y[i] - nd.my)
    nd.qxx = qxx; nd.qxy = qxy; nd.qyy = qyy
  }
}

/** Barnes-Hut forces. theta is the accuracy: 0 is exact, about 0.5 to 0.8 is usual. */
export function treeForces(b, { G = 1, softening = 0, theta = 0.6 } = {}) {
  const tree = new QuadTree(b)
  const { x, y, m, ax, ay } = b
  const e2 = softening * softening, t2 = theta * theta
  const stack = []
  for (let i = 0; i < b.n; i++) {
    let sx = 0, sy = 0
    stack.length = 0
    stack.push(tree.root)
    while (stack.length) {
      const nd = stack.pop()
      if (!nd.kids) {
        for (const j of nd.items) {
          if (j === i) continue
          const dx = x[j] - x[i], dy = y[j] - y[i]
          const r2 = dx * dx + dy * dy + e2
          if (r2 === 0) continue
          const k = G * m[j] / (r2 * Math.sqrt(r2))
          sx += k * dx; sy += k * dy
        }
        continue
      }
      const dx = nd.mx - x[i], dy = nd.my - y[i]
      const d2 = dx * dx + dy * dy
      const size = nd.half * 2
      const inside = Math.abs(x[i] - nd.cx) <= nd.half && Math.abs(y[i] - nd.cy) <= nd.half
      if (!inside && size * size < t2 * d2) {
        const r2 = d2 + e2
        const r5 = r2 * r2 * Math.sqrt(r2)
        const qx = nd.qxx * dx + nd.qxy * dy, qy = nd.qxy * dx + nd.qyy * dy
        const k = G * (nd.m * r2 + 2.5 * (qx * dx + qy * dy) / r2) / r5
        sx += k * dx - G * qx / r5; sy += k * dy - G * qy / r5
      } else {
        for (const k of nd.kids) if (k) stack.push(k)
      }
    }
    ax[i] = sx; ay[i] = sy
  }
  return tree
}

export class Simulation {
  constructor(list, { G = 1, softening = 0, theta = 0.6, method = 'direct' } = {}) {
    this.options = { G, softening, theta }
    this.method = method
    this.time = 0
    this.setBodies(list)
  }

  setBodies(list) {
    this.bodies = new Bodies(list)
    this.forces()
    this.startEnergy = this.energy().total
  }

  forces() {
    this.tree = this.method === 'tree' ? treeForces(this.bodies, this.options) : (directForces(this.bodies, this.options), null)
  }

  /** Leapfrog (kick-drift-kick). Unlike Euler or RK4 its energy error stays bounded, so orbits don't spiral. */
  step(dt) {
    const { n, x, y, vx, vy, ax, ay } = this.bodies
    const h = dt / 2
    for (let i = 0; i < n; i++) {
      vx[i] += ax[i] * h; vy[i] += ay[i] * h
      x[i] += vx[i] * dt; y[i] += vy[i] * dt
    }
    this.forces()
    for (let i = 0; i < n; i++) { vx[i] += ax[i] * h; vy[i] += ay[i] * h }
    this.time += dt
  }

  energy() {
    const { n, x, y, vx, vy, m } = this.bodies
    const { G, softening } = this.options
    let kinetic = 0, potential = 0
    for (let i = 0; i < n; i++) {
      kinetic += 0.5 * m[i] * (vx[i] ** 2 + vy[i] ** 2)
      for (let j = i + 1; j < n; j++) {
        const r = Math.sqrt((x[j] - x[i]) ** 2 + (y[j] - y[i]) ** 2 + softening ** 2)
        if (r > 0) potential -= G * m[i] * m[j] / r
      }
    }
    return { kinetic, potential, total: kinetic + potential }
  }

  /** How far total energy has moved since the start, as a fraction. */
  drift() {
    return this.startEnergy === 0 ? 0 : (this.energy().total - this.startEnergy) / Math.abs(this.startEnergy)
  }

  momentum() {
    const { n, vx, vy, m } = this.bodies
    let px = 0, py = 0
    for (let i = 0; i < n; i++) { px += m[i] * vx[i]; py += m[i] * vy[i] }
    return { px, py }
  }
}
