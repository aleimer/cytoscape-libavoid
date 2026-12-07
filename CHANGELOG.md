# Changelog

## Unreleased

### Tests

- Every module in `src/` now has a unit spec (except `routing-backend.ts`, which
  only declares an interface). New: `RouteScheduler`, `EdgeStyler`,
  `LibavoidRouting`, `RouteGeometry`, `separateOverlaps`, `findDetours`,
  `centreWidestEdges`, `LibavoidSession`, `loadLibavoid`, the libavoid names in
  `api.ts`, `EdgeRouter` and the exports and `cy.libavoid()` of `index.ts`.
  That is 151 specs, up from 81.
- The specs still run without libavoid.wasm. `test/fake-libavoid.spec.ts` stands
  in for libavoid: it records what the plugin sets and routes each connector as
  an L between its pins. `loadLibavoid` is tested with libavoid-js's loader
  stubbed.
- Newly covered: the raw `routingParameters` / `routingOptions` reach libavoid
  and override the plugin's own values, a failed load is retried, `refresh()`
  waits for the run in flight, and the routing names in `api.ts` match
  libavoid-js's enums (checked by the type check).

## 2.0.0 (2026-12-07)

Needs libavoid-js 0.5.0, the first stable 0.5 release; it replaces
0.5.0-beta.5. Options, events and routes are unchanged (`bench/quality`
gives the same numbers), and routing is about 20 % faster (`bench/perf`,
size M: 120 ms instead of 150 ms).

### Breaking changes

The Web Worker support is gone; routing always runs in the page's thread.

| before | now |
|---|---|
| `worker` option, `src/routing.worker.ts` | removed; drop the option. `dragRouteInterval: 'auto'` keeps dragging smooth on large graphs, `detourCrowdedAreas: false` halves the run time |
| `WorkerRouter`, `RoutingWorker` exported from `index.ts`; `src/worker/` | removed; route without Cytoscape with `EdgeRouter` |
| `RoutingBackend.blocksThread` | removed: the only backend, `LocalRouter`, always routes in this thread |
| `pickRoutingOptions()` (`routing/options.ts`) | removed, it was only needed to post options to the worker |
| `RoutingBackend`, `RouteResult` exported from `index.ts` | no longer exported: nothing outside the plugin can use them, there is no option to pass a backend; import them from `routing/routing-backend.ts` if needed |
| `LibavoidRouting` exported as a class from `index.ts` | exported as a type only: create it with `cy.libavoid()`, so a graph has at most one instance styling its edges. `import type { LibavoidRouting }` keeps working |

The demo has no "Worker" checkbox (`?worker=1`) and the Angular bench no
`worker` setting and no worker runs any more.

### Changed

- Uses libavoid-js 0.5.0, whose API differs from the betas: the router owns
  what is added to it (`router.addShape`, `shape.addPin`,
  `router.addConnector`), connector ends and checkpoints are plain objects,
  routes are plain arrays and enum members are plain numbers. Only
  `src/libavoid/` changed; `LibavoidSession` keeps its methods.
- The exported `Avoid` type is now libavoid-js's own; its typings are complete,
  so `src/libavoid/libavoid-js.d.ts` is gone and `api.ts` re-exports them.
- libavoid is built from `Aksem/adaptagrams` v1.0.9 without a patch (before:
  v1.0.4 plus a patch); libavoid-js 0.5.0 has the git tag `v0.5.0`, so the
  exact source of `libavoid.wasm` is known (`docs/LIZENZ.md`, 5.3).
- libavoid-js's typings type-check from TypeScript 5.2 on, so `skipLibCheck`
  is only needed with TypeScript 5.0 / 5.1 (`src/README.md`).
- The Angular bench app (`bench/angular`) uses libavoid-js 0.5.0 as well.
- Tested with Cytoscape 3.35.0 (before: 3.34); the repo and the Angular bench
  app pin it with `~3.35.0`.
- `src/libavoid/load.ts` no longer starts with a `/*! … */` licence comment, so
  bundles carry no notice about libavoid-js and libavoid any more: show the
  licences in the app instead, e.g. from `THIRD-PARTY-NOTICES.md`
  (`docs/LIZENZ.md`, 6.3).
- Class members in the default order of `@typescript-eslint/member-ordering`:
  fields, constructor, accessors, methods. As in that rule, a property holding
  a function (an arrow-function listener) counts as a method, so it comes after
  the constructor; `npm run lint` checks it (`scripts/style-check.ts`).
- Lines are at most 128 characters, also in comments and strings, which dprint
  does not wrap; `npm run lint` checks `src/`, `src-de/`, `test/`, `test-de/`,
  `scripts/` and `demo/`. `npm run de` wraps the German comments to fit.
- No non-null assertions (`!`) in tests, scripts, the demo and the benchmarks
  either: oxlint's `no-non-null-assertion` now covers every folder. Tests use
  `at()`, `get()` and `must()` from `test/test-helpers.spec.ts` (before:
  `test/helpers.ts`), which fail with a clear
  message instead of a later `undefined` error.
- `separatedRoutes()` (`postprocess/overlap-separator.ts`) is gone: only the
  tests used it, they now call `separateOverlaps()` on a `RouteGeometry`. It was
  not exported from `index.ts`.

### Fixed

- With `hideEdgesOnDrag`, a failed run (`avoiderror`) left the edges of the
  dragged nodes invisible until a later run succeeded. They are now shown
  again in the stylesheet's look, as their routes are stale; the other edges
  keep their routes.
- An edge whose route has no style (libavoid returns a one-point route between
  overlapping nodes, e.g. while a node is dragged onto another) kept its
  previous route, drawn relative to the moved nodes. It now gets the
  stylesheet's look until it can be routed again.
- Long edges are drawn exactly where they were routed: segment weights were
  rounded to 1/10000 of the edge length, which moved route points by up to
  0.3 px on a 6000 px edge and let straight segments lean slightly. They are now
  rounded relative to the length, to within 0.0001 px.

### Added

- `src-de/`: the plugin with German comments, otherwise the same code as
  `src/`. Generated by `npm run de` from `src/` and the translations in
  `i18n/de/`; `npm run de:check` (also in CI) fails if it is out of date or a
  comment has no translation.
- `test-de/`: the tests with German comments, generated the same way from
  `test/` and `i18n/de/test/`. It is not run; the tests run from `test/`.
- Unit specs per module in `test/unit/` (`*.spec.ts`, Jasmine), run in headless
  Chrome by Karma: `npm run test:unit`, also in CI. They cover `shared/`, the
  option checks, segments, the segment index, `simplify`, `measureRoutes`,
  `LocalRouter`, the snapshot of the graph and `DragTracker`, and check
  `segmentStyleFor()` against Cytoscape's own renderer (where it draws the
  segment points); `tsconfig.spec.json` type-checks them with Jasmine's globals.
- `bench/angular/src/app/example/`: a small example of the plugin in an Angular
  app with zone.js (`?example`).

## 1.0.1 (2026-11-13)

No change to options, events or routes; code that uses 1.0.0 works unchanged.

### Changed

- An index or lookup the code relies on (a route point, a node of a routable
  edge) is now checked: if it is ever missing, routing throws a plugin error
  (`cytoscape-libavoid: internal error: …`) instead of going on with `undefined`.
- `RoutingParameterName` / `RoutingOptionName` are written out as union types
  instead of being derived from the name lists; they allow the same names.
- `AvoidPoint`, `Rectangle`, `ConnEnd` and `Checkpoint` (`libavoid/api.ts`) are
  type aliases instead of interfaces without members of their own.
- The worker's answer type is split into `RoutedResponse` and `FailedResponse`
  (`worker/messages.ts`); `RouteResponse` is their union, as before.

### Code style

The sources in `src/` follow an ESLint ruleset, enforced with dprint and oxlint:

- 4 spaces, double quotes, at most 128 characters per line (dprint)
- `===` and no `any` everywhere; in `src/` also explicit return types,
  every `let` initialised, and no non-null assertions (`!`): `itemAt()` /
  `defined()` in `shared/errors.ts` check those spots instead
- in `src/` (`scripts/style-check.ts`): a type annotation on every variable,
  destructuring, parameter and property (as `@typescript-eslint/typedef`), and
  class members in the default `@typescript-eslint/member-ordering` order
- every interface member documented; constants that hold a value, not a
  function, are UPPER_CASE (`nextFrame` is now a function)

If you keep a modified copy of `src/`, expect every line to differ in a diff
against 1.0.0, from the reformatting.

## 1.0.0 (2026-11-04)

### Breaking changes

For code that used 0.1.0:

| 0.1.0 | 1.0.0 |
|---|---|
| `npm install` of the package, `import … from 'cytoscape-libavoid'` | copy `src/` into the project, `import … from './cytoscape-libavoid'`; see [src/README.md](src/README.md) |
| UMD build (`<script>`), standalone build with inlined wasm, `dist/`, `lib/` | removed; serve `node_modules/libavoid-js/dist/libavoid.wasm` and pass `wasmUrl` |
| `ports`, `flowDirection`, `data(sourceSide)` / `data(targetSide)` | removed: every edge attaches to the pins in the middle of the node sides and libavoid picks the side (as `ports: 'auto'` did); the per-edge ports overlapped and routed wrongly |
| `computeSankeyPorts()`, `SankeyPort`, `SankeyPorts`, `spreadPorts()` | removed |
| `nudgeConnectedSegments: 'auto'` | `nudgeConnectedSegments: true` (a boolean) |
| `portSpacing` | `edgeSpacing`: the gap between parallel edges, there are no ports to space any more |
| `avoidLib` | `libavoid`: it takes the instance (`AvoidLib.getInstance()`), not `AvoidLib` itself |
| `avoidrouted` event: `info.edges` (a number) | `info.edgeCount`; `edges` is a collection or selector everywhere else |
| `LibavoidRouter.addPin(shape, { classId, side, offset, exclusive })`, type `PinSpec` | `addPin(shape, classId, side)`: always a shared pin in the middle of the side |
| imports from `src/routing`, `src/separation`, `src/libavoid`, `src/edge-style` | import from `src` (`index.ts`); the sources are now in the folders `shared/`, `cytoscape-adapter/`, `routing/`, `postprocess/`, `libavoid/` and `worker/` |
| `EdgeStyler`, `LibavoidRouter`, `routeToEdgeStyle`, `edgeStyleToPoints`, `labelOffset`, `separateOverlaps`, `findDetours`, `simplify`, `answerRouteRequest` exported from `index.ts` | not part of the public API any more; import them from their files. `LibavoidRouter` is now `LibavoidSession` (`libavoid/libavoid-session.ts`), `routeToEdgeStyle` is now `segmentStyleFor` in `cytoscape-adapter/route-style.ts`; `edgeStyleToPoints` was only used by the tests and is gone |
| `routing.route()` (synchronous, not with a worker) | `await routing.refresh()`, with and without a worker |
| `setOptions()` routed synchronously without a worker and threw routing errors | invalid options throw at once; it routes asynchronously and routing errors arrive as `avoiderror` |
| `routing.options` / `router.options` mutable | frozen and checked (e.g. negative distances, unknown libavoid names throw); change them with `setOptions()` |
| `new WorkerRouter(worker)`, `route({ model, options, wasmUrl })`, `WorkerRouteResult` | `new WorkerRouter(worker, wasmUrl)`, `route(model, options)`, `RouteResult` |
| `RouteAnalysis`, `QualityMeter`, `OverlapSeparator`, `DetourFinder` classes | `RouteGeometry` with `measureGeometry()`, `separateOverlaps()`, `findDetours()`; `separatedRoutes()` separates plain routes |
| `model.ts` | `shared/geometry.ts` (`Point`, `Side`, …) and `shared/graph.ts` (`GraphModel`, …) |
| `routingType: 'polyline'`, the `RoutingType` type | removed: routes are always orthogonal; polyline routes were many times slower and not freed of overlaps |
| `routeGraph(avoid, model, options)` | `new EdgeRouter(avoid, options).route(model)` |
| graph model nodes `{ w, h }` | `{ width, height }` |
| `routing.routes` / `styled` / `Avoid` / `destroyed` writable | `routes` is a read-only getter, the rest is private |
| `defaults` mutable | `DEFAULT_OPTIONS`, frozen; instances no longer share `routingParameters` / `routingOptions` with it |
| `defaultRoutingOptions` | `DEFAULT_ROUTING_OPTIONS` (file-level constants are UPPER_CASE) |
| `register(undefined)` was a no-op | `register(cytoscape)` needs Cytoscape |
| `routeToEdgeStyle(points, source, target, cornerRadius)` | `segmentStyleFor(route, source, target, { cornerRadius, labelPosition })` |
| routes could lie on top of each other | `separateOverlaps` and `detourCrowdedAreas` are on by default; a full run takes about twice as long, see below |

### New

- **no more edges on top of each other**: `detourCrowdedAreas` sends edges that do
  not fit into a narrow gap between nodes through the nearest wider one (a
  second libavoid run), `separateOverlaps` spreads the remaining overlapping
  segments apart by their widths, edges into the same node side fanned out
  along it; `measureRoutes()` and `npm run quality`
  measure overlaps, crossings, bends and length
- `labelPosition: 'longest-segment'`: edge labels on the centre of the longest
  segment instead of a corner
- `worker` option: route in a Web Worker (`src/routing.worker.ts`), so large
  graphs do not block the page; `refresh()` as the asynchronous `route()`;
  `WorkerRouter` for using a worker without Cytoscape
- `dragRouteInterval` (default `'auto'`): spaces out re-routes while dragging
  so routing takes at most about half of the time
- edges to compound nodes (and other nodes that are no `obstacles`) are
  routed: they end on the side facing their other end (`GraphNode.obstacle: false`)
- `edgeSides`: allowed sides per edge end (`GraphEdge.sourceSides` /
  `targetSides` in the model)
- `RoutingBackend`: the plugin routes through one interface, implemented by
  `LocalRouter` (this thread) and `WorkerRouter`
- `npm run lint` (oxlint), `npm run deps:check` (layering rules),
  `npm run test:e2e` (drags nodes in Chrome)
- `dragRouteDelay`: while dragging, re-route only once the nodes rest;
  `hideEdgesOnDrag`: hide the edges of dragged nodes until they are routed
  for the new position
- `avoiderror` event for failed automatic re-routes (also logged); the plugin
  keeps running
- one class per file: `LibavoidRouting` (wrapper), `EdgeRouter` (routing),
  `LibavoidSession` (libavoid connector), `EdgeStyler` (edge styles); option
  docs as JSDoc on the types
- the sources compile with every TypeScript strictness flag, the ES2020
  library and TypeScript 5.0+ (`tsconfig.strict.json`)

### Fixed

- WebAssembly memory leak: route and point copies returned by libavoid were
  never freed (the heap grew by ~20 MB per 1200 runs of a 45-node graph)
- `rerouteOnDrag: false` also holds back the re-routes from the style events
  a drag fires in compound graphs
- `cy.destroy()` ends the routing, so pending re-routes no longer touch the
  destroyed graph

### Route quality

Bench graph with 128 nodes / 182 edges (`npm run quality`):

| | overlapping strokes | crossings |
|---|--:|--:|
| 0.1.0 (`ports: 'auto'`) | 61,940 px | 1310 |
| now | 6,002 px | 1351 |

Where more than two edges end at one node side, the widest one now ends at
the centre of the side; the others keep their order around it, packed next to
it with `edgeSpacing` between the strokes. Where that would add crossings, the
others move to one side of it instead (demo: `?graph=tw`); sides where that adds
crossings too keep libavoid's order.

### Performance

A full run with detours takes about twice as long as libavoid alone (128
nodes: ~130 ms instead of ~50 ms). Drags route drafts without detours and
route once more in full on release; with `worker` it stays off the main
thread.

Angular bench, 128 nodes / 182 edges, dragging a node (incl. separating
overlaps and the full run with detours on release; measured with the since
removed docking ports):

| | fps | main-thread script |
|---|--:|--:|
| re-route every frame (as in 0.1.0) | 16 | 9874 ms |
| `dragRouteInterval: 'auto'` | 87 | 1532 ms |
| with `worker` | 175 | 721 ms |

With the production plugin mix (grid-guide, expand-collapse, node-html-label)
on the same graph, dragging went from 18.8 fps (0.1.0) to 35.5 fps, and to
73.7 fps with `worker` – about the 74 fps of those plugins without libavoid.

## 0.1.0

First version: npm package with ESM, UMD and standalone builds.
