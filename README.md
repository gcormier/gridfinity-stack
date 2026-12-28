# Gridfinity Stack

Generates a stack of Gridfinity baseplates as a 3MF: PETG plates with a single PLA layer between them, so the whole stack prints in one job and peels apart. Plates join with peanut connectors pressed in from underneath.

**Use it here: https://gcormier.github.io/gridfinity-stack/**

Everything runs in the browser. There is no build step and no server.

## Options

- Grid size, up to whatever fits the bed
- Stack height, 1 to 20 plates
- Elephant ears on the bottom plate's corners
- Bambu Lab P2S (a full project with settings) or any other bed size (geometry plus per-part settings)

The prime tower goes in the cell nearest the middle of the grid.

## Development

```
node --test                          # geometry and template checks, Node 22+
python3 -m http.server -d site       # then open http://localhost:8000
```

- `site/generator.js` builds the geometry and writes the 3MF
- `site/worker.js` runs it off the main thread
- `site/template/p2s.json` holds the P2S project settings
- `site/vendor/` is [Manifold](https://github.com/elalish/manifold) 4.0.0 (Apache-2.0)

Pushing to `main` runs the tests and deploys to GitHub Pages.

### About the P2S settings

Both filaments have their softening temperature set to 55 °C so the P2S starts in its warm-air recirculation mode. This also hides Bambu Studio's warning about a bed that is too hot for PLA.

## Credits

The meshes are generated from scratch and contain no geometry from other models. The ideas came from:

- [Gridfinity Lightweight Stackable Base Plates](https://makerworld.com/en/models/1927235) by DJR Engineering: peanut interlock, solid plates, single flush separator layer
- [gridfinity-base-stacker](https://github.com/vit-ka/gridfinity-base-stacker) by vit-ka: turning over every second plate, PETG against PLA
- [GridFlock](https://github.com/yawkat/gridflock) by Jonas Konrad, and the [lightweight remix](https://makerworld.com/en/models/3270233-gridflock-lightweight-lockable-gridfinity-plates) by appleguru: stacked printing and a second-filament separator in a generator
- [openGrid lite stack multi material](https://makerworld.com/models/1202049), a remix of BlackjackDuck's openGrid lite: extra separator flow, matched bed temperature
- [16-high baseplate stack](https://www.printables.com/model/1023598-gridfinity-baseplate-stack-16-high-for-bambu-with) by Filipe Laíns, from Joe Malovich's 4-high original
- [Gridfinity](https://gridfinity.xyz) by Zack Freedman

`p2s.json` is derived from the profiles that ship with [Bambu Studio](https://github.com/bambulab/BambuStudio) (AGPL-3.0). None of the people above are involved in or endorse this project.
