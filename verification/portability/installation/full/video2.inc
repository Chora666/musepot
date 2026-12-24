// Synthetic grants and non-callable ports. Keep these results outside native route evidence.
async function simulate(ctx:Ctx,deny:(branch:string)=>Promise<never>){
  const result=[];
  for(const branch of ["referenceImage","video","longVideo"] as const){
    const extension=branch==="longVideo";
    const refs=extension?[{asset:"clip",revision:1,role:"previous"}]:
      [{asset:"actor",revision:1,role:"image",use:"人物"},{asset:"scene",revision:2,role:"image",use:"场景"}];
    const input={requestId:"dry-"+branch,project:"train",prompt:"车站",ratio:"16:9",references:refs,
      ...(branch==="referenceImage"?{}:{seconds:extension?10:30})};
    const request=mediaRequest(branch,input);
    const grant={approved:true,branch,requestId:input.requestId,project:input.project,request,model:"muse-video-2.0",
      assets:refs.map(r=>({...r,fileId:r.asset,mime:extension?"video/mp4":"image/jpeg",fps:24,frames:720,rotation:0,size:"1280x720"}))};
    const ports=mediaProviders({[branch]:{resolve:()=>grant,claim:()=>deny(branch),send:()=>deny(branch)}});
    const seen:string[]=[];
    const bindings=nativeBindings(ctx,deny,(_,args)=>seen.push(JSON.stringify(args)),ports);
    const routes=probeServices(bindings,{authorize:async id=>id===branch});
    const probe=await routes[branch==="referenceImage"?"image":branch](input);
    const raw=seen[0];
    if(!raw||seen.length!==1||probe.stopAt!=="beforeCall"||probe.dispatchCount!==0||probe.branch!==branch)throw Error();
    const body=JSON.parse(raw).body;
    if(branch==="referenceImage"){
      if(body.ratio!=="16:9"||JSON.stringify(body.images.map((x:Row)=>[x.fileId,x.use,x.revision]))!==JSON.stringify([["actor","人物",1],["scene","场景",2]]))throw Error();
    }else{
      const shot=body.shots[0];
      if(body.shots.length!==1||shot.model!=="muse-video-2.0"||shot.duration!==input.seconds||
        (extension?shot.previous_video?.file_id!=="clip":shot.previous_video||shot.reference_images.length!==2))throw Error();
    }
    result.push({branch,source:"mock",stopAt:probe.stopAt,dispatchCount:probe.dispatchCount,body});
  }
  return result;
}
