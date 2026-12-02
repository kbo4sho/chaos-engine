// World coordinates remain in physics pixels. Only the backing store uses DPR.
// Each batch owns a VAO and a streaming buffer, shared by every instance.
globalThis.ChaosWorldRenderer = (() => {
  const BALL = 0, BOX = 1, CAPSULE = 2, RING = 3, HALO = 4, FAN = 5, SOLID = 6;
  const STRIDE = 12;
  const attributes = `
    layout(location=0) in vec4 geometry;
    layout(location=1) in vec4 material;
    layout(location=2) in uint rgba;
    layout(location=3) in vec3 detail;
    uniform vec4 camera;
    out vec2 p;
    flat out vec2 extent;
    flat out vec4 ink;
    flat out vec4 surface;
    flat out vec3 accent;
    vec4 unpackColor(uint c) {
      return vec4(c >> 24u,(c >> 16u)&255u,(c >> 8u)&255u,c&255u)/255.;
    }
    vec4 project(vec2 pos) {
      return vec4((pos+camera.zw)/camera.xy*vec2(2.,-2.)+vec2(-1.,1.),0.,1.);
    }
    vec2 corner() {
      return vec2((gl_VertexID & 1)*2-1,(gl_VertexID >> 1)*2-1);
    }`;
  const shapeVertex = `#version 300 es
    precision highp float;
    precision highp int;
    ${attributes}
    void main() {
      extent = geometry.zw;
      surface = material;
      accent = detail;
      ink = unpackColor(rgba);
      if (int(material.y)==5) {
        // A fan wedge from its origin to two adjacent vertices. The fourth
        // vertex repeats the third, making the second strip triangle empty.
        vec2 v = gl_VertexID==0 ? vec2(0.) : gl_VertexID==1 ? extent : detail.xy;
        gl_Position = project(geometry.xy + v);
        p = v;
      } else {
        float pad = int(material.y)==4 ? 0. : min(4.,min(extent.x,extent.y)*0.4)+1.;
        p = corner()*(extent+pad);
        float c = cos(material.x), s = sin(material.x);
        gl_Position = project(geometry.xy + mat2(c,s,-s,c)*p);
      }
    }`;
  const shapeFragment = `#version 300 es
    precision highp float;
    uniform float fringe;
    in vec2 p;
    flat in vec2 extent;
    flat in vec4 ink;
    flat in vec4 surface;
    flat in vec3 accent;
    out vec4 pixel;
    float rounded(vec2 halfSize, float radius) {
      vec2 q=abs(p)-halfSize+radius;
      return length(max(q,0.))+min(max(q.x,q.y),0.)-radius;
    }
    void main() {
      int kind=int(surface.y);
      float opacity=ink.a*surface.z;
      if(kind==5) {pixel=vec4(ink.rgb*opacity,opacity);return;}
      vec2 uv=p/max(extent,vec2(.01));
      float radial=length(uv);
      if(kind==4) {
        float glow=pow(max(1.-radial,0.),2.)*opacity;
        pixel=vec4(ink.rgb*glow,0.);
        return;
      }
      float small=min(extent.x,extent.y);
      float d=(kind==0 || kind==3) ? (radial-1.)*small :
        rounded(extent,kind==2 ? small : min(2.,small*.14));
      float aa=max(fwidth(d),.35);
      float edge=1.-smoothstep(surface.w*.5-aa*.5,surface.w*.5+aa*.5,abs(d));
      float inside=1.-smoothstep(-aa*.5,aa*.5,d);
      float core=inside*accent.x;
      if(kind==0) core+=.41*(1.-smoothstep(.25,.25+aa,abs(radial-.5)*small));
      if(kind==1) core+=.18*(1.-smoothstep(.2,.2+aa,abs(abs(uv.x)-abs(uv.y))*small));
      float coverage=clamp(max(core,edge),0.,1.);
      float glow=.14*exp(-abs(d)*.85);
      vec3 color=mix(ink.rgb,vec3(1.),accent.z*.8);
      float split=min(fringe,4.)*.32;
      float rim=exp(-abs(d-split))*(1.-inside)*split*.24;
      vec3 ghost=mix(vec3(.08,.68,1.),vec3(1.,.09,.34),smoothstep(-1.,1.,p.x));
      pixel=vec4((color*(coverage+glow)+ghost*rim)*opacity,coverage*opacity);
    }`;
  const sparkVertex = `#version 300 es
    precision highp float;
    precision highp int;
    layout(location=0) in float x;
    layout(location=1) in float y;
    layout(location=2) in float size;
    layout(location=3) in float life;
    layout(location=4) in float spin;
    layout(location=5) in float alpha;
    layout(location=6) in uint color;
    layout(location=7) in uint style;
    uniform vec4 camera;
    uniform float birthGain;
    out vec2 uv;
    flat out vec4 ink;
    flat out uint mode;
    void main(){
      mode=style;
      uv=vec2((gl_VertexID&1)*2-1,(gl_VertexID>>1)*2-1);
      vec2 extent=vec2(size*.78);
      if(style==1u) extent=vec2(size*1.2);
      if(style==2u) extent=size*vec2(.85,.44);
      if(style==3u) extent=vec2(size*life/.4+6.);
      if(style==4u) extent=vec2(1.3,size*3.);
      if(style==5u) extent=vec2(size*1.4);
      vec2 pos=uv*extent;
      float c=cos(spin),s=sin(spin);
      pos=mat2(c,s,-s,c)*pos+vec2(x,y)+camera.zw;
      gl_Position=vec4(pos/camera.xy*vec2(2.,-2.)+vec2(-1.,1.),0.,1.);
      ink=vec4(color>>24u,(color>>16u)&255u,(color>>8u)&255u,color&255u)/255.;
      ink.a*=alpha*min(1.,life*2.);
      if(style==3u) ink.a*=birthGain;
    }`;
  const sparkFragment = `#version 300 es
    precision highp float;
    precision highp int;
    in vec2 uv;
    flat in vec4 ink;
    flat in uint mode;
    out vec4 pixel;
    void main(){
      float radius=length(uv);
      float d=(mode==1u || mode==3u || mode==5u) ? radius : max(abs(uv.x),abs(uv.y));
      float aa=max(.025,fwidth(d)*.5);
      float core=1.-smoothstep(.72-aa,.72+aa,d);
      float halo=max(1.-d,0.);
      if(mode==3u) core=halo*halo*.68;
      float a=ink.a*core;
      pixel=vec4(ink.rgb*(a+ink.a*halo*.24),a*.92);
    }`;
  const gridVertex = `#version 300 es
    out vec2 uv;
    void main(){
      uv=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
      gl_Position=vec4(uv*vec2(2.,-2.)+vec2(-1.,1.),0.,1.);
    }`;
  const gridFragment = `#version 300 es
    precision highp float;
    in vec2 uv;
    uniform vec4 camera;
    uniform sampler2D heat;
    uniform float hot;
    out vec4 pixel;
    void main(){
      vec2 pos=uv*camera.xy-camera.zw;
      vec2 grid=abs(mod(pos+25.,50.)-25.);
      float line=1.-smoothstep(.0,max(fwidth(pos.x),.65),min(grid.x,grid.y));
      vec3 base=mix(vec3(8,12,16),vec3(12,27,29),line*.55)/255.;
      vec4 tint=texture(heat,pos/camera.xy);
      pixel=vec4(base+tint.rgb*tint.a*hot,1.);
    }`;

  function backingSize(css, ratio) {
    return Math.max(1, Math.round(css * (Number.isFinite(ratio) && ratio > 0 ? ratio : 1)));
  }

  class Batch {
    constructor(capacity) {
      this.count = 0;
      this.floats = new Float32Array(capacity * STRIDE);
      this.words = new Uint32Array(this.floats.buffer);
    }
    reserve(count) {
      if (count * STRIDE <= this.floats.length) return;
      const data = new Float32Array(Math.max(count * STRIDE, this.floats.length * 2));
      const words = new Uint32Array(data.buffer);
      words.set(this.words); // preserve packed color bits, including NaN bit patterns
      this.floats = data;
      this.words = words;
    }
    put(x, y, hx, hy, angle, kind, color, opacity, stroke, fill, aux = 0, hit = 0) {
      this.reserve(this.count + 1);
      const i = this.count++ * STRIDE, v = this.floats;
      v[i] = x; v[i + 1] = y; v[i + 2] = hx; v[i + 3] = hy;
      v[i + 4] = angle; v[i + 5] = kind; v[i + 6] = opacity; v[i + 7] = stroke;
      this.words[i + 8] = color; v[i + 9] = fill; v[i + 10] = aux; v[i + 11] = hit;
    }
    line(x, y, bx, by, width, color, alpha = 1) {
      const dx = bx-x, dy = by-y, r = width * .5;
      this.put((x + bx) * .5, (y + by) * .5, Math.hypot(dx, dy) * .5 + r, r,
        Math.atan2(dy, dx), CAPSULE, color, alpha, 0, 1);
    }
  }

  const star = Array.from({length: 10}, (_, i) => {
    const angle = i * Math.PI / 5-Math.PI / 2, r = i % 2 ? .45 : 1;
    return {x: Math.cos(angle) * r, y: Math.sin(angle) * r};
  });

  // Fan triangles meet exactly. A second ring of analytic capsules supplies
  // the antialiased silhouette without drawing internal triangulation edges.
  function polygon(batch, points, x, y, angle, sx, sy, color, alpha, hit) {
    const cos = Math.cos(angle), sin = Math.sin(angle);
    const previous = points[points.length-1];
    let ax = previous.x * sx * cos-previous.y * sy * sin, ay = previous.x * sx * sin + previous.y * sy * cos;
    for (let i = 0; i < points.length; i++) {
      const lx = points[i].x * sx, ly = points[i].y * sy;
      const bx = lx * cos-ly * sin, by = lx * sin + ly * cos;
      batch.put(x, y, ax, ay, 0, FAN, color, alpha * .24, 0, bx, by, 0);
      ax = bx; ay = by;
    }
    for (let i = 0; i < points.length; i++) {
      const lx = points[i].x * sx, ly = points[i].y * sy;
      const bx = lx * cos-ly * sin, by = lx * sin + ly * cos;
      batch.line(x + ax, y + ay, x + bx, y + by, 1.6 + hit, color, alpha);
      ax = bx; ay = by;
    }
  }

  function packBody(batch, state, i, record, time, generic = false) {
    const b = record.body;
    const type = b.render.type, x = state.x[i], y = state.y[i], angle = state.angle[i];
    const isPolygon = generic || !type || type === 'default' || type === 'star' || type === 'polygon';
    if (type !== 'ball' && type !== 'block' && type !== 'drawn' && !isPolygon) return false;
    const pop = (b.spawnScale || 1) * (b.render.clearScale || 1);
    const decay = Math.max(0, 1-(time-(record.hitTime ?? -Infinity)) / 120);
    const hit = decay * decay * (record.hitStrength || 0);
    const sx = pop * (1 + .16 * hit), sy = pop * (1-.14 * hit);
    const alpha = b.isPhased ? .42 : 1, color = state.color[i];
    if (isPolygon && (type === 'star' || state.shape[i] >= 3)) {
      const points = type === 'star' ? star : b.physicsShape?.points;
      if (!points?.length) return false;
      const scale = type === 'star' ? (b.render.outerR || 25) * (b.resizeScale || 1) : 1;
      const starX = type === 'star' ? (b.squashScaleX || 1) * (b.pressScaleX || 1) : 1;
      const starY = type === 'star' ? (b.squashScaleY || 1) * (b.pressScaleY || 1) : 1;
      polygon(batch, points, x, y, angle, sx * scale * starX, sy * scale * starY, color, alpha, hit);
    } else {
      const kind = type === 'ball' || state.shape[i] === 1 ? BALL : type === 'drawn' ? SOLID : BOX;
      batch.put(x, y, state.halfX[i] * sx, state.halfY[i] * sy, angle, kind,
        type === 'drawn' ? 0xff6600ff : color, alpha, Math.min(2, state.halfX[i] * .25),
        type === 'drawn' ? .4 : .20, 0, hit);
    }
    return true;
  }

  function program(gl, resources, vert, frag) {
    const p = gl.createProgram();
    resources.programs.push(p);
    for (const [type, source] of [[gl.VERTEX_SHADER, vert], [gl.FRAGMENT_SHADER, frag]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(p, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    return {id: p, camera: gl.getUniformLocation(p, 'camera')};
  }

  class Renderer {
    constructor(canvas, gl, overlay) {
      this.canvas = canvas; this.gl = gl; this.overlay = overlay;
      this.stats = {renderer: 'canvas', drawCalls: 0, instances: 0, particles: 0};
      this.scene = new Batch(8192);
      this.effects = new Batch(1024);
      this.onLost = event => {
        event.preventDefault();
        this.deactivate();
        this.resources = null; // context loss invalidates every GL handle
        console.info('Chaos Engine: graphics context lost, using Canvas 2D.');
      };
      this.onRestored = () => {
        try { this.initialize(); }
        catch (error) { this.release(); console.info('Chaos Engine: using Canvas 2D.', error.message); }
      };
      canvas.addEventListener('webglcontextlost', this.onLost);
      canvas.addEventListener('webglcontextrestored', this.onRestored);
    }
    initialize() {
      const gl = this.gl;
      const resources = this.resources = {programs: [], vaos: [], buffers: [], textures: []};
      this.grid = program(gl, resources, gridVertex, gridFragment);
      this.hot = gl.getUniformLocation(this.grid.id, 'hot');
      this.shapes = program(gl, resources, shapeVertex, shapeFragment);
      this.fringe = gl.getUniformLocation(this.shapes.id, 'fringe');
      this.sparks = program(gl, resources, sparkVertex, sparkFragment);
      this.birthGain = gl.getUniformLocation(this.sparks.id, 'birthGain');
      this.heat = gl.createTexture();
      resources.textures.push(this.heat);
      gl.bindTexture(gl.TEXTURE_2D, this.heat);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      this.heatWidth = 0; this.heatHeight = 0;
      this.uploadHeat(1, 1, null);
      this.shapeVAO = this.vao();
      this.shapeBuffer = this.buffer();
      const stride = STRIDE * 4;
      this.attribute(0, 4, gl.FLOAT, stride, 0);
      this.attribute(1, 4, gl.FLOAT, stride, 16);
      this.attribute(2, 1, gl.UNSIGNED_INT, stride, 32);
      this.attribute(3, 3, gl.FLOAT, stride, 36);
      this.particleVAO = this.vao();
      this.channels = ['x', 'y', 'size', 'life', 'spin', 'alpha', 'color', 'style'];
      this.particleBuffers = [];
      this.poolCapacity = 256;
      for (let i = 0; i < this.channels.length; i++) {
        this.particleBuffers.push(this.buffer());
        this.attribute(i, 1, i === 6 ? gl.UNSIGNED_INT : i === 7 ? gl.UNSIGNED_BYTE : gl.FLOAT, 0, 0);
      }
      gl.bindVertexArray(null);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      this.active = true;
      this.stats.renderer = 'webgl2';
      this.canvas.hidden = false;
      this.overlay.classList.add('world-overlay');
    }
    vao() {
      const vao = this.gl.createVertexArray();
      this.resources.vaos.push(vao);
      this.gl.bindVertexArray(vao);
      return vao;
    }
    buffer() {
      const b = this.gl.createBuffer();
      this.resources.buffers.push(b);
      this.gl.bindBuffer(this.gl.ARRAY_BUFFER, b);
      return b;
    }
    attribute(i, size, type, stride, offset) {
      const gl = this.gl;
      gl.enableVertexAttribArray(i);
      if (type === gl.FLOAT) gl.vertexAttribPointer(i, size, type, false, stride, offset);
      else gl.vertexAttribIPointer(i, size, type, stride, offset);
      gl.vertexAttribDivisor(i, 1);
    }
    resize(width, height, cssWidth, cssHeight, ratio) {
      this.width = width; this.height = height;
      this.cssWidth = cssWidth; this.cssHeight = cssHeight;
      const canvas = this.canvas;
      canvas.style.width = cssWidth + 'px'; canvas.style.height = cssHeight + 'px';
      this.setRatio(ratio);
    }
    setRatio(ratio) {
      this.ratio = ratio;
      const w = backingSize(this.cssWidth, ratio), h = backingSize(this.cssHeight, ratio);
      if (this.canvas.width !== w) this.canvas.width = w;
      if (this.canvas.height !== h) this.canvas.height = h;
    }
    uploadHeat(w, h, data) {
      const gl = this.gl;
      if (this.heatWidth !== w || this.heatHeight !== h) {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
        this.heatWidth = w; this.heatHeight = h;
      } else if (data) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, data);
    }
    use(program) {
      const gl = this.gl;
      gl.useProgram(program.id);
      gl.uniform4f(program.camera, this.width, this.height, this.shakeX, this.shakeY);
    }
    begin(dx, dy, hot, fringe) {
      this.split = fringe;
      const gl = this.gl;
      if (this.ratio !== window.devicePixelRatio) this.setRatio(window.devicePixelRatio);
      gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      this.shakeX = dx; this.shakeY = dy;
      this.scene.count = this.effects.count = 0;
      this.stats.drawCalls = 1; this.stats.instances = this.stats.particles = 0;
      this.use(this.grid);
      gl.uniform1f(this.hot, hot ? 1 : 0);
      gl.disable(gl.BLEND);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.enable(gl.BLEND);
    }
    draw(batch) {
      if (!batch.count) return;
      const gl = this.gl;
      this.use(this.shapes);
      gl.uniform1f(this.fringe, this.split);
      gl.bindVertexArray(this.shapeVAO);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.shapeBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, batch.floats.byteLength, gl.STREAM_DRAW);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, batch.words, 0, batch.count * STRIDE);
      this.issue(batch.count);
    }
    drawPool(pool, birthGain = 1) {
      if (!pool.length) return;
      const gl = this.gl;
      this.use(this.sparks);
      gl.uniform1f(this.birthGain, birthGain);
      gl.bindVertexArray(this.particleVAO);
      while (this.poolCapacity < pool.length) this.poolCapacity *= 2;
      for (let i = 0; i < this.channels.length; i++) {
        const data = pool[this.channels[i]];
        gl.bindBuffer(gl.ARRAY_BUFFER, this.particleBuffers[i]);
        gl.bufferData(gl.ARRAY_BUFFER, this.poolCapacity * data.BYTES_PER_ELEMENT, gl.STREAM_DRAW);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, pool.length);
      }
      this.issue(pool.length);
    }
    issue(count) {
      this.gl.drawArraysInstanced(this.gl.TRIANGLE_STRIP, 0, 4, count);
      this.stats.drawCalls++;
      this.stats.instances += count;
    }
    deactivate() {
      this.active = false;
      this.stats.renderer = 'canvas';
      this.stats.drawCalls = this.stats.instances = this.stats.particles = 0;
      this.canvas.hidden = true;
      this.overlay.classList.remove('world-overlay');
    }
    release() {
      const r = this.resources, gl = this.gl;
      if (!r) return;
      for (const v of r.vaos) gl.deleteVertexArray(v);
      for (const b of r.buffers) gl.deleteBuffer(b);
      for (const t of r.textures) gl.deleteTexture(t);
      for (const p of r.programs) gl.deleteProgram(p);
      this.resources = null;
    }
    dispose() {
      this.deactivate();
      this.canvas.removeEventListener('webglcontextlost', this.onLost);
      this.canvas.removeEventListener('webglcontextrestored', this.onRestored);
      this.observer?.disconnect();
      this.release();
      this.gl.getExtension('WEBGL_lose_context')?.loseContext();
      this.canvas.remove();
    }
  }

  function create(overlay, search) {
    if (new URLSearchParams(search).get('renderer') === 'canvas') {
      console.info('Chaos Engine: Canvas 2D selected.');
      return null;
    }
    const canvas = overlay.ownerDocument.createElement('canvas');
    let renderer;
    try {
      const gl = canvas.getContext('webgl2', {alpha: false, antialias: false, depth: false, stencil: false,
        preserveDrawingBuffer: true});
      if (!gl) throw new Error('WebGL2 unavailable');
      canvas.className = 'world-layer';
      canvas.setAttribute('aria-hidden', 'true');
      renderer = new Renderer(canvas, gl, overlay);
      renderer.initialize();
      overlay.before(canvas);
      // Hiding the lesson toolbar can change the displayed playfield without
      // a window resize. Preserve physics units and follow the overlay exactly.
      renderer.observer = new ResizeObserver(entries => {
        const rect = entries[0].contentRect;
        renderer.resize(overlay.width, overlay.height, rect.width, rect.height, window.devicePixelRatio);
      });
      renderer.observer.observe(overlay);
      return renderer;
    } catch (error) {
      renderer?.dispose();
      console.info('Chaos Engine: using Canvas 2D.', error.message);
      return null;
    }
  }
  return {create, packBody, Batch, backingSize, BALL, BOX, CAPSULE, RING, HALO, FAN, SOLID};
})();
