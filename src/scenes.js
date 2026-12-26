// Starting positions. Each scene returns bodies and the settings that suit it.

/** Small seeded generator (mulberry32), so a scene is the same every time. */
export function random(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** A disc of light bodies on circular orbits round a heavy centre. */
function galaxy(rng, { x, y, vx, vy, n, radius, core, spin, softening }) {
  const out = [{ x, y, vx, vy, m: core, hue: 45 }]
  const each = core * 0.15 / n
  for (let i = 0; i < n; i++) {
    const r = radius * (0.12 + 0.88 * Math.sqrt(rng()))
    const a = rng() * Math.PI * 2
    const inside = core + each * n * (r / radius) ** 2
    const v = Math.sqrt(inside * r * r / (r * r + softening * softening) ** 1.5) * spin
    out.push({ x: x + r * Math.cos(a), y: y + r * Math.sin(a), vx: vx - v * Math.sin(a), vy: vy + v * Math.cos(a), m: each, hue: spin > 0 ? 205 : 330 })
  }
  return out
}

export const scenes = {
  galaxies: {
    name: 'Galaxy collision',
    about: 'Two spinning discs meet. The tails are flung out by tides.',
    view: 9, dt: 0.01, steps: 2, softening: 0.3, theta: 0.8, method: 'tree', trails: false,
    make() {
      const rng = random(7), softening = 0.3
      return [
        ...galaxy(rng, { x: -3, y: -1.1, vx: 0.75, vy: 0.12, n: 900, radius: 2.1, core: 10, spin: 1, softening }),
        ...galaxy(rng, { x: 3, y: 1.1, vx: -0.75, vy: -0.12, n: 900, radius: 2.1, core: 10, spin: -1, softening }),
      ]
    },
  },
  eight: {
    name: 'Figure eight',
    about: 'Three equal masses chasing each other round one curve (Chenciner and Montgomery, 2000).',
    view: 1.6, dt: 0.001, steps: 12, softening: 0, method: 'direct', trails: true,
    make: () => [
      { x: -0.97000436, y: 0.24308753, vx: 0.466203685, vy: 0.43236573, m: 1, hue: 200 },
      { x: 0.97000436, y: -0.24308753, vx: 0.466203685, vy: 0.43236573, m: 1, hue: 40 },
      { x: 0, y: 0, vx: -0.93240737, vy: -0.86473146, m: 1, hue: 330 },
    ],
  },
  planets: {
    name: 'Planets',
    about: 'A star and six planets. The outer ones take longer to go round, as Kepler found.',
    view: 7, dt: 0.001, steps: 12, softening: 0, method: 'direct', trails: true,
    make() {
      const M = 20
      const planets = [[0.7, 0.001, 30], [1.15, 0.004, 45], [1.7, 0.005, 200], [2.4, 0.002, 10], [3.9, 0.12, 35], [5.6, 0.05, 50]]
      const out = planets.map(([r, m, hue], i) => {
        const a = i * 2.1, v = Math.sqrt((M + m) / r)
        return { x: r * Math.cos(a), y: r * Math.sin(a), vx: -v * Math.sin(a), vy: v * Math.cos(a), m, hue }
      })
      // The star moves a little too, so the whole system stays put.
      const px = out.reduce((s, b) => s + b.m * b.vx, 0), py = out.reduce((s, b) => s + b.m * b.vy, 0)
      return [{ x: 0, y: 0, vx: -px / M, vy: -py / M, m: M, hue: 48 }, ...out]
    },
  },
  chaos: {
    name: 'Three-body chaos',
    about: 'The Pythagorean problem: masses 3, 4 and 5 let go from rest. One is thrown out in the end.',
    view: 6, dt: 0.0002, steps: 50, softening: 0.01, method: 'direct', trails: true,
    make: () => [
      { x: 1, y: 3, m: 3, hue: 200 }, { x: -2, y: -1, m: 4, hue: 40 }, { x: 1, y: -1, m: 5, hue: 330 },
    ],
  },
  collapse: {
    name: 'Collapsing cloud',
    about: 'A still cloud falls in on itself, bounces and settles into a cluster.',
    view: 5, dt: 0.004, steps: 2, softening: 0.08, method: 'direct', trails: false,
    make() {
      const rng = random(3), n = 1200
      return Array.from({ length: n }, () => {
        const r = 3 * Math.sqrt(rng()), a = rng() * Math.PI * 2
        return { x: r * Math.cos(a), y: r * Math.sin(a), vx: -0.12 * r * Math.sin(a), vy: 0.12 * r * Math.cos(a), m: 12 / n, hue: 180 + 60 * rng() }
      })
    },
  },
}
