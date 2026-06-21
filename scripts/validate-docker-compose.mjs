#!/usr/bin/env node
/**
 * Validate docker-compose.yml:
 * - parses as valid YAML
 * - every service under `services:` has either `image:` or `build:`
 * - no duplicate service names
 * - no two services bind the same host port (basic check)
 */

import { readFile } from 'node:fs/promises';
import YAML from 'yaml';

const main = async () => {
  const raw = await readFile(new URL('../docker-compose.yml', import.meta.url), 'utf8');
  const doc = YAML.parse(raw);

  if (!doc || typeof doc !== 'object') {
    console.error('docker-compose.yml is empty or not a YAML mapping.');
    process.exit(1);
  }

  const services = doc.services;
  if (!services || typeof services !== 'object') {
    console.error('docker-compose.yml has no top-level `services:` mapping.');
    process.exit(1);
  }

  const errors = [];
  const ports = new Map();

  for (const [name, svc] of Object.entries(services)) {
    if (!svc || typeof svc !== 'object') {
      errors.push(`Service '${name}' is not a mapping.`);
      continue;
    }
    if (!svc.image && !svc.build) {
      errors.push(`Service '${name}' has neither 'image' nor 'build'.`);
    }
    if (svc.ports && Array.isArray(svc.ports)) {
      for (const p of svc.ports) {
        const m = String(p).match(/^"?(\d+):/);
        if (m) {
          const hostPort = m[1];
          if (ports.has(hostPort)) {
            errors.push(
              `Port ${hostPort} is bound by both '${ports.get(hostPort)}' and '${name}'.`,
            );
          } else {
            ports.set(hostPort, name);
          }
        }
      }
    }
  }

  if (errors.length) {
    console.error('docker-compose.yml validation failed:');
    for (const e of errors) console.error('  - ' + e);
    process.exit(1);
  }

  console.log(`✓ docker-compose.yml — ${Object.keys(services).length} services validated:`);
  for (const name of Object.keys(services)) console.log(`    - ${name}`);
};

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
