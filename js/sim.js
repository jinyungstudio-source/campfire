// 3D 연소 유체 시뮬레이션 (속도·압력·연료·온도·연기)
const FLAME_GLSL = `
// s = (온도, 연료, 연기, 김)
vec3 flameEmit(vec4 s){
  // 산소와 만나는 겉면이 가장 밝고, 연료가 짙은 속은 덜 빛난다
  float body=smoothstep(.05,.24,s.y)*(1.-.62*smoothstep(.26,.70,s.y));
  float T=clamp(s.x,0.,1.3);
  // 그을음 복사: 식을수록 붉고 어둡게, 뜨거울수록 노랗고 밝게
  vec3 c=mix(vec3(1.,.11,.008),vec3(1.,.29,.034),smoothstep(.15,.6,T));
  c=mix(c,vec3(1.,.41,.078),smoothstep(.55,1.05,T));
  float I=body*(.05+1.9*T*T*T);
  return c*I;
}`;

const Sim = (() => {
  const G = GLX;
  let gl, n, L = [1.12, 0, 1.12], O, h, tex = {}, P = {}, noise, frame = 0;
  const MAXL = 14;

  const DOM = `uniform vec3 uO,uL;uniform float uDt,uTime,uH;uniform sampler3D uNoise;\n`;

  function build() {
    P.solid = G.kernel(DOM + `
      uniform vec4 uA[${MAXL}],uB[${MAXL}];uniform int uCount;uniform sampler2D uState;uniform vec4 uBed;uniform vec4 uMatch;uniform float uAir;
      vec4 kernel(ivec3 c,vec3 uvw){
        vec3 p=uO+uvw*uL;float sd=p.y,src=0.,temp=0.,smk=0.;
        vec3 q=p*vec3(3.1,2.2,3.1);
        float n1=texture(uNoise,q*.42+vec3(0.,-uTime*.10,uTime*.05)).r;
        float n2=texture(uNoise,q*1.1+vec3(uTime*.13,-uTime*.32,0.)).g;
        float patchy=smoothstep(.43,.63,n1*.55+n2*.45);
        for(int i=0;i<uCount;i++){
          vec3 a=uA[i].xyz,ba=uB[i].xyz-a;
          float t=clamp(dot(p-a,ba)/dot(ba,ba),0.,1.);
          vec4 st=texture(uState,vec2(t*(15./16.)+.5/16.,(float(i)+.5)/16.));
          float r=uA[i].w*st.a;
          vec3 dv=p-a-ba*t;float d=length(dv)-r;
          sd=min(sd,d);
          float shell=smoothstep(uH*2.4,uH*.8,d)*step(-uH*.6,d);
          // 불꽃은 주로 장작의 옆과 위에서 피어오른다
          float up=.55+.45*dv.y/max(length(dv),1e-4);
          float f=st.r*shell*mix(.10,1.,patchy)*up;
          src=max(src,f);
          smk=max(smk,shell*(st.g*(1.-st.r)*.05+uB[i].w));
        }
        float rr=length(p.xz-uBed.xy);
        float bed=uBed.w*smoothstep(.27,.05,rr)*smoothstep(uH*4.,0.,p.y)*smoothstep(.44,.66,n2*.55+n1*.45);
        src=max(src,bed);
        float md=length(p-uMatch.xyz);
        src=max(src,uMatch.w*smoothstep(uH*2.4,uH*.6,md));
        return vec4(sd,src*uAir,smk,0.);
      }`, 'solid');

    P.curl = G.kernel(`uniform sampler3D uVel;
      vec3 v(ivec3 c){return texelFetch(uVel,clamp(c,ivec3(0),ivec3(uN)-1),0).xyz;}
      vec4 kernel(ivec3 c,vec3 uvw){
        vec3 x=v(c+ivec3(1,0,0))-v(c-ivec3(1,0,0)),y=v(c+ivec3(0,1,0))-v(c-ivec3(0,1,0)),z=v(c+ivec3(0,0,1))-v(c-ivec3(0,0,1));
        vec3 w=.5*vec3(y.z-z.y,z.x-x.z,x.y-y.x);
        return vec4(w,length(w));
      }`, 'curl');

    P.advV = G.kernel(DOM + `uniform sampler3D uVel,uScal,uSolid,uCurl;uniform vec3 uWind;uniform float uConf;
      float m(ivec3 c){return texelFetch(uCurl,clamp(c,ivec3(0),ivec3(uN)-1),0).w;}
      vec4 kernel(ivec3 c,vec3 uvw){
        vec4 so=texelFetch(uSolid,c,0);
        vec3 v0=texelFetch(uVel,c,0).xyz;
        vec3 v=texture(uVel,uvw-uDt*v0/uL).xyz;
        vec4 s=texelFetch(uScal,c,0);
        vec3 p=uO+uvw*uL;
        // 부력
        v.y+=uDt*(15.*s.x+1.0*min(s.w,1.)-.05*s.z);
        // 소용돌이 보존
        vec3 g=vec3(m(c+ivec3(1,0,0))-m(c-ivec3(1,0,0)),m(c+ivec3(0,1,0))-m(c-ivec3(0,1,0)),m(c+ivec3(0,0,1))-m(c-ivec3(0,0,1)));
        vec3 w=texelFetch(uCurl,c,0).xyz;
        v+=uDt*uConf*cross(g/(length(g)+1e-3),w);
        // 난류
        vec3 t1=texture(uNoise,p*vec3(1.5,1.0,1.5)-vec3(0.,uTime*.55,uTime*.05)).rgb-.5;
        vec3 t2=texture(uNoise,p*vec3(4.2,2.8,4.2)-vec3(uTime*.06,uTime*1.5,0.)).gbr-.5;
        v+=uDt*(t1*22.+t2*26.)*smoothstep(.02,.5,s.x+.15*s.w);
        // 바람과 바깥 공기 저항
        v+=uDt*uWind*(1.+2.*t1.x);
        v*=1.-uDt*mix(1.6,.25,smoothstep(0.,.3,s.x));
        v.y=(c.y==0)?max(v.y,0.):v.y;
        if(so.x<0.)v=vec3(0.);
        return vec4(clamp(v,-7.,7.),0.);
      }`, 'advV');

    P.div = G.kernel(DOM + `uniform sampler3D uVel,uScal,uSolid;
      vec3 v(ivec3 c){if(c.y<0)return vec3(0.);return texelFetch(uVel,clamp(c,ivec3(0),ivec3(uN)-1),0).xyz;}
      vec4 kernel(ivec3 c,vec3 uvw){
        float d=.5*(v(c+ivec3(1,0,0)).x-v(c-ivec3(1,0,0)).x+v(c+ivec3(0,1,0)).y-v(c-ivec3(0,1,0)).y+v(c+ivec3(0,0,1)).z-v(c-ivec3(0,0,1)).z)/uH;
        // 연소하며 부푸는 기체
        d-=texelFetch(uSolid,c,0).y*5.;
        return vec4(d,0.,0.,0.);
      }`, 'div');

    P.jac = G.kernel(`uniform sampler3D uP,uDiv;uniform float uH;
      float q(ivec3 c){if(c.y<0)c.y=0;if(any(lessThan(c,ivec3(0)))||any(greaterThanEqual(c,ivec3(uN))))return 0.;return texelFetch(uP,c,0).x;}
      vec4 kernel(ivec3 c,vec3 uvw){
        float s=q(c+ivec3(1,0,0))+q(c-ivec3(1,0,0))+q(c+ivec3(0,1,0))+q(c-ivec3(0,1,0))+q(c+ivec3(0,0,1))+q(c-ivec3(0,0,1));
        return vec4((s-uH*uH*texelFetch(uDiv,c,0).x)/6.,0.,0.,0.);
      }`, 'jacobi');

    P.proj = G.kernel(`uniform sampler3D uP,uVel,uSolid;uniform float uH;
      float q(ivec3 c){if(c.y<0)c.y=0;if(any(lessThan(c,ivec3(0)))||any(greaterThanEqual(c,ivec3(uN))))return 0.;return texelFetch(uP,c,0).x;}
      vec4 kernel(ivec3 c,vec3 uvw){
        vec3 v=texelFetch(uVel,c,0).xyz;
        v-=.5*vec3(q(c+ivec3(1,0,0))-q(c-ivec3(1,0,0)),q(c+ivec3(0,1,0))-q(c-ivec3(0,1,0)),q(c+ivec3(0,0,1))-q(c-ivec3(0,0,1)))/uH;
        if(texelFetch(uSolid,c,0).x<0.)v=vec3(0.);
        return vec4(v,0.);
      }`, 'project');

    P.advS = G.kernel(DOM + `uniform sampler3D uVel,uScal,uSolid;uniform float uBurn,uSteam;
      vec4 kernel(ivec3 c,vec3 uvw){
        vec3 v=texture(uVel,uvw).xyz;
        v=texture(uVel,uvw-.5*uDt*v/uL).xyz;
        vec3 b=uvw-uDt*v/uL;
        vec4 s=texture(uScal,b);
        // 얇은 불꽃 막이 번지지 않도록 되돌려 보정
        vec3 f=b+uDt*texture(uVel,b).xyz/uL;
        vec4 e=.45*(texelFetch(uScal,c,0)-texture(uScal,f));
        vec3 k=b*uN-.5;ivec3 i=ivec3(floor(k));vec4 lo=vec4(1e3),hi=vec4(-1e3);
        for(int j=0;j<8;j++){vec4 t=texelFetch(uScal,clamp(i+ivec3(j&1,(j>>1)&1,j>>2),ivec3(0),ivec3(uN)-1),0);lo=min(lo,t);hi=max(hi,t);}
        s=clamp(s+e,lo,hi);
        if(any(lessThan(b,vec3(0.)))||any(greaterThan(b,vec3(1.))))s=vec4(0.);
        vec4 so=texelFetch(uSolid,c,0);
        vec3 p=uO+uvw*uL;
        // 연료 소모: 직선으로 줄어 불꽃 끝이 또렷하게 끊긴다
        float vary=texture(uNoise,p*2.6-vec3(0.,uTime*.8,0.)).b;
        float burn=uDt*uBurn*(.55+.9*vary);
        float used=min(s.y,burn*(.35+.65*s.y));
        s.y-=used;
        s.x+=used*2.1;
        s.z+=used*.05;
        s.x-=uDt*(3.4*s.x*s.x*s.x*s.x+1.15*s.x);
        s.y=max(s.y,so.y);
        s.x=max(s.x,so.y*.62);
        s.z=max(s.z*(1.-uDt*.35),0.)+so.z*uDt*6.;
        s.w=s.w*(1.-uDt*.75)+uSteam*uDt*smoothstep(uH*5.,0.,so.x)*step(0.,so.x)*smoothstep(.4,.05,length(p.xz))*9.;
        // 상자 경계에서 사라지게
        vec3 ed=min(uvw,1.-uvw)*uN;ed.y=(1.-uvw.y)*uN.y*.25;
        s*=smoothstep(0.,6.,min(ed.x,min(ed.y,ed.z)));
        if(so.x<-uH*.5)s=vec4(0.);
        return clamp(s,0.,4.);
      }`, 'advS');

    P.emis = G.kernel(`uniform sampler3D uScal;uniform vec3 uF;${FLAME_GLSL}
      vec4 kernel(ivec3 c,vec3 uvw){
        vec3 q=.5/uN;vec4 a=vec4(0.);
        for(int j=0;j<8;j++){vec3 o=vec3(j&1,(j>>1)&1,j>>2)*2.-1.;vec4 s=texture(uScal,uvw+o*q);a+=vec4(flameEmit(s),s.z);}
        return a/8.;
      }`, 'emis');

    // 불꽃 부피를 세 덩이의 면광원으로 요약한다
    P.lights = G.program(null, `uniform sampler3D uEmis;uniform vec3 uO,uL,uM;uniform sampler2D uPrev;uniform float uMix;out vec4 o;
      void main(){
        ivec2 px=ivec2(gl_FragCoord.xy);ivec3 M=ivec3(uM);
        int y0=px.x==0?0:px.x==1?M.y/7:M.y*2/7,y1=px.x==0?M.y/7:px.x==1?M.y*2/7:M.y*3/4;
        vec3 c=vec3(0.);vec3 e=vec3(0.);float w=1e-4;
        for(int z=0;z<M.z;z++)for(int y=y0;y<y1;y++)for(int x=0;x<M.x;x++){
          vec3 k=texelFetch(uEmis,ivec3(x,y,z),1).rgb;float l=k.r;
          e+=k;w+=l;c+=l*(vec3(x,y,z)+.5)/uM;}
        vec3 pos=uO+uL*(c/w);
        if(w<.01)pos=vec3(0.,uL.y*(float(y0+y1)*.5/uM.y),0.);
        float dv=uL.x*uL.y*uL.z/(uM.x*uM.y*uM.z);
        vec4 r=px.y==0?vec4(pos,1.):vec4(e*dv,1.);
        o=mix(texelFetch(uPrev,px,0),r,uMix);
      }`, 'lights');
  }

  function alloc(size) {
    n = size;
    L[1] = L[0] * n[1] / n[0]; O = [-L[0] / 2, 0, -L[2] / 2]; h = L[0] / n[0];
    for (const k in tex) { gl.deleteTexture(tex[k].tex); (tex[k].fbos || [tex[k].fbo]).forEach(f => gl.deleteFramebuffer(f)); }
    const F = gl.RGBA16F, q = n.map(v => v / 4);
    tex = { v0: G.vol(n, F), v1: G.vol(n, F), s0: G.vol(n, F), s1: G.vol(n, F), p0: G.vol(n, gl.R16F), p1: G.vol(n, gl.R16F),
      div: G.vol(n, gl.R16F), solid: G.vol(n, F), curl: G.vol(n, F), emis: G.vol(q, F, 5),
      l0: G.target2D(3, 2, F, gl.RGBA, gl.HALF_FLOAT, { filter: gl.NEAREST }), l1: G.target2D(3, 2, F, gl.RGBA, gl.HALF_FLOAT, { filter: gl.NEAREST }) };
    frame = 0;
  }
  const swap = (a, b) => { const t = tex[a]; tex[a] = tex[b]; tex[b] = t; };

  function init(size, noiseTex) { gl = G.gl; noise = noiseTex; build(); alloc(size); }

  // e: {A,B,count,state,bed,match,air,wind,burn,steam,iters}
  function step(dt, time, e) {
    const D = { uO: O, uL: L, uH: h, uDt: dt, uTime: time, uNoise: noise };
    gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
    if (frame++ % 2 === 0) G.run3D(P.solid, tex.solid, { ...D, uA: e.A, uB: e.B, uCount: e.count, uState: e.state, uBed: e.bed, uMatch: e.match, uAir: e.air });
    G.run3D(P.curl, tex.curl, { uVel: tex.v0 });
    G.run3D(P.advV, tex.v1, { ...D, uVel: tex.v0, uScal: tex.s0, uSolid: tex.solid, uCurl: tex.curl, uWind: e.wind, uConf: 7 });
    swap('v0', 'v1');
    G.run3D(P.div, tex.div, { ...D, uVel: tex.v0, uScal: tex.s0, uSolid: tex.solid });
    for (let i = 0; i < e.iters; i++) { G.run3D(P.jac, tex.p1, { uP: tex.p0, uDiv: tex.div, uH: h }); swap('p0', 'p1'); }
    G.run3D(P.proj, tex.v1, { uP: tex.p0, uVel: tex.v0, uSolid: tex.solid, uH: h });
    swap('v0', 'v1');
    G.run3D(P.advS, tex.s1, { ...D, uVel: tex.v0, uScal: tex.s0, uSolid: tex.solid, uBurn: e.burn, uSteam: e.steam });
    swap('s0', 's1');
  }
  function light(mix) {
    G.run3D(P.emis, tex.emis, { uScal: tex.s0, uF: n });
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_3D, tex.emis.tex); gl.generateMipmap(gl.TEXTURE_3D);
    G.full(P.lights, tex.l1, { uEmis: tex.emis, uO: O, uL: L, uM: n.map(v => v / 8), uPrev: tex.l0, uMix: mix });
    swap('l0', 'l1');
  }
  return { init, alloc, step, light, MAXL, get tex() { return tex; }, get O() { return O; }, get L() { return L; }, get n() { return n; }, get h() { return h; } };
})();
