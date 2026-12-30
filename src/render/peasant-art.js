// Hand-painted, side/three-quarter figures. All poses share the same foot
// anchor, world scale and finite appearance palette; no per-person textures.
const WOOL = [
  ["#9e523c","#693b2d","#c08057"],["#567a86","#394f59","#83a1a0"],
  ["#7b8051","#505838","#a0a46b"],["#a67d42","#73502f","#c9a964"],
  ["#82624f","#544031","#b19172"],["#786b8b","#51465e","#9b8ca7"],
];
const SKIN = [["#d6a275","#edc39a","#a57250"],["#bc8965","#d9ac83","#925e45"],
  ["#d4ac8d","#f1c9aa","#a97c60"]];
const HAIR = ["#715037","#49382a","#96784f","#96735a","#553f33","#7f7360"];
const INK="#3d3027", LINEN="#d9cdb0";
const styles = {
  villager:{}, child:{hat:"cap"}, farmer:{hat:"straw",apron:"field"},
  herder:{hat:"hood",cloak:true}, artisan:{hat:"cap",apron:"leather"},
  food:{hat:"linen",apron:"linen"}, fisher:{hat:"cap",cloak:true},
  trader:{hat:"hood",pouch:true}, clerk:{hat:"hood",robe:true},
};
const GROUPS = {
  farmer:["farmhouse","small-farmhouse"],
  herder:["barn","cow-pasture","sheep-pasture","hunters-lodge","forester","logging-camp"],
  artisan:["weaver","tailor","builders-workshop","carpenters-workshop","joiners-workshop","woodworker","sawyer-yard","firewood-yard","blacksmith","bloomery","mason","potters-workshop","tannery","quarry","surface-mine","deep-mine","clay-pit","charcoal-burner"],
  food:["bakery","water-mill","windmill","brew-house","malthouse","dairy","butcher","smokehouse","salt-house"],
  fisher:["fishery","fish-pond","saltern"],
  trader:["trade-house","market-stall","storehouse","small-storehouse","granary","small-granary","tavern"],
  clerk:["timber-church","stone-church","cathedral","school"],
};
const byWork = new Map(Object.entries(GROUPS).flatMap(([style,types])=>types.map(type=>[type,style])));
export function villagerClothing(person) {
  if(person.small || (Number.isFinite(person.age)&&person.age<16))return "child";
  return person.buildTask?"artisan":byWork.get(person.work?.type)??"villager";
}

const WORK_ACTIONS=new Set(["Plowing","Sowing","Harvesting","Hammering","Slaughtering","Digging","GardenSowing","Weeding","Watering","Picking"]);
export function walkerAction(task, gardenAction=null) {
  if (!task) return WORK_ACTIONS.has(gardenAction)?gardenAction:null;
  if(task.action==="Shearing")return "Harvesting";
  if(task.action==="Planting")return "Digging";
  if(task.action==="Felling")return "Felling";
  if(task.slaughter && task.carrying)return "Carcass";
  // Haulage carries named goods, not just the generic Carrying action.
  if(task.action==="Carrying"||task.action?.startsWith("Carrying "))return "Carrying";
  return WORK_ACTIONS.has(task.action)?task.action:null;
}
export const walkingAction=action=>!action||action==="Carrying"||action==="Carcass"||action==="CartPull";
export function walkerFrame(phase,lod,reduced,idle,action) {
  if(lod<2)return -1;
  if(reduced||idle)return walkingAction(action)?-1:2;
  return ((Math.floor(phase)%8)+8)%8;
}
function polygon(c,fill,points,outline=null,width=.7){
  c.beginPath();points.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.closePath();c.fillStyle=fill;c.fill();
  if(outline){c.lineWidth=width;c.strokeStyle=outline;c.stroke();}
}
function oval(c,fill,x,y,w,h,angle=0){
  c.beginPath();c.ellipse(x,y,w,h,angle,0,Math.PI*2);c.fillStyle=fill;c.fill();
}
function stroke(c,colour,width,...points){
  c.beginPath();points.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.strokeStyle=colour;c.lineWidth=width;c.stroke();
}
const mix=(a,b,t)=>a+(b-a)*t;
const mixPoint=(a,b,t)=>a.map((v,i)=>mix(v,b[i],t));

export function paintPeasant(female,colour,frame=-1,lod=3,action=null,style="villager",height=96){
  const dress=styles[style]??styles.villager,working=!walkingAction(action),carrying=action==="Carrying"||action==="Carcass";
  const canvas=document.createElement("canvas"),logicalWidth=action?96:32;
  canvas.height=height;canvas.width=Math.max(1,Math.round(height*logicalWidth/48));
  const c=canvas.getContext("2d");c.scale(canvas.width/logicalWidth,height/48);if(action)c.translate(32,0);
  c.lineJoin=c.lineCap="round";
  const index=((colour%WOOL.length)+WOOL.length)%WOOL.length,[cloth,shade,light]=WOOL[index];
  const [skin,sun,skinShade]=SKIN[index%SKIN.length],hair=HAIR[index],detail=lod===3;
  const phase=frame<0?0:frame*Math.PI/4,step=frame<0||working?0:Math.sin(phase);
  const swing=frame<0?.45:(1-Math.cos(phase))/2;
  const hem=style==="child"?30:dress.robe?40:female?38:31;
  const wool=dress.robe?"#62564a":cloth, dark=dress.robe?"#413831":shade, pale=dress.robe?"#8a7b66":light;
  oval(c,"#25241735",17,44.2,12,2.55);oval(c,"#29231844",15,43.7,8,1.4);
  if(lod<2){
    oval(c,"#564434",16,39.2,5.2,4.1);
    polygon(c,wool,[[10,13],[21,13],[23,24],[female?25:22,37],[female?7:10,37],[10,24]],dark,1.4);
    if(lod===1){polygon(c,pale,[[18,14],[21,15],[21,33],[17,35]],null);oval(c,skin,18.3,10,4.5,5.5);}
    oval(c,female?LINEN:hair,14,8.7,6,6.2);
    return canvas;
  }

  // Opposing contact and swing phases. Bend the knee on the lifted leg
  // rather than translating two rigid sticks; keep the planted sole on y=44.
  function leg(side,near){
    const stride=side*step*5.2, lift=working||frame<0?0:Math.max(0,side*Math.cos(phase))*2.9;
    const hip=[15+side*2,27],foot=[15+side*2.4+stride,42-lift],knee=[mix(hip[0],foot[0],.52)+lift*.68,35-lift*.45];
    stroke(c,INK,4.9,hip,knee,foot);stroke(c,near?"#776148":"#554638",3.4,hip,knee,foot);
    if(detail)stroke(c,near?"#9b8360":"#77634c",.7,[knee[0]-.8,knee[1]],[foot[0]-.7,foot[1]-1]);
    polygon(c,near?"#4e3828":"#382b24",[[foot[0]-2.1,foot[1]-2],[foot[0]+.7,foot[1]-2],
      [foot[0]+3,foot[1]-.3],[foot[0]+3.2,foot[1]+1.4],[foot[0]-2,foot[1]+1.4]],INK,.55);
  }
  leg(-1,false);leg(1,true);
  const lean=action==="Harvesting"?.34+.47*swing:action==="Plowing"?.23+.14*swing:
    (action==="Hammering"||action==="Felling")?-.09+.42*swing:["Digging","Weeding","Picking"].includes(action)?.22+.3*swing:
    action==="Slaughtering"?.25+.22*swing:carrying?-.10:0;
  const bob=working?0:Math.abs(step)*.75;
  const at=([x,y])=>[16+(x-16)*Math.cos(lean)-(y-29)*Math.sin(lean),29+(x-16)*Math.sin(lean)+(y-29)*Math.cos(lean)+bob];
  const poly=(fill,points,edge=null,w=.7)=>polygon(c,fill,points.map(at),edge,w);
  const line=(fill,w,...points)=>stroke(c,fill,w,...points.map(at));
  const dot=(fill,x,y,w,h,tilt=0)=>{const a=at([x,y]);oval(c,fill,...a,w,h,tilt+lean);};
  function arm(shoulder,elbow,hand,near){
    // Two joints, wool sleeve and fitted linen cuff.
    const points=[at(shoulder),elbow,hand];
    stroke(c,INK,5.2,...points);stroke(c,near?wool:dark,3.8,...points);
    stroke(c,near?pale:wool,.8,points[0],points[1]);
    stroke(c,LINEN,3.2,mixPoint(elbow,hand,.82),hand);
    oval(c,skin,...hand,1.85,2);if(detail)oval(c,sun,hand[0]+.45,hand[1]-.45,.9,1);
  }
  const shoulder=at([20,16.5]),farShoulder=at([11,16]);
  let hand=[17-step*5.2,26- Math.max(0,-step)*1.5+bob],farHand=[10+step*4,26+bob];
  if(working||carrying||action==="CartPull"){
    if(action==="CartPull"){hand=[9,27+bob];farHand=[13,27+bob];}
    else if(action==="Hammering"||action==="Felling"){hand=[25+8*swing,15+11*swing];farHand=[21,28];}
    else if(action==="Plowing"){hand=[29+3*swing,24];farHand=[26+3*swing,23];}
    else if(action==="Sowing"||action==="GardenSowing"){hand=[24+15*swing,27-12*swing];farHand=[21,29];}
    else if(action==="Harvesting"){hand=[25+10*swing,24+10*swing];farHand=[25+6*swing,33];}
    else if(action==="Digging"){hand=[27,19+6*swing];farHand=[31,28+5*swing];}
    else if(action==="Watering"){hand=[28,23];farHand=[29,29];}
    else if(action==="Picking"||action==="Weeding"){hand=[29+7*swing,31+4*swing];farHand=[26,33];}
    else if(action==="Slaughtering"){hand=[27+5*swing,25+5*swing];farHand=[22,30];}
    else {hand=[29,28+bob];farHand=[22,25+bob];}
  }
  arm([11,16],mixPoint(farShoulder,farHand,.55).map((x,i)=>x+(i?1.5:-2)),farHand,false);
  // Cloaks, tunics, kirtles and aprons share the same scale and silhouette.
  poly(wool,[[11,12.5],[19,12.5],[23,16],[21,24],[female?24:22,hem-1],[16,hem],[female?7:9,hem-1],[11,24],[9,17]],INK,.85);
  poly(dark,[[10,16],[13,19],[13,25],[female?10:11,hem-1],[female?7:9,hem-1],[11,24]],null);
  poly(pale,[[16,14],[20,15],[20,23],[19,hem-2],[15,hem-1],[16,24]],null);
  if(dress.cloak){
    poly(dark,[[10,12],[17,11],[21,15],[16,20],[13,29],[7,31],[8,19]],INK,.5);
    line(pale,.65,[10,14],[10,22],[8.5,28]);dot("#c3a574",17,17,.9,.9);
  }
  const apron=dress.apron?{leather:["#8d6645","#63452f"],linen:["#d5ccb0","#9d9277"],field:["#bdad84","#897a5a"]}[dress.apron]
    :female&&style!=="child"?["#c3b99e","#98896e"]:null;
  if(apron){
    const bottom=female?hem-1:33;
    poly(apron[0],[[15,17],[20,17],[20,24],[22,bottom],[13,bottom+1],[14,24]],apron[1],.65);
    line(apron[1],.8,[15,21],[15,26],[14,bottom-1]);
    if(detail){line("#f4e3bd8c",.55,[18,25],[19,bottom-2]);line(apron[1],.7,[16,23],[20,23]);}
  }
  if(!dress.robe){
    line("#533a29",1.7,[10.5,24],[21,24]);dot("#c8a56a",20,24,1.15,.83);
    if(dress.pouch||dress.apron==="leather"){
      poly("#765033",[[13,24],[16,24],[17.2,29],[12,29],[11.8,26]],INK,.55);
      line("#d3ac78",.65,[12,25],[16,25]);dot("#bda16e",14,26,.55,.5);
    }
  }
  if(detail){line(dark,.5,[17,25],[17,hem-2]);line(pale,.65,[11,hem-2],[16,hem-1],[21,hem-2]);}

  // Head in three-quarter profile with face plane, hair, nose and small cap.
  dot(hair,15.8,8.3,5.7,6.2);dot(skinShade,17.5,9.5,5.2,5.8);
  dot(skin,18,9,4.6,5.1);dot(sun,19.2,7.6,2.7,3.7);
  poly(skin,[[21,8],[23.4,10.3],[21,11.1]],null);
  if(detail){dot(INK,20.1,8,.6,.7);line(skinShade,.5,[20.5,12],[21.6,12]);dot(skinShade,15.1,9.8,1.15,1.5);if(!female&&index%2===0&&style!=="child")poly(hair,[[18,12.1],[22,11.5],[21,14.3],[17,14.2]],null);}
  const hat=dress.hat??(female?"linen":index%3===0?"hood":"cap");
  if(hat==="straw"){
    poly("#ac8b53",[[9,7],[12,2.1],[19,1.6],[23,6],[24,7.5]],"#725635",.6);
    line("#8a6738",1.15,[11,6],[22,6]);
    poly("#c5aa6c",[[6,7],[14,5.7],[25,6.9],[27,8],[20,9],[6,8.6]],"#8b713e",.55);
    if(detail)line("#e2c78b",.55,[10,7],[16,6.5],[23,7.1]);
  }else if(hat==="hood"||hat==="linen"){
    const h=hat==="linen"?LINEN:dark;
    poly(h,[[8,12],[8.5,5],[13,1.8],[19,2],[22,5],[18,5.7],[15,8],[14,14],[10,17],[6.5,14]],hat==="linen"?"#9e9177":INK,.65);
    if(detail)line(hat==="linen"?"#f2e4c5":pale,.7,[10,12],[11,5.5],[15,3.2],[19,3.4]);
  }else{
    poly(dark,[[10,6],[12,2.4],[19,2],[23,5],[22,7],[14,6.5],[10,9]],INK,.55);
    line(pale,.75,[13,3.7],[18,3.2],[21,5.2]);
  }

  // Tools are attached to the moving hands; all are kept inside the wide
  // action canvas, with both legs and the ground-shadow anchor unchanged.
  const tool=(a,b,w=2)=>{stroke(c,"#543a27",w+1,a,b);stroke(c,"#ae8956",w,a,b);};
  if(action==="Hammering"||action==="Felling"){
    const angle=-.95+2.15*swing,tip=[hand[0]+Math.sin(angle)*12,hand[1]-Math.cos(angle)*12];
    tool(hand,tip,1.7);c.save();c.translate(...tip);c.rotate(angle);
    if(action==="Felling"){
      polygon(c,"#72756d",[[-2,-2],[1,-2],[6,-5],[7,4],[1,2],[-2,2]],INK,.65);
      stroke(c,"#d1d4cb",1,[6,-5],[7,4]);
    }else{
      polygon(c,"#73746b",[[-5,-2.5],[5,-2.5],[5,2.5],[-5,2.5]],INK,.65);
      stroke(c,"#c2c6b7",.7,[-4,-1.75],[4,-1.75]);
    }
    c.restore();
  }else if(action==="Plowing"){
    const foot=[hand[0]+11,42];tool(hand,foot);tool(farHand,[foot[0]-1,39],1.6);
    tool([foot[0]-7,35],[foot[0]+13,39],1.8);
    polygon(c,"#85837a",[[foot[0]-1,40],[foot[0]+9,40],[foot[0]+12,43],[foot[0]+1,44]],"#463c32",.65);
    oval(c,"#79513880",foot[0]-2,43,3.8,1.3);
  }else if(action==="Sowing"||action==="GardenSowing"){
    oval(c,"#6f4c31",20.5,29.5,8,6.5);oval(c,"#ad8850",21,28.4,7,4.9);
    stroke(c,"#71502e",1,[14,24],[26,24]);stroke(c,"#e0c28b",.8,[14,27],[25,28]);
    if(swing>.36)for(let i=0;i<5;i++){
      const t=(swing+i*.17)%1;oval(c,"#e3c67e",hand[0]+t*12,hand[1]+t*t*17+i*.5,.65,.53);
    }
  }else if(action==="Harvesting"){
    tool(hand,[hand[0]+5,hand[1]+4],1.6);
    c.beginPath();c.moveTo(hand[0]+5,hand[1]+4);c.quadraticCurveTo(hand[0]+18,hand[1]+10,hand[0]+16,hand[1]-5);
    c.strokeStyle="#48463d";c.lineWidth=2.2;c.stroke();c.strokeStyle="#d7d4b8";c.lineWidth=1.1;c.stroke();
    for(let i=0;i<4;i++){const x=farHand[0]+i*1.2;stroke(c,"#b59b51",.75,[farHand[0],farHand[1]+7],[x,farHand[1]-6]);oval(c,"#d6bc72",x,farHand[1]-6,.8,1.65,-.3);}
  }else if(action==="Digging"){
    const b=[35,42];tool(hand,b,1.8);polygon(c,"#777b72",[[32,37],[40,37],[39,42],[35,44],[32,42]],INK,.65);
  }else if(action==="Watering"){
    polygon(c,"#8d8270",[[24,26],[34,26],[35,34],[24,35]],INK,.65);
    stroke(c,"#51493a",1.5,[25,26],[26,21],[32,21],[33,26]);stroke(c,"#8d8270",2.4,[34,31],[39,28],[41,28]);
    if(swing>.4)for(let i=0;i<3;i++)stroke(c,"#8baab2",.65,[40+i,30],[42+i*2,34+i*2]);
  }else if(action==="Picking"||action==="Weeding"){
    if(action==="Picking"){oval(c,"#9b7443",27,40,6,2.5);oval(c,"#6a854e",27,38.8,4.7,1.5);}
    else for(let i=0;i<3;i++)stroke(c,"#667945",.8,hand,[hand[0]+i*2-2,hand[1]-5-i]);
  }else if(action==="Slaughtering"){
    tool(hand,[hand[0]+3,hand[1]-4],1.1);
    polygon(c,"#97998e",[[hand[0]+2,hand[1]-5],[hand[0]+8,hand[1]-10],[hand[0]+11,hand[1]-6],[hand[0]+4,hand[1]-3]],INK,.6);
  }else if(carrying){
    if(action==="Carcass"){
      polygon(c,"#c4b091",[[19,15+bob],[28,12+bob],[38,18+bob],[37,30+bob],[29,33+bob],[18,27+bob]],"#79674f",.75);
      for(const x of [24,33])stroke(c,"#786047",1.1,[x,15+bob],[x-1,30+bob]);
    }else{
      polygon(c,"#9b7545",[[20,19+bob],[36,19+bob],[35,30+bob],[29,34+bob],[22,31+bob]],"#67492f",.75);
      oval(c,"#c2a369",28,19.5+bob,8,2.6);oval(c,"#87704b",28,19.4+bob,6,1.5);
      for(let i=0;i<3;i++)stroke(c,"#c5a16a",.65,[22,23+i*2.5+bob],[34,23+i*2.5+bob]);
      stroke(c,"#745332",1.3,[22,19+bob],[24,14+bob],[32,14+bob],[35,19+bob]);
    }
  }
  arm([20,16.5],mixPoint(shoulder,hand,.52).map((x,i)=>x+(i?2:-1.1)),hand,true);
  return canvas;
}
export const PEASANT_HEIGHT=4.16;
// Fine artwork is no longer downsampled to a 12-pixel sprite at close zoom.
// Coarse sprites still have tiny backing stores.
const textureHeights=[3,8,16,32];
export function peasantLOD(screenHeight){return screenHeight>=11?3:screenHeight>=7?2:screenHeight>=4?1:0;}
export function paintWalker(female,colour,frame,lod,action,style){
  // Vector paint directly into the bounded sprite backing store. This
  // avoids a temporary full portrait canvas and a resample on cache misses.
  return paintPeasant(female,colour,frame,lod,action,style,textureHeights[lod]);
}
