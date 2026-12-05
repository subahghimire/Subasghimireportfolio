/* SG Motion Graphics V7 — adaptive canvas scene and tactile depth */
(()=>{'use strict';
const reduce=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const hero=document.querySelector('.hero');
if(!hero)return;
const orbit=document.createElement('div');orbit.className='sg7-orbit';orbit.setAttribute('aria-hidden','true');orbit.innerHTML='<i></i>';hero.append(orbit);
if(!reduce){
 const canvas=document.createElement('canvas');canvas.className='sg7-scene';canvas.setAttribute('aria-hidden','true');hero.prepend(canvas);
 const ctx=canvas.getContext('2d',{alpha:true});let w=0,h=0,dpr=1,points=[],raf=0,visible=true,last=0,streaks=[];
 const mobile=matchMedia('(max-width:760px)').matches;
 const resize=()=>{const r=hero.getBoundingClientRect();w=Math.max(1,r.width);h=Math.max(1,r.height);dpr=Math.min(devicePixelRatio||1,mobile?1:1.5);canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);ctx.setTransform(dpr,0,0,dpr,0,0);const count=Math.max(mobile?16:28,Math.min(mobile?28:68,Math.round(w/(mobile?22:15))));points=Array.from({length:count},()=>({x:Math.random()*w,y:Math.random()*h,vx:(Math.random()-.5)*(mobile?.12:.2),vy:(Math.random()-.5)*(mobile?.12:.2),r:Math.random()*1.35+.45,p:Math.random()*6.28}));streaks=Array.from({length:mobile?2:5},()=>({x:Math.random()*w,y:Math.random()*h,v:Math.random()*.7+.35,len:Math.random()*55+24,a:Math.random()*.22+.08}));};
 const draw=t=>{raf=0;if(!visible||document.hidden)return;if(t-last<34){raf=requestAnimationFrame(draw);return}last=t;ctx.clearRect(0,0,w,h);
 for(const p of points){p.x+=p.vx;p.y+=p.vy;p.p+=.018;if(p.x<0||p.x>w)p.vx*=-1;if(p.y<0||p.y>h)p.vy*=-1;const pulse=.7+Math.sin(p.p)*.25;ctx.beginPath();ctx.arc(p.x,p.y,p.r*pulse,0,Math.PI*2);ctx.fillStyle='rgba(153,220,255,.78)';ctx.fill();}
 for(let i=0;i<points.length;i++)for(let j=i+1;j<points.length;j++){const a=points[i],b=points[j],d=Math.hypot(a.x-b.x,a.y-b.y),limit=mobile?86:126;if(d<limit){ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.strokeStyle='rgba(94,167,255,'+((1-d/limit)*(mobile?.1:.2))+')';ctx.lineWidth=.7;ctx.stroke();}}
 for(const s of streaks){s.x+=s.v;if(s.x>w+s.len){s.x=-s.len;s.y=Math.random()*h;}const g=ctx.createLinearGradient(s.x-s.len,s.y,s.x,s.y);g.addColorStop(0,'rgba(100,195,255,0)');g.addColorStop(1,'rgba(126,210,255,'+s.a+')');ctx.strokeStyle=g;ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(s.x-s.len,s.y);ctx.lineTo(s.x,s.y);ctx.stroke();}
 raf=requestAnimationFrame(draw);};
 const io=new IntersectionObserver(es=>{visible=es[0].isIntersecting;if(visible&&!raf)raf=requestAnimationFrame(draw);else if(!visible&&raf){cancelAnimationFrame(raf);raf=0}});io.observe(hero);resize();addEventListener('resize',resize,{passive:true});document.addEventListener('visibilitychange',()=>{if(!document.hidden&&visible&&!raf)raf=requestAnimationFrame(draw);else if(document.hidden&&raf){cancelAnimationFrame(raf);raf=0}});raf=requestAnimationFrame(draw);
}
if(!reduce&&matchMedia('(pointer:fine)').matches){
 const glow=document.createElement('div');glow.className='sg7-pointer-glow';glow.setAttribute('aria-hidden','true');document.body.append(glow);
 let queued=false;addEventListener('pointermove',e=>{if(queued)return;queued=true;requestAnimationFrame(()=>{document.documentElement.style.setProperty('--sg7-x',e.clientX+'px');document.documentElement.style.setProperty('--sg7-y',e.clientY+'px');document.body.classList.add('sg7-pointer-on');queued=false;});},{passive:true});
 document.addEventListener('pointerleave',()=>document.body.classList.remove('sg7-pointer-on'));
 document.querySelectorAll('.work,.svc,.tool,.step').forEach(el=>{el.addEventListener('pointermove',e=>{const r=el.getBoundingClientRect(),x=(e.clientX-r.left)/r.width,y=(e.clientY-r.top)/r.height;el.style.setProperty('--sg7-card-x',(x*100)+'%');el.style.setProperty('--sg7-card-y',(y*100)+'%');el.style.transform='perspective(1000px) rotateX('+((.5-y)*3.5).toFixed(2)+'deg) rotateY('+((x-.5)*4).toFixed(2)+'deg) translateY(-3px)';});el.addEventListener('pointerleave',()=>{el.style.transform='';});});
 const portrait=document.querySelector('.portrait-area .photo');if(portrait){portrait.addEventListener('pointermove',e=>{const r=portrait.getBoundingClientRect(),x=(e.clientX-r.left)/r.width,y=(e.clientY-r.top)/r.height;portrait.style.transform='perspective(900px) rotateX('+((.5-y)*3).toFixed(2)+'deg) rotateY('+((x-.5)*4).toFixed(2)+'deg)';});portrait.addEventListener('pointerleave',()=>{portrait.style.transform='';});}
}
})();
