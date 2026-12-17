import {useEffect, useState} from "react";

export function useLive(url:string, workspace:string, resource:string, refresh:()=>void) {
  const [connected, setConnected] = useState(false);
  useEffect(()=>{
    if (!url || !workspace) return;
    let stopped=false, socket:WebSocket | undefined, retry=0, attempts=0;
    function start() {
      if (stopped) return;
      try {
        const endpoint = new URL(url, location.href);
        if (endpoint.protocol === "http:") endpoint.protocol="ws:";
        if (endpoint.protocol === "https:") endpoint.protocol="wss:";
        const ws = socket = new WebSocket(endpoint);
        const deadline=window.setTimeout(()=>ws.close(),8000);
        ws.onopen=()=>ws.send(JSON.stringify({action:"watch","x-workspace":workspace,"x-resource":resource}));
        ws.onmessage=e=>{
          if(stopped) return;
          if(e.data==="ready") {
            clearTimeout(deadline);
            attempts=0;
            setConnected(true);
          }
          if(e.data==="ready" || e.data==="changed") refresh();
        };
        ws.onclose=()=>{
          clearTimeout(deadline);
          if(stopped) return;
          setConnected(false);
          retry=window.setTimeout(start,Math.min(30000,1000*2**attempts++));
        };
      } catch { setConnected(false); }
    }
    start();
    return ()=>{stopped=true; clearTimeout(retry); socket?.close();};
  },[url,workspace,resource,refresh]);
  return connected;
}
