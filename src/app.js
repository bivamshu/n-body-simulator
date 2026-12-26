import { Simulation } from './physics.js'
import { scenes } from './scenes.js'

const $ = (id) => document.getElementById(id)
const canvas = $('space'), ctx = canvas.getContext('2d')
const TRAIL = 700

let scene, sim, hues, radii, trails, running = true
let view = { x: 0, y: 0, scale: 1 }
let drag = null, frames = 0, last = performance.now()

function load(id) {
  scene = scenes[id]
  const list = scene.make()
  hues = list.map((b) => b.hue)
  sim = new Simulation(list, scene)
  sizes()
  trails = list.map(() => [])
  view = { x: 0, y: 0, scale: Math.min(canvas.width, canvas.height) / 2 / scene.view }
  $('about').textContent = scene.about
  $('method').value = scene.method
  $('theta').value = sim.options.theta
  $('trails').checked = scene.trails
  $('speed').value = 1
  labels()
  history.replaceState(null, '', '#' + id)
}

function sizes() {
  const { m, n } = sim.bodies
  const big = Math.max(...m)
  radii = Array.from({ length: n }, (_, i) => n > 100 ? (m[i] > big / 2 && big > 20 * m[n - 1] ? 5 : 1.1) : 3 + 9 * Math.cbrt(m[i] / big))
}

function labels() {
  $('thetaValue').textContent = Number($('theta').value).toFixed(1)
  $('speedValue').textContent = Number($('speed').value).toFixed(1) + '×'
  $('theta').disabled = sim.method !== 'tree'
  $('play').textContent = running ? 'Pause' : 'Play'
}

function resize() {
  const s = devicePixelRatio || 1
  const old = Math.min(canvas.width, canvas.height)
  canvas.width = innerWidth * s; canvas.height = innerHeight * s
  view.scale *= Math.min(canvas.width, canvas.height) / old
}

const toScreen = (x, y) => [canvas.width / 2 + (x - view.x) * view.scale, canvas.height / 2 + (y - view.y) * view.scale]
function toWorld(e) {
  const s = devicePixelRatio || 1
  return [(e.clientX * s - canvas.width / 2) / view.scale + view.x, (e.clientY * s - canvas.height / 2) / view.scale + view.y]
}

function draw() {
  const { n, x, y } = sim.bodies, s = devicePixelRatio || 1
  ctx.globalCompositeOperation = 'source-over'
  ctx.fillStyle = '#070912'
  ctx.fillRect(0, 0, canvas.width, canvas.height)

  if ($('tree').checked && sim.tree) {
    ctx.strokeStyle = 'rgba(120,150,220,.22)'; ctx.lineWidth = 1
    for (const nd of sim.tree.nodes) {
      const [a, b] = toScreen(nd.cx - nd.half, nd.cy - nd.half)
      ctx.strokeRect(a, b, nd.half * 2 * view.scale, nd.half * 2 * view.scale)
    }
  }
  if ($('trails').checked) {
    ctx.lineWidth = 1.5 * s
    trails.forEach((t, i) => {
      for (let from = 0; from < t.length - 2; from += 70) {
        ctx.strokeStyle = `hsla(${hues[i]},85%,65%,${0.7 * (from + 70) / TRAIL})`
        ctx.beginPath()
        for (let k = from; k <= Math.min(from + 70, t.length - 2); k += 2) ctx.lineTo(...toScreen(t[k], t[k + 1]))
        ctx.stroke()
      }
    })
  }
  ctx.globalCompositeOperation = 'lighter'
  for (let i = 0; i < n; i++) {
    const [a, b] = toScreen(x[i], y[i]), r = radii[i] * s
    if (a < -20 || b < -20 || a > canvas.width + 20 || b > canvas.height + 20) continue
    if (r < 2 * s) {
      ctx.fillStyle = `hsla(${hues[i]},90%,72%,.8)`
      ctx.fillRect(a - r, b - r, r * 2, r * 2)
      continue
    }
    const glow = ctx.createRadialGradient(a, b, 0, a, b, r * 3)
    glow.addColorStop(0, `hsla(${hues[i]},95%,88%,1)`)
    glow.addColorStop(0.3, `hsla(${hues[i]},90%,65%,.9)`)
    glow.addColorStop(1, `hsla(${hues[i]},90%,50%,0)`)
    ctx.fillStyle = glow
    ctx.beginPath(); ctx.arc(a, b, r * 3, 0, 7); ctx.fill()
  }
  if (drag?.add) {
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5 * s
    ctx.beginPath(); ctx.moveTo(...toScreen(...drag.from)); ctx.lineTo(...toScreen(...drag.to)); ctx.stroke()
  }
}

function frame(now) {
  if (running) {
    // Speed changes how many steps are taken, never their size, so accuracy stays the same.
    const steps = Math.max(1, Math.round(scene.steps * $('speed').value))
    for (let k = 0; k < steps; k++) sim.step(scene.dt)
    if (sim.bodies.n <= 60) trails.forEach((t, i) => {
      t.push(sim.bodies.x[i], sim.bodies.y[i])
      if (t.length > TRAIL) t.splice(0, 2)
    })
  }
  draw()
  if (++frames === 30) {
    $('fps').textContent = Math.round(30000 / (now - last))
    $('count').textContent = sim.bodies.n.toLocaleString()
    $('time').textContent = sim.time.toFixed(1)
    $('drift').textContent = (sim.drift() * 100).toFixed(4) + '%'
    frames = 0; last = now
  }
  requestAnimationFrame(frame)
}

function addBody([x, y], [tx, ty]) {
  const list = sim.bodies.toList()
  const m = Number($('mass').value)
  list.push({ x, y, vx: (x - tx) * 1.5, vy: (y - ty) * 1.5, m })
  hues.push(Math.random() * 360); trails.push([])
  const { time } = sim
  // A new body can pass very close to another, which needs softening to stay accurate.
  sim.options.softening = Math.max(sim.options.softening, 0.05)
  sim.setBodies(list); sim.time = time
  sizes()
}

canvas.addEventListener('pointerdown', (e) => {
  canvas.setPointerCapture(e.pointerId)
  const from = toWorld(e)
  drag = { add: !e.shiftKey && e.button === 0, from, to: from }
})
canvas.addEventListener('pointermove', (e) => {
  if (!drag) return
  drag.to = toWorld(e)
  if (!drag.add) { view.x += drag.from[0] - drag.to[0]; view.y += drag.from[1] - drag.to[1] }
})
canvas.addEventListener('pointerup', () => { if (drag?.add) addBody(drag.from, drag.to); drag = null })
canvas.addEventListener('pointercancel', () => { drag = null })
canvas.addEventListener('contextmenu', (e) => e.preventDefault())
canvas.addEventListener('wheel', (e) => {
  e.preventDefault()
  const [x, y] = toWorld(e), k = Math.exp(-e.deltaY * 0.0012)
  view.scale *= k
  view.x = x - (x - view.x) / k; view.y = y - (y - view.y) / k
}, { passive: false })

const toggle = () => { running = !running; labels() }
$('play').onclick = toggle
$('reset').onclick = () => load($('scene').value)
$('scene').onchange = (e) => load(e.target.value)
$('speed').oninput = labels
$('theta').oninput = (e) => { sim.options.theta = Number(e.target.value); labels() }
$('method').onchange = (e) => { sim.method = e.target.value; sim.forces(); labels() }
addEventListener('resize', resize)
addEventListener('keydown', (e) => {
  if (e.target.matches('select, input, button')) return
  if (e.code === 'Space') { e.preventDefault(); toggle() }
  if (e.key === 'r') load($('scene').value)
})

for (const [id, s] of Object.entries(scenes)) $('scene').add(new Option(s.name, id))
canvas.width = innerWidth * (devicePixelRatio || 1); canvas.height = innerHeight * (devicePixelRatio || 1)
const first = scenes[location.hash.slice(1)] ? location.hash.slice(1) : 'galaxies'
$('scene').value = first
load(first)
requestAnimationFrame(frame)
