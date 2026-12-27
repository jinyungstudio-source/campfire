// 실제로 촬영한 재질(Poly Haven, CC0)을 불러와 한 장으로 묶는다. 못 불러오면 계산으로 그린 재질을 쓴다
const Materials = (() => {
  const G = GLX;
  const NOISE = `
  uvec3 pcg(uvec3 v){v=v*1664525u+1013904223u;v.x+=v.y*v.z;v.y+=v.z*v.x;v.z+=v.x*v.y;v^=v>>16u;v.x+=v.y*v.z;v.y+=v.z*v.x;v.z+=v.x*v.y;return v;}
  vec3 h3(ivec2 p,ivec2 per,int s){p=((p%per)+per)%per;return vec3(pcg(uvec3(p,s)))*(1./4294967295.);}
  float gn(vec2 p,ivec2 per,int s){ivec2 i=ivec2(floor(p));vec2 f=fract(p),u=f*f*f*(f*(f*6.-15.)+10.);
    vec2 a=h3(i,per,s).xy*2.-1.,b=h3(i+ivec2(1,0),per,s).xy*2.-1.,c=h3(i+ivec2(0,1),per,s).xy*2.-1.,d=h3(i+1,per,s).xy*2.-1.;
    return mix(mix(dot(a,f),dot(b,f-vec2(1,0)),u.x),mix(dot(c,f-vec2(0,1)),dot(d,f-1.),u.x),u.y);}
  float fbm(vec2 uv,ivec2 per,int oct,int s){float a=.5,r=0.;for(int i=0;i<oct;i++){r+=a*gn(uv*vec2(per),per,s+i);per*=2;a*=.5;}return r;}
  vec4 voro(vec2 uv,ivec2 per,int s,float j){vec2 p=uv*vec2(per);ivec2 i=ivec2(floor(p));vec2 f=fract(p);float a=9.,b=9.,id=0.;
    for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec3 h=h3(i+ivec2(x,y),per,s);vec2 d=vec2(x,y)+.5+(h.xy-.5)*j-f;float l=length(d);if(l<a){b=a;a=l;id=h.z;}else if(l<b)b=l;}
    return vec4(a,b,b-a,id);}
  vec4 boxv(vec2 uv,ivec2 per,int s,float j){vec2 p=uv*vec2(per);ivec2 i=ivec2(floor(p));vec2 f=fract(p);float a=9.,b=9.,id=0.;
    for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec3 h=h3(i+ivec2(x,y),per,s);vec2 d=abs(vec2(x,y)+.5+(h.xy-.5)*j-f);float l=max(d.x,d.y)+.18*(d.x+d.y);if(l<a){b=a;a=l;id=h.z;}else if(l<b)b=l;}
    return vec4(a,b,b-a,id);}`;

  const BAKE = NOISE + `
  in vec2 vUv;uniform int uLayer;out vec4 o;
  void main(){
    vec2 u=vUv;vec3 c;float h;
    if(uLayer==0||uLayer==5){ // 참나무 껍질: 세로로 깊게 갈라진 골
      vec2 w=vec2(fbm(u,ivec2(6,4),5,1)*.085,fbm(u,ivec2(6,6),4,9)*.05);
      // 세로 골 두 겹이 서로 얽히며 길쭉한 능선을 남긴다
      float r1=abs(gn((u+w)*vec2(13,3),ivec2(13,3),20)),r2=abs(gn((u+w*1.4)*vec2(19,5),ivec2(19,5),27)),r3=abs(gn((u+w*2.)*vec2(34,11),ivec2(34,11),29));
      vec4 v=voro(u+w*1.3,ivec2(15,9),21,1.),v2=voro(u+w*2.,ivec2(34,20),31,1.);
      float pl=smoothstep(.0,.20,r1)*(.45+.55*smoothstep(.0,.16,r2))*(.8+.2*smoothstep(.0,.10,v.z)),pl2=smoothstep(.0,.14,r3)*(.6+.4*smoothstep(.0,.2,v2.z));
      float fine=fbm(u+w*.4,ivec2(26,9),5,40),grit=fbm(u,ivec2(90,70),4,50);
      float fib=fbm(u+w,ivec2(60,6),4,60);
      h=pl*(.50+.26*pl2+.14*v.w)+fine*.36+grit*.17+fib*.20;
      h=clamp(h*.95+.04,0.,1.);
      vec3 deep=vec3(.040,.026,.018),mid=vec3(.120,.085,.060),top=vec3(.215,.175,.138);
      c=mix(deep,mid,smoothstep(.08,.45,h));c=mix(c,top,smoothstep(.45,.95,h+grit*.5));
      c*=.86+.16*v2.w+.12*v.w+.9*fine+.5*grit;
      float li=smoothstep(.12,.26,fbm(u,ivec2(7,7),5,70))*smoothstep(.5,.75,h);
      c=mix(c,vec3(.23,.245,.19),li*.45);
    }else if(uLayer==1){ // 쪼갠 나무결
      vec2 w=vec2(fbm(u,ivec2(3,2),3,101)*.10,0.);
      float g1=fbm(u+w,ivec2(22,1),5,110),g2=fbm(u+w,ivec2(120,3),4,120),g3=fbm(u+w,ivec2(300,12),3,130);
      float step1=voro(u+w,ivec2(14,1),140,.9).w;
      h=.5+g1*.55+g2*.3+g3*.18+(step1-.5)*.12;
      float crack=smoothstep(.028,.0,abs(gn((u+w)*vec2(9,2),ivec2(9,2),150)))*smoothstep(.0,.3,gn(u*vec2(4,3),ivec2(4,3),151));
      h-=crack*.45;h=clamp(h,0.,1.);
      c=mix(vec3(.30,.185,.095),vec3(.56,.40,.235),smoothstep(-.22,.25,g1+g2*.5));
      c=mix(c,vec3(.25,.135,.065),smoothstep(.08,.3,g2)*.5);
      c*=.9+g3*.8;c*=1.-crack*.75;
      c=mix(c,vec3(.33,.30,.26),smoothstep(-.1,.25,fbm(u,ivec2(3,3),4,160))*.35);
    }else if(uLayer==2){ // 숯: 거북등처럼 갈라진 표면
      // 결을 가로지르고 따라가며 네모지게 갈라지는 숯 특유의 금
      vec2 w=vec2(fbm(u,ivec2(7,5),6,201),fbm(u,ivec2(6,6),6,211))*vec2(.05,.06);
      vec4 v=boxv(u+w,ivec2(11,8),220,.80),v2=boxv(u+w*1.5,ivec2(27,17),230,.85);
      float wd=.05+.22*smoothstep(-.2,.25,fbm(u,ivec2(4,4),3,205));float b=smoothstep(.0,wd,v.z),b2=smoothstep(.0,.25,v2.z);
      float fib=fbm(u+w,ivec2(70,10),4,240),grit=fbm(u,ivec2(80,80),4,250);
      h=b*(.48+.30*b2+.22*v.w)+fib*.26+grit*.14;h=clamp(h,0.,1.);
      c=vec3(.019,.018,.018)*(0.55+.9*h+grit);
    }else if(uLayer==3){ // 화강암
      float a=fbm(u,ivec2(4,4),7,301),b=fbm(u,ivec2(40,40),4,320);
      vec4 v=voro(u+a*.05,ivec2(90,90),330,1.);
      float cr=smoothstep(.02,.0,abs(gn((u+a*.07)*vec2(5),ivec2(5),340)))*.35;
      h=clamp(.5+a*.9+b*.32-cr,0.,1.);
      c=mix(vec3(.12,.115,.108),vec3(.30,.285,.265),smoothstep(-.25,.3,a+b*.5));
      c=mix(c,vec3(.045),smoothstep(.75,.95,v.w)*.6);c=mix(c,vec3(.46,.44,.41),smoothstep(.12,.0,v.w)*.6);
      c=mix(c,vec3(.15,.12,.085),smoothstep(.05,.3,fbm(u,ivec2(6,6),4,350))*.6);
    }else{ // 다져진 흙과 부스러기
      float a=fbm(u,ivec2(5,5),7,401),b=fbm(u,ivec2(60,60),4,420);
      vec4 v=voro(u+a*.02,ivec2(46,46),430,1.),v2=voro(u,ivec2(120,120),440,1.);
      float peb=smoothstep(.42,.1,v.x)*step(.70,v.w),crumb=smoothstep(.45,.1,v2.x)*step(.45,v2.w);
      h=clamp(.34+a*.55+b*.25+peb*.42+crumb*.14,0.,1.);
      c=mix(vec3(.050,.034,.022),vec3(.135,.098,.066),smoothstep(-.3,.35,a+b*.6));
      c=mix(c,vec3(.17,.155,.135)*(.6+v.w*.6),peb*.8);c*=.8+.5*v2.w*crumb;
    }
    o=vec4(sqrt(max(c,0.)),h);
  }`;
  const NRM = `in vec2 vUv;uniform sampler2DArray uSrc;uniform int uLayer;uniform float uStr;out vec4 o;
  float H(ivec2 p){int s=textureSize(uSrc,0).x;return texelFetch(uSrc,ivec3((p+s)%s,uLayer),0).a;}
  void main(){ivec2 p=ivec2(gl_FragCoord.xy);
    float dx=(H(p+ivec2(1,0))-H(p-ivec2(1,0)))*.35+(H(p+ivec2(2,0))-H(p-ivec2(2,0)))*.2,dy=(H(p+ivec2(0,1))-H(p-ivec2(0,1)))*.35+(H(p+ivec2(0,2))-H(p-ivec2(0,2)))*.2;
    vec2 n=-vec2(dx,dy)*uStr*float(textureSize(uSrc,0).x)/1024.;n/=max(1.,length(n)/1.6);
    float h=H(p),av=textureLod(uSrc,vec3(vUv,uLayer),4.5).a,av2=textureLod(uSrc,vec3(vUv,uLayer),2.5).a;
    float ao=clamp(1.+(h-av)*1.5+(h-av2)*1.2,.12,1.);
    o=vec4(n/3.2+.5,1.-h,ao);}`;

  // 층 번호: 0 졸참나무 껍질, 1 쪼갠 나무, 2 숯, 3 돌, 4 흙, 5 버드나무 껍질, 6 낙엽, 7 불탄 땅
  const PHOTO = { 0: 'bark1', 1: 'wood', 3: 'rock', 4: 'dirt', 5: 'bark2', 6: 'leaves', 7: 'burnt' };
  // 사진 한 장에 색, 요철 방향, 높이가 왼쪽부터 나란히 들어 있다
  const MIX = `in vec2 vUv;uniform sampler2D uD;uniform int uLayer;out vec4 o;
  void main(){vec3 c=pow(texture(uD,vec2(vUv.x/3.,vUv.y)).rgb,vec3(2.2));float h=texture(uD,vec2((vUv.x+2.)/3.,vUv.y)).r,l=dot(c,vec3(.3,.59,.11));
    if(uLayer==0){c=mix(vec3(l),c,.45)*vec3(1.02,.92,.80)*1.05;h=h*.6+sqrt(l)*.7;}      // 이끼 색을 눌러 마른 장작으로
    if(uLayer==1){float k=pow(l*2.4,1.25);c=mix(vec3(.13,.062,.028),vec3(.66,.44,.245),clamp(k,0.,1.3));h=h*.35+sqrt(l)*1.05;} // 갓 쪼갠 속살 색
    if(uLayer==3)c=mix(vec3(l),c,.55)*.72;
    if(uLayer==4)c=mix(vec3(l),c,.45)*vec3(.62,.53,.45);
    if(uLayer==5){c=mix(vec3(l),c,.8)*vec3(1.55,1.45,1.35);}
    if(uLayer==6)c=mix(vec3(l),c,.62)*vec3(.62,.60,.58);
    if(uLayer==7)c=mix(vec3(l),c,.6)*.55;
    o=vec4(sqrt(max(c,0.)),clamp(h,0.,1.));}`;
  const NOR = `in vec2 vUv;uniform sampler2D uN;uniform sampler2DArray uSrc;uniform int uLayer;out vec4 o;
  void main(){vec3 n=texture(uN,vec2((vUv.x+1.)/3.,vUv.y)).xyz*2.-1.;vec2 s=n.xy/max(n.z,.25);float h=textureLod(uSrc,vec3(vUv,uLayer),0.).a,a=textureLod(uSrc,vec3(vUv,uLayer),4.5).a,b=textureLod(uSrc,vec3(vUv,uLayer),2.5).a;
    o=vec4(s/3.2+.5,1.-h,clamp(1.+(h-a)*1.7+(h-b)*1.3,.15,1.));}`;
  async function photos(onStep) {
    const gl = G.gl, out = {}; let done = 0; const names = Object.entries(PHOTO), all = names.length;
    const img = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
    await Promise.all(names.map(async ([k, n]) => {
      try {
        const i = await img(`tex/${n}.jpg`); onStep && onStep(++done / all);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
        const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, i); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); out[k] = { tex, target: gl.TEXTURE_2D };
      } catch (e) { delete out[k]; }
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    }));
    return out;
  }

  function bake(size, ph = {}) {
    const gl = G.gl, N = 8, lv = 1 + Math.log2(size);
    const an = gl.getExtension('EXT_texture_filter_anisotropic');
    const arr = () => {
      const tex = gl.createTexture(), T = gl.TEXTURE_2D_ARRAY;
      gl.bindTexture(T, tex); gl.texStorage3D(T, lv, gl.RGBA8, size, size, N);
      gl.texParameteri(T, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(T, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      if (an) gl.texParameterf(T, an.TEXTURE_MAX_ANISOTROPY_EXT, 8);
      return { tex, target: T };
    };
    const A = arr(), B = arr(), pa = G.program(null, BAKE, 'bake'), pn = G.program(null, NRM, 'normal'), fbo = gl.createFramebuffer();
    const go = (p, dst, vals) => {
      for (let i = 0; i < N; i++) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, dst.tex, 0, i);
        G.full(p(i), { fbo, w: size, h: size }, { ...vals(i), uLayer: i });
      }
      gl.bindTexture(dst.target, dst.tex); gl.generateMipmap(dst.target);
    };
    gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
    const pd = G.program(null, MIX, 'photo'), pq = G.program(null, NOR, 'photoN');
    go(i => ph[i] ? pd : pa, A, i => ph[i] ? { uD: ph[i] } : {});
    go(i => ph[i] ? pq : pn, B, i => ph[i] ? { uN: ph[i], uSrc: A } : { uSrc: A, uStr: [15, 9, 13, 9, 12, 15, 12, 12][i] });
    for (const k in ph) gl.deleteTexture(ph[k].tex);
    gl.deleteFramebuffer(fbo);
    return { A, B };
  }

  function noise3D(s = 64) {
    const gl = G.gl, d = new Uint8Array(s * s * s * 4);
    let x = 123456789;
    for (let i = 0; i < d.length; i++) { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; d[i] = x & 255; }
    // 한 번 부드럽게 다듬어 격자 자국을 없앤다
    const e = new Uint8Array(d.length), at = (X, Y, Z, k) => d[(((Z + s) % s * s + (Y + s) % s) * s + (X + s) % s) * 4 + k];
    for (let z = 0; z < s; z++) for (let y = 0; y < s; y++) for (let X = 0; X < s; X++) for (let k = 0; k < 4; k++) {
      const v = (at(X, y, z, k) * 2 + at(X + 1, y, z, k) + at(X - 1, y, z, k) + at(X, y + 1, z, k) + at(X, y - 1, z, k) + at(X, y, z + 1, k) + at(X, y, z - 1, k)) / 8;
      e[((z * s + y) * s + X) * 4 + k] = Math.max(0, Math.min(255, (v - 127.5) * 2.0 + 127.5));
    }
    const tex = gl.createTexture(), T = gl.TEXTURE_3D;
    gl.bindTexture(T, tex);
    gl.texImage3D(T, 0, gl.RGBA8, s, s, s, 0, gl.RGBA, gl.UNSIGNED_BYTE, e);
    gl.texParameteri(T, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(T, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(T, w, gl.REPEAT);
    return { tex, target: T };
  }
  return { bake, noise3D, photos };
})();
