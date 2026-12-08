(()=>{'use strict';
const $=id=>document.getElementById(id);
const video=$('sourceVideo');
const state={brightness:100,contrast:100,saturation:100,captions:[]};
window.sgReelFx=state;
window.sgReelCaptions=state.captions;
const fmtTime=n=>{n=Math.max(0,Number(n)||0);const h=Math.floor(n/3600),m=Math.floor(n%3600/60),s=Math.floor(n%60),ms=Math.round((n-Math.floor(n))*1000);return String(h).padStart(2,'0')+':'+String(m).padStart(2,'0')+':'+String(s).padStart(2,'0')+','+String(ms).padStart(3,'0')};
const parseTime=s=>{const p=s.trim().replace(',','.').split(':').map(Number);return p.length===3?p[0]*3600+p[1]*60+p[2]:p.length===2?p[0]*60+p[1]:NaN};
const download=(name,content,type='text/plain;charset=utf-8')=>{const blob=new Blob([content],{type}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),3000)};
function parseCaptions(raw){const text=raw.replace(/^\uFEFF/,'').replace(/\r/g,'').replace(/^WEBVTT[^\n]*\n/i,'');const cues=[];for(const block of text.split(/\n\s*\n/)){const lines=block.split('\n').map(x=>x.trim()).filter(Boolean);const ti=lines.findIndex(x=>x.includes('-->'));if(ti<0)continue;const pair=lines[ti].split('-->');const start=parseTime(pair[0].trim().split(/\s+/)[0]),end=parseTime(pair[1].trim().split(/\s+/)[0]);const caption=lines.slice(ti+1).join(' ').replace(/<[^>]*>/g,'').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').trim();if(Number.isFinite(start)&&Number.isFinite(end)&&end>start&&caption)cues.push({start,end,text:caption})}return cues.sort((a,b)=>a.start-b.start)}
function setCaptions(cues){state.captions=cues;window.sgReelCaptions=cues;const ok=!!cues.length;['sgExportTxt','sgExportSrt','sgExportVtt'].forEach(id=>$(id).disabled=!ok);$('sgCaptionStatus').textContent=ok?cues.length+' caption cues loaded. Captions will appear in the preview/export at matching source times.':'No valid subtitle cues found.'}
$('sgCaptionFile').addEventListener('change',async e=>{const file=e.target.files?.[0];if(!file)return;if(file.size>5*1024*1024){$('sgCaptionStatus').textContent='Subtitle file is too large (maximum 5 MB).';return}try{setCaptions(parseCaptions(await file.text()))}catch(err){$('sgCaptionStatus').textContent='Could not read this subtitle file.'}});
$('sgExportTxt').addEventListener('click',()=>download('reel-transcript.txt',state.captions.map(c=>c.text).join('\n')));
$('sgExportSrt').addEventListener('click',()=>download('reel-captions.srt',state.captions.map((c,i)=>(i+1)+'\n'+fmtTime(c.start)+' --> '+fmtTime(c.end)+'\n'+c.text).join('\n\n')+'\n'));
$('sgExportVtt').addEventListener('click',()=>download('reel-captions.vtt','WEBVTT\n\n'+state.captions.map(c=>fmtTime(c.start).replace(',','.')+' --> '+fmtTime(c.end).replace(',','.')+'\n'+c.text).join('\n\n')+'\n'));
function applyFx(){for(const key of ['brightness','contrast','saturation']){const value=Number($('sg'+key[0].toUpperCase()+key.slice(1)).value);state[key]=value;$('sg'+key[0].toUpperCase()+key.slice(1)+'Value').textContent=value+'%'}window.sgReelFx=state}
['sgBrightness','sgContrast','sgSaturation'].forEach(id=>$(id).addEventListener('input',applyFx));
$('sgVolume').addEventListener('input',()=>{video.volume=Number($('sgVolume').value)/100;$('sgVolumeValue').textContent=$('sgVolume').value+'%'});
$('sgMute').addEventListener('change',()=>{video.muted=$('sgMute').checked});
$('sgResetFx').addEventListener('click',()=>{['sgBrightness','sgContrast','sgSaturation'].forEach(id=>$(id).value=100);$('sgVolume').value=100;$('sgMute').checked=false;video.volume=1;video.muted=false;applyFx();$('sgVolumeValue').textContent='100%'});
const sceneBtn=$('sgFindScenes');
video.addEventListener('loadedmetadata',()=>{sceneBtn.disabled=!(video.duration>2)});
function seekTo(t){return new Promise(resolve=>{if(Math.abs(video.currentTime-t)<.03)return resolve();let done=false;const finish=()=>{if(done)return;done=true;video.removeEventListener('seeked',finish);resolve()};video.addEventListener('seeked',finish,{once:true});video.currentTime=t;setTimeout(finish,1800)})}
sceneBtn.addEventListener('click',async()=>{if(!Number.isFinite(video.duration)||video.duration<3)return;sceneBtn.disabled=true;$('sgSceneResults').replaceChildren();$('sgSceneStatus').textContent='Scanning frames locally… keep this tab open.';const wasPlaying=!video.paused,old=video.currentTime;video.pause();const probe=document.createElement('canvas');probe.width=48;probe.height=27;const pctx=probe.getContext('2d',{willReadFrequently:true});let prev=null;const scores=[];const count=Math.min(32,Math.max(12,Math.floor(video.duration/2)));try{for(let i=0;i<count;i++){const t=Math.min(video.duration-.05,(video.duration-.1)*i/(count-1));await seekTo(t);pctx.drawImage(video,0,0,48,27);const data=pctx.getImageData(0,0,48,27).data;const pixels=new Uint8Array(48*27);for(let j=0,k=0;j<data.length;j+=4,k++)pixels[k]=Math.round(.2126*data[j]+.7152*data[j+1]+.0722*data[j+2]);if(prev){let diff=0;for(let k=0;k<pixels.length;k++)diff+=Math.abs(pixels[k]-prev[k]);scores.push({time:t,score:diff/pixels.length})}prev=pixels;$('sgSceneStatus').textContent='Scanning frame '+(i+1)+' of '+count+'…'}scores.sort((a,b)=>b.score-a.score);const minGap=Math.max(3,video.duration*.06),chosen=[];for(const item of scores){if(chosen.every(x=>Math.abs(x.time-item.time)>minGap)){chosen.push(item);if(chosen.length===5)break}}chosen.sort((a,b)=>a.time-b.time);if(!chosen.length){$('sgSceneStatus').textContent='No clear scene changes found.'}else{for(const item of chosen){const b=document.createElement('button');b.type='button';b.textContent=fmtTime(item.time)+' · scene change score '+item.score.toFixed(1);b.addEventListener('click',()=>{const max=Math.max(0,(video.duration||0)-Number($('clipLength').value));const start=Math.min(max,Math.max(0,item.time-.5));$('startTime').value=start.toFixed(1);$('trimRange').value=start;$('trimLabel').textContent=String(Math.floor(start/60)).padStart(2,'0')+':'+String(Math.floor(start%60)).padStart(2,'0');$('sgSceneStatus').textContent='Selected scene change at '+fmtTime(item.time)+'. Press Preview Clip to review.'});$('sgSceneResults').appendChild(b)}$('sgSceneStatus').textContent=chosen.length+' possible scene changes found. Select one to set the trim start.'}}catch(err){$('sgSceneStatus').textContent='Frame scan failed. This source may block canvas access or use an unsupported format.'}finally{await seekTo(old);if(wasPlaying)video.play().catch(()=>{});sceneBtn.disabled=false}});

const transcribeBtn=$('sgTranscribe');
function updateTranscribeAvailability(){const ready=video.readyState>=1&&Number.isFinite(video.duration)&&video.duration>0&&video.duration<=600&&typeof video.captureStream==='function'&&!!window.MediaRecorder;transcribeBtn.disabled=!ready;if(video.duration>600)$('sgTranscribeStatus').textContent='This video is over 10 minutes. Use a shorter video or import an SRT/VTT file.'}
video.addEventListener('loadedmetadata',updateTranscribeAvailability);
video.addEventListener('loadeddata',updateTranscribeAvailability);
$('sgDownloadTranscript').addEventListener('click',()=>{const text=$('sgTranscript').value.trim();if(text)download('reel-full-transcript.txt',text+'\n')});
transcribeBtn.addEventListener('click',async()=>{
 if(transcribeBtn.disabled)return;
 const duration=video.duration,oldTime=video.currentTime,wasPlaying=!video.paused,oldMuted=video.muted,oldVolume=video.volume;
 let captured=null,recorder=null;
 transcribeBtn.disabled=true;$('sgDownloadTranscript').disabled=true;$('sgTranscribeStatus').textContent='Preparing local audio…';
 try{
  captured=video.captureStream();
  const audioTracks=captured.getAudioTracks();
  if(!audioTracks.length)throw new Error('No audio track found. Use a local video file that contains audio.');
  const audioStream=new MediaStream(audioTracks);
  const mime=['audio/webm;codecs=opus','audio/webm','audio/ogg;codecs=opus'].find(t=>MediaRecorder.isTypeSupported(t))||'';
  recorder=new MediaRecorder(audioStream,mime?{mimeType:mime}:undefined);
  const chunks=[];
  const stopped=new Promise((resolve,reject)=>{recorder.ondataavailable=e=>{if(e.data?.size)chunks.push(e.data)};recorder.onerror=()=>reject(new Error('Browser audio recording failed.'));recorder.onstop=()=>resolve(new Blob(chunks,{type:recorder.mimeType||'audio/webm'}))});
  video.pause();await seekTo(0);video.muted=false;video.volume=1;recorder.start(1000);
  const stop=()=>{if(recorder&&recorder.state!=='inactive')recorder.stop()};
  const progress=()=>{$('sgTranscribeStatus').textContent='Recording audio for transcription… '+Math.min(100,Math.round(video.currentTime/duration*100))+'%';if(video.currentTime>=duration-.15)stop()};
  video.addEventListener('ended',stop,{once:true});video.addEventListener('timeupdate',progress);
  await video.play();
  let blob;
  try{blob=await Promise.race([stopped,new Promise((_,reject)=>setTimeout(()=>{stop();reject(new Error('Transcription audio capture timed out.'))},610000))])}finally{video.removeEventListener('timeupdate',progress)}
  if(!blob||!blob.size)throw new Error('No audio data was captured from this video.');
  if(blob.size>2400000)throw new Error('Audio is too large for this quick transcription upload. Try a shorter or lower-bitrate source, or import SRT/VTT.');
  $('sgTranscribeStatus').textContent='Sending audio securely to the website AI service…';
  const dataUrl=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=()=>reject(new Error('Could not prepare audio upload.'));reader.readAsDataURL(blob)});
  const mimeType=(blob.type||'audio/webm').split(';')[0];
  const response=await fetch('/api/transcribe',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({audioBase64:dataUrl.split(',')[1],mimeType})});
  const result=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(result.error||'AI transcription failed.');
  $('sgTranscript').value=result.transcript||'';
  $('sgDownloadTranscript').disabled=!result.transcript;
  $('sgTranscribeStatus').textContent=result.transcript?'Transcript ready · original language detected · '+result.transcript.length.toLocaleString()+' characters.':'No transcript text returned.';
 }catch(error){$('sgTranscribeStatus').textContent=error?.message||'Transcription failed. Try again.'}
 finally{
  if(recorder&&recorder.state!=='inactive'){try{recorder.stop()}catch(e){}}
  if(captured)captured.getTracks().forEach(t=>t.stop());
  video.pause();video.muted=oldMuted;video.volume=oldVolume;
  try{await seekTo(oldTime)}catch(e){}
  if(wasPlaying)video.play().catch(()=>{});
  updateTranscribeAvailability();
 }
});

function projectData(){return{format:'sg-reel-project',version:1,clipLength:Number($('clipLength').value),startTime:Number($('startTime').value),outputResolution:Number($('outputResolution').value),effects:{brightness:state.brightness,contrast:state.contrast,saturation:state.saturation},captions:state.captions}}
$('sgSaveProject').addEventListener('click',()=>{const data=projectData();download('sg-reel-project.json',JSON.stringify(data,null,2),'application/json');try{localStorage.setItem('sg-reel-project-v1',JSON.stringify(data))}catch(e){}$('sgProjectStatus').textContent='Project settings downloaded. Keep the original video file separately.'});
$('sgLoadProject').addEventListener('change',async e=>{const file=e.target.files?.[0];if(!file)return;try{const data=JSON.parse(await file.text());if(data.format!=='sg-reel-project'||data.version!==1)throw new Error('Invalid project');if(data.clipLength){$('clipLength').value=Math.max(30,Math.min(50,Number(data.clipLength)));$('clipLength').dispatchEvent(new Event('input'))}if(Number.isFinite(Number(data.startTime))){$('startTime').value=Number(data.startTime);$('startTime').dispatchEvent(new Event('input'))}if(data.outputResolution)$('outputResolution').value=String(data.outputResolution);for(const key of ['brightness','contrast','saturation'])if(Number.isFinite(Number(data.effects?.[key])))$('sg'+key[0].toUpperCase()+key.slice(1)).value=data.effects[key];applyFx();if(Array.isArray(data.captions))setCaptions(data.captions.filter(c=>Number.isFinite(c.start)&&Number.isFinite(c.end)&&typeof c.text==='string'));$('sgProjectStatus').textContent='Project settings restored. Re-select the original video if it is not loaded.'}catch(err){$('sgProjectStatus').textContent='Could not open this project file. Choose an SG Reel project JSON.'}e.target.value=''});
try{const saved=localStorage.getItem('sg-reel-project-v1');if(saved){const data=JSON.parse(saved);if(data.format==='sg-reel-project'){for(const key of ['brightness','contrast','saturation'])if(Number.isFinite(Number(data.effects?.[key])))$('sg'+key[0].toUpperCase()+key.slice(1)).value=data.effects[key];applyFx();if(Array.isArray(data.captions))setCaptions(data.captions)}}}catch(e){}
applyFx();
})();