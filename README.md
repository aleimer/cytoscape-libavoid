# cytoscape-libavoid

Cytoscape.js extension for obstacle-avoiding edge routing with
[libavoid](https://www.adaptagrams.org/documentation/libavoid.html) (via
[libavoid-js](https://github.com/Aksem/libavoid-js), WebAssembly).

Full developer documentation (German): [docs/DOKUMENTATION.md](docs/DOKUMENTATION.md)

Changes and how to update from 0.1.0: [CHANGELOG.md](CHANGELOG.md)

- orthogonal (taxi-style) routes that go around nodes
- **no edges on top of each other**: where libavoid stacks edges in a narrow gap
  between nodes, they are spread apart by their widths, and edges that do not
  fit are sent through the nearest wider gap (see "Route quality")
- edge labels on the longest segment instead of a corner, optional rounded corners
- live re-routing on add / remove / move / data changes, also while dragging

Routes are applied as Cytoscape `segments` / `round-segments` style bypasses,
so all usual edge styling (colour, arrows, opacity, …) keeps working.

## Usage

The plugin is plain TypeScript in [src/](src/), compiled by your project's own
toolchain. [src-de/](src-de/) is the same code with German comments; copy
either folder.

| File / folder | Main exports | |
|---|---|---|
| `index.ts` | `register` (default) | public API: `cytoscape.use()` registration and what an app needs |
| `shared/` | `Point`, `Side`, `GraphModel` | the base used by all folders: geometry, the plain graph model routing works on, plugin messages and option checks |
| `cytoscape-adapter/` | `LibavoidRouting` | the only folder that knows Cytoscape: `cy.libavoid()`, options, live re-routing, converting routes to edge styles |
| `routing/` | `EdgeRouter` | routing logic, independent of Cytoscape; `LocalRouter` routes in this thread |
| `postprocess/` | `measureRoutes` | spreads apart overlapping edges, finds detours around crowded areas, centres the widest edge on crowded node sides, measures route quality, all on one `RouteGeometry` |
| `libavoid/` | `loadLibavoid` | libavoid connector: loads the WebAssembly module, wraps its API and memory handling |

Copy that folder into your code base, then:

```sh
npm install cytoscape libavoid-js
```

```ts
import cytoscape from 'cytoscape';
import cytoscapeLibavoid from './cytoscape-libavoid';

cytoscape.use(cytoscapeLibavoid);

const cy = cytoscape({ /* … */ });
const routing = cy.libavoid({
  cornerRadius: 6,
  wasmUrl: 'libavoid.wasm', // see "WebAssembly file" below
});
await routing.ready; // edges are routed now
```

Your tsconfig needs `moduleResolution: "bundler"` (or `"node"`) and
`skipLibCheck: true`, since libavoid-js ships broken `.d.ts` files.
[src/README.md](src/README.md)
has the step-by-step setup, incl. Angular.

### WebAssembly file

libavoid needs `libavoid.wasm` (~480 kB) at runtime.

- **Browser**: serve `node_modules/libavoid-js/dist/libavoid.wasm` as a static
  asset and pass its URL as `wasmUrl`.
- **Node.js**: works without options.
- Already loaded libavoid elsewhere? Pass the instance as `libavoid`.

## Options

| Option | Default | |
|---|---|---|
| `edgeSpacing` | `2` | gap between neighbouring parallel edges (px) |
| `shapeBufferDistance` | `12` | clearance kept around nodes (px) |
| `idealNudgingDistance` | `'auto'` | distance between parallel segments; auto = max edge width + `edgeSpacing`, at least 4 |
| `nudgeConnectedSegments` | `true` | spread apart edge ends that share the pin in the centre of a node side |
| `separateOverlaps` | `true` | spread apart edges that libavoid leaves on top of each other |
| `detourCrowdedAreas` | `true` | route edges that do not fit into a narrow gap through a wider one (second libavoid run) |
| `cornerRadius` | `0` | > 0 renders rounded corners |
| `labelPosition` | `'middle'` | `'longest-segment'`: edge labels on the centre of the longest segment (replaces `text-margin-x/y`) |
| `edges` | `'edge'` | selector of edges to route |
| `obstacles` | `'node:childless'` | selector of nodes acting as obstacles; edges to other nodes (e.g. compound nodes) end on the side facing their other end |
| `includeLabels` | `false` | node labels count as part of the obstacle |
| `edgeWidth` | `e => e.numericStyle('width')` | width used for stacking / nudging |
| `edgeSides` | – | allowed sides per edge end, e.g. `e => ({ source: 'right', target: 'left' })`; default: libavoid picks any side |
| `live` | `true` | re-route automatically on graph changes |
| `rerouteOnDrag` | `true` | when live: re-route while dragging (`false` = on release only) |
| `dragRouteInterval` | `'auto'` | pause between re-routes while dragging (ms); `'auto'` = as long as the last run kept the main thread busy, `0` = every frame |
| `dragRouteDelay` | `0` | while dragging, re-route only once the nodes have rested this long (ms); `0` = off |
| `hideEdgesOnDrag` | `false` | hide the edges of dragged nodes until they are routed for the new position; if that run fails, they are shown in the stylesheet's look |
| `routingParameters` | `{}` | raw libavoid `RoutingParameter`s, passed through unchanged, e.g. `{ crossingPenalty: 200 }` |
| `routingOptions` | `{}` | raw libavoid `RoutingOption`s (on / off), passed through unchanged |
| `wasmUrl` / `libavoid` | – | see above |

Every edge attaches to one of four pins in the centre of the node sides; libavoid
picks the side and spreads the edge ends apart along it. Where more than two
edges end at one side, the widest one ends at the centre of the side and the
others fan out around it, packed and in their order. Where that would add
crossings or overlaps (e.g. push a thin edge across wide ones arriving from the
same direction), the others move more to one side of it; if that does not help
either, libavoid's order stays. The result does not depend on the order of the
nodes and edges in the graph.

## Route quality

libavoid keeps a clearance (`shapeBufferDistance`) around nodes and does not
nudge edges into it. Where many edges share a narrow gap between nodes, e.g.
between the columns of a group, it puts them on the same line. Two steps after
the libavoid run fix that:

1. `detourCrowdedAreas`: gaps used by more edges than fit keep the short, local
   edges; the ones passing through over the longest distance (at most 30 % of
   all edges) are routed again through the nearest wide gap, via checkpoints.
   The result is only kept if it clearly overlaps less without much more
   length or crossings.
2. `separateOverlaps`: the remaining overlapping segments are spread apart by
   their widths plus `edgeSpacing`, inside the gap (using part of the
   clearance if needed), never into a node. The first and last segment of a
   route only slide along the node side they end at, so edges that share the
   pin in the centre of a side fan out along it instead of ending on one line.
   If a side is too short for all its edges, they are squeezed together.

`npm run quality` measures overlaps, edges through nodes, crossings, bends and
length on the bench graphs. On 128 nodes / 182 edges:

| | overlapping strokes | crossings | length |
|---|--:|--:|--:|
| without both steps | 63,439 px | 1297 | 140,523 |
| default | **6,286 px** | 1369 | 147,150 |

No edge runs through a node in any of them.

## Performance

Every run routes the whole graph. Time per run in Node.js (`npm run perf`, the
material-flow graphs of the Angular bench):

| Graph | without separation and detours | default |
|---|--:|--:|
| 45 nodes, 53 edges | ~7 ms | ~12 ms |
| 128 nodes, 182 edges | ~56 ms | ~140 ms |
| 300 nodes, 488 edges | ~520 ms | ~1200 ms |

- Detours need a second libavoid run, so a full run takes about twice as long;
  separating overlaps adds ~15 %.
  While a node is dragged, runs are drafts without detours; the release routes
  once more in full. `detourCrowdedAreas: false` skips the detours.
- While dragging, `dragRouteInterval: 'auto'` spaces re-routes out so routing
  takes at most about half of the time; edges follow ~5 times per second and
  the final position is routed on release.
- libavoid's `performUnifyingNudgingPreprocessingStep` is switched off by
  default. It took ~98 % of the routing time (64 nodes / 112 edges: 3.4 s →
  50 ms) for slightly fewer bends and does not
  help against the overlaps. Turn it back on with
  `routingOptions: { performUnifyingNudgingPreprocessingStep: true }`.

## API

```js
const routing = cy.libavoid(options); // new instance (replaces a previous one)
cy.libavoid();                        // current instance
routing.ready;                        // Promise, resolves after the first routing
await routing.refresh();              // route now, resolves to Map<edgeId, points>
routing.getRoute(edgeOrId);           // [{x, y}, …] incl. both endpoints
routing.setOptions({ cornerRadius: 0 });// change options and re-route; invalid options throw
routing.options;                      // the options in use (frozen)
routing.destroy();                    // stop and restore the original edge styles

cy.on('avoidrouted', (evt, { edgeCount, routingMs, totalMs }) => { … });
cy.on('avoiderror', (evt, error) => { … }); // an automatic re-route failed (also logged)
```

The options are documented on the `LibavoidOptions` type and, for routing, on
`PluginRoutingOptions` and `RawLibavoidOptions` (together `RoutingOptions`),
so they show up in the editor.

### Using the classes directly

`EdgeRouter` routes a plain graph model, without Cytoscape, e.g. in Node.js or
for another renderer:

```ts
import { EdgeRouter, loadLibavoid } from './cytoscape-libavoid';

const avoid = await loadLibavoid();
const router = new EdgeRouter(avoid, { shapeBufferDistance: 8 });
const routes = router.route({
  nodes: [
    { id: 'a', x: 0, y: 0, width: 80, height: 40 }, // x / y = centre
    { id: 'b', x: 0, y: 200, width: 80, height: 40 },
  ],
  edges: [{ id: 'ab', source: 'a', target: 'b', width: 4 }],
});
routes.get('ab'); // [{ x, y }, …] from source to target
```

The plugin routes with `LocalRouter` (`routing/local-router.ts`), which waits
for libavoid and runs `EdgeRouter`. `measureRoutes(routes, model)` measures overlaps, crossings and length. Other
building blocks, e.g. `EdgeStyler` or `separateOverlaps`, are not part of the
public API; import them from their files if you need them.

## Development

```sh
npm install
npm run typecheck   # tsc over everything, plus src/ with every strictness flag (tsconfig.strict.json)
npm test            # node:test, incl. a headless Cytoscape integration test
npm run test:unit   # unit specs per module (test/unit/**/*.spec.ts, Jasmine) in headless Chrome via Karma
npm run test:e2e    # drags nodes of the demo in Chrome (playwright-core, uses the installed Chrome)
npm run lint        # oxlint (.oxlintrc.json), plus the style rules of src/ incl. typedef and member order (scripts/style-check.ts)
npm run format      # dprint: 4 spaces, double quotes, 128 columns, braces on their own line (dprint.json); format:check only checks
npm run deps:check  # layering rules of src/ (.dependency-cruiser.cjs)
npm run deps        # import graph of src/ as Mermaid -> docs/dependencies.md
npm run de          # builds src-de/ and test-de/ from src/, test/ and the German comments in i18n/de/; de:check only checks
npm run perf        # routing core benchmark
npm run quality     # overlaps, crossings, bends, length on the bench graphs
npm run demo        # bundle demo/main.ts and serve it at http://localhost:8080/demo/
```

Node runs the TypeScript directly (type stripping); `scripts/ts-resolve.ts`
maps the plugin's extensionless imports to `.ts` files.

`src-de/` and `test-de/` are generated: never edit them. After changing a
comment in `src/` or `test/`, run `npm run de`; it lists the comments without a
German translation. Add them to `i18n/de/<file>.json`, for tests
`i18n/de/test/<file>.json` (an object from the listed id to the German text, an
array of lines for several lines) and run it again. `npm run de -- --todo todo.json`
writes the missing ones to a file to start from. `src/README.md` is translated
as a whole in `i18n/de/README.md`; the hash in its first line says which
version of the English file it matches. The code is copied unchanged, so only
comments can differ; CI fails if `src-de/` or `test-de/` is out of date.
`test-de/` is not run: the tests run from `test/`.

The Angular app in
[bench/angular/](bench/angular/README.md) benchmarks a copy of `src/`
together with other Cytoscape plugins.

## License

The cytoscape-libavoid source code is licensed under the [MIT License](LICENSE).

libavoid and libavoid-js are licensed under LGPL-2.1-or-later. An app built
with the plugin bundles libavoid-js, so the LGPL obligations apply when you ship it.
See [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md) and the (German)
license notes in [docs/LIZENZ.md](docs/LIZENZ.md).
