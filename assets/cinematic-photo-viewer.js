/* Cinematic photo viewer for non-portfolio content images. */
(()=>{'use strict';
 if(window.__cinematicPhotoViewer)return;window.__cinematicPhotoViewer=true;
 const excluded='a,button,[role="button"],.work,.work-grid,.portfolio,.portfolio-grid,.portfolio-item,.project-card,#work,.editor,.canvas,.canvas-wrap,.preview,.preview-area,.thumbnail,.thumbnail-preview,.image-editor,.image-workspace,[contenteditable="true"],label';
 const css=`
 #cinemaPhotoViewer{position:fixed;inset:0;z-index:2147483000;display:grid;place-items:center;padding:clamp(12px,3vw,34px);background:rgba(3,5,13,.86);backdrop-filter:blur(22px) saturate(135%);-webkit-backdrop-filter:blur(22px) saturate(135%);opacity:0;visibility:hidden;transition:opacity .32s ease,visibility .32s ease}
 #cinemaPhotoViewer.is-open{opacity:1;visibility:visible}
 #cinemaPhotoViewer .cpv-stage{position:relative;width:min(94vw,1200px);height:min(88dvh,850px);display:grid;place-items:center;perspective:1400px}
 #cinemaPhotoViewer .cpv-frame{position:relative;max-width:100%;max-height:100%;padding:clamp(7px,1.2vw,14px);border:1px solid rgba(255,255,255,.22);border-radius:22px;background:linear-gradient(145deg,rgba(255,255,255,.18),rgba(255,255,255,.035) 42%,rgba(118,155,255,.10));box-shadow:0 40px 120px rgba(0,0,0,.58),0 0 0 1px rgba(255,255,255,.035),0 0 70px rgba(115,139,255,.12);transform:translateY(24px) rotateX(5deg) scale(.94);transition:transform .48s cubic-bezier(.2,.8,.2,1)}
 #cinemaPhotoViewer.is-open .cpv-frame{transform:translateY(0) rotateX(0) scale(1)}
 #cinemaPhotoViewer img{display:block;max-width:min(86vw,1160px);max-height:calc(86dvh - 64px);width:auto;height:auto;object-fit:contain;border-radius:13px;box-shadow:0 18px 65px rgba(0,0,0,.38)}
 #cinemaPhotoViewer .cpv-btn{position:absolute;display:grid;place-items:center;width:46px;height:46px;border:1px solid rgba(255,255,255,.2);border-radius:50%;background:rgba(13,17,31,.7);color:#fff;font:24px/1 system-ui;cursor:pointer;backdrop-filter:blur(12px);transition:background .2s,transform .2s}
 #cinemaPhotoViewer .cpv-btn:hover{background:rgba(102,123,255,.45);transform:scale(1.07)}
 #cinemaPhotoViewer .cpv-close{top:12px;right:12px}
 #cinemaPhotoViewer .cpv-prev{left:12px;top:50%;transform:translateY(-50%)}
 #cinemaPhotoViewer .cpv-next{right:12px;top:50%;transform:translateY(-50%)}
 #cinemaPhotoViewer .cpv-caption{position:absolute;left:50%;bottom:12px;transform:translateX(-50%);max-width:80%;padding:8px 14px;border:1px solid rgba(255,255,255,.14);border-radius:99px;background:rgba(9,12,24,.72);color:rgba(255,255,255,.86);font:500 12px/1.3 system-ui;letter-spacing:.04em;text-align:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
 img.cpv-clickable{cursor:zoom-in}
 @media(max-width:640px){#cinemaPhotoViewer{padding:8px}#cinemaPhotoViewer .cpv-stage{width:100%;height:86dvh}#cinemaPhotoViewer .cpv-frame{padding:6px;border-radius:16px}#cinemaPhotoViewer img{max-width:calc(100vw - 34px);max-height:76dvh;border-radius:10px}#cinemaPhotoViewer .cpv-btn{width:40px;height:40px}#cinemaPhotoViewer .cpv-close{top:4px;right:4px}#cinemaPhotoViewer .cpv-prev{left:4px}#cinemaPhotoViewer .cpv-next{right:4px}#cinemaPhotoViewer .cpv-caption{bottom:4px;font-size:11px}}
 @media(prefers-reduced-motion:reduce){#cinemaPhotoViewer,#cinemaPhotoViewer .cpv-frame{transition:none}}
 `;
 const style=document.createElement('style');style.textContent=css;document.head.appendChild(style);
 const viewer=document.createElement('div');viewer.id='cinemaPhotoViewer';viewer.setAttribute('role','dialog');viewer.setAttribute('aria-modal','true');viewer.setAttribute('aria-label','Photo viewer');
 viewer.innerHTML='<button class="cpv-btn cpv-close" type="button" aria-label="Close photo">×</button><div class="cpv-stage"><div class="cpv-frame"><img alt=""></div></div><button class="cpv-btn cpv-prev" type="button" aria-label="Previous photo">‹</button><button class="cpv-btn cpv-next" type="button" aria-label="Next photo">›</button><div class="cpv-caption" aria-live="polite"></div>';
 document.body.appendChild(viewer);
 const photo=viewer.querySelector('img'),caption=viewer.querySelector('.cpv-caption'),close=viewer.querySelector('.cpv-close');
 let items=[],index=0,previousFocus=null,touchX=0;
 const collect=()=>Array.from(document.querySelectorAll('img')).filter(img=>{if(!img.currentSrc&&!img.src)return false;if(img.naturalWidth===0&&img.complete)return false;if(img.closest(excluded))return false;if(img.closest('#cinemaPhotoViewer'))return false;if(img.hasAttribute('data-no-photo-viewer'))return false;return true});
 const show=i=>{items=collect();if(!items.length)return;index=(i+items.length)%items.length;const img=items[index];photo.src=img.currentSrc||img.src;photo.alt=img.alt||'Photo';caption.textContent=img.alt||('Photo '+(index+1)+' of '+items.length);viewer.classList.add('is-open');document.body.style.overflow='hidden';close.focus({preventScroll:true});};
 const hide=()=>{viewer.classList.remove('is-open');document.body.style.overflow='';photo.removeAttribute('src');if(previousFocus&&previousFocus.isConnected)previousFocus.focus({preventScroll:true});};
 const step=d=>show(index+d);
 document.addEventListener('click',e=>{const img=e.target.closest&&e.target.closest('img');if(!img||img.closest('#cinemaPhotoViewer')||img.closest(excluded)||img.hasAttribute('data-no-photo-viewer'))return;if(!img.complete||!img.naturalWidth)return;e.preventDefault();e.stopPropagation();previousFocus=document.activeElement;show(collect().indexOf(img));},true);
 viewer.querySelector('.cpv-prev').addEventListener('click',()=>step(-1));
 viewer.querySelector('.cpv-next').addEventListener('click',()=>step(1));
 close.addEventListener('click',hide);
 viewer.addEventListener('click',e=>{if(e.target===viewer)hide();});
 document.addEventListener('keydown',e=>{if(!viewer.classList.contains('is-open'))return;if(e.key==='Escape'){e.preventDefault();hide();}else if(e.key==='ArrowLeft')step(-1);else if(e.key==='ArrowRight')step(1);});
 viewer.addEventListener('touchstart',e=>{touchX=e.changedTouches[0].clientX;},{passive:true});
 viewer.addEventListener('touchend',e=>{const dx=e.changedTouches[0].clientX-touchX;if(Math.abs(dx)>55)step(dx<0?1:-1);},{passive:true});
 document.querySelectorAll('img').forEach(img=>{if(!img.closest(excluded)&&!img.hasAttribute('data-no-photo-viewer'))img.classList.add('cpv-clickable');});
})();