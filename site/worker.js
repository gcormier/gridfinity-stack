import Module from './vendor/manifold.js';
import { buildStack, buildPeanuts, stackFiles, peanutFiles, stackName, zip } from './generator.js';

let ready, template;
const load = () => (ready ??= Module().then(w => (w.setup(), w)));

onmessage = async ({ data: { id, kind, options } }) => {
  try {
    const wasm = await load();
    let files, name;
    if (kind === 'peanuts') {
      files = peanutFiles(buildPeanuts(wasm, options), options);
      name = `gridfinity_peanuts_x${options.count}`;
    } else {
      if (options.tuned && !template) {
        const r = await fetch('./template/p2s.json');
        if (!r.ok) throw new Error('Could not load the P2S settings. Reload the page and try again.');
        template = await r.json();
      }
      files = stackFiles(buildStack(wasm, options), options, options.tuned ? template : null);
      name = stackName(options);
    }
    postMessage({ id, name: name + '.3mf', blob: await zip(files) });
  } catch (e) {
    postMessage({ id, error: e.message || String(e) });
  }
};
