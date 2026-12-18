import React, { useEffect, useRef } from "react";
import { Platform, View } from "react-native";
import { WebView } from "react-native-webview";
import { Point } from "./risk";
const html = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="https://unpkg.com/maplibre-gl@5.6.2/dist/maplibre-gl.css"><style>body,#map{margin:0;height:100vh;background:#dce9e6;font:14px sans-serif;color:#10343a}</style></head><body><div id="map">Map requires internet • Coordinates remain available</div><script src="https://unpkg.com/maplibre-gl@5.6.2/dist/maplibre-gl.js"></script><script>
const send=p=>window.ReactNativeWebView?window.ReactNativeWebView.postMessage(JSON.stringify(p)):parent.postMessage(p,'*')
const map=new maplibregl.Map({container:'map',center:[76.96,10.99],zoom:13,style:{version:8,sources:{tiles:{type:'raster',tiles:['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],tileSize:256,attribution:'© OpenStreetMap contributors'}},layers:[{id:'base',type:'raster',source:'tiles'}]}})
map.addControl(new maplibregl.NavigationControl())
map.on('click',e=>send({lat:e.lngLat.lat,lon:e.lngLat.lng}))
map.on('load',()=>{
let previous=''
for(const id of ['route','pins','rider'])map.addSource(id,{type:'geojson',data:{type:'FeatureCollection',features:[]}})
map.addLayer({id:'route',source:'route',type:'line',paint:{'line-color':'#1361cb','line-width':5}})
map.addLayer({id:'heat',source:'pins',type:'heatmap',paint:{'heatmap-radius':40}})
map.addLayer({id:'pins',source:'pins',type:'circle',paint:{'circle-radius':8,'circle-color':['case',['>=',['get','severity'],3],'#c84422','#dd9410'],'circle-stroke-width':2,'circle-stroke-color':'white'}})
map.addLayer({id:'rider',source:'rider',type:'circle',paint:{'circle-radius':10,'circle-color':'#005e55','circle-stroke-width':3,'circle-stroke-color':'white'}})
map.on('click','pins',e=>new maplibregl.Popup().setLngLat(e.lngLat).setText(e.features[0].properties.name).addTo(map))
const xy=p=>[p.lon,p.lat],geo=ps=>({type:'FeatureCollection',features:ps.map(p=>({type:'Feature',properties:{name:p.category+' #'+p.id,severity:p.severity||1},geometry:{type:'Point',coordinates:xy(p)}}))})
function receive(e){
 let d=typeof e.data==='string'?JSON.parse(e.data):e.data
 if(!d?.rn)return
 map.getSource('pins').setData(geo(d.pins))
 map.setLayoutProperty('heat','visibility',d.heat?'visible':'none')
 map.getSource('rider').setData(geo(d.at?[d.at]:[]))
 map.getSource('route').setData(d.path.length>1?{type:'Feature',geometry:{type:'LineString',coordinates:d.path.map(xy)},properties:{}}:geo([]))
 const key=JSON.stringify([d.path[0],d.path.at(-1),d.path.length,!!d.at])
 if(d.follow&&d.at)map.easeTo({center:xy(d.at),zoom:16,duration:700})
 else if(previous!==key){
 const ps=d.path.length?d.path:d.at?[d.at]:d.pins
 if(ps.length){const bounds=new maplibregl.LngLatBounds();ps.forEach(p=>bounds.extend(xy(p)));map.fitBounds(bounds,{padding:42,maxZoom:16,duration:0})}}
 previous=key}
window.addEventListener('message',receive);document.addEventListener('message',receive);send({ready:true})})
</script></body></html>`;
export function MapPanel({
  pins = [],
  at,
  path = [],
  onPick,
  follow = false,
  heat = false,
}: {
  pins?: any[];
  at?: Point;
  path?: Point[];
  onPick?: (p: Point) => void;
  follow?: boolean;
  heat?: boolean;
}) {
  const ref = useRef<any>(null);
  function send() {
    const message = JSON.stringify({
      rn: true,
      pins: pins.map(({ lat, lon, id, category, severity }) => ({
        lat,
        lon,
        id,
        category,
        severity,
      })),
      at,
      path,
      follow,
      heat,
    });
    if (Platform.OS === "web")
      ref.current?.contentWindow?.postMessage(message, "*");
    else ref.current?.postMessage(message);
  }
  function receive(d: any) {
    if (d?.ready) send();
    else if (Number.isFinite(d?.lat) && Number.isFinite(d.lon))
      onPick?.({ lat: +d.lat.toFixed(6), lon: +d.lon.toFixed(6) });
  }
  useEffect(() => {
    send();
    if (Platform.OS !== "web") return;
    function listener(e: MessageEvent) {
      if (e.source === ref.current?.contentWindow) receive(e.data);
    }
    window.addEventListener("message", listener);
    return () => window.removeEventListener("message", listener);
  });
  return (
    <View style={{ height: 310, borderRadius: 18, overflow: "hidden" }}>
      {Platform.OS === "web" ? (
        <iframe
          ref={ref}
          title="Road safety map"
          sandbox="allow-scripts"
          srcDoc={html}
          style={{ border: 0, width: "100%", height: "100%" }}
        />
      ) : (
        <WebView
          ref={ref}
          originWhitelist={["*"]}
          source={{ html }}
          onMessage={(e) => receive(JSON.parse(e.nativeEvent.data))}
        />
      )}
    </View>
  );
}
