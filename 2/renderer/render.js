/**
 * Equilibrio dinamico — drag verso il basso, lancio fluido verso l’alto, compressione e rimbalzo finale.
 * Versione responsive (Opzione 1)
 */

//////////////////////////
// Canvas + DPR
//////////////////////////
const canvas = document.getElementById("viz");
const ctx = canvas.getContext("2d");
let DPR = Math.max(1, window.devicePixelRatio || 1);
function resize() {
  const { innerWidth: w, innerHeight: h } = window;
  canvas.width = Math.floor(w * DPR);
  canvas.height = Math.floor(h * DPR);
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
}
window.addEventListener("resize", resize);
resize();

//////////////////////////
// Dati di sistema
//////////////////////////
const dataState = { cpuPercent:0, ramPercent:0, batteryPercent:0, thermometerPct:0, uptimeSec:0 };
const smooth = { cpu:0, ram:0, batt:0, thermo:0 };
const lerp = (a,b,t)=>a+(b-a)*t;

//////////////////////////
// Geometria base
//////////////////////////
const BASE = {
  cpuRadius:58,
  ramW:120, ramH:30,
  triSide:90,
  squareSize:60,
  uptimeR:10,
  gap:8
};
function halfHeightCircle(r){return r;}
function halfHeightSquare(s){return s/2;}
function halfHeightRect(h){return h/2;}
function triTopHalf(s){const h=(Math.sqrt(3)/2)*s;return (2/3)*h;}
function triBottomHalf(s){const h=(Math.sqrt(3)/2)*s;return (1/3)*h;}

//////////////////////////
// Tooltip
//////////////////////////
const tooltipEl=document.getElementById("tooltip");
const pointer={x:0,y:0};
canvas.addEventListener("mousemove",(e)=>{pointer.x=e.clientX;pointer.y=e.clientY;});
canvas.addEventListener("mouseleave",()=>tooltipEl.classList.remove("show"));
function isPointerInCurrentPath() {
  const x = pointer.x * DPR;
  const y = pointer.y * DPR;
  return ctx.isPointInPath(x, y) || ctx.isPointInStroke(x, y);
}
function showTooltip(item){
  tooltipEl.textContent=`${item.label}: ${item.value}`;
  tooltipEl.style.left=`${Math.max(12,Math.min(window.innerWidth-12,pointer.x))}px`;
  tooltipEl.style.top =`${Math.max(12,Math.min(window.innerHeight-12,pointer.y))}px`;
  tooltipEl.classList.add("show");
}
function hideTooltip(){tooltipEl.classList.remove("show");}
function formatTime(s){
  const h=Math.floor(s/3600);
  const m=Math.floor((s%3600)/60);
  const sec=Math.floor(s%60);
  return `${String(h).padStart(2,"0")}:${String(m).padStart(2,"0")}:${String(sec).padStart(2,"0")}`;
}

//////////////////////////
// Primitive disegno
//////////////////////////
function strokeSettings(){ctx.lineWidth=2;ctx.lineJoin="round";ctx.lineCap="round";ctx.strokeStyle="#fff";}
function circlePath(cx,cy,r){ctx.beginPath();ctx.arc(cx,cy,r,0,Math.PI*2);}
function rectPath(cx,cy,w,h){ctx.beginPath();ctx.rect(cx-w/2,cy-h/2,w,h);}
function squarePath(cx,cy,s){ctx.beginPath();ctx.rect(cx-s/2,cy-s/2,s,s);}
function triangleEquilateralPath(cx,cy,s){
  const h=(Math.sqrt(3)/2)*s;
  ctx.beginPath();
  ctx.moveTo(cx,cy-(2/3)*h);
  ctx.lineTo(cx-s/2,cy+(1/3)*h);
  ctx.lineTo(cx+s/2,cy+(1/3)*h);
  ctx.closePath();
}

//////////////////////////
// Interazione drag
//////////////////////////
let isDragging=false;
let dragStartY=0;
let dragOffset=0;
let launchVelocity=0;
let launchActive=false;
let baseYBeforeLaunch=null;
let launchProgress=0;

window.addEventListener("mousedown",(e)=>{
  isDragging=true;
  dragStartY=e.clientY;
  launchActive=false;
});
window.addEventListener("mousemove",(e)=>{
  if(!isDragging)return;
  const dy=e.clientY-dragStartY;
  dragOffset=Math.max(0,dy*0.6);
});
window.addEventListener("mouseup",()=>{
  if(!isDragging)return;
  isDragging=false;
  launchVelocity=-Math.min(3000, dragOffset*2.2);
  baseYBeforeLaunch=null;
  launchActive=true;
  launchProgress=0;
});

//////////////////////////
// Stati
//////////////////////////
const stackOrder=["cpu","ram","battery","thermo","uptime"];
const bottomUpOrder=[...stackOrder];
const formState={};
for(const id of stackOrder){formState[id]={state:"attached",returnStart:0};}
const yActual={};
const DETACH_LIMIT=-120;
const RETURN_STEP_MS=250;
const RETURN_SPEED=0.22;
const SLIDE_IN_Y=-80;

//////////////////////////
// Animazione
//////////////////////////
let t0=performance.now();
function drawFrame(now){
  const dt=Math.min(1/30,(now-t0)/1000);t0=now;
  smooth.cpu=lerp(smooth.cpu,dataState.cpuPercent/100,0.12);
  smooth.ram=lerp(smooth.ram,dataState.ramPercent/100,0.12);
  smooth.batt=lerp(smooth.batt,dataState.batteryPercent/100,0.10);
  smooth.thermo=lerp(smooth.thermo,dataState.thermometerPct/100,0.15);

  const W=canvas.width/DPR,H=canvas.height/DPR;
  const cx=W*0.5;

  // 🔧 Responsive: fattore di scala
  const scale = Math.min(W / 400, H / 600);

  // fisica lancio
  if(launchActive){
    if(baseYBeforeLaunch===null) baseYBeforeLaunch = H * 0.68;
    launchProgress += dt * 1.5;
    launchVelocity += 80 * dt;
    dragOffset += launchVelocity * dt * 3;
    const ease = 1 - Math.pow(1 - Math.min(launchProgress, 1), 2.3);
    dragOffset -= ease * 12;
    if(dragOffset<DETACH_LIMIT){
      for(const id of stackOrder){formState[id].state="detached";}
      launchActive=false;
      dragOffset=DETACH_LIMIT;
    }
  }else if(!isDragging && dragOffset>0){
    dragOffset=lerp(dragOffset,0,0.1);
  }

  const compression = isDragging ? 1 - Math.min(dragOffset / 400, 0.25) : 1;

  // 🔧 Responsive scaling delle forme
  const cpuR=BASE.cpuRadius * scale * (0.7+0.6*smooth.cpu)*compression;
  const ramScale=(1+0.5*smooth.ram)*compression*scale;
  const thermoScale=(1+0.5*smooth.thermo)*compression*scale;
  const battX=cx+lerp(-40,40,smooth.batt)*scale;
  const uptimeX=cx+Math.sin(now/1000*1.6)*40*scale;
  const GAP=0;

  const yTarget={};
  const baseY=(baseYBeforeLaunch!==null?baseYBeforeLaunch:H*0.68)+dragOffset;

  yTarget.cpu=baseY;
  const cpuTop=yTarget.cpu-halfHeightCircle(cpuR);
  yTarget.ram=cpuTop-GAP-halfHeightRect(BASE.ramH*ramScale);
  const ramTop=yTarget.ram-halfHeightRect(BASE.ramH*ramScale);
  yTarget.battery=ramTop-GAP-triBottomHalf(BASE.triSide*scale);
  const batteryTop=yTarget.battery-triTopHalf(BASE.triSide*scale);
  yTarget.thermo=batteryTop-GAP-halfHeightSquare(BASE.squareSize*thermoScale);
  const thermoTop=yTarget.thermo-halfHeightSquare(BASE.squareSize*thermoScale);
  yTarget.uptime=thermoTop-GAP-halfHeightCircle(BASE.uptimeR*scale);

  // ritorno dopo lancio
  if(!isDragging && !launchActive){
    const detached=stackOrder.filter(id=>formState[id].state==="detached");
    const queued=stackOrder.some(id=>formState[id].state==="queued"||formState[id].state==="returning");
    if(detached.length && !queued){
      let tStart=now+300;
      bottomUpOrder.forEach((id,idx)=>{
        formState[id].state="queued";
        formState[id].returnStart=tStart+idx*RETURN_STEP_MS;
        yActual[id]=SLIDE_IN_Y*scale;
      });
      dragOffset=0;
    }
  }

  for(const id of stackOrder){
    const st=formState[id].state;
    if(st==="attached"){
      const prev=yActual[id]??yTarget[id];
      yActual[id]=prev+(yTarget[id]-prev)*0.25;
    }else if(st==="queued"){
      if(now>=formState[id].returnStart){
        formState[id].state="returning";
        yActual[id]=SLIDE_IN_Y*scale;
      }
    }else if(st==="returning"){
      const prev=yActual[id]??SLIDE_IN_Y*scale;
      yActual[id]=prev+(yTarget[id]-prev)*RETURN_SPEED;
      if(Math.abs(yActual[id]-yTarget[id])<0.6){
        yActual[id]=yTarget[id]+Math.sin(now*0.02)*2;
        formState[id].state="attached";
      }
    }else if(st==="detached"){
      yActual[id]=SLIDE_IN_Y*scale;
    }
  }

  // disegno
  ctx.clearRect(0,0,W,H);
  strokeSettings();
  let hovered=null;

  if(formState.cpu.state!=="detached"){
    circlePath(cx,yActual.cpu,cpuR);
    ctx.stroke();
    if(isPointerInCurrentPath()) hovered={id:"cpu",label:"CPU Load",value:`${Math.round(dataState.cpuPercent)}%`};
  }
  if(formState.ram.state!=="detached"){
    rectPath(cx,yActual.ram,BASE.ramW*scale,BASE.ramH*ramScale);
    ctx.stroke();
    if(isPointerInCurrentPath()) hovered={id:"ram",label:"RAM Usage",value:`${Math.round(dataState.ramPercent)}%`};
  }
  if(formState.battery.state!=="detached"){
    triangleEquilateralPath(battX,yActual.battery,BASE.triSide*scale);
    ctx.stroke();
    if(isPointerInCurrentPath()) hovered={id:"battery",label:"Battery",value:(dataState.batteryPercent>0?`${Math.round(dataState.batteryPercent)}%`:"N/A")};
  }
  if(formState.thermo.state!=="detached"){
    squarePath(cx,yActual.thermo,BASE.squareSize*thermoScale);
    ctx.stroke();
    if(isPointerInCurrentPath()) hovered={id:"thermo",label:"CPU Thermometer",value:`${Math.round(dataState.thermometerPct)}%`};
  }
  if(formState.uptime.state!=="detached"){
    circlePath(uptimeX,yActual.uptime,BASE.uptimeR*scale);
    ctx.stroke();
    if(isPointerInCurrentPath()) hovered={id:"uptime",label:"Uptime",value:formatTime(dataState.uptimeSec)};
  }

  if(hovered){
    ctx.save();ctx.lineWidth=3;ctx.globalAlpha=0.9;ctx.setLineDash([4,3]);
    switch(hovered.id){
      case"cpu":circlePath(cx,yActual.cpu,cpuR);break;
      case"ram":rectPath(cx,yActual.ram,BASE.ramW*scale,BASE.ramH*ramScale);break;
      case"battery":triangleEquilateralPath(battX,yActual.battery,BASE.triSide*scale);break;
      case"thermo":squarePath(cx,yActual.thermo,BASE.squareSize*thermoScale);break;
      case"uptime":circlePath(uptimeX,yActual.uptime,BASE.uptimeR*scale);break;
    }
    ctx.stroke();ctx.restore();showTooltip(hovered);
  } else hideTooltip();

  requestAnimationFrame(drawFrame);
}

//////////////////////////
// Poll dati
//////////////////////////
async function pollStats(){
  try{
    const[b,c,m,t]=await Promise.all([
      window.API.getBattery(),
      window.API.getCpuLoad(),
      window.API.getMemory(),
      window.API.getTimeInfo()
    ]);
    dataState.batteryPercent=b?.hasBattery?(b.percent??0):0;
    const cpuP=Number(c?.currentLoad??0);
    dataState.cpuPercent=isFinite(cpuP)?cpuP:0;
    const total=Number(m?.total??0);
    const active=Number(m?.active??0);
    const ramPct=total>0?(active/total)*100:0;
    dataState.ramPercent=isFinite(ramPct)?ramPct:0;
    dataState.thermometerPct=dataState.cpuPercent;
    dataState.uptimeSec=Number(t?.uptime??0);
  }catch(e){}
  finally{setTimeout(pollStats,1000);}
}

//////////////////////////
// Avvio
//////////////////////////
pollStats();
requestAnimationFrame(drawFrame);
