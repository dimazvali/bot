// /lab/snowflake/: the crystal on the GPU. The same rules as SNOWFLAKE.Sim (sim.js) in three WebGL2 passes per
// step on an RGBA32F texture (d, b, c, a per site), and the picture: a shader that reads the lattice, smooths it
// between sites and lights the crystal mass as relief. Without float render targets the CPU model grows the
// crystal and its state is uploaded to the same texture, so the picture is the same.
(function () {
  'use strict';
  var F = window.SNOWFLAKE;

  var VS = '#version 300 es\nin vec2 p;out vec2 uv;void main(){uv=p*.5+.5;gl_Position=vec4(p,0.,1.);}';
  var HEAD = '#version 300 es\nprecision highp float;precision highp int;precision highp sampler2D;\n' +
    'uniform sampler2D S;uniform int N;uniform float R;out vec4 o;\n' +
    'const ivec2 NB[6]=ivec2[6](ivec2(1,0),ivec2(-1,0),ivec2(0,1),ivec2(0,-1),ivec2(1,-1),ivec2(-1,1));\n' +
    'vec4 at(ivec2 q){return texelFetch(S,clamp(q,ivec2(0),ivec2(N-1)),0);}\n' +
    'bool inDisc(ivec2 q){float m=float(N/2);float X=float(q.x)-m+(float(q.y)-m)*.5,Y=(float(q.y)-m)*.8660254;return X*X+Y*Y<=R*R;}\n' +
    'int nAtt(ivec2 q){int n=0;for(int k=0;k<6;k++)n+=at(q+NB[k]).w>.5?1:0;return n;}\n';
  // a change of the environment's vapour: every free site shifts
  var SHIFT = HEAD + 'uniform float dr;void main(){ivec2 q=ivec2(gl_FragCoord.xy);vec4 s=at(q);if(s.w<.5)s.x=max(0.,s.x+dr);o=s;}';
  // 1. diffusion
  var DIFF = HEAD + 'void main(){ivec2 q=ivec2(gl_FragCoord.xy);vec4 s=at(q);o=s;' +
    'if(!inDisc(q))return;if(s.w>.5){o.x=0.;return;}float sum=s.x;' +
    'for(int k=0;k<6;k++){vec4 n=at(q+NB[k]);sum+=n.w>.5?s.x:n.x;}o.x=sum/7.;}';
  // 2. freezing on the boundary
  var FREEZE = HEAD + 'uniform float kappa;void main(){ivec2 q=ivec2(gl_FragCoord.xy);vec4 s=at(q);o=s;' +
    'if(s.w>.5||!inDisc(q))return;if(nAtt(q)==0)return;o.y=s.y+(1.-kappa)*s.x;o.z=s.z+kappa*s.x;o.x=0.;}';
  // 3. attachment, melting of the boundary, erosion, noise, the rim
  var ATTACH = HEAD + 'uniform float beta,alpha,theta,mu,gamma,sigma,erode,rho;uniform uint seed,t;\n' +
    'float hash(uint x,uint y,uint s){uint h=(x*0x8da6b343u)^(y*0xd8163841u)^(s*0xcb1ab31fu);h=(h^(h>>16u))*0x7feb352du;h=(h^(h>>15u))*0x846ca68bu;h^=h>>16u;return float(h)/4294967296.;}\n' +
    'void main(){ivec2 q=ivec2(gl_FragCoord.xy);vec4 s=at(q);o=s;' +
    'if(q.x==0||q.y==0||q.x==N-1||q.y==N-1){o.x=rho;return;}' +
    'if(!inDisc(q))return;int n=nAtt(q);' +
    'if(s.w>.5){if(erode>0.&&n<6){o.z=s.z-erode*float(6-n)*.5;if(o.z<=.05)o=vec4(s.x+max(o.z,0.)+s.y,0.,0.,0.);}return;}' +
    'if(n>0){bool att=n>=4;' +
    'if(n<=2)att=s.y>=beta;else if(n==3){if(s.y>=1.)att=true;else if(s.y>=alpha){float sd=0.;for(int k=0;k<6;k++)sd+=at(q+NB[k]).x;att=sd<theta;}}' +
    'if(att){o=vec4(s.x,0.,s.z+s.y,1.);return;}' +
    'float y=mu*s.y+gamma*s.z;o.y=s.y-mu*s.y;o.z=s.z-gamma*s.z;o.x=s.x+y;}' +
    'if(sigma>0.)o.x*=hash(uint(q.x),uint(q.y),t*7919u+seed)<.5?1.-sigma:1.+sigma;}';

  // the picture. view: centre of the screen in lattice units (x right, y down, 1 = one site), px per site
  var DRAW = '#version 300 es\nprecision highp float;precision highp sampler2D;\n' +
    'uniform sampler2D S;uniform int N;uniform vec2 res,off;uniform float scale,drop,melt,glow,fade;in vec2 uv;out vec4 o;\n' +
    'vec4 at(ivec2 q){if(q.x<0||q.y<0||q.x>=N||q.y>=N)return vec4(0.);return texelFetch(S,q,0);}\n' +
    // lattice point (x, y) → the crystal (alpha, height) by barycentric blending of the three nearest sites
    'vec2 field(vec2 P){float m=float(N/2);float r=P.y/.8660254,qq=P.x-r*.5;vec2 a=vec2(qq,r)+m;vec2 f=fract(a);ivec2 b=ivec2(floor(a));' +
    'vec4 A,B,C;vec3 w;if(f.x+f.y<1.){A=at(b);B=at(b+ivec2(1,0));C=at(b+ivec2(0,1));w=vec3(1.-f.x-f.y,f.x,f.y);}' +
    'else{A=at(b+ivec2(1,1));B=at(b+ivec2(0,1));C=at(b+ivec2(1,0));w=vec3(f.x+f.y-1.,1.-f.x,1.-f.y);}' +
    'float al=dot(w,vec3(A.w,B.w,C.w));float h=dot(w,vec3(A.w*A.z,B.w*B.z,C.w*C.z));float bl=dot(w,vec3(A.y,B.y,C.y));return vec2(al,h+bl*.15);}\n' +
    'void main(){vec2 px=(uv-.5)*res-off;vec2 P=px/scale;' +
    'vec2 f=field(P);float e=max(.6/scale,.35);' +
    'float hx=field(P+vec2(e,0.)).y-field(P-vec2(e,0.)).y,hy=field(P+vec2(0.,e)).y-field(P-vec2(0.,e)).y;' +
    // background: deep night blue with a soft vignette
    'float v=length(uv-.5);vec3 bg=mix(vec3(.05,.09,.19),vec3(.015,.03,.08),smoothstep(.1,.85,v));' +
    'float al=smoothstep(.3,.7,f.x);' +
    'vec3 n=normalize(vec3(-hx*2.4,-hy*2.4,.55*e*2.));vec3 L=normalize(vec3(-.45,-.6,.66));' +
    'float lam=max(dot(n,L),0.),spec=pow(max(dot(reflect(-L,n),vec3(0.,0.,1.)),0.),18.);' +
    'float slope=clamp(length(vec2(hx,hy))/(2.*e)*1.6,0.,1.);' +
    'float rim=1.-smoothstep(.0,.5,abs(f.x-.5)*2.);' +
    // clear ice: the background shows through, ridges and edges catch the light
    'vec3 tint=mix(vec3(.30,.48,.78),vec3(.62,.80,1.),clamp(f.y*.8-.2,0.,1.));' +
    'vec3 col=mix(bg,tint,.62)*(.55+.55*lam)+vec3(.86,.94,1.)*slope*.55+spec*vec3(.9,.97,1.)*.6+vec3(.7,.88,1.)*rim*.55*glow;' +
    'col=mix(col,vec3(.5,.62,.75)*(.6+.5*lam)+spec*.9,melt);' +
    'vec3 c=mix(bg,col,al*(1.-.35*melt)*(1.-fade));' +
    // a drop that the melted crystal becomes
    'if(drop>0.){float rr=length(P)/(drop);if(rr<1.){float z=sqrt(1.-rr*rr);vec3 dn=normalize(vec3(P/drop,z));' +
    'float dl=max(dot(dn,L),0.),ds=pow(max(dot(reflect(-L,dn),vec3(0.,0.,1.)),0.),40.);' +
    'vec3 dc=mix(bg*1.6+vec3(.04,.08,.14),vec3(.6,.75,.9),pow(1.-z,2.))+ds*1.2+dl*.08;c=mix(c,dc,smoothstep(1.,.96,rr));}}' +
    'o=vec4(c,1.);}';

  function compile(gl, vs, fs) {
    function sh(type, src) {
      var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) + '\n' + src);
      return s;
    }
    var p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
    gl.bindAttribLocation(p, 0, 'p'); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    var u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (var i = 0; i < n; i++) { var a = gl.getActiveUniform(p, i); u[a.name] = gl.getUniformLocation(p, a.name); }
    return { p: p, u: u };
  }

  // Engine(canvas, { N, cpu }) — grows one crystal and draws it.
  function Engine(canvas, opt) {
    opt = opt || {};
    var gl = canvas.getContext('webgl2', { antialias: false, preserveDrawingBuffer: true, alpha: false });
    if (!gl) throw new Error('webgl2');
    this.gl = gl; this.canvas = canvas;
    var gpu = !opt.cpu && !!gl.getExtension('EXT_color_buffer_float');
    this.gpu = gpu;
    var N = this.N = opt.N || (gpu ? 512 : 301);
    var buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.draw_ = compile(gl, VS, DRAW);
    function tex() {
      var t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, N, N, 0, gl.RGBA, gl.FLOAT, null);
      ['TEXTURE_MIN_FILTER', 'TEXTURE_MAG_FILTER'].forEach(function (k) { gl.texParameteri(gl.TEXTURE_2D, gl[k], gl.NEAREST); });
      ['TEXTURE_WRAP_S', 'TEXTURE_WRAP_T'].forEach(function (k) { gl.texParameteri(gl.TEXTURE_2D, gl[k], gl.CLAMP_TO_EDGE); });
      return t;
    }
    this.tex = [tex()];
    if (gpu) {
      this.tex.push(tex());
      this.fb = this.tex.map(function (t) {
        var f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
        return f;
      });
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) { this.gpu = gpu = false; this.tex = [this.tex[0]]; }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    if (gpu) {
      this.prog = { shift: compile(gl, VS, SHIFT), diff: compile(gl, VS, DIFF), freeze: compile(gl, VS, FREEZE), attach: compile(gl, VS, ATTACH) };
      this.row = new Float32Array(N * 4);
    } else {
      this.cpu = new F.Sim(N, 1);
      this.up = new Float32Array(N * N * 4);
    }
    this.cur = 0; this.t = 0; this.frames = 0; this.radius = 0; this.extent = 0; this.rho = 0; this.seed = 1; this.alive = true;
  }
  Engine.prototype.reset = function (rho, seed) {
    var gl = this.gl, N = this.N, m = N >> 1;
    this.seed = (seed >>> 0) || 1; this.t = 0; this.frames = 0; this.radius = 0; this.extent = 0; this.rho = rho; this.alive = true;
    if (!this.gpu) { this.cpu.seed = this.seed; this.cpu.reset(rho); this.upload(); return; }
    var init = this.init || (this.init = new Float32Array(N * N * 4));
    init.fill(0);
    for (var k = 0; k < N * N; k++) init[k * 4] = rho;
    var c = (m * N + m) * 4; init[c] = 0; init[c + 2] = 1; init[c + 3] = 1;
    gl.bindTexture(gl.TEXTURE_2D, this.tex[0]);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, N, N, gl.RGBA, gl.FLOAT, init);
    this.cur = 0;
  };
  Engine.prototype.upload = function () {
    var gl = this.gl, s = this.cpu, N = this.N, u = this.up;
    for (var k = 0; k < N * N; k++) { u[k * 4] = s.d[k]; u[k * 4 + 1] = s.b[k]; u[k * 4 + 2] = s.c[k]; u[k * 4 + 3] = s.a[k]; }
    gl.bindTexture(gl.TEXTURE_2D, this.tex[0]);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, N, N, gl.RGBA, gl.FLOAT, u);
  };
  // the program's uniforms that hold for the whole frame: the state texture, its size, the active disc
  Engine.prototype.use = function (pr) {
    var gl = this.gl;
    gl.useProgram(pr.p);
    gl.uniform1i(pr.u.S, 0); gl.uniform1i(pr.u.N, this.N); if (pr.u.R) gl.uniform1f(pr.u.R, this.R);
    return pr.u;
  };
  Engine.prototype.pass = function (pr) {
    var gl = this.gl, nx = 1 - this.cur;
    gl.useProgram(pr.p);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb[nx]);
    gl.bindTexture(gl.TEXTURE_2D, this.tex[this.cur]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    this.cur = nx;
  };
  // n steps with parameters p (SNOWFLAKE.params)
  Engine.prototype.step = function (p, n) {
    if (!this.alive || n <= 0) return;
    this.frames++;
    if (!this.gpu) {
      // the CPU model is slow: a time budget per frame, the fall waits for it
      var t0 = performance.now();
      for (var i = 0; i < n && performance.now() - t0 < 12; i++) { this.cpu.step(p); this.t++; }
      this.radius = this.cpu.radius; this.rho = this.cpu.rho;
      if (this.frames % 6 === 0) this.measure();
      this.upload();
      return;
    }
    var gl = this.gl, pr = this.prog, u, m = this.N >> 1;
    gl.viewport(0, 0, this.N, this.N); gl.disable(gl.BLEND); gl.activeTexture(gl.TEXTURE0);
    this.R = Math.min(m - 2, Math.round(this.radius * 1.6 + 24));
    if (p.rho !== this.rho) {
      u = this.use(pr.shift); gl.uniform1f(u.dr, p.rho - this.rho); this.rho = p.rho;
      this.pass(pr.shift);
    }
    this.use(pr.diff);
    u = this.use(pr.freeze); gl.uniform1f(u.kappa, p.kappa);
    u = this.use(pr.attach);
    gl.uniform1f(u.beta, p.beta); gl.uniform1f(u.alpha, p.alpha); gl.uniform1f(u.theta, p.theta);
    gl.uniform1f(u.mu, p.mu); gl.uniform1f(u.gamma, p.gamma); gl.uniform1f(u.sigma, p.sigma);
    gl.uniform1f(u.erode, p.erode || 0); gl.uniform1f(u.rho, p.rho); gl.uniform1ui(u.seed, this.seed);
    for (var k = 0; k < n; k++) {
      this.pass(pr.diff);
      this.pass(pr.freeze);
      gl.useProgram(pr.attach.p); gl.uniform1ui(u.t, this.t);
      this.pass(pr.attach);
      this.t++;
    }
    if (this.frames % 6 === 0) this.measure();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  };
  // The crystal's current extent along two lattice axes (a row and a column through the centre) and whether its
  // centre is still there: read back from the GPU, or straight from the CPU model, every few frames.
  Engine.prototype.measure = function () {
    var N = this.N, m = N >> 1, max = 0, i, row, col;
    if (this.gpu) {
      var gl = this.gl, r = this.row;
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb[this.cur]);
      gl.readPixels(0, m, N, 1, gl.RGBA, gl.FLOAT, r);
      row = []; for (i = 0; i < N; i++) row.push(r[i * 4 + 3] > 0.5);
      gl.readPixels(m, 0, 1, N, gl.RGBA, gl.FLOAT, r);
      col = []; for (i = 0; i < N; i++) col.push(r[i * 4 + 3] > 0.5);
    } else {
      var a = this.cpu.a;
      row = []; col = [];
      for (i = 0; i < N; i++) { row.push(!!a[m * N + i]); col.push(!!a[i * N + m]); }
    }
    for (i = 0; i < N; i++) if (row[i] || col[i]) max = Math.max(max, Math.abs(i - m));
    this.alive = row[m];
    // the radius only matters for the active disc: it stays where it was while the crystal melts
    this.radius = Math.max(this.radius, max);
    this.extent = max;
  };
  // draw: scale = px per site; o = { ox, oy (offset of the centre, device px), drop (radius in sites, 0 none),
  // melt 0…1, fade 0…1, glow 0…1 }
  Engine.prototype.render = function (scale, o) {
    o = o || {};
    var gl = this.gl, c = this.canvas, pr = this.draw_;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, c.width, c.height);
    gl.useProgram(pr.p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tex[this.cur]);
    gl.uniform1i(pr.u.S, 0); gl.uniform1i(pr.u.N, this.N);
    gl.uniform2f(pr.u.res, c.width, c.height); gl.uniform2f(pr.u.off, o.ox || 0, -(o.oy || 0)); gl.uniform1f(pr.u.scale, scale);
    gl.uniform1f(pr.u.drop, o.drop || 0); gl.uniform1f(pr.u.melt, o.melt || 0);
    gl.uniform1f(pr.u.glow, o.glow == null ? 1 : o.glow); gl.uniform1f(pr.u.fade, o.fade || 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  window.SnowEngine = Engine;
})();
