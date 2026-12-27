# Vanta Cruiser

A one-screen hero site: a custom cruiser, modelled entirely in code with Three.js, rides into
a dark studio, comes apart part by part as you scroll, with the real specification of every
part, and goes back together. By DevByMaxon.

![Vanta Cruiser in the studio](public/og-image.jpg)

## What happens on the page

1. **Loader.** A copper line and a counter follow the real loading progress; a light runs
   along the line, and a note says that the first launch takes a little longer.
2. **Drive-in.** The bike rolls in out of the dark under a headlight flash; the wheels, discs
   and belt turn with the road and the fork dives as it brakes.
3. **Disassembly.** The scroll takes the bike apart layer by layer into 35 objects. Each one
   is labelled with its real specification, and a parts list follows along.
4. **Exploded view.** The camera circles the parts; the mouse can turn the view.
5. **Reassembly.** The parts return in reverse order and the headlight flashes again.
6. **Final screen.** The bike in profile under a dimmed light, the call to action, the
   author's nickname and an Upwork button.
7. **Ride-off.** Further down, the bike rides off and drives in again.

With `prefers-reduced-motion` the camera does not orbit and the sequence is shorter. On
touch-only devices WebGL is not started: a still frame of the bike and a notice ask to open
the page on a laptop or PC, and the 3D scene is not even downloaded. A desktop window below
1024 px gets the same frame and a notice to make the window wider; once it is, the scene
starts. If the scene fails to load, a notice says so instead of the loader. A browser that
draws WebGL without a graphics card is asked to turn hardware acceleration on, and a scene
that loses its WebGL context for good asks to reload the page.

## How it is built

- **Model.** Every part is generated in code: one module per part in `src/bike/parts/`, each
  exporting `createX(): THREE.Group`. No model files are loaded. The whole bike stays under
  700k triangles; repeated parts are instanced.
- **Look.** `MeshPhysicalMaterial` surfaces, a procedural studio environment through PMREM,
  ambient occlusion, bloom, depth of field and AgX tone mapping (`postprocessing`).
- **Motion.** One GSAP master timeline driven by the scroll (Lenis smoothing).
- **Quality.** Three tiers (`high`, `medium`, `low`) with an adaptive pixel ratio. A
  frame rate below 50 FPS for 10 seconds in a row steps the tier down by one, never back up;
  the device remembers the tier for 7 days, then measures again.
- **Privacy.** The browser only talks to the site's own domain: the font and scripts are
  served from it, the studio environment is generated in code, a Content-Security-Policy
  enforces it, and there is no analytics, no cookies and no sound. The only thing stored is
  the quality tier a slow device stepped down to, with its date, in `localStorage`.

Stack: Vite, TypeScript (strict, no framework), Three.js, postprocessing, GSAP, Lenis;
Vitest for logic and Playwright for screenshots of the scene.

## Getting started

Requires Node.js 26 and npm.

```sh
npm ci
npm run dev        # http://localhost:5173
```

| Command             | What it does                                       |
| ------------------- | -------------------------------------------------- |
| `npm run dev`       | Development server with a stats panel and a GUI    |
| `npm run build`     | Type check and production build into `dist/`       |
| `npm run preview`   | Serves the build on http://localhost:4173          |
| `npm run typecheck` | TypeScript check                                   |
| `npm run lint`      | ESLint                                             |
| `npm run format`    | Prettier                                           |
| `npm run test`      | Unit tests (Vitest)                                |
| `npm run test:e2e`  | Builds, serves and runs the Playwright scene suite |
| `npm run perf`      | Frame-rate probe per quality tier (Playwright)     |
| `npm run previews`  | Before / after sheets of past stages               |

The end-to-end suite needs Playwright's Chromium, Firefox and WebKit
(`npx playwright install chromium firefox webkit`) and runs best on a machine with a GPU;
Firefox and WebKit run the smoke test only (`e2e/smoke.spec.ts`). The suite writes its
preview images to `docs/previews/`. It always builds and serves afresh, so stop a running
`npm run preview` first (port 4173). The frame-rate probe and the sheets of past stages,
which are drawn from images kept in `docs/previews/` and check no code, run on their own.

CI (`.github/workflows/ci.yml`) runs the type check, ESLint, the unit tests and the build
on every push and pull request; the end-to-end suite stays local, as it needs a GPU.

### URL parameters

For QA and screenshots:

| Parameter       | Effect                                                                                   |
| --------------- | ---------------------------------------------------------------------------------------- |
| `?quality=low`  | Locks the quality tier: `high`, `medium` or `low`                                        |
| `?view=profile` | A still of the assembled bike from a named camera view, no text (`src/config/camera.ts`) |
| `?scrollAt=0.5` | A still of the scroll scene at a share of its length, 0 to 1                             |
| `?introAt=2`    | A still of the drive-in at a time in seconds; past its end, of the studio turning light  |
| `?driveOutAt=1` | A still of the ride-off at a time in seconds                                             |

## Project layout

```
src/
  bike/parts/     one module per part
  bike/           assembly points and explode vectors (assembly.ts), materials, layout
  animation/      drive-in, scroll timeline, ride-off, drag orbit
  scene/          lights, studio backdrop, environment, post-processing
  core/           renderer, loop, quality tiers, scroll, device checks
  ui/             loader, hero text, labels, parts list, final screen
  config/         every number for animation, camera and light
  data/           all site text: copy.ts and specs.ts
  styles/         tokens.css holds every colour and font
e2e/              Playwright specs and preview images
public/           font (Archivo, SIL Open Font License), favicons, social image
```

## Before launch

The author's details live in one place, `AUTHOR` at the top of `src/data/copy.ts`:

- `nickname` (DevByMaxon): shown under the hero title, on the final screen and in the page
  title; `index.html` repeats it in `<title>` and `<meta name="author">`, and a unit test
  keeps them equal;
- `upworkUrl`: the profile the Upwork button opens; still the `{{UPWORK_URL}}` placeholder.

Until the Upwork link is filled in, a build on Vercel stops with an error that names it;
local builds, the dev server and the tests work with the placeholder.

## Deploy on Vercel

1. Import the repository into Vercel. `vercel.json` sets the build (`npm ci`,
   `npm run build`, output `dist`), long caching for the hashed assets and the security
   headers; Node.js 26 comes from `engines` in `package.json`.
2. Keep **Automatically expose System Environment Variables** on (the default). The build
   reads `VERCEL_PROJECT_PRODUCTION_URL` to write the tags with absolute URLs: `og:url`,
   `<link rel="canonical">` and `og:image` with its size and description; local builds
   leave them out.
3. After adding a custom domain, redeploy so the link preview tags point at it.

`npm run preview` serves the build with the same headers as Vercel, so the end-to-end suite
checks it under the production Content-Security-Policy.
