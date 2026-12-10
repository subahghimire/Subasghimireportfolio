/* Ultra Motion — reveal-on-scroll and gentle pointer depth */
(()=>{'use strict';
 const reduce=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
 const targets=[...document.querySelectorAll('.block,.credits,.marquee,.contact,.work,.svc,.tool')];
 if(!reduce&&'IntersectionObserver'in window){
  const style=document.createElement('style');style.textContent='.motion-ready .motion-reveal{opacity:0;transform:translateY(22px);filter:blur(3px);transition:opacity .75s ease,transform .75s cubic-bezier(.2,.7,.2,1),filter .75s ease}.motion-ready .motion-reveal.is-visible{opacity:1;transform:none;filter:none}@media(prefers-reduced-motion:reduce){.motion-ready .motion-reveal{opacity:1;transform:none;filter:none}}';document.head.append(style);
  document.documentElement.classList.add('motion-ready');
  const io=new IntersectionObserver(entries=>entries.forEach(e=>{if(e.isIntersecting){e.target.classList.add('is-visible');io.unobserve(e.target)}}),{threshold:.12,rootMargin:'0px 0px -35px 0px'});
  targets.forEach((el,i)=>{el.classList.add('motion-reveal');if(el.classList.contains('work')||el.classList.contains('svc')||el.classList.contains('tool'))el.style.transitionDelay=(Math.min(i%4,3)*65)+'ms';io.observe(el)});
 }
 if(!reduce&&window.matchMedia('(pointer:fine)').matches){
  document.querySelectorAll('.work,.tool').forEach(card=>{
   card.addEventListener('pointermove',e=>{const r=card.getBoundingClientRect(),x=(e.clientX-r.left)/r.width-.5,y=(e.clientY-r.top)/r.height-.5;card.style.transform='translateY(-5px) perspective(900px) rotateX('+(-y*2.2)+'deg) rotateY('+(x*2.2)+'deg)'});
   card.addEventListener('pointerleave',()=>{card.style.transform=''});
  });
 }
})();