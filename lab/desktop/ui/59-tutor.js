(function () {
  'use strict';
  const BL=window.BL;
  BL.desktop.mountTutor=(container,{onTopic}={})=>{
    const api=window.studioVoice;
    const box=document.createElement('section');box.className='ds-tutor';box.setAttribute('aria-label','Optional voice tutor');
    const warning='Live answers use a synthetic voice and cost API credits. Ask about this model only. Keep personal and clinical information out of your question.';
    const note=document.createElement('p');note.textContent=warning;
    note.hidden=true;
    const status=document.createElement('p');status.className='ds-tutor-status';status.setAttribute('role','status');status.textContent='Checking availability…';
    const enable=document.createElement('button');enable.type='button';enable.textContent='Enable voice for this session';enable.disabled=true;
    const talk=document.createElement('button');talk.type='button';talk.textContent='Hold to talk';talk.disabled=true;talk.setAttribute('aria-keyshortcuts','Space Enter');
    const stop=document.createElement('button');stop.type='button';stop.textContent='Stop voice';stop.disabled=true;
    const transcript=document.createElement('div');transcript.className='ds-tutor-transcript';transcript.setAttribute('role','log');transcript.setAttribute('aria-label','Voice transcript');transcript.setAttribute('aria-live','polite');transcript.tabIndex=0;
    const actions=document.createElement('div');actions.className='ds-tutor-actions';actions.hidden=true;
    actions.append(enable,talk,stop);box.append(note,status,actions,transcript);container.append(box);
    let activeTurnId=null,disposed=false,enabled=false,consenting=false,awaitingResponse=false,held=false,starting=false,epoch=0,stream=null,capture=null,processor=null,source=null,playback=null,next=0,timer=null,questionLine=null,answerLine=null;
    const players=new Set();
    function snapshot(){
      const state=BL.machlab?.roomState?.(),r=state?.room,j=state?.ap?.jaws;
      if(!r)return {};
      return {gantry:r.g,collimator:r.c,couch:r.t,fieldWidthX:j?j[1]-j[0]:r.fx,fieldWidthY:j?j[3]-j[2]:r.fy,apertureShape:r.shape};
    }
    const room=snapshot();
    const data=document.createElement('details');data.className='ds-tutor-details';data.hidden=true;
    const summary=document.createElement('summary');summary.textContent='What gets sent?';
    const payload=document.createElement('pre');payload.tabIndex=0;payload.setAttribute('aria-label','Exact session payload');
    data.append(summary,payload);actions.before(data);
    function releaseMic(){
      clearTimeout(timer);timer=null;held=false;
      if(processor){processor.onaudioprocess=null;processor.disconnect();processor=null;}
      source?.disconnect();source=null;
      stream?.getTracks().forEach(t=>t.stop());stream=null;
      const ctx=capture;capture=null;ctx?.close().catch(()=>{});
      talk.setAttribute('aria-pressed','false');
    }
    function silence(){for(const p of players){p.onended=null;try{p.stop();}catch{}p.disconnect();}players.clear();const ctx=playback;playback=null;next=0;ctx?.close().catch(()=>{});}
    function playbackControls(){
      if(disposed||awaitingResponse)return;
      talk.disabled=!enabled||players.size>0;stop.disabled=players.size===0;
      status.textContent=players.size?'Tutor is speaking. Stop voice to interrupt.':'Ready for another question.';
    }
    function append(who,text){
      const question=who==='You';
      let line=question?questionLine:answerLine;
      if(!line){
        line=document.createElement('p');
        const label=document.createElement('strong');label.textContent=who+': ';
        line.append(label,document.createTextNode(''));
        // The input transcription may arrive during or after the answer.
        if(question){questionLine=line;transcript.insertBefore(line,answerLine);}
        else{answerLine=line;transcript.append(line);}
        while(transcript.children.length>12)transcript.firstElementChild.remove();
      }
      const node=line.lastChild;node.textContent=(node.textContent+text).slice(0,16000);transcript.scrollTop=transcript.scrollHeight;
    }
    async function halt(disable=false){const stoppedId=activeTurnId;activeTurnId=null;epoch++;starting=false;awaitingResponse=false;releaseMic();silence();if(disable){enabled=false;consenting=false;enable.disabled=false;enable.hidden=false;note.textContent=warning;}talk.disabled=!enabled;stop.disabled=true;status.textContent='Voice stopped.';await (disable?api?.disable():stoppedId?api?.stop(stoppedId):undefined);}
    const unsubscribe=api?.subscribe(event=>{
      if(disposed||!activeTurnId||event.turnId!==activeTurnId)return;
      if(event.type==='topic'&&['beam','leaves','field'].includes(event.topic)){try{onTopic?.(event.topic);}catch{}return;}
      if(event.type==='transcript'){append(event.speaker,event.text);return;}
      if(event.type==='audio'){
        try{
          if(!playback)playback=new AudioContext({sampleRate:24000});
          const bytes=new Uint8Array(event.data),view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),buf=playback.createBuffer(1,bytes.length/2,24000),out=buf.getChannelData(0);
          for(let i=0;i<out.length;i++)out[i]=view.getInt16(i*2,true)/32768;
          const p=playback.createBufferSource();p.buffer=buf;p.connect(playback.destination);players.add(p);p.onended=()=>{players.delete(p);p.disconnect();playbackControls();};
          next=Math.max(next,playback.currentTime);p.start(next);next+=buf.duration;
        }catch{status.textContent='Audio playback unavailable. Read the transcript below.';}
        return;
      }
      if(event.type==='state'){
        if(event.state!=='recording')releaseMic();
        if(event.state==='answering'){talk.disabled=true;status.textContent='Tutor is answering…';}
        else if(event.state==='recording'){if(starting)status.textContent='Starting the microphone… keep holding.';}
        else {activeTurnId=null;starting=false;awaitingResponse=false;if(event.state==='done')playbackControls();else{silence();talk.disabled=!enabled;stop.disabled=true;status.textContent=event.state==='too short'?'Hold a little longer to ask a question.':'Voice stopped ('+event.state+').';}}
      }
    });
    enable.addEventListener('click',async()=>{
      if(disposed)return;data.open=false;consenting=true;enable.disabled=true;status.textContent='Review the native consent dialog.';
      try{
        const result=await api.enable(room);consenting=false;if(disposed){await api.disable();return;}
        enabled=!!result.ok;talk.disabled=!enabled;enable.hidden=enabled;enable.disabled=false;
        note.textContent=enabled?'Paid session. Ask about the model only.':warning;
        status.textContent=enabled?'Enabled for five minutes using the original room settings. Hold to ask and release to send.':result.reason==='unconfigured'?'Live voice is not configured. Listen works offline.':'Kept offline. You can continue with the explanation.';
      }catch{consenting=false;status.textContent='Voice unavailable. Continue with the offline explanation.';enable.disabled=false;}
    });
    async function begin(event){
      if(!event.isTrusted||disposed||!enabled||talk.disabled||starting||held)return;
      event.preventDefault();const turnId=activeTurnId=crypto.randomUUID();held=true;starting=true;awaitingResponse=true;const token=++epoch;silence();questionLine=null;answerLine=null;stop.disabled=false;talk.setAttribute('aria-pressed','true');status.textContent='Connecting… keep holding to talk.';
      try{
        const ok=await api.begin(turnId);if(disposed||token!==epoch||!held){await api.stop(turnId);return;}
        if(!ok){await halt(true);status.textContent='Voice unavailable or consent expired. Enable again to retry.';return;}
        const mic=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true},video:false});
        if(disposed||token!==epoch||!held){mic.getTracks().forEach(t=>t.stop());return;}
        stream=mic;
        const context=capture=new AudioContext({sampleRate:24000});
        if(context.sampleRate!==24000)throw Error('Audio format');
        await context.resume();
        // Stop already releases this attempt. A late resume must never tear
        // down the microphone (or the context) belonging to a newer question.
        if(disposed||token!==epoch||!held||capture!==context||stream!==mic)return;
        source=context.createMediaStreamSource(mic);processor=context.createScriptProcessor(2048,1,1);
        processor.onaudioprocess=e=>{
          if(!held||disposed||token!==epoch||capture!==context||stream!==mic)return;
          const data=e.inputBuffer.getChannelData(0),bytes=new Uint8Array(data.length*2),view=new DataView(bytes.buffer);
          for(let i=0;i<data.length;i++)view.setInt16(i*2,Math.round(Math.max(-1,Math.min(1,data[i]))*32767),true);
          api.audio(bytes,turnId);
        };
        source.connect(processor);processor.connect(context.destination);starting=false;
        status.textContent='Listening while held. Release to send (20 seconds maximum).';
        timer=setTimeout(()=>{void finish();},19000);
      }catch{if(disposed||token!==epoch)return;await halt();status.textContent='Microphone unavailable. Continue with the offline explanation.';}
    }
    async function finish(){if(!held&&!starting)return;const wasStarting=starting,turnId=activeTurnId,token=++epoch;starting=false;releaseMic();talk.disabled=true;status.textContent='Sending question…';const ok=await (wasStarting?api.stop(turnId):api.end(turnId));if(!ok&&!disposed&&token===epoch){talk.disabled=!enabled;stop.disabled=true;status.textContent='Question stopped. Hold to try again.';}}
    talk.addEventListener('pointerdown',e=>{if(e.button!==0)return;talk.setPointerCapture(e.pointerId);void begin(e);});
    talk.addEventListener('pointerup',()=>void finish());talk.addEventListener('pointercancel',()=>void halt());talk.addEventListener('lostpointercapture',()=>{if(held)void finish();});
    talk.addEventListener('keydown',e=>{if([' ','Enter'].includes(e.key)&&!e.repeat)void begin(e);});
    talk.addEventListener('keyup',e=>{if([' ','Enter'].includes(e.key)){e.preventDefault();void finish();}});
    talk.addEventListener('blur',()=>{if(held)void halt();});
    stop.addEventListener('click',()=>void halt());
    const hidden=()=>{if(!disposed&&(enabled||consenting||held||starting||stream||capture||playback)&&(document.hidden||!box.isConnected||box.closest('[hidden],[aria-hidden="true"]')||!box.getClientRects().length))void halt(true);};
    const blurred=()=>{if(enabled||held||starting)void halt(true);};
    document.addEventListener('visibilitychange',hidden);window.addEventListener('blur',blurred);window.addEventListener('pagehide',blurred);
    const observer=new MutationObserver(hidden);observer.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['hidden','open','aria-hidden']});
    if(!api)status.textContent='Voice is available only in the configured desktop app. The explanation works offline.';
    else api.status(room).then(s=>{
      if(disposed)return;
      actions.hidden=note.hidden=data.hidden=enable.disabled=!s.configured;
      if(s.configured)box.dataset.configured='true';
      if(s.configured)payload.textContent=s.endpoint+'\n\n'+JSON.stringify(s.payload,null,2)+
        '\n\nEach question sends chunks of 24 kHz mono PCM16 audio via input_audio_buffer.append, followed by input_audio_buffer.commit and response.create.'+
        ' One show_topic request may send the server call ID and {"shown":true} via conversation.item.create, then response.create with tool_choice set to none.'+
        '\n\nRates at https://openai.com/api/pricing/';
      status.textContent=s.configured?'Offline until you enable voice.':'Live voice is not configured. Listen works offline.';
    }).catch(()=>{status.textContent='Voice unavailable. The explanation works offline.';});
    return {dispose(){if(disposed)return;disposed=true;unsubscribe?.();observer.disconnect();document.removeEventListener('visibilitychange',hidden);window.removeEventListener('blur',blurred);window.removeEventListener('pagehide',blurred);void halt(true);transcript.replaceChildren();box.remove();}};
  };
})();
