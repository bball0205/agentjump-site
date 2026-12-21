// 瀏海燈光：和 App 同一套光效，照 src/Notch*.swift 的參數移植（App 改了這裡要跟著改）。
//   卡片變色那一刻散一次光（8 種：光波、光輝、極光、星塵、流光聚光、墨韻、羽毛、發光方塊），散完接上貼著瀏海邊緣的呼吸；
//   作業中的黃光不呼吸，改成兩個光點繞著瀏海轉。紅、紫、綠向外散，黃光往內收（光輝、極光除外），和 App 相同。
// 怎麼畫：
//   光波、光輝、極光、流光聚光、墨韻用 WebGL2（#fxGl）；星塵、羽毛、發光方塊用 2D 畫布（#fx2d）。
//   兩張畫布只在播放的那一兩秒才存在、才跑 requestAnimationFrame；播完就收掉，平常不佔 CPU 與 GPU。
//   邊緣的呼吸和繞行是 CSS／Web Animations 的透明度與位移動畫，由瀏覽器的合成執行緒播放，不經過這裡的程式。
//   「減少動態效果」開著時不散光，只讓邊緣亮一下（和 App 一樣）。
// 介面（app.js 用）：Glow.play(狀態陣列)、Glow.rest(狀態)、Glow.style、Glow.has(效果)、Glow.playing、Glow.span(狀態)、Glow.hide()、Glow.dim()
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const host = $('nfx'), glc = $('fxGl'), c2 = $('fx2d'), restBox = $('nrest'), restEdge = $('nedge');
  if (!host || !glc || !c2 || !restBox || !host.animate) { window.Glow = null; return; }
  const still = matchMedia('(prefers-reduced-motion: reduce)'), small = matchMedia('(max-width:820px)');
  const TAU = Math.PI * 2, clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x), mix = (a, b, t) => a + (b - a) * t;
  const ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  const bell = (x, c, w) => Math.exp(-((x - c) / w) * ((x - c) / w));
  // CAMediaTimingFunction：三次貝茲曲線
  function bez(x1, y1, x2, y2) {
    const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx, cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
    return (x) => {
      if (x <= 0) return 0; if (x >= 1) return 1;
      let t = x;
      for (let i = 0; i < 8; i++) { const f = ((ax * t + bx) * t + cx) * t - x, d = (3 * ax * t + 2 * bx) * t + cx; if (Math.abs(f) < 1e-5 || Math.abs(d) < 1e-6) break; t -= f / d; }
      return ((ay * t + by) * t + cy) * t;
    };
  }
  const EASE_IN = bez(0.42, 0, 1, 1), EASE_OUT = bez(0, 0, 0.58, 1);
  // CAKeyframeAnimation（線性）：values、keyTimes，可以每一段給一條曲線
  const keys = (v, k, e) => (u) => {
    if (u <= k[0]) return v[0];
    for (let i = 1; i < k.length; i++) if (u <= k[i]) { let f = (u - k[i - 1]) / (k[i] - k[i - 1] || 1); if (e && e[i - 1]) f = e[i - 1](f); return v[i - 1] + (v[i] - v[i - 1]) * f; }
    return v[v.length - 1];
  };

  // ---------- 顏色（和 App 的 Phase、NotchFeather.tones、NotchCubes.tones 相同）----------
  const TONE = {
    block: { c: [255, 69, 59], lite: [255, 194, 174], dark: [48, 2, 16] },
    ask: { c: [168, 115, 255], lite: [230, 210, 255], dark: [20, 6, 58] },
    work: { c: [255, 181, 26], lite: [255, 240, 176], dark: [58, 24, 0] },
    done: { c: [51, 204, 107], lite: [180, 255, 208], dark: [2, 36, 31] },
  };
  const WHITE = [255, 255, 255];
  const blend = (a, b, t) => { const k = clamp(t); return a.map((v, i) => Math.round(v + (b[i] - v) * k)); };
  const css = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
  const unit = (c) => c.map((v) => v / 255);

  // ---------- 每種效果播多久（NotchWaveStyle、NotchWave）----------
  const ORDER = ['ripple', 'radiance', 'aurora', 'stardust', 'spotlight', 'ink', 'feather', 'cubes'];
  const GLSTYLE = new Set(['ripple', 'radiance', 'aurora', 'spotlight', 'ink']);
  const LEAD = 0.3, CUBES_IN = 1.45, CUBES_MEET = 1.15, MEET = 0.62;
  const DUR = { ripple: 1.3, radiance: 2.0, aurora: 2.4, stardust: 1.55, spotlight: 2.3, ink: 2.6, feather: 4.2, cubes: 2.8 + LEAD };
  // 作業中的黃光往內收的匯合時刻；光輝和極光不往內收
  const peakOf = (p, st) => (p !== 'work' ? null : { ripple: 0.9, stardust: 1.05, spotlight: DUR.spotlight - MEET, ink: DUR.ink - 0.35, feather: DUR.feather - 0.3, cubes: CUBES_MEET + LEAD }[st] ?? null);
  const spanOf = (p, st) => (st === 'cubes' && p === 'work' ? CUBES_IN + LEAD : DUR[st]);
  const gapOf = (st) => (st === 'ripple' ? 0.7 : DUR[st] * 0.6);

  // ---------- 瀏海在哪裡、光散多遠 ----------
  // 寬螢幕是 App 的預設大小（1 倍，最遠 440 點）；窄螢幕照比例縮小，手機是 0.5 倍
  function measure() {
    const vw = document.documentElement.clientWidth, pw = small.matches ? 216 : 300, ph = 38, cx = vw / 2;
    const size = clamp(vw / 1180, 0.5, 1), reach = 440 * size, fall = reach * (0.1 + 0.55 * reach / 440);
    const x0 = Math.max(0, Math.floor(cx - pw / 2 - reach)), x1 = Math.min(vw, Math.ceil(cx + pw / 2 + reach));
    return { vw, pw, ph, cx, size, reach, fall, r: 18, x0, w: x1 - x0, h: Math.ceil(ph + reach), ox: cx - x0, dpr: Math.min(window.devicePixelRatio || 1, 2) };
  }
  function fit(canvas, S, k) {
    const w = Math.round(S.w * k), h = Math.round(S.h * k);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    canvas.style.left = S.x0 - S.cx + 'px'; canvas.style.width = S.w + 'px'; canvas.style.height = S.h + 'px';
    S.k = k;
  }

  // =====================================================================================
  // WebGL：光波、光輝、極光、流光聚光、墨韻
  // =====================================================================================
  let gl = null, G = null;
  const VS = '#version 300 es\nvoid main(){gl_Position=vec4(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.,0.,1.);}';
  // 座標一律以點為單位、y 往下、原點在畫布左上角；輸出預乘透明度
  const HEAD = `#version 300 es
precision highp float;uniform vec2 uRes;uniform float uScale;out vec4 o;
vec2 pt(){return vec2(gl_FragCoord.x,uRes.y-gl_FragCoord.y)/uScale;}
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float dither(){return (hash(gl_FragCoord.xy)-.5)/255.;}
`;
  // 光波的截面（NotchRipple.profile）：R＝透明度，G＝透明度×反光。算一次存成 1024 的貼圖，播放時只取樣
  const FS_RIPPLE_BAKE = `#version 300 es
precision highp float;out vec4 o;
float soft(float d,float w){float t=d/w;return abs(t)<3.?exp(-t*t):0.;}
void main(){vec2 q=gl_FragCoord.xy/512.-1.;float r=length(q);if(r<=.32||r>=1.){o=vec4(0.);return;}
float a=atan(q.y,q.x),fold=sin(4.*a+.6)*.6+sin(7.*a-.7)*.4,light=.5+.5*cos(5.*a+1.6*fold);
float d=r-(.904+.009*fold),refl=d+.065+.050*fold,crest=soft(d,.006+.003*light),caustic=soft(refl,.008);
float rim=.64*crest+.32*soft(d,.021)+.22*soft(d,.053),inside=.38*caustic+.29*soft(refl,.052)+.21*soft(d+.105,.15);
float haze=d>0.?soft(d,.035):1.;
float alpha=min(1.,(rim*(.58+.42*light)+inside*(.66-.32*fold))*haze),shine=min(1.,(.32+.57*light)*crest+.52*caustic+.12*soft(d,.035));
o=vec4(alpha,alpha*shine,0.,1.);}`;
  // 光波：光紋在正圓裡轉，外層沿著瀏海的寬度拉伸（先轉再拉）
  const FS_RIPPLE = HEAD + `uniform vec2 uCenter,uExt;uniform float uSide,uRot,uAlpha;uniform vec3 uColor;uniform sampler2D uTex;
void main(){vec2 p=pt()-uCenter;vec2 s=vec2(p.x,-p.y)/uExt;float c=cos(uRot),n=sin(uRot);
vec2 u=vec2(c*s.x+n*s.y,-n*s.x+c*s.y),q=vec2(u.x,-u.y)/(uSide*.5);
vec2 t=texture(uTex,q*.5+.5).rg;if(abs(q.x)>=1.||abs(q.y)>=1.)t=vec2(0.);
o=vec4(uColor*(t.r-t.g)+vec3(t.g),t.r)*uAlpha;}`;
  // 一團柔光（NotchGlow.blob 與黃光匯合時的 focus）：中心偏白，往外淡掉
  const FS_BLOB = HEAD + `uniform vec2 uPos,uHalf,uAl;uniform vec3 uColor,uStops;uniform float uAlpha;
void main(){float r=length((pt()-uPos)/uHalf);if(r>=1.){o=vec4(0.);return;}
vec4 a=vec4(mix(uColor,vec3(1.),uStops.x),1.),b=vec4(uColor,uAl.x),c=vec4(uColor,uAl.y),e=vec4(uColor,0.);
vec4 v=r<uStops.y?mix(a,b,r/uStops.y):r<uStops.z?mix(b,c,(r-uStops.y)/(uStops.z-uStops.y)):mix(c,e,(r-uStops.z)/(1.-uStops.z));
float al=v.a*uAlpha;al=al>.004?clamp(al+dither(),0.,1.):0.;o=vec4(v.rgb*al,al);}`;
  // 光輝的光紋（NotchRadiance.corona、flow）：四張 420 的圖，同一套整數雜訊
  const FS_FIELD = `#version 300 es
precision highp float;uniform int uSeed,uKind;out vec4 o;
float hsh(int x,int y,int z,int s){uint h=uint(x)*374761393u+uint(y)*668265263u+uint(z)*1274126177u+uint(s)*362437u;h=(h^(h>>13))*1274126177u;h^=h>>16;return float(h&65535u)/65535.;}
float ns(vec3 p,int s){vec3 f=floor(p);ivec3 i=ivec3(f);vec3 w=p-f;w=w*w*(3.-2.*w);
#define PL(k) mix(mix(hsh(i.x,i.y,k,s),hsh(i.x+1,i.y,k,s),w.x),mix(hsh(i.x,i.y+1,k,s),hsh(i.x+1,i.y+1,k,s),w.x),w.y)
return mix(PL(i.z),PL(i.z+1),w.z);}
float sm(float a,float b,float x){float t=clamp((x-a)/(b-a),0.,1.);return t*t*(3.-2.*t);}
void main(){vec2 q=gl_FragCoord.xy/210.-1.;float r=length(q),v;vec2 c=q/max(r,.001);
if(uKind==0){if(r>=1.){o=vec4(0.);return;}
float lng=ns(vec3(c*1.3+9.,r*.6),uSeed),sft=ns(vec3(c*2.6+9.,r*1.6),uSeed+1),fine=ns(vec3(c*6.+19.,r*2.6),uSeed+2);
float rim=exp(-r*11.),veil=exp(-r*(4.6-2.9*sm(.2,.8,lng)));v=(.6*rim+.8*veil)*(.66+.3*sft+.14*fine)*sm(1.,.5,r);}
else{float wide=ns(vec3(c*2.+31.,r*2.4),uSeed),thin=ns(vec3(c*4.4+31.,r*3.2),uSeed+5);
v=1.-sm(.04,.3,r)*.85*(1.-sm(.22,.78,wide*.65+thin*.35));}
o=vec4(clamp(v,0.,1.),0.,0.,1.);}`;
  // 光輝：兩片日冕各自被一片流動的明暗遮著，四片轉的方向和快慢都不同；整片再被「照到哪裡」的圓遮著
  const FS_RADIANCE = HEAD + `uniform vec2 uCenter;uniform float uSide,uKx,uAlpha,uReach;uniform vec3 uColor;uniform vec4 uRot,uScl;
uniform sampler2D uCa,uFa,uCb,uFb;
float m(sampler2D t,vec2 x,float rot,float scl){float c=cos(rot),n=sin(rot);vec2 u=vec2(c*x.x+n*x.y,-n*x.x+c*x.y)/scl;vec2 uv=vec2(u.x,-u.y)+.5;
float v=texture(t,uv).r;return uv.x<0.||uv.y<0.||uv.x>1.||uv.y>1.?0.:v;}
void main(){vec2 p=pt()-uCenter;vec2 x=vec2(p.x/uKx,-p.y)/uSide;float r=length(x)*2.;
if(max(abs(x.x),abs(x.y))>.5){o=vec4(0.);return;}
float w=r<.09?mix(.85,.6,r/.09):r<.22?mix(.6,.18,(r-.09)/.13):r<.45?mix(.18,0.,(r-.22)/.23):0.;
float a1=m(uCa,x,uRot.x,uScl.x)*m(uFa,x,uRot.y,uScl.y),a2=.85*m(uCb,x,uRot.z,uScl.z)*m(uFb,x,uRot.w,uScl.w);
float q=r/uReach,k=q<.45?mix(1.,.9,q/.45):q<.78?mix(.9,.35,(q-.45)/.33):q<1.?mix(.35,0.,(q-.78)/.22):0.;
float al=(a2+a1*(1.-a2))*k*uAlpha;al=al>.004?clamp(al+dither(),0.,1.):0.;
o=vec4(mix(uColor,vec3(1.),w)*al,al);}`;
  // 極光（0）、流光聚光（1）、墨韻（2）：NotchShader.swift 的 Metal 著色器，逐行照搬。原點在瀏海上緣中點
  const FS_LIGHT = (kind) => HEAD + `#define KIND ${kind}
uniform vec3 uColor;uniform vec2 uOrigin,uPill;uniform float uRadius,uNotch,uSize,uSpread,uDepth,uTime,uSeed,uHalf;
const float PI=3.14159265;
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float haze(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*noise(p);p=mat2(1.6,1.2,-1.2,1.6)*p;a*=.5;}return s;}
float rise(float a,float b,float x){return smoothstep(a,b,x);}
float fall(float a,float b,float x){return 1.-smoothstep(a,b,x);}
float sat(float x){return clamp(x,0.,1.);}
float edgeDistance(vec2 p){float up=uNotch*60.;vec2 b=vec2(uPill.x/2.,(uPill.y+up)/2.);vec2 q=abs(p-vec2(0.,uPill.y-b.y))-b+uRadius;return length(max(q,0.))+min(max(q.x,q.y),0.)-uRadius;}
float along(vec2 p,out float total){float x=abs(p.x),core=uPill.x/2.-uRadius,r=uRadius;
if(uNotch>.5){float side=uPill.y-r,corner=side+r*PI/2.;total=corner+core;if(p.y<side)return p.y;if(x>core)return side+r*atan(p.y-side,x-core);return corner+core-x;}
total=2.*core+r*PI;float y=p.y-uPill.y/2.;if(x>core)return core+r*atan(x-core,-y);return y<0.?x:total-x;}
#if KIND==0
vec2 aurora(vec2 p){float s=uTime,open=1.-exp(-2.4*s),below=p.y-uPill.y;
float reach=mix(uPill.x*.3,uSpread,open),sides=exp(-pow(abs(p.x)/reach,3.5));
vec2 q=vec2(p.x/mix(.62,1.,sat(uSize)),below/uSize);
float light=0.,hot=0.,mid=p.x/(.5*uPill.x),middle=exp(-mid*mid);
for(int i=0;i<3;i++){float k=float(i),at=k*7.+uSeed;
float x=q.x+26.*sin(q.y*.012+s*1.5+k*2.1)+18.*sin(q.x*.013-s*1.1+k);
float fold=noise(vec2(x*.011+at,s*.55+k*3.)),ray=noise(vec2(x*.055+at*2.,s*.8)),silk=noise(vec2(x*.17+k*5.,s*1.2));
float hem=open*(40.+170.*(fold+.34*middle*(1.-fold)*(1.-fold))-k*14.);
float veil=q.y<hem?exp((q.y-hem)/(55.+60.*fold)):exp((hem-q.y)/9.);
float m=veil*(.28+.75*ray*ray+.22*silk)*(.35+.9*fold);light+=.72*m;hot+=.16*m*m;}
return vec2(light,hot)*sides*rise(0.,.42,s)*fall(1.15,2.4,s);}
#elif KIND==1
vec2 spotlight(vec2 p,float d){const float meet=${MEET};
float s=uTime,f=s-meet,outd=max(d,0.),below=max(p.y-uPill.y,0.),hf=uPill.x/2.,light=0.,hot=0.,total;
float a=along(p,total),head=pow(sat(s/meet),1.45)*(total+5.);
float tail=a<head?exp((a-head)/(total*.42)):exp((head-a)/(5.+outd*1.4));
float on=rise(0.,.09,s)*fall(meet,meet+.3,s);
light+=(1.7*exp(-outd/2.6)+.8*exp(-outd/14.)+.26*exp(-outd/42.))*tail*on;hot+=exp(-outd/3.)*tail*on;
if(f>0.){float flash=rise(0.,.07,f)*fall(.07,.62,f),wide=16.+hf*1.1*(1.-exp(-4.5*f)),spot=length(vec2(p.x*.55,below));
light+=flash*(1.1*exp(-spot/26.)+exp(-p.x*p.x/(wide*wide))*exp(-outd/9.));
hot+=flash*(exp(-spot/13.)+.8*exp(-p.x*p.x/(wide*wide))*exp(-outd/2.6));
float open=rise(0.,.55,f)*(1.-.7*rise(.95,1.68,f)),life=rise(0.,.16,f)*fall(.85,1.68,f),lip=hf-.6*uRadius;
float width=lip*(.07+.85*open)+below*.5*open,e=abs(p.x)/width,soft=.17+below*.0011;
float cone=fall(1.-1.6*soft,1.+soft,e);
float mist=.6+.78*haze(vec2(p.x*.011/(1.+below*.004)+s*.12,below*.006-s*.35));
float shaft=.78+.44*noise(vec2(p.x/width*7.+s*.5,s*.4));
float drop=exp(-below/(uSpread*(.62+.38*open)))*rise(-3.,4.,p.y-uPill.y);
light+=1.05*life*cone*mist*shaft*drop;
hot+=.7*life*cone*exp(-below/22.)*rise(-3.,4.,p.y-uPill.y)*fall(.25,1.,e);
light+=1.1*life*exp(-outd/2.4)*exp(-pow(abs(p.x)/(lip*(.15+.9*open)),4.))*rise(-10.,0.,p.y-uPill.y);}
return vec2(light,hot);}
#else
vec2 swirl(vec2 p){const float e=.12;float c=noise(p);return vec2(noise(p+vec2(0.,e))-c,c-noise(p+vec2(e,0.)))/e;}
vec2 ink(vec2 p,float d,out float tone){const int steps=16;
float s=uTime,front=uSpread*(1.-exp(-1.5*s))+2.,far=max(d,0.)/front;tone=0.;
if(far>1.7)return vec2(0.);
float cell=62.*sqrt(uSpread/125.),core=.44*uPill.x,pace=front/float(steps);
vec2 q=p,drift=vec2(uSeed,fract(uSeed*17.3)*40.+s*.12);float at=max(d,0.),age=0.,left=1.;
for(int i=0;i<steps;i++){vec2 away=q-vec2(clamp(q.x,-core,core),.35*uPill.y);away/=max(length(away),1.);
float push=.62+.66*noise(q/cell*.8+drift+20.);
vec2 turn=.74*swirl(q/cell+drift)+.42*swirl(q/cell*2.3-drift);
vec2 flow=away*push+turn*rise(-6.,34.,at);flow+=away*max(0.,.5-dot(flow,away));
vec2 back=q-pace*flow;float next=edgeDistance(back);
if(next<=0.){float part=at/max(at-next,.001);q=mix(q,back,part);age=(float(i)+part)/float(steps);left=0.;break;}
q=back;at=next;}
if(left>0.)age=1.+at/front*1.6;
float body=fall(.34,1.55,age),total,way=along(q,total),from=(total-way)*(q.x<0.?-1.:1.);
float strand=noise(vec2(from/15.+uSeed*3.,age*3.2+uSeed)),fine=noise(vec2(from/5.-uSeed,age*5.));
float rich=.16+1.15*strand*strand+.4*fine*strand+.22*rise(.3,.8,age);
float thin=1.-.55*rise(.7,2.2,s)*fall(.1,.6,age),life=rise(0.,.12,s)*fall(1.1,2.6,s),wash=.2*exp(-2.4*far*far);
tone=sat(rich);
return vec2((1.25*body*rich*(1.-.35*sat(far))+wash)*thin,.2*body*strand*strand*fall(0.,.8,far))*life;}
#endif
void main(){vec2 at=vec2(gl_FragCoord.x,uRes.y-gl_FragCoord.y),p=at/uScale-uOrigin;
if(abs(p.x)>uHalf){o=vec4(0.);return;}
float d=edgeDistance(p);if(d<-1.5){o=vec4(0.);return;}
float below=p.y-uPill.y;vec3 c=uColor;vec2 l;
#if KIND==0
l=aurora(p);c=mix(c,c*.8625+c.bgr*.22,rise(40.,190.,below/uSize));
#elif KIND==1
l=spotlight(p,d);
#else
float tone;l=ink(p,d,tone);c*=mix(.68,1.06,tone);
#endif
l*=fall(.72,1.,below/uDepth)*rise(-1.5,.5,d);
float alpha=1.-exp(-1.55*(max(l.x,0.)+.6*sat(l.y)));
c=mix(c,vec3(1.),min(.85*sat(l.y),.92));
float grain=(hash(at+fract(uTime)*61.)-.5)/255.;
alpha=alpha>.002?sat(alpha+grain):0.;
o=vec4(clamp(c,0.,1.)*alpha,alpha);}`;

  function program(fs) {
    const p = gl.createProgram(), parts = [];
    for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, fs]]) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s); parts.push(s); }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { console.error('Glow: shader', gl.getProgramInfoLog(p), parts.map((s) => gl.getShaderInfoLog(s)).join('\n')); return null; }
    const loc = {};
    return { p, u: (n) => (n in loc ? loc[n] : (loc[n] = gl.getUniformLocation(p, n))) };
  }
  function glInit() {
    if (G !== null) return G;
    gl = glc.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' });
    if (!gl) return (G = false);
    G = { light: {} };
    gl.bindVertexArray(gl.createVertexArray());
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.clearColor(0, 0, 0, 0);
    return G;
  }
  glc.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (playing) stop(); G = null; gl = null; });
  // 把一支著色器的結果存成貼圖
  function bake(fs, side, mips, set) {
    const P = program(fs), t = gl.createTexture(), fb = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, mips ? Math.floor(Math.log2(side)) + 1 : 1, gl.RGBA8, side, side);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    gl.viewport(0, 0, side, side); gl.disable(gl.BLEND); gl.useProgram(P.p); if (set) set(P);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fb); gl.enable(gl.BLEND);
    if (mips) gl.generateMipmap(gl.TEXTURE_2D);
    gl.deleteProgram(P.p);
    return t;
  }
  const field = (kind, seed) => bake(FS_FIELD, 420, false, (P) => { gl.uniform1i(P.u('uKind'), kind); gl.uniform1i(P.u('uSeed'), seed); });
  // 用到哪種才準備哪種：編譯著色器、算貼圖（幾毫秒）。選了效果或頁面閒下來時先做，第一次播放才不會頓
  function prepare(st) {
    if (!GLSTYLE.has(st)) { if (st === 'feather') warmFeathers(); return true; }
    if (!glInit()) return false;
    if (!G.blob) G.blob = program(FS_BLOB);
    if (st === 'ripple' && !G.ripple) { G.ripple = program(FS_RIPPLE); G.rippleTex = bake(FS_RIPPLE_BAKE, 1024, true); }
    if (st === 'radiance' && !G.radiance) { G.radiance = program(FS_RADIANCE); G.fields = [field(0, 3), field(1, 7), field(0, 41), field(1, 83)]; }
    const kind = { aurora: 0, spotlight: 1, ink: 2 }[st];
    if (kind !== undefined && !G.light[st]) G.light[st] = program(FS_LIGHT(kind));
    return !!(st === 'ripple' ? G.ripple : st === 'radiance' ? G.radiance : G.light[st]);
  }
  const use = (P, S) => { gl.useProgram(P.p); gl.uniform2f(P.u('uRes'), glc.width, glc.height); gl.uniform1f(P.u('uScale'), S.k); return P; };
  function blob(S, x, y, hw, hh, color, hot, l1, l2, a1, a2, alpha) {
    if (alpha <= 0.002) return;
    const P = use(G.blob, S);
    gl.uniform2f(P.u('uPos'), x, y); gl.uniform2f(P.u('uHalf'), hw, hh); gl.uniform2f(P.u('uAl'), a1, a2);
    gl.uniform3fv(P.u('uColor'), color); gl.uniform3f(P.u('uStops'), hot, l1, l2); gl.uniform1f(P.u('uAlpha'), alpha);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  // 黃光收攏時，一道短促的柔光留在瀏海下緣（NotchWaveWindow.focus）
  const FOCUS = keys([0, 0.38, 0.93, 0.45, 0], [0, 0.4, 0.55, 0.73, 1]);
  const focusAt = (t, pk) => { const u = (t - (pk - 0.4)) / 0.72; return u > 0 && u < 1 ? FOCUS(u) : 0; };

  // ---- 光波（NotchWaveWindow.ripple、afterglow）----
  const RIP_OUT = { a: keys([0, 1, 0.92, 0.46, 0.12, 0], [0, 0.075, 0.28, 0.56, 0.82, 1]), e: bez(0.16, 0.37, 0.43, 0.88), g: keys([0, 0.68, 0.3, 0], [0, 0.12, 0.38, 1]) };
  const RIP_IN = { a: keys([0, 0.5, 0.95, 1, 0], [0, 0.26, 0.7, 0.94, 1]), e: bez(0.45, 0.06, 0.78, 0.42), g: keys([0, 0.12, 0.62, 0], [0, 0.46, 0.81, 1]) };
  function ripple(p, S) {
    const pk = peakOf(p, 'ripple'), inward = pk !== null, K = inward ? RIP_IN : RIP_OUT, dur = inward ? 0.9 : 1.3, glowDur = inward ? 0.9 + 0.18 : 0.95;
    const color = unit(TONE[p].c), near = [S.pw * 1.08, S.ph], far = [S.pw + 2 * S.reach, S.ph + 2 * S.reach], side = far[1];
    return (t) => {
      if (t < 0) return;
      // 波峰離開後在瀏海底下留一點同色的光；往內收時隨著接近瀏海慢慢亮起
      if (t < glowDur) { const u = t / glowDur, s = inward ? mix(1, 0.36, EASE_IN(u)) : mix(0.36, 1, EASE_OUT(u)); blob(S, S.ox, S.ph, (S.pw + 1.24 * S.reach) / 2 * s, S.reach / 2 * s, color, 0.34, 0.22, 0.55, 0.62, 0.2, K.g(u)); }
      if (t < dur) {
        const u = t / dur, e = K.e(u), f = inward ? 1 - e : e, P = use(G.ripple, S);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, G.rippleTex); gl.uniform1i(P.u('uTex'), 0);
        gl.uniform2f(P.u('uCenter'), S.ox, S.ph / 2); gl.uniform2f(P.u('uExt'), mix(near[0], far[0], f) / side, mix(near[1], far[1], f) / side);
        gl.uniform1f(P.u('uSide'), side); gl.uniform1f(P.u('uRot'), inward ? mix(0.55, -0.32, u) : mix(-0.32, 0.55, u));
        gl.uniform3fv(P.u('uColor'), color); gl.uniform1f(P.u('uAlpha'), K.a(u));
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      if (inward) blob(S, S.ox, S.ph, (S.pw + 120 * S.size) / 2, 48 * S.size, color, 0.78, 0.22, 0.56, 0.62, 0.16, focusAt(t, pk));
    };
  }

  // ---- 光輝（NotchRadiance）：照出去、停一下、收回來 ----
  const RAD_E = [bez(0.25, 0.35, 0.35, 1), null, bez(0.45, 0, 0.8, 0.7)], RAD_T = [0, 0.42, 0.5, 1];
  const RAD_FADE = keys([0, 1, 1, 0.9, 0], [0, 0.06, 0.5, 0.9, 1]), RAD_REACH = keys([0.06, 1, 1.04, 0.06], RAD_T, RAD_E);
  const radScale = (g) => keys([1 - g, 1, 1 + g * 0.3, 1 - g], RAD_T, RAD_E), RAD_BIG = radScale(0.14), RAD_FLOW = radScale(0.05);
  function radiance(p, S) {
    const color = unit(TONE[p].c), side = 2 * S.reach + S.ph, turn = [0.22, -0.22 * 2.6, -0.3, 0.3 * 2.6];
    return (t) => {
      if (t < 0 || t >= DUR.radiance) return;
      const u = t / DUR.radiance, P = use(G.radiance, S), big = RAD_BIG(u), flow = RAD_FLOW(u);
      ['uCa', 'uFa', 'uCb', 'uFb'].forEach((n, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, G.fields[i]); gl.uniform1i(P.u(n), i); });
      gl.uniform2f(P.u('uCenter'), S.ox, S.ph / 2); gl.uniform1f(P.u('uSide'), side); gl.uniform1f(P.u('uKx'), (side + S.pw) / side);
      gl.uniform4fv(P.u('uRot'), turn.map((a) => mix(-a, a, u))); gl.uniform4f(P.u('uScl'), big, flow, big, flow);
      gl.uniform3fv(P.u('uColor'), color); gl.uniform1f(P.u('uAlpha'), RAD_FADE(u)); gl.uniform1f(P.u('uReach'), RAD_REACH(u));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
  }

  // ---- 極光、流光聚光、墨韻（NotchAurora、NotchSpotlight、NotchInk）----
  function light(st, p, S) {
    const pk = peakOf(p, st), reversed = pk !== null, color = unit(TONE[p].c), seed = Math.random() * 40, z = S.size;
    let depth, wide, spread;
    if (st === 'aurora') { spread = Math.min(S.pw / 2 + 0.6 * S.fall, (S.pw / 2 + S.reach) / 1.55); wide = Math.min(3.1 * spread, S.pw + 2 * S.reach); depth = Math.min(0.95 * S.fall + 20, S.reach); }
    else if (st === 'ink') { spread = 125 * z; wide = Math.min(S.pw + 3.3 * spread, S.pw + 2 * S.reach); depth = Math.min(2.2 * spread, S.reach); }
    else { depth = S.reach; wide = S.pw + 1.4 * depth; spread = 0.32 * depth; }
    return (t) => {
      if (t < 0 || t > DUR[st]) return;
      const P = use(G.light[st], S);
      gl.uniform3fv(P.u('uColor'), color); gl.uniform2f(P.u('uOrigin'), S.ox, 0); gl.uniform2f(P.u('uPill'), S.pw, S.ph);
      gl.uniform1f(P.u('uRadius'), S.r); gl.uniform1f(P.u('uNotch'), 1); gl.uniform1f(P.u('uSize'), S.fall / 286); gl.uniform1f(P.u('uSpread'), spread);
      gl.uniform1f(P.u('uDepth'), depth); gl.uniform1f(P.u('uTime'), clamp(reversed ? DUR[st] - t : t, 0, DUR[st])); gl.uniform1f(P.u('uSeed'), seed); gl.uniform1f(P.u('uHalf'), wide / 2);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      // 流光聚光交會時自己會亮，不用再疊一道
      if (reversed && st !== 'spotlight') blob(S, S.ox, S.ph, (S.pw + 120 * z) / 2, 48 * z, color, 0.78, 0.22, 0.56, 0.62, 0.16, focusAt(t, pk));
    };
  }

  // =====================================================================================
  // 2D 畫布：星塵、羽毛、發光方塊。座標原點在瀏海下緣中點，y 往下
  // =====================================================================================
  const cv = (w, h) => { const c = document.createElement('canvas'); c.width = Math.ceil(w); c.height = Math.ceil(h); return c; };
  const memo = (f, m = {}) => (...k) => (m[k.join('|')] ??= f(...k));
  function radial(g, n, stops) { const q = g.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2); stops.forEach(([at, c, a]) => q.addColorStop(at, css(c, a))); g.fillStyle = q; g.fillRect(0, 0, n, n); }
  function focus2d(ctx, S, p, a) {
    if (a <= 0.002) return;
    const c = TONE[p].c, hw = (S.pw + 120 * S.size) / 2, hh = 48 * S.size;
    ctx.save(); ctx.globalAlpha = a; ctx.scale(1, hh / hw);
    const q = ctx.createRadialGradient(0, 0, 0, 0, 0, hw); [[0, blend(c, WHITE, 0.78), 1], [0.22, c, 0.62], [0.56, c, 0.16], [1, c, 0]].forEach(([at, k, al]) => q.addColorStop(at, css(k, al)));
    ctx.fillStyle = q; ctx.fillRect(-hw, -hw, 2 * hw, 2 * hw); ctx.restore();
  }

  // ---- 星塵（NotchStardust）：一般狀態向下飄落，作業中的黃光從外圍加速匯入瀏海 ----
  const dustSprite = memo((p, sparkle) => {
    const c = cv(64, 64), g = c.getContext('2d'), col = TONE[p].c, b = cv(64, 64);
    radial(b.getContext('2d'), 64, [[0, blend(col, WHITE, 0.64), 1], [0.22, col, 0.62], [0.55, col, 0.2], [1, col, 0]]);
    g.globalAlpha = 0.68; g.drawImage(b, 0, 0); g.globalAlpha = 1; g.translate(32, 32); g.fillStyle = css(blend(col, WHITE, 0.9));
    if (sparkle) { g.beginPath(); g.moveTo(-20, 0); for (const [x, y] of [[0, 27], [20, 0], [0, -27], [-20, 0]]) g.bezierCurveTo(0, 0, 0, 0, x, y); g.fill(); }
    g.beginPath(); g.arc(0, 0, 5, 0, TAU); g.fill();
    return c;
  });
  // 位置的關鍵影格用曲線接起來（CAKeyframeAnimation 的 cubic）
  function through(a, b, c, k1) {
    return (u) => {
      const first = u <= k1, f = first ? u / k1 : (u - k1) / (1 - k1), [p0, p1, p2, p3] = first ? [a, a, b, c] : [a, b, c, c], f2 = f * f, f3 = f2 * f;
      return [0, 1].map((i) => 0.5 * (2 * p1[i] + (p2[i] - p0[i]) * f + (2 * p0[i] - 5 * p1[i] + 4 * p2[i] - p3[i]) * f2 + (3 * p1[i] - p0[i] - 3 * p2[i] + p3[i]) * f3));
    };
  }
  const PULL = bez(0.45, 0.04, 0.76, 0.38);
  function stardust(p, S) {
    const pk = peakOf(p, 'stardust'), inward = pk !== null, reach = S.fall, count = Math.min(136, Math.max(14, Math.floor(S.pw / 6 + reach / 8))), D = DUR.stardust, R = Math.random;
    const grains = [...Array(count)].map((_, i) => {
      const u = (i + R()) / count * 2 - 1, x = u * S.pw * 0.44, sparkle = i % 14 === 6;
      const spread = (u * 0.82 + mix(-0.1, 0.1, R())) * reach, depth = (i % 9 + R()) / 9, drop = (0.12 + 0.83 * depth) * Math.sqrt(1 - 0.68 * u * u) * reach;
      const delay = R() * 0.2, diameter = sparkle ? 19 : mix(7, 16, R());
      const near = [inward ? x * 0.58 : x, -2], far = [x + spread, drop], bend = inward ? mix(-0.09, 0.09, R()) : mix(-0.04, 0.04, R());
      const drift = [x + spread * 0.65 + bend * reach, drop * 0.6], start = inward ? delay : delay * D;
      const life = inward ? 1.05 - start - 0.16 * (1 - depth) : (0.58 + depth * 0.21) * D, b = sparkle ? 1 : mix(0.54, 1, R());
      const from = inward ? far : near, to = inward ? near : far, dx = to[0] - drift[0], dy = to[1] - drift[1];
      return { start, life, d: diameter * (0.62 + reach / 480), sparkle, pos: through(from, drift, to, inward ? 0.38 : 0.4),
        a: inward ? keys([0, 0.68 * b, 0.46 * b, b, 1, 0], [0, 0.2, 0.36, 0.72, 0.96, 1]) : keys([0, b, 0.54 * b, 0.9 * b, 0], [0, 0.18, 0.4, 0.55, 1]),
        turn: Math.atan2(-dx, dy), stretch: Math.min(2.6, Math.hypot(dx, dy) / 100) };
    });
    const dust = dustSprite(p, 0), star = dustSprite(p, 1);
    return (t, ctx) => {
      if (t < 0) return;
      for (const g of grains) {
        const u = (t - g.start) / g.life; if (u <= 0 || u >= 1) continue;
        const e = inward ? PULL(u) : u, [x, y] = g.pos(e), a = g.a(u); if (a <= 0.01) continue;
        ctx.globalAlpha = Math.min(a, 1);
        // 小光點加速時順著飛行方向拉長，帶星芒的幾顆保持原形
        if (inward && !g.sparkle) { ctx.save(); ctx.translate(x, y); ctx.rotate(g.turn); ctx.scale(mix(1, 0.8, e), 1 + g.stretch * e); ctx.drawImage(dust, -g.d / 2, -g.d / 2, g.d, g.d); ctx.restore(); }
        else ctx.drawImage(g.sparkle ? star : dust, x - g.d / 2, y - g.d / 2, g.d, g.d);
      }
      ctx.globalAlpha = 1;
      if (inward) focus2d(ctx, S, p, focusAt(t, pk));
    };
  }

  // ---- 羽毛（NotchFeather）：幾根又薄又蓬的白羽從瀏海底下飄出來，像小船一樣左右搖晃，飄到一半化成狀態色的光 ----
  // 羽毛圖和 App、模擬頁同一套亂數，長得一樣。每個顏色三種外形，第一次用到才畫（一張約 40 毫秒，分開在空檔畫）
  const FW = 820, FH = 1100, FM = 140, BEND = 0.6, PIX = 400, HALO = 100;
  function rng(s) { return () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  const hash2 = (x, y) => { let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
  function vnoise(x, y) { const i = Math.floor(x), j = Math.floor(y); let f = x - i, g = y - j; f = f * f * (3 - 2 * f); g = g * g * (3 - 2 * g); return mix(mix(hash2(i, j), hash2(i + 1, j), f), mix(hash2(i, j + 1), hash2(i + 1, j + 1), f), g); }
  // 原圖上的一點（u 橫向 0…1，k 從羽根 0 到尖端 1）沿著圓弧彎好後在哪裡；以整張圖的長度為單位，錨點在 (0,0)
  const bent = (u, k) => { const th = -BEND / 2 + BEND * k, w = FW / FH; return [(Math.cos(BEND / 2) - Math.cos(th)) / BEND + Math.cos(th) * w * (u - 0.5), -0.5 + (Math.sin(th) + Math.sin(BEND / 2)) / BEND - Math.sin(th) * w * (u - 0.5)]; };
  const FRAME = (() => {
    let x0 = 9, y0 = 9, x1 = -9, y1 = -9;
    for (let i = 0; i <= 40; i++) for (const [x, y] of [bent(0, i / 40), bent(1, i / 40), bent(i / 40, 0), bent(i / 40, 1)]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    return { x: x0 - 0.01, y: y0 - 0.01, w: x1 - x0 + 0.02, h: y1 - y0 + 0.02 };
  })();
  // 只畫圖的影子：圖本身放在畫布外面，影子落進來
  function shadowOf(g, img, w, h, color, blur, alpha) { g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = alpha; g.shadowColor = color; g.shadowBlur = blur; g.shadowOffsetX = w * 3; g.drawImage(img, -w * 3, 0, w, h); g.restore(); }
  function sketch(p, n) {
    const k = PIX / FH, w = FW, h = FH, m = w / 2, c = cv(w * k, h * k), g = c.getContext('2d'), main = TONE[p].c, sh = (x) => blend(main, WHITE, x);
    g.scale(k, k); g.lineCap = 'round';
    const R = rng(191 + n * 37), Y = (t) => h - FM - t * (h - 2 * FM), W = [214, 186, 228][n], bow = [26, -20, 34][n], X = (t) => m + bow * Math.sin(Math.PI * t);
    const stroke = (x0, y0, cx, cy, x1, y1, gx, gy, stops, lw, al) => {
      if (al <= 0.001) return;
      const q = g.createLinearGradient(x0, y0, gx, gy); stops.forEach(([at, col, a]) => q.addColorStop(at, css(col, a)));
      g.strokeStyle = q; g.globalAlpha = al; g.lineWidth = lw; g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo(cx, cy, x1, y1); g.stroke();
    };
    // 一根羽絲：越到末端越細越透明，會捲一下
    const SILK = [[0, sh(0.9), 0.55], [0.3, WHITE, 0.95], [0.65, WHITE, 0.6], [1, WHITE, 0]], VANE = [[0, sh(0.8), 0.6], [0.3, sh(0.94), 0.7], [0.8, WHITE, 1], [1, WHITE, 0.15]];
    const hair = (t, s, len, a, curl, lw, al) => { const x0 = X(t), y0 = Y(t), a1 = a - curl, cx = x0 + s * Math.sin(a) * len * 0.55, cy = y0 - Math.cos(a) * len * 0.55, x1 = cx + s * Math.sin(a1) * len * 0.5, y1 = cy - Math.cos(a1) * len * 0.5; stroke(x0, y0, cx, cy, x1, y1, x1, y1, SILK, lw, al); };
    // 絨毛多長：羽根只有小小幾撮，三分之一處最蓬，往尖端慢慢收
    const fluff = (t) => 0.24 * bell(t, 0.09, 0.035) + 0.16 * bell(t, 0.17, 0.03) + Math.pow(ss(0.15, 0.36, t), 0.9) * (1 - 0.62 * ss(0.4, 0.8, t)), lump = (t) => 0.78 + 0.44 * vnoise(t * 13 + n * 9, n * 5 + 2), ang = (t) => mix(1.28, 0.62, ss(0.12, 0.72, t));
    // 尖端的羽片：很薄，分成兩三瓣，裂口細細的
    const cuts = [[[-1, 0.8, 0.03], [1, 0.7, 0.026]], [[1, 0.8, 0.03]], [[-1, 0.72, 0.026], [1, 0.83, 0.03]]][n];
    for (const s of [-1, 1]) {
      const N = 420, side = s < 0 ? [0.82, 0.95, 0.88][n] : 1;
      for (const pass of [0, 1]) for (let i = 0; i < N; i++) {
        const t = mix(0.42, 0.995, i / N); let t1 = Math.min(1, t + mix(0.17, 0.03, ss(0.42, 1, t)));
        for (const [cs, at, d] of cuts) if (cs === s) { const e = (t - at) / 0.1; if (e > 0 && e < 1) t1 += d * (1 - e) * (1 - e) * 0.4; if (e <= 0 && e > -1) t1 -= d * (1 + e) * (1 + e); }
        t1 = clamp(t1);
        const u = clamp((t1 - 0.42) / 0.58), ex = W * side * 0.56 * Math.pow(1 - Math.pow(u, 3.4), 0.56) * (1 + 0.05 * R()), y1 = Y(t1) - 5 * R(), x0 = X(t), x1 = X(t1) + s * ex;
        const f = vnoise(t * 40, s * 3 + n), vis = ss(0.46, 0.74, t), al = vis * (pass ? 0.1 + 0.42 * R() * (0.35 + f) : 0.17), lw = pass ? 1 + R() * 1.2 : 4.5;
        stroke(x0, Y(t), mix(x0, x1, 0.55), Y(t + (t1 - t) * 0.2), x1, y1, x1 + s, y1, VANE, lw, al);
      }
    }
    // 中段的絨毛：細、長、方向不一，聚成鬆鬆的小撮
    for (const s of [-1, 1]) for (let j = 0; j < 46; j++) {
      const t0 = 0.06 + 0.68 * (j + R()) / 46, L = W * fluff(t0) * lump(t0 + s) * (0.72 + 0.42 * R()), a0 = ang(t0) + (R() - 0.5) * 0.5, cu = (R() - 0.25) * 0.8, tufts = 9 + 6 * R();
      for (let q = 0; q < tufts; q++) { const d = R() - 0.5, l = L * (0.62 + 0.55 * R()), cc = cu + (R() - 0.5) * 0.6, lw = 0.9 + 1.5 * R() * R(); hair(t0 + d * 0.035, s, l, a0 + d * 0.42, cc, lw, (0.2 + 0.42 * R()) * (1 - 0.45 * ss(0.55, 0.78, t0))); }
    }
    for (let i = 0; i < 900; i++) { const t = 0.14 + 0.62 * R(), s = i % 2 ? 1 : -1, L = W * fluff(t) * lump(t + s) * (0.5 + 0.75 * R()), a = ang(t) + (R() - 0.5) * 0.75, cc = (R() - 0.35) * 1.1, lw = 0.7 + 0.8 * R(); hair(t, s, L, a, cc, lw, 0.12 + 0.22 * R()); }
    // 幾根特別長、飄在外面的細毛
    for (let i = 0; i < 26; i++) { const t = 0.2 + 0.42 * R(), s = i % 2 ? 1 : -1, L = W * fluff(t) * (1.1 + 0.3 * R()), a = ang(t) + (R() - 0.4) * 0.5, cc = (R() - 0.2) * 1.2; hair(t, s, L, a, cc, 0.9, 0.35); }
    // 羽軸：細細一條
    g.globalAlpha = 0.9; g.fillStyle = '#fff'; g.beginPath();
    const ed = (s, i) => { const t = mix(-0.04, 0.93, i / 30); g.lineTo(X(Math.max(t, 0)) + s * mix(3, 0.3, Math.pow(i / 30, 0.7)), Y(t)); };
    for (let i = 0; i <= 30; i++) ed(-1, i); for (let i = 30; i >= 0; i--) ed(1, i); g.fill();
    // 底下墊一層淡淡的白霧，讓它有蓬鬆的體積，又透得過去
    const out = cv(c.width, c.height), o = out.getContext('2d');
    shadowOf(o, c, c.width, c.height, '#fff', 30 * k, 0.42); o.drawImage(c, 0, 0);
    return out;
  }
  // 把羽毛沿著圓弧彎好：彎好的圖上每個像素，回頭到原圖取色
  function curve(flat) {
    const sw = flat.width, sh = flat.height, src = flat.getContext('2d').getImageData(0, 0, sw, sh).data, w = Math.ceil(FRAME.w * PIX), h = Math.ceil(FRAME.h * PIX), out = cv(w, h), g = out.getContext('2d'), img = g.createImageData(w, h), dst = img.data;
    const ks = sw / FW, wr = FW / FH, ox = Math.cos(BEND / 2) / BEND, oy = -0.5 + Math.sin(BEND / 2) / BEND;
    for (let row = 0; row < h; row++) for (let col = 0; col < w; col++) {
      const dx = FRAME.x + (col + 0.5) / PIX - ox, dy = FRAME.y + (row + 0.5) / PIX - oy, u = 0.5 + (1 / BEND - Math.hypot(dx, dy)) / wr, k = (Math.atan2(dy, -dx) + BEND / 2) / BEND;
      if (u < 0 || u > 1 || k < 0 || k > 1) continue;
      const x = u * FW * ks - 0.5, y = (1 - k) * FH * ks - 0.5, x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
      let r = 0, gg = 0, b = 0, a = 0;
      // 四個鄰近的點照距離加權（先乘上透明度，邊緣才不會帶黑邊）
      for (let q = 0; q < 4; q++) {
        const xx = x0 + (q & 1), yy = y0 + (q >> 1), wt = (q & 1 ? fx : 1 - fx) * (q >> 1 ? fy : 1 - fy);
        if (wt <= 0 || xx < 0 || yy < 0 || xx >= sw || yy >= sh) continue;
        const i = (yy * sw + xx) * 4, al = src[i + 3] * wt; r += src[i] * al; gg += src[i + 1] * al; b += src[i + 2] * al; a += al;
      }
      if (a <= 0) continue;
      const i = (row * w + col) * 4; dst[i] = r / a; dst[i + 1] = gg / a; dst[i + 2] = b / a; dst[i + 3] = a;
    }
    g.putImageData(img, 0, 0);
    return out;
  }
  const featherArt = memo((p, n) => {
    const body = curve(sketch(p, n)), T = TONE[p];
    // 光暈只有一團柔光，不描邊
    const hw = Math.ceil(FRAME.w * HALO), hh = Math.ceil(FRAME.h * HALO), halo = cv(hw, hh), g = halo.getContext('2d'), kk = HALO / FH;
    shadowOf(g, body, hw, hh, css(T.c), 120 * kk, 0.8); shadowOf(g, body, hw, hh, css(blend(T.c, T.lite, 0.5)), 60 * kk, 0.35);
    // 消失時化成狀態色的光：同形狀的色光
    const tint = cv(body.width, body.height), q = tint.getContext('2d');
    q.drawImage(body, 0, 0); q.globalCompositeOperation = 'source-in'; q.fillStyle = css(blend(T.c, T.lite, 0.2)); q.fillRect(0, 0, tint.width, tint.height);
    return { body, halo, tint };
  });
  const featherAura = memo((p) => { const c = cv(128, 128), a = blend(TONE[p].c, TONE[p].lite, 0.25); radial(c.getContext('2d'), 128, [[0, a, 0.62], [0.25, a, 0.4], [0.55, a, 0.13], [1, a, 0]]); return c; });
  const pause = () => new Promise((r) => setTimeout(r, 0));
  const artReady = {};
  // 某個顏色的三種羽毛圖都畫好了才回來；一次畫一張，中間讓出主執行緒
  function featherReady(p) { return (artReady[p] ??= (async () => { for (let n = 0; n < 3; n++) { featherArt(p, n); await pause(); } featherAura(p); })()); }
  let warming = false;
  async function warmFeathers() { if (warming) return; warming = true; for (const p of ['block', 'ask', 'work', 'done']) { await new Promise((r) => (window.requestIdleCallback || setTimeout)(r, { timeout: 600 })); await featherReady(p); } }
  // 四種落法：輕羽飄落、雙翼展開、主羽獨舞、隨風斜飄。每根：起點、出發時間、長度、落多遠、晃幅、相位、尖端朝向、斜度、外形
  const FLIGHTS = [
    { f: [[0.2, 0, 104, 112, 26, -0.7, 1, 0.3, 0], [-0.7, 0.35, 72, 70, 20, 0.8, -1, 0.15, 1], [0.8, 0.62, 62, 84, 18, 2.3, 1, 0, 2], [-0.3, 0.95, 84, 94, 20, 2.8, 1, 0.35, 2], [0.5, 1.3, 52, 56, 14, -1.2, -1, 0.4, 1]] },
    { spread: 78, wobble: 1.8, life: 3.2, lift: 8, f: [[-0.92, 0, 88, 70, 14, 0.5, -1, 0.35, 0], [0.92, 0.1, 84, 74, 14, 2.2, 1, 0.35, 2], [-0.6, 0.8, 62, 56, 11, 1.4, -1, 0.5, 1], [0.62, 1, 66, 60, 11, -0.7, 1, 0.5, 0]] },
    { spread: 30, wobble: 1.5, life: 3.3, rock: 0.55, lift: 12, f: [[0, 0, 120, 118, 36, -0.5, 1, 0.28, 0], [-0.55, 0.6, 48, 54, 12, 1.6, -1, 0.35, 1], [0.6, 0.9, 44, 50, 12, 2.6, 1, 0.3, 2]] },
    { spread: 0, wind: 74, wobble: 1.7, flip: 0.42, flipRate: 2.3, life: 2.8, rock: 0.3, lift: 6, f: [[-0.8, 0, 82, 82, 12, 0.3, 1, 0.25, 0], [-0.4, 0.32, 60, 66, 10, 1.9, 1, 0.45, 1], [0, 0.6, 92, 96, 14, -1.1, 1, 0.3, 2], [0.35, 0.95, 56, 60, 10, 2.7, 1, 0.5, 1], [0.7, 1.4, 70, 74, 12, 0.9, 1, 0.35, 0]] },
  ].map((x) => ({ spread: 44, wind: 0, wobble: 1.95, flip: 0.2, flipRate: 1.5, life: 2.9, rock: 0.46, lift: 10, ...x }));
  let lastFlight = -1;
  // 這次怎麼飄：挑一種和上次不同的落法；可能左右顛倒，晃動的相位、出發時間、長短、外形也都換一點。第一根一定馬上出發
  function pickFlight() {
    const R = Math.random, opts = FLIGHTS.map((_, i) => i).filter((i) => i !== lastFlight), F = FLIGHTS[lastFlight = opts[Math.floor(R() * opts.length)]];
    const m = R() < 0.5 ? -1 : 1, shift = Math.floor(R() * 3);
    return { ...F, wind: F.wind * m, f: F.f.map(([k, t0, len, fall, sway, ph, dir, tilt, n], i) => [k * m, i ? clamp(t0 + (R() - 0.5) * 0.14, 0, DUR.feather - F.life) : 0, len * (0.92 + 0.16 * R()), fall * (0.9 + 0.2 * R()), sway * (0.85 + 0.3 * R()), ph + (R() - 0.5) * 1.2, dir * m, tilt, (n + shift) % 3]) };
  }
  function feather(p, S) {
    const pk = peakOf(p, 'feather'), inward = pk !== null, F = pickFlight(), z = S.size, zoom = 0.45 + 0.55 * Math.min(z, 1.2), aura = featherAura(p), D = DUR.feather;
    return (time, ctx) => {
      if (time < 0 || time > D) return;
      const t = inward ? D - time : time;
      for (const [k, t0, len, fall, sway, ph, dir, tilt, n] of F.f) {
        const s = t - t0, u = s / F.life; if (u <= 0 || u >= 1) continue;
        const th = Math.sin(s * F.wobble + ph), go = 1 - Math.exp(-1.3 * s), drift = 0.28 * go + 0.72 * u;
        const x = k * S.pw * 0.5 + k * F.spread * z * go + F.wind * z * drift + sway * z * th * go, y = -12 + fall * z * drift - F.lift * z * th * th * go;
        const length = len * zoom * mix(0.72, 1, go), full = length * FH / (FH - 2 * FM), angle = dir * (Math.PI / 2 - tilt) + F.rock * th, flat = 1 - F.flip + F.flip * Math.cos(s * F.flipRate + ph);
        const appear = ss(0, 0.3, s), body = appear * (1 - ss(0.58, 0.94, u)), glow = appear * (1 - ss(0.56, 0.98, u)) * (0.82 + 0.18 * Math.sin(s * 3.1)), dis = 0.75 * ss(0.55, 0.85, u), art = featherArt(p, n);
        // 背後一團柔光，跟著羽毛轉
        if (glow > 0.01) { ctx.save(); ctx.translate(x, y); ctx.rotate(-angle); ctx.globalAlpha = Math.min(1, glow * 0.7); ctx.drawImage(aura, -length * 0.36, -length * 0.74, length * 0.72, length * 1.48); ctx.restore(); }
        // 羽毛本體與光暈：繞著錨點轉，左右翻面只壓扁橫向
        ctx.save(); ctx.translate(x, y + BEND * full * 0.1); ctx.rotate(-angle); ctx.scale(full, full);
        const put = (img, sq, al) => { if (al <= 0.004) return; ctx.save(); ctx.scale(dir * sq, 1); ctx.globalAlpha = Math.min(al, 1); ctx.drawImage(img, FRAME.x, FRAME.y, FRAME.w, FRAME.h); ctx.restore(); };
        put(art.halo, 1 - 0.45 * (1 - flat), glow * (1 - 0.35 * dis));
        // 總共的濃淡 a，其中化成光的比例 dis：色光 a·dis 疊在白羽上，白羽要補回被色光蓋掉的那一點
        const a = body * (1 - 0.35 * dis), lit = a * dis;
        put(art.body, flat, a * (1 - dis) / Math.max(1 - lit, 0.01)); put(art.tint, flat, lit);
        ctx.restore();
      }
      if (inward) focus2d(ctx, S, p, focusAt(time, pk));
    };
  }

  // ---- 發光方塊（NotchCubes）：瀏海的邊一亮，碎成幾十顆會翻轉的立體方塊，懸停一下，一顆接一顆化成光點熄掉 ----
  // 黃色另走一條路：光點一顆接一顆凝成方塊，越飛越快一起收進瀏海，碰到時邊緣一閃
  const CUBE_FACES = (() => { const f = []; for (let a = 0; a < 3; a++) for (const sg of [-1, 1]) { const b = (a + 1) % 3, c = (a + 2) % 3, n = [0, 0, 0]; n[a] = sg; const at = (u, w) => { const q = [0, 0, 0]; q[a] = sg * 0.5; q[b] = u * 0.5; q[c] = w * 0.5; return q; }; f.push({ n, p: [at(-1, -1), at(1, -1), at(1, 1), at(-1, 1)] }); } return f; })();
  const norm = (v) => { const l = Math.hypot(...v); return v.map((x) => x / l); };
  const LIGHT = norm([-0.45, -0.8, 0.55]), HALF = norm([LIGHT[0], LIGHT[1], LIGHT[2] + 1]);
  function turn3(k, th) { const [x, y, z] = k, c = Math.cos(th), s = Math.sin(th), C = 1 - c; return [[c + x * x * C, x * y * C - z * s, x * z * C + y * s], [y * x * C + z * s, c + y * y * C, y * z * C - x * s], [z * x * C - y * s, z * y * C + x * s, c + z * z * C]]; }
  const mul = (M, v) => M.map((r) => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]);
  const cubeGlow = memo((p) => { const c = cv(64, 64), m = TONE[p].c; radial(c.getContext('2d'), 64, [[0, WHITE, 1], [0.14, blend(m, WHITE, 0.6), 1], [0.38, m, 0.42], [1, m, 0]]); return c; });
  function cubes(p, S) {
    const pk = peakOf(p, 'cubes'), inward = pk !== null, T = TONE[p], v = 0.55 + 0.45 * S.size, pw = S.pw, nh = S.ph, glow = cubeGlow(p), R = rng(303 + 7 * (1 + Math.floor(Math.random() * 50000)));
    const shards = [...Array(36)].map((_, i) => { const side = R() < 0.25 ? (R() < 0.5 ? -1 : 1) : 0; return { side, k: (i + R()) / 36 * 2 - 1, h: 0.25 + 0.7 * R(), a: R(), b: R(), c: R(), d: R(), e: R(), f: R(), axis: norm([R() - 0.5, R() - 0.5, R() - 0.5]), th: R() * TAU }; });
    const sideOf = (q) => (3.4 + 5.4 * q.e * q.e) * v, popOf = (q) => 0.3 + 0.25 + q.d, from = (q) => (q.side ? [q.side * pw / 2, nh * q.h] : [q.k * (pw / 2 - 8), nh]);
    // 炸開：噴出去一小段就懸停，接著化成光點
    const pose = (q, t) => {
      const [ox, oy] = from(q), s = t - 0.02 * q.a; if (s < 0) return null;
      const slow = 0.6, K = 10 * slow, sp = (150 + 170 * q.b) * slow * v, vx = q.side ? q.side * sp : (q.k * 110 + (q.c - 0.5) * 140) * v, vy = q.side ? (q.c * 80 - 10) * v : sp;
      const m = (1 - Math.exp(-K * s)) / K, pop = popOf(q), w = s - pop, o = { x: ox + vx * m, y: oy + vy * m + 3 * v * s * s, size: 0, alpha: 0, heat: 1, spark: w > 0 && w < 0.3 ? bell(w, 0.08, 0.1) * 0.9 : 0 };
      if (s >= pop + 0.1) return o;
      const g = ss(pop, pop + 0.1, s);
      return { ...o, size: sideOf(q) * (1 - g), M: turn3(q.axis, q.th + (10 + 8 * q.f) * slow * (1 - Math.exp(-6 * slow * s)) / (6 * slow) + 0.8 * s), alpha: ss(0, 0.03, s) * (0.85 + 0.15 * Math.sin(s * 9 + q.a * 6)), heat: Math.max(Math.exp(-s / 0.25), g) };
    };
    // 黃色收回：從懸停的位置出發，先慢後快，在 MEET 一起碰到瀏海
    const gather = (q, u) => {
      const [ox, oy] = from(q), sp = (150 + 170 * q.b) * v, hx = (q.side ? q.side * sp : (q.k * 110 + (q.c - 0.5) * 140) * v) / 10, hy = (q.side ? (q.c * 80 - 10) * v : sp) / 10;
      const a0 = 0.05 + 0.4 * q.d, pr = clamp((u - a0) / (CUBES_MEET - a0)), e = 0.6 * pr * pr + 0.4 * pr * pr * pr;
      return { x: ox + hx * (1 - e), y: oy + hy * (1 - e), size: sideOf(q) * ss(a0 - 0.02, a0 + 0.1, u), M: turn3(q.axis, q.th + (5 + 4 * q.f) * (1 - e) - 0.8 * u),
        alpha: ss(a0 - 0.04, a0 + 0.03, u) * (1 - ss(CUBES_MEET, CUBES_MEET + 0.07, u)), heat: Math.max(u >= a0 ? Math.exp(-(u - a0) / 0.15) : 1, e * e), spark: u < a0 + 0.2 ? bell(u, a0 - 0.03, 0.07) * 0.9 : 0 };
    };
    const at = (q, t) => (inward ? gather(q, t) : pose(q, t));
    // 熄掉的地方留一個光點（黃色是凝成方塊前的光點）
    for (const q of shards) { const o = inward ? gather(q, 0) : pose(q, popOf(q) + 0.08 + 0.02 * q.a); q.sx = o.x; q.sy = o.y; q.sr = (3 + 3 * q.e) * v; }
    const edgeColor = css(blend(T.c, WHITE, 0.72)), inner = css(T.lite, 0.25), D = inward ? CUBES_IN : 2.8;
    const poly = (ctx, pts, cx, cy, k) => { ctx.beginPath(); pts.forEach(([x, y], i) => { const X = cx + (x - cx) * k, Y = cy + (y - cy) * k; i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }); ctx.closePath(); };
    return (time, ctx) => {
      const t = time - LEAD; if (t < 0 || t > D) return;
      for (const q of shards) {
        const o = at(q, t); if (!o) continue;
        if (o.alpha > 0.01 && o.size > 0.2) {
          const s = o.size, s0 = sideOf(q), gr = s * (2 + 1.3 * o.heat);
          // 方塊周圍的光：剛碎開時大、亮
          ctx.globalAlpha = Math.min(1, o.alpha * (0.38 + 0.4 * o.heat)); ctx.drawImage(glow, o.x - gr, o.y - gr, 2 * gr, 2 * gr);
          for (const f of CUBE_FACES) {
            const n = mul(o.M, f.n); if (n[2] <= 0.02) continue;
            const lit = Math.max(0, n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2]), sp = Math.pow(Math.max(0, n[0] * HALF[0] + n[1] * HALF[1] + n[2] * HALF[2]), 18);
            const base = blend(blend(blend(T.dark, T.c, 0.3 + 0.7 * lit), T.lite, sp * 0.7), WHITE, o.heat * 0.7);
            const pts = f.p.map((c) => { const r = mul(o.M, c); return [o.x + r[0] * s, o.y + r[1] * s]; }), cx = (pts[0][0] + pts[2][0]) / 2, cy = (pts[0][1] + pts[2][1]) / 2;
            const g = ctx.createLinearGradient(pts[0][0], pts[0][1], pts[2][0], pts[2][1]); g.addColorStop(0, css(blend(base, T.lite, 0.3))); g.addColorStop(0.55, css(base)); g.addColorStop(1, css(blend(base, T.dark, 0.35)));
            ctx.globalAlpha = o.alpha * 0.93; ctx.fillStyle = g; poly(ctx, pts, cx, cy, 1); ctx.fill();
            // 亮邊；大一點的方塊面上再刻一圈細線，像一格一格的晶體
            const bw = Math.max(0.55, s0 * 0.085) * s / s0; ctx.lineJoin = 'miter'; ctx.lineWidth = bw; ctx.strokeStyle = edgeColor; poly(ctx, pts, cx, cy, Math.max(0, 1 - bw / s)); ctx.stroke();
            if (s0 > 3.4) { ctx.lineWidth = Math.max(0.35, s0 * 0.045) * s / s0; ctx.strokeStyle = inner; poly(ctx, pts, cx, cy, 0.52); ctx.stroke(); }
          }
        }
        if (o.spark > 0.01) { ctx.globalAlpha = Math.min(1, o.spark); ctx.drawImage(glow, q.sx - q.sr, q.sy - q.sr, 2 * q.sr, 2 * q.sr); }
      }
      // 剛碎開（黃色是收進來碰到）那一下，瀏海的邊閃一條白光
      const cr = (inward ? bell(t, CUBES_MEET, 0.06) : bell(t, 0.03, 0.06)) * 0.9;
      if (cr > 0.02) {
        const w = pw / 2 + 0.4, r = S.r + 0.4, b = 0.4;
        ctx.save(); ctx.globalAlpha = cr; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.6; ctx.shadowColor = css(T.c); ctx.shadowBlur = 10 * S.k;
        ctx.beginPath(); ctx.moveTo(-w, -nh); ctx.arcTo(-w, b, 0, b, r); ctx.arcTo(w, b, w, -nh, r); ctx.lineTo(w, -nh); ctx.stroke(); ctx.restore();
      }
      ctx.globalAlpha = 1;
    };
  }

  // =====================================================================================
  // 播放
  // =====================================================================================
  const MAKE = { ripple, radiance, aurora: (p, S) => light('aurora', p, S), spotlight: (p, S) => light('spotlight', p, S), ink: (p, S) => light('ink', p, S), stardust, feather, cubes };
  let style = 'ripple', waves = [], shape = null, raf = 0, began = 0, ending = 0, resume = 0, playing = false, covering = false, ticket = 0, frozen = null;
  let restPhase = null, off = false, dimmed = false, shown = null, comets = [], flashes = [];
  const has = (st) => ORDER.includes(st) && (!GLSTYLE.has(st) || glInit() !== false);

  // 瀏海邊緣：瞬間亮起，再慢慢暗下去；往內收的等光到了才亮（NotchWaveWindow.edge）
  function flash(p, st, pk, after, lasting) {
    const el = document.createElement('i'); el.className = 'nedge'; el.dataset.c = p; host.append(el);
    let v, k;
    if (st === 'spotlight') { const t = MEET / lasting; [v, k] = pk === null ? [[0, 0, 0.9, 0.7, 0], [0, t * 0.92, t * 1.25, 0.62, 1]] : [[0, 0.7, 0.9, 0, 0], [0, 0.38, 1 - t * 1.25, 1 - t * 0.92, 1]]; }
    else if (pk !== null) { const t = pk / lasting; [v, k] = [[0, 0.16, 0.48, 1, 0], [0, 0.32 * t, 0.76 * t, t, 1]]; }
    else [v, k] = [[0, 1, 0.85, 0], [0, 0.03, 0.4, 1]];
    flashes.push({ el, anim: el.animate(v.map((o, i) => ({ opacity: o, offset: k[i] })), { duration: lasting * 1000, delay: after * 1000, fill: 'both' }) });
  }
  function draw(t) {
    const S = shape;
    if (S.gl) { gl.viewport(0, 0, glc.width, glc.height); gl.clear(gl.COLOR_BUFFER_BIT); for (const w of waves) w.draw(t - w.start); }
    else { const ctx = S.ctx; ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, c2.width, c2.height); ctx.setTransform(S.k, 0, 0, S.k, S.ox * S.k, S.ph * S.k); for (const w of waves) w.draw(t - w.start, ctx); }
  }
  function tick(now) { raf = 0; if (!playing || frozen !== null) return; draw((now - began) / 1000); raf = requestAnimationFrame(tick); }
  function stop(quiet) {
    ticket++; playing = covering = false; frozen = null;
    cancelAnimationFrame(raf); raf = 0; clearTimeout(ending); clearTimeout(resume);
    flashes.forEach((f) => { f.anim.cancel(); f.el.remove(); }); flashes = []; waves = []; shape = null;
    glc.classList.remove('on'); c2.classList.remove('on');
    if (quiet !== true) sync();
  }
  // phases：依序散哪幾種顏色（急的排前面），一次接一次
  function play(phases, o = {}) {
    phases = phases.filter((p) => TONE[p]);
    if (!phases.length || off || dimmed || document.hidden) return false;
    stop(true);
    const st = has(style) ? style : 'ripple', S = measure(), me = ++ticket;
    const length = Math.max(...phases.map((p, i) => i * gapOf(st) + spanOf(p, st)));
    playing = covering = true; sync();
    // 「減少動態效果」：只在原地亮一下，不爆發
    const quiet = still.matches || !prepare(st);
    const go = () => {
      if (me !== ticket) return;
      phases.forEach((p, i) => flash(p, quiet ? null : st, quiet ? null : peakOf(p, st), i * gapOf(st), spanOf(p, st)));
      // 多久接上呼吸：往外散的在光快散完時；往內收的要等光收進瀏海
      resume = setTimeout(() => { covering = false; sync(); }, (length - 0.15) * 1000);
      ending = setTimeout(stop, (length + 0.05) * 1000);
      if (quiet) return;
      S.gl = GLSTYLE.has(st);
      // 光幕和墨本來就柔，一倍解析度看不出差別，少算四分之三的點（和 App 一樣）
      fit(S.gl ? glc : c2, S, st === 'aurora' || st === 'ink' ? 1 : S.dpr);
      if (!S.gl) S.ctx = c2.getContext('2d');
      waves = phases.map((p, i) => ({ start: i * gapOf(st), draw: MAKE[st](p, S) }));
      shape = S; (S.gl ? glc : c2).classList.add('on');
      began = performance.now() - (o.at || 0) * 1000;
      draw((o.at || 0)); raf = requestAnimationFrame(tick);
    };
    // 羽毛圖還沒畫好的顏色先畫（每個顏色第一次約 0.1 秒）
    if (st === 'feather' && !quiet) Promise.all(phases.map(featherReady)).then(go); else go();
    return true;
  }

  // ---------- 平常：貼著邊緣的呼吸，作業中改成兩個光點繞著轉（NotchGlow）----------
  // 一次只亮一種，依紅、紫、黃的順序；完成的綠色不急，不呼吸（App 的預設）
  function orbit() {
    const S = measure(), r = S.r, w = S.pw / 2, top = -r, bot = S.ph, pts = [[0, top]];
    const arc = (cx, cy, a0) => { for (let i = 0; i <= 6; i++) { const a = a0 + i / 6 * Math.PI / 2; pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); } };
    arc(w - r, top + r, -Math.PI / 2); arc(w - r, bot - r, 0); arc(-w + r, bot - r, Math.PI / 2); arc(-w + r, top + r, Math.PI); pts.push([0, top]);
    let L = 0; const at = pts.map((q, i) => (i ? (L += Math.hypot(q[0] - pts[i - 1][0], q[1] - pts[i - 1][1])) : 0));
    const frames = pts.map(([x, y], i) => ({ transform: `translate(${x.toFixed(2)}px,${y.toFixed(2)}px)`, offset: at[i] / L }));
    // 轉一圈幾秒：照速度算（每秒 85 點），太急或太慢都不要。尾巴不到三分之一圈，一顆顆越來越小、越來越淡
    const lap = clamp(L / 85, 3.2, 6), big = 26, tail = Math.min(L * 0.3, 130), count = clamp(Math.floor(tail / 6), 10, 24);
    for (const half of [0, 0.5]) for (let i = 0; i < count; i++) {
      const back = i / count, el = document.createElement('i'), size = big * (1 - 0.4 * back);
      el.className = 'ncomet'; el.style.cssText = `width:${size}px;height:${size}px;margin:${-size / 2}px;opacity:${i ? 0.42 * Math.pow(1 - back, 1.6) : 0.95}`;
      restBox.append(el); comets.push(el);
      el.animate(frames, { duration: lap * 1000, iterations: Infinity, iterationStart: (2 - half - tail * back / L) % 1 });
    }
  }
  function sync() {
    const p = off || dimmed || covering || restPhase === 'done' ? null : restPhase;
    if (p === shown) return;
    const fresh = shown === null; shown = p;
    comets.forEach((c) => c.remove()); comets = [];
    // 光波要接手時立刻消失，舊的光暈才不會留在畫面上慢慢淡掉
    restBox.style.transition = p ? (fresh ? 'opacity .5s' : 'none') : covering ? 'none' : 'opacity .2s';
    restBox.style.opacity = p ? 1 : 0;
    if (!p) return;
    restEdge.dataset.c = p; restBox.dataset.c = p;
    restEdge.className = 'nedge ' + (p === 'work' ? 'orbit' : 'breath');
    if (p === 'work' && !still.matches) orbit();
  }
  addEventListener('resize', () => { if (shown === 'work') { shown = null; sync(); } if (playing) stop(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && playing) stop(); });

  // 頁面閒下來先把預設的光波準備好（編譯著色器、算貼圖），第一次散光才不會頓一下
  (window.requestIdleCallback || setTimeout)(() => { if (!still.matches) prepare(style); }, { timeout: 1200 });

  window.Glow = {
    get style() { return style; },
    set style(k) { if (has(k)) { style = k; if (!still.matches) prepare(k); } },
    has, play, stop,
    get playing() { return playing; },
    span: (p) => spanOf(p, has(style) ? style : 'ripple'),
    rest(p) { restPhase = p; sync(); },
    hide(v) { off = !!v; host.classList.toggle('off', off); if (off && playing) stop(); else sync(); },
    dim(v) { dimmed = !!v; host.classList.toggle('dim', dimmed); if (dimmed && playing) stop(); else sync(); },
    // 檢查用：停在某一刻（秒）；量一格要畫多久（毫秒）
    _seek(t) { if (!playing || !shape) return false; frozen = t; cancelAnimationFrame(raf); clearTimeout(ending); clearTimeout(resume); draw(t); flashes.forEach((f) => { f.anim.pause(); f.anim.currentTime = t * 1000; }); return true; },
    _cost(t, n = 12) { if (!shape) return -1; const a = performance.now(); for (let i = 0; i < n; i++) draw(t); if (shape.gl) { const px = new Uint8Array(4); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); } else shape.ctx.getImageData(0, 0, 1, 1); return (performance.now() - a) / n; },
  };
})();
