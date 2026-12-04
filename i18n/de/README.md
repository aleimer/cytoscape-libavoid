<!-- übersetzt aus src/README.md, Stand 223aff6838 (diese Zeile fehlt in src-de/README.md) -->
# cytoscape-libavoid (TypeScript-Quellen)

Das Plugin als einfaches TypeScript, kompiliert von der Toolchain Ihres eigenen Projekts.

## 1. Kopieren und installieren

Kopieren Sie diesen Ordner in Ihre Codebasis, z. B. nach `src/app/cytoscape-libavoid/`, dann:

```sh
npm install cytoscape libavoid-js
npm install -D @types/cytoscape   # nur für cytoscape < 3.31, neuere Versionen bringen eigene Typen mit
```

Voraussetzungen: `moduleResolution: "bundler"` (oder `"node"`) und TypeScript 5.0
oder neuer. Die Typings von libavoid-js verwenden `Symbol.dispose`; mit TypeScript
5.0 oder 5.1 setzen Sie daher zusätzlich `skipLibCheck: true` (die Vorgabe in
Angular- / Vite-Vorlagen), ab 5.2 lassen sie sich so prüfen, wie sie sind. Die
Quellen kompilieren mit allen Strenge-Optionen (inkl. `exactOptionalPropertyTypes`
und `noUncheckedIndexedAccess`) und brauchen keine Bibliothek neuer als ES2020.

## 2. libavoid.wasm ausliefern

Die WebAssembly-Datei wird zur Laufzeit geladen und muss von Ihrer Anwendung
ausgeliefert werden. Kopieren Sie `node_modules/libavoid-js/dist/libavoid.wasm`
in den Ordner Ihrer statischen Dateien.

Angular (`angular.json` → `architect.build.options.assets`):

```json
{ "glob": "libavoid.wasm", "input": "node_modules/libavoid-js/dist", "output": "/" }
```

Vite / andere: Legen Sie eine Kopie in `public/` (oder Ihren entsprechenden Ordner für statische Dateien).

## 3. Registrieren und verwenden

```ts
import cytoscape from 'cytoscape';
import cytoscapeLibavoid, { type RoutedEventInfo } from './cytoscape-libavoid';

cytoscape.use(cytoscapeLibavoid); // einmal, beim Start

const cy = cytoscape({ container, elements, style });
const routing = cy.libavoid({
  wasmUrl: 'libavoid.wasm', // URL relativ zur Seite, wie in Schritt 2 ausgeliefert
  cornerRadius: 8,
});
await routing.ready;

cy.on('avoidrouted', (_evt, info: RoutedEventInfo) => console.log(info.edgeCount, info.routingMs));
routing.getRoute('edgeId'); // Routenpunkte
routing.destroy(); // die eigenen Styles der Kanten wiederherstellen
```

`cy.libavoid()` ohne Optionen gibt die aktuelle Instanz zurück. Alle Optionen sind
beim Typ `LibavoidOptions` in `cytoscape-adapter/options.ts` beschrieben, die
Routing-Optionen bei `PluginRoutingOptions` und `RawLibavoidOptions` in
`routing/options.ts`; die Vorgaben stehen in `DEFAULT_OPTIONS`.
