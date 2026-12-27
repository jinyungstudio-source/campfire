// WebGL2 도우미: 셰이더, 텍스처, 3D 볼륨 렌더 타깃
const GLX = (() => {
  let gl, tri, layersPerDraw = 8;

  function init(canvas) {
    gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('webgl2');
    if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) throw new Error('float');
    gl.getExtension('OES_texture_float_linear');
    layersPerDraw = Math.min(8, gl.getParameter(gl.MAX_DRAW_BUFFERS), gl.getParameter(gl.MAX_COLOR_ATTACHMENTS));
    if (layersPerDraw < 8) layersPerDraw = 4;
    tri = gl.createVertexArray();
    return gl;
  }

  const HEAD = '#version 300 es\nprecision highp float;precision highp int;precision highp sampler2D;precision highp sampler3D;precision highp sampler2DArray;\n';
  const FSV = HEAD + 'out vec2 vUv;void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);vUv=p;gl_Position=vec4(p*2.-1.,0.,1.);}';

  function program(vs, fs, name = '') {
    const p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, vs || FSV], [gl.FRAGMENT_SHADER, fs]]) {
      const sh = gl.createShader(t);
      gl.shaderSource(sh, s.startsWith('#version') ? s : HEAD + s);
      gl.compileShader(sh); gl.attachShader(p, sh);
      p['_' + t] = sh;
    }
    gl.linkProgram(p);
    p.name = name;
    return p;
  }
  // 컴파일을 한꺼번에 맡겨 두고, 처음 쓸 때 결과를 확인한다
  function use(p) {
    if (!p.u) {
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
        const log = [gl.VERTEX_SHADER, gl.FRAGMENT_SHADER].map(t => gl.getShaderInfoLog(p['_' + t])).join('\n') + gl.getProgramInfoLog(p);
        throw new Error('shader ' + p.name + ': ' + log);
      }
      p.u = {}; p.t = {};
      const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
      let unit = 0;
      gl.useProgram(p);
      for (let i = 0; i < n; i++) {
        const a = gl.getActiveUniform(p, i), nm = a.name.replace(/\[0\]$/, ''), loc = gl.getUniformLocation(p, a.name);
        p.u[nm] = { loc, type: a.type };
        if ([gl.SAMPLER_2D, gl.SAMPLER_3D, gl.SAMPLER_2D_ARRAY].includes(a.type)) { p.t[nm] = unit; gl.uniform1i(loc, unit++); }
      }
    }
    gl.useProgram(p);
    return p;
  }
  function set(p, vals) {
    for (const k in vals) {
      const u = p.u[k], v = vals[k];
      if (!u) continue;
      switch (u.type) {
        case gl.FLOAT: v.length !== undefined ? gl.uniform1fv(u.loc, v) : gl.uniform1f(u.loc, v); break;
        case gl.FLOAT_VEC2: gl.uniform2fv(u.loc, v); break;
        case gl.FLOAT_VEC3: gl.uniform3fv(u.loc, v); break;
        case gl.FLOAT_VEC4: gl.uniform4fv(u.loc, v); break;
        case gl.INT: case gl.BOOL: gl.uniform1i(u.loc, v); break;
        case gl.FLOAT_MAT3: gl.uniformMatrix3fv(u.loc, false, v); break;
        case gl.FLOAT_MAT4: gl.uniformMatrix4fv(u.loc, false, v); break;
        default: gl.activeTexture(gl.TEXTURE0 + p.t[k]); gl.bindTexture(v.target, v.tex);
      }
    }
  }

  function tex2D(w, h, ifmt, fmt, type, { filter = gl.LINEAR, wrap = gl.CLAMP_TO_EDGE, data = null, mip = false } = {}) {
    const tex = gl.createTexture(), T = gl.TEXTURE_2D;
    gl.bindTexture(T, tex);
    if (data || !mip) gl.texImage2D(T, 0, ifmt, w, h, 0, fmt, type, data);
    else gl.texStorage2D(T, 1 + Math.floor(Math.log2(Math.max(w, h))), ifmt, w, h);
    gl.texParameteri(T, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : filter);
    gl.texParameteri(T, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(T, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(T, gl.TEXTURE_WRAP_T, wrap);
    return { tex, target: T, w, h };
  }
  function target2D(w, h, ifmt = gl.RGBA16F, fmt = gl.RGBA, type = gl.HALF_FLOAT, o) {
    const t = tex2D(w, h, ifmt, fmt, type, o);
    t.fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.tex, 0);
    return t;
  }
  function vol(n, ifmt, mips = 1) {
    const T = gl.TEXTURE_3D, tex = gl.createTexture();
    gl.bindTexture(T, tex);
    gl.texStorage3D(T, mips, ifmt, n[0], n[1], n[2]);
    gl.texParameteri(T, gl.TEXTURE_MIN_FILTER, mips > 1 ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    gl.texParameteri(T, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(T, w, gl.CLAMP_TO_EDGE);
    const v = { tex, target: T, n, fbos: [] };
    for (let z = 0; z < n[2]; z += layersPerDraw) {
      const f = gl.createFramebuffer(), db = [];
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      for (let i = 0; i < layersPerDraw; i++) {
        if (z + i < n[2]) { gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, tex, 0, z + i); db.push(gl.COLOR_ATTACHMENT0 + i); }
        else db.push(gl.NONE);
      }
      gl.drawBuffers(db);
      v.fbos.push(f);
    }
    gl.clearColor(0, 0, 0, 0);
    for (const f of v.fbos) { gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.clear(gl.COLOR_BUFFER_BIT); }
    return v;
  }
  // 볼륨 커널: 본문은 vec4 kernel(ivec3 c, vec3 uvw) 를 정의한다
  function kernel(body, name) {
    let o = '', m = '';
    for (let i = 0; i < layersPerDraw; i++) {
      o += `layout(location=${i}) out vec4 o${i};\n`;
      m += `{ivec3 c=ivec3(p,uZ+${i});o${i}=kernel(c,(vec3(c)+.5)/uN);}\n`;
    }
    return program(null, `uniform int uZ;uniform vec3 uN;\n${body}\n${o}void main(){ivec2 p=ivec2(gl_FragCoord.xy);\n${m}}`, name);
  }
  function run3D(p, dst, vals) {
    use(p); set(p, vals); set(p, { uN: dst.n });
    gl.viewport(0, 0, dst.n[0], dst.n[1]);
    gl.bindVertexArray(tri);
    dst.fbos.forEach((f, i) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      gl.uniform1i(p.u.uZ.loc, i * layersPerDraw);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    });
  }
  function full(p, dst, vals) {
    use(p); set(p, vals);
    gl.bindFramebuffer(gl.FRAMEBUFFER, dst ? dst.fbo : null);
    if (dst) gl.viewport(0, 0, dst.w, dst.h);
    gl.bindVertexArray(tri);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  // attrs: [[location, size, Float32Array, divisor]]
  function mesh(attrs, index) {
    const vao = gl.createVertexArray(), bufs = {};
    gl.bindVertexArray(vao);
    for (const [loc, size, data, div] of attrs) {
      const b = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, data, div === undefined ? gl.STATIC_DRAW : gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
      if (div) gl.vertexAttribDivisor(loc, div);
      bufs[loc] = b;
    }
    let count = attrs[0][2].length / attrs[0][1];
    if (index) {
      const b = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW);
      count = index.length;
    }
    gl.bindVertexArray(null);
    return { vao, count, indexed: !!index, bufs };
  }
  function draw(m, inst) {
    gl.bindVertexArray(m.vao);
    if (inst !== undefined) gl.drawElementsInstanced(gl.TRIANGLES, m.count, gl.UNSIGNED_INT, 0, inst);
    else gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_INT, 0);
  }
  return { init, program, use, set, tex2D, target2D, vol, kernel, run3D, full, mesh, draw, get gl() { return gl; } };
})();
