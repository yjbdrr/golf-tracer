// Engine shared with the desktop editor: smoothing, node-locked timing, prediction, physics fit, line drawing.
// ---------- spline ----------
// time-ordered key points; Catmull-Rom with tension from "smooth" (0 = straight segments)
function cr(p0,p1,p2,p3,u,k){const u2=u*u,u3=u2*u;
 const m1=[(p2[0]-p0[0])*k,(p2[1]-p0[1])*k],m2=[(p3[0]-p1[0])*k,(p3[1]-p1[1])*k];
 const h00=2*u3-3*u2+1,h10=u3-2*u2+u,h01=-2*u3+3*u2,h11=u3-u2;
 return[h00*p1[0]+h10*m1[0]+h01*p2[0]+h11*m2[0],h00*p1[1]+h10*m1[1]+h01*p2[1]+h11*m2[1]]}
const SUB=24;
function samples(){ // [{x,y,t}] dense along the whole track
 const K=S.pts,out=[];if(K.length<2)return K.map(p=>({x:p.x*W,y:p.y*H,t:p.t}));
 const P=K.map(p=>[p.x*W,p.y*H]),k=S.smooth*.5;
 for(let i=0;i<K.length-1;i++){const p0=P[Math.max(0,i-1)],p1=P[i],p2=P[i+1],p3=P[Math.min(P.length-1,i+2)];
  for(let j=0;j<SUB;j++){const u=j/SUB,q=cr(p0,p1,p2,p3,u,k);out.push({x:q[0],y:q[1],t:K[i].t+(K[i+1].t-K[i].t)*u})}}
 const l=K[K.length-1];out.push({x:l.x*W,y:l.y*H,t:l.t});return out}

// ---------- silk: least-squares cubic B-spline + natural ease-out timing ----------
function basis(N,u){ // clamped uniform cubic B-spline basis values at u in [0,1]
 const k=[0,0,0,0];for(let j=1;j<=N-4;j++)k.push(j/(N-3));k.push(1,1,1,1);
 if(u>=1){const b=new Array(N).fill(0);b[N-1]=1;return b}
 let B=new Array(k.length-1).fill(0);for(let i=0;i<k.length-1;i++)B[i]=(u>=k[i]&&u<k[i+1])?1:0;
 for(let d=1;d<=3;d++){const nb=new Array(k.length-1-d).fill(0);
  for(let i=0;i<nb.length;i++){let a=0,c=0;const d1=k[i+d]-k[i],d2=k[i+d+1]-k[i+1];if(d1>0)a=(u-k[i])/d1*B[i];if(d2>0)c=(k[i+d+1]-u)/d2*B[i+1];nb[i]=a+c}B=nb}
 return B.slice(0,N)}
function solve(M,b){const n=b.length,A=M.map((r,i)=>[...r,b[i]]);
 for(let i=0;i<n;i++){let p=i;for(let r=i+1;r<n;r++)if(Math.abs(A[r][i])>Math.abs(A[p][i]))p=r;[A[i],A[p]]=[A[p],A[i]];
  for(let r=0;r<n;r++)if(r!=i){const f=A[r][i]/A[i][i];for(let c=i;c<=n;c++)A[r][c]-=f*A[i][c]}}
 return A.map((r,i)=>r[n]/r[i])}
// centripetal Catmull-Rom through every dot (alpha 0.5: no loops, no overshoot), ~400 points spread by length
function throughDots(P){const m=P.length,ext=[[2*P[0][0]-P[1][0],2*P[0][1]-P[1][1]],...P,[2*P[m-1][0]-P[m-2][0],2*P[m-1][1]-P[m-2][1]]];
 const seg=[];let tot=0;for(let i=0;i<m-1;i++){const l=Math.hypot(P[i+1][0]-P[i][0],P[i+1][1]-P[i][1]);seg.push(l);tot+=l}
 const out=[P[0].slice()],dd=(a,b)=>Math.max(1e-6,Math.pow(Math.hypot(b[0]-a[0],b[1]-a[1]),.5));
 for(let i=0;i<m-1;i++){const p0=ext[i],p1=ext[i+1],p2=ext[i+2],p3=ext[i+3],t1=dd(p0,p1),t2=t1+dd(p1,p2),t3=t2+dd(p2,p3),n=Math.max(4,Math.round(400*seg[i]/(tot||1)));
  for(let j=1;j<=n;j++){const t=t1+(t2-t1)*j/n,L=(a,b,ta,tb)=>[(a[0]*(tb-t)+b[0]*(t-ta))/(tb-ta),(a[1]*(tb-t)+b[1]*(t-ta))/(tb-ta)];
   const A1=L(p0,p1,0,t1),A2=L(p1,p2,t1,t2),A3=L(p2,p3,t2,t3),B1=L(A1,A2,0,t2),B2=L(A2,A3,t1,t3);out.push(L(B1,B2,t1,t2))}}
 return out}
function silkTrack(){
 const K=S.pts,m=K.length,P=K.map(p=>[p.x*W,p.y*H]);
 const tau=K.map((_,i)=>i/Math.max(1,m-1));
 const N=Math.max(4,Math.min(m,Math.round(4+(1-S.silk)*(m-4)*.7)));
 const A=tau.map(u=>basis(N,u)),n=N-2,M=[...Array(n)].map(()=>new Array(n).fill(0)),bx=new Array(n).fill(0),by=new Array(n).fill(0);
 for(let i=0;i<m;i++){const a=A[i],rx=P[i][0]-a[0]*P[0][0]-a[N-1]*P[m-1][0],ry=P[i][1]-a[0]*P[0][1]-a[N-1]*P[m-1][1];
  for(let r=0;r<n;r++){bx[r]+=a[r+1]*rx;by[r]+=a[r+1]*ry;for(let c=0;c<n;c++)M[r][c]+=a[r+1]*a[c+1]}}
 for(let r=0;r<n;r++)M[r][r]+=1e-6;
 const cx=solve(M.map(r=>[...r]),bx),cy=solve(M.map(r=>[...r]),by),C=[P[0],...cx.map((x,i)=>[x,cy[i]]),P[m-1]];
 let pts=[];if(S.silk<.01)pts=throughDots(P); // default: the line goes exactly through every dot
 else for(let j=0;j<=400;j++){const b=basis(N,j/400);let x=0,y=0;for(let i=0;i<N;i++){x+=b[i]*C[i][0];y+=b[i]*C[i][1]}pts.push([x,y])}
 if(S.predOn&&S.predMode=='3d'){const r=track3D(pts);if(r)return r}
 if(S.lockT){const tv=nodeTimes(pts);if(tv){const out=pts.map((q,j)=>({x:q[0],y:q[1],t:tv[j]}));
  if(S.predOn&&S.predMode!='3d'){const ext=extendGeom(pts),M=ext.length,tl=tv[tv.length-1];ext.forEach((q,j)=>out.push({x:q[0],y:q[1],t:tl+S.predT*(1-Math.sqrt(1-(j+1)/M)),pred:true}))}
  return out}}
 const flat=S.predOn&&S.predMode!='3d',all=flat?pts.concat(extendGeom(pts)):pts;
 const s=[0];for(let j=1;j<all.length;j++)s.push(s[j-1]+Math.hypot(all[j][0]-all[j-1][0],all[j][1]-all[j-1][1]));const L=s[s.length-1]||1;
 const t0=K[0].t,t1=K[m-1].t+(flat?S.predT:0),p=S.decel;
 return all.map((q,j)=>({x:q[0],y:q[1],t:t0+(t1-t0)*(1-Math.pow(1-Math.min(1,s[j]/L),1/p)),pred:j>=pts.length}));
}
// ---------- timing locked to node timestamps: monotone PCHIP of time vs arc length ----------
function pchip(X,Y,q){const n=X.length,h=[],d=[];for(let k=0;k<n-1;k++){h.push(X[k+1]-X[k]);d.push((Y[k+1]-Y[k])/h[k])}
 const m=new Array(n);m[0]=d[0];m[n-1]=d[n-2];
 for(let k=1;k<n-1;k++){if(d[k-1]*d[k]<=0)m[k]=0;else{const w1=2*h[k]+h[k-1],w2=h[k]+2*h[k-1];m[k]=(w1+w2)/(w1/d[k-1]+w2/d[k])}}
 let k=0;return q.map(x=>{while(k<n-2&&x>X[k+1])k++;const t=Math.max(0,Math.min(1,(x-X[k])/h[k])),t2=t*t,t3=t2*t;
  return(2*t3-3*t2+1)*Y[k]+(t3-2*t2+t)*h[k]*m[k]+(-2*t3+3*t2)*Y[k+1]+(t3-t2)*h[k]*m[k+1]})}
function nodeTimes(G){
 const K=S.pts,n=G.length;if(K.length<2||n<2)return null;
 const s=[0];for(let j=1;j<n;j++)s.push(s[j-1]+Math.hypot(G[j][0]-G[j-1][0],G[j][1]-G[j-1][1]));
 const X=[0],Y=[K[0].t];let j0=0;
 for(let i=1;i<K.length-1;i++){const px=K[i].x*W,py=K[i].y*H;let bj=-1,bd=1e18;for(let j=j0+1;j<n-1;j++){const dd=(G[j][0]-px)**2+(G[j][1]-py)**2;if(dd<bd){bd=dd;bj=j}}
  if(bj>0&&s[bj]>X[X.length-1]+1e-6&&K[i].t>Y[Y.length-1]+1e-6){X.push(s[bj]);Y.push(K[i].t);j0=bj}}
 if(s[n-1]>X[X.length-1]+1e-6&&K[K.length-1].t>Y[Y.length-1]){X.push(s[n-1]);Y.push(K[K.length-1].t)}
 if(X.length<2)return null;return pchip(X,Y,s)}

// ---------- prediction: continue the drawn path past the last node ----------
const wrapA=a=>Math.atan2(Math.sin(a),Math.cos(a));
function extendGeom(pts){
 const n=pts.length;if(n<6)return[];
 const s=[0];for(let j=1;j<n;j++)s.push(s[j-1]+Math.hypot(pts[j][0]-pts[j-1][0],pts[j][1]-pts[j-1][1]));const L=s[n-1];if(!L)return[];
 const at=f=>{let j=0;while(j<n-1&&s[j]<f*L)j++;return j};
 const hd=(a,b)=>Math.atan2(pts[b][1]-pts[a][1],pts[b][0]-pts[a][0]);
 const H=f=>hd(at(Math.max(0,f-.05)),Math.max(at(Math.max(0,f-.05))+1,at(Math.min(1,f+.05))));
 // clean front part (20%–65%) vs the noisy tail (70%–end)
 const hA=H(.2),hM=H(.65),sA=s[at(.2)],sM=s[at(.65)],s7=s[at(.7)];
 const kF=wrapA(hM-hA)/Math.max(1,sM-sA);
 let iE=n-1;while(iE>0&&s[n-1]-s[iE]<.04*L)iE--;const hB=hd(iE,n-1);
 const kE=wrapA(hB-H(.7))/Math.max(1,L-s7);
 const wf=S.predFront,hF=hM+kF*(L-sM);
 const h0=hF+(1-wf)*wrapA(hB-hF);
 const Lx=S.predLen*L;let k=wf*kF+(1-wf)*kE;const kmax=.5/Math.max(1,Lx);k=Math.max(-kmax,Math.min(kmax,k));
 const out=[],M=120,ds=Lx/M;let dx=Math.cos(h0),dy=Math.sin(h0),x=pts[n-1][0],y=pts[n-1][1];
 const c=Math.cos(k*ds),sn=Math.sin(k*ds),g=S.predDrop*1.2/M;
 for(let j=0;j<M;j++){const nx=dx*c-dy*sn,ny=dx*sn+dy*c;dx=nx;dy=ny+g;const l=Math.hypot(dx,dy)||1;dx/=l;dy/=l;x+=ds*dx;y+=ds*dy;out.push([x,y])}
 return out}
function track(){
 if(S.silkOn&&S.pts.length>=(S.silk<.01?3:4))return silkTrack();
 const sm=samples();if(!S.predOn||sm.length<3)return sm;
 if(S.predMode=='3d'){const r=track3D(sm.map(p=>[p.x,p.y]));return r||sm}
 const ext=extendGeom(sm.map(p=>[p.x,p.y])),t1=sm[sm.length-1].t,M=ext.length;
 return sm.concat(ext.map((q,j)=>({x:q[0],y:q[1],t:t1+S.predT*(1-Math.sqrt(1-(j+1)/M)),pred:true})))}


// ---------- physics ballistic prediction (mirrors physfit.py) ----------
const PG=9.81,KAIR=1.225*Math.PI*0.02135**2/(2*0.04593),PCD=0.23,PDT=0.01,R2D=180/Math.PI,D2R=Math.PI/180;
function makeCam(Wc,Hc,lensK,hc,yh){const f=lensK*Math.max(Wc,Hc),cx=Wc/2,cy=Hc/2,be=yh==null?0:Math.atan((cy-yh)/f);
 return{f,cx,cy,hc,be,up:[0,Math.cos(be),Math.sin(be)],fw:[0,-Math.sin(be),Math.cos(be)]}}
function camRay(c,x,y){const a=(x-c.cx)/c.f,b=-(y-c.cy)/c.f;return[a,b*c.up[1]+c.fw[1],b*c.up[2]+c.fw[2]]}
function groundPt(c,x,y){const d=camRay(c,x,y);if(d[1]>=-1e-6)return null;const t=c.hc/-d[1];return[t*d[0],0,t*d[2]]}
function camProj(c,P){const rx=P[0],ry=P[1]-c.hc,rz=P[2];let zc=ry*c.fw[1]+rz*c.fw[2];const yc=ry*c.up[1]+rz*c.up[2];zc=Math.max(zc,1e-3);return[c.cx+c.f*rx/zc,c.cy-c.f*yc/zc]}
function pAccel(v,CL,al){const sp=Math.hypot(v[0],v[1],v[2])||1e-9,hx=v[0]/sp,hy=v[1]/sp,hz=v[2]/sp;
 let ux=-hy*hx,uy=1-hy*hy,uz=-hy*hz;const ul=Math.hypot(ux,uy,uz)||1e-9;ux/=ul;uy/=ul;uz/=ul;
 const sx=uy*hz-uz*hy,sy=uz*hx-ux*hz,sz=ux*hy-uy*hx,ca=Math.cos(al),sa=Math.sin(al),lx=ca*ux+sa*sx,ly=ca*uy+sa*sy,lz=ca*uz+sa*sz,kd=KAIR*PCD*sp,kl=KAIR*CL*sp*sp;
 return[-kd*v[0]+kl*lx,-PG-kd*v[1]+kl*ly,-kd*v[2]+kl*lz]}
function pSim(q,p0,tmax=14){const[v0,th,ph,al,CL]=q;let p=[...p0],v=[v0*Math.cos(th)*Math.sin(ph),v0*Math.sin(th),v0*Math.cos(th)*Math.cos(ph)];
 const T=[0],P=[[...p]];let t=0;
 while(t<tmax){const a1=pAccel(v,CL,al),vm=[v[0]+a1[0]*PDT/2,v[1]+a1[1]*PDT/2,v[2]+a1[2]*PDT/2],a2=pAccel(vm,CL,al);
  let pn=[p[0]+vm[0]*PDT,p[1]+vm[1]*PDT,p[2]+vm[2]*PDT];const vn=[v[0]+a2[0]*PDT,v[1]+a2[1]*PDT,v[2]+a2[2]*PDT];t+=PDT;
  if(pn[1]<0&&t>.2){const k=p[1]/(p[1]-pn[1]);pn=[p[0]+(pn[0]-p[0])*k,p[1]+(pn[1]-p[1])*k,p[2]+(pn[2]-p[2])*k];T.push(t-PDT+PDT*k);P.push(pn);break}
  p=pn;v=vn;T.push(t);P.push([...p])}
 return{T,P}}
function posAt(S_,t){const{T,P}=S_;if(t<=0)return P[0];if(t>=T[T.length-1])return P[P.length-1];let lo=0,hi=T.length-1;while(hi-lo>1){const m=(lo+hi)>>1;if(T[m]<=t)lo=m;else hi=m}
 const u=(t-T[lo])/(T[hi]-T[lo]);return[0,1,2].map(i=>P[lo][i]+(P[hi][i]-P[lo][i])*u)}
const PSC=[8,4*D2R,3*D2R,6*D2R,.04];
function pObjective(q,c,p0,obs,pr){const[v0,th,ph,al,CL]=q;
 if(!(v0>20&&v0<95&&th>2*D2R&&th<40*D2R&&ph>-.6&&ph<.6&&al>-.7&&al<.7&&CL>=0&&CL<.4))return 1e12;
 const sim=pSim(q,p0);let e=0;const dl=pr.huber;
 for(const[t,x,y,w]of obs){const s_=camProj(c,posAt(sim,t));for(const r of[s_[0]-x,s_[1]-y]){const a=Math.abs(r);e+=w*(a<=dl?.5*a*a:dl*(a-.5*dl))}}
 const s2=pr.sig*pr.sig;
 e+=s2*.5*((th-pr.th0)/pr.thsd)**2+s2*.5*((CL-pr.cl0)/pr.clsd)**2+s2*.5*(al/pr.alsd)**2+s2*.5*((ph-pr.ph0)/pr.phsd)**2+s2*.5*((v0-pr.v00)/pr.v0sd)**2;
 const L=sim.P[sim.P.length-1];
 if(pr.carry){const cr=Math.hypot(L[0]-p0[0],L[2]-p0[2]);e+=s2*.5*((cr-pr.carry)/(pr.carrysd*pr.carry))**2}
 if(pr.apex){let by=1e9,bx=0;for(let j=0;j<sim.P.length;j+=4){const s_=camProj(c,sim.P[j]);if(s_[1]<by){by=s_[1];bx=s_[0]}}e+=pr.apexw*((bx-pr.apex[0])**2+(by-pr.apex[1])**2)}
 return e}
function nelderMead(fn,x0,step,iters=600,tol=1e-7){const n=x0.length;let pts=[x0.slice()];for(let i=0;i<n;i++){const p=x0.slice();p[i]+=step[i];pts.push(p)}
 let vals=pts.map(fn);
 for(let it=0;it<iters;it++){const o=vals.map((v,i)=>[v,i]).sort((a,b)=>a[0]-b[0]);pts=o.map(z=>pts[z[1]]);vals=o.map(z=>z[0]);
  if(Math.abs(vals[n]-vals[0])<=tol*(Math.abs(vals[0])+1e-9))break;
  const c=new Array(n).fill(0);for(let i=0;i<n;i++)for(let k=0;k<n;k++)c[k]+=pts[i][k]/n;
  const xr=c.map((v,k)=>v+(v-pts[n][k])),fr=fn(xr);
  if(fr<vals[0]){const xe=c.map((v,k)=>v+2*(v-pts[n][k])),fe=fn(xe);if(fe<fr){pts[n]=xe;vals[n]=fe}else{pts[n]=xr;vals[n]=fr}}
  else if(fr<vals[n-1]){pts[n]=xr;vals[n]=fr}
  else{const xc=c.map((v,k)=>v+.5*(pts[n][k]-v)),fc=fn(xc);if(fc<vals[n]){pts[n]=xc;vals[n]=fc}else{for(let i=1;i<=n;i++){pts[i]=pts[0].map((v,k)=>v+.5*(pts[i][k]-v));vals[i]=fn(pts[i])}}}}
 let bi=0;for(let i=1;i<=n;i++)if(vals[i]<vals[bi])bi=i;return[pts[bi],vals[bi]]}
function fitKey(){return JSON.stringify([S.pts,S.camOn&&S.cam&&S.cam.id,S.lens,S.camH,S.carryOn,S.carry,S.p3.hy,S.p3.apex])}
function hashStr(t){let h=2166136261;for(let i=0;i<t.length;i++){h^=t.charCodeAt(i);h=Math.imul(h,16777619)}return(h>>>0).toString(36)}
let p3why='',fitBusy=false,fitTimer=null,PH_LAND=null;
// camera motion (motion.js): dots are tapped in their own frame; the track is built in scene coords (= first analysed frame)
// and drawn through the pose of the frame on screen, so the line sticks to the scene when the camera shakes or pans.
const camM=t=>S.camOn&&S.cam?CAM.at(S.cam,t,W):null;
function scenePts(){if(!(S.camOn&&S.cam))return S.pts;return S.pts.map(p=>{const m=camM(p.t),q=CAM.apply(CAM.inv(m),p.x*W,p.y*H);return{...p,x:q[0]/W,y:q[1]/H}})}
function camMap(x,y,tFrom,tTo){const a=camM(tFrom),b=camM(tTo);if(!a||!b)return[x,y];const q=CAM.apply(CAM.inv(a),x,y);return CAM.apply(b,q[0],q[1])}
function withScene(fn){const real=S.pts;S.pts=scenePts();try{return fn()}finally{S.pts=real}}
function runFit(){return withScene(runFit0)}
function runFit0(){
 const K=S.pts;if(K.length<3){p3why=T('need3');return null}
 const hy=S.p3.hy,c=makeCam(W,H,S.lens,S.camH,hy==null?null:hy*H);
 const t0=K[0].t,p0=groundPt(c,K[0].x*W,K[0].y*H);if(!p0){p3why=hy==null?T('ballLow'):T('ballBelowHz');return null}
 const sc=Math.max(W,H)/1920,n=K.length-1;
 const obs=K.slice(1).map((k,i)=>[k.t-t0,k.x*W,k.y*H,1-.4*(i/Math.max(1,n-1))**2]);
 const pr={huber:6*sc,sig:4*sc,th0:14*D2R,thsd:6*D2R,cl0:.2,clsd:.06,alsd:20*D2R,ph0:0,phsd:10*D2R,v00:60,v0sd:18,
  carry:S.carryOn?S.carry*.9144:null,carrysd:.12,apex:S.p3.apex?[S.p3.apex[0]*W,S.p3.apex[1]*H]:null,apexw:.02/(sc*sc)};
 const fn=z=>pObjective(z.map((v,i)=>v*PSC[i]),c,p0,obs,pr);let best=null;
 for(const v0 of[52,68])for(const th of[11*D2R,17*D2R]){let[z,val]=nelderMead(fn,[v0,th,0,0,.2].map((v,i)=>v/PSC[i]),[.8,.8,.8,.8,.8]);[z,val]=nelderMead(fn,z,[.25,.25,.25,.25,.25]);if(!best||val<best[1])best=[z,val]}
 p3why='';return{q:best[0].map((v,i)=>v*PSC[i]),p0,t0,hy,lens:S.lens,hc:S.camH,key:hashStr(fitKey())}}
function scheduleFit(){
 if(!(S.predOn&&S.predMode=='3d'))return;
 const k=hashStr(fitKey());if(S.fit&&S.fit.key===k&&!fitTimer)return;
 clearTimeout(fitTimer);fitTimer=setTimeout(()=>{fitTimer=null;if(touching||exporting){scheduleFit();return}
  fitBusy=true;onFit();setTimeout(()=>{const r=runFit();fitBusy=false;S.fit=r;onFit();draw()},30)},350)}
function track3D(G){
 // up to the last dot the line follows the dots (G); the physics fit only continues it past the last dot
 const F=S.fit;if(!F)return null;const K=S.pts;if(K.length<2)return null;
 const tv=nodeTimes(G);if(!tv)return null;const out=G.map((q,j)=>({x:q[0],y:q[1],t:tv[j]}));
 const c=makeCam(W,H,F.lens,F.hc,F.hy==null?null:F.hy*H),sim=pSim(F.q,F.p0),T=sim.T,Pp=sim.P,t0=F.t0,tL=K[K.length-1].t-t0;
 PH_LAND=camProj(c,Pp[Pp.length-1]);
 if(tL>=T[T.length-1]-1e-6)return out; // dots already go past the simulated landing
 const q0=camProj(c,posAt(sim,tL)),last=G[G.length-1],eL=[last[0]-q0[0],last[1]-q0[1]],span=Math.max(.1,T[T.length-1]-tL);
 for(let j=0;j<T.length;j++){if(T[j]<=tL+1e-6)continue;const q=camProj(c,Pp[j]),k=Math.exp(-(T[j]-tL)/(.15*span));out.push({x:q[0]+eL[0]*k,y:q[1]+eL[1]*k,t:T[j]+t0,pred:true})}
 return out}

// ---------- line drawing ----------
let TC={key:'',sm:null,s:null};
function cached(){const key=JSON.stringify([S.pts,S.silkOn,S.silk,S.decel,S.smooth,S.predOn,S.predLen,S.predT,S.predDrop,S.predFront,S.lockT,S.predMode,S.carry,S.ua,S.camH,S.camD,S.p3,S.fit,W,H,S.camOn&&S.cam&&S.cam.id]);
 if(TC.key!==key){const sm=withScene(track),s=[0];for(let i=1;i<sm.length;i++)s.push(s[i-1]+Math.hypot(sm[i].x-sm[i-1].x,sm[i].y-sm[i-1].y));TC={key,sm,s};setTimeout(onFit)}return TC}
const lc=document.createElement('canvas'),lx=lc.getContext('2d'),gc=document.createElement('canvas'),gx=gc.getContext('2d');
// out: where to draw. Default = the video canvas (export). Preview passes the screen overlay so the line stays sharp at any zoom:
// {c: 2d context, w,h: pixel size, k,ox,oy: video px -> out px, dw,dh: size in the context's own units}
function drawLine(t,tc=t,out){out=out||{c:ctx,w:W,h:H,k:1,ox:0,oy:0,dw:W,dh:H};const ok=out.k;
 const {sm,s}=cached();if(sm.length<2)return;
 const Lt=s[s.length-1]||1,sc=W/1080;
 let n=0;while(n<sm.length&&sm[n].t<=t)n++;if(n<1)return;
 const P=sm.slice(0,n).map(p=>[p.x,p.y]);
 if(n<sm.length){const a=sm[n-1],b=sm[n],u=(t-a.t)/((b.t-a.t)||1);P.push([a.x+(b.x-a.x)*u,a.y+(b.y-a.y)*u])}
 if(lc.width!==out.w||lc.height!==out.h){lc.width=out.w;lc.height=out.h;gc.width=Math.ceil(out.w/4);gc.height=Math.ceil(out.h/4)}
 lx.setTransform(1,0,0,1,0,0);lx.clearRect(0,0,out.w,out.h);const cm=camM(tc)||[1,0,0,0];lx.setTransform(ok*cm[0],ok*cm[1],-ok*cm[1],ok*cm[0],ok*cm[2]+out.ox,ok*cm[3]+out.oy);lx.fillStyle=S.color;
 // one continuous ribbon: resample every ~2px into cross-sections (centre, normal, width, alpha); fully opaque runs are
 // filled as a single polygon (no seams, no steps); only faded parts are drawn as small quads with their own alpha
 const t0=t-S.tail,st=2*sc,X=[],Y=[],F=[],A=[],Wd=[];
 for(let i=0;i<P.length-1;i++){const dx=P[i+1][0]-P[i][0],dy=P[i+1][1]-P[i][1],len=Math.hypot(dx,dy),m=Math.max(1,Math.ceil(len/st)),ta=sm[i].t,tb=sm[Math.min(i+1,sm.length-1)].t;
  for(let k=(i?1:0);k<=m;k++){const u=k/m,f=(s[i]+len*u)/Lt;let a=S.fade>0?Math.min(1,f/S.fade):1;
   if(S.predOn&&S.predFade>0)a*=Math.max(0,Math.min(1,(1-f)/S.predFade));if(S.mode=='tail'){const r=(ta+(tb-ta)*u-t0)/S.tail;a*=Math.max(0,Math.min(1,r*1.4))}
   X.push(P[i][0]+dx*u);Y.push(P[i][1]+dy*u);F.push(f);A.push(a);Wd.push((S.w0+(S.w1-S.w0)*f)*sc*(S.thick||1)/2)}}
 const N=X.length;if(N<2)return;const NX=new Float32Array(N),NY=new Float32Array(N);
 for(let j=0;j<N;j++){const a=Math.max(0,j-2),b=Math.min(N-1,j+2);let dx=X[b]-X[a],dy=Y[b]-Y[a];const l=Math.hypot(dx,dy)||1;NX[j]=-dy/l;NY[j]=dx/l}
 const L=j=>[X[j]+NX[j]*Wd[j],Y[j]+NY[j]*Wd[j]],R=j=>[X[j]-NX[j]*Wd[j],Y[j]-NY[j]*Wd[j]];
 const poly=(j0,j1)=>{lx.beginPath();let q=L(j0);lx.moveTo(q[0],q[1]);for(let j=j0+1;j<=j1;j++){q=L(j);lx.lineTo(q[0],q[1])}for(let j=j1;j>=j0;j--){q=R(j);lx.lineTo(q[0],q[1])}lx.closePath();lx.fill()};
 let j=0;while(j<N-1){
  if(A[j]>=.999&&A[j+1]>=.999){let e=j+1;while(e<N-1&&A[e+1]>=.999)e++;lx.globalAlpha=1;poly(j,e);j=e;continue}
  const a=(A[j]+A[j+1])/2;if(a>.002){lx.globalAlpha=a;poly(j,j+1)}j++}
 // rounded front end where the ball is
 const e=N-1;if(A[e]>.002){lx.globalAlpha=A[e];lx.beginPath();lx.arc(X[e],Y[e],Wd[e],Math.atan2(NY[e],NX[e])-Math.PI,Math.atan2(NY[e],NX[e]));lx.fill()}
 lx.globalAlpha=1;lx.setTransform(1,0,0,1,0,0);
 if(S.glow>0){gx.clearRect(0,0,gc.width,gc.height);gx.filter=`blur(${S.glow*sc*ok*Math.sqrt(S.thick||1)/8}px)`;gx.drawImage(lc,0,0,gc.width,gc.height);gx.filter='none';out.c.drawImage(gc,0,0,out.dw,out.dh)}
 out.c.drawImage(lc,0,0,out.dw,out.dh);
}
