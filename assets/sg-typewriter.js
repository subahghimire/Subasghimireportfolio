/* Accessible, lightweight typewriter animation for homepage hero and section headings. */
(()=> {
  'use strict';
  const reduced=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if(reduced)return;
  const charDelay=27;
  function animate(el,startDelay=0){
    if(!el||el.dataset.sgTyped==='true')return;
    el.dataset.sgTyped='true';
    const original=el.textContent||'';
    if(!original.trim())return;
    el.setAttribute('aria-label',original);
    el.classList.add('sg-typewriting');
    let count=0;
    const walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);
    const nodes=[];
    while(walker.nextNode())nodes.push(walker.currentNode);
    nodes.forEach(node=>{
      const value=node.nodeValue||'';
      const fragment=document.createDocumentFragment();
      for(const char of value){
        const span=document.createElement('span');
        span.className='sg-typewriter-char';
        span.setAttribute('aria-hidden','true');
        span.textContent=char;
        span.style.setProperty('--sg-type-delay',(startDelay+count*charDelay)+'ms');
        fragment.appendChild(span);
        count++;
      }
      node.parentNode.replaceChild(fragment,node);
    });
    const caret=document.createElement('span');
    caret.className='sg-typewriter-caret';
    caret.setAttribute('aria-hidden','true');
    el.appendChild(caret);
    window.setTimeout(()=>el.classList.add('sg-type-done'),startDelay+count*charDelay+260);
  }
  const hero=document.querySelector('.hero-copy');
  if(hero){
    animate(hero.querySelector('.eyebrow'),0);
    animate(hero.querySelector('h1'),720);
    animate(hero.querySelector('.lead'),1500);
  }
  const headings=[...document.querySelectorAll('main .block h2, main .block h3')];
  if(!('IntersectionObserver' in window)){
    headings.forEach(el=>animate(el));
  }else{
    const observer=new IntersectionObserver(entries=>{
      entries.forEach(entry=>{
        if(entry.isIntersecting){
          animate(entry.target);
          observer.unobserve(entry.target);
        }
      });
    },{threshold:.22});
    headings.forEach(el=>observer.observe(el));
  }
})();