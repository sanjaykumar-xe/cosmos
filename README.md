# cosmos

Interactive 3D universe simulator built with **Vite** and **Three.js `0.160.0`**, organized as clean ES modules with lazy-loaded binary textures. Explore from Earth and orbiting spacecraft out through the Solar System, dwarf planets, nearby stars, Messier nebulae & clusters, black holes, galaxies, and the observable universe.

## Run Locally

```powershell
npm install
npm run dev       # local dev server with HMR
npm run build     # production build -> dist/
npm run preview   # preview production build locally
```

## Project Structure
- `index.html` — minimal HTML shell
- `src/styles.css` — monochrome Pure Cinema HUD styling
- `src/core/constants.js` — astronomical constants, orbital elements, planet & constellation definitions
- `src/core/math.js` — coordinate transforms, Kepler solver, formatting helpers
- `src/core/shaders.js` — shared GLSL shader chunks
- `src/data/tours.js` — curated tour routes & size comparison presets
- `src/ui/tours.js` — multi-tour picker, transport bar, and dynamic planet-system tours
- `src/ui/compare.js` — true-proportional Size Comparison canvas modal
- `src/main.js` — Three.js renderer, scene builders, lazy texture loader, Quality toggle, HUD & render loop
- `public/data/catalog.js` & `public/textures/` — static catalog and lazy-loaded binary `.jpg`/`.png` textures

## Highlights
- **Logarithmic scale** from planetary (`10⁶ m`) to observable universe (`10²⁷·¹ m`)
- **Solar System & dwarf planets**: Mercury–Neptune (Saturn, Uranus & Neptune rings), Pluto, Ceres, triaxial Haumea, Makemake, Eris, major moons, Asteroid & Kuiper Belts, Oort Cloud, and 4 comets
- **Spacecraft**: ISS (Earth orbit), JWST (Sun–Earth L2), Voyager 1 & Voyager 2 (live hyperbolic trajectories)
- **Deep space**: 544 deduplicated HYG/Messier catalog objects with magnitude-scaled glow stars, layered nebulae & clusters, ray-marched nebulae & black holes (Sagittarius A*, Cygnus X-1, M87*), galaxies, clusters, and cosmic web
- **Controls & tools**: Constellations (`C`), Ecliptic/Galactic grids (`G`), Size Comparison overlay, 7 curated tours (34-stop Grand Tour, Planets, Dwarfs, Moons, Spacecraft, Deep Space, Galaxies & Web) plus planet-system mini-tours, Quality toggle (`Auto` / `Lite` / `High`), Hide HUD (`H`), PNG Screenshot, live `Light time from Earth`, and shareable URL hash state

## Sources
- HYG star database v4.1
- d3-celestial Messier list (approximate distances)
- Moon counts: NASA Space Place 2026
