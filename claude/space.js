// 視窗漩渦：原生 WebGL2，不用任何函式庫。
// 幾十張「視窗」是同一批卡片，依頁面位置排成三種隊形：漩渦（收成看板）、色牆、App 圖示。
(() => {
  const COLOR = {
    block: [1.0, 0.27, 0.23], ask: [0.66, 0.45, 1.0], work: [1.0, 0.71, 0.1],
    done: [0.2, 0.8, 0.42], idle: [0.55, 0.57, 0.62],
  };
  const INK = [0.035, 0.037, 0.045];
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const mix = (a, b, k) => a + (b - a) * k;
  const smooth = (a, b, v) => { const k = clamp((v - a) / (b - a)); return k * k * (3 - 2 * k); };
  const mix3 = (a, b, k) => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)];
  const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };

  const CARD_VS = `#version 300 es
  layout(location=0) in vec2 corner;
  layout(location=1) in vec3 iPos; layout(location=2) in vec3 iRot; layout(location=3) in vec2 iSize;
  layout(location=4) in vec4 iColor; layout(location=5) in vec4 iA; layout(location=6) in vec3 iB; layout(location=7) in float iZ;
  uniform vec3 uView; uniform mat3 uCam; uniform float uSolid, uBias;
  out vec2 vP; out vec2 vHalf; out vec4 vColor; out vec4 vA; out vec3 vB;
  void main(){
    vHalf = iSize*.5;
    // 實心的那一塊往內縮到圓角和反鋸齒都碰不到的地方；uSolid 是一個裝置像素有多大
    vec2 ext = uSolid>0. ? max(vHalf-iB.z*.3-3.*uSolid*max(1.-iPos.z/uView.z, .05), 0.) : vHalf+46.;
    vP = corner*ext;
    vec3 s=sin(iRot), c=cos(iRot), p=vec3(vP,0.);
    p = vec3(p.x, c.x*p.y, s.x*p.y);
    p = vec3(c.y*p.x+s.y*p.z, p.y, -s.y*p.x+c.y*p.z);
    p = vec3(c.z*p.x-s.z*p.y, s.z*p.x+c.z*p.y, p.z);
    p = uCam*(p+iPos);
    float w = (uView.z-p.z)/uView.z;
    gl_Position = vec4(p.x/(uView.x*.5), p.y/(uView.y*.5), (iZ+uBias)*w, w);   // 深度只記「誰疊在誰上面」，和遠近無關
    vColor=iColor; vA=iA; vB=iB;
  }`;
  // iColor = 顏色＋透明度；iA = 亮燈、變成看板列、明暗、光暈；iB = 材質格、深色視窗、圓角
  const CARD_FS = (solid) => `#version 300 es
  ${solid ? '#define SOLID' : ''}
  precision highp float;
  in vec2 vP; in vec2 vHalf; in vec4 vColor; in vec4 vA; in vec3 vB;
  uniform sampler2D uAtlas; uniform vec2 uCells;
  out vec4 o;
  float box(vec2 p, vec2 b, float r){ vec2 q=abs(p)-b+r; return length(max(q,0.))+min(max(q.x,q.y),0.)-r; }
  void main(){
    float d = box(vP, vHalf, vB.z), aa = max(fwidth(d), .0001);
    float in_ = clamp(.5-d/aa, 0., 1.);
    vec2 uv = vP/(vHalf*2.)+.5; uv.y = 1.-uv.y;
    vec2 cell = vec2(mod(vB.x, uCells.x), floor(vB.x/uCells.x));
    vec2 g = clamp(uv, .004, .996);
    vec3 t = texture(uAtlas, (cell+g)/uCells).rgb;
    float lum = t.r, ink = abs(lum-mix(.94,.085,vB.y));
    vec3 paper = t*vA.z;
    float soft = step(vA.w, -.5), lamp = max(vA.w, 0.);
    vec3 litc = vColor.rgb*(1.-mix(.82,.10,soft)*smoothstep(.08,.8,ink))*mix(1.,vA.z,.35);
    float u = vA.y<0. ? 1.-uv.x : uv.x, row = abs(vA.y);   // 負的＝這張轉了半圈進來，左右對調才會和看板同一邊亮
    vec3 rowc = mix(vec3(.085,.093,.115), vColor.rgb, .42*(1.-smoothstep(0.,.75,u))+.06);
    float left = (u*vHalf.x*2.);
    rowc = mix(vColor.rgb, rowc, smoothstep(6.,7.5,left));
    vec3 col = mix(mix(paper, litc, vA.x), rowc, row);
    col += (1.-smoothstep(0.,1.6,abs(d+1.)))*mix(vec3(.10),vColor.rgb*.35,vA.x)*vA.z*(1.-row*.4);
  #ifdef SOLID
    o = vec4(col, 1.);
  #else
    float od = max(d,0.);
    vec3 glow = vColor.rgb*lamp*(exp(-od/15.)*.55+exp(-od/5.)*.25)*smoothstep(46.,30.,od);
    float sh = .42*exp(-od/13.)*smoothstep(46.,24.,od)*(1.-row);
    o = vec4(mix(glow, col, in_), mix(sh, 1., in_))*vColor.a;
    if(o.a<.002 && dot(glow,vec3(1.))<.002) discard;
  #endif
  }`;
  const BG_VS = `#version 300 es
  layout(location=0) in vec2 corner; out vec2 v; void main(){ v=corner*.5+.5; gl_Position=vec4(corner,.9999,1.); }`;   // 放在最底層
  // 底色，加上視窗收光之後露出來的桌面：和看板的桌布（page.html 的 .wallpic）是同一片山，uDawn 0＝夜裡、1＝和桌布一樣亮。
  // 山的輪廓直接取自那張桌布（uHill：每一格是四層山在那個位置的高度），所以看板的桌布淡入時對得準。座標也照桌布：寬 1600、高 1000，貼齊底部
  // uText＝那一幕文字的上緣和半寬：文字後面不放星星，免得看起來像多出來的標點
  // uSky＝濃度、露出來的半徑（從瀏海往外）、天亮的程度；uFit＝桌布的倍率、桌面高度、一個裝置像素有多大
  const BG_FS = `#version 300 es
  precision highp float; in vec2 v; out vec4 o;
  uniform vec3 uView, uInk, uSky, uFit; uniform vec2 uO, uPar, uText; uniform float uT; uniform sampler2D uHill;
  float h1(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
  float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y); }
  vec4 hill(float x){ x=clamp(x*.5,0.,799.99); int i=int(x); return mix(texelFetch(uHill,ivec2(i,0),0),texelFetch(uHill,ivec2(i+1,0),0),fract(x)); }
  vec3 ramp(float y, vec3 a, vec3 b, vec3 c){ return y<450. ? mix(a,b,y/450.) : mix(b,c,clamp((y-450.)/270.,0.,1.)); }
  // 一格最多一顆星，大小和亮度都不一樣，各自慢慢閃
  float star(vec2 p, float cell, float keep, float size){
    vec2 i=floor(p/cell); float k=h1(i+3.7); if(k>keep) return 0.;
    vec2 c=(i+.2+.6*vec2(h1(i+11.3),h1(i+27.9)))*cell; float m=h1(i+51.1);
    return smoothstep(size*(.55+m*.75)+uFit.z*.5, 0., distance(p,c))*(.35+.65*m*m)*(.72+.28*sin(uT*(.6+m*1.6)+k*400.));
  }
  vec3 land(vec2 p){
    float day=uSky.z, s=uFit.x; vec2 q=vec2((p.x-uView.x*.5)/s+800., 1000.-(uFit.y-p.y)/s);
    float hx=q.x; vec4 H=vec4(hill(hx+uPar.x*8.).x, hill(hx+uPar.x*15.).y, hill(hx+uPar.x*25.).z, hill(hx+uPar.x*38.).w)+uPar.y*vec4(3.,6.,10.,16.);
    float top=min(min(H.x,H.y),min(H.z,H.w));
    vec3 c=mix(ramp(q.y,vec3(.031,.063,.125),vec3(.063,.145,.259),vec3(.157,.325,.427)), ramp(q.y,vec3(.055,.102,.169),vec3(.114,.227,.325),vec3(.231,.408,.502)), day);
    float g=distance(q,vec2(mix(800.,1060.,day),mix(700.,640.,day)))/760.;   // 山後面的光
    vec3 sun=g<.4 ? mix(vec3(.663,.804,.839),vec3(.435,.627,.698),g/.4) : vec3(.435,.627,.698);
    c=mix(c, sun, (g<.4 ? mix(.75,.35,g/.4) : .35*max(1.-(g-.4)/.6,0.))*mix(.34,1.,day));
    if(day<.99 && q.y<top+2.){
      vec2 r=mat2(.86,.51,-.51,.86)*(q-800.)*.004;   // 銀河：斜斜一條淡淡的亮帶
      float band=exp(-pow((r.y+1.5)*1.35,2.)), dust=noise(r*2.1+4.)*.40+noise(r*5.3)*.26+noise(r*13.1)*.20+noise(r*31.)*.14, high=smoothstep(690.,430.,q.y);
      float open=1.-smoothstep(uText.x-24.,uText.x,p.y)*smoothstep(uText.y+40.,uText.y,abs(p.x-uView.x*.5));
      c+=(1.-day)*high*(vec3(.15,.19,.28)*band*(.25+dust)*dust
        +vec3(.80,.88,1.)*open*(star(p,30.,.10+band*.34,.85)*.75+star(p+71.,88.,.36,1.5)));
    }
    float px=s/uFit.z;
    vec4 on=clamp((q.y-H)*px+.5,0.,1.), k=clamp((q.y-vec4(527.5,652.6,753.8,853.6))/(1000.-vec4(527.5,652.6,753.8,853.6)),0.,1.);
    vec3 m=vec3(.35,.56,.66)*(1.-day)*(.55+.45*noise(vec2(q.x*.0045-uT*.035,q.y*.012+uT*.01)));   // 山谷裡慢慢飄的霧，只有夜裡有
    c=mix(c, mix(mix(vec3(.125,.259,.349),vec3(.075,.176,.247),k.x), mix(vec3(.294,.482,.573),vec3(.184,.337,.424),k.x), day)+m*.20*exp(-max(H.y-q.y,0.)/46.), on.x);
    c=mix(c, mix(mix(vec3(.078,.184,.263),vec3(.043,.114,.169),k.y), mix(vec3(.192,.353,.447),vec3(.110,.224,.302),k.y), day)+m*.16*exp(-max(H.z-q.y,0.)/52.), on.y);
    c=mix(c, mix(mix(vec3(.047,.125,.188),vec3(.027,.075,.114),k.z), mix(vec3(.114,.235,.322),vec3(.059,.137,.200),k.z), day)+m*.11*exp(-max(H.w-q.y,0.)/58.), on.z);
    return mix(c, mix(mix(vec3(.031,.086,.133),vec3(.016,.043,.071),k.w), mix(vec3(.067,.153,.216),vec3(.035,.082,.125),k.w), day), on.w);
  }
  void main(){
    vec2 p=vec2(v.x,1.-v.y)*uView.xy; vec3 c=uInk;
    float a=uSky.x*smoothstep(0.,-70.,distance(p,uO)-uSky.y);
    if(a>.001) c=mix(c,land(p),a);
    o=vec4(c,1.);
  }`;
  const STREAK_VS = `#version 300 es
  layout(location=0) in vec2 corner; layout(location=1) in vec4 iS;
  uniform vec3 uView; uniform float uT, uWarp; uniform vec2 uO; out float vF; out float vE;
  void main(){
    float span=5200., D=uView.z, z=mod(iS.z*span+uT, span)-span+D*.8;
    float len=40.+uWarp*1500.;
    vec2 c=vec2(cos(iS.x),sin(iS.x))*iS.y*max(uView.x,uView.y);
    float w0=max((D-z)/D,.05), w1=(D-(z-len))/D;
    vec2 a=c/w0, b=c/w1, dir=normalize(a-b+1e-4), n=vec2(-dir.y,dir.x);
    vec2 p=mix(b,a,corner.y*.5+.5)+n*corner.x*(iS.w*.9/w0+.35);
    gl_Position=vec4((p+uO)/(uView.xy*.5),.9999,1.);
    vE=corner.x; vF=(corner.y*.5+.5)*smoothstep(-span+D,-span*.45,z);
  }`;
  const STREAK_FS = `#version 300 es
  precision highp float; in float vF; in float vE; uniform float uWarp; uniform vec3 uTint; out vec4 o;
  void main(){ float a=vF*(1.-vE*vE)*clamp(uWarp*1.6,0.,1.); o=vec4(uTint*a, 0.); }`;
  const HASH = 'float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233))+uSeed)*43758.5453); }';
  // 放射模糊：一邊取樣，一邊依遠近偏紅偏藍。糊的東西用一半大小的畫面算就夠，看不出差別
  const BLUR_FS = `#version 300 es
  precision highp float; in vec2 v; out vec4 o;
  uniform sampler2D uTex; uniform float uWarp, uSeed; uniform vec3 uView; uniform vec3 uC; uniform vec4 uUse;
  ${HASH}
  void main(){
    vec2 d=v-uC.xy, c=d*uC.z; float r2=dot(c,c);
    vec2 q=uC.xy+d*(1.-uWarp*.22*r2);
    vec3 col=vec3(0.), tot=vec3(0.); float j=h(v*uView.xy);
    for(int i=0;i<11;i++){
      float k=(float(i)+j)/11.; vec2 s=c*uWarp*.19*k*(.25+r2*2.6);
      vec3 w=vec3(.25+k*1.5, 1., 1.75-k*1.5); col+=texture(uTex,clamp((q-s)*uUse.xy,vec2(0.),uUse.zw)).rgb*w; tot+=w;
    }
    o=vec4(col/tot,1.);
  }`;
  // uUse＝這一格實際畫到多大（占整張的比例）和取樣的上限；uBoom＝震波半徑、閃光、整體濃淡；uShake＝畫面震動（px）
  const POST_FS = `#version 300 es
  precision highp float; in vec2 v; out vec4 o;
  uniform sampler2D uTex, uBlur; uniform float uWarp, uSeed; uniform vec3 uView, uBoom, uC; uniform vec4 uUse; uniform vec2 uShake;
  ${HASH}
  void main(){
    vec2 u=v-uShake/uView.xy, m=u-uC.xy, c=m*uC.z; float r2=dot(c,c);
    vec3 col=texture(uTex,clamp((uC.xy+m*(1.-uWarp*.22*r2))*uUse.xy,vec2(0.),uUse.zw)).rgb;
    if(uWarp>=.012){   // 拖影不到一個像素的地方（畫面中間）留著清楚的，其他換成模糊的
      float len=length(c*uView.xy)*uWarp*.19*(.25+r2*2.6); col=mix(col,texture(uBlur,u).rgb,smoothstep(.5,2.5,len));
    }
    if(uBoom.z>.002){
      float V=max(uView.x,uView.y), d=length((v-uC.xy)*uView.xy), e=(d-.5*V*uBoom.x)/uBoom.x;
      float ring=e>0. ? .55*(1.-smoothstep(-60.,60.,e)) : max(.35*smoothstep(-90.,90.,e), smoothstep(-3.6,-2.8,e));
      float g=d/(V*1.4142), flash=(g<.14 ? mix(1.,.25,g/.14) : .25*(1.-smoothstep(.14,.46,g)))*uBoom.y;
      col=1.-(1.-col)*(1.-ring*uBoom.z)*(1.-flash*uBoom.z);
    }
    col+=(h(v*uView.xy+3.)-.5)*.022;
    o=vec4(col,1.);
  }`;

  // 視窗貼圖：純灰階，這樣「不亮燈就看不出狀態」
  function atlas(titles, stale, tabs) {
    const cw = 512, ch = 340, nx = 4, ny = 5;
    const cv = document.createElement('canvas'); cv.width = cw * nx; cv.height = ch * ny;
    const g = cv.getContext('2d');
    const sans = '-apple-system,"PingFang TC","Noto Sans TC",sans-serif';
    const dark = [];
    // 標題放不下時用刪節號截短。別的語言的標題比中文長很多，交給 fillText 的最大寬度會把字壓扁
    const fit = (t, w) => { if (g.measureText(t).width <= w) return t; let s = t; while (s.length > 1 && g.measureText(s + '…').width > w) s = s.slice(0, -1); return s.trimEnd() + '…'; };
    for (let i = 0; i < nx * ny; i++) {
      const x = (i % nx) * cw, y = Math.floor(i / nx) * ch, kind = i % 4, title = titles[i % titles.length];
      const D = kind === 1 || i % 7 === 5; dark.push(D ? 1 : 0);
      const px = (v) => `rgb(${v},${v},${v})`;
      const P = D ? { bg: 22, bar: 40, ink: 225, dim: 110, fill: 48 } : { bg: 240, bar: 222, ink: 24, dim: 150, fill: 218 };
      let s = i * 7 + 3; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
      for (let w = 0; w < 5; w++) rnd();
      g.save(); g.beginPath(); g.rect(x, y, cw, ch); g.clip(); g.translate(x, y);
      g.fillStyle = px(P.bg); g.fillRect(0, 0, cw, ch);
      g.fillStyle = px(P.bar); g.fillRect(0, 0, cw, 46);
      g.fillStyle = px(P.dim); for (let k = 0; k < 3; k++) { g.beginPath(); g.arc(24 + k * 20, 23, 6, 0, 7); g.fill(); }
      g.fillStyle = px(P.ink); g.font = `600 21px ${sans}`; g.textBaseline = 'middle'; if (kind !== 1) g.fillText(fit(title, 390), 94, 24);
      const line = (lx, ly, w, h = 9, c = P.dim) => { g.fillStyle = px(c); g.beginPath(); g.roundRect(lx, ly, w, h, h / 2); g.fill(); };
      if (kind === 0) {
        g.fillStyle = px(D ? 30 : 230); g.fillRect(0, 46, 158, ch);
        g.font = `500 15px ${sans}`;
        for (let k = 0; k < 8; k++) {
          if (k === 2) { g.fillStyle = px(P.fill - 12); g.beginPath(); g.roundRect(8, 60 + k * 34 - 4, 142, 30, 7); g.fill(); }
          g.fillStyle = px(k === 2 ? P.ink : P.dim); g.fillText(fit(stale[(i + k) % stale.length], 126), 18, 71 + k * 34);
        }
        g.fillStyle = px(P.fill); g.beginPath(); g.roundRect(290, 66, 200, 46, 14); g.fill();
        line(306, 84, 150, 9, P.ink);
        for (let k = 0; k < 6; k++) line(184, 136 + k * 22, 120 + rnd() * 180);
        g.strokeStyle = px(P.dim); g.lineWidth = 2; g.beginPath(); g.roundRect(184, 284, 306, 38, 12); g.stroke();
      } else if (kind === 1) {
        // 瀏覽器：分頁列、網址列，底下是一段對話
        const names = tabs && tabs.length ? tabs : titles;
        g.font = `500 16px ${sans}`;
        for (let k = 0; k < 3; k++) {
          const tx = 92 + k * 136, on = k === i % 3;
          if (on) { g.fillStyle = px(P.bg); g.beginPath(); g.roundRect(tx, 8, 130, 38, [10, 10, 0, 0]); g.fill(); }
          g.fillStyle = px(on ? P.ink : P.dim); g.fillText(fit(names[(i + k) % names.length], 104), tx + 14, 27);
        }
        g.fillStyle = px(P.fill); g.beginPath(); g.roundRect(20, 56, cw - 40, 28, 14); g.fill();
        line(40, 66, 130 + rnd() * 60, 8);
        g.fillStyle = px(P.fill); g.beginPath(); g.roundRect(252, 104, 238, 44, 14); g.fill(); line(270, 121, 130 + rnd() * 60, 9, P.ink);
        for (let k = 0; k < 5; k++) line(28, 172 + k * 22, 200 + rnd() * 230);
        g.strokeStyle = px(P.dim); g.lineWidth = 2; g.beginPath(); g.roundRect(28, 288, cw - 56, 36, 12); g.stroke();
      } else if (kind === 2) {
        // 文件：標題、幾行內文、一張表格
        line(40, 72, 190 + rnd() * 130, 14, P.ink);
        for (let k = 0; k < 4; k++) line(40, 106 + k * 22, 290 + rnd() * 140);
        g.strokeStyle = px(P.dim); g.lineWidth = 1.5;
        for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) { g.strokeRect(40 + c * 144, 204 + r * 30, 144, 30); line(52 + c * 144, 215 + r * 30, 40 + rnd() * 70, 8, r ? P.dim : P.ink); }
      } else {
        for (let k = 0; k < 3; k++) {
          const yy = 66 + k * 84;
          g.fillStyle = px(P.fill); g.beginPath(); g.roundRect(k % 2 ? 24 : 190, yy, 298, 66, 16); g.fill();
          line((k % 2 ? 24 : 190) + 18, yy + 18, 150 + rnd() * 100, 10, P.ink); line((k % 2 ? 24 : 190) + 18, yy + 40, 90 + rnd() * 110);
        }
      }
      g.restore();
    }
    return { cv, nx, ny, dark };
  }

  // 收成看板的進度 p：0→SUCK 吸進去，SUCK→BURST 停一拍，BURST→1 彈出來排好
  const SUCK = 0.4, BURST = 0.6;
  function create(canvas, opt) {
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
    if (!gl) return null;
    // 先把所有著色器都送去編譯，再一起等結果：瀏覽器會同時編，第一次打開比較快
    const prog = (vs, fs) => {
      const p = gl.createProgram(), sh = [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].map(([type, src]) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s); return s; });
      gl.linkProgram(p); return { p, sh, u: {} };
    };
    const card = prog(CARD_VS, CARD_FS(false)), core = prog(CARD_VS, CARD_FS(true)), bg = prog(BG_VS, BG_FS), streak = prog(STREAK_VS, STREAK_FS), blur = prog(BG_VS, BLUR_FS), post = prog(BG_VS, POST_FS);
    for (const { p, sh, u } of [card, core, bg, streak, blur, post]) {
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(sh.map((s) => gl.getShaderInfoLog(s)).join('') + gl.getProgramInfoLog(p));
      for (let i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) { const a = gl.getActiveUniform(p, i); u[a.name] = gl.getUniformLocation(p, a.name); }
    }
    const quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

    const small = innerWidth < 700;
    const N = small ? 45 : 72, REDS = small ? 4 : 5, F = 20;
    const buf = new Float32Array(N * F * 2);   // 前半：實心的（由前往後）；後半：全部（由後往前）
    const vao = (attrs, stride, b, start = 0) => {
      const v = gl.createVertexArray(); gl.bindVertexArray(v);
      gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      if (b) {
        gl.bindBuffer(gl.ARRAY_BUFFER, b); let off = start;
        attrs.forEach((n, i) => { gl.enableVertexAttribArray(i + 1); gl.vertexAttribPointer(i + 1, n, gl.FLOAT, false, stride * 4, off * 4); gl.vertexAttribDivisor(i + 1, 1); off += n; });
      }
      return v;
    };
    const ibuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, ibuf); gl.bufferData(gl.ARRAY_BUFFER, buf.byteLength, gl.DYNAMIC_DRAW);
    const ATTR = [3, 3, 2, 4, 4, 3, 1], vCore = vao(ATTR, F, ibuf), vCard = vao(ATTR, F, ibuf, N * F), vQuad = vao([], 0, null);
    const SN = small ? 120 : 240, sdata = new Float32Array(SN * 4);
    for (let i = 0; i < SN; i++) sdata.set([halton(i + 1, 2) * 6.2832, 0.06 + halton(i + 1, 3) * 0.9, halton(i + 1, 5), 0.5 + halton(i + 1, 7) * 1.6], i * 4);
    const sbuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, sbuf); gl.bufferData(gl.ARRAY_BUFFER, sdata, gl.STATIC_DRAW);
    const vStreak = vao([4], 4, sbuf);

    const A = atlas(opt.titles, opt.stale, opt.tabs);
    const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, A.cv);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, 3); gl.generateMipmap(gl.TEXTURE_2D);
    const af = gl.getExtension('EXT_texture_filter_anisotropic'); if (af) gl.texParameterf(gl.TEXTURE_2D, af.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    // 山的輪廓：沿著桌布四條路徑量一遍，換成每隔 2 單位一格的高度
    const hill = new Float32Array(801 * 4), htex = gl.createTexture();
    (opt.hills || []).forEach((path, n) => {
      const len = path.getTotalLength(), pts = []; for (let i = 0; i <= 900; i++) { const q = path.getPointAtLength(len * i / 900); if (q.y < 999 && (!pts.length || q.x > pts[pts.length - 1].x + 0.5)) pts.push(q); }
      for (let i = 0, k = 0; i <= 800; i++) { const x = i * 2; while (k < pts.length - 2 && pts[k + 1].x < x) k++; const a = pts[k], b = pts[k + 1]; hill[i * 4 + n] = mix(a.y, b.y, clamp((x - a.x) / (b.x - a.x))); }
    });
    gl.bindTexture(gl.TEXTURE_2D, htex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 801, 1, 0, gl.RGBA, gl.FLOAT, hill);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    const ftex = gl.createTexture(), fbo = gl.createFramebuffer(), zbuf = gl.createRenderbuffer(), btex = gl.createTexture(), bfbo = gl.createFramebuffer();

    const order = ['done', 'work', 'done', 'work', 'done', 'ask', 'work', 'done', 'work', 'done'];
    const cards = []; for (let i = 0; i < N; i++) {
      const isRed = i % Math.floor(N / REDS) === 3 && i / Math.floor(N / REDS) < REDS;
      const u = halton(i + 1, 2), v = halton(i + 1, 3), w = halton(i + 1, 5);
      const far = !isRed && i % 3 === 0;
      const z = isRed ? -260 + v * 240 : far ? -2400 + u * 1100 : -700 + u * 900;
      cards.push({
        i, state: isRed ? 'block' : order[i % 10], a0: i * 2.39996 + w * 0.4, z,
        r: isRed ? 0.82 + w * 0.1 : far ? 0.25 + w * 0.8 : 0.9 + v * 0.32 + Math.max(0, z) / 900,
        spin: far ? 0.5 : 0.8 + w * 0.5, rx: (v - 0.5) * 0.7, ry: (w - 0.5) * 0.9, rz: (u - 0.5) * 0.55,
        s: 0.85 + w * 0.45, tex: (i * 7) % (A.nx * A.ny), ph: w * 6.28, delay: halton(i + 1, 7),
        lit: 0, dx: 0, dy: 0, found: 0, sx: 0, sy: 0, hover: 0,
      });
    }
    const lightTex = A.dark.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0);   // 色牆上點名的視窗一律用淺色，才不會和黑色大字混在一起
    // 每一列由哪一張代表：最晚出發的那張，往定位退的時候一直在最前面
    const leadOf = {}, leads = (L) => leadOf[L] ||= Array.from({ length: L }, (_, r) => { const g = cards.filter((c) => c.i % L === r); return { i: g.reduce((a, b) => (b.delay > a.delay ? b : a), g[0] || { i: -1 }).i, n: g.length }; });
    const idx = cards.map((_, i) => i), zkey = new Float32Array(N);
    let W = 1, H = 1, D = 1, dpr = 1, quality = 1, slots = [];

    function resize() {
      W = canvas.clientWidth || innerWidth; H = canvas.clientHeight || innerHeight; D = H / 2 / Math.tan(0.46);
      dpr = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(6.2e6 / (W * H)));
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      const target = (t, f, w, h) => {
        gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      };
      target(btex, bfbo, Math.ceil(canvas.width / 2), Math.ceil(canvas.height / 2)); target(ftex, fbo, canvas.width, canvas.height);
      gl.bindRenderbuffer(gl.RENDERBUFFER, zbuf); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, canvas.width, canvas.height);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, zbuf);
      // 色牆的位置：少數派（紅、紫）放在看得清楚的上半部，其他填滿
      let cols = 5, miss = 1e9;
      for (let c = 4; c <= 12; c++) { const m = Math.abs(Math.ceil(N / c) * (W / (c - 1.6)) * 0.69 - H * 1.15); if (m < miss) { miss = m; cols = c; } }
      const rows = Math.ceil(N / cols), step = W / (cols - 1.6);
      const all = []; for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) all.push({ w: step, c: c - (cols - 1) / 2, r: r - (rows - 1) / 2, k: ((c * 37 + r * 61) % 17) / 17 });
      const good = (s) => {
        const ny = (s.r * step * 0.69) / (H / 2), side = s.c > cols * 0.12;   // 右上是燈號、右中是說明框，都避開
        return (Math.abs(s.c) < cols * 0.38 && ny > -0.6 && ny < -0.02 && !(side && (ny < -0.42 || ny > -0.2)) ? 0 : Math.abs(ny) > 1.05 ? 2 : 1) + s.k;
      };
      all.sort((a, b) => good(a) - good(b));
      const rank = { block: 0, ask: 1, work: 2, done: 2 };
      slots = []; [...cards].sort((a, b) => rank[a.state] - rank[b.state] || a.i - b.i).forEach((c, n) => { slots[c.i] = all[n]; });
    }

    const ptr = { x: -9999, y: -9999, sx: -9999, sy: -9999, on: false };
    let warp = 0, kick = 0, travel = 0, camx = 0, camy = 0, slow = 0, frames = 0, last = 0, limit = 0.0195, trial = 0, full = 1;

    // scene：{mode, p, rows, k, slot, build, hunt, intro, sky:{a 濃度, hit 撞進瀏海後過了幾秒（-1＝早就露出來了）, dawn 天亮的程度, h 桌面高度, text 文字的上緣和半寬}}
    function frame(t, dt, sc) {
      const cw = opt.reduced ? 0 : 1;
      const sinkK = sc.mode === 'hero' && sc.sink ? smooth(0.02, 0.22, sc.p) * (1 - smooth(0.8, 1, sc.p)) : 0, sOx = sinkK ? (sc.sink.x - W / 2) * sinkK : 0, sOy = sinkK ? (H / 2 - sc.sink.y) * sinkK : 0;
      kick *= Math.exp(-dt * 3.2);
      const wantWarp = cw * clamp(kick + (sc.warp || 0), 0, 1.2); warp += (wantWarp - warp) * (1 - Math.exp(-dt * (sc.snap ? 45 : 14)));
      travel += dt * (60 + warp * 5200) * cw * (sc.dir || 1);
      const fd = sc.mode === 'hero' ? sc.field : null;   // 手機直立：視窗集中在標題和按鈕中間那一塊
      const px = ptr.on ? ptr.x : W * (0.5 + 0.36 * Math.cos(t * 0.5)), py = ptr.on ? ptr.y : fd ? H / 2 - fd.cy + fd.ry * 0.8 * Math.sin(t * 0.77) : H * (0.5 + 0.36 * Math.sin(t * 0.77));
      if (ptr.sx < -999) { ptr.sx = px; ptr.sy = py; }
      const f = 1 - Math.exp(-dt * 11); ptr.sx += (px - ptr.sx) * f; ptr.sy += (py - ptr.sy) * f;
      const free = sc.mode === 'hero' ? 1 - smooth(0.1, 0.7, sc.p) : sc.mode === 'states' ? 0.6 : 0;
      camx += ((ptr.sx / W - 0.5) * 0.16 * free * cw - camx) * f; camy += ((ptr.sy / H - 0.5) * 0.12 * free * cw - camy) * f;
      const T = opt.reduced ? 8 : t, R = Math.max(120, Math.min(W, H) * 0.2), found = [];

      for (const c of cards) {
        let x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, w = 300, h = 200, lit = 0, row = 0, bright = 1, alpha = 1, glow = 0, rad = 12, col = COLOR[c.state], push = 1, edge = 1;
        if (sc.mode === 'hero') {
          const a = c.a0 + T * 0.035 * c.spin, per = (D - c.z) / D, portrait = W < H;
          z = c.z;
          if (fd && c.z > -1200) {
            // 近的視窗各繞各的橢圓，鋪滿中間那一塊，手指點得到；深度收窄，最前面的才不會一張就蓋掉半個畫面
            // 紅的排在最上層：沒照到時和別人一樣是灰的，但不會整張被壓在底下點不到
            z = c.state === 'block' ? c.z * 0.25 + 40 : c.z * 0.6 - 150; const pz = (D - z) / D, rho = Math.sqrt((c.i + 0.5) / N);
            x = Math.cos(a) * rho * fd.rx * pz; y = (fd.cy + Math.sin(a) * rho * fd.ry) * pz;
          } else if (fd) { x = Math.cos(a) * c.r * 0.6 * W * per; y = Math.sin(a) * c.r * 0.52 * H * per; }   // 遠的當背景，散在整個畫面
          else if (portrait) {
            const ss = Math.sin(a); x = Math.cos(a) * 1.2 * W / 2 * per; edge = smooth(0.01, 0.16, Math.abs(ss));   // 上下兩群，換邊時淡出
            y = (ss < 0 ? -1 : 1) * (c.z < -1200 ? 0.2 + 0.8 * Math.abs(ss) : (small ? 0.63 : 0.56) + 0.4 * Math.abs(ss)) * H / 2 * per;
          } else { x = Math.cos(a) * c.r * W / 2 * per; y = Math.sin(a) * c.r * H / 2 * per; }
          y += Math.sin(T * 0.5 + c.ph) * 10;
          const k = fd ? clamp(W / 960, 0.38, 0.7) : small ? 0.6 : clamp(W / 1440, portrait ? 0.95 : 0.7, 1.35); w = 300 * c.s * k; h = 200 * c.s * k;
          rx = c.rx + Math.sin(T * 0.3 + c.ph) * 0.06; ry = c.ry + Math.cos(T * 0.27 + c.ph) * 0.08; rz = c.rz;
          bright = mix(0.1, 1, smooth(-2300, -250, c.z));
          // 吸入：前一半幾乎凝住、慢慢往外鼓（蓄力），後一半才猛然被吸走；大家同時撞進中間，最快的一刻就是撞上的那一刻
          // 彈出：前 0.2 秒衝完大半路程，剩下的時間慢慢飄到定位，由上往下一列接一列
          const u = clamp(sc.p / SUCK), from = 0.5 + c.delay * 0.12, q = clamp((u - from) / (1 - from)), e1 = Math.pow(q, 4), wind = smooth(0, 0.6, u); alpha = mix(edge, 1, clamp(u * 3));
          const line = sc.rows.length ? c.i % sc.rows.length : 0, s2 = clamp((clamp((sc.p - BURST) / (1 - BURST)) * 1.7 - line * 0.03 - c.delay * 0.03) / 1.25), e2 = s2 >= 1 ? 1 : 1 - Math.pow(2, -20 * s2) * 0.85 - Math.pow(2, -8 * s2) * 0.15;
          if (sc.intro < 1) {
            const n = clamp(sc.intro * 1.5 - c.delay * 0.5), e = 1 - Math.pow(1 - n, 4);
            x *= e; y *= e; z = mix(-5200, z, e); rz += (1 - e) * 4; alpha *= smooth(0, 0.25, n);
          }
          if (u > 0) {
            const sh = mix(1, 0.1, e1 * e1);   // 越靠近中間越小
            x *= 1 + wind * 0.09; y *= 1 + wind * 0.09; z += wind * 90; w *= sh; h *= sh;
            const core = e1 * e1 * e1 * (1 - e2); col = mix3(col, [1, 1, 1], core * 0.85);   // 縮成一點時變成白熱的光點，停一拍時再收緊
            const hold = mix(1, 0.3, clamp((sc.p - SUCK) / (BURST - SUCK)) * (1 - e2)), spread = 12 * hold; w *= hold; h *= hold;
            const tw = e1 * 4.2 - wind * 0.07, cs = Math.cos(tw), sn = Math.sin(tw), X = x * cs - y * sn, Y = x * sn + y * cs;
            const zf = sc.sink ? -700 : -1500, pf = D / (D - zf), gx = sc.sink ? (sc.sink.x - W / 2) / pf : 0, gy = sc.sink ? (H / 2 - sc.sink.y) / pf : 0;
            x = mix(X, gx + Math.cos(c.ph) * spread, e1); y = mix(Y, gy + Math.sin(c.ph) * spread, e1); z = mix(z, zf, e1); rz += tw; bright = mix(bright, 1, e1);
            lit = e1; push = 1 - clamp(u * 2);
            if (s2 > 0 && sc.rows.length) {
              const tr = sc.rows[line], back = 1500 * (1 - Math.pow(2, -34 * s2)) * Math.pow(2, -6.5 * s2) * (1 - s2);   // 先衝到鏡頭前，再慢慢退回定位
              x = mix(x, tr.x + tr.w / 2 - W / 2, e2); y = mix(y, H / 2 - tr.y - tr.h / 2, e2); z = mix(z, 0, e2) + back;
              w = mix(w, tr.w, e2); h = mix(h, tr.h, e2); const half = Math.round(rz / Math.PI); rz = mix(rz, half * Math.PI, e2);
              rx = mix(rx, 0, e2); ry = mix(ry, 0, e2); row = smooth(0.35, 0.95, e2) * (half % 2 ? -1 : 1); rad = mix(12, tr.r || 14, e2);
              col = mix3(col, COLOR[tr.state], smooth(0.3, 0.9, e2)); glow = (1 - e2) * 0.9;
            }
            glow = Math.max(glow, e1 * (1 - s2));
            if (sc.p > BURST && sc.rows.length) {   // 同一列的十來張疊在一起後看起來就是一張：只留最前面那張，亮度補成一整疊的
              const L = leads(sc.rows.length)[line], fold = smooth(0.12, 0.24, ((sc.p - BURST) / (1 - BURST) * 1.7 - line * 0.03 - 0.03) / 1.25);
              if (c.i === L.i) glow *= 1 + (L.n - 1) * fold; else alpha *= 1 - fold;
            }
            if (sc.p >= 0.97) alpha = 0; if (sc.sink) alpha *= sc.p < BURST ? 1 - smooth(SUCK, SUCK + 0.02, sc.p) : smooth(0, 0.06, s2);   // 看板的桌布這時已經蓋滿（app.js 的 inn）
          }
        } else if (sc.mode === 'states') {
          const s = slots[c.i], k = clamp(Math.floor(sc.k + 1e-4), 0, 3), keys = ['block', 'ask', 'work', 'done'];
          c.on = (c.on ?? 0) + ((keys[k] === c.state ? 1 : 0) - (c.on ?? 0)) * (1 - Math.exp(-dt * (7 + c.delay * 6)));
          const th = s.c * 0.17; x = s.c * s.w * 1.02; y = -s.r * s.w * 0.69 + sc.lift; z = Math.abs(th) * Math.abs(th) * 620 - 120;
          ry = -th * 0.9; w = s.w * 0.94; h = w * 0.664;
          const pop = c.on; z += pop * (190 + Math.sin(T * 1.3 + c.ph) * 26); rz = pop * (c.ph / 6.28 - 0.5) * 0.16; ry *= 1 - pop * 0.6;
          lit = 1 - pop; bright = 1; glow = -1; rad = 9; push = 0.4; alpha = 1;
          // 沒被點名的融進底色，只剩一點輪廓
          col = mix3(sc.tone, [0, 0, 0], 0.13);
        } else {
          const bar = c.i % 3, n = Math.floor(c.i / 3), per = N / 3, cols = small ? 5 : 8, rowsN = Math.ceil(per / cols);
          const S = sc.slot, bw = S.w, bh = S.w * 0.3, gap = S.w * 0.05, cwid = bw / cols, chei = bh / rowsN;
          const tx = S.x + cwid * (n % cols + 0.5) - W / 2, ty = H / 2 - (S.y + bar * (bh + gap) + chei * (Math.floor(n / cols) + 0.5));
          const q = clamp(sc.build * 1.5 - c.delay * 0.5), e = 1 - Math.pow(1 - q, 4);
          const a = c.a0 + T * 0.1, rr = Math.max(W, H);
          x = mix(Math.cos(a) * rr * 0.7, tx, e); y = mix(Math.sin(a) * rr * 0.5 + ty * 0.3, ty, e); z = mix(-900 + c.delay * 900, Math.sin(T * 1.1 + (n % cols) * 0.55 + bar) * 14, e);
          w = mix(260, cwid - 4, e); h = mix(172, chei - 4, e); rx = mix(c.rx * 2, 0, e); ry = mix(c.ry * 2, Math.sin(T * 1.1 + (n % cols) * 0.55 + bar) * 0.1, e); rz = mix(c.rz * 3, 0, e);
          lit = smooth(0.2, 0.9, e); col = COLOR[['block', 'work', 'done'][bar]]; bright = 1; row = 0; glow = 0.35 * e; rad = mix(12, 7, e);
          push = 0.8;
        }
        // 滑鼠像手電筒：照到才看得出狀態，順便把視窗撥開
        const per = D / (D - z); c.sx = W / 2 + x * per; c.sy = H / 2 - y * per;
        const ddx = c.sx - ptr.sx, ddy = c.sy - ptr.sy, dist = Math.hypot(ddx, ddy), near = smooth(R * 1.25, R * 0.35, dist);
        const wantX = push * near * (ddx / (dist + 20)) * 60 * cw, wantY = push * near * (ddy / (dist + 20)) * 60 * cw, g2 = 1 - Math.exp(-dt * 7);
        c.dx += (wantX - c.dx) * g2; c.dy += (wantY - c.dy) * g2; x += c.dx / per; y -= c.dy / per;
        if (sc.mode === 'hero') {
          const vis = c.z > -1300;
          c.lit += ((vis ? near : near * 0.5) * (sc.intro >= 0.9 ? 1 : 0) - c.lit) * g2;
          if (sc.hunt && ptr.on && c.state === 'block' && !c.found && Math.abs(ddx) < w * per * 0.62 && Math.abs(ddy) < h * per * 0.62) { c.hover += dt; if (c.hover > 0.09) { c.found = 1; found.push(c); } } else c.hover = 0;
          const L = Math.max(c.lit, c.found ? 0.94 + 0.06 * Math.sin(t * 5) : 0);
          lit = Math.max(lit, L); bright = mix(bright, 1, L * 0.8); glow = Math.max(glow, L * (c.found ? 1.15 : 0.8)); z += L * 60;
          if (c.found) { const s = 1.06; w *= s; h *= s; }
        } else if (sc.mode === 'finale') { z += near * 90; ry += near * c.dx * 0.008; rx += near * c.dy * 0.008; }
        const tx_ = sc.mode === 'states' ? lightTex[c.i % lightTex.length] : c.tex;
        c.o = [x, y, z, rx, ry, rz, w, h, col[0], col[1], col[2], alpha, lit, row, bright, glow, tx_, A.dark[tx_], rad, 0];
        zkey[c.i] = z;
      }
      idx.sort((a, b) => zkey[a] - zkey[b] || a - b);
      let solid = 0, all = 0;
      for (let n = 0; n < N; n++) { const o = cards[idx[n]].o; if (o[11] < 0.002) continue; o[19] = 1 - 2 * (n + 1) / (N + 1); buf.set(o, (N + all++) * F); }
      for (let n = N - 1; n >= 0; n--) { const o = cards[idx[n]].o; if (o[11] > 0.998) buf.set(o, solid++ * F); }

      // 先畫卡片實心的部分並記下深度，後面的底色、星空和被蓋住的卡片就只算看得到的地方：
      // 彈出看板時 72 張大卡片疊在同一處，這裡省下的最多
      const pw = Math.round(canvas.width * quality), ph = Math.round(canvas.height * quality), use = [pw / canvas.width, ph / canvas.height, (pw - 0.5) / canvas.width, (ph - 0.5) / canvas.height];
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.viewport(0, 0, pw, ph); gl.disable(gl.BLEND);
      gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.bindBuffer(gl.ARRAY_BUFFER, ibuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, buf); gl.activeTexture(gl.TEXTURE0);
      const cy = Math.cos(camx), sy = Math.sin(camx), cp = Math.cos(camy), sp = Math.sin(camy), cam = [cy, sy * sp, -sy * cp, 0, cp, sp, sy, -cy * sp, cy * cp];
      const drawCards = (k, v, n, px, bias) => {
        if (!n) return; gl.useProgram(k.p); gl.bindVertexArray(v); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(k.u.uAtlas, 0); gl.uniform2f(k.u.uCells, A.nx, A.ny);
        gl.uniform3f(k.u.uView, W, H, D); gl.uniform1f(k.u.uSolid, px); gl.uniform1f(k.u.uBias, bias); gl.uniformMatrix3fv(k.u.uCam, false, cam);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
      };
      drawCards(core, vCore, solid, 1 / (dpr * quality), 0); gl.depthMask(false);
      gl.useProgram(bg.p); gl.bindVertexArray(vQuad);
      // 桌面跟著撞進瀏海那一圈震波往外露出來（半徑和 POST_FS 的 ring 同一條算式），之後再補到蓋滿整個畫面
      const sky = sc.sky || { a: 0, hit: -1, dawn: 0, h: H }, V = Math.max(W, H), open = sky.hit < 0 || opt.reduced ? 9 * V : 0.5 * V * (0.04 + 1.5 * (1 - Math.exp(-5 * sky.hit))) + V * 1.2 * smooth(0.2, 1.1, sky.hit), calm = cw * (1 - sky.dawn);
      gl.uniform3f(bg.u.uView, W, H, D); gl.uniform3fv(bg.u.uInk, INK); gl.uniform3f(bg.u.uSky, sky.a, open, sky.dawn); gl.uniform1f(bg.u.uT, opt.reduced ? 8 : t % 3600);
      gl.uniform3f(bg.u.uFit, Math.max(W / 1600, sky.h / 1000), sky.h, 1 / (dpr * quality)); gl.uniform2f(bg.u.uO, sc.sink ? sc.sink.x : W / 2, sc.sink ? sc.sink.y : 0);
      gl.uniform2f(bg.u.uText, ...(sky.text || [H * 2, 0])); gl.uniform2f(bg.u.uPar, (ptr.sx / W - 0.5) * calm, (ptr.sy / H - 0.5) * calm); gl.bindTexture(gl.TEXTURE_2D, htex); gl.uniform1i(bg.u.uHill, 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      if (warp > 0.01 && sc.mode !== 'states') {
        gl.useProgram(streak.p); gl.bindVertexArray(vStreak); gl.uniform3f(streak.u.uView, W, H, D); gl.uniform1f(streak.u.uT, travel); gl.uniform1f(streak.u.uWarp, warp); gl.uniform2f(streak.u.uO, sOx, sOy);
        gl.uniform3f(streak.u.uTint, 0.85, 0.87, 0.95); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, SN);
      }
      drawCards(card, vCard, all, 0, 1 / (N + 1));   // 深度往後半格：自己實心的部分已經畫過，不重畫
      gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.invalidateFramebuffer(gl.FRAMEBUFFER, [gl.DEPTH_ATTACHMENT]);

      const lens = (k) => {
        gl.useProgram(k.p); gl.bindVertexArray(vQuad); gl.bindTexture(gl.TEXTURE_2D, ftex); gl.uniform1i(k.u.uTex, 0); gl.uniform4fv(k.u.uUse, use);
        gl.uniform1f(k.u.uWarp, warp); gl.uniform3f(k.u.uC, 0.5 + sOx / W, 0.5 + sOy / H, 1 - 0.45 * sinkK); gl.uniform1f(k.u.uSeed, opt.reduced ? 1 : t % 10); gl.uniform3f(k.u.uView, W, H, D);
      };
      if (warp >= 0.012) { gl.bindFramebuffer(gl.FRAMEBUFFER, bfbo); gl.viewport(0, 0, Math.ceil(canvas.width / 2), Math.ceil(canvas.height / 2)); lens(blur); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, canvas.width, canvas.height); lens(post);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, btex); gl.uniform1i(post.u.uBlur, 1); gl.activeTexture(gl.TEXTURE0);
      // 撞上、彈出那一刻（sc.hit＝過了幾秒）：一圈震波、一下閃光、畫面震一下
      const hit = sc.hit ?? -1, sk = hit < 0 ? 0 : 13 * Math.exp(-8 * hit);
      gl.uniform3f(post.u.uBoom, 0.04 + 1.5 * (1 - Math.exp(-5 * hit)), Math.exp(-12 * hit), hit < 0 ? 0 : Math.exp(-4.5 * hit));
      gl.uniform2f(post.u.uShake, Math.sin(t * 110) * sk, -Math.cos(t * 140) * sk);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      // 跑不動就少畫一點像素，保住流暢。只縮小畫的範圍、不重設畫布（重設會頓一下）。
      // 縮了卻沒有比較快，代表是螢幕本來就慢（30Hz 螢幕、省電模式），恢復原本的解析度，不再為這個速度降
      const now = performance.now(), gap = (now - last) / 1000; last = now;
      if (gap > 0.25) { if (trial) quality = full; frames = 0; trial = 0; } else if (++frames > 20) slow = frames === 21 ? gap : slow * 0.95 + gap * 0.05;
      if (frames > 70) {
        if (trial) { if (slow > trial * 0.9) { quality = full; limit = slow * 1.3; } trial = 0; frames = 0; }
        else if (slow > limit && quality > 0.55) { trial = slow; full = quality; quality *= 0.78; frames = 0; }
      }
      return found;
    }
    resize();
    return { frame, resize, kick: (v = 1) => { kick = Math.max(kick, v); }, ptr, count: N, reds: REDS, cards, get size() { return { W, H, warp, quality }; } };
  }
  window.Space = { create, COLOR, INK, clamp, mix, smooth, mix3, SUCK, BURST };
})();
