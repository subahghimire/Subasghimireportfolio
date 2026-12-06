/* SG Motion Preview controller — no uploads, no external dependencies. */
(()=>{
 'use strict';
 const stage=document.querySelector('.stage');
 const style=document.getElementById('motionStyle');
 const button=document.getElementById('motionPreview');
 const status=document.getElementById('status');
 if(!stage||!style||!button)return;
 const reduced=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
 let replayTimer=0;
 style.addEventListener('change',()=>{stage.dataset.motion=style.value;});
 stage.dataset.motion=style.value;
 button.addEventListener('click',()=>{
   if(reduced){if(status)status.textContent='Motion preview is disabled by your reduced-motion accessibility setting.';return;}
   window.clearTimeout(replayTimer);
   stage.classList.remove('is-playing');
   void stage.offsetWidth;
   stage.classList.add('is-playing');
   button.textContent='↻ REPLAY ANIMATION';
   if(status)status.textContent='Playing '+style.options[style.selectedIndex].text+' preview. PNG export remains a transparent still image.';
   replayTimer=window.setTimeout(()=>stage.classList.remove('is-playing'),1900);
 });
})();
