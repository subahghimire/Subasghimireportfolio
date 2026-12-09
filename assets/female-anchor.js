(()=>{
const api=window.__femaleAnchorApi,btn=document.getElementById("generateAnchorVideo"),status=document.getElementById("anchorVideoStatus"),canvas=document.getElementById("femaleAnchorCanvas");
if(!api||!btn||!canvas)return;
const ctx=canvas.getContext("2d");
function draw(w,h,level,t){
 const u=Math.min(w/720,h/720),cx=w/2,fy=h*.34,rx=104*u,ry=133*u;
 const bg=ctx.createLinearGradient(0,0,w,h);bg.addColorStop(0,"#081626");bg.addColorStop(.55,"#142c40");bg.addColorStop(1,"#07111c");ctx.fillStyle=bg;ctx.fillRect(0,0,w,h);
 for(let i=0;i<4;i++){const x=w*(.12+i*.25),g=ctx.createRadialGradient(x,h*.15,2,x,h*.15,w*.18);g.addColorStop(0,"#d8b77b30");g.addColorStop(1,"#d8b77b00");ctx.fillStyle=g;ctx.fillRect(x-w*.18,0,w*.36,h*.55)}
 ctx.strokeStyle="#c7a46a33";ctx.lineWidth=2*u;for(let y=h*.12;y<h*.7;y+=h*.12){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(w,y);ctx.stroke()}
 ctx.fillStyle="#211a1c";ctx.beginPath();ctx.ellipse(cx,fy+35*u,rx*1.16,ry*1.25,0,0,Math.PI*2);ctx.fill();
 ctx.fillStyle="#26384a";ctx.beginPath();ctx.moveTo(cx-rx*2.25,h*.94);ctx.quadraticCurveTo(cx-rx*2.15,h*.63,cx-rx*.8,h*.59);ctx.lineTo(cx+rx*.8,h*.59);ctx.quadraticCurveTo(cx+rx*2.15,h*.63,cx+rx*2.25,h*.94);ctx.closePath();ctx.fill();
 ctx.fillStyle="#e8e0d5";ctx.beginPath();ctx.moveTo(cx-rx*.42,h*.59);ctx.lineTo(cx,h*.77);ctx.lineTo(cx+rx*.42,h*.59);ctx.fill();
 ctx.fillStyle="#bd866c";ctx.fillRect(cx-25*u,fy+ry*.72,50*u,75*u);
 ctx.fillStyle="#d8a187";ctx.beginPath();ctx.ellipse(cx,fy,rx,ry,0,0,Math.PI*2);ctx.fill();
 ctx.fillStyle="#211a1c";ctx.beginPath();ctx.moveTo(cx-rx,fy-10*u);ctx.quadraticCurveTo(cx-rx*.95,fy-ry*1.22,cx,fy-ry*1.05);ctx.quadraticCurveTo(cx+rx*1.1,fy-ry*1.08,cx+rx,fy-10*u);ctx.quadraticCurveTo(cx+rx*.62,fy-ry*.7,cx+rx*.42,fy-ry*.73);ctx.quadraticCurveTo(cx,fy-ry*.35,cx-rx*.45,fy-ry*.68);ctx.quadraticCurveTo(cx-rx*.8,fy-ry*.35,cx-rx,fy-10*u);ctx.fill();
 const blink=Math.sin(t*1.8)>.985?.12:1;
 for(const s of [-1,1]){const ex=cx+s*43*u;ctx.strokeStyle="#51362f";ctx.lineWidth=5*u;ctx.beginPath();ctx.moveTo(ex-17*u,fy-25*u);ctx.quadraticCurveTo(ex,fy-34*u,ex+17*u,fy-24*u);ctx.stroke();ctx.fillStyle="#fff8ef";ctx.beginPath();ctx.ellipse(ex,fy+u,17*u,9*u*blink,0,0,Math.PI*2);ctx.fill();ctx.fillStyle="#34282a";ctx.beginPath();ctx.arc(ex,fy+u,6*u,0,Math.PI*2);ctx.fill()}
 ctx.fillStyle="#a96f5e";ctx.beginPath();ctx.moveTo(cx,fy+4*u);ctx.lineTo(cx-9*u,fy+45*u);ctx.quadraticCurveTo(cx,fy+52*u,cx+10*u,fy+44*u);ctx.fill();
 const mouth=(4+Math.min(1,level*2.7)*31+Math.abs(Math.sin(t*7))*3)*u;ctx.fillStyle="#642d35";ctx.beginPath();ctx.ellipse(cx,fy+77*u,24*u,Math.max(3*u,mouth),0,0,Math.PI*2);ctx.fill();if(mouth>10*u){ctx.fillStyle="#fff0e8";ctx.fillRect(cx-15*u,fy+72*u,30*u,Math.min(mouth*.28,7*u))}
 ctx.fillStyle="#d9b46e";for(const s of [-1,1]){ctx.beginPath();ctx.arc(cx+s*rx*.94,fy+63*u,5*u,0,Math.PI*2);ctx.fill()}
 const gesture=Math.sin(t*2.35),lift=.5+.5*Math.sin(t*2.35+1.1);
 for(const s of [-1,1]){const sx=cx+s*rx*1.38,sy=h*.69,ex=cx+s*(rx*1.55+gesture*25*u),ey=h*(.74-lift*.07),hx=ex+s*35*u,hy=ey-35*u-lift*22*u;ctx.strokeStyle="#26384a";ctx.lineWidth=36*u;ctx.lineCap="round";ctx.beginPath();ctx.moveTo(sx,sy);ctx.quadraticCurveTo(ex,ey+20*u,hx,hy);ctx.stroke();ctx.strokeStyle="#d8a187";ctx.lineWidth=18*u;ctx.beginPath();ctx.moveTo(hx,hy);ctx.lineTo(hx+s*8*u,hy-23*u);ctx.stroke();ctx.fillStyle="#d8a187";ctx.beginPath();ctx.arc(hx+s*8*u,hy-25*u,13*u,0,Math.PI*2);ctx.fill()}
 ctx.fillStyle="#172333";ctx.fillRect(w*.04,h*.91,w*.92,h*.09);ctx.fillStyle="#b88b51";ctx.fillRect(w*.04,h*.91,w*.92,3*u);
}
canvas.style.display="block";
 canvas.width=720;canvas.height=1280;
 draw(720,1280,0,0);
 let idleRaf=0,idleStart=performance.now();
 const idlePreview=()=>{if(canvas.dataset.recording==="true")return;const t=(performance.now()-idleStart)/1000;draw(canvas.width,canvas.height,0,t);idleRaf=requestAnimationFrame(idlePreview)};
 idleRaf=requestAnimationFrame(idlePreview);
 btn.disabled=!api.audioUrl;
const voiceBtn=document.getElementById("generateVoice");voiceBtn?.addEventListener("click",()=>{btn.disabled=true;status.textContent="AI audio बनेपछि यहाँ क्लिक गर्नुहोस्।"});api.audio?.addEventListener("loadeddata",()=>{if(api.audioUrl){btn.disabled=false;status.textContent="AI audio तयार भयो। अब Generate Female Anchor Video थिच्नुहोस्।"}});
document.getElementById("voiceText")?.addEventListener("input",()=>{btn.disabled=true;status.textContent="Script परिवर्तन भयो। नयाँ audio generate गर्नुहोस्।"});
btn.addEventListener("click",async()=>{
 const audio=api.audio;if(!api.audioUrl||!audio?.src){status.textContent="पहिले AI Voice Audio तयार गर्नुहोस्।";return}
 if(!window.MediaRecorder||!canvas.captureStream){status.textContent="Android Chrome वा desktop Chrome मा प्रयास गर्नुहोस्।";return}
 btn.disabled=true;canvas.dataset.recording="true";cancelAnimationFrame(idleRaf);api.downloadVideo.hidden=true;api.videoPreview.style.display="none";
 const portrait=api.videoFormat==="9:16",w=portrait?720:1280,h=portrait?1280:720;canvas.width=w;canvas.height=h;canvas.style.display="block";
 let raf=0,oldEnded=audio.onended,started=0;
 try{
  let ac=api.mediaAudioContext,source=api.mediaAudioSource;
  if(!ac){const AC=window.AudioContext||window.webkitAudioContext;if(!AC)throw Error("यो browser मा audio processing उपलब्ध छैन।");ac=new AC();source=ac.createMediaElementSource(audio);source.connect(ac.destination);api.mediaAudioContext=ac;api.mediaAudioSource=source}
  const analyser=ac.createAnalyser();analyser.fftSize=256;const bins=new Uint8Array(analyser.frequencyBinCount);source.connect(analyser);
  const dest=ac.createMediaStreamDestination();analyser.connect(dest);const stream=canvas.captureStream(30);dest.stream.getAudioTracks().forEach(t=>stream.addTrack(t));
  const mime=["video/webm;codecs=vp9,opus","video/webm;codecs=vp8,opus","video/webm"].find(t=>MediaRecorder.isTypeSupported(t));if(!mime)throw Error("Supported video format भेटिएन।");
  const recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:6000000}),chunks=[];recorder.ondataavailable=e=>{if(e.data?.size)chunks.push(e.data)};
  const paint=()=>{analyser.getByteFrequencyData(bins);let sum=0;for(const v of bins)sum+=v;const level=sum/(bins.length*255),t=(performance.now()-started)/1000;draw(w,h,level,t);if(recorder.state==="recording")raf=requestAnimationFrame(paint)};
  const cleanup=()=>{cancelAnimationFrame(raf);stream.getTracks().forEach(t=>t.stop());try{source.disconnect(analyser);analyser.disconnect(dest)}catch{}audio.onended=oldEnded;canvas.dataset.recording="false";idleStart=performance.now();idleRaf=requestAnimationFrame(idlePreview)};
  recorder.onstop=async()=>{cleanup();try{const webm=new Blob(chunks,{type:mime});if(!webm.size)throw Error("खाली भिडियो बन्यो।");let blob=webm,ext="webm";try{blob=await api.convertWebmToMp4(webm);ext="mp4"}catch(e){console.warn("MP4 conversion unavailable; using WebM",e)}if(api.videoUrl)URL.revokeObjectURL(api.videoUrl);const url=URL.createObjectURL(blob);api.videoUrl=url;api.videoPreview.src=url;api.videoPreview.style.display="block";api.videoPreview.load();api.downloadVideo.href=url;api.downloadVideo.download="female-talking-anchor."+ext;api.downloadVideo.textContent="DOWNLOAD ANCHOR VIDEO ("+ext.toUpperCase()+")";api.downloadVideo.hidden=false;if(api.exportVideoBtn)api.exportVideoBtn.disabled=false;status.textContent="✓ महिला anchor video तयार भयो। Audio अनुसार मुखको चाल र हातका gestures समावेश छन्। "+ext.toUpperCase()+" डाउनलोड गर्नुहोस्।"}catch(e){status.textContent="Video export त्रुटि: "+(e.message||"फेरि प्रयास गर्नुहोस्।")}finally{btn.disabled=false}};
  audio.onended=()=>{if(recorder.state==="recording")recorder.stop()};
  await ac.resume();audio.pause();audio.currentTime=0;started=performance.now();draw(w,h,0,0);recorder.start(500);paint();await audio.play();status.textContent="महिला anchor बोलिरहेको भिडियो बनिरहेको छ… Audio सकिएपछि download तयार हुन्छ।";
 }catch(e){btn.disabled=false;canvas.dataset.recording="false";idleStart=performance.now();idleRaf=requestAnimationFrame(idlePreview);status.textContent="Anchor video बनाउन सकिएन: "+(e.message||"Chrome मा फेरि प्रयास गर्नुहोस्।")}
});
})();