/* Lightweight ambient particle field for the homepage. */
(()=>{'use strict';
 const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
 if(reduce||document.getElementById('nx-spacefield'))return;
 const canvas=document.createElement('canvas');canvas.id='nx-spacefield';canvas.setAttribute('aria-hidden','true');document.body.prepend(canvas);
 const ctx=canvas.getContext('2d',{alpha:true});if(!ctx)return;
 let w=0,h=0,dpr=1,points=[],raf=0,last=0;
 const mobile=matchMedia('(max-width:700px)').matches;
 const count=mobile?34:76;
 const resize=()=>{dpr=Math.min(devicePixelRatio||1,1.5);w=innerWidth;h=innerHeight;canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);canvas.style.width=w+'px';canvas.style.height=h+'px';ctx.setTransform(dpr,0,0,dpr,0,0);points=Array.from({length:count},()=>({x:Math.random()*w,y:Math.random()*h,vx:(Math.random()-.5)*.16,vy:(Math.random()-.5)*.16,r:.5+Math.random()*1.2,a:.18+Math.random()*.45}));};
 const draw=t=>{raf=0;if(document.hidden)return;if(t-last<32){raf=requestAnimationFrame(draw);return}last=t;ctx.clearRect(0,0,w,h);
  for(let i=0;i<points.length;i++){const p=points[i];p.x+=p.vx;p.y+=p.vy;if(p.x<0||p.x>w)p.vx*=-1;if(p.y<0||p.y>h)p.vy*=-1;
   ctx.beginPath();ctx.arc(p.x,p.y,p.r,0,Math.PI*2);ctx.fillStyle='rgba(158,222,255,'+p.a+')';ctx.fill();
   for(let j=i+1;j<points.length;j++){const q=points[j],dx=p.x-q.x,dy=p.y-q.y,dist=Math.hypot(dx,dy);if(dist<(mobile?72:112)){ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.lineTo(q.x,q.y);ctx.strokeStyle='rgba(116,177,255,'+((1-dist/(mobile?72:112))*.105)+')';ctx.lineWidth=.65;ctx.stroke();}}
  }raf=requestAnimationFrame(draw);
 };
 const start=()=>{if(!raf&&!document.hidden)raf=requestAnimationFrame(draw)};const stop=()=>{if(raf)cancelAnimationFrame(raf);raf=0};
 resize();start();addEventListener('resize',resize,{passive:true});document.addEventListener('visibilitychange',()=>document.hidden?stop():start(),{passive:true});
})();
