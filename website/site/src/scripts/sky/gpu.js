// Small WebGL2 helper shared by every simulation. No libraries.
const VS = `#version 300 es
void main(){gl_Position=vec4(vec2(gl_VertexID%2,gl_VertexID/2)*4.-1.,0.,1.);}`;

export function gpu(canvas, options = {}) {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, powerPreference: 'high-performance', ...options });
  if (!gl || !gl.getExtension('EXT_color_buffer_float')) return null;
  const parallel = gl.getExtension('KHR_parallel_shader_compile');
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  const shader = (type, source) => { const s = gl.createShader(type); gl.shaderSource(s, source); gl.compileShader(s); return s; };

  const HEAD = '#version 300 es\nprecision highp float;precision highp int;precision highp sampler2D;\n';
  // Starts every compile at once, then waits without blocking the page. A source is a fragment shader, or [vertex, fragment].
  async function programs(sources) {
    const full = shader(gl.VERTEX_SHADER, VS), out = {};
    for (const [name, source] of Object.entries(sources)) {
      const [v, f] = Array.isArray(source) ? source : [null, source];
      const p = gl.createProgram(), vs = v ? shader(gl.VERTEX_SHADER, HEAD + v) : full, fs = shader(gl.FRAGMENT_SHADER, HEAD + f);
      gl.attachShader(p, vs); gl.attachShader(p, fs); gl.linkProgram(p);
      out[name] = { p, fs, vs, at: {} };
    }
    for (const [name, o] of Object.entries(out)) {
      while (parallel && !gl.getProgramParameter(o.p, parallel.COMPLETION_STATUS_KHR)) await new Promise(r => setTimeout(r, 4));
      if (!gl.getProgramParameter(o.p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(name + ': ' + (gl.getShaderInfoLog(o.fs) || gl.getShaderInfoLog(o.vs) || gl.getProgramInfoLog(o.p)));
      // asked now, because asking makes the page wait for the graphics card, and the first draw may be in the middle of a scroll
      for (let i = 0, n = gl.getProgramParameter(o.p, gl.ACTIVE_UNIFORMS); i < n; i++) { const k = gl.getActiveUniform(o.p, i).name; o.at[k] = o.at[k.replace('[0]', '')] = gl.getUniformLocation(o.p, k); }
    }
    return out;
  }

  // A drawing surface with one or more float layers. `fine` names the layers that need full precision.
  function target(w, h, layers = 1, { wrap = false, linear = true, mips = false, fine = [] } = {}) {
    const f = gl.createFramebuffer(), tex = [];
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    for (let i = 0; i < layers; i++) {
      const t = gl.createTexture(); tex.push(t);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texStorage2D(gl.TEXTURE_2D, mips ? Math.floor(Math.log2(Math.max(w, h))) + 1 : 1, fine.includes(i) ? gl.RGBA32F : gl.RGBA16F, w, h);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : linear ? gl.LINEAR : gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, linear ? gl.LINEAR : gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap ? gl.REPEAT : gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      if (mips && aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0);
    }
    gl.drawBuffers(tex.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
    return { f, tex, w, h, mip() { gl.bindTexture(gl.TEXTURE_2D, tex[0]); gl.generateMipmap(gl.TEXTURE_2D); }, free() { tex.forEach(t => gl.deleteTexture(t)); gl.deleteFramebuffer(f); } };
  }

  // Draws one full-surface pass. Uniforms: a number, an array of 2 to 4, a Float32Array of vec4s, or a texture.
  // `points` draws that many points instead, added to what is there ('add') or laid over it ('over'). Below 0: that many squares. [corners, many]: that many ribbons.
  function draw(o, to, uniforms = {}, points = 0, blend = 'add') {
    gl.useProgram(o.p);
    let unit = 0;
    for (const [k, v] of Object.entries(uniforms)) {
      const at = o.at[k] ??= gl.getUniformLocation(o.p, k);
      if (v instanceof WebGLTexture) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, v); gl.uniform1i(at, unit++); }
      else if (v instanceof Float32Array) gl.uniform4fv(at, v);
      else if (Array.isArray(v)) gl['uniform' + v.length + 'f'](at, ...v);
      else gl.uniform1f(at, v);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, to ? to.f : null);
    gl.viewport(0, 0, to ? to.w : canvas.width, to ? to.h : canvas.height);
    if (!points) return gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.BLEND); gl.blendFunc(blend === 'add' ? gl.ONE : gl.SRC_ALPHA, blend === 'add' ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
    if (points[1] || points < 0) gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, points[0] || 4, points[1] || -points); else gl.drawArrays(gl.POINTS, 0, points); gl.disable(gl.BLEND);
  }
  const clear = (to, c = [0, 0, 0, 0]) => { gl.bindFramebuffer(gl.FRAMEBUFFER, to ? to.f : null); gl.clearColor(...c); gl.clear(gl.COLOR_BUFFER_BIT); };
  return { gl, programs, target, draw, clear };
}
