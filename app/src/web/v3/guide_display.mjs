// Optional trajectory HUD. Uses the state of the local reduced simulator.
// The line on the right is a new conditional forecast, never recorded CFD.
import {loadGuide} from '@local/web/v3/guide_bridge.mjs'

export function guideDisplay(data,dynamics,dirty) {
  const by=id=>document.getElementById(id)
  const row=by('guidance'),toggle=by('use-guidance'),label=by('guide-title'),stat=by('guide-reading')
  const chart=by('guide-curve'),ctx=chart.getContext('2d')
  let guide=null,active=false,visible=true,points=[],lost=false
  function paintButton(){
    toggle.setAttribute('aria-pressed',String(active))
    label.textContent=active?'Guide on':lost?'Unavailable':'Guide off'
    chart.hidden=stat.hidden=!active
  }
  async function setEnabled(next){
    if(toggle.disabled)return
    if(!guide){
      toggle.disabled=true
      label.textContent='Loading…'
      try{guide=await loadGuide(data,dynamics,dirty)}
      catch{lost=true;paintButton();return}
      toggle.disabled=false
    }
    if(!visible){paintButton();return}
    active=next
    guide.director.enable(active)
    if(!active)guide.director.reset()
    paintButton()
    dirty()
  }
  toggle.addEventListener('click',()=>setEnabled(!active))
  const y=h=>Math.min(65,Math.max(6,65-6.55*h))
  const x=t=>6+182*t/6.4
  function line(samples,color,dash,width){
    if(!samples?.length)return
    ctx.beginPath();ctx.setLineDash(dash)
    for (const [t,h] of samples)ctx.lineTo(x(t),y(h))
    ctx.lineWidth=width;ctx.strokeStyle=color;ctx.stroke()
  }
  function draw(s){
    if(!active||!visible||!guide)return
    const {manual,latest:preview,ready,fault,missed,applied}=guide.state()
    // A preview is valid through its scheduled application interval. The
    // last forecast can extend through landing, as its choice is held.
    const latest=preview&&(preview.at>3.59||s.t<preview.at+.8-1e-8)?preview:null
    const pos=Math.hypot(...guide.path.error(s,s.roll).dp)
    const title=pos<.01?'On target':(pos<10?pos.toFixed(2):pos.toFixed(1))+' m off path'
    let value=manual?'Your input':fault?'Feedback only':!ready?'Starting forecast':
        s.t<.4?'Awaiting lift':s.t>=5.95?'Rollout':missed?'Late forecast':'Forecasting…'
    if(s.rested)value='Tire support'
    else if(!manual&&!fault&&latest&&s.t<5.95){
      const when=latest.decision.contact
      value=!latest.choice.pass?'Landing at risk':when!=null&&when>s.t?'Land ≈ '+when.toFixed(2)+' s':'No landing yet'
    }
    stat.firstElementChild.textContent=title
    stat.lastElementChild.textContent=value
    row.dataset.applied=applied
    row.dataset.missed=missed
    ctx.clearRect(0,0,chart.width,chart.height)
    line(reference,'#c0d2e3',[5,4],2.5)
    if(latest&&!manual&&!s.rested&&!fault)line(latest.line.filter(p=>p[0]>=s.t-.04),'#ffc57c',[],3.4)
    line(points,'#77efe3',[],3.4)
    ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(x(s.t),y(s.p[2]-.55),4.7,0,Math.PI*2);ctx.fill()
  }
  let reference=null
  return {
    setEnabled,
    reset(guided){
      visible=guided
      row.hidden=!visible
      points=[]
      if(guide)guide.director.reset()
      paintButton()
    },
    advance(car,h,keys){
      if(!active||!guide||!visible)return dynamics.advance(car,h,keys)
      reference??=guide.route.filter((p,i)=>!(i%4)).map(p=>[p.t,p.p[2]-.55])
      if(points.length===0||car.s.t-points.at(-1)[0]>=.02-1e-7)points.push([car.s.t,car.s.p[2]-.55])
      return guide.director.advance(car,h,keys)
    },
    update(car){
      if(active&&guide&&visible){
        reference??=guide.route.filter((p,i)=>!(i%4)).map(p=>[p.t,p.p[2]-.55])
        draw({...car.s,roll:car.roll,rested:car.rested})
      }
    },
    state(){return guide?guide.state():{enabled:false,lost}},
    hide(){visible=false;row.hidden=true;if(guide)guide.director.reset()}
  }
}
