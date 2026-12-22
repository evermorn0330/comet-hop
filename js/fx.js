// 渲染与特效：全 3D 场景。
// 玩法平面是水平的：玩法坐标 (x, y) 对应 3D 坐标 (x - 200, 0, y)，y 越小离镜头越远。
const FX = (() => {
  const T = window.THREE, TAU = Math.PI * 2;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
  const lin = h => new T.Color(h).convertSRGBToLinear();

  // 每颗星球：亮色、暗色
  const PAL = [['#ff8a65', '#8e2f1a'], ['#f7c964', '#94601a'], ['#74dcc4', '#176b63'], ['#8fb8ff', '#2f4fa8'], ['#ff9dbf', '#95315a'], ['#f3ead2', '#8a7a5c']];
  let COL, HOT, SAND, CREAM, SMOKE;

  let R, scene, cam, ui, ux, W = 1, H = 1, ratio = 2, soft = false;
  let trauma = 0, flash = 0, lastFlash = -9, ca = 0, punch = 0, cine = 1, heat = 0, now = 0, roll = 0;
  let camX = 0, viewD = 900;
  const v3 = () => new T.Vector3();
  let U, rt, b1a, b1b, b2a, b2b, quad, qScene, qCam, mBright, mBlur, mComp;
  let planetGeo, planets = new Map(), rocks = [], meteorPool, dustPool, debrisPool, beltPool, abyss;
  let comet, eyes, trail, ps, fireballs = [], rings = [], waves = [];
  const debris = [], pops = [], callouts = [];

  // ---------- 着色器 ----------
  const LIT = `
uniform vec3 uSun,uCP,uCC,uBP,uBC;
vec3 lit(vec3 n,vec3 p,vec3 a){
  vec3 c=a*(vec3(.09,.2,.23)*(.65+.35*n.y)+vec3(1.5,1.2,.92)*max(dot(n,uSun),0.));
  c+=a*vec3(1.1,.3,.16)*pow(max(dot(n,normalize(vec3(.55,-.1,-.8))),0.),1.5)*.8;
  vec3 l=uCP-p;float q=dot(l,l);c+=a*uCC*max(dot(n,normalize(l)),0.)*(1500./(q+1500.));
  l=uBP-p;q=dot(l,l);c+=a*uBC*(max(dot(n,normalize(l)),0.)*.8+.2)*(16000./(q+16000.));
  return c;}`;
  const VQ = `varying vec2 vU;void main(){vU=uv;gl_Position=vec4(position.xy,0.,1.);}`;

  const NOISE_F = `precision highp float;varying vec2 vU;
float h(vec2 p,float P){p=mod(p,P);vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float n(vec2 p,float P){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(h(i,P),h(i+vec2(1,0),P),f.x),mix(h(i+vec2(0,1),P),h(i+vec2(1,1),P),f.x),f.y);}
float fbm(vec2 u,float P,float o){float s=0.,a=.5;for(int i=0;i<5;i++){s+=a*n(u*P+o,P);P*=2.;a*=.5;o+=7.;}return s/.97;}
void main(){gl_FragColor=vec4(fbm(vU,4.,0.),fbm(vU,7.,13.),abs(fbm(vU,5.,31.)*2.-1.),fbm(vU,16.,57.));}`;

  const ABYSS_V = `uniform mat4 uIVP;varying vec3 vR;void main(){vec4 a=uIVP*vec4(position.xy,1.,1.);vR=a.xyz/a.w-cameraPosition;gl_Position=vec4(position.xy,.9999,1.);}`;
  const ABYSS_F = `uniform sampler2D uN;uniform float uT,uInt,uBg;varying vec3 vR;
float hs(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float stars(vec2 p,float d){vec2 i=floor(p),f=fract(p)-.5;float r=hs(i);vec2 o=(vec2(hs(i+7.),hs(i+19.))-.5)*.7;
 return step(1.-d,r)*smoothstep(.09,.0,length(f-o))*(.55+.45*sin(uT*2.+r*90.));}
void main(){
 vec3 r=normalize(vR);float dn=max(-r.y,.02);
 vec2 p=cameraPosition.xz+r.xz*((cameraPosition.y+900.)/dn);
 vec2 q=cameraPosition.xz+r.xz*((cameraPosition.y+2200.)/dn);
 float a=texture2D(uN,q/5200.+vec2(uT*.002,0.)).r;
 float b=texture2D(uN,p/3400.+a*.22).g;
 float c=texture2D(uN,p/2300.-vec2(0.,uT*.004)+b*.12).r;
 float cl=smoothstep(.34,.72,a*.5+b*.55);
 vec3 col=mix(vec3(.0015,.009,.012),vec3(.006,.072,.076),cl);
 float hot=pow(smoothstep(.46,.78,c*.6+b*.45),1.6);
 col+=mix(vec3(.30,.045,.03),vec3(.62,.11,.035),uInt)*hot*(.26+uInt*.14);
 col+=vec3(.05,.26,.24)*pow(smoothstep(.5,.8,a),2.)*.6;
 col+=vec3(1.,.93,.8)*(stars(q/95.,.3)*.9+stars(p/70.,.12)*.6)*smoothstep(.05,.3,dn);
 col=mix(col,vec3(.5,.11,.06)*(.7+uInt*.4),smoothstep(.42,.02,dn)*.75);
 gl_FragColor=vec4(col*uBg,1.);}`;

  const PLANET_V = `attribute float aH;varying vec3 vO,vN,vW;varying float vH;
void main(){vO=position;vH=aH;vN=normalize(mat3(modelMatrix)*normal);vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`;
  const PLANET_F = LIT + `
uniform sampler2D uN;uniform vec3 uA,uB;uniform float uK,uH,uS,uT,uDim;varying vec3 vO,vN,vW;varying float vH;
vec4 tri(vec3 p,float s){vec3 w=pow(abs(normalize(p)),vec3(4.));w/=w.x+w.y+w.z;
 return texture2D(uN,p.yz*s+uS)*w.x+texture2D(uN,p.zx*s+uS)*w.y+texture2D(uN,p.xy*s+uS)*w.z;}
void main(){
 vec3 n=normalize(vN),v=normalize(cameraPosition-vW);vec4 t=tri(vO,.32),t2=tri(vO,.95);vec3 a;float spec=0.;
 if(uK<.5){a=mix(uB,uA,smoothstep(-.07,.015,vH)*.75+.25*t2.r);a*=.72+.6*t2.g;}
 else if(uK<2.5){float y=vO.y+(t.r-.5)*.34;float b=.5+.5*sin(y*13.+sin(y*5.+uS)*2.2);
  a=mix(uA,uB,b*.8);a=mix(a,vec3(1.,.93,.82),smoothstep(.62,.8,t2.r)*.5*(1.-b));
  float sp=length((vO-normalize(vec3(.5,-.25,.8)))*vec3(1.,2.1,1.));a=mix(a,uA*1.35,smoothstep(.34,.2,sp));a=mix(a,uB*.7,smoothstep(.2,.12,sp));}
 else{float l=smoothstep(.0,.012,vH);a=mix(uB*(.55+.5*t.r),mix(uA,vec3(1.,.96,.88),smoothstep(.07,.13,vH))*(.75+.5*t2.r),l);spec=(1.-l)*.9;
  float c=smoothstep(.52,.68,tri(vO+vec3(uT*.02,0.,0.),.5).g);a=mix(a,vec3(1.,.97,.92),c*.85);}
 vec3 c=lit(n,vW,a);
 c+=spec*pow(max(dot(reflect(-uSun,n),v),0.),38.)*vec3(1.6,1.4,1.1);
 float f=pow(1.-max(dot(n,v),0.),2.6);c+=f*(uA*.8+vec3(.3,.09,.05));
 float d=abs(t.g-.5),k=uH*(1.-smoothstep(0.,.006+.03*uH,d)),g=uH*(1.-smoothstep(0.,.10,d));
 c+=(vec3(5.,1.7,.45)*k+vec3(1.1,.16,.05)*g)*(.75+.35*sin(uT*(5.+9.*uH)));
 gl_FragColor=vec4(c*uDim+vec3(.004,.03,.034)*(1.-uDim),1.);}`;

  const SHELL_F = `uniform vec3 uA;uniform float uH;varying vec3 vN,vW;
void main(){vec3 v=normalize(cameraPosition-vW);float f=max(-dot(normalize(vN),v),0.);
 gl_FragColor=vec4(mix(uA,vec3(1.6,.45,.12),uH*.7)*pow(f*1.7,2.6)*(.55+uH*.9),1.);}`;
  const SHELL_V = `varying vec3 vN,vW;void main(){vN=normalize(mat3(modelMatrix)*normal);vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`;

  const SOLID_V = `attribute vec4 aC;varying vec4 vC;varying vec3 vN,vW;
void main(){mat4 m=modelMatrix*instanceMatrix;vC=aC;vN=normalize(mat3(m)*normal);vec4 w=m*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`;
  const SOLID_F = LIT + `varying vec4 vC;varying vec3 vN,vW;
void main(){vec3 n=normalize(vN),v=normalize(cameraPosition-vW);vec3 c=lit(n,vW,vC.rgb);
 c+=pow(1.-max(dot(n,v),0.),3.)*vC.rgb*.5+vC.rgb*vC.a;
 c=mix(c,vec3(.004,.034,.038),smoothstep(-40.,-620.,vW.y)*.94);gl_FragColor=vec4(c,1.);}`;

  const RINGP_F = `uniform vec3 uA;varying vec2 vP;varying vec3 vW;
void main(){float r=length(vP);float b=.5+.5*sin(r*46.)*sin(r*17.+1.);float e=smoothstep(1.38,1.44,r)*smoothstep(2.12,2.04,r)*(1.-.85*smoothstep(.03,.0,abs(r-1.82)));
 float al=e*(.35+.6*b);gl_FragColor=vec4(mix(vec3(1.,.72,.34),uA,.3)*(.5+.7*b)*al,al);}`;
  const FLAT_V = `varying vec2 vP;varying vec3 vW;void main(){vP=position.xy;vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`;
  const ORBIT_F = `uniform float uOn,uT,uBeat;varying vec2 vP;varying vec3 vW;
void main(){float a=atan(vP.y,vP.x);float d=smoothstep(.0,.12,abs(fract(a*5.729+uT*.25)-.5)-.16);
 vec3 c=mix(vec3(.36,.62,.58)*d*.55,vec3(2.4,.62,.28)*(.55+uBeat*1.1),uOn);gl_FragColor=vec4(c,0.);}`;
  const SHOCK_F = `uniform float uA1;uniform vec3 uC;varying vec2 vP;varying vec3 vW;
void main(){float r=length(vP);float f=pow(smoothstep(.72,1.,r),3.5)*smoothstep(1.,.985,r);gl_FragColor=vec4(uC*f*uA1*uA1*1.7,0.);}`;
  const BALL_F = `uniform sampler2D uN;uniform float uG,uS;uniform vec3 uC;varying vec3 vO,vN,vW;varying float vH;
void main(){vec3 v=normalize(cameraPosition-vW);float f=max(dot(normalize(vN),v),0.);
 float n=texture2D(uN,vO.xy*.42+uS+uG*.12).r*.6+texture2D(uN,vO.zy*.8-uS-uG*.2).g*.4;
 float e=smoothstep(uG*1.15-.12,uG*1.15+.1,n*.75+f*.38);if(e<.01)discard;
 float h=clamp(.98-uG*1.35+(n-.5)*2.6+f*.12,0.,1.);
 vec3 c=mix(vec3(.10,.01,.008),vec3(1.0,.13,.03),smoothstep(0.,.4,h));c=mix(c,mix(vec3(1.5,.5,.09),uC*1.3,.45),smoothstep(.36,.68,h));c=mix(c,vec3(2.3,1.55,.75),smoothstep(.74,1.,h));
 float o=smoothstep(1.,.35,uG);gl_FragColor=vec4(c*e*o,e*.6*o);}`;
  const TRAIL_V = `attribute vec2 aU;varying vec2 vU;void main(){vU=aU;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`;
  const TRAIL_F = `uniform sampler2D uN;uniform float uT,uInt;varying vec2 vU;
void main(){float k=vU.x,e=1.-abs(vU.y);float n=texture2D(uN,vec2(k*.7-uT*.9,vU.y*.18)).r;
 float a=smoothstep(.0,.75,e*(.45+n)*(.35+k))*k;vec3 c=mix(vec3(1.3,.14,.05),vec3(2.3,.85,.25),k);c=mix(c,vec3(3.,2.5,1.7),pow(k,3.)*smoothstep(.5,1.,e));
 gl_FragColor=vec4(c*a*(1.+uInt),0.);}`;

  // 粒子：位置全在显卡上算，CPU 只在发射时写一次
  const PS_V = `attribute vec3 aP,aV,aC;attribute vec4 aL;attribute float aK;uniform float uT;varying vec2 vU;varying vec3 vC;varying float vG,vK,vS;
void main(){float t=uT-aL.x,g=t/aL.y;vU=position.xy;vC=aC;vG=g;vK=aK;vS=fract(aL.x*7.31+aP.x*.13);
 if(t<0.||g>=1.){gl_Position=vec4(2.,2.,2.,1.);return;}
 float e=exp(-aL.w*t);vec3 p=aP+aV*(1.-e)/aL.w;vec3 vel=aV*e;
 if(aK>1.5)p.y+=t*22.;
 vec4 m=viewMatrix*vec4(p,1.);
 if(aK<.5){vec3 w=mat3(viewMatrix)*vel;float s=length(w.xy)+.001;vec2 d=w.xy/s;float len=aL.z*(1.+s*.022);
  m.xy+=d*position.y*len+vec2(d.y,-d.x)*position.x*aL.z*(1.-g*.7);}
 else{float a=vS*6.28+t*(vS-.5)*3.,z=aL.z*(aK<1.5?(.45+1.1*sqrt(g)):(.5+1.8*sqrt(g)));float c=cos(a),s=sin(a);m.xy+=mat2(c,s,-s,c)*position.xy*z;}
 gl_Position=projectionMatrix*m;}`;
  const PS_F = `uniform sampler2D uN;varying vec2 vU;varying vec3 vC;varying float vG,vK,vS;
void main(){float r=length(vU);
 if(vK<.5){float a=smoothstep(1.,.0,r);gl_FragColor=vec4(mix(vC,vec3(1.,.9,.7),a*.6)*a*a*(1.-vG*vG)*2.2,0.);return;}
 float n=texture2D(uN,vU*.21+vS*3.).r;float m=smoothstep(vG*.85,vG*.85+.28,(1.-r)*.8+(n-.5)*1.1)*smoothstep(1.,.7,r);if(m<.004)discard;
 if(vK<1.5){vec3 c=mix(mix(vec3(1.7,1.0,.42),vC*2.4,.5),vC*1.3,smoothstep(0.,.3,vG));c=mix(c,vec3(.3,.025,.012),smoothstep(.3,1.,vG));gl_FragColor=vec4(c*m*.5,m*.3);}
 else{float a=m*.34*(1.-vG);gl_FragColor=vec4(vC*(.5+n)*a,a);}}`;

  const BRIGHT_F = `uniform sampler2D tS;uniform vec2 uP;uniform float uTh;varying vec2 vU;
vec3 g(vec2 o){vec3 c=min(texture2D(tS,vU+o*uP).rgb,vec3(12.));float m=max(c.r,max(c.g,c.b));return c*max(m-uTh,0.)/max(m,.001);}
void main(){gl_FragColor=vec4((g(vec2(-1,-1))+g(vec2(1,-1))+g(vec2(-1,1))+g(vec2(1,1)))*.25,1.);}`;
  const BLUR_F = `uniform sampler2D tS;uniform vec2 uP;varying vec2 vU;
void main(){vec3 c=texture2D(tS,vU).rgb*.227;c+=(texture2D(tS,vU+uP*1.385).rgb+texture2D(tS,vU-uP*1.385).rgb)*.316;c+=(texture2D(tS,vU+uP*3.231).rgb+texture2D(tS,vU-uP*3.231).rgb)*.0703;gl_FragColor=vec4(c,1.);}`;
  const COMP_F = `uniform sampler2D tS,tA,tB;uniform vec4 uW[4];uniform float uAsp,uCA,uFl,uT,uPu;varying vec2 vU;
void main(){vec2 u=vU;
 for(int i=0;i<4;i++){vec2 d=(vU-uW[i].xy)*vec2(uAsp,1.);float l=length(d),x=(l-uW[i].z)/.055;u-=d/(l+.0001)*exp(-x*x)*uW[i].w/vec2(uAsp,1.);}
 vec2 e=u-.5,k=e*uCA;
 vec3 s=vec3(texture2D(tS,u-k).r,texture2D(tS,u).g,texture2D(tS,u+k).b);
 if(uPu>.001){vec3 z=vec3(0.);for(int i=1;i<6;i++)z+=min(texture2D(tS,u-e*uPu*float(i)*.03).rgb,vec3(3.));s=mix(s,z*.2,min(uPu,.55));}
 vec3 c=s+texture2D(tA,u).rgb*.42+texture2D(tB,u).rgb*.5;
 c*=1.-.75*dot(e,e);c=c*(1.+uFl*1.6)+vec3(1.,.62,.32)*uFl*.35;
 c=c*(2.51*c+.03)/(c*(2.43*c+.59)+.14);
 c=pow(clamp(c,0.,1.),vec3(1./2.2));
 c+=(fract(sin(dot(vU+fract(uT),vec2(12.99,78.23)))*43758.5)-.5)*.018;gl_FragColor=vec4(c,1.);}`;

  // ---------- 几何体 ----------
  function hash3(x, y, z) { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s) }
  function displaced(f, ws = 72, hs = 48) {
    const g = new T.SphereGeometry(1, ws, hs), p = g.attributes.position, n = g.attributes.normal, h = new Float32Array(p.count);
    const d = v3(), t = v3(), b = v3(), a = v3(), c = v3(), e = v3();
    const at = (o, v) => o.copy(v).multiplyScalar(1 + f(v));
    for (let i = 0; i < p.count; i++) {
      d.fromBufferAttribute(p, i).normalize(); h[i] = f(d);
      t.set(Math.abs(d.y) > .9 ? 1 : 0, Math.abs(d.y) > .9 ? 0 : 1, 0).cross(d).normalize(); b.crossVectors(d, t);
      at(a, d); at(c, e.copy(d).addScaledVector(t, .03).normalize()); const c2 = c.clone();
      at(c, e.copy(d).addScaledVector(b, .03).normalize());
      const nn = c2.sub(a).cross(c.sub(a)).normalize(); if (nn.dot(d) < 0) nn.negate();
      p.setXYZ(i, a.x, a.y, a.z); n.setXYZ(i, nn.x, nn.y, nn.z);
    }
    g.setAttribute('aH', new T.BufferAttribute(h, 1)); return g;
  }
  function makePlanets() {
    const cr = Array.from({ length: 26 }, () => ({ v: v3().set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize(), r: rnd(.13, .38) }));
    const crater = d => { let h = 0; for (const c of cr) { const q = d.distanceTo(c.v) / c.r; if (q < 1.35) h += q < 1 ? c.r * .34 * (q * q - .82) : c.r * .34 * .18 * (1.35 - q) / .35 } return clamp(h, -.13, .05) };
    const wv = Array.from({ length: 9 }, (_, i) => ({ v: v3().set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize(), f: 2 + i * .9, p: rnd(0, TAU) }));
    const land = d => { let h = 0; for (const w of wv) h += Math.sin(d.dot(w.v) * w.f + w.p + d.x * 1.7) / w.f; return clamp(h * .11, 0, .15) };
    const none = () => 0;
    planetGeo = [displaced(crater), displaced(none, 48, 32), null, displaced(land)]; planetGeo[2] = planetGeo[1];
  }
  function rockGeo(kind) {
    let g;
    if (kind === 1) { g = new T.OctahedronGeometry(1, 0); g.scale(.72, 1.35, .72) }
    else if (kind === 3) {
      const s = new T.Shape(); for (let i = 0; i < 8; i++) { const r = i % 2 ? .38 : 1, a = i * Math.PI / 4; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r) }
      g = new T.ExtrudeGeometry(s, { depth: .16, bevelEnabled: true, bevelSize: .1, bevelThickness: .16, bevelSegments: 1 }); g.translate(0, 0, -.08);
    } else {
      g = new T.IcosahedronGeometry(1, kind === 2 ? 1 : 1); const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i), q = v => Math.round(v * 50) / 50, h = hash3(q(x), q(y), q(z));
        const k = kind === 2 ? (h > .62 ? 1.42 : .86) : .74 + h * .42; p.setXYZ(i, x * k, y * k, z * k);
      }
    }
    if (g.index) g = g.toNonIndexed();
    g.computeVertexNormals(); return g;
  }
  class Pool {                                   // 实例化网格：一次绘制几百个物体
    constructor(geo, cap) {
      this.cap = cap; this.n = 0;
      this.c = new T.InstancedBufferAttribute(new Float32Array(cap * 4), 4); geo.setAttribute('aC', this.c);
      this.m = new T.InstancedMesh(geo, new T.ShaderMaterial({ uniforms: U, vertexShader: SOLID_V, fragmentShader: SOLID_F }), cap);
      this.m.frustumCulled = false; this.m.count = 0; scene.add(this.m);
    }
    add(x, y, z, rx, ry, rz, s, col, glow) {
      if (this.n >= this.cap) return;
      const i = this.n++; E.set(rx, ry, rz); M.compose(P3.set(x, y, z), Q.setFromEuler(E), S3.setScalar(s)); M.toArray(this.m.instanceMatrix.array, i * 16);
      const a = this.c.array, j = i * 4; a[j] = col.r; a[j + 1] = col.g; a[j + 2] = col.b; a[j + 3] = glow;
    }
    flush() { this.m.count = this.n; this.n = 0; this.m.instanceMatrix.needsUpdate = true; this.c.needsUpdate = true }
  }
  let E, M, Q, P3, S3;

  const add = (o = {}) => ({ transparent: true, depthWrite: false, blending: T.CustomBlending, blendEquation: T.AddEquation, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor, ...o });

  // ---------- 粒子 ----------
  const PN = 5200;
  function makeParticles() {
    const g = new T.InstancedBufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    ps = { i: 0, dirty: false, a: {} };
    for (const [k, n] of [['aP', 3], ['aV', 3], ['aC', 3], ['aL', 4], ['aK', 1]]) { const at = new T.InstancedBufferAttribute(new Float32Array(PN * n), n); at.setUsage(T.DynamicDrawUsage); g.setAttribute(k, at); ps.a[k] = at }
    ps.a.aL.array.fill(-99);
    g.instanceCount = PN;
    const m = new T.Mesh(g, new T.ShaderMaterial(add({ uniforms: U, vertexShader: PS_V, fragmentShader: PS_F }))); m.frustumCulled = false; m.renderOrder = 9; scene.add(m);
  }
  function emit(x, h, y, vx, vh, vy, life, size, drag, kind, c) {
    const i = ps.i, a = ps.a; ps.i = (i + 1) % PN; ps.dirty = true;
    const p = i * 3, l = i * 4;
    a.aP.array[p] = x - 200; a.aP.array[p + 1] = h; a.aP.array[p + 2] = y;
    a.aV.array[p] = vx; a.aV.array[p + 1] = vh; a.aV.array[p + 2] = vy;
    a.aC.array[p] = c.r; a.aC.array[p + 1] = c.g; a.aC.array[p + 2] = c.b;
    a.aL.array[l] = now; a.aL.array[l + 1] = life; a.aL.array[l + 2] = size; a.aL.array[l + 3] = drag; a.aK.array[i] = kind;
  }
  function sphere(o, v) { const a = rnd(0, TAU), z = rnd(-1, 1), s = Math.sqrt(1 - z * z); o.x = Math.cos(a) * s * v; o.y = Math.abs(z) * v * .9; o.z = Math.sin(a) * s * v; return o }
  const tmp = { x: 0, y: 0, z: 0 };

  // ---------- 爆炸 ----------
  // size: 陨石 .15，炸弹 .5，星球 1，超新星 1.6
  function blast(x, y, size, ci) {
    const c = typeof ci === 'number' ? COL[ci][0] : ci || HOT, big = size > .4, q = ratio < 1.2 ? .55 : 1;
    let n = (7 + 60 * size) * q | 0;
    for (let i = 0; i < n; i++) { const d = sphere(tmp, rnd(140, 420 + 620 * size)); emit(x, 0, y, d.x, d.y, d.z, rnd(.35, .7 + .7 * size), rnd(1.1, 2.1 + size), rnd(1.6, 3.4), 0, Math.random() < .5 ? c : HOT) }
    n = (4 + 30 * size) * q | 0;
    for (let i = 0; i < n; i++) { const d = sphere(tmp, rnd(20, 90 + 230 * size)); emit(x, 0, y, d.x, d.y, d.z, rnd(.3, .55 + .5 * size), rnd(8, 14 + 20 * size), 2.6, 1, Math.random() < .4 ? c : HOT) }
    n = (1 + 7 * size) * q | 0;
    for (let i = 0; i < n; i++) { const d = sphere(tmp, rnd(20, 60 + 150 * size)); emit(x, 4, y, d.x, d.y, d.z, rnd(.9, 1.6 + size), rnd(12, 18 + 24 * size), 1.8, 2, SMOKE) }
    ring(x, y, 46 + 250 * size, .28 + .4 * size, big ? HOT : c);
    if (big) {
      if (size < 1.3) ball(x, y, 30 + 34 * size, .3 + .24 * size, c);
      waves.unshift({ x, y, t: 0, d: .55 + .3 * size, s: .02 + .018 * size }); waves.length = Math.min(waves.length, 4);
    }
    if (U.uBC.value.r < size * 9) { U.uBP.value.set(x - 200, 26, y); U.uBC.value.setRGB(6 * size, 2.7 * size, 1 * size) }
    shake(size * (big ? .62 : .32));
  }
  function ring(x, y, r, d, c) { const o = rings.reduce((a, b) => b.t / b.d > a.t / a.d ? b : a); o.t = 0; o.d = d; o.r = r; o.m.position.set(x - 200, 1, y); o.m.material.uniforms.uC.value.copy(c) }
  function ball(x, y, r, d, c) { const o = fireballs.reduce((a, b) => b.t / b.d > a.t / a.d ? b : a); o.t = 0; o.d = d; o.r = r; o.m.position.set(x - 200, 0, y); o.m.rotation.set(rnd(0, 6), rnd(0, 6), 0); o.m.material.uniforms.uC.value.copy(c); o.m.material.uniforms.uS.value = Math.random() }
  function chunks(x, y, r, n, size, ci, power) {
    const cs = typeof ci === 'number' ? COL[ci] : [ci, ci];
    for (let i = 0; i < n && debris.length < 420; i++) {
      const d = sphere(tmp, 1), p = power * rnd(.35, 1.25);
      debris.push({ x: x + d.x * r * .7, h: d.y * r * .7, y: y + d.z * r * .7, vx: d.x * p, vh: d.y * p * 1.1 + 20, vy: d.z * p, a: rnd(0, 6), b: rnd(0, 6), wa: rnd(-9, 9), wb: rnd(-9, 9), s: size * rnd(.35, 1.15), l: rnd(.9, 2), L: 2, c: cs[Math.random() < .65 ? 0 : 1] });
    }
  }
  function shake(a) { trauma = Math.min(1, trauma + a * (soft ? .22 : 1)) }
  function flashAt(a) { if (soft || now - lastFlash < .45) return; lastFlash = now; flash = Math.min(a, .28) }
  function kick(p, c) { if (soft) return; punch = Math.max(punch, p); ca = Math.max(ca, c) }

  function pop(x, y, txt, size, color) { const small = size < 22; if (small && pops.length > 13) return; if (pops.length > 22) pops.shift(); pops.push({ x: x + rnd(-10, 10), y, txt, size: small ? size * .82 : size * .9, color, t: 0, vx: rnd(-26, 26), al: small ? .7 : 1 }) }
  function call(txt, color, size = 1) { callouts.length = 0; callouts.push({ txt, color, size, t: 0 }) }

  // ---------- 初始化 ----------
  function init(glCanvas, uiCanvas) {
    if (!T) return false;
    try { R = new T.WebGLRenderer({ canvas: glCanvas, antialias: false, powerPreference: 'high-performance' }) } catch (e) { return false }
    COL = PAL.map(p => p.map(lin)); HOT = lin('#ff8a3c'); SAND = lin('#ffd166'); CREAM = lin('#fff3dc'); SMOKE = lin('#2c5a5c');
    E = new T.Euler(); M = new T.Matrix4(); Q = new T.Quaternion(); P3 = v3(); S3 = v3();
    ui = uiCanvas; ux = ui.getContext('2d');
    ratio = Math.min(devicePixelRatio || 1, 2);
    scene = new T.Scene(); cam = new T.PerspectiveCamera(50, 1, 10, 9000);

    const gl = R.getContext(), hdr = R.capabilities.isWebGL2 && (gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
    const type = hdr ? T.HalfFloatType : T.UnsignedByteType, opt = { type, format: T.RGBAFormat, minFilter: T.LinearFilter, magFilter: T.LinearFilter };
    rt = R.capabilities.isWebGL2 ? new T.WebGLMultisampleRenderTarget(4, 4, opt) : new T.WebGLRenderTarget(4, 4, opt);
    [b1a, b1b, b2a, b2b] = [0, 0, 0, 0].map(() => new T.WebGLRenderTarget(4, 4, { ...opt, depthBuffer: false }));
    qScene = new T.Scene(); qCam = new T.Camera(); quad = new T.Mesh(new T.PlaneGeometry(2, 2)); quad.frustumCulled = false; qScene.add(quad);
    const full = (f, u) => new T.ShaderMaterial({ vertexShader: VQ, fragmentShader: f, uniforms: u, depthTest: false, depthWrite: false });

    const nt = new T.WebGLRenderTarget(512, 512, { wrapS: T.RepeatWrapping, wrapT: T.RepeatWrapping, minFilter: T.LinearMipmapLinearFilter, magFilter: T.LinearFilter, generateMipmaps: true, depthBuffer: false });
    pass(full(NOISE_F, {}), nt);

    U = {
      uN: { value: nt.texture }, uT: { value: 0 }, uInt: { value: 0 }, uBeat: { value: 0 }, uBg: { value: 1 }, uIVP: { value: new T.Matrix4() },
      uSun: { value: v3().set(-.52, .74, .42).normalize() }, uCP: { value: v3() }, uCC: { value: new T.Color(2.6, 1.5, .8) },
      uBP: { value: v3() }, uBC: { value: new T.Color(0, 0, 0) }
    };
    mBright = full(BRIGHT_F, { tS: { value: null }, uP: { value: new T.Vector2() }, uTh: { value: hdr ? 1.05 : .8 } });
    mBlur = full(BLUR_F, { tS: { value: null }, uP: { value: new T.Vector2() } });
    mComp = full(COMP_F, { tS: { value: rt.texture }, tA: { value: b1a.texture }, tB: { value: b2a.texture }, uW: { value: [0, 0, 0, 0].map(() => new T.Vector4(0, 0, 9, 0)) }, uAsp: { value: 1 }, uCA: { value: 0 }, uFl: { value: 0 }, uPu: { value: 0 }, uT: U.uT });

    const bgm = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({ uniforms: U, vertexShader: ABYSS_V, fragmentShader: ABYSS_F, depthWrite: false, depthTest: false }));
    bgm.frustumCulled = false; bgm.renderOrder = -10; scene.add(bgm);

    makePlanets();
    abyss = new T.Mesh(planetGeo[1], new T.ShaderMaterial({ uniforms: { ...U, uA: { value: lin('#2f8f88') }, uB: { value: lin('#0a3a44') }, uK: { value: 1 }, uH: { value: 0 }, uS: { value: .3 }, uDim: { value: .3 } }, vertexShader: PLANET_V, fragmentShader: PLANET_F }));
    abyss.scale.setScalar(620); abyss.rotation.z = .5; abyss.frustumCulled = false; scene.add(abyss);

    rocks = [new Pool(rockGeo(0), 220), new Pool(rockGeo(1), 160), new Pool(rockGeo(2), 60)];
    meteorPool = new Pool(rockGeo(0), 90); dustPool = new Pool(rockGeo(3), 50); debrisPool = new Pool(rockGeo(0), 420);
    makeBelt(); makeParticles();

    for (let i = 0; i < 10; i++) {
      const m = new T.Mesh(planetGeo[1], new T.ShaderMaterial(add({ uniforms: { uN: U.uN, uG: { value: 1 }, uS: { value: 0 }, uC: { value: new T.Color() } }, vertexShader: PLANET_V, fragmentShader: BALL_F })));
      m.renderOrder = 6; m.visible = false; scene.add(m); fireballs.push({ m, t: 9, d: 1, r: 1 });
    }
    const rg = new T.RingGeometry(.4, 1, 72, 1);
    for (let i = 0; i < 18; i++) {
      const m = new T.Mesh(rg, new T.ShaderMaterial(add({ side: T.DoubleSide, uniforms: { uA1: { value: 1 }, uC: { value: new T.Color() } }, vertexShader: FLAT_V, fragmentShader: SHOCK_F })));
      m.rotation.x = -Math.PI / 2; m.renderOrder = 5; m.visible = false; scene.add(m); rings.push({ m, t: 9, d: 1, r: 1 });
    }
    makeComet();
    return true;
  }
  function makeBelt() {                          // 两侧陨石带 + 深渊里的远景碎石
    beltPool = new Pool(rockGeo(0), 420); beltPool.items = [];
    const a = lin('#27504f'), b = lin('#4a2f2b'), LEN = 2400;
    for (let i = 0; i < 420; i++) {
      const wall = i < 230, side = i % 2 ? 1 : -1;
      beltPool.items.push(wall ? { x: side * (268 + Math.random() ** 1.6 * 460), y: rnd(-130, 18), z: i / 230 * LEN, s: rnd(9, 32), c: Math.random() < .6 ? a : b, r: rnd(0, 6), LEN }
        : { x: rnd(-900, 900), y: rnd(-620, -190), z: rnd(0, LEN), s: rnd(10, 46), c: a, r: rnd(0, 6), LEN });
    }
  }
  function makeComet() {
    comet = new T.Group();
    comet.add(new T.Mesh(new T.SphereGeometry(10, 28, 20), new T.MeshBasicMaterial({ color: new T.Color(1.02, .9, .7) })));
    eyes = new T.Group(); const em = new T.MeshBasicMaterial({ color: 0x021012 }), eg = new T.SphereGeometry(2.3, 12, 10);
    for (const s of [-1, 1]) { const m = new T.Mesh(eg, em); m.position.set(s * 3.7, 6.6, -5.6); m.scale.set(1, 1, 1.25); eyes.add(m) }
    comet.add(eyes);
    const sh = new T.Mesh(planetGeo[1], new T.ShaderMaterial(add({ side: T.BackSide, uniforms: { uA: { value: new T.Color(2.6, 1.1, .4) }, uH: { value: 0 } }, vertexShader: SHELL_V, fragmentShader: SHELL_F })));
    sh.scale.setScalar(19); comet.add(sh); comet.shell = sh; scene.add(comet);

    const N = 44, g = new T.BufferGeometry(), u = new Float32Array(N * 4), idx = [];
    for (let i = 0; i < N; i++) { u.set([i / (N - 1), -1, i / (N - 1), 1], i * 4); if (i) { const a = i * 2; idx.push(a - 2, a - 1, a, a, a - 1, a + 1) } }
    g.setAttribute('position', new T.BufferAttribute(new Float32Array(N * 6), 3)); g.setAttribute('aU', new T.BufferAttribute(u, 2)); g.setIndex(idx);
    const m = new T.Mesh(g, new T.ShaderMaterial(add({ side: T.DoubleSide, uniforms: U, vertexShader: TRAIL_V, fragmentShader: TRAIL_F }))); m.frustumCulled = false; m.renderOrder = 7; scene.add(m);
    trail = { m, N, p: [] };
  }

  // ---------- 星球 ----------
  function planetMesh(q) {
    const g = new T.Group(), [A, B] = COL[q.c];
    const un = { ...U, uA: { value: A }, uB: { value: B }, uK: { value: q.k }, uH: { value: 0 }, uS: { value: (q.seed % 97) / 97 }, uDim: { value: 1 } };
    const tilt = new T.Group(), b = new T.Mesh(planetGeo[q.k], new T.ShaderMaterial({ uniforms: un, vertexShader: PLANET_V, fragmentShader: PLANET_F }));
    tilt.rotation.set(.25, 0, ((q.seed % 100) / 100 - .5) * .9); b.scale.setScalar(q.r); tilt.add(b);
    const sh = new T.Mesh(planetGeo[1], new T.ShaderMaterial(add({ side: T.BackSide, uniforms: { uA: un.uA, uH: un.uH }, vertexShader: SHELL_V, fragmentShader: SHELL_F }))); sh.scale.setScalar(q.r * 1.3); sh.renderOrder = 2; tilt.add(sh);
    if (q.k === 2) { const r = new T.Mesh(new T.RingGeometry(1.36, 2.14, 80, 1), new T.ShaderMaterial(add({ side: T.DoubleSide, uniforms: { uA: un.uA }, vertexShader: FLAT_V, fragmentShader: RINGP_F }))); r.rotation.x = -Math.PI / 2; r.scale.setScalar(q.r * .86); r.renderOrder = 3; tilt.add(r) }
    const on = { value: 0 }, o = new T.Mesh(new T.RingGeometry(q.R - 1.3, q.R + 1.3, 96, 1), new T.ShaderMaterial(add({ side: T.DoubleSide, uniforms: { uOn: on, uT: U.uT, uBeat: U.uBeat }, vertexShader: FLAT_V, fragmentShader: ORBIT_F })));
    o.rotation.x = -Math.PI / 2; o.renderOrder = 1; g.add(tilt, o); scene.add(g);
    return { g, b, un, on, born: now };
  }
  function drop(i) { const m = planets.get(i); if (!m) return; scene.remove(m.g); m.g.traverse(o => { if (o.material) o.material.dispose(); if (o.geometry && !planetGeo.includes(o.geometry)) o.geometry.dispose() }); planets.delete(i) }
  function reset() { for (const i of [...planets.keys()]) drop(i); debris.length = pops.length = callouts.length = waves.length = 0; if (trail) trail.p.length = 0 }

  // ---------- 尺寸 ----------
  function size(w, h) {
    if (!w || !h) return; W = w; H = h;
    R.setPixelRatio(ratio); R.setSize(w, h, false);
    const a = Math.round(w * ratio), b = Math.round(h * ratio), d = Math.min(devicePixelRatio || 1, 2);
    rt.setSize(a, b); for (const t of [b1a, b1b]) t.setSize(a >> 2 || 1, b >> 2 || 1); for (const t of [b2a, b2b]) t.setSize(a >> 4 || 1, b >> 4 || 1);
    ui.width = Math.round(w * d); ui.height = Math.round(h * d); ux.setTransform(d, 0, 0, d, 0, 0);
    cam.aspect = w / h; mComp.uniforms.uAsp.value = cam.aspect;
    const t = Math.tan(cam.fov * Math.PI / 360); viewD = Math.max(478 / (2 * t * cam.aspect) + 78, 690 / (2 * t) + 78); cam.updateProjectionMatrix();
  }
  let slowN = 0, sumT = 0, frames = 0;
  function adapt(rdt) {                          // 掉帧时自动降低分辨率
    sumT += rdt; if (++frames < 50) return;
    const avg = sumT / frames; frames = sumT = 0; slowN = avg > .024 ? slowN + 1 : 0;
    if (slowN >= 2 && ratio > .8) { ratio = Math.max(.75, ratio * .78); slowN = 0; size(W, H) }
  }

  // ---------- 每帧 ----------
  function pass(m, target) { quad.material = m; R.setRenderTarget(target); R.render(qScene, qCam) }
  const tv = () => (tv.v || (tv.v = v3()));
  function project(x, y, h, o) { const v = tv().set(x - 200, h, y).project(cam); o.x = (v.x * .5 + .5) * W; o.y = (.5 - v.y * .5) * H; o.u = v.x * .5 + .5; o.v = v.y * .5 + .5; o.ok = v.z < 1; return o }
  const pr = {};

  function frame(S, rdt, gdt, inten, beat, path) {
    now = S.t; adapt(rdt);
    U.uT.value = now; U.uBeat.value = beat; heat += (inten - heat) * Math.min(1, rdt * 1.6); U.uInt.value = heat;
    const p = S.p, dirv = S.dir;

    // 镜头
    const c1 = S.mode === 'ready' ? 1 : 0; cine += (c1 - cine) * Math.min(1, rdt * 2.6);
    trauma = Math.max(0, trauma - rdt * 1.5); punch *= Math.exp(-rdt * 6); ca *= Math.exp(-rdt * 5); flash *= Math.exp(-rdt * 9);
    const bc = U.uBC.value, bk = Math.exp(-rdt * 5.5); bc.r *= bk; bc.g *= bk; bc.b *= bk;
    camX += ((p.x - 200) * .14 - camX) * Math.min(1, rdt * 3);
    roll += (dirv[0] * (p.on < 0 ? -.045 : 0) - roll) * Math.min(1, rdt * 4);
    const el = (50 - 18 * cine) * Math.PI / 180, az = Math.sin(S.t * .22) * .4 * cine, D = viewD * (1 - .42 * cine) * (1 - punch * .13);
    U.uBg.value = .42 + .58 * cine; const lead = 118 * (1 - cine), tx = camX * (1 - cine), tz = S.cam - lead, ty = 30 * cine;
    const sh = trauma * trauma * .7, w = performance.now() / 1000, sx = sh * 26 * (Math.sin(w * 61) + Math.sin(w * 97 + 1)) * .5, sy = sh * 26 * (Math.sin(w * 71 + 2) + Math.sin(w * 113)) * .5;
    cam.position.set(tx + Math.sin(az) * Math.cos(el) * D + sx, ty + Math.sin(el) * D + sy, tz + Math.cos(az) * Math.cos(el) * D);
    cam.up.set(0, 1, 0); cam.lookAt(tx + sx * .5, ty, tz + sy * .5); cam.rotateZ(roll + sh * .035 * Math.sin(w * 53));
    cam.updateMatrixWorld(); U.uIVP.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).invert();

    // 星球
    const far = S.cam - 1250, near = S.cam + 520;
    S.planets.forEach((q, i) => {
      let m = planets.get(i); const vis = !q.dead && q.y > far && q.y < near;
      if (!vis) { if (m) drop(i); return }
      if (!m) { m = planetMesh(q); planets.set(i, m) }
      const cur = i === p.on, k = Math.min(1, (now - m.born) * 1.6 + .02), s = 1 - (1 - k) ** 3 + (cur ? beat * .035 : 0);
      m.g.position.set(q.x - 200, 0, q.y); m.g.scale.setScalar(s); m.b.rotation.y += gdt * (.5 + (q.seed % 5) * .1) * Math.sign(q.w);
      m.on.value += ((cur ? 1 : 0) - m.on.value) * Math.min(1, rdt * 12);
      m.un.uH.value += ((cur && S.mode === 'play' ? Math.min(1, S.orbitT / 2.6) : 0) - m.un.uH.value) * Math.min(1, rdt * 6);
      if (cur && m.un.uH.value > .5 && Math.random() < gdt * 40 * m.un.uH.value) { const d = sphere(tmp, 1); emit(q.x + d.x * q.r, d.y * q.r, q.y + d.z * q.r, d.x * 70, d.y * 70 + 20, d.z * 70, rnd(.3, .7), rnd(1.2, 2.2), 1.5, 0, HOT) }
    });
    abyss.position.set(300 + Math.sin(S.cam * .0007) * 160, -1150, S.cam - 700 + (((-S.cam * .28) % 2600) + 2600) % 2600 - 900); abyss.rotation.y = now * .02;

    // 陨石 / 炸弹 / 水晶
    for (const o of S.rocks) {
      if (o.y < far) continue; const a = now * o.w + o.a;
      const col = o.k === 2 ? HOT : o.k === 1 ? COL[o.c][0] : BR(o.c), pulse = o.k === 2 ? .7 + .6 * Math.sin(now * 7 + o.a) + beat * 1.2 : o.k === 1 ? .22 + beat * .25 : 0;
      rocks[o.k].add(o.x - 200, Math.sin(now * 1.3 + o.a) * 5, o.y, a, a * .7, o.a, o.r * (1 + (o.f || 0) * .35), col, pulse + (o.f || 0) * 5); if (o.f) o.f = Math.max(0, o.f - rdt * 7);
    }
    rocks.forEach(r => r.flush());
    for (const d of S.dusts) if (d.y > far) dustPool.add(d.x - 200, 6 + Math.sin(now * 3 + d.x) * 5, d.y, -.75, now * 2.4 + d.x, 0, 11, SAND, .75 + beat * .5);
    dustPool.flush();
    for (const m of S.met) {
      meteorPool.add(m.x - 200, 0, m.y, now * 11, now * 9 + m.c, 0, 6.5, COL[m.c][0], 2.4);
      if (gdt) emit(m.x - m.vx * .055, 0, m.y - m.vy * .055, m.vx, 0, m.vy, .05, 2.4, .1, 0, COL[m.c][0]);
    }
    meteorPool.flush();
    for (let i = debris.length; i--;) {
      const d = debris[i]; d.l -= gdt; if (d.l <= 0) { debris.splice(i, 1); continue }
      const k = Math.exp(-gdt * .9); d.vx *= k; d.vh = d.vh * k - gdt * 60; d.vy *= k; d.x += d.vx * gdt; d.h += d.vh * gdt; d.y += d.vy * gdt; d.a += d.wa * gdt; d.b += d.wb * gdt;
      debrisPool.add(d.x - 200, d.h, d.y, d.a, d.b, 0, d.s * Math.min(1, d.l * 2.2), d.c, Math.max(0, d.l - .7) * 1.1);
    }
    debrisPool.flush();
    const top = S.cam + 700; for (const o of beltPool.items) { const z = top - (((top - o.z) % o.LEN) + o.LEN) % o.LEN; beltPool.add(o.x, o.y, z, o.r + now * .12, o.r * 2 + now * .1, 0, o.s, o.c, 0) } beltPool.flush();

    // 彗星
    const alive = S.mode !== 'over'; comet.visible = alive; const bob = 0;
    comet.position.set(p.x - 200, bob, p.y); comet.rotation.y = Math.atan2(-dirv[0], -dirv[1]); comet.shell.scale.setScalar(19 + beat * 3 + heat * 5);
    U.uCP.value.set(p.x - 200, 8, p.y); const cl = alive ? 1 + heat * .8 : 0; U.uCC.value.setRGB(2.6 * cl, 1.4 * cl, .7 * cl);
    if (alive && gdt) {
      const f = p.on < 0, n = f ? 4 : 1;
      for (let i = 0; i < n; i++) emit(p.x + rnd(-4, 4), rnd(-4, 4), p.y + rnd(-4, 4), -dirv[0] * 60 + rnd(-30, 30), rnd(-10, 30), -dirv[1] * 60 + rnd(-30, 30), rnd(.25, f ? .7 : .45), f ? rnd(8, 15) : rnd(5, 9), 2, 1, HOT);
      if (Math.random() < (f ? .9 : .3)) emit(p.x, 0, p.y, -dirv[0] * 90 + rnd(-80, 80), rnd(0, 90), -dirv[1] * 90 + rnd(-80, 80), rnd(.3, .7), rnd(1.2, 2), 1.6, 0, SAND);
      trail.p.push(p.x - 200, p.y); if (trail.p.length > trail.N * 2) trail.p.splice(0, 2);
    } else if (!alive && trail.p.length) trail.p.splice(0, 4);
    drawTrail();
    

    for (const o of fireballs) { o.t += gdt; const g = o.t / o.d; o.m.visible = g < 1; if (g < 1) { o.m.material.uniforms.uG.value = g; o.m.scale.setScalar(o.r * (.35 + .85 * (1 - (1 - g) ** 4))) } }
    for (const o of rings) { o.t += gdt; const g = o.t / o.d; o.m.visible = g < 1; if (g < 1) { o.m.material.uniforms.uA1.value = 1 - g; o.m.scale.setScalar(o.r * (1 - (1 - g) ** 3) + 4) } }
    if (ps.dirty) { for (const k in ps.a) ps.a[k].needsUpdate = true; ps.dirty = false }

    // 后期：冲击波扭曲、泛光、色散
    const uw = mComp.uniforms.uW.value;
    for (let i = 0; i < 4; i++) { const o = waves[i]; if (!o || (o.t += rdt) > o.d) { uw[i].set(0, 0, 9, 0); continue } const g = o.t / o.d; project(o.x, o.y, 0, pr); uw[i].set(pr.u, pr.v, g * .75, o.s * (1 - g) * (soft ? .35 : 1)) }
    mComp.uniforms.uCA.value = soft ? 0 : .0012 + ca * .007 + sh * .004; mComp.uniforms.uFl.value = flash; mComp.uniforms.uPu.value = soft ? 0 : punch * .4;
    R.setRenderTarget(rt); R.render(scene, cam);
    const bl = (src, dst, tm) => { mBlur.uniforms.tS.value = src.texture; mBlur.uniforms.uP.value.set(1 / src.width, 0); pass(mBlur, tm); mBlur.uniforms.tS.value = tm.texture; mBlur.uniforms.uP.value.set(0, 1 / src.height); pass(mBlur, dst) };
    mBright.uniforms.tS.value = rt.texture; mBright.uniforms.uP.value.set(1 / rt.width, 1 / rt.height); pass(mBright, b1a);
    bl(b1a, b1a, b1b); bl(b1a, b2a, b2b); bl(b2a, b2a, b2b);
    pass(mComp, null);
    drawUI(gdt || rdt * .2, rdt); drawPath(S, path);
  }
  let br; const BR = c => (br || (br = ['#7fa39c', '#b98a72', '#5f8791', '#a79a7e', '#8c7f94', '#6f9a86'].map(lin)))[c];

  function drawTrail() {
    const n = trail.p.length / 2, a = trail.m.geometry.attributes.position, A = a.array; trail.m.visible = n > 2; if (n < 3) return;
    const cd = cam.getWorldDirection(P3);
    for (let i = 0; i < trail.N; i++) {
      const j = Math.max(0, i - (trail.N - n)), x = trail.p[j * 2], z = trail.p[j * 2 + 1], k0 = Math.max(0, j - 1), k1 = Math.min(n - 1, j + 1);
      const dx = trail.p[k1 * 2] - trail.p[k0 * 2], dz = trail.p[k1 * 2 + 1] - trail.p[k0 * 2 + 1];
      let sx = -dz * cd.y, sy = dz * cd.x - dx * cd.z, sz = dx * cd.y; const l = Math.hypot(sx, sy, sz) || 1, w = (3 + 15 * i / trail.N) * (1 + heat * .4) / l; sx *= w; sy *= w; sz *= w;
      A.set([x - sx, -sy, z - sz, x + sx, sy, z + sz], i * 6);
    }
    a.needsUpdate = true;
  }
  // path: { x, y, hit }，hit 为会命中的星球，没有则为 null
  const MINT = '#7dffdc', WARN = '#ffb09a', DARK = 'rgba(2,14,17,.82)';
  function line(pts, w, color, dash) {
    ux.beginPath(); let on = false; for (const q of pts) { if (!q) { on = false; continue } on ? ux.lineTo(q[0], q[1]) : ux.moveTo(q[0], q[1]); on = true }
    ux.setLineDash([]); ux.lineCap = 'round'; ux.lineJoin = 'round'; ux.strokeStyle = DARK; ux.lineWidth = w + 5; ux.stroke();
    ux.setLineDash(dash || []); ux.lineDashOffset = -performance.now() * .05; ux.strokeStyle = color; ux.lineWidth = w; ux.stroke(); ux.setLineDash([]);
  }
  const at = (x, y) => { project(x, y, 0, pr); return pr.ok ? [pr.x, pr.y] : null };
  function drawPath(S, path) {
    if (S.mode !== 'play') return;
    const p = S.p, k = Math.max(.8, Math.min(1.5, W / 420)), fly = p.on < 0;
    if (fly) { const t = []; for (let i = Math.max(0, trail.p.length - 40); i < trail.p.length; i += 4) if (Math.hypot(trail.p[i] + 200 - p.x, trail.p[i + 1] - p.y) > 24) t.push(at(trail.p[i] + 200, trail.p[i + 1])); if (t.length > 1) line(t, 3 * k, '#fff3dc') }
    if (path) {
      const [dx, dy] = S.dir, L = Math.hypot(path.x - p.x, path.y - p.y), c = path.hit ? MINT : WARN, pts = [];
      if (L > 20) { for (let i = 0; i <= 12; i++) { const d = 17 + (L - 17) * i / 12; pts.push(at(p.x + dx * d, p.y + dy * d)) } line(pts, (path.hit ? 4 : 3) * k, c, path.hit ? null : [3 * k, 9 * k]) }
      if (path.hit) { const q = path.hit, o = []; for (let i = 0; i <= 48; i++) { const a = i / 48 * TAU; o.push(at(path.hx + Math.cos(a) * (q.R + 6), q.y + Math.sin(a) * (q.R + 6))) } line(o, 3 * k, MINT) }
      else { const e = at(path.x, path.y); if (e) { const z = 7 * k; line([[e[0] - z, e[1] - z], [e[0] + z, e[1] + z], null, [e[0] + z, e[1] - z], [e[0] - z, e[1] + z]], 3 * k, WARN) } }
    }
    const e = at(p.x, p.y); if (e) { ux.beginPath(); ux.arc(e[0], e[1], 13 * k, 0, TAU); ux.strokeStyle = DARK; ux.lineWidth = 6 * k; ux.stroke(); ux.strokeStyle = '#fff3dc'; ux.lineWidth = 2.6 * k; ux.stroke() }
  }
  const FONT = '"Dela Gothic One","ZCOOL QingKe HuangYou","Noto Sans SC",sans-serif';
  function drawUI(dt, rdt) {
    // 大字提示放在比分下方，尽量不挡前方的星球
    ux.clearRect(0, 0, W, H); ux.textAlign = 'center'; ux.textBaseline = 'middle'; ux.lineJoin = 'round';
    for (let i = pops.length; i--;) {
      const o = pops[i]; o.t += Math.max(dt, rdt * .4); const g = o.t / (o.al < 1 ? .5 : .75); if (g >= 1) { pops.splice(i, 1); continue }
      project(o.x + o.vx * o.t, o.y, 14 + 70 * (1 - (1 - g) ** 2), pr); if (!pr.ok) continue;
      const s = o.size * (g < .14 ? .5 + g / .14 * .9 : 1.4 - Math.min(1, (g - .14) * 4) * .4); ux.globalAlpha = o.al * (g > .6 ? (1 - g) / .4 : 1);
      ux.font = `${s | 0}px ${FONT}`; ux.lineWidth = Math.max(3, s * .2); ux.strokeStyle = '#04191c'; ux.strokeText(o.txt, pr.x, pr.y); ux.fillStyle = o.t < .06 ? '#fff' : o.color; ux.fillText(o.txt, pr.x, pr.y);
    }
    for (let i = callouts.length; i--;) {
      const o = callouts[i]; o.t += rdt; const g = o.t / .9; if (g >= 1) { callouts.splice(i, 1); continue }
      const b = Math.min(W * .15, 84) * o.size, s = b * (o.t < .12 ? 2.1 - o.t / .12 * 1.1 : 1 + g * .08);
      ux.save(); ux.globalAlpha = g > .7 ? (1 - g) / .3 : Math.min(1, o.t / .05); ux.translate(W / 2, Math.max(178, H * .24)); ux.rotate(-.06);
      ux.font = `${s | 0}px "ZCOOL QingKe HuangYou","Noto Sans SC",sans-serif`; ux.lineWidth = s * .17; ux.strokeStyle = '#04191c'; ux.strokeText(o.txt, 0, 0); ux.fillStyle = o.color; ux.fillText(o.txt, 0, 0); ux.restore();
    }
    ux.globalAlpha = 1;
  }

  return {
    init, size, frame, reset, blast, chunks, ring, shake, kick, pop, call, flash: flashAt, PAL,
    clearTrail() { trail.p.length = 0 },
    spark(x, y, n, ci, v = 260) { for (let i = 0; i < n; i++) { const d = sphere(tmp, rnd(60, v)); emit(x, 0, y, d.x, d.y, d.z, rnd(.25, .6), rnd(1.1, 2.2), 2.4, 0, ci >= 0 ? COL[ci][0] : SAND) } },
    set soft(v) { soft = v }, get soft() { return soft }, get ratio() { return ratio }
  };
})();
