// The fast display is never read by trajectory, collision, or field modules.
import {simplify} from '@local/web/v3/bucket.mjs'

export function levels(root){
  const list=[]
  let prepared=false,enabled=false
  let fullCount=0,fastCount=0
  root.traverseVisible(o=>{
    const m=o.material,a=o.geometry
    if(!o.isMesh||!a?.index)return
    const n=a.index.count/3
    fullCount+=n;fastCount+=n
    if(n<1200||o.isSkinnedMesh||o.isInstancedMesh||Object.keys(a.morphAttributes).length||
       !m||Array.isArray(m)||m.transparent||m.vertexColors||m.map||m.normalMap||m.aoMap||m.emissiveMap)return
    const scale=o.matrixWorld.getMaxScaleOnAxis()
    const grid=({Car_Paint:.033,Car_Tyre:.045,Car_Wheel:.023,Car_Black:.04,Car_Glass:.03})[m.name]??.030
    if(scale>0)list.push({o,original:a,step:grid/scale})
  })
  // Never pay a startup cost or simplify a mesh on machines sustaining full quality.
  function sync(fast){
    if(fast===enabled)return
    if(fast&&!prepared) {
      for (const rec of list) {
        rec.fast=simplify(rec.original,rec.step)
        if(rec.fast)fastCount+=(rec.fast.index.count-rec.original.index.count)/3
      }
      prepared=true
    }
    enabled=fast
    for(const rec of list)rec.o.geometry=fast&&rec.fast?rec.fast:rec.original
  }
  return {sync,info:()=>({fullCount,fastCount,enabled,prepared})}
}
