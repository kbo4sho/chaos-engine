import { readFileSync } from 'node:fs';
import Rapier, { readBodyMotion } from '../../vendor/rapier-0.19.3.js';

await Rapier.init();
const source = name => readFileSync(new URL('../../engine/' + name, import.meta.url), 'utf8');
const physics = source('physics.js');
const particles = source('particles.js');

export function installSandboxPhysics(window) {
  window.eval(physics);
  window.eval(particles);
  window.ChaosPhysics.initialize(Rapier, readBodyMotion);
}

export function releaseSandboxOnClose(window, run) {
  const close = window.close.bind(window);
  let open = true;
  window.close = () => {
    if (!open) return;
    open = false;
    run('Engine.dispose(engine)');
    close();
  };
}
