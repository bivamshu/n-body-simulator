# N-body simulator

Gravity in the browser: colliding galaxies, planets, and three-body orbits. Plain JavaScript with no dependencies.

![Two galaxies colliding](docs/galaxies.png)

| Planets | Figure eight |
| --- | --- |
| ![A star with six planets](docs/planets.png) | ![Three bodies on a figure-eight orbit](docs/eight.png) |

## Run it

```
python -m http.server 8000
```

Then open http://localhost:8000. Drag back and let go to launch a new body, scroll to zoom, Shift-drag to move, and press Space to pause.

## How it works

- **Forces** come from every pair of bodies, or from a [Barnes-Hut](https://en.wikipedia.org/wiki/Barnes%E2%80%93Hut_simulation) quadtree with quadrupole terms. The tree treats a distant group as one body, so the work grows as about n log n and not n². Tick "Show the tree" to see it.
- **Motion** uses leapfrog integration. Its energy error stays bounded, so orbits don't slowly spiral in or out.
- **Close passes** are softened: below a small distance, gravity stops growing. Without this, two bodies that nearly touch would need impossibly small steps.
- **Energy drift** is shown live. Real gravity conserves energy, so this is how far the simulation can be trusted.

The simulation is in `src/physics.js`, the starting positions in `src/scenes.js`, and the screen in `src/app.js`.

## Tests

`npm test` (Node 20 or later) checks the inverse square law, a Kepler period, the known period of the figure eight, momentum, tree accuracy against exact forces, and that every scene keeps its energy.
