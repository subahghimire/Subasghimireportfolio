/* SG Portfolio Upgrade Suite — local-only previews, responsive comparison and PWA install */
(()=>{
  'use strict';
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const reveal=document.querySelectorAll('.sg-upgrade-reveal');
  if(reduced||!('IntersectionObserver' in window)){reveal.forEach(el=>el.classList.add('is-visible'))}
  else{
    const observer=new IntersectionObserver(entries=>entries.forEach(entry=>{
      if(entry.isIntersecting){entry.target.classList.add('is-visible');observer.unobserve(entry.target)}
    }),{threshold:.12});
    reveal.forEach(el=>observer.observe(el));
  }

  // Showreel file stays local in this browser tab; it is never uploaded automatically.
  const reelInput=document.getElementById('sgReelFile');
  const reelVideo=document.getElementById('sgReelVideo');
  const reelEmpty=document.getElementById('sgReelEmpty');
  const reelStatus=document.getElementById('sgReelStatus');
  let reelUrl='';
  if(reelInput&&reelVideo){
    reelInput.addEventListener('change',()=>{
      const file=reelInput.files&&reelInput.files[0];
      if(!file)return;
      if(!file.type.startsWith('video/')){reelStatus.textContent='Please choose a video file.';reelInput.value='';return}
      if(file.size>450*1024*1024){reelStatus.textContent='Please choose a reel below 450 MB for browser preview.';reelInput.value='';return}
      if(reelUrl)URL.revokeObjectURL(reelUrl);
      reelUrl=URL.createObjectURL(file);
      reelVideo.src=reelUrl;reelVideo.hidden=false;reelEmpty.hidden=true;reelVideo.load();
      reelStatus.textContent='Local preview ready: '+file.name+' · This file has not been uploaded to the live website.';
    });
  }

  // Before/after image comparison with object URLs only.
  const beforeInput=document.getElementById('sgBeforeFile');
  const afterInput=document.getElementById('sgAfterFile');
  const beforeImg=document.getElementById('sgBeforeImg');
  const afterImg=document.getElementById('sgAfterImg');
  const afterWrap=document.getElementById('sgAfterWrap');
  const divider=document.getElementById('sgCompareLine');
  const slider=document.getElementById('sgCompareRange');
  const compareStatus=document.getElementById('sgCompareStatus');
  const emptyCompare=document.getElementById('sgComparePlaceholder');
  const urls={before:'',after:''};
  const renderCompare=()=>{
    const pct=Number(slider&&slider.value||50);
    if(afterWrap)afterWrap.style.clipPath='inset(0 0 0 '+pct+'%)';
    if(divider)divider.style.left=pct+'%';
  };
  const setCompareFile=(side,file)=>{
    if(!file)return;
    if(!file.type.startsWith('image/')){compareStatus.textContent='Please choose an image for '+side+'.';return}
    if(file.size>20*1024*1024){compareStatus.textContent='Each image should be under 20 MB.';return}
    if(urls[side])URL.revokeObjectURL(urls[side]);
    urls[side]=URL.createObjectURL(file);
    const img=side==='before'?beforeImg:afterImg;
    img.src=urls[side];img.hidden=false;
    if(emptyCompare)emptyCompare.hidden=true;
    compareStatus.textContent=(beforeImg&&!beforeImg.hidden&&afterImg&&!afterImg.hidden)
      ?'Both images loaded. Drag the slider to compare.'
      :'Image loaded. Add the other image to complete the comparison.';
  };
  if(beforeInput&&afterInput&&beforeImg&&afterImg){
    beforeInput.addEventListener('change',()=>setCompareFile('before',beforeInput.files&&beforeInput.files[0]));
    afterInput.addEventListener('change',()=>setCompareFile('after',afterInput.files&&afterInput.files[0]));
  }
  if(slider)slider.addEventListener('input',renderCompare);
  renderCompare();

  // Progressive Web App install prompt. iOS instructions remain visible as a fallback.
  let installPrompt=null;
  const installButton=document.getElementById('sgInstallButton');
  const installStatus=document.getElementById('sgInstallStatus');
  if(installButton){
    window.addEventListener('beforeinstallprompt',event=>{
      event.preventDefault();installPrompt=event;installButton.hidden=false;
      installButton.textContent='INSTALL PORTFOLIO APP';
      if(installStatus)installStatus.textContent='This browser can install the portfolio as an app.';
    });
    installButton.addEventListener('click',async()=>{
      if(!installPrompt){
        if(installStatus)installStatus.textContent='On iPhone: Safari → Share → Add to Home Screen. On Android: Chrome menu → Install app or Add to Home screen.';
        return;
      }
      installPrompt.prompt();
      const choice=await installPrompt.userChoice;
      if(installStatus)installStatus.textContent=choice&&choice.outcome==='accepted'?'Install started. Open it from your home screen.':'Install was dismissed. You can install later from the browser menu.';
      installPrompt=null;installButton.hidden=true;
    });
    window.addEventListener('appinstalled',()=>{
      installButton.hidden=true;
      if(installStatus)installStatus.textContent='Portfolio app installed successfully.';
    });
  }
})();
