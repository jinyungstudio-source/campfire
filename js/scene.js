// 메시 생성과 화면 렌더링
const Scene = (() => {
  const G = GLX;
  let gl, P = {}, M = {}, mat, noise, RT = {}, uCoal, coalN = 620, vw = 0, vh = 0, volScale = .5;

  // ---------- 메시 ----------
  const hash = (x, y, z) => { let h = (x * 374761393 + y * 668265263 + z * 2147483647) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
  function vn(x, y, z) {
    const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), f = t => t * t * (3 - 2 * t), a = f(x - X), b = f(y - Y), c = f(z - Z), L = (p, q, t) => p + (q - p) * t;
    const e = (i, j) => L(hash(X, Y + i, Z + j), hash(X + 1, Y + i, Z + j), a);
    return L(L(e(0, 0), e(1, 0), b), L(e(0, 1), e(1, 1), b), c) * 2 - 1;
  }
  const fb = (x, y, z, o = 4) => { let a = .5, r = 0; for (let i = 0; i < o; i++) { r += a * vn(x, y, z); x *= 2.03; y *= 2.03; z *= 2.03; a *= .5; } return r; };

  // R 통나무 반지름, c 나무 심의 위치, planes 쪼갠 면 [법선각, 거리]
  const KINDS = [
    { R: .098, c: [-.060, 0], planes: [[2.36, .040], [-2.36, .040]] },
    { R: .100, c: [-.064, .004], planes: [[2.15, .036], [-2.45, .036]] },
    { R: .078, c: [0, -.030], planes: [[1.5708, .034]] },
    { R: .045, c: [0, 0], planes: [] },
    { R: .105, c: [-.074, 0], planes: [[2.6, .034], [-2.2, .040]] },
    { R: .053, c: [0, 0], planes: [] },
    { R: .011, c: [0, 0], planes: [] },
    { R: .020, c: [-.007, 0], planes: [[2.2, .008], [-2.2, .008]] },
  ];
  function logMesh(k, idx) {
    const twig = k.R < .03, AR = twig ? 20 : 112, NX = twig ? 40 : 120, L = twig ? .3 : .55, sd = idx * 17.3;
    const pos = [], uv = [], mt = [], ix = [];
    const prof = th => {
      const u = [Math.cos(th), Math.sin(th)], b = u[0] * -k.c[0] + u[1] * -k.c[1], cc = k.c[0] ** 2 + k.c[1] ** 2 - k.R * k.R;
      const tc = b * -1 + Math.sqrt(b * b - cc); let tp = 9;
      for (const [a, d] of k.planes) { const den = u[0] * Math.cos(a) + u[1] * Math.sin(a); if (den > 1e-3) tp = Math.min(tp, d / den); }
      const s = k.R * .05, h = Math.max(s - Math.abs(tc - tp), 0) / s;
      return [Math.min(tc, tp) - h * h * s * .25, tp < 9 ? World.sm(-.0015, .0015, tc - tp) : 0];
    };
    let arc = [0];
    for (let j = 1; j <= AR; j++) { const p = prof((j - 1) / AR * 6.28318), q = prof(j / AR * 6.28318), a = (j - 1) / AR * 6.28318, b = j / AR * 6.28318; arc.push(arc[j - 1] + Math.hypot(p[0] * Math.cos(a) - q[0] * Math.cos(b), p[0] * Math.sin(a) - q[0] * Math.sin(b))); }
    const per = arc[AR], snap = Math.max(1, Math.round(per / .15)) * .15 / per;
    const cut = (y, z, e) => .0045 * vn(y * 26 + sd, z * 30, e * 9) * (twig ? .3 : 1) + e * (y * .10 * Math.sin(sd) + z * .08);
    const pt = (x, th) => {
      const [r0, sp] = prof(th), c = Math.cos(th), s = Math.sin(th), a = r0 / .05;
      const bark = .0050 * fb(c * 2.2 * a + sd, s * 2.2 * a, x * 9) + .0032 * vn(c * 7 + sd, s * 7, x * 16);
      // 도끼로 쪼갠 면: 결을 따라 길게 뜯기고 층이 지며 휜다
      const st = vn(c * r0 * 34 + sd, s * r0 * 34, x * 3.1 + sd) * 2.4, split = .0060 * vn(sd + c * 1.7, s * 1.7, x * 5.5) + .0050 * fb(c * r0 * 60 + sd, s * r0 * 60, x * 2.6, 3) + .0042 * (Math.tanh((st - Math.round(st)) * 7) * .5 + Math.round(st)) * .5 + .0010 * vn(c * r0 * 170, s * r0 * 170 + sd, x * 7);
      const r = r0 + (bark * (1 - sp) + split * sp) * (twig ? .3 : 1), bx = (x / L + .5) * 3;
      const by = (twig ? .012 : .007) * vn(bx, sd, 1), bz = (twig ? .012 : .007) * vn(bx, sd, 7);
      return [x, r * c + by, r * s + bz, sp, r * c - k.c[0], r * s - k.c[1]];
    };
    for (let i = 0; i <= NX; i++) for (let j = 0; j <= AR; j++) {
      let x = (i / NX - .5) * L; const p = pt(x, (j % AR) / AR * 6.28318);
      if (i === 0 || i === NX) p[0] += cut(p[1], p[2], i ? 1 : -1);
      pos.push(p[0], p[1], p[2]); uv.push(arc[j] * snap, x); mt.push(p[3], 0, p[4], p[5]);
      if (i < NX && j < AR) { const a = i * (AR + 1) + j, b = a + AR + 1; ix.push(a, a + 1, b, b, a + 1, b + 1); }
    }
    const lateral = pos.length / 3;
    for (const e of [-1, 1]) {
      const base = pos.length / 3, RN = twig ? 3 : 12;
      for (let q = 0; q <= RN; q++) for (let j = 0; j <= AR; j++) {
        const p = pt(e * L / 2, (j % AR) / AR * 6.28318), f = q / RN, y = p[1] * f, z = p[2] * f;
        pos.push(e * L / 2 + cut(y, z, e) + (q < RN ? e * .0007 * vn(y * 90, z * 90, sd) * (twig ? .2 : 1) : 0), y, z); uv.push(y, z); mt.push(p[3], 1, p[4] * f - k.c[0] * (1 - f), p[5] * f - k.c[1] * (1 - f));
        if (q < RN && j < AR) { const a = base + q * (AR + 1) + j, b = a + AR + 1; e > 0 ? ix.push(a, b, a + 1, b, b + 1, a + 1) : ix.push(a, a + 1, b, b, a + 1, b + 1); }
      }
    }
    const nor = normals(pos, ix);
    for (let i = 0; i <= NX; i++) { const a = i * (AR + 1), b = a + AR; for (let c = 0; c < 3; c++) { const s = nor[a * 3 + c] + nor[b * 3 + c]; nor[a * 3 + c] = nor[b * 3 + c] = s; } }
    fixUp(nor);
    const m = G.mesh([[0, 3, new Float32Array(pos)], [1, 3, nor], [2, 2, new Float32Array(uv)], [3, 4, new Float32Array(mt)]], new Uint32Array(ix));
    m.L = L; return m;
  }
  function normals(p, ix) {
    const n = new Float32Array(p.length);
    for (let i = 0; i < ix.length; i += 3) {
      const [a, b, c] = [ix[i] * 3, ix[i + 1] * 3, ix[i + 2] * 3], u = [p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]], v = [p[c] - p[a], p[c + 1] - p[a + 1], p[c + 2] - p[a + 2]];
      const x = u[1] * v[2] - u[2] * v[1], y = u[2] * v[0] - u[0] * v[2], z = u[0] * v[1] - u[1] * v[0];
      for (const k of [a, b, c]) { n[k] += x; n[k + 1] += y; n[k + 2] += z; }
    }
    return fixUp(n);
  }
  function fixUp(n) { for (let i = 0; i < n.length; i += 3) { const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1; n[i] /= l; n[i + 1] /= l; n[i + 2] /= l; } return n; }
  function ico(lv) {
    const t = (1 + Math.sqrt(5)) / 2; let v = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(a => { const l = Math.hypot(...a); return a.map(x => x / l); });
    let f = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
    for (let i = 0; i < lv; i++) {
      const c = {}, mid = (a, b) => { const k = a < b ? a + '_' + b : b + '_' + a; if (c[k] !== undefined) return c[k]; const m = v[a].map((x, q) => x + v[b][q]), l = Math.hypot(...m); v.push(m.map(x => x / l)); return c[k] = v.length - 1; };
      f = f.flatMap(([a, b, d]) => { const x = mid(a, b), y = mid(b, d), z = mid(d, a); return [[a, x, z], [b, y, x], [d, z, y], [x, y, z]]; });
    }
    return [v, f.flat()];
  }
  function rock(lv, sd, amp, facet, cut = .66) {
    const [v, ix] = ico(lv), p = [];
    // 여러 평면으로 깎아 모난 돌덩이를 만든다
    const pl = Array.from({ length: facet }, (_, i) => { const a = hash(i, sd, 1) * 6.283, z = hash(i, sd, 2) * 2 - 1, r = Math.sqrt(1 - z * z); return [r * Math.cos(a), z, r * Math.sin(a), cut + (.94 - cut) * hash(i, sd, 3)]; });
    for (const q of v) {
      let r = 1; for (const [a, b, c, d] of pl) { const t = q[0] * a + q[1] * b + q[2] * c; if (t > .01) { const e = d / t, k = cut < .6 ? .025 : .07, h = Math.max(k - Math.abs(r - e), 0) / k; r = Math.min(r, e) - h * h * k * .25; } }
      r += amp * fb(q[0] * 1.7 + sd, q[1] * 1.7, q[2] * 1.7, 3);
      p.push(q[0] * r, q[1] * r, q[2] * r);
    }
    return [p, ix];
  }

  // ---------- 셰이더 ----------
  const NL = 24;
  const LIGHT = `
  uniform sampler2DArray tA,tN;uniform sampler3D uNoise,uEmis;uniform sampler2D uLights,uState;
  uniform vec3 uCam,uMoonDir,uMoon,uAmb,uVO,uVL;uniform vec4 uBedL,uMatchL;uniform float uTime,uFireK,uGust;
  uniform vec4 uA[${NL}],uB[${NL}];uniform int uCount,uAll;uniform vec4 uSt[13];
  float capS(vec3 ro,vec3 rd,float tm,vec3 a,vec3 b,float r,float w){
    vec3 ba=b-a,oa=ro-a;float oad=dot(oa,rd),dba=dot(rd,ba),bb=dot(ba,ba),ob=dot(oa,ba);
    vec2 th=vec2(-oad*bb+dba*ob,ob-oad*dba)/max(bb-dba*dba,1e-5);th.x=clamp(th.x,.0001,tm);th.y=clamp(th.y,0.,1.);
    float d=length(a+ba*th.y-ro-rd*th.x)-r;
    float s=clamp(d/(max(th.x*w,.004))+.5,0.,1.);return s*s*(3.-2.*s);}
  float sphS(vec3 ro,vec3 rd,float tm,vec4 s,float w){vec3 o=s.xyz-ro;float t=clamp(dot(o,rd),.0001,tm);float d=length(ro+rd*t-s.xyz)-s.w;float k=clamp(d/max(t*w,.006)+.5,0.,1.);return k*k*(3.-2.*k);}
  float occ(vec3 p,vec3 l,float tm,float w,int self,bool st,int n){float s=1.;
    for(int i=0;i<n;i++){if(i==self)continue;s*=capS(p,l,tm,uA[i].xyz,uB[i].xyz,uA[i].w*.9,w);if(s<.01)return 0.;}
    if(st)for(int i=0;i<13;i++)s*=sphS(p,l,tm,uSt[i],w);
    return s;}
  float ggx(vec3 n,vec3 v,vec3 l,float r){vec3 h=normalize(v+l);float a=r*r,a2=a*a,nh=max(dot(n,h),0.),nl=max(dot(n,l),0.),nv=max(dot(n,v),1e-3),d=nh*nh*(a2-1.)+1.,k=(r+1.)*(r+1.)/8.;
    return a2/(3.1416*d*d)*(nl/(nl*(1.-k)+k))/(4.*(nv*(1.-k)+k))*(.04+.96*pow(1.-max(dot(h,v),0.),5.));}
  vec3 emisAt(vec3 p,float lod){vec3 u=(p-uVO)/uVL;vec3 e=smoothstep(vec3(-.05),vec3(.02),u)*smoothstep(vec3(1.05),vec3(.98),u);return textureLod(uEmis,u,lod).rgb*e.x*e.y*e.z;}
  float capAO(vec3 p,vec3 n,int self,int N){float a=1.;for(int i=0;i<N;i++){if(i==self)continue;vec3 A=uA[i].xyz,ba=uB[i].xyz-A;vec3 d=A+ba*clamp(dot(p-A,ba)/dot(ba,ba),0.,1.)-p;float l=length(d),r=uA[i].w;a*=1.-.85*clamp(dot(n,d)/l*.6+.4,0.,1.)*clamp(r*r/(l*l),0.,1.);}return a;}
  vec3 shade(vec3 p,vec3 n,vec3 ng,vec3 alb,float rough,float ao,int self,bool st){
    vec3 v=normalize(uCam-p),c=vec3(0.);
    bool far=p.x>.7;float a2=ao*capAO(p,ng,self,far?uCount:uAll);
    for(int i=0;i<3;i++){
      vec3 lp=texelFetch(uLights,ivec2(i,0),0).xyz,lc=texelFetch(uLights,ivec2(i,1),0).rgb*uFireK;
      vec3 d=lp-p;float l2=dot(d,d),l=sqrt(l2);vec3 L=d/l;
      float nl=dot(n,L),g=dot(ng,L);float k=max((nl+.12)/1.12,0.)*smoothstep(-.25,.15,g);
      if(k<=0.||lc.r*k<2e-4*l2)continue;
      float s=occ(p+ng*.004,L,max(l-.17,l*.25),.26/max(l,.25),self,st,far?uCount:uAll);
      c+=lc*(alb/3.1416*k+ggx(n,v,L,rough)*max(nl,0.)*.8)*s/(l2+.05);
    }
    // 가까운 불꽃과 숯불이 주는 빛
    vec3 gi=emisAt(p+n*.035,.6)*.34+emisAt(p+n*.09,1.7)*.34+emisAt(p+n*.20,2.8)*.32;
    c+=alb*gi*1.5*(.35+.65*ao);
    vec3 bd=vec3(0.,.045,0.)-p;float bl=dot(bd,bd);bd/=sqrt(bl);
    c+=uBedL.rgb*alb*max(dot(n,bd)*.75+.25,0.)/(bl+.03)*mix(1.,a2,.5)*(self>=0?1.:.6);
    if(uMatchL.w>0.){vec3 d=uMatchL.xyz-p;float l2=dot(d,d);vec3 L=d/sqrt(l2);c+=vec3(1.,.50,.17)*uMatchL.w*alb*max(dot(n,L),0.)/(l2+.0015)*occ(p+ng*.004,L,sqrt(l2),.06,self,false,uAll);}
    float ml=max(dot(n,uMoonDir),0.);
    if(ml>0.&&uMoon.b>.002)c+=uMoon*(alb/3.1416*ml+ggx(n,v,uMoonDir,rough)*ml)*occ(p+ng*.004,uMoonDir,3.,.12,self,st,uCount);
    c+=uAmb*alb*(.55+.45*n.y)*a2;
    return c;}
  vec3 glow(float t){t=max(t,0.);return vec3(1.,.085+.21*t,.006+.045*t*t)*pow(t,2.6);}
  `;
  const VSH = `layout(location=0) in vec3 aP;layout(location=1) in vec3 aN;`;

  function build() {
    P.log = G.program(`${VSH}layout(location=2) in vec2 aU;layout(location=3) in vec4 aM;
      uniform mat4 uVP;uniform mat3 uR;uniform vec3 uT,uS;uniform float uRow,uLen;uniform sampler2D uState;
      out vec3 vP,vN,vT;out vec2 vU;out vec4 vM;out float vt;
      void main(){float t=clamp(aP.x/uLen+.5,0.,1.);vt=t;vec4 st=textureLod(uState,vec2(t*15./16.+.5/16.,(uRow+.5)/16.),0.);
        float k=st.a,w=1.-k;
        // 타들어 가며 울퉁불퉁 가늘어진다
        float an=atan(aP.z,aP.y);k-=w*.35*(.5+.5*sin(an*3.+aP.x*31.)*sin(aP.x*47.+an*2.));
        vec3 q=vec3(aP.x,aP.yz*max(k,.12))*uS;
        vP=uR*q+uT;vN=uR*(aN/uS);vT=uR*vec3(1.,0.,0.);vU=aU;vM=aM;gl_Position=uVP*vec4(vP,1.);}`.replace(/^/, '#version 300 es\nprecision highp float;precision highp int;precision highp sampler2D;\n'),
      `${LIGHT}in vec3 vP,vN,vT;in vec2 vU;in vec4 vM;in float vt;uniform float uRow,uSeed;uniform int uSelf;uniform vec3 uS;layout(location=0) out vec4 o;
      void main(){
        vec3 ng=normalize(vN);vec3 v=normalize(uCam-vP);
        vec4 st=texture(uState,vec2(vt*15./16.+.5/16.,(uRow+.5)/16.));
        float cap=step(.5,vM.y);
        vec3 T=normalize(vT-ng*dot(vT,ng)),B=cross(ng,T);
        if(cap>.5){T=normalize(cross(ng,vec3(.3,.9,.1)));B=cross(ng,T);}
        vec2 uv=vU*uS.yx+vec2(uSeed*.37,uSeed);
        // 장작마다 다른 나무: 졸참나무 또는 버드나무 껍질
        float wl=step(.62,fract(uSeed*.731));vec3 bu=mix(vec3(uv/vec2(.44,.88),0.),vec3(mat2(.86,.5,-.5,.86)*uv/.42,5.),wl);
        vec4 a0=texture(tA,bu),a1=texture(tA,vec3(uv/.42,1.)),n0=texture(tN,bu),n1=texture(tN,vec3(uv/.42,1.));
        float sp=smoothstep(.35,.65,vM.x+(a1.a-.5)*.3);
        vec4 A=mix(a0,a1,sp),N=mix(n0,n1,sp);A.rgb*=A.rgb;
        // 껍질과 속살 사이의 어두운 경계
        A.rgb*=1.-.6*smoothstep(.5,.0,abs(vM.x-.5))*(1.-cap);
        vec3 q=texture(uNoise,vP*2.+uSeed).rgb;
        if(cap>.5){
          // 마구리: 나이테와 갈라진 금
          vec2 z=vM.zw;float r=length(z),an=atan(z.y,z.x);
          vec3 nn=texture(uNoise,vec3(z*1.1,uSeed)).rgb-.5;
          float rays0=texture(uNoise,vec3(cos(an)*.9,sin(an)*.9,uSeed+.6)).b;float rr=r+nn.x*.009+(texture(uNoise,vec3(z*3.,uSeed)).r-.5)*.0015,k=rr*(250.+50.*sin(uSeed*9.));k+=1.2*texture(uNoise,vec3(rr*2.,uSeed,.3)).r;
          float fr=fract(k),fw=clamp(1.-fwidth(k)*1.6,0.,1.),ring=mix(.5,smoothstep(.0,.65,fr)*smoothstep(1.,.80,fr),fw*(.35+.65*rays0));
          float rays=texture(uNoise,vec3(cos(an)*1.2,sin(an)*1.2,uSeed)).g;
          float saw=texture(uNoise,vec3(z.x*13.+z.y*2.,z.y*1.1,uSeed+.4)).r,grain=texture(uNoise,vec3(z*16.,uSeed)).g;
          float ck=0.;for(int i=0;i<3;i++){float t0=float(i)*(1.3+fract(uSeed*3.7)*1.4)+uSeed*13.,ln=.35+.9*fract(uSeed*5.1+float(i)*.618);float da=abs(mod(an-t0+nn.y*.35+3.1416,6.2832)-3.1416)*r;float jg=(texture(uNoise,vec3(z*9.,uSeed)).b-.5)*.004;ck=max(ck,smoothstep(.0011,.0,da+jg-.0006*(1.-r/(.075*ln)))*smoothstep(.0,.008,r)*smoothstep(.078*ln,.060*ln,r));}
          vec3 c=mix(vec3(.40,.265,.145),vec3(.56,.41,.25),ring);float fib=texture(uNoise,vec3(cos(an)*5.5,sin(an)*5.5,uSeed+r*3.)).a;c*=.40+.26*rays+.24*saw+.26*grain+.18*fib;vec4 ph=texture(tA,vec3(z/.30+uSeed,3.));c*=.45+1.5*ph.a;c*=.72+.28*smoothstep(.0,.03,r);c=mix(c,vec3(.27,.17,.10),smoothstep(.055,.0,rr)*.45);
          c=mix(c,vec3(.36,.33,.29),.25*q.g);c*=1.-.88*ck;
          A=vec4(c,.55+.25*ring-.5*ck);vec2 pn=texture(tN,vec3(z/.22+uSeed,3.)).rg-.5;N=vec4(.5+(saw-.5)*.08+pn.x*.20+(grain-.5)*.10,.5+(ring-.5)*.05+pn.y*.20+(q.b-.5)*.03,.8,1.-.7*ck);
        }
        // 숯으로 변하는 부분
        vec2 cu=(cap>.5?vM.zw*1.:uv)/.17;vec4 c2=texture(tA,vec3(cu,2.)),cn=texture(tN,vec3(cu,2.));c2.rgb*=c2.rgb;
        // 탄 뒤에도 남는 나뭇결
        c2.a=clamp(c2.a*(.72+.55*A.a),0.,1.);c2.rgb*=.55+1.1*A.a;cn.rg=mix(cn.rg,N.rg,.38);
        float ch=smoothstep(0.,.35,st.g*1.45-(q.r*.45+A.a*.35)*(1.-st.g*.6)-.08);
        float scorch=smoothstep(0.,.35,st.g*2.4-q.r*.5);
        A.rgb*=mix(vec3(1.),vec3(.30,.20,.14),scorch);
        A.rgb=mix(A.rgb,c2.rgb,ch);A.a=mix(A.a,c2.a,ch);N=mix(N,cn,ch);
        // 하얗게 앉는 재
        vec3 an3=texture(uNoise,vP*9.+uSeed).rgb;
        float ash=st.b*ch*smoothstep(.26,.66,an3.r*.42+c2.a*.62+st.b*.30-.06)*smoothstep(-.8,.4,ng.y+.45);
        A.rgb=mix(A.rgb,vec3(.40,.385,.365)*(.55+.6*an3.g),ash*.85);
        vec2 b=(N.rg-.5)*3.2*mix(1.,.8,ash);
        vec3 n=normalize(ng+B*b.x+T*b.y);
        float rough=mix(mix(.82,.62,sp),.55,ch);rough=mix(rough,.95,ash);
        vec3 col=shade(vP,n,ng,A.rgb,rough,N.a,uSelf,uSelf>=${World.MAX});
        // 속에서 달아오르는 불씨
        float h=st.r*smoothstep(.25,.85,st.g);
        float br=texture(uNoise,vP*2.6+vec3(uTime*.03,-uTime*.07,0.)).g*.6+texture(uNoise,vP*8.-vec3(0.,uTime*.12,0.)).b*.4;
        float cr=1.-smoothstep(.06,.66,c2.a);
        float big=texture(uNoise,vP*1.1+uSeed+vec3(0.,uTime*.012,0.)).r;
        // 달아오른 자리는 고르지 않다: 어떤 곳은 온통 벌겋고 어떤 곳은 틈만 비친다
        // 막 붙은 장작은 겉이 까맣고, 오래 탈수록 속까지 벌겋게 달아오른다
        float ripe=smoothstep(.02,.40,st.b);
        float hot=h*(mix(.10,.46,ripe)+cr*mix(.30,.24,ripe)*smoothstep(.3,.7,q.g+.1)+(big-.5)*mix(.9,1.7,ripe))+(br-.5)*.8*h+uGust*.24*h-.10;
        hot-=ash*.24*(.4+c2.a);
        vec3 e=glow(clamp(hot,0.,1.1))*2.7;
        o=vec4(col+e*ch,1.);}`, 'log');

    P.stone = G.program(('#version 300 es\nprecision highp float;' + VSH + `layout(location=4) in vec4 aI;layout(location=5) in vec4 aJ;uniform mat4 uVP;out vec3 vP,vN,vL;
      void main(){float c=cos(aJ.w),s=sin(aJ.w);mat3 r=mat3(c,0.,-s,0.,1.,0.,s,0.,c);vec3 q=aP*aJ.xyz;vL=q+aI.w;vP=r*q+aI.xyz;vN=r*(aN/aJ.xyz);gl_Position=uVP*vec4(vP,1.);}`),
      `${LIGHT}in vec3 vP,vN,vL;layout(location=0) out vec4 o;uniform float uSmall;
      void main(){vec3 ng=normalize(vN),w=pow(abs(ng),vec3(5.));w/=w.x+w.y+w.z;float s=uSmall>.5?.16:.31;
        vec2 x=vL.zy/s,y=vL.xz/s,z=vL.xy/s;
        vec4 A=texture(tA,vec3(x,3.))*w.x+texture(tA,vec3(y,3.))*w.y+texture(tA,vec3(z,3.))*w.z;A.rgb*=A.rgb;A.rgb*=.55+.9*A.a;
        vec4 nx=texture(tN,vec3(x,3.)),ny=texture(tN,vec3(y,3.)),nz=texture(tN,vec3(z,3.));
        vec3 b=vec3(0.,nx.g-.5,nx.r-.5)*w.x+vec3(ny.r-.5,0.,ny.g-.5)*w.y+vec3(nz.r-.5,nz.g-.5,0.)*w.z;
        vec3 n=normalize(ng+b*3.2);float ao=nx.a*w.x+ny.a*w.y+nz.a*w.z;
        // 불 쪽으로 그을린 자국, 아래쪽 흙때
        float inn=smoothstep(.1,.9,dot(normalize(vec3(-vP.x,.15,-vP.z)),ng))*(1.-uSmall);
        float q=texture(uNoise,vP*3.).r;
        A.rgb*=mix(1.,.28,inn*smoothstep(.2,.7,q+.2));
        A.rgb=mix(A.rgb,vec3(.075,.052,.035),smoothstep(.045,.0,vP.y+q*.02-.01)*.8);
        ao*=smoothstep(-.02,.05,vP.y)*.7+.3;
        // 자기 자신이 만드는 그림자를 피하려 표면 바깥에서 본다
        o=vec4(shade(vP+ng*.012,n,ng,A.rgb,.72,ao,-1,false),1.);}`, 'stone');

    P.ground = G.program('#version 300 es\nprecision highp float;' + `layout(location=0) in vec3 aP;layout(location=1) in vec3 aN;uniform mat4 uVP;out vec3 vP,vN;void main(){vP=aP;vN=aN;gl_Position=uVP*vec4(aP,1.);}`,
      `${LIGHT}in vec3 vP,vN;layout(location=0) out vec4 o;uniform vec2 uAsh;uniform float uWet;
      void main(){vec3 ng=normalize(vN);float r=length(vP.xz);
        vec2 u=vP.xz/1.15;vec4 A=texture(tA,vec3(u,4.)),N=texture(tN,vec3(u,4.));
        mat2 m2=mat2(.8,.6,-.6,.8);vec2 u2=m2*vP.xz/.95;vec4 A2=texture(tA,vec3(u2,6.)),N2=texture(tN,vec3(u2,6.));
        vec4 A3=texture(tA,vec3(m2*vP.xz/.62+.3,7.)),N3=texture(tN,vec3(m2*vP.xz/.62+.3,7.));
        vec3 q=texture(uNoise,vec3(vP.xz*1.3,.3)).rgb,q2=texture(uNoise,vec3(vP.xz*7.,.7)).rgb;
        // 불자리에서 멀어질수록 낙엽이 쌓여 있다
        float k=smoothstep(.0,.16,(A2.a-.5)*.9+smoothstep(.55,1.5,r)*.75+(q.r-.5)*1.5-.35);A=mix(A,A2,k);N=mix(N,N2,k);
        float bz=smoothstep(.62,.40,r+(q.b-.5)*.25+(A3.a-.5)*.12);A=mix(A,A3,bz);N=mix(N,N3,bz);A.rgb*=A.rgb;A.rgb*=.75+.5*q.g;
        // 불자리의 재와 검게 탄 흙
        float in1=smoothstep(.52,.30,r+(q.b-.5)*.16);
        A.rgb=mix(A.rgb,A.rgb*.5,in1);
        float am=in1*smoothstep(.62-.55*uAsh.x,.95-.45*uAsh.x,q2.r*.6+q.g*.4+.12);
        A.rgb=mix(A.rgb,vec3(.34,.325,.305)*(.35+.6*q2.g+.5*A3.a),am);N.rg=mix(N.rg,vec2(.5)+(N3.rg-.5)*.9,am);
        vec2 b=(N.rg-.5)*2.8;vec3 n=normalize(ng+vec3(b.x,0.,b.y));
        vec3 c=shade(vP,n,ng,A.rgb,.92,N.a,-1,true);
        float g=uBedL.w*smoothstep(.30,.02,r+(q2.b-.5)*.12);
        float br=texture(uNoise,vec3(vP.xz*5.,uTime*.06)).g*.6+q2.r*.4;
        c+=glow(clamp(g*1.05+(br-.5)*1.1*g-.12,0.,1.))*2.6;
        o=vec4(c*smoothstep(4.2,1.7,r),1.);}`, 'ground');

    P.leaf = G.program('#version 300 es\nprecision highp float;' + `layout(location=0) in vec3 aP;layout(location=4) in vec4 aI;layout(location=5) in vec4 aJ;uniform mat4 uVP;out vec3 vP,vN;out vec2 vC;out float vH;
      void main(){float cu=aJ.y,tw=aJ.z;vec3 q=vec3(aP.x,(aP.x*aP.x*.55+aP.z*aP.z*.30*sin(aJ.w*40.))*cu+aP.x*aP.z*tw,aP.z);vec3 n=normalize(vec3(-1.1*aP.x*cu-aP.z*tw,1.,-.6*aP.z*sin(aJ.w*40.)*cu-aP.x*tw));
        float c=cos(aJ.x),s=sin(aJ.x);mat3 r=mat3(c,0.,-s,0.,1.,0.,s,0.,c);vP=r*q*aI.w+aI.xyz;vN=r*n;vC=aP.xz;vH=aJ.w;gl_Position=uVP*vec4(vP,1.);}`,
      `${LIGHT}in vec3 vP,vN;in vec2 vC;in float vH;layout(location=0) out vec4 o;
      void main(){float z=vC.y,t=z*.5+.5;
        // 참나무 잎: 물결치는 가장자리와 잎자루
        float w=.50*pow(max(sin(3.1416*pow(t,.80)),0.),.75)*(1.+.20*sin(z*13.+vH*9.)*step(vH,.75))+.018;
        float tear=texture(uNoise,vec3(vC*.35,vH*7.)).r;if(abs(vC.x)>w*(.80+.35*tear))discard;
        vec3 n=normalize(vN);vec3 v=normalize(uCam-vP);if(dot(n,v)<0.)n=-n;
        float vein=smoothstep(.030,.0,abs(vC.x))+.55*smoothstep(.10,.0,abs(fract(z*4.2-abs(vC.x)*2.6)-.5)-.0)*.6;
        vec3 q=texture(uNoise,vec3(vC*.22,vH*5.)).rgb;
        vec3 a=mix(vec3(.105,.052,.024),vec3(.235,.125,.050),fract(vH*7.3));a=mix(a,vec3(.16,.125,.09),step(.72,fract(vH*3.9))*.8);a*=.55+.9*q.g;a=mix(a,a*.35,smoothstep(.62,.75,q.r));a*=1.+.35*vein;
        n=normalize(n+vec3(q.r-.5,0.,q.b-.5)*.5);
        vec3 c=shade(vP+n*.003,n,n,a,.62,.9,-1,true);
        // 얇은 잎을 뚫고 비치는 불빛
        vec3 lp=texelFetch(uLights,ivec2(1,0),0).xyz,lc=texelFetch(uLights,ivec2(1,1),0).rgb*uFireK,d=lp-vP;c+=a*lc*max(-dot(n,normalize(d)),0.)*.12/(dot(d,d)+.05);
        o=vec4(c,1.);}`, 'leaf');

    P.coal = G.program('#version 300 es\nprecision highp float;' + VSH + `layout(location=4) in vec4 aI;layout(location=5) in vec4 aJ;uniform mat4 uVP;uniform float uMass;out vec3 vP,vN,vL;out vec2 vI;
      void main(){float g=smoothstep(aJ.w*.93-.03,aJ.w*.93+.06,uMass);vec3 q=aP*vec3(1.15+.75*fract(aJ.z*7.7),.70+.35*fract(aJ.z*3.1),.85+.4*fract(aJ.z*5.3))*aI.w*g;
        float c=cos(aJ.x),s=sin(aJ.x),d=cos(aJ.y),e=sin(aJ.y);mat3 r=mat3(c,0.,-s,0.,1.,0.,s,0.,c)*mat3(1.,0.,0.,0.,d,e,0.,-e,d);
        vL=aP*aI.w+aJ.z*9.;vP=r*q+vec3(aI.x,aI.y*(.35+.65*uMass),aI.z);vN=r*aN;vI=vec2(aJ.z,g);gl_Position=uVP*vec4(vP,1.);}`,
      `${LIGHT}in vec3 vP,vN,vL;in vec2 vI;layout(location=0) out vec4 o;
      void main(){if(vI.y<.02)discard;vec3 ng=normalize(vN),w=pow(abs(ng),vec3(4.));w/=w.x+w.y+w.z;
        vec3 u=vL/.075;vec4 A=texture(tA,vec3(u.zy,2.))*w.x+texture(tA,vec3(u.xz,2.))*w.y+texture(tA,vec3(u.xy,2.))*w.z;
        vec2 N=(texture(tN,vec3(u.zy,2.)).rg*w.x+texture(tN,vec3(u.xz,2.)).rg*w.y+texture(tN,vec3(u.xy,2.)).rg*w.z)-.5;
        vec3 n=normalize(ng+vec3(N.x,N.y,-N.x)*1.8);
        vec3 q=texture(uNoise,vP*11.+vI.x*3.).rgb;
        float heat=uBedL.w*smoothstep(.40,.10,length(vP.xz))*(.70+.62*vI.x);
        float ash=smoothstep(.38,.62,q.r*.7+max(ng.y,0.)*.22)*smoothstep(-.2,.6,ng.y+.2);
        vec3 al=mix(A.rgb*A.rgb*1.2,vec3(.36,.345,.33)*(.5+.7*q.g),ash*.8);
        vec3 c=shade(vP,n,ng,al,.7,.8,-1,false)*.85;
        float br=texture(uNoise,vP*3.+vec3(0.,-uTime*.05,uTime*.04)).g*.55+texture(uNoise,vP*9.+vec3(uTime*.11)).b*.45;
        float cr=1.-smoothstep(.15,.7,A.a);
        // 틈새와 아래쪽일수록 더 달아 있다
        float t=heat*(.62+.35*cr-.30*max(ng.y,0.)*ash)+(br-.5)*1.15*heat+uGust*.28*heat-.10;
        o=vec4(c+glow(clamp(t,0.,1.2))*4.2,1.);}`, 'coal');

    P.spark = G.program('#version 300 es\nprecision highp float;' + `layout(location=0) in vec4 aA;layout(location=1) in vec4 aB;layout(location=2) in vec2 aC;uniform mat4 uVP;uniform vec2 uPx;out vec2 vC;out float vI;
      void main(){vec4 a=uVP*vec4(aA.xyz,1.),b=uVP*vec4(aB.xyz,1.);vec2 d=(b.xy/b.w-a.xy/a.w)/uPx;float l=length(d);vec2 t=l>1e-3?d/l:vec2(0.,1.),n=vec2(-t.y,t.x);
        float w=max(aB.w/a.w/uPx.y*2.,1.1);vec4 p=mix(a,b,aC.y*.5+.5);vI=aA.w*min(1.,(aB.w/a.w/uPx.y*2.)/1.1)*3./(1.+l*.12);
        p.xy+=(n*aC.x+t*aC.y)*w*uPx*p.w;vC=aC;gl_Position=p;}`,
      `in vec2 vC;in float vI;layout(location=0) out vec4 o;void main(){float a=smoothstep(1.,.1,abs(vC.x))*smoothstep(1.,.6,abs(vC.y));float t=clamp(vI*.5,0.,1.);o=vec4(vec3(1.,.20+.36*t,.03+.16*t)*a*vI*2.4,0.);}`, 'spark');

    P.match = G.program('#version 300 es\nprecision highp float;' + VSH + `uniform mat4 uVP;uniform mat3 uR;uniform vec3 uT;out vec3 vP,vN;out float vx;void main(){vP=uR*aP+uT;vN=uR*aN;vx=aP.x;gl_Position=uVP*vec4(vP,1.);}`,
      `${LIGHT}in vec3 vP,vN;in float vx;layout(location=0) out vec4 o;void main(){float b=smoothstep(.016,.004,vx);vec3 a=mix(vec3(.62,.47,.29),vec3(.02),b);o=vec4(shade(vP,normalize(vN),normalize(vN),a,.7,1.,-1,false)+vec3(1.,.42,.12)*b*uMatchL.w*9.,1.);}`, 'match');
    P.mflame = G.program('#version 300 es\nprecision highp float;' + `uniform mat4 uVP;uniform vec3 uT,uRight;uniform float uI;out vec2 vC;void main(){vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;vC=c;gl_Position=uVP*vec4(uT+uRight*c.x*.026+vec3(0.,c.y*.036+.020,0.),1.);}`,
      `in vec2 vC;uniform float uI,uTime;layout(location=0) out vec4 o;void main(){vec2 p=vC;p.x+=(sin(uTime*9.+p.y*2.)*.05+sin(uTime*23.)*.02)*(p.y+1.);float y=p.y*.5+.5;float w=.52*sqrt(max(y,0.))*pow(max(1.-y,0.),.75)*1.35;float d=smoothstep(w+.05,w*.35,abs(p.x))*smoothstep(0.,.12,y)*smoothstep(1.,.8,y);
        float core=smoothstep(.34,.0,length((p-vec2(0.,-.62))*vec2(1.,1.3)));vec3 c=mix(vec3(1.,.36,.06),vec3(1.,.66,.26),d)*d*d*5.;c=mix(c,vec3(.10,.16,.55),core*.75);o=vec4(c*uI,0.);}`, 'mflame');

    P.volume = G.program(null, `in vec2 vUv;uniform sampler3D uScal,uNoise,uEmis;uniform sampler2D uDepth,uLights;uniform mat4 uIVP;uniform vec3 uCam,uO,uL;uniform float uTime,uFireK;uniform int uSteps;uniform vec4 uBedL;uniform vec3 uMoon;out vec4 o;
      ${FLAME_GLSL}
      void main(){
        vec4 f=uIVP*vec4(vUv*2.-1.,1.,1.);vec3 rd=normalize(f.xyz/f.w-uCam);
        float z=texture(uDepth,vUv).r;vec4 w=uIVP*vec4(vUv*2.-1.,z*2.-1.,1.);float tmax=length(w.xyz/w.w-uCam);
        vec3 a=(uO-uCam)/rd,b=(uO+uL-uCam)/rd,mn=min(a,b),mx=max(a,b);float t0=max(max(mn.x,mn.y),max(mn.z,0.)),t1=min(min(min(mx.x,mx.y),mx.z),tmax);
        if(t1<=t0){o=vec4(0.,0.,0.,1.);return;}
        float ds=uL.x*1.15/float(uSteps);
        float j=fract(52.9829189*fract(dot(gl_FragCoord.xy+5.588238*mod(floor(uTime*60.),64.),vec2(.06711056,.00583715))));j=fract(j+.35*fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5));
        vec3 c=vec3(0.);float T=1.;
        vec3 l0=texelFetch(uLights,ivec2(0,0),0).xyz,l1=texelFetch(uLights,ivec2(1,0),0).xyz,l2=texelFetch(uLights,ivec2(2,0),0).xyz;
        vec3 k0=texelFetch(uLights,ivec2(0,1),0).rgb*uFireK,k1=texelFetch(uLights,ivec2(1,1),0).rgb*uFireK,k2=texelFetch(uLights,ivec2(2,1),0).rgb*uFireK;
        float t=t0+ds*j;
        for(int i=0;i<220;i++){
          if(t>=t1||T<.02)break;
          vec3 p=uCam+rd*t,u=(p-uO)/uL;
          vec4 co=textureLod(uScal,u,0.);
          if(co.x+co.y+co.z+co.w<.004&&textureLod(uEmis,u,1.).r<.002){t+=ds*1.6;continue;}
          // 격자보다 작은 결을 흐름을 따라 흘려보낸다
          float hh=smoothstep(.02,.35,p.y);
          vec3 n1=textureLod(uNoise,p*vec3(1.25,.50,1.25)-vec3(0.,uTime*.72,0.),0.).rgb-.5;
          vec3 n2=textureLod(uNoise,p*vec3(3.0,1.05,3.0)-vec3(0.,uTime*1.6,0.),0.).gbr-.5;
          vec3 q=u+(n1*vec3(.050,.05,.050)+n2*vec3(.009,.010,.009))*(.25+hh)/uL;
          vec4 s=textureLod(uScal,q,0.);
          s.y*=1.+(.25*n2.x+1.5*n1.y)*hh;
          vec3 e=flameEmit(s)*15.;
          float sig=s.z*2.6+s.w*9.+s.y*1.2;
          if(s.z+s.w>.003){
            vec3 d0=l0-p,d1=l1-p,d2=l2-p;
            vec3 li=k0/(dot(d0,d0)+.03)+k1/(dot(d1,d1)+.03)+k2/(dot(d2,d2)+.03)+uBedL.rgb*1.2/(dot(p,p)+.05);
            e+=(s.z*vec3(.50,.48,.46)*1.0+s.w*vec3(.85)*8.)*(li*.075+uMoon*.35);
          }
          float at=exp(-sig*ds);
          c+=T*e*ds;T*=at;t+=ds;
        }
        o=vec4(min(c,vec3(60.)),T);}`, 'volume');

    P.comb = G.program(null, `in vec2 vUv;uniform sampler2D uScene,uVol,uDepth,uVDepth;uniform sampler3D uNoise;uniform float uTime,uHaze,uAsp;uniform vec4 uHazeC;uniform vec2 uVPx;out vec4 o;
      float lin(float z){return .1/(1.0005-z);}
      void main(){
        // 아지랑이
        vec2 q=(vUv-uHazeC.xy)*vec2(uAsp,1.)/uHazeC.zw;float m=exp(-q.x*q.x*2.2)*smoothstep(-.35,.25,q.y)*smoothstep(2.2,.5,q.y)*uHaze;
        vec2 n=texture(uNoise,vec3(vUv.x*uAsp*4.5,vUv.y*3.2-uTime*.75,uTime*.16)).rg-.5+(texture(uNoise,vec3(vUv.x*uAsp*11.,vUv.y*7.-uTime*1.6,uTime*.3)).rg-.5)*.25;
        vec2 uv=vUv+n*m*vec2(.0042,.0026);
        vec3 s=texture(uScene,uv).rgb;
        // 깊이를 보고 섞어 장작 가장자리에 후광이 생기지 않게
        float zc=lin(texture(uDepth,vUv).r);vec2 b=vUv/uVPx-.5,f=fract(b);vec2 i=(floor(b)+.5)*uVPx;vec4 v=vec4(0.);float w=0.;
        for(int k=0;k<16;k++){vec2 d=vec2(k&3,k>>2)-1.;vec2 u=i+d*uVPx,r=max(1.-abs(d-f)/1.65,0.);float g=r.x*r.y/(.02+abs(lin(texture(uDepth,u).r)-zc))+1e-5;v+=texture(uVol,u)*g;w+=g;}
        v/=w;o=vec4(s*v.a+v.rgb,1.);}`, 'combine');
    P.down = G.program(null, `in vec2 vUv;uniform sampler2D uT;uniform vec2 uPx;uniform float uFirst;out vec4 o;
      vec3 s(vec2 d){vec3 c=texture(uT,vUv+d*uPx).rgb;if(uFirst>.5)c/=1.+.12*max(c.r,max(c.g,c.b));return c;}
      void main(){vec3 c=s(vec2(0.))*.125+(s(vec2(-1.,-1.))+s(vec2(1.,-1.))+s(vec2(-1.,1.))+s(vec2(1.,1.)))*.125+(s(vec2(-2.,0.))+s(vec2(2.,0.))+s(vec2(0.,2.))+s(vec2(0.,-2.)))*.0625+(s(vec2(-2.,-2.))+s(vec2(2.,-2.))+s(vec2(-2.,2.))+s(vec2(2.,2.)))*.03125;o=vec4(c,1.);}`, 'down');
    P.up = G.program(null, `in vec2 vUv;uniform sampler2D uT;uniform vec2 uPx;uniform float uW;out vec4 o;void main(){vec3 c=texture(uT,vUv).rgb*.25;for(int i=0;i<4;i++){vec2 d=vec2(i&1,i>>1)*2.-1.;c+=texture(uT,vUv+d*uPx).rgb*.125;c+=texture(uT,vUv+(i<2?vec2(d.x*1.4,0.):vec2(0.,d.x*1.4))*uPx).rgb*.0625;}o=vec4(c*uW,1.);}`, 'up');
    P.post = G.program(null, `in vec2 vUv;uniform sampler2D uT,uBloom;uniform float uExp,uTime,uAsp,uFade;out vec4 o;
      float h(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
      // 필름처럼 밝은 부분이 부드럽게 눌리는 톤 곡선
      vec3 tone(vec3 x){const mat3 a=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777),b=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602);x=a*x;x=(x*(x+.0245786)-.000090537)/(x*(.983729*x+.4329510)+.238081);return clamp(b*x,0.,1.);}
      void main(){vec3 c=texture(uT,vUv).rgb;vec3 bl=texture(uBloom,vUv).rgb;c=c+bl*.040;
        c*=uExp;vec2 d=(vUv-.5)*vec2(min(uAsp,1.6)/1.6,1.);c*=1.-.55*smoothstep(.12,.95,dot(d,d)*2.2);
        c=tone(c*1.25);c=pow(c,vec3(1./2.2));
        float g=h(gl_FragCoord.xy+fract(uTime*7.13)*917.)-.5;float l=dot(c,vec3(.3,.6,.1));c+=g*(.020*(1.-l)*smoothstep(0.,.08,l)+.004);
        o=vec4(c*uFade,1.);}`, 'post');
  }

  function meshes() {
    M.logs = KINDS.map(logMesh);
    const R = World.rnd;
    const inst = (lv, amp, facet, list, seed, cut) => {
      const [p, ix] = rock(lv, seed, amp, facet, cut);
      const m = G.mesh([[0, 3, new Float32Array(p)], [1, 3, normals(p, ix)], [4, 4, new Float32Array(list.flatMap(s => s[0])), 1], [5, 4, new Float32Array(list.flatMap(s => s[1])), 1]], new Uint32Array(ix));
      m.n = list.length; return m;
    };
    M.stones = [0, 1, 2, 3, 4].map(k => inst(5, .20, 11, World.stones.filter(s => s.kind === k).map(s => [[...s.p, k * 1.7 + s.yaw], [...s.s, s.yaw]]), 3 + k * 7));
    const peb = Array.from({ length: 300 }, () => { const a = R(6.283), r = .56 + Math.pow(R(), .8) * 1.9, s = .004 + .017 * Math.pow(R(), 4); return [[Math.cos(a) * r, s * .25, Math.sin(a) * r, R(9)], [s * R(.9, 1.4), s * R(.5, .8), s, R(6.28)]]; });
    M.peb = inst(2, .22, 5, peb, 77);
    uCoal = Array.from({ length: coalN }, (_, i) => { const a = R(6.283), r = Math.pow(R(), .62) * .33, s = (.007 + .028 * Math.pow(R(), 1.7)) * (r > .25 ? .75 : 1.1); return [[Math.cos(a) * r, s * .3 + Math.pow(R(), 1.4) * .062 * Math.max(0, 1 - r / .31), Math.sin(a) * r, s], [R(6.28), R(-.8, .8), R(), i / coalN]]; });
    M.coal = [0, 1, 2, 3, 4].map(k => inst(3, .26, 12, uCoal.filter((_, i) => i % 5 === k), 31 + k * 5, .36));
    // 바닥: 가운데는 촘촘하고 멀수록 성글다
    const N = 190, p = [], ix = [], f = t => { const s = t * 2 - 1; return Math.sign(s) * (Math.abs(s) * 1.0 + Math.pow(Math.abs(s), 3) * 3.4); };
    for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) {
      const x = f(i / N), z = f(j / N), r = Math.hypot(x, z); let y = .018 * fb(x * 1.4, 0, z * 1.4, 4) + .007 * vn(x * 9, 3, z * 9) - .012 * World.sm(.5, .3, r) - .010;
      y += .018 * World.sm(.62, .5, r) * World.sm(.36, .46, r);
      p.push(x, y, z); if (i < N && j < N) { const a = i * (N + 1) + j, b = a + N + 1; ix.push(a, a + 1, b, b, a + 1, b + 1); }
    }
    M.ground = G.mesh([[0, 3, new Float32Array(p)], [1, 3, normals(p, ix)]], new Uint32Array(ix));
    // 떨어진 잔가지
    { const n = 6, p = [], ix = []; for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) { p.push((i / n * 2 - 1) * .62, 0, j / n * 2 - 1); if (i < n && j < n) { const a = i * (n + 1) + j, b = a + n + 1; ix.push(a, a + 1, b, b, a + 1, b + 1); } }
      const L = Array.from({ length: 950 }, () => { const a = R(6.283), r = .60 + Math.pow(R(), .75) * 2.1, s = R(.022, .046); return [[Math.cos(a) * r, .004 + R(.012), Math.sin(a) * r, s], [R(6.283), R(-.2, 1.1), R(-.5, .5), R()]]; });
      M.leaf = G.mesh([[0, 3, new Float32Array(p)], [4, 4, new Float32Array(L.flatMap(s => s[0])), 1], [5, 4, new Float32Array(L.flatMap(s => s[1])), 1]], new Uint32Array(ix)); M.leaf.n = L.length; }
    M.twigs = Array.from({ length: 34 }, () => { const a = R(6.283), r = R(.62, 1.9), y = R(6.28), L = R(.04, .17), s = R(.18, .42); return { p: [Math.cos(a) * r, .003, Math.sin(a) * r], d: [Math.cos(y), R(-.05, .05), Math.sin(y)], L, s, roll: R(6.28), kind: 6 }; });
    // 성냥
    const w = .0012, q = [], n = [], mi = []; [[0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].forEach((nn, k) => { const t = [0, nn[2], nn[1]]; const b = q.length / 3; for (const x of [0, .05]) for (const s of [-1, 1]) { q.push(x, nn[1] * w + t[1] * s * w, nn[2] * w + t[2] * s * w); n.push(...nn); } mi.push(b, b + 1, b + 2, b + 2, b + 1, b + 3); });
    M.match = G.mesh([[0, 3, new Float32Array(q)], [1, 3, new Float32Array(n)]], new Uint32Array(mi));
    // 불티 버퍼
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao); M.spark = { vao, a: gl.createBuffer() };
    gl.bindBuffer(gl.ARRAY_BUFFER, M.spark.a); gl.bufferData(gl.ARRAY_BUFFER, 700 * 32, gl.DYNAMIC_DRAW);
    for (const l of [0, 1]) { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 4, gl.FLOAT, false, 32, l * 16); gl.vertexAttribDivisor(l, 1); }
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
  }

  function init(noiseTex, materials) { gl = G.gl; noise = noiseTex; mat = materials; build(); meshes(); World.tex = G.tex2D(16, 16, gl.RGBA16F, gl.RGBA, gl.FLOAT, { data: World.state }); World.ftex = G.tex2D(16, 16, gl.RGBA16F, gl.RGBA, gl.FLOAT, { data: World.state }); }

  function resize(w, h, vs) {
    if (w === vw && h === vh && vs === volScale && RT.scene) return;
    vw = w; vh = h; volScale = vs;
    for (const k in RT) { const l = Array.isArray(RT[k]) ? RT[k] : [RT[k]]; for (const t of l) { if (t.tex) gl.deleteTexture(t.tex); if (t.fbo) gl.deleteFramebuffer(t.fbo); (t.rb || []).forEach(r => gl.deleteRenderbuffer(r)); } }
    const s = Math.min(4, gl.getParameter(gl.MAX_SAMPLES)), rb = [gl.createRenderbuffer(), gl.createRenderbuffer()], fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.bindRenderbuffer(gl.RENDERBUFFER, rb[0]); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, s, gl.RGBA16F, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, rb[0]);
    gl.bindRenderbuffer(gl.RENDERBUFFER, rb[1]); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, s, gl.DEPTH_COMPONENT24, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb[1]);
    RT.ms = { fbo, rb };
    RT.scene = G.target2D(w, h);
    RT.depth = G.tex2D(w, h, gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, { filter: gl.NEAREST });
    gl.bindFramebuffer(gl.FRAMEBUFFER, RT.scene.fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, RT.depth.tex, 0);
    RT.vol = G.target2D(Math.max(2, Math.round(w * vs)), Math.max(2, Math.round(h * vs)));
    RT.comb = G.target2D(w, h);
    RT.bloom = []; let a = w, b = h; for (let i = 0; i < 7; i++) { a = Math.max(2, a >> 1); b = Math.max(2, b >> 1); RT.bloom.push(G.target2D(a, b)); }
  }

  const frameOf = (a, b, roll) => {
    const { sub, len } = World, d = sub(b, a), L = len(d), x = d.map(v => v / L), r = Math.abs(x[1]) > .9 ? [1, 0, 0] : [0, 1, 0];
    const cr = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
    let z = cr(x, r); const zl = len(z); z = z.map(v => v / zl); const y = cr(z, x), c = Math.cos(roll), s = Math.sin(roll);
    const Y = y.map((v, i) => v * c + z[i] * s), Z = z.map((v, i) => v * c - y[i] * s);
    return [...x, ...Y, ...Z];
  };

  function render(f) {
    const { cam, time } = f, W = World;
    gl.bindTexture(gl.TEXTURE_2D, W.tex.tex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 16, 16, gl.RGBA, gl.FLOAT, W.upload());
    const all = [...W.logs, ...W.pile], A = new Float32Array(NL * 4), B = new Float32Array(NL * 4), S = new Float32Array(52);
    all.forEach((l, i) => { A.set([...l.a, l.r], i * 4); B.set([...l.b, 0], i * 4); });
    W.stones.forEach((s, i) => S.set([...s.p, s.r * .86], i * 4));
    const U = { uVP: cam.vp, uCam: cam.pos, tA: mat.A, tN: mat.B, uNoise: noise, uEmis: Sim.tex.emis, uLights: Sim.tex.l0, uState: W.tex, uVO: Sim.O, uVL: Sim.L, uTime: time, uFireK: f.fireK, uGust: f.gust,
      uMoonDir: f.moonDir, uMoon: f.moon, uAmb: f.amb, uBedL: [f.bedC[0], f.bedC[1], f.bedC[2], Math.pow(W.sm(0, .85, W.bed), .7)], uMatchL: f.match, uA: A, uB: B, uCount: Math.min(NL, all.length), uAll: W.logs.length, uSt: S };
    gl.bindFramebuffer(gl.FRAMEBUFFER, RT.ms.fbo); gl.viewport(0, 0, vw, vh);
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND); gl.enable(gl.CULL_FACE); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const T = G.set, use = p => { G.use(p); T(p, U); };
    use(P.log);
    const one = (l, row, self, roll, sc, seed) => {
      const m = M.logs[l.kind], L = W.len(W.sub(l.b, l.a));
      T(P.log, { uR: frameOf(l.a, l.b, roll), uT: W.mixv(l.a, l.b, .5), uS: [L / m.L, sc, sc], uRow: row, uLen: m.L, uSelf: self, uSeed: seed }); G.draw(m);
    };
    W.logs.forEach((l, i) => one(l, i, i, l.roll, 1, l.id * 7));
    W.pile.forEach((l, i) => l.gone || one(l, 15, W.logs.length + i, l.roll, 1, l.id * 7));
    for (const t of M.twigs) one({ kind: 6, a: t.p.map((v, i) => v - t.d[i] * t.L / 2), b: t.p.map((v, i) => v + t.d[i] * t.L / 2) }, 15, 99, t.roll, t.s, t.roll);
    use(P.stone); T(P.stone, { uSmall: 0 }); M.stones.forEach(m => G.draw(m, m.n)); T(P.stone, { uSmall: 1 }); G.draw(M.peb, M.peb.n);
    use(P.coal); T(P.coal, { uMass: W.bedMass }); M.coal.forEach(m => G.draw(m, m.n));
    use(P.ground); T(P.ground, { uAsh: [W.ash, 0], uWet: W.wet }); G.draw(M.ground);
    gl.disable(gl.CULL_FACE);
    use(P.leaf); G.draw(M.leaf, M.leaf.n);
    if (f.matchR) { use(P.match); T(P.match, { uR: f.matchR, uT: f.match.slice(0, 3) }); G.draw(M.match); }
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false);
    if (f.matchR && f.match[3] > 0) { G.use(P.mflame); T(P.mflame, { ...U, uT: f.match.slice(0, 3), uRight: cam.right, uI: Math.min(1, f.match[3] * 45) }); gl.bindVertexArray(M.match.vao); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
    if (f.sparkN) {
      G.use(P.spark); T(P.spark, { uVP: cam.vp, uPx: [1 / vw * 2, 1 / vh * 2] }); gl.bindVertexArray(M.spark.vao); gl.bindBuffer(gl.ARRAY_BUFFER, M.spark.a); gl.bufferSubData(gl.ARRAY_BUFFER, 0, f.sparks, 0, f.sparkN * 8);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, f.sparkN);
    }
    gl.disable(gl.BLEND); gl.depthMask(true); gl.disable(gl.DEPTH_TEST);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, RT.ms.fbo); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, RT.scene.fbo);
    gl.blitFramebuffer(0, 0, vw, vh, 0, 0, vw, vh, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, RT.scene.fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, null, 0);
    G.full(P.volume, RT.vol, { uScal: Sim.tex.s0, uNoise: noise, uEmis: Sim.tex.emis, uDepth: RT.depth, uLights: Sim.tex.l0, uIVP: cam.ivp, uCam: cam.pos, uO: Sim.O, uL: Sim.L, uTime: time, uFireK: f.fireK, uSteps: f.steps, uBedL: U.uBedL, uMoon: f.moon });
    G.full(P.comb, RT.comb, { uScene: RT.scene, uVol: RT.vol, uDepth: RT.depth, uNoise: noise, uTime: time, uHaze: f.haze, uAsp: vw / vh, uHazeC: f.hazeC, uVPx: [1 / RT.vol.w, 1 / RT.vol.h] });
    gl.bindFramebuffer(gl.FRAMEBUFFER, RT.scene.fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, RT.depth.tex, 0);
    let src = RT.comb;
    RT.bloom.forEach((b, i) => { G.full(P.down, b, { uT: src, uPx: [1 / src.w, 1 / src.h], uFirst: i ? 0 : 1 }); src = b; });
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    for (let i = RT.bloom.length - 1; i > 0; i--) G.full(P.up, RT.bloom[i - 1], { uT: RT.bloom[i], uPx: [1 / RT.bloom[i].w, 1 / RT.bloom[i].h], uW: 1.0 });
    gl.disable(gl.BLEND);
    gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);
    G.full(P.post, null, { uT: RT.comb, uBloom: RT.bloom[0], uExp: f.exposure, uTime: time, uAsp: vw / vh, uFade: f.fade });
  }
  // 사진 재질이 늦게 도착하면 그 자리에서 바꿔 끼운다
  function swap(m) { gl.deleteTexture(mat.A.tex); gl.deleteTexture(mat.B.tex); mat = m; }

  return { init, swap, resize, render, NL, P, RT, M };
})();
