/* SG Motion Graphics V5 — efficient canvas particles and tiny UI enhancements. */
(() => {
 const reduce=window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
 const fine=window.matchMedia?.('(hover:hover) and (pointer:fine)').matches;
 const hero=document.querySelector('.hero');
 if(!hero)return;

 // Add an unobtrusive reading-progress indicator.
 const progress=document.createElement('div');
 progress.id='sg-v5-progress';progress.setAttribute('aria-hidden','true');
 document.body.appendChild(progress);
 let scrollQueued=false;
 const updateProgress=()=>{
   const max=document.documentElement.scrollHeight-window.innerHeight;
   progress.style.transform='scaleX('+ (max>0?window.scrollY/max:0) +')';
   scrollQueued=false;
 };
 window.addEventListener('scroll',()=>{if(!scrollQueued){scrollQueued=true;requestAnimationFrame(updateProgress)}},{passive:true});
 updateProgress();

 // Canvas constellation: rendered only in the hero, capped by device pixel ratio and particle count.
 if(!reduce && 'HTMLCanvasElement' in window){
   const canvas=document.createElement('canvas');
   canvas.id='sg-v5-particles';canvas.setAttribute('aria-hidden','true');
   hero.prepend(canvas);
   const ctx=canvas.getContext('2d',{alpha:true});
   if(ctx){
     let w=0,h=0,dpr=1,points=[],raf=0,last=0,visible=true;
     const pointer={x:-1000,y:-1000};
     const resize=()=>{
       const r=hero.getBoundingClientRect();
       dpr=Math.min(window.devicePixelRatio||1,1.5);w=Math.max(1,r.width);h=Math.max(1,r.height);
       canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
       ctx.setTransform(dpr,0,0,dpr,0,0);
       const count=Math.min(fine?64:26,Math.max(18,Math.round(w/18)));
       points=Array.from({length:count},()=>({x:Math.random()*w,y:Math.random()*h,vx:(Math.random()-.5)*.22,vy:(Math.random()-.5)*.22,r:.6+Math.random()*1.2}));
     };
     const draw=(time)=>{
       raf=0;if(!visible||document.hidden)return;
       if(time-last<32){raf=requestAnimationFrame(draw);return}last=time;
       ctx.clearRect(0,0,w,h);
       for(let i=0;i<points.length;i++){
         const p=points[i];p.x+=p.vx;p.y+=p.vy;
         if(p.x<0||p.x>w)p.vx*=-1;if(p.y<0||p.y>h)p.vy*=-1;
         if(fine){const dx=pointer.x-p.x,dy=pointer.y-p.y,dist=Math.hypot(dx,dy);if(dist<130){p.x-=dx/dist*.12;p.y-=dy/dist*.12}}
         ctx.beginPath();ctx.arc(p.x,p.y,p.r,0,Math.PI*2);
         ctx.fillStyle='rgba(168,220,255,.62)';ctx.fill();
         for(let j=i+1;j<points.length;j++){
           const q=points[j],dx=p.x-q.x,dy=p.y-q.y,dist=Math.hypot(dx,dy);
           if(dist<105){ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.lineTo(q.x,q.y);ctx.strokeStyle='rgba(111,190,255,'+(0.12*(1-dist/105))+')';ctx.lineWidth=.7;ctx.stroke()}
         }
       }
       raf=requestAnimationFrame(draw);
     };
     const start=()=>{if(!raf&&visible&&!document.hidden)raf=requestAnimationFrame(draw)};
     const stop=()=>{if(raf)cancelAnimationFrame(raf);raf=0};
     resize();start();
     window.addEventListener('resize',resize,{passive:true});
     if(fine)hero.addEventListener('pointermove',e=>{const r=hero.getBoundingClientRect();pointer.x=e.clientX-r.left;pointer.y=e.clientY-r.top},{passive:true});
     document.addEventListener('visibilitychange',()=>document.hidden?stop():start());
     if('IntersectionObserver'in window){new IntersectionObserver(entries=>{visible=entries[0].isIntersecting;visible?start():stop()},{threshold:0}).observe(hero)}
   }
 }

 // Highlight each card at the pointer position without expensive layout work.
 if(fine&&!reduce){
   document.querySelectorAll('.work,.svc').forEach(card=>{
     card.addEventListener('pointermove',e=>{
       const r=card.getBoundingClientRect();
       card.style.setProperty('--sg-card-x',(e.clientX-r.left)+'px');
       card.style.setProperty('--sg-card-y',(e.clientY-r.top)+'px');
     },{passive:true});
   });
 }
 // Mark chapters as they enter the viewport.
 if(!reduce&&'IntersectionObserver'in window){
   const io=new IntersectionObserver(entries=>entries.forEach(e=>{
     if(e.isIntersecting){e.target.classList.add('sg-v5-seen');io.unobserve(e.target)}
   }),{threshold:.18});
   document.querySelectorAll('.block').forEach(el=>io.observe(el));
 }
})();