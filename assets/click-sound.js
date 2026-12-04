/* SG subtle interface click sound — generated locally, no audio downloads.
   Audio starts only after a real user gesture, as required by mobile browsers. */
(function(){
  'use strict';
  var audioContext=null;
  var lastPlayed=0;
  function getContext(){
    if(audioContext)return audioContext;
    var Ctx=window.AudioContext||window.webkitAudioContext;
    if(!Ctx)return null;
    try{audioContext=new Ctx();}catch(e){return null;}
    return audioContext;
  }
  function playClick(){
    var now=Date.now();
    if(now-lastPlayed<65)return;
    lastPlayed=now;
    var ctx=getContext();
    if(!ctx)return;
    var start=function(){
      try{
        var t=ctx.currentTime;
        var osc=ctx.createOscillator();
        var gain=ctx.createGain();
        var filter=ctx.createBiquadFilter();
        osc.type='sine';
        osc.frequency.setValueAtTime(1180,t);
        osc.frequency.exponentialRampToValueAtTime(760,t+0.045);
        filter.type='lowpass';
        filter.frequency.setValueAtTime(2400,t);
        gain.gain.setValueAtTime(0.0001,t);
        gain.gain.exponentialRampToValueAtTime(0.042,t+0.006);
        gain.gain.exponentialRampToValueAtTime(0.0001,t+0.075);
        osc.connect(filter);filter.connect(gain);gain.connect(ctx.destination);
        osc.start(t);osc.stop(t+0.08);
      }catch(e){}
    };
    if(ctx.state==='suspended'){
      var resumed=ctx.resume();
      if(resumed&&typeof resumed.then==='function')resumed.then(start).catch(function(){});
      else start();
    }else start();
  }
  var selector='a,button,[role="button"],[role="link"],summary,label,input[type="checkbox"],input[type="radio"],select,[tabindex]:not([tabindex="-1"])';
  document.addEventListener('pointerdown',function(event){
    if(event.button!==undefined&&event.button!==0)return;
    var target=event.target;
    if(!target||!target.closest)return;
    var control=target.closest(selector);
    if(!control||control.matches(':disabled,[aria-disabled="true"]'))return;
    if(control.closest('[data-no-click-sound]'))return;
    playClick();
  },{capture:true,passive:true});
  document.addEventListener('keydown',function(event){
    if(event.repeat||!(event.key==='Enter'||event.key===' '))return;
    var target=event.target;
    if(target&&target.closest&&target.closest(selector))playClick();
  },{capture:true});
})();