import {useEffect,useRef,useState} from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import {homes,points,sources,sinks} from "./relief";

// One diagram unit represents 10 metres around a fictional Delhi campus.
const locations=[...sources,...sinks].map(([x,y])=>
  L.latLng(28.62+(210-y)/11120,77.21+(x-320)/9760));
const names=[...points,...homes];
export default function Geography({legs,focus,choose,needs}:{
  legs:{p:number;i:number;qty:number;state:string}[];
  focus:number; choose:(n:number)=>void; needs:number[];
}) {
  const host=useRef<HTMLDivElement>(null);
  const instance=useRef<L.Map|null>(null);
  const [failed,setFailed]=useState(false);
  function fit(map:L.Map) {map.fitBounds(L.latLngBounds(locations),{padding:[28,28],animate:false});}
  useEffect(()=>{
    const map=instance.current=L.map(host.current!,{scrollWheelZoom:false,minZoom:10,maxZoom:18});
    fit(map);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png",{
      attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      maxZoom:19
    }).on("tileerror",()=>setFailed(true)).addTo(map);
    const resize=new ResizeObserver(()=>map.invalidateSize());
    resize.observe(host.current!);
    return ()=>{resize.disconnect();map.remove();instance.current=null;};
  },[]);
  useEffect(()=>{
    const map=instance.current!;
    const group=L.layerGroup().addTo(map);
    for(const leg of legs) {
      if(focus!==-1 && focus!==leg.p && focus!==leg.i+4) continue;
      L.polyline([locations[leg.p],locations[leg.i+4]],{
        weight:4,color:"#175f50",dashArray:leg.state==="Delivered"?undefined:"7 7"
      }).bindTooltip(names[leg.p]+" → "+homes[leg.i]+" · "+leg.qty+" · "+leg.state)
        .on("click",()=>choose(leg.i+4)).addTo(group);
    }
    locations.forEach((pos,i)=>{
      const label=names[i]+(i>=4?" · "+needs[i-4]+" still needed":"");
      L.marker(pos,{title:label,icon:L.divIcon({className:"geoPin "+(i>=4?"homePin ":"")+
        (focus===i?"chosen":""),html:(i<4?"P"+(i+1):"S"+(i-3)),iconSize:[34,34]})})
        .bindTooltip(label).on("click",()=>choose(focus===i?-1:i)).addTo(group);
    });
    return ()=>{group.remove();};
  },[legs,focus,needs,choose]);
  return <div>
    <p>Delhi · Fictional sites and straight-line connections. No road directions.</p>
    <div className="geoHost" ref={host} aria-label="Delhi demonstration map"/>
    {failed && <small role="status">Street tiles unavailable. Markers and assignments still work.</small>}
    <p>P · Pickup &nbsp; S · Shelter</p>
    <select aria-label="Map location" value={focus} onChange={e=>{
      const n=Number(e.target.value);choose(n);
      if(n<0) fit(instance.current!);else instance.current!.panTo(locations[n]);
    }}>
      <option value={-1}>All locations</option>
      {names.map((name,i)=><option key={name} value={i}>{i<4?"P"+(i+1):"S"+(i-3)} · {name}</option>)}
    </select>
    <button className="link" onClick={()=>{choose(-1);fit(instance.current!);}}>Fit all sites</button>
  </div>;
}
