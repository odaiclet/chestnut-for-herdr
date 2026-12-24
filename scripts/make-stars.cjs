// Draws the Butter look's star picture as a PNG: node scripts/make-stars.cjs out.png
// Then convert it to JPEG and save it in chestnut/mods/chestnut/backgrounds/ under a new name
// (Herdr caches pictures by path) and name it in look.js.
const fs=require('fs'),zlib=require('zlib');const W=2560,H=1440;let s=20261224;
const R=()=>{s=(s+0x6D2B79F5)|0;let t=Math.imul(s^(s>>>15),1|s);t=(t+Math.imul(t^(t>>>7),61|t))^t;return((t^(t>>>14))>>>0)/4294967296;};
const G=new Float32Array(257*257).map(()=>R());
const sm=t=>t*t*(3-2*t);
const n2=(x,y)=>{const xi=Math.floor(x),yi=Math.floor(y),u=sm(x-xi),v=sm(y-yi),g=(a,b)=>G[(b&255)*257+(a&255)];return (g(xi,yi)*(1-u)+g(xi+1,yi)*u)*(1-v)+(g(xi,yi+1)*(1-u)+g(xi+1,yi+1)*u)*v;};
const fbm=(x,y)=>{let a=.5,r=0;for(let i=0;i<5;i++){r+=a*n2(x,y);x=x*2+17.3;y=y*2+9.1;a*=.5;}return r;};
const px=new Float32Array(W*H*3);const mix=(a,b,t)=>a+(b-a)*t;const cl=(v,a,b)=>Math.max(a,Math.min(b,v));
const A=[224,210,189],B=[207,187,163],P=[233,202,196],C=[245,234,213];
const band=(x,y)=>{const d=((y/H-.5)+(x/W-.5)*.55+(fbm(x/500,y/500)-.5)*.35);return Math.exp(-d*d/.028);};
for(let y=0;y<H;y++)for(let x=0;x<W;x++){const n=fbm(x/420,y/420),m=fbm(x/300+50,y/300+80),b=band(x,y);const i=(y*W+x)*3;
 for(let c=0;c<3;c++){let v=mix(A[c],B[c],cl((n-.3)*2,0,1));v=mix(v,P[c],cl((m-.42)*2.2,0,.6));v=mix(v,C[c],b*cl(n*1.1,0,.7));px[i+c]=v+(R()-.5)*1.5;}}
const star=(x,y,r,a,col,spike)=>{const g=r*7,e=Math.ceil(spike?g*2:g);for(let j=-e;j<=e;j++)for(let k=-e;k<=e;k++){const X=Math.round(x)+k,Y=Math.round(y)+j;if(X<0||Y<0||X>=W||Y>=H)continue;const dx=X-x,dy=Y-y,d2=dx*dx+dy*dy;
 let v=Math.exp(-d2/(r*r))+.42*Math.exp(-d2/(g*g*.16));if(spike)v+=.6*(Math.exp(-Math.abs(dx)/(g*.45)-dy*dy/1.2)+Math.exp(-Math.abs(dy)/(g*.45)-dx*dx/1.2));v=cl(v*a,0,1);
 const i=(Y*W+X)*3;for(let c=0;c<3;c++)px[i+c]=mix(px[i+c],col[c],v);}};
const cols=[[255,255,255],[255,253,240],[255,244,214],[255,232,234]];
let made=0;while(made<1700){const x=R()*W,y=R()*H;if(R()>.3+.7*band(x,y))continue;made++;const q=R();star(x,y,q<.8?.9:q<.96?1.5:2.2,.45+R()*.55,cols[Math.floor(R()*4)],false);}
for(let i=0;i<46;i++)star(R()*W,R()*H,2.2+R()*1.3,1,cols[Math.floor(R()*3)],true);
const raw=Buffer.alloc((W*3+1)*H);for(let y=0;y<H;y++)for(let x=0;x<W*3;x++)raw[y*(W*3+1)+1+x]=cl(Math.round(px[y*W*3+x]),0,255);
const T=[...Array(256)].map((_,n)=>{for(let k=0;k<8;k++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n>>>0;});
const ch=(t,d)=>{const b=Buffer.concat([Buffer.from(t),d]);let c=~0;for(const v of b)c=T[(c^v)&255]^(c>>>8);const o=Buffer.alloc(b.length+8);o.writeUInt32BE(d.length,0);b.copy(o,4);o.writeUInt32BE(~c>>>0,b.length+4);return o;};
const h=Buffer.alloc(13);h.writeUInt32BE(W,0);h.writeUInt32BE(H,4);h[8]=8;h[9]=2;
fs.writeFileSync(process.argv[2],Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),ch('IHDR',h),ch('IDAT',zlib.deflateSync(raw)),ch('IEND',Buffer.alloc(0))]));