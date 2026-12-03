// Sandbox bodies contain cycles (parts, parents and vertices). Keep object identity
// across the world and tool registries, including Map keys and Set members.
globalThis.ChaosSaveCodec = (() => {
  // Dense example saves share property lists for repeated body shapes. References
  // use base-36 strings, with a second tilde escaping an ordinary string.
  function packChaosSave(nodes, entry) {
    const keys = [];
    const shapes = new Map();
    const pack = value => {
      if (typeof value === 'string' && value.startsWith('~')) return '~' + value;
      if (value && typeof value === 'object' && Object.hasOwn(value, 'ref')) return '~' + value.ref.toString(36);
      return value;
    };
    const data = nodes.map(({kind,values}) => {
      if (kind === 'array') return [-1, ...values.map(pack)];
      if (kind === 'set') return [-2, ...values.map(pack)];
      if (kind === 'map') return [-3, ...values.map(([key,value]) => [pack(key),pack(value)])];
      const names = values.map(([key]) => key);
      const signature = JSON.stringify(names);
      let shape = shapes.get(signature);
      if (shape === undefined) {
        shape = keys.length;
        shapes.set(signature,shape);
        keys.push(names);
      }
      return [shape, ...values.map(([,value]) => pack(value))];
    });
    return {entry:pack(entry), keys, nodes:data};
  }

  function unpackChaosSave(graph) {
    if (!Array.isArray(graph.keys) || !Array.isArray(graph.nodes) ||
        graph.nodes.length > 200000 || graph.keys.length > graph.nodes.length) throw new Error('Invalid packed save');
    const unpack = value => {
      if (typeof value !== 'string' || !value.startsWith('~')) return value;
      if (value.startsWith('~~')) return value.slice(1);
      if (!/^~[0-9a-z]+$/.test(value)) throw new Error('Invalid packed reference');
      return {ref:parseInt(value.slice(1),36)};
    };
    const nodes = graph.nodes.map(node => {
      if (!Array.isArray(node) || !Number.isInteger(node[0])) throw new Error('Invalid packed node');
      const [kind,...values] = node;
      if (kind === -1 || kind === -2) return {kind:kind === -1 ? 'array' : 'set', values:values.map(unpack)};
      if (kind === -3) return {kind:'map', values:values.map(pair => {
        if (!Array.isArray(pair) || pair.length !== 2) throw new Error('Invalid packed map entry');
        return pair.map(unpack);
      })};
      const keys = graph.keys[kind];
      if (!Array.isArray(keys) || keys.length !== values.length) throw new Error('Invalid packed properties');
      return {kind:'object', values:keys.map((key,i) => [key,unpack(values[i])])};
    });
    return {nodes, entry:unpack(graph.entry)};
  }


  return Object.freeze({
    // Detect damaged payloads before decoding or changing the live game.
    checksum(graph) {
      const text = JSON.stringify(graph);
      let hash = 2166136261;
      for (let index = 0; index < text.length; index++) hash = Math.imul(hash ^ text.charCodeAt(index), 16777619);
      return (hash >>> 0).toString(16);
    },

    encode(root, {compact = false} = {}) {
      const nodes = [];
      const pending = [];
      const seen = new Map();
      function skippable(value) {
        return typeof value === 'function' || typeof value === 'symbol';
      }
      function reference(value) {
        if (typeof value === 'number' && !Number.isFinite(value)) return { number:String(value) };
        if (value === null || typeof value !== 'object') {
          if (value === undefined) return null;
          if (skippable(value)) throw new Error('Unsupported save value');
          if (typeof value === 'bigint') throw new Error('Unsupported save value');
          return value;
        }
        if (!seen.has(value)) {
          if (nodes.length >= 200000) throw new Error('Save too large');
          seen.set(value, nodes.length);
          nodes.push(null);
          pending.push(value);
        }
        return { ref:seen.get(value) };
      }
      const entry = reference(root);
      for (let index = 0; index < pending.length; index++) {
        const value = pending[index];
        if (value instanceof Map) {
          nodes[index] = { kind:'map', values:[...value]
            .filter(([key, item]) => !skippable(key) && !skippable(item))
            .map(([key, item]) => [reference(key), reference(item)]) };
        } else if (value instanceof Set || Array.isArray(value)) {
          nodes[index] = { kind:value instanceof Set ? 'set' : 'array', values:[...value].filter(item => !skippable(item)).map(reference) };
        } else {
          nodes[index] = { kind:'object', values:Object.entries(value)
            .filter(([key, item]) => !['__proto__', 'prototype', 'constructor'].includes(key) && !skippable(item))
            .map(([key, item]) => [key, reference(item)]) };
        }
      }
      return compact ? packChaosSave(nodes,entry) : { entry, nodes };
    },

    decode(graph) {
      if (graph && Object.hasOwn(graph,'keys')) graph = unpackChaosSave(graph);
      if (!graph || !Array.isArray(graph.nodes) || graph.nodes.length > 200000) throw new Error('Invalid save graph');
      const nodes = graph.nodes.map(node => {
        if (!node || !Array.isArray(node.values)) throw new Error('Invalid save node');
        switch (node.kind) {
          case 'object': return {};
          case 'array': return [];
          case 'map': return new Map();
          case 'set': return new Set();
          default: throw new Error('Unknown save node');
        }
      });
      function dereference(value) {
        if (value === null || typeof value !== 'object') return value;
        if (Object.keys(value).length !== 1) throw new Error('Invalid save reference');
        if (Object.hasOwn(value, 'ref') && Number.isInteger(value.ref) && value.ref >= 0 && value.ref < nodes.length) return nodes[value.ref];
        if (value.number === 'Infinity') return Infinity;
        if (value.number === '-Infinity') return -Infinity;
        if (value.number === 'NaN') return NaN;
        throw new Error('Invalid save reference');
      }
      graph.nodes.forEach((node, index) => {
        const target = nodes[index];
        if (node.kind === 'array' || node.kind === 'set') {
          node.values.forEach(item => node.kind === 'array' ? target.push(dereference(item)) : target.add(dereference(item)));
        } else {
          node.values.forEach(entry => {
            if (!Array.isArray(entry) || entry.length !== 2) throw new Error('Invalid save entry');
            const [key, value] = entry;
            if (node.kind === 'map') target.set(dereference(key), dereference(value));
            else {
              if (typeof key !== 'string' || ['__proto__', 'prototype', 'constructor'].includes(key) || Object.hasOwn(target, key)) throw new Error('Invalid save key');
              target[key] = dereference(value);
            }
          });
        }
      });
      return dereference(graph.entry);
    }
  });
})();
