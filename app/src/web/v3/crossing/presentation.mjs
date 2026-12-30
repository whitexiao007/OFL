// The presentation clock never advances the simulator. Even when its four tires
// have settled, the car is still rolling at the end of the 6.4 s experiment.
const style = `
#showcase[hidden],#lab.inspecting :is(.heading,.actions,.deck,#readouts,#keyhelp,#buttons,#flag,#study){display:none!important}
#showcase{position:absolute;inset:0;pointer-events:none}
#showcase button{pointer-events:auto;background:rgba(7,18,30,.86);border:1px solid #b9d4f04d;min-height:44px;
  color:#f4f9ff;font:600 clamp(12px,1.25vw,15px)/1.15 system-ui,sans-serif;padding:8px clamp(12px,1.6vw,23px);
  border-radius:26px;justify-content:center;backdrop-filter:blur(9px)}
#showcase button:hover,#showcase button[aria-pressed=true]{background:#264258;border-color:#9de8f0}
#showcase #again{background:#ffbd73;border-color:transparent;color:#28190a}
#showcase #again:hover{background:#ffdaae}
#showcase .caption{position:absolute;left:var(--pad);top:clamp(78px,12vh,130px);text-shadow:0 1px 14px #000, 0 1px 4px #102130}
#showcase .caption strong{display:block;font-weight:550;font-size:clamp(25px,3.6vw,50px);letter-spacing:-.045em}
#showcase .caption span{color:#94f3ee;letter-spacing:.11em;font-size:11px;font-weight:650;text-transform:uppercase}
#showcase #arrival-info{color:#ecf3fc;font-size:clamp(12px,1.15vw,15px);margin-top:5px}
#showcase .bottom{position:absolute;left:var(--pad);right:var(--pad);bottom:calc(max(17px,env(safe-area-inset-bottom)));text-align:center}
#showcase .controls{display:flex;align-items:center;justify-content:center;gap:8px}
#showcase .credit{margin:13px 0 0;color:#c3d1df;font-size:11px;line-height:1.4;text-shadow:0 1px 4px #041124}
#showcase .inspectionBar{height:2px;max-width:480px;margin:0 auto 14px;background:#f5fbff30}
#showcase .progress{background:#ffbd73;height:100%;transform-origin:0 0}
#lab.inspecting .shade{background:linear-gradient(180deg,#030b15d4,transparent 36%,transparent 63%,#030b15e6)}
@media(max-width:635px){
  #showcase .bottom{left:10px;right:10px}
  #showcase .controls{margin:auto;max-width:365px;display:grid;grid-template-columns:1fr 1fr;gap:7px}
  #showcase .caption{top:max(calc(env(safe-area-inset-top) + 70px),12vh)}
  #showcase .credit{font-size:10px;margin-top:9px}
  #showcase .inspectionBar{max-width:360px;margin:0 auto 10px}
}
@media(max-height:525px) and (min-aspect-ratio:1/1){
  #showcase .controls{display:flex;max-width:none;gap:6px}
  #showcase .caption{top:55px;max-width:35%}
  #showcase .caption span{font-size:9px}
  #showcase .caption strong{font-size:18px}
  #showcase #arrival-info{font-size:10px}
  #showcase .bottom{bottom:max(5px,env(safe-area-inset-bottom))}
  #showcase .credit{font-size:9px;margin-top:4px}
  #showcase button{min-height:36px;font-size:12px;padding:5px 12px}
  #showcase .inspectionBar{display:none}
}
`

const clamp = x=>Math.min(1,Math.max(0,x))
const OPEN=2.6, TRAVEL=2.2, RIDE=9, RETURN=1.6
const views={
  landing:{duration:OPEN,title:'Clean landing',label:'Doors'},
  tour:{duration:TRAVEL+RIDE,title:'Inside the cabin',label:'Cabin tour'},
  outside:{duration:RETURN,title:'Exterior',label:'Open doors'},
  equipment:{duration:RETURN,title:'Inside the air system',label:'Illustrative cutaway'}
}
export function presentation({again,leave,render,skin}){
  const lab=document.getElementById('lab')
  const root=document.createElement('section')
  root.hidden=true
  root.id='showcase'
  root.setAttribute('aria-label','Successful crossing inspection')
  const css=document.createElement('style')
  css.textContent=style
  document.head.append(css)
  root.innerHTML=`
   <div class="caption" role="status"><span id="arrival-label"></span>
    <strong id="arrival-title"></strong><div id="arrival-info"></div>
   </div>
   <div class="bottom">
    <div class="inspectionBar"><div class="progress"></div></div>
    <div class="controls">
      <button type="button" id="visit">Cabin tour</button>
      <button type="button" id="gold-view">Cutaway</button>
      <button type="button" id="freeze">Pause</button>
      <button type="button" id="again">Fly again</button>
    </div>
   </div>`
  lab.append(root)
  const el=id=>root.querySelector('#'+id)
  const prog=root.querySelector('.progress')
  const reduced=matchMedia('(prefers-reduced-motion: reduce)')
  let active=false,mode='landing',paused=false,time=0,last=null,impact=0,speed=0
  let focusRestore=null
  const finished=()=>time>=views[mode].duration
  function sync(){
    if(!active)return
    const gold=mode==='equipment',inside=mode==='tour'
    el('arrival-title').textContent=views[mode].title
    el('arrival-label').textContent='Stationary view · '+views[mode].label
    el('arrival-info').textContent=gold?'Hypothetical layout · 4 lift, 2 side, 4 rear':
        inside?'Cabin study · illustrative design':
        'Touchdown ↓ '+impact.toFixed(2)+' m/s · Rollout '+speed.toFixed(1)+' m/s'
    el('gold-view').setAttribute('aria-pressed',String(gold))
    el('gold-view').textContent=gold?'Exterior':'Cutaway'
    el('visit').textContent=inside?'Exterior':'Cabin tour'
    el('freeze').textContent=finished()?(mode==='landing'?'Replay doors':'Replay'):paused?'Resume':'Pause'
    prog.style.transform='scaleX('+clamp(time/views[mode].duration)+')'
  }
  function select(next,animate=true){
    mode=next
    paused=false
    last=null
    time=(reduced.matches || !animate)?views[next].duration:0
    skin(mode==='equipment')
    sync()
    render()
  }
  function reset(){
    if(!active)return
    active=paused=false;time=0;last=null
    lab.classList.remove('inspecting')
    root.hidden=true
    leave()
    if(focusRestore?.isConnected)focusRestore.focus({preventScroll:true})
    focusRestore=null
  }
  function start(touch,rolloutSpeed){
    if(active)return
    impact=touch;speed=rolloutSpeed
    focusRestore=document.activeElement
    active=true;root.hidden=false
    lab.classList.add('inspecting')
    select('landing')
    if(focusRestore?.tagName==='BUTTON')el('visit').focus({preventScroll:true})
  }
  function toggle(){
    if(!active)return
    if(finished()){select(mode==='outside'?'landing':mode);return}
    paused=!paused;last=null;sync()
  }
  function skipToView(next){
    if(!active)return
    select(next, next!=='outside')
  }
  function advance(dt){
    if(!active||paused||finished()||!Number.isFinite(dt)||dt<=0)return
    time=Math.min(views[mode].duration,time+dt)
    prog.style.transform='scaleX('+clamp(time/views[mode].duration)+')'
    if(finished())sync()
    render()
  }
  function frame(now){
    if(!active || paused || document.hidden || document.getElementById('details').open){
      last=null;return
    }
    if(last!=null)advance((now-last)/1000)
    last=now
  }
  const clearClock=()=>{last=null}
  document.addEventListener('visibilitychange',clearClock)
  function state(){
    if(!active)return null
    const d=mode==='landing'?clamp(time/OPEN):1
    return {mode,time,door:d*d*(3-2*d),paused,done:finished(),
            intro:mode==='tour'?clamp(time/TRAVEL):0,
            tour:mode==='tour'?clamp((time-TRAVEL)/RIDE):0,
            cut:mode==='equipment'?clamp(time/RETURN):0}
  }
  el('visit').onclick=()=>skipToView(mode==='tour'?'outside':'tour')
  el('gold-view').onclick=()=>skipToView(mode==='equipment'?'outside':'equipment')
  el('freeze').onclick=toggle
  el('again').onclick=again
  return {reset,start,frame,advance,clearClock,toggle,state,get active(){return active}}
}
