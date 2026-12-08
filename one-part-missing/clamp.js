// The one clamp for One Part Missing modules. eslint.config.js rejects a local `clamp` anywhere else.
export const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
