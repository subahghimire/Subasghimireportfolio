/* SG Red Newsroom motion controller — one lightweight hero canvas and showcase observer. */
(()=>{
  'use strict';
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const showcase=document.querySelector('.sg-graphics');
  if(showcase&&'IntersectionObserver' in window&&!reduced){
    const observer=new IntersectionObserver(entries=>{
      for(const entry of entries){
        if(entry.isIntersecting){
          entry.target.classList.add('is-in-view');
          observer.unobserve(entry.target);
        }
      }
    },{threshold:.16});
    observer.observe(showcase);
  }
  const hero=document.querySelector('.hero');
  if(!hero||reduced||!('requestAnimationFrame' in window))return;
  const canvas=document.createElement('canvas');
  canvas.className='sg-portfolio-canvas';
  canvas.setAttribute('aria-hidden','true');
  hero.prepend(canvas);
  const ctx=canvas.getContext&&canvas.getContext('2d',{alpha:true});
  if(!ctx){canvas.remove();return;}
  let width=1,height=1,ratio=1,points=[],frame=0,visible=true,last=0;
  const mobile=window.matchMedia('(max-width:700px)').matches;
  const count=mobile?17:34;
  const resize=()=>{
    const rect=hero.getBoundingClientRect();
    width=Math.max(1,rect.width);
    height=Math.max(1,rect.height);
    ratio=Math.min(window.devicePixelRatio||1,mobile?1:1.25);
    canvas.width=Math.round(width*ratio);
    canvas.height=Math.round(height*ratio);
    ctx.setTransform(ratio,0,0,ratio,0,0);
    points=Array.from({length:count},()=>({
      x:Math.random()*width,y:Math.random()*height,
      vx:(Math.random()-.5)*(mobile?.11:.18),
      vy:(Math.random()-.5)*(mobile?.09:.14),
      r:Math.random()*1.15+.45
    }));
  };
  const draw=time=>{
    frame=0;
    if(!visible||document.hidden)return;
    if(time-last<40){frame=requestAnimationFrame(draw);return}
    last=time;
    ctx.clearRect(0,0,width,height);
    for(let i=0;i<points.length;i++){
      const p=points[i];
      p.x+=p.vx;p.y+=p.vy;
      if(p.x<0||p.x>width)p.vx*=-1;
      if(p.y<0||p.y>height)p.vy*=-1;
      ctx.beginPath();ctx.arc(p.x,p.y,p.r,0,Math.PI*2);
      ctx.fillStyle='rgba(246,111,137,.68)';ctx.fill();
      for(let j=i+1;j<points.length;j++){
        const q=points[j],dx=p.x-q.x,dy=p.y-q.y,distance=Math.hypot(dx,dy),limit=mobile?78:112;
        if(distance<limit){
          ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.lineTo(q.x,q.y);
          ctx.strokeStyle='rgba(221,65,97,'+((1-distance/limit)*(mobile?.09:.15))+')';
          ctx.lineWidth=.65;ctx.stroke();
        }
      }
    }
    frame=requestAnimationFrame(draw);
  };
  const start=()=>{if(visible&&!document.hidden&&!frame)frame=requestAnimationFrame(draw)};
  const stop=()=>{if(frame){cancelAnimationFrame(frame);frame=0}};
  resize();
  if('ResizeObserver' in window){new ResizeObserver(resize).observe(hero)}else{window.addEventListener('resize',resize,{passive:true})}
  if('IntersectionObserver' in window){
    const heroObserver=new IntersectionObserver(entries=>{
      visible=entries[0].isIntersecting;
      if(visible)start();else stop();
    },{threshold:0});
    heroObserver.observe(hero);
  }
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();else start()});
  start();
})();
