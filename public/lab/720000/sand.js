// /lab/720000/ — the heap as loose earth, for a screen that is being tilted. Runs on the graphics card (WebGL2).
// The picture is the state: one pixel, one grain. It is cut into blocks of 2 × 2, shifted by one every step, and
// inside a block grains only change places, so none is ever lost or made. Gravity has eight directions here;
// the ones in between are a mix of two neighbours (Model.lean).
// Coordinates of the methods are those of the page: x to the right, y down. The texture itself is y up.
(function () {
  var QUAD = '#version 300 es\nvoid main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0,1);}';
  var HEAD = '#version 300 es\nprecision highp float;precision highp int;precision highp sampler2D;uniform sampler2D s;';

  var STEP = HEAD + [
    'uniform int off,rot,diag,far;uniform ivec2 size,org;uniform uint tick;out vec4 o;',
    'ivec2 turn(ivec2 q,int r){return r==0?q:r==1?ivec2(1-q.y,q.x):r==2?1-q:ivec2(q.y,1-q.x);}',
    'uint hash(uvec3 v){v=v*1664525u+1013904223u;v.x+=v.y*v.z;v.y+=v.z*v.x;v.z+=v.x*v.y;v^=v>>16u;v.x+=v.y*v.z;return v.x;}',
    'ivec2 base,rest;int at(int x,int y){ivec2 p=base+turn(ivec2(x,y),rot);p=p*far+rest-org;if(p.x<0||p.y<0)return 2;',
    ' if(p.x>=size.x||p.y>=size.y)return 2;return texelFetch(s,p,0).r>.5?1:0;}',   // 2: the wall
    'void main(){ivec2 p=ivec2(gl_FragCoord.xy)+org;rest=p%far;p/=far;base=((p+off)/2)*2-off;ivec2 me=turn(p-base,(4-rot)%4);',
    ' int a=at(0,0),b=at(1,0),c=at(0,1),d=at(1,1);',
    ' uint h=hash(uvec3((base+2)*far+rest,tick));bool coin=(h&1u)==0u;',
    ' if((h&14u)!=0u){',                                                                          // now and then a block lingers: earth, not a lattice
    ' if(diag==0){',                                                                              // down is from c to a and from d to b
    '  bool m=false;',
    '  if(far>1)m=(c==1&&a==0)||(d==1&&b==0);else{if(c==1&&a==0){a=1;c=0;m=true;} if(d==1&&b==0){b=1;d=0;m=true;}}',
    '  if(!m){if(c==1&&a!=0&&d==0&&b==0){c=0;b=1;}else if(d==1&&b!=0&&c==0&&a==0){d=0;a=1;}}',
    ' }else{',                                                                                    // down is from d to a
    '  if(a==0){if(b==1&&(c!=1||coin)){b=0;a=1;}else if(c==1){c=0;a=1;}else if(d==1&&far==1){d=0;a=1;}}',
    '  else if(d==1&&(b==0||c==0)){d=0;if(b==0&&(c!=0||coin))b=1;else c=1;}',
    ' }}',
    ' int v=me.y==0?(me.x==0?a:b):(me.x==0?c:d);o=vec4(v==1?1.:0.,0,0,1);}'].join('\n');
  // A tall slope would take minutes to run down pixel by pixel, so grains also slide by leaps: the four cells of a block are then
  // not neighbours but lie `far` pixels apart. The fall itself is always pixel by pixel.
  // how many grains there are in every square of 8 × 8
  var COUNT = HEAD + 'uniform ivec2 size;out vec4 o;void main(){ivec2 b=ivec2(gl_FragCoord.xy)*8;int n=0;for(int y=0;y<8;y++)for(int x=0;x<8;x++){' +
    'ivec2 p=b+ivec2(x,y);if(p.x<size.x&&p.y<size.y&&texelFetch(s,p,0).r>.5)n++;}o=vec4(float(n)/255.);}';
  var SHOW = HEAD + 'out vec4 o;void main(){o=vec4(0,0,0,texelFetch(s,ivec2(gl_FragCoord.xy),0).r>.5?1.:0.);}';
  var DROP = '#version 300 es\nin vec2 p;uniform ivec2 size;void main(){gl_PointSize=1.;gl_Position=vec4((p+.5)/vec2(size)*2.-1.,0,1);}';
  var ONE = '#version 300 es\nprecision highp float;out vec4 o;void main(){o=vec4(1);}';

  var LEAPS = [3, 8, 32];

  window.Sand = function (canvas) {
    var gl = canvas.getContext('webgl2', { alpha: true, antialias: false, depth: false, stencil: false });
    if (!gl) return null;
    var prog = {}, W = 0, H = 0, cw = 0, ch = 0, tex = [], fbo = [], cur = 0, small, smallF, tick = 0, waiting = null;

    function program(v, f) {
      var p = gl.createProgram();
      [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]].forEach(function (x) {
        var sh = gl.createShader(x[0]); gl.shaderSource(sh, x[1]); gl.compileShader(sh); gl.attachShader(p, sh);
        if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(sh));
      });
      gl.bindAttribLocation(p, 0, 'p'); gl.linkProgram(p);
      var u = {};
      ['off', 'rot', 'diag', 'far', 'org', 'size', 'tick'].forEach(function (n) { u[n] = gl.getUniformLocation(p, n); });
      return { p: p, u: u };
    }
    prog.step = program(QUAD, STEP); prog.count = program(QUAD, COUNT); prog.show = program(QUAD, SHOW); prog.drop = program(DROP, ONE);
    var none = gl.createVertexArray(), some = gl.createVertexArray(), points = gl.createBuffer(), pbo = gl.createBuffer();
    gl.bindVertexArray(some); gl.bindBuffer(gl.ARRAY_BUFFER, points);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);

    function surface(w, h, fmt, from, data) {
      var t = gl.createTexture(), f = gl.createFramebuffer();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, fmt, w, h, 0, from, gl.UNSIGNED_BYTE, data || null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      return [t, f];
    }
    function pass(p, to, w, h) {
      gl.useProgram(p.p); gl.bindVertexArray(none);
      gl.bindFramebuffer(gl.FRAMEBUFFER, to); gl.viewport(0, 0, w, h);
      gl.bindTexture(gl.TEXTURE_2D, tex[cur]);
      if (p.u.size) gl.uniform2i(p.u.size, W, H);
    }
    function forget() { if (waiting) { gl.deleteSync(waiting); waiting = null; } }

    return {
      // grains: one byte for a pixel of the page, row by row from the top
      load: function (w, h, grains) {
        var up = new Uint8Array(w * h), y, i;
        for (y = 0; y < h; y++) up.set(grains.subarray(y * w, y * w + w), (h - 1 - y) * w);
        for (i = 0; i < up.length; i++) if (up[i]) up[i] = 255;
        tex.concat(small || []).forEach(function (t) { gl.deleteTexture(t); });
        fbo.concat(smallF || []).forEach(function (f) { gl.deleteFramebuffer(f); });
        forget();
        W = w; H = h; cw = Math.ceil(w / 8); ch = Math.ceil(h / 8); cur = 0;
        canvas.width = w; canvas.height = h;
        var a = surface(w, h, gl.R8, gl.RED, up), b = surface(w, h, gl.R8, gl.RED), c = surface(cw, ch, gl.RGBA8, gl.RGBA);
        tex = [a[0], b[0]]; fbo = [a[1], b[1]]; small = c[0]; smallF = c[1];
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pbo); gl.bufferData(gl.PIXEL_PACK_BUFFER, cw * ch * 4, gl.STREAM_READ); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      },
      read: function () {
        var raw = new Uint8Array(W * H * 4), out = new Uint8Array(W * H), x, y;
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo[cur]); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, raw);
        for (y = 0; y < H; y++) for (x = 0; x < W; x++) out[(H - 1 - y) * W + x] = raw[(y * W + x) * 4] > 127 ? 1 : 0;
        return out;
      },
      // xy: pairs of whole numbers; a grain that lands on another one is lost, the caller counts and adds it again
      add: function (xy) {
        for (var i = 1; i < xy.length; i += 2) xy[i] = H - 1 - xy[i];
        gl.useProgram(prog.drop.p); gl.bindVertexArray(some); gl.bindBuffer(gl.ARRAY_BUFFER, points);
        gl.bufferData(gl.ARRAY_BUFFER, xy, gl.STREAM_DRAW);
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo[cur]); gl.viewport(0, 0, W, H); gl.uniform2i(prog.drop.u.size, W, H);
        gl.drawArrays(gl.POINTS, 0, xy.length / 2);
      },
      // lean: { k, next, p } of Model.lean — direction k, and with the probability p its neighbour
      step: function (lean, times) {
        for (var i = -LEAPS.length; i < times; i++) {
          tick++;
          var k = Math.random() < lean.p ? lean.next : lean.k, diag = k % 2, u = prog.step.u;
          pass(prog.step, fbo[1 - cur], W, H);
          var far = i < 0 ? LEAPS[-i - 1] : 1;
          gl.uniform1i(u.far, far); gl.uniform2i(u.org, i < 0 ? Math.floor(Math.random() * far * 2) : 0, i < 0 ? Math.floor(Math.random() * far * 2) : 0);   // a new net for every leap, or it shows
          gl.uniform1i(u.off, i < 0 ? 0 : tick & 1); gl.uniform1ui(u.tick, tick);
          gl.uniform1i(u.diag, diag); gl.uniform1i(u.rot, diag ? (k + 1) / 2 % 4 : k / 2);
          gl.drawArrays(gl.TRIANGLES, 0, 3);
          cur = 1 - cur;
        }
      },
      draw: function () { pass(prog.show, null, W, H); gl.drawArrays(gl.TRIANGLES, 0, 3); },
      // asks the card for the number of grains in every square; returns it some frames later, null until then
      ask: function () {
        if (waiting) return false;
        pass(prog.count, smallF, cw, ch); gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pbo); gl.readPixels(0, 0, cw, ch, gl.RGBA, gl.UNSIGNED_BYTE, 0); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
        waiting = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush();
        return true;
      },
      answer: function () {
        if (!waiting) return null;
        var st = gl.clientWaitSync(waiting, 0, 0);
        if (st !== gl.ALREADY_SIGNALED && st !== gl.CONDITION_SATISFIED) return null;
        forget();
        var raw = new Uint8Array(cw * ch * 4), n = new Uint8Array(cw * ch), sum = 0, i;
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pbo); gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, raw); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
        for (i = 0; i < n.length; i++) { n[i] = raw[i * 4]; sum += n[i]; }
        return { n: n, cols: cw, rows: ch, sum: sum };
      },
    };
  };
})();
