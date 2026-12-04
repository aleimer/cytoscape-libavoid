import { bootstrapApplication } from '@angular/platform-browser';
import { provideZoneChangeDetection } from '@angular/core';
import { createAppConfig } from './app/app.config';
import { App } from './app/app';
import { readConfig } from './app/config';

if (new URLSearchParams(location.search).has('example')) {
  // ?example: the small zone.js example instead of the benchmark
  await import('zone.js');
  const { LibavoidZoneExample } = await import('./app/example/libavoid-zone-example');
  bootstrapApplication(LibavoidZoneExample, { providers: [provideZoneChangeDetection()] }).catch(
    (err) => console.error(err),
  );
} else {
  const config = readConfig();
  // zone.js is only loaded for the zone modes, so zoneless runs are not affected by its patches
  if (config.zone !== 'zoneless') await import('zone.js');
  bootstrapApplication(App, createAppConfig(config)).catch((err) => console.error(err));
}
