# cosmos

Interactive 3D universe simulator built with Three.js `0.160.0` (vendored locally for 100% offline use). Explore from Earth and orbiting spacecraft out through the Solar System, dwarf planets, nearby stars, Messier nebulae & clusters, black holes, galaxies, and the observable universe.

## Run Locally

Keep all folders together (`vendor/`, `data/`, and `textures/`) and serve over a local HTTP server (required for ES module import maps):

```powershell
# PowerShell / any static server
npx serve .
# or Python
python -m http.server 8080
```

Then open `http://localhost:8080/` in a WebGL2-capable browser.

## Highlights
- **Logarithmic scale** from planetary (`10⁶ m`) to observable universe (`10²⁷·¹ m`)
- **Solar System & dwarf planets**: Mercury–Neptune (Saturn, Uranus & Neptune rings), Pluto, Ceres, triaxial Haumea, Makemake, Eris, major moons, Asteroid & Kuiper Belts, Oort Cloud, and 4 comets
- **Spacecraft**: ISS (Earth orbit), JWST (Sun–Earth L2), Voyager 1 & Voyager 2 (live hyperbolic trajectories)
- **Deep space**: 544 deduplicated HYG/Messier catalog objects with magnitude-scaled glow stars, layered nebulae & clusters, ray-marched nebulae & black holes (Sagittarius A*, Cygnus X-1, M87*), galaxies, clusters, and cosmic web
- **Controls & tools**: Constellations (`C`), Ecliptic/Galactic grids (`G`), Size Comparison overlay, 23-stop Grand Tour with transport bar, Hide HUD (`H`), PNG Screenshot, live `Light time from Earth`, and shareable URL hash state

## Sources
- HYG star database v4.1
- d3-celestial Messier list (approximate distances)
- Moon counts: NASA Space Place 2026
