/*! MP4Box.js 2.6.0
Copyright (c) 2012. Telecom ParisTech/TSI/MM/GPAC Cyril Concolato
All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:
    * Redistributions of source code must retain the above copyright
      notice, this list of conditions and the following disclaimer.
    * Redistributions in binary form must reproduce the above copyright
      notice, this list of conditions and the following disclaimer in the
      documentation and/or other materials provided with the distribution.
    * Neither the name of the copyright holder nor the
      names of its contributors may be used to endorse or promote products
      derived from this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND
ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED
WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL <COPYRIGHT HOLDER> BE LIABLE FOR ANY
DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES
(INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES;
LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND
ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT
(INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS
SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
 */
import {createFile,MP4BoxBuffer} from 'mp4box';

// A private, temporary playback source. Never expose it as an original or download.
export function mp4Preview(show:(url?:string)=>void){
  const file=createFile();
  const tracks=new Map<number,{type:string;queue:ArrayBuffer[];buffer?:SourceBuffer}>();
  let source:MediaSource|undefined,url:string|undefined,done=false,closed=false;
  function close(){
    if(closed)return;
    closed=true;
    file.stop();
    tracks.clear();
    if(url)URL.revokeObjectURL(url);
    show();
  }
  function pump(){
    if(closed||source?.readyState!=='open')return;
    try{
      let pending=false;
      for(const track of tracks.values()){
        const buffer=track.buffer;
        if(!buffer)return;
        if(!buffer.updating&&track.queue.length)buffer.appendBuffer(track.queue.shift()!);
        if(buffer.updating||track.queue.length)pending=true;
      }
      if(done&&!pending)source.endOfStream();
    }catch{close();}
  }
  file.onError=close;
  file.onReady=info=>{
    if(info.isFragmented||info.videoTracks.length!==1||info.audioTracks.length>1)return close();
    for(const track of [...info.videoTracks,...info.audioTracks]){
      if(!/^(avc1\.[0-9a-f]{6}|mp4a\.40\.2)$/i.test(track.codec))return close();
      const type=(track.video?'video':'audio')+'/mp4; codecs="'+track.codec+'"';
      if(!MediaSource.isTypeSupported(type))return close();
      tracks.set(track.id,{type,queue:[]});
      file.setSegmentOptions(track.id,null,{nbSamples:24,rapAlignement:false});
    }
    for(const init of file.initializeSegmentation('per-track'))tracks.get(init.id)!.queue.push(init.buffer);
    const ms=new MediaSource();
    source=ms;
    ms.addEventListener('sourceopen',()=>{
      if(closed)return;
      try{
        ms.duration=info.duration/info.timescale;
        for(const track of tracks.values()){
          const buffer=ms.addSourceBuffer(track.type);
          track.buffer=buffer;
          buffer.addEventListener('updateend',pump);
          buffer.addEventListener('error',close);
        }
        pump();
      }catch{close();}
    },{once:true});
    file.start();
  };
  file.onSegment=(id,_,bytes,next)=>{
    if(closed)return;
    tracks.get(id)!.queue.push(bytes);
    file.releaseUsedSamples(id,next);
    pump();
  };
  return {
    feed(bytes:Uint8Array,offset:number){
      if(closed)return;
      try{
        file.appendBuffer(MP4BoxBuffer.fromArrayBuffer(bytes.buffer,offset));
        // A tail index or unsupported format uses the existing full-file player.
        if(!source&&offset+bytes.length>=524288)return close();
        if(source&&!url&&offset+bytes.length>=524288){
          url=URL.createObjectURL(source);
          show(url);
        }
      }catch{close();}
    },
    finish(){
      if(closed)return;
      if(!url)return close();
      try{file.flush();done=true;pump();}catch{close();}
    },
    close
  };
}
