/* Motion Graphics V6 — lightweight canvas + pointer depth */
(()=>{'use strict';
const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
const hero=document.querySelector('.hero');
if(hero&&!reduce){
 const canvas=document.createElement('canvas');canvas.className='sg-kinetic-canvas';canvas.setAttribute('aria-hidden','true');hero.prepend(canvas);
 const ctx=canvas.getContext('2d',{alpha:true});let w=0,h=0,dpr=1,pts=[],raf=0,visible=true,last=0;
 const resize=()=>{const r=hero.getBoundingClientRect();dpr=Math.min(devicePixelRatio||1,1.5);w=Math.max(1,r.width);h=Math.max(1,r.height);canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);ctx.setTransform(dpr,0,0,dpr,0,0);const n=Math.max(24,Math.min(58,Math.round(w/22)));pts=Array.from({length:n},()=>({x:Math.random()*w,y:Math.random()*h,vx:(Math.random()-.5)*.22,vy:(Math.random()-.5)*.22,r:Math.random()*1.5+.5}));};
 const draw=t=>{raf=0;if(!visible||document.hidden)return;if(t-last<32){raf=requestAnimationFrame(draw);return}last=t;ctx.clearRect(0,0,w,h);
 for(const p of pts){p.x+=p.vx;p.y+=p.vy;if(p.x<0||p.x>w)p.vx*=-1;if(p.y<0||p.y>h)p.vy*=-1;ctx.beginPath();ctx.arc(p.x,p.y,p.r,0,Math.PI*2);ctx.fillStyle='rgba(142,205,255,.72)';ctx.fill();}
 for(let i=0;i<pts.length;i++)for(let j=i+1;j<pts.length;j++){const a=pts[i],b=pts[j],dx=a.x-b.x,dy=a.y-b.y,dist=Math.hypot(dx,dy);if(dist<112){ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.strokeStyle='rgba(91,164,255,'+((1-dist/112)*.22)+')';ctx.lineWidth=.7;ctx.stroke();}}
 raf=requestAnimationFrame(draw);};
 const observer=new IntersectionObserver(es=>{visible=es[0].isIntersecting;if(visible&&!raf)raf=requestAnimationFrame(draw);else if(!visible&&raf){cancelAnimationFrame(raf);raf=0}});observer.observe(hero);resize();addEventListener('resize',resize,{passive:true});raf=requestAnimationFrame(draw);
}
if(matchMedia('(pointer:fine)').matches&&!reduce){
 const aura=document.createElement('div');aura.className='sg-pointer-aura';document.body.append(aura);
 let scheduled=false,x=0,y=0;addEventListener('pointermove',e=>{x=e.clientX;y=e.clientY;if(!scheduled){scheduled=true;requestAnimationFrame(()=>{document.documentElement.style.setProperty('--sg-x',x+'px');document.documentElement.style.setProperty('--sg-y',y+'px');document.body.classList.add('sg-pointer-active');scheduled=false;});}},{passive:true});
 document.addEventListener('pointerleave',()=>document.body.classList.remove('sg-pointer-active'));
 document.querySelectorAll('.work,.svc,.tool,.step').forEach(el=>{el.addEventListener('pointermove',e=>{const r=el.getBoundingClientRect(),rx=((e.clientY-r.top)/r.height-.5)*-2,ry=((e.clientX-r.left)/r.width-.5)*2;el.style.transform='perspective(900px) rotateX('+rx.toFixed(2)+'deg) rotateY('+ry.toFixed(2)+'deg) translateY(-3px)';});el.addEventListener('pointerleave',()=>{el.style.transform='';});});
}
})();
