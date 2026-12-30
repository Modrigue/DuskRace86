const cv=document.getElementById('c'),g=cv.getContext('2d');
const EXTRA=650; // extra segments in level 1: everything after it is shifted by this much
const FINISH=11100+EXTRA; // segment of the finish line, at the end of the beach
const SKATERS=[9900,10230,10300,10640,10710,11040].map((s,j)=>({z:(s+EXTRA)*200,phase:j*1.7,dir:j%2?1:-1}));
const ROCKS=[[8450,-.66],[8580,.66],[9020,0],[9180,.66],[9360,-.66],[9540,0]].map(([s,x])=>({z:(s+EXTRA)*200,x})); // on the jungle road
const W=320,H=200,SL=200,ROAD=1000,D=.84,CAM=1000,PZ=1000,MAX=12000,CP=100000;
const CURVES=[0,0,2,-2,0,3.5,-1,-3.5,1,4,-4];
const keys={};
let S=3;
function resize(){ // supersample the screen to limit aliasing
  const r=cv.getBoundingClientRect();
  S=Math.round(Math.max(3,Math.min(6,Math.min(r.width/320,r.height/200)*(devicePixelRatio||1)*1.5)));
  cv.width=320*S;cv.height=200*S;
}
addEventListener('resize',resize);resize();
const lane=()=>[-.66,0,.66][Math.random()*3|0];
const GATES=[[100,'#2de2e6'],[250,'#4dff7a'],[500,'#ff3df0'],[1000,'#ff2d2d']]; // points and color
let gateN=0; // gates always come in the order 100, 250, 500, 1000
const newGate=z=>({z:offBridge(z,0),done:false,k:gateN++%GATES.length,x:[-.92,-.66,-.33,0,.33,.66,.92][Math.random()*7|0]});
let timeLeft=0,tick=0,full=false,ballHits=0,clock=0,endT=0,entry=false,ranks=[],mine=-1,bonus=0,cur=0,letters=[0,0,0],ball,kickSide=1,kick=0,stun=0,startLevel=1,bounce=0,count=0,boost,turbo,fall,gates,wet,skid,slip,oil,steer=0,alt,vz,ramp,state='title',pos,px,speed,time,score,cars,nextCp,cps,passed,shake,msg,msgT,sky=0,best=0,muted=false;
try{best=+localStorage.getItem('dusk86')||0}catch(e){}

const rnd=(a,b)=>a+Math.random()*(b-a);
const curve=i=>CURVES[Math.floor(i/60)%CURVES.length]*Math.sin(Math.PI*(i%60)/60);
// road height: flat for the first 200 m of level 1 (150 units per metre), then the hills ease in
const hill=t=>{const k=Math.max(0,Math.min(1,(t-155)/80));return (1200*Math.sin(t/30)+400*Math.sin(t/13))*k*k*(3-2*k)};
const newCar=z=>({z:offBridge(z,200),x:[-.66,0,.66][Math.random()*3|0],v:rnd(3000,6000),r:Math.random(),c:['#2de2e6','#1f9d55','#9d4edd','#eee','#43d17a'][Math.random()*5|0]});
function reset(){
  pos=0;px=0;speed=0;alt=0;vz=0;ramp={z:14000,x:0,water:true};skid=0;oil=[{z:26000,x:-.66}];wet=0;fall=0;bounce=0;stun=0;count=0;kick=0;ball=makeBall(startLevel);ballHits=0;clock=0;SKATERS.forEach(k=>delete k.hit);boost=0;turbo=makeTurbo(2);gateN=0;gates=Array.from({length:2},(_,i)=>newGate(12000+i*40000));time=15;score=0;nextCp=CP;cps=0;passed=0;shake=0;msg='GO!';msgT=1.5;
  cars=Array.from({length:3},(_,i)=>newCar(6000+i*12500));
  if(startLevel>1)jumpTo(startLevel);
}
reset();

/* sound */
let ac,osc,vol;
function audio(){
  if(ac){ac.resume();return}
  try{
    ac=new (window.AudioContext||window.webkitAudioContext)();
    osc=ac.createOscillator();vol=ac.createGain();
    const f=ac.createBiquadFilter();f.frequency.value=600;
    osc.type='sawtooth';vol.gain.value=0;
    osc.connect(f).connect(vol).connect(ac.destination);osc.start();
  }catch(e){ac=null}
}
function beep(freq,len,delay=0,type='square',level=.08){
  if(!ac||muted)return;
  const o=ac.createOscillator(),v=ac.createGain(),t=ac.currentTime+delay;
  o.type=type;o.frequency.value=freq;
  v.gain.setValueAtTime(level,t);v.gain.exponentialRampToValueAtTime(.001,t+len);
  o.connect(v).connect(ac.destination);o.start(t);o.stop(t+len);
}

/* music: original metal synthwave loop in E minor */
const ROOTS=[40,40,36,38,40,40,43,35];
const LEAD=[76,0,79,78,76,0,71,0, 76,79,83,0,81,79,78,0, 79,0,74,79,83,0,81,79, 78,0,74,71,74,78,81,0];
let drive;
function guitar(f,t,len){
  if(!drive){
    drive=ac.createWaveShaper();
    const shape=new Float32Array(1024),lp=ac.createBiquadFilter(),v=ac.createGain();
    for(let i=0;i<1024;i++)shape[i]=Math.tanh((i/512-1)*12);
    drive.curve=shape;lp.frequency.value=2800;v.gain.value=.07;
    drive.connect(lp).connect(v).connect(ac.destination);
  }
  for(const m of [1,1.498,2.005]){
    const o=ac.createOscillator(),e=ac.createGain();
    o.type='sawtooth';o.frequency.value=f*m;
    e.gain.setValueAtTime(.3,t);e.gain.setValueAtTime(.3,t+len*.7);e.gain.linearRampToValueAtTime(0,t+len);
    o.connect(e).connect(drive);o.start(t);o.stop(t+len);
  }
}
const hz=m=>440*2**((m-69)/12);
let step=0,nextT=0,noiseBuf;
function out(src,t,len,level,type,cut){
  const f=ac.createBiquadFilter(),v=ac.createGain();
  f.type=type;f.frequency.value=cut;
  v.gain.setValueAtTime(level,t);v.gain.exponentialRampToValueAtTime(.001,t+len);
  src.connect(f).connect(v).connect(ac.destination);src.start(t);src.stop(t+len);
}
function tone(freq,t,len,wave,level,cut,end){
  const o=ac.createOscillator();o.type=wave;o.frequency.setValueAtTime(freq,t);
  if(end)o.frequency.exponentialRampToValueAtTime(end,t+len);
  out(o,t,len,level,'lowpass',cut);
}
function noise(t,len,level,cut){
  if(!noiseBuf){
    noiseBuf=ac.createBuffer(1,ac.sampleRate,ac.sampleRate);
    const d=noiseBuf.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;
  }
  const s=ac.createBufferSource();s.buffer=noiseBuf;out(s,t,len,level,'highpass',cut);
}
/* one minor-key track per landscape: sunset, desert, snow, city */
const TRACKS=[
  {dt:.1,roots:ROOTS,lead:LEAD,riff:'x.xxx.xxx.xxx.xx',kick:'x...x...x...x...',snare:'....x.......x...',bass:'xxxxxxxxxxxxxxxx',wave:'square',len:.3,vol:.035,cut:4000},
  null, // desert: see latin()
  {dt:.135,roots:[45,41,48,43,45,41,48,43],lead:[76,0,0,0,72,0,74,0,77,0,0,0,76,0,72,0,79,0,0,0,76,0,72,0,74,0,0,0,71,0,0,0],riff:'................',kick:'x.......x.......',snare:'............x...',bass:'x.......x.....x.',wave:'triangle',len:.8,vol:.11,cut:5000,always:true,arp:[24,31,36,31],arpWave:'sine',arpVol:.045,pad:true},
  {dt:.11,roots:[38,38,34,36,38,38,41,33],lead:[74,0,0,77,0,0,76,0,74,0,69,0,72,0,74,0,77,0,0,81,0,0,79,0,77,0,76,0,72,0,69,0],riff:'................',kick:'x...x...x...x...',snare:'....x.......x...',bass:'xxxxxxxxxxxxxxxx',octave:true,wave:'sawtooth',len:.4,vol:.045,cut:2800,arp:[24,31,36,31],arpWave:'square',arpVol:.018},
  {dt:.14,roots:[38,34,41,36,38,34,33,33],lead:[74,0,0,72,69,0,0,0,70,0,0,74,77,0,0,0,72,0,0,69,65,0,0,0,67,0,0,72,76,0,0,0],riff:'................',kick:'x.........x.....',snare:'........x.......',bass:'x.......x.......',wave:'triangle',len:.75,vol:.1,cut:2500,always:true,arp:[12,19,24,19],arpWave:'triangle',arpVol:.045,pad:true},
  {dt:.1,roots:[37,37,45,44,37,37,40,44],lead:[73,0,76,80,0,80,78,76,73,0,76,81,0,81,80,78,73,0,76,80,0,83,80,76,75,0,80,84,0,83,80,0],riff:'................',kick:'x...x...x...x...',snare:'....x.......x...',bass:'xxxxxxxxxxxxxxxx',octave:true,wave:'square',len:.18,vol:.04,cut:5000,always:true,arp:[12,19,24,31],arpWave:'sawtooth',arpVol:.02},
  {dt:.115,roots:[45,45,38,40,45,41,43,40],lead:[69,76,72,76,81,76,72,0,69,76,72,76,79,0,76,0,74,81,77,81,86,81,77,0,71,76,68,76,80,0,83,0],riff:'................',kick:'x.....x.x.....x.',snare:'....x..x....x...',bass:'x..x..x.x..x..x.',wave:'sine',len:.22,vol:.13,cut:6000,always:true,arp:[12,19,24,19],arpWave:'sine',arpVol:.06},
  null // beach: see surfRock()
];
/* bars 9 to 12: a contrasting section, with its own chords and melody */
const MID=[[36,38,40,40],null,[38,40,41,43],[34,36,38,33],[41,43,34,33],[45,47,40,44],[41,43,45,40],null];
const LEAD2=[
  [72,0,76,79,84,0,79,0,74,0,78,81,86,0,81,0,83,0,81,79,76,0,79,81,83,0,0,0,81,79,78,76],
  null,
  [74,0,77,0,81,0,0,0,79,0,76,0,71,0,0,0,81,0,0,79,77,0,72,0,74,0,79,0,83,0,0,0],
  [70,0,74,0,77,0,74,0,72,0,76,0,79,0,76,0,81,0,0,82,81,0,77,0,76,0,0,72,69,0,0,0],
  [77,0,81,0,79,0,77,0,79,0,74,0,0,0,0,0,77,0,74,0,70,0,74,0,73,0,69,0,76,0,0,0],
  [81,0,0,76,81,0,85,0,83,0,0,78,83,0,87,0,80,0,83,0,88,0,87,83,80,0,75,0,80,0,0,0],
  [77,0,81,77,84,0,81,0,79,0,83,79,86,0,83,0,81,84,81,76,81,0,84,0,80,0,83,80,76,0,0,0],
  null
];
/* desert: latin groove with son clave, congas, tumbao bass, guitar montuno and mariachi-style trumpets */
const CHORDS=[[57,60,64],[55,59,62],[53,57,60],[52,56,59]],CHORDS_B=[[50,53,57],[57,60,64],[52,56,59],[57,60,64]]; // Am G F E, then Dm Am E Am
const BRASS=[69,0,72,76,0,76,74,72,71,0,74,79,0,79,77,74,72,0,69,77,0,76,74,72,71,0,68,0,71,74,76,0];
const BRASS_B=[74,77,81,0,81,0,79,77,76,72,76,0,81,0,76,0,71,76,80,0,80,81,83,80,81,0,76,0,69,0,0,0];
const chordAt=bar=>(bar%16>=8&&bar%16<12?CHORDS_B:CHORDS)[bar%4];
function brass(f,t,len,vol){
  const o=ac.createOscillator(),lfo=ac.createOscillator(),depth=ac.createGain(),lp=ac.createBiquadFilter(),v=ac.createGain();
  o.type='sawtooth';o.frequency.value=f;lfo.frequency.value=6;depth.gain.value=f*.012;lfo.connect(depth).connect(o.frequency);
  lp.frequency.setValueAtTime(900,t);lp.frequency.linearRampToValueAtTime(3200,t+.05);
  v.gain.setValueAtTime(0,t);v.gain.linearRampToValueAtTime(vol,t+.025);v.gain.setValueAtTime(vol,t+len*.7);v.gain.linearRampToValueAtTime(0,t+len);
  o.connect(lp).connect(v).connect(ac.destination);
  for(const x of [o,lfo]){x.start(t);x.stop(t+len)}
}
function latin(n,t){
  const s=n%16,bar=(n/16|0)%16,ch=chordAt(bar),B=bar>=8&&bar<12,fill=bar%8===7&&s>=10;
  noise(t,.035,s%4===2?.07:.028,6500); // maracas
  if('x..x..x...x.x...'[s]==='x')tone(2300,t,.05,'sine',.15,8000); // clave
  if(s===6||s===7||s>13){const f=s%8===7?196:262;tone(f,t,.14,'sine',.22,2000,f*.9)} // congas
  if(s===2||s===10)noise(t,.03,.1,2500);
  if(s%8===0)tone(120,t,.12,'sine',.3,2000,50);
  if(s===0||s===6)tone(hz(ch[0]-24+(s?7:0)),t,.3,'triangle',.2,900); // tumbao bass
  if(s===12)tone(hz(chordAt(bar+1)[0]-24),t,.45,'triangle',.24,900);
  if('x.xx.x.xx.x.x.x.'[s]==='x'){ // guitar
    const m=ch[[0,0,1,2,0,0,0,1,2,0,1,0,2,0,1,0][s]];
    tone(hz(m),t,.17,'sawtooth',.045,2600);tone(hz(m+12),t,.13,'triangle',.05,4000);
  }
  if(bar>11&&s%8===4)noise(t,.12,.16,1500); // claps
  if(fill)tone(620-(s-10)*40,t,.09,'square',.05,3000); // timbales
  if(s%2===0){
    const mel=B?BRASS_B:BRASS,i=bar%4*8+s/2,note=mel[i];
    if(!note)return;
    const len=mel[(i+1)%32]?.22:.45;
    brass(hz(note),t,len,.05);
    if(bar>3){let low=note-3;while(!ch.some(c=>(low-c)%12===0))low--;brass(hz(low),t,len,.035)} // second trumpet
  }
}
/* beach: surf rock in E minor, tremolo-picked guitar with spring reverb over a driving beat (16 bars) */
const SURF_ROOTS=[40,40,36,38,40,40,45,47,45,45,40,40,36,47,40,47];
const SURF_LEAD=[64,0,67,71,0,71,69,67,64,0,67,71,76,0,74,71,72,0,72,76,79,0,76,72,74,0,74,78,81,0,78,74,
  76,76,74,71,76,0,71,0,79,79,76,74,71,0,67,0,69,72,76,81,79,76,72,69,71,75,78,83,81,78,75,71,
  81,0,0,79,76,0,72,0,81,0,0,79,76,0,69,0,79,0,0,76,71,0,67,0,79,0,0,76,71,0,64,0,
  72,76,79,84,79,76,72,0,71,75,78,83,78,75,71,0,76,0,71,0,67,0,64,0,71,0,75,0,78,0,0,0];
let spring;
function twang(f,t,len,vol){
  if(!spring){ // spring reverb: a short filtered echo
    spring=ac.createDelay();spring.delayTime.value=.11;
    const fb=ac.createGain(),lp=ac.createBiquadFilter();fb.gain.value=.4;lp.frequency.value=2600;
    spring.connect(lp);lp.connect(fb);fb.connect(spring);lp.connect(ac.destination);
  }
  const o=ac.createOscillator(),hp=ac.createBiquadFilter(),v=ac.createGain();
  o.type='sawtooth';o.frequency.value=f;hp.type='highpass';hp.frequency.value=350;
  v.gain.setValueAtTime(vol,t);v.gain.exponentialRampToValueAtTime(.001,t+len);
  o.connect(hp);hp.connect(v);v.connect(ac.destination);v.connect(spring);o.start(t);o.stop(t+len);
}
function surfRock(n,t){
  const s=n%16,bar=(n/16|0)%16,root=SURF_ROOTS[bar],third=root===40||root===45?3:4,fill=bar%4===3&&s>=8;
  if(s===0||s===8||s===10)tone(140,t,.12,'sine',.45,2500,45); // kick
  if(s===4||s===12||fill){noise(t,fill?.07:.14,fill?.13:.22,1500);tone(210,t,.08,'triangle',.14,2500,130)}
  if(fill&&s%2===0)tone(260-(s-8)*22,t,.14,'sine',.25,1500,70); // tom run
  if(s%2===0)noise(t,.05,s%4===2?.07:.045,7500);
  if(s===0&&bar%8===0)noise(t,1.1,.11,5000);
  if(s%2===0)tone(hz(root+[0,0,7,7,12,12,7,10][s/2]),t,.17,'triangle',.24,1200); // running bass
  if(s%4===2)for(const k of [12,12+third,19])tone(hz(root+k),t,.07,'sawtooth',.028,2600); // off-beat chops
  const note=SURF_LEAD[bar*8+(s>>1)];
  if(note)twang(hz(note),t,.13,s%2?.05:.085); // each note double-picked
  if(bar%8===7&&s===8)tone(hz(88),t,.6,'sawtooth',.06,3500,hz(40)); // the falling slide
}
let track=-1;
function music(){
  if(!ac||muted||state!=='play'||count>0)return;
  if(nextT<ac.currentTime)nextT=ac.currentTime;
  while(nextT<ac.currentTime+.15){
    const now=Math.min(7,Math.floor((pos/SL-EXTRA+680)/1500)); // the track changes at the tunnel exit
    if(now!==track){track=now;step=0}
    if(track===1){latin(step++,nextT);nextT+=.122;continue}
    if(track===7){surfRock(step++,nextT);nextT+=.09;continue}
    const T=TRACKS[track],s=step%16,bar=(step/16|0)%16,part=bar/4|0,B=part===2,t=nextT,on=p=>p[s]==='x';
    const root=B?MID[track][bar-8]:T.roots[bar%8],roll=bar%8===7&&s>9;
    if(B?s===0||s===10:on(T.kick))tone(150,t,.13,'sine',.4,3000,40);
    if((B?s===8:on(T.snare))||roll){noise(t,.2,roll?.1:.18,1300);tone(roll?320-s*12:200,t,.1,'triangle',.13,2000,120)}
    if(part>1||s%2===0)noise(t,.04,s%2?.02:.04,8000);
    if(s===0&&bar%4===0)noise(t,1,.08,5000);
    if(B){if(s%8===0&&T.riff.includes('x'))guitar(hz(root),t,T.dt*7)}
    else if(on(T.riff))guitar(hz(root),t,s===0?.19:.085);
    if(on(T.bass))tone(hz(root-12+((T.octave||B)&&s%2?12:0)),t,T.dt,'sawtooth',.09,700);
    if(T.arp)tone(hz(root+T.arp[B?3-s%4:s%4]),t,T.dt*1.8,T.arpWave,T.arpVol,3500);
    if((T.pad||B)&&s===0)for(const k of [12,19,24])tone(hz(root+k),t,T.dt*16,'sawtooth',.022,1300);
    if((part>0||T.always)&&s%2===0){
      const n=(B?LEAD2[track]:T.lead)[bar%4*8+s/2];
      if(n){
        tone(hz(n),t,T.len,T.wave,T.vol,T.cut);tone(hz(n)*1.008,t,T.len,'sawtooth',T.vol*.4,T.cut);
        if(part===3)tone(hz(n+12),t+T.dt,T.len*.6,'square',T.vol*.35,T.cut); // octave echo
      }
    }
    step++;nextT+=T.dt;
  }
}

/* cheat code on the title or game-over screen: up, up, down, down, then left/right picks the level */
const NAMES=['SUNSET','DESERT','SNOW','NIGHT CITY','AUTUMN FOREST','FUTURE','JUNGLE','BEACH'];
let code=[],cheat=false;
function press(k){
  if(state==='end'){nameKey(k);return}
  if(state!=='title'&&state!=='over')return;
  audio();
  if(cheat&&(k==='left'||k==='right')){
    startLevel=(startLevel-1+(k==='right'?1:7))%8+1;state='title';reset();beep(660,.1);return;
  }
  code=[...code,k].slice(-4);
  if(code.join()==='up,up,down,down'){cheat=true;code=[];state='title';reset();[523,784,1046].forEach((f,i)=>beep(f,.12,i*.08))}
}
// solid scenery crossed at the start of segment i, as [lateral position, half-width]; mirrors draw()
function obstacles(i){
  const list=[],w=roadW(i),j=i-1; // trees and lamps stand at the far end of segment j
  for(const r of ROCKS)if(r.z===i*SL)list.push([r.x,.2]);
  if(j%3===0&&!inTunnel(j)&&!inBridge(j))for(const k of [1,3])
    if(hash(j,k)<.7&&k-2!==seaSide(j))list.push([(k-2)*(roadW(j)+.7+hash(j,k+5)**1.5*5.5),.2*(.65+hash(j,k+9)*.6)]);
  for(const side of [-1,1]){
    if(j%20===0&&themeAt(j)===THEMES[4]&&!inTunnel(j)&&(!inBridge(j)||bridgeAt(j)===4))list.push([side*(bridgeAt(j)===4?.8:w+.22),.03]); // street lamps
    if(i%500===0)list.push([side*(w+.3),.05]); // checkpoint posts
    if(themeAt(i)===THEMES[5]&&i%150===75&&!inTunnel(i))list.push([side*1.5*w,.2]); // arch pillars
    if(inTunnel(i)&&!inTunnel(i-1))list.push([side*4,2.7]); // wall around a tunnel entrance
  }
  return list;
}
function crashCheck(z0){
  for(let i=Math.floor(z0/SL)+1;i<=Math.floor((pos+PZ)/SL);i++)for(const [x,half] of obstacles(i)){
    if(Math.abs(px-x)>=half+.23)continue;
    const dir=-Math.sign(x)||(px<0?-1:1); // then slide clear, toward the road
    pos=i*SL-PZ-120;speed=0;boost=0;skid=0;stun=.7;shake=.5;msg='CRASH!';msgT=.9;
    bounce=dir*(half+.3-dir*(px-x))*6;beep(70,.5,0,'sawtooth',.15);
    return;
  }
}
function jumpTo(level){ // start just after the tunnel that leads into this level
  pos=((level-2)*1500+830+EXTRA)*SL;nextCp=Math.ceil((pos+PZ)/CP)*CP;
  ramp.z+=pos;oil[0].z+=pos;turbo=makeTurbo(level);
  gates.forEach(q=>q.z=offBridge(q.z+pos,0));cars.forEach(k=>k.z=offBridge(k.z+pos,200));
}

/* input */
const MAP={ArrowLeft:'left',KeyA:'left',ArrowRight:'right',KeyD:'right',ArrowUp:'up',KeyW:'up',ArrowDown:'down',KeyS:'down'};
function start(){
  audio();
  if(state==='end'){confirmName();return}
  if(state==='pause'){state='play';return}
  if(state==='play'||(state==='over'&&msgT>0))return;
  reset();state='play';count=3;beep(440,.2);
}
addEventListener('keydown',e=>{
  if(state==='end'){endKey(e);return}
  if(MAP[e.code]){keys[MAP[e.code]]=true;e.preventDefault();if(!e.repeat)press(MAP[e.code])}
  if(e.code==='Enter'||e.code==='Space'){e.preventDefault();start()}
  if(e.code==='KeyP')state=state==='play'?'pause':state==='pause'?'play':state;
  if(e.code==='KeyM')muted=!muted;
});
addEventListener('keyup',e=>{if(MAP[e.code])keys[MAP[e.code]]=false});
document.getElementById('snd').addEventListener('click',()=>{muted=!muted});
document.querySelectorAll('button[data-k]').forEach(b=>{
  const set=v=>()=>{keys[b.dataset.k]=v;if(v){if(state==='play'||state==='pause')start();else press(b.dataset.k)}};
  b.addEventListener('pointerdown',set(true));
  ['pointerup','pointercancel','pointerleave'].forEach(n=>b.addEventListener(n,set(false)));
  b.addEventListener('contextmenu',e=>e.preventDefault());
});
cv.addEventListener('pointerdown',e=>{if(state==='end'&&entry&&e.pointerType==='mouse')return;start()}); /* a click for keyboard focus must not save the name */
function away(){for(const k in keys)keys[k]=false;if(state==='play')state='pause'}
addEventListener('blur',away);
document.addEventListener('visibilitychange',()=>{if(document.hidden)away()});

/* USB gamepad: stick or d-pad steers, A/RT gas, B/X/LT brake, Start pause, Y sound */
let stick=0;
const held={};
const turn=()=>(keys.right?1:0)-(keys.left?1:0)||stick;
function pollPad(){
  let p;
  try{p=[...navigator.getGamepads()].find(x=>x&&x.connected)}catch(e){}
  const b=n=>!!(p&&p.buttons[n]&&(p.buttons[n].pressed||p.buttons[n].value>.3));
  const ax=p&&p.axes[0]||0;
  stick=Math.abs(ax)>.18?ax:0;
  const now={left:b(14),right:b(15),up:b(0)||b(7),down:b(1)||b(2)||b(6),go:b(0),start:b(9),mute:b(3),pu:b(12),pd:b(13)};
  for(const k of ['left','right','up','down'])if(now[k]!==!!held[k])keys[k]=now[k];
  if(now.start&&!held.start){if(state==='play')state='pause';else start()}
  else if(now.go&&!held.go&&state!=='play')start();
  if(now.mute&&!held.mute)muted=!muted;
  for(const [n,k] of [['pu','up'],['pd','down'],['left','left'],['right','right']])if(now[n]&&!held[n])press(k);
  Object.assign(held,now);
}

/* logic */
function update(dt){
  msgT-=dt;wet-=dt;kick-=dt;endT+=dt;shake=Math.max(0,shake-dt);
  if(state!=='play')return;
  if(count>0){ // 3, 2, 1, go
    const was=Math.ceil(count);count-=dt;
    if(count<=0){msg='GO!';msgT=1;beep(880,.5)}else if(Math.ceil(count)<was)beep(440,.2);
    return;
  }
  const p=speed/MAX,c=curve(Math.floor((pos+PZ)/SL));
  steer+=(turn()-steer)*Math.min(1,dt*9);
  const t=(pos+PZ)/SL,slope=hill(t+1)-hill(t);
  speed+=((keys.down?-9000:keys.up?3500:-1500)-slope*25)*dt;
  if(Math.abs(px)>roadW(t)&&speed>3500&&!alt)speed-=8000*dt;
  if(boost>0){boost-=dt;speed+=9000*dt}else if(speed>MAX)speed=Math.max(MAX,speed-6000*dt);
  speed=Math.max(0,Math.min(MAX*1.45,speed));
  // without steering the car keeps going straight, so it drifts to the outside of bends by the same amount at any speed
  px+=turn()*2.6*Math.min(1,p*2)*(skid>0?.35:1)*dt-c*Math.min(1,p)*.5*dt;
  if(skid>0){skid-=dt;px+=slip*(.6+Math.sin(skid*9))*dt;speed=Math.max(0,speed-1500*dt)}
  px=Math.max(-2.1,Math.min(2.1,px));
  px+=bounce*dt;bounce*=Math.max(0,1-6*dt);
  if((inTunnel(Math.floor((pos+PZ)/SL))||inTunnel(Math.floor(pos/SL)))&&Math.abs(px)>1.07){ // the car rebounds off tunnel walls
    const side=Math.sign(px);px=side*1.07;
    if(side*bounce>=0){bounce=-side*2.4;speed*=.85;shake=.3;beep(110,.2,0,'sawtooth',.1)}
  }
  const seg=Math.floor(t);
  const next=bridgeAt(seg+80);
  if(!bridgeAt(seg)&&next){
    boost=0;
    if(seg<5180+EXTRA){msg=next===2?'KEEP LEFT OR RIGHT':'KEEP TO THE MIDDLE';msgT=.3} // no hint from level 5 on
  }
  if(onPad(seg)&&Math.abs(px)<=roadW(seg)&&!alt&&fall<=0){
    if(boost<=0){beep(523,.1,0,'sawtooth');beep(1046,.2,.06,'sawtooth')}
    boost=Math.max(boost,1.5);
  }
  if(fall>0){ // sinking, then back on the closest bridge
    fall-=dt;speed=0;
    if(fall<=0){px=bridgeAt(seg)===4?(px<0?-.33:.33):bridgeAt(seg)%2===1?0:px<0?-.66:.66;speed=2500;steer=0;msg=seaSide(seg)?'BACK ON THE ROAD':'BACK ON THE BRIDGE';msgT=.9}
  }else if(!alt&&(bridgeAt(seg)===2?Math.abs(px)<.3||Math.abs(px)>1.07:bridgeAt(seg)%2===1&&Math.abs(px)>.4||bridgeAt(seg)===4&&Math.abs(px)>.72||px*seaSide(seg)>roadW(seg)+.2)){
    fall=1.1;speed=0;skid=0;boost=0;shake=.4;msg='SPLASH!';msgT=1;if(ac&&!muted)noise(ac.currentTime,.9,.3,600);
  }
  if(stun>0){stun-=dt;speed=0}
  const z0=pos+PZ;
  pos+=speed*dt;sky+=c*p*dt*30;score+=speed*dt/100;
  if(!alt&&fall<=0)crashCheck(z0);
  clock+=dt;skaterCheck(z0);
  if(pos+PZ>=FINISH*SL){finish();return}
  if(alt>0||vz>0){
    alt+=vz*dt;vz-=3000*dt;
    if(alt<=0){alt=0;vz=0;shake=.25;score+=100;msg='JUMP +100';msgT=1.2;beep(90,.2,0,'triangle',.2)}
  }
  const rd=ramp.z-pos;
  if(rd<=PZ&&!ramp.used){
    ramp.used=true;
    if(!alt&&speed>3000&&Math.abs(ramp.x-px)<.45){vz=1800*Math.min(1,speed/MAX)+300;beep(300,.2);beep(600,.3,.1)}
  }
  if(rd<(ramp.water?(ramp.double?-5100:-2300):300)){
    const wetNext=!ramp.water;
    ramp={z:Math.round((pos+rnd(46000,60000))/SL)*SL,x:lane(),water:wetNext,double:wetNext&&Math.random()<.2};
  }
  while([0,14,27,60,100].some(o=>inTunnel(ramp.z/SL+(o<28?o:0))||inBridge(ramp.z/SL+o)))ramp.z+=40*SL;
  const rel=pos+PZ-ramp.z;
  if(streamRow(rel)>=0&&!alt){
    const nth=rel<4000?1:2;wet=.3;
    if(ramp.splash!==nth){ramp.splash=nth;speed*=.35;shake=.4;msg='SPLASH!';msgT=1;if(ac&&!muted)noise(ac.currentTime,.6,.25,900)}
    if(speed>3000)speed-=9000*dt;
  }
  const level=Math.floor((pos/SL-EXTRA+820)/1500)+1;
  if(turbo.level<level)turbo=makeTurbo(level);
  if(!turbo.done&&turbo.z-pos<=PZ){
    if(Math.abs(turbo.x-px)<.38){turbo.done=true;boost=4;msg='TURBO!';msgT=1.2;[440,660,880,1320].forEach((f,i)=>beep(f,.15,i*.06,'sawtooth'))}
    else if(turbo.z-pos<300)turbo.done=true;
  }
  if(!ball.done&&ball.z-pos<=PZ){
    ball.done=true; // a missed ball does not come back
    if(Math.abs(ball.x-px)<.38&&alt<250){
      const pts=ball.level*1000;score+=pts;ballHits++;msg='GOAL! +'+pts;msgT=1.4;kick=1.8;kickSide=ball.x>px?1:-1;
      [660,880,1320].forEach((f,i)=>beep(f,.15,i*.07));
      ball=makeBall(ball.level+1);
    }
  }
  for(const q of gates){
    const d=q.z-pos;
    if(d<=PZ&&!q.done){
      q.done=true;
      if(Math.abs(q.x-px)<.3&&alt<300){
        const pts=GATES[q.k][0];score+=pts;msg='+'+pts;msgT=.8;beep(880+q.k*220,.1);beep(1320+q.k*330,.18,.08);
      }
    }
    if(d<300)Object.assign(q,newGate(Math.max(pos+46000,...gates.map(t=>t.z+rnd(35000,55000))))); // beyond the other gate
  }
  for(const o of oil){
    const d=o.z-pos;
    if(Math.abs(d-PZ)<220&&Math.abs(o.x-px)<.42&&!alt&&skid<=0&&!inBridge(o.z/SL)){
      skid=1.3;slip=px>0?-1:1;msg='OIL!';msgT=.9;beep(900,.6,0,'sawtooth',.05);
    }
    if(d<300){o.z=pos+rnd(50000,80000);o.x=lane()}
  }
  for(const k of cars){
    k.z+=k.v*dt;
    const d=k.z-pos;
    if(Math.abs(d-PZ)<220&&Math.abs(carX(k)-px)<.42&&speed>k.v&&alt<250&&!inBridge(k.z/SL)){
      speed=k.v*.4;k.z=pos+PZ+500;shake=.5;px+=px>carX(k)?.2:-.2;
      msg='CRASH!';msgT=.8;beep(70,.5,0,'sawtooth');
    }
    if(d<300){passed++;score+=500;beep(660,.05);Object.assign(k,newCar(pos+rnd(46000,58000)))}
    else if(d>70000)Object.assign(k,newCar(pos+rnd(46000,58000)));
  }
  if(pos+PZ>=nextCp){
    nextCp+=CP;cps++;const add=cps<=8?10:cps<=16?9:8; /* tighter as the race goes on */time+=add;
    msg='CHECKPOINT +'+add;msgT=2;[523,659,784].forEach((f,i)=>beep(f,.15,i*.1));
  }
  time-=dt;
  if(time<=0){
    time=0;state='over';msgT=1;score=Math.floor(score);
    if(score>best&&startLevel===1){best=score;try{localStorage.setItem('dusk86',best)}catch(e){}}
    [392,330,262].forEach((f,i)=>beep(f,.3,i*.25));
  }
}

/* drawing */
const rect=(x,y,w,h,c)=>{g.fillStyle=c;g.fillRect(x,y,w,h)};
function poly(c,...p){g.fillStyle=c;g.beginPath();g.moveTo(p[0],p[1]);for(let i=2;i<p.length;i+=2)g.lineTo(p[i],p[i+1]);g.fill()}
function text(t,x,y,size=8,c='#ffe9c7',al='center'){
  g.font=size+'px "Press Start 2P",monospace';g.textAlign=al;
  g.strokeStyle='#160b2e';g.lineWidth=size/4;g.lineJoin='round';g.strokeText(t,x,y);g.fillStyle=c;g.fillText(t,x,y);
}
/* one landscape per stretch of road, changing at each tunnel: sunset, desert, snow, neon city */
const THEMES=[
  {sky:['#160b2e','#6a1b6e','#ff7a59'],sun:['#fff27a','#ff2d95'],far:['#4a1a6e','#e45bf0'],near:['#1d0b3d','#2de2e6'],ground:['#241047','#2d1459'],grid:'#7c3aed',fog:'170,60,140',trees:[0,0,3],hills:[25,22,40,10,55,28]},
  {sky:['#2b1a5e','#d9466f','#ffc15e'],sun:['#fff6c2','#ff7a3d'],far:['#a8485a','#ffb37a'],near:['#6e2a3c','#ff8c5a'],ground:['#a95a36','#b5643c'],grid:'#d98a55',fog:'235,130,100',trees:[2,2,16,16,4],hills:[10,4,16,24,40,24,46,8,60,8,64,16,72,16]},
  {sky:['#050a24','#173a72','#4fb6c9'],sun:['#ffffff','#a9d8ff'],far:['#3b5a8c','#e8f6ff'],near:['#1d3157','#bfe9ff'],ground:['#bccbe3','#cfdcef'],grid:'#8fa6d0',fog:'110,170,200',trees:[5,5,1],hills:[20,30,32,18,52,40,66,14],moon:true},
  {sky:['#02010a','#160b3a','#5b1a78'],sun:['#ffc4ee','#b04cf0'],far:['#241a52','#8a5cf0'],near:['#0b0720','#ff3d8b'],ground:['#0e0a20','#14102a'],grid:'#1f9fb0',fog:'90,30,130',trees:[0],hills:[0,14,12,14,12,30,22,30,22,8,34,8,34,40,46,40,46,20,60,20,60,26,72,26],moon:true,windows:true},
  // misty autumn forest
  {sky:['#4a4a66','#a3939a','#ecd2ae'],sun:['#fff6dc','#f0bd80'],far:['#8f838c','#b9abab'],near:['#6c5450','#b08a6c'],ground:['#6b4524','#7b522a'],grid:'#8d6232',fog:'208,192,182',trees:[6,7,8],hills:[8,14,16,9,25,19,33,12,42,22,52,13,62,20,72,10],plain:true,mist:true},
  // bright future city with golden art nouveau arches and checkered boost zones
  {sky:['#c9bcc8','#eee0d0','#fdf1d8'],sun:['#fffdf2','#ffe3a8'],far:['#d9d0d2','#f1ebe6'],near:['#bfb2ab','#fbf6ee'],ground:['#cbb794','#d8c6a6'],grid:'#a9844c',fog:'246,234,214',trees:[10,10,9],hills:[0,1,35,4,70,1],plain:true,deco:true,road:['#6c6370','#736a77'],curb:['#fff6e0','#b98f4e'],edge:'#f0d193'},
  // Central American jungle with temples
  {sky:['#1593cc','#79dcc0','#fff0a0'],sun:['#fff9c4','#ff9f1c'],far:['#3f9c7a','#a8e6b0'],near:['#1c6438','#7ed957'],ground:['#2b7429','#358530'],grid:'#55b23a',fog:'150,220,180',trees:[11,12,13,0],hills:[6,14,14,10,22,20,32,13,42,23,52,12,62,18,72,9],plain:true,temple:true,road:['#86654e','#916f57'],curb:['#ffd23f','#e8452c'],edge:'#35e0c8'},
  // beach
  {sky:['#3b4fb8','#ff8e7a','#ffd27a'],sun:['#fff3b0','#ff6b35'],far:['#4f9fc0','#bfe9f0'],near:['#2c877e','#8fe0c8'],ground:['#e6c67f','#efd393'],grid:'#d9b56a',fog:'255,234,192',trees:[0,0,14,15],hills:[10,1,22,7,32,10,44,3,55,1,62,4,72,1],plain:true,beach:true,road:['#75707b','#7f7a85'],curb:['#ffffff','#ff6b4a'],edge:'#35e0c8'}
];
function seaSide(i){ // beach level: stretches where one side is all sea (-1 left, 1 right)
  const m=Math.floor(i-EXTRA)%12000;
  return m>=9950&&m<10200?-1:m>=10350&&m<10600?1:m>=10750&&m<11000?-1:0;
}
function sea(a,b,i,s,extra){
  if(a.y<=b.y)return;
  const t=performance.now()/1000,edge=s>0?330:-10,wave=Math.sin(t*2+i*.35)*.08;
  const X=(p,k)=>{const x=p.x+p.w*s*(k+extra);return s>0?Math.min(edge,x):Math.max(edge,x)};
  const fill=(c,k)=>poly(c,X(a,k),a.y+.6,edge,a.y+.6,edge,b.y,X(b,k),b.y);
  fill('#c7a466',1.22);fill('#f4fdff',1.42+wave);fill((i/5|0)%2?'#19b6c9':'#20c2d2',1.55+wave);
  fill((i/5|0)%2?'#0b86b8':'#0d93c2',2.7);fill('#086a9e',5.5);
  if(i%4===0){const k=1.9+(hash(i,50)*6+t*.25)%6;rect(Math.min(X(a,k),X(a,k+.5)),b.y,Math.abs(X(a,k+.5)-X(a,k)),Math.min(.8,a.y-b.y),'#e8fdff')}
}
function boat(q){
  const {x,y,s:u}=q;
  poly('#ffffff',x,y-1150*u,x,y-190*u,x+520*u,y-190*u);
  poly('#ff5a5f',x-50*u,y-920*u,x-50*u,y-190*u,x-430*u,y-190*u);
  poly('#6b3f2a',x-520*u,y-170*u,x+620*u,y-170*u,x+400*u,y,x-340*u,y);
}
function parasol(c){
  line(c,'#f0e8d8',50,0,0,60,-900);
  for(let k=0;k<6;k++){
    const x=-540+k*200;c.fillStyle=k%2?'#ffffff':'#ff5a5f';
    c.beginPath();c.moveTo(60,-1260);c.quadraticCurveTo(x+40,-1190,x,-880);c.lineTo(x+200,-880);c.fill();
  }
  c.fillStyle='#35c6d8';c.fillRect(-520,-60,430,55);
}
function surf(c){
  for(const [x,col,h] of [[-270,'#ffd23f',1200],[40,'#ff5a9e',1420],[340,'#1fc9d6',1100]]){dot(c,col,x,-h/2,125,h/2);line(c,'#ffffff',38,x,-h*.88,x,-h*.12)}
}
function onPad(i){ // boost zone: about 100 m long, across the whole road
  return themeAt(i)===THEMES[5]&&!inTunnel(i)&&i-EXTRA>6900&&(i-EXTRA)%600>=220&&(i-EXTRA)%600<295; // none right after the entry tunnel
}
let bg;
let viewEdge=Infinity; // while drawing: last segment before the next tunnel, so the next level stays hidden
const themeAt=i=>THEMES[Math.min(7,Math.floor((Math.min(i,viewEdge)-EXTRA+820)/1500))];
function backdrop(){
  bg=THEMES[Math.min(7,Math.floor((pos/SL-EXTRA+810)/1500))]; // switches just inside the tunnel
  const gr=g.createLinearGradient(0,0,0,100);
  bg.sky.forEach((c,j)=>gr.addColorStop([0,.6,1][j],c));
  rect(-5,-5,330,108,gr);
  for(let i=0;i<30;i++)rect(((i*97-sky*.15)%320+320)%320,(i*37)%45,1,1,'#ffe9c7');
  g.save();g.translate(-80*Math.sin(sky/150),0); // the sun follows the bends
  const glow=g.createRadialGradient(160,80,20,160,80,100);
  glow.addColorStop(0,bg.sun[1]+'99');glow.addColorStop(1,bg.sun[1]+'00');rect(60,0,200,100,glow);
  const sun=g.createLinearGradient(0,44,0,92);sun.addColorStop(0,bg.sun[0]);sun.addColorStop(1,bg.sun[1]);
  g.save();g.fillStyle=sun;g.beginPath();g.arc(160,92,48,Math.PI,0);g.fill();g.clip();
  if(bg.moon)for(const [x,y,r] of [[143,70,7],[177,82,5],[166,56,4]])oval(x,y,r,r,'#0000002a');
  else if(!bg.plain)for(let i=0;i<6;i++)rect(110,60+i*6,100,1+i*.5,'#b83a78');
  g.restore();g.restore();
  clouds();
  const kind=RIDGES[THEMES.indexOf(bg)];
  if(kind)ridges(kind);
  else for(const [k,col,line,hk] of [[.4,...bg.far,1],[1,...bg.near,.55]]){
    const off=((sky*k%80)+80)%80;
    for(let x=-80-off;x<400;x+=80){
      const p=[x,100];
      for(let j=0;j<bg.hills.length;j+=2)p.push(x+bg.hills[j],100-bg.hills[j+1]*hk);
      p.push(x+80,100);
      poly(col,...p);g.strokeStyle=line;g.lineWidth=.7;g.beginPath();g.moveTo(x,100);
      for(let i=2;i<p.length;i+=2)g.lineTo(p[i],p[i+1]);g.stroke();
      if(bg.windows)for(let j=0;j<8;j++)rect(x+36+(j%2)*6,100-(8+(j>>1)*8)*hk,1.6,1.6,'#ffd23f');
    }
  }
}
/* pre-drawn sprites, with smaller copies so that distant ones stay clean */
function oval(x,y,rx,ry,c){g.fillStyle=c;g.beginPath();g.ellipse(x,y,rx,ry,0,0,7);g.fill()}
const dot=(c,col,x,y,rx,ry=rx)=>{c.fillStyle=col;c.beginPath();c.ellipse(x,y,rx,ry,0,0,7);c.fill()};
const line=(c,col,w,...p)=>{c.strokeStyle=col;c.lineWidth=w;c.beginPath();c.moveTo(p[0],p[1]);p.length>4?c.quadraticCurveTo(p[2],p[3],p[4],p[5]):c.lineTo(p[2],p[3]);c.stroke()};
let seed=86;
const rand=()=>(seed=seed*16807%2147483647)/2147483647;
// pre-drawn images live in memory that the browser may wipe: keep the means to repaint them
const PAINTERS=[],SAFE={willReadFrequently:true};
const repaint=()=>PAINTERS.forEach(f=>f());
document.addEventListener('visibilitychange',()=>{if(!document.hidden)repaint()});
cv.addEventListener('contextrestored',repaint);
function sprite(w,h,ox,oy,k,paint){
  const m=[0,1,2,3,4].map(i=>{const q=document.createElement('canvas');q.width=Math.round(w*k)>>i;q.height=Math.round(h*k)>>i;return q});
  const build=()=>m.forEach((q,i)=>{
    const c=q.getContext('2d',SAFE);c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,q.width,q.height);
    if(i)c.drawImage(m[i-1],0,0,q.width,q.height);
    else{c.scale(k,k);c.translate(ox,oy);c.lineCap=c.lineJoin='round';paint(c)}
  });
  build();PAINTERS.push(build);
  return {m,w,h,ox,oy};
}
function stamp(p,x,y,s){
  const w=p.w*s,left=x-p.ox*s;
  if(left>W||left+w<0)return;
  let i=0;while(i<4&&p.m[i+1].width>=w*S)i++;
  g.drawImage(p.m[i],left,y-p.oy*s,w,p.h*s);
}
const carArt={};
function car(x,y,w,col){ // w = half width, y = road contact
  carArt[col]=carArt[col]||sprite(260,200,130,185,2,c=>paintCar(c,col));
  stamp(carArt[col],x,y,w/100);
}
function paintCar(c,col){
  const box=(f,x,y,w,h,r=4)=>{c.fillStyle=f;c.beginPath();c.roundRect?c.roundRect(x,y,w,h,r):c.rect(x,y,w,h);c.fill()};
  dot(c,'#0009',0,0,122,11);
  for(const x of [-103,61]){box('#0b0710',x,-36,42,38,9);for(let i=6;i<40;i+=8)box('#3d3550',x+i,-12,3,13,1)}
  box(col,-66,-97,132,58,26);
  box('#101a33',-54,-91,108,31,14);
  dot(c,'#060a17',-22,-68,11,12);
  for(const x of [-85,67]){box(col,x,-73,18,12,4);box('#9fe8ff',x+3,-70,12,5,2)}
  box(col,-100,-62,200,48,17);
  box('#170a18',-82,-65,164,6,3);
  box('#170a18',-90,-52,180,21,5);
  for(const x of [-86,40]){
    box('#ff2a55',x,-49,46,15,3);box('#ffb02e',x<0?x:x+33,-49,13,15,3);
    for(let i=9;i<46;i+=9)box('#0007',x+i,-49,1.5,15,0);
  }
  box('#ffe9c7',-21,-38,42,16,2);
  c.fillStyle='#241047';c.font='bold 10px sans-serif';c.textAlign='center';c.fillText('DR·86',0,-26);
  box('#1a1422',-92,-22,184,10,4);
  for(let x=-30;x<=30;x+=15)box('#4a4258',x-1,-21,2,9,1);
  for(const x of [-70,54]){box('#cfd3e0',x,-15,16,8,4);dot(c,'#222',x+8,-11,5,2.5)}
}
function palm(c){
  line(c,'#3a1c4a',120,0,0,-90,-650,40,-1200);
  line(c,'#8a4a78',40,28,0,-60,-650,58,-1200);
  for(let t=.06;t<1;t+=.07){const x=-180*(1-t)*t+40*t*t,y=-1300*(1-t)*t-1200*t*t;line(c,'#24102f',15,x-52,y,x+52,y-14)}
  for(const [a,b] of [[-560,200],[560,220],[-520,-130],[540,-120],[-240,-330],[280,-320],[-400,420],[420,430]]){
    const col=b<0?'#2fd3ad':'#14937f',mx=40+a*.5,my=b-1620,ex=40+a,ey=b-1200;
    for(let t=.1;t<1;t+=.07){
      const u=1-t,x=u*u*40+2*u*t*mx+t*t*ex,y=-1200*u*u+2*u*t*my+t*t*ey,l=170*(1-t*.5),d=Math.sign(a);
      line(c,col,24,x,y,x+d*l*.5,y+l);line(c,col,16,x,y,x+d*l*.9,y+l*.2);
    }
    line(c,'#0b5c50',18,40,-1200,mx,my,ex,ey);
  }
  for(const x of [-20,70,30])dot(c,'#a8632f',x,x===30?-1130:-1190,55);
}
function pine(c){
  line(c,'#4a2350',110,0,-20,0,-400);
  for(let k=0;k<6;k++){
    const y=-220-k*230,w=560-k*75;
    for(const [d,col] of [[-1,'#0d4038'],[1,'#1c7a5c']]){
      c.fillStyle=col;c.beginPath();c.moveTo(0,y-380);
      for(let j=1;j<=7;j++)c.lineTo(d*w*j/7,y-380+380*j/7+(j%2?-45:20));
      c.lineTo(0,y-40);c.fill();
    }
    line(c,'#5fe0b0',9,w*.12,y-280,w*.65,y-80);line(c,'#2a9a74',9,-w*.15,y-240,-w*.55,y-90);
  }
}
function cactus(c){
  const parts=[[0,0,0,-1350,200],[0,-560,-360,-560,130],[-360,-560,-360,-950,130],[0,-760,350,-760,130],[350,-760,350,-1180,130]];
  for(const [col,k,dx] of [['#1d6b43',1,0],['#3fbf74',.65,18],['#8df0ac',.08,45]])
    for(const [x1,y1,x2,y2,w] of parts)line(c,col,w*k,x1+dx,y1,x2+dx,y2);
  for(let y=-80;y>-1350;y-=70){dot(c,'#eafff0',-70,y,8);dot(c,'#eafff0',25,y-35,8)}
  for(const [x,y] of [[0,-1450],[-360,-1025],[350,-1255]]){dot(c,'#ff4fa3',x,y,60,42);dot(c,'#ffe06a',x,y-12,20)}
}
function blossom(c){
  line(c,'#4a2350',140,0,0,30,-400,0,-800);
  line(c,'#4a2350',70,0,-500,-150,-700,-330,-950);
  line(c,'#4a2350',70,10,-600,180,-750,320,-1000);
  for(const [col,dy,n,r] of [['#8e2466',60,90,110],['#d4468f',0,110,80],['#ff86bd',-60,90,50],['#ffd1e6',-90,80,18]])
    for(let i=0;i<n;i++){const an=rand()*7,d=Math.sqrt(rand());dot(c,col,Math.cos(an)*d*540,-1150+dy+Math.sin(an)*d*420,r*(.6+rand()*.6))}
}
function snowPine(c){
  pine(c);
  for(let k=0;k<6;k++){const y=-220-k*230,w=560-k*75;line(c,'#f4fbff',48,-w*.75,y-60,0,y-330,w*.75,y-60)}
  dot(c,'#f4fbff',0,-1700,50,70);
}
function rock(c){
  const shape=(col,p)=>{c.fillStyle=col;c.beginPath();c.moveTo(p[0],p[1]);for(let i=2;i<p.length;i+=2)c.lineTo(p[i],p[i+1]);c.fill()};
  shape('#7a3326',[-560,0,-430,-480,-180,-640,60,-380,250,-860,450,-600,580,0]);
  shape('#c56b45',[-430,-480,-180,-640,-230,-250,-400,0,-560,0]);
  shape('#d98355',[60,-380,250,-860,240,-330,150,0,20,0]);
}
function lamp(c){
  line(c,'#4a3f80',60,0,0,0,-1350);line(c,'#4a3f80',45,0,-1350,0,-1650,300,-1540);
  dot(c,'#2de2e655',310,-1520,200,140);dot(c,'#eaffff',310,-1520,95,50);
  line(c,'#ff3d8b',22,0,-200,0,-1100);
}
const leafy=cols=>c=>{ // autumn broadleaf
  line(c,'#3d2418',130,0,0,20,-500,0,-850);line(c,'#3d2418',60,0,-500,-150,-700,-320,-950);line(c,'#3d2418',60,10,-620,180,-760,310,-1000);
  for(const [col,dy,n,r] of [[cols[0],60,80,115],[cols[1],0,110,85],[cols[2],-80,90,45]])
    for(let i=0;i<n;i++){const an=rand()*7,d=Math.sqrt(rand());dot(c,col,Math.cos(an)*d*500,-1140+dy+Math.sin(an)*d*430,r*(.6+rand()*.6))}
};
function birch(c){
  line(c,'#e8e0d4',90,0,0,-20,-700,10,-1400);
  for(let y=-80;y>-900;y-=110)line(c,'#3a302c',20,-35,y,10,y-12);
  for(let i=0;i<230;i++){const an=rand()*7,d=Math.sqrt(rand());dot(c,['#c98a12','#f0b323','#ffd95a'][i%3],Math.cos(an)*d*350,-1180+Math.sin(an)*d*500,30+rand()*35)}
}
function pylon(c){ // silver spire tower
  const p='#d9d4d8';
  c.fillStyle=p;c.beginPath();c.moveTo(-430,0);c.quadraticCurveTo(-90,-250,-110,-900);c.quadraticCurveTo(-110,-1300,0,-1420);c.quadraticCurveTo(170,-1250,130,-800);c.quadraticCurveTo(110,-250,310,0);c.fill();
  for(let y=-180;y>-1200;y-=90)line(c,'#8f9ab0',15,-80,y,90,y);
  line(c,'#b9975f',26,0,-1400,0,-1720);
}
function flower(c,x,y,r){
  for(let j=0;j<5;j++){const n=j*1.257-1.57;dot(c,'#a9793f',x+Math.cos(n)*r*.7,y+Math.sin(n)*r*.7,r*.52)}
  dot(c,'#f0d597',x,y,r*.34);
}
function holo(c){ // art nouveau golden stem with flowers
  line(c,'#8a6535',75,0,0,-130,-500,0,-900);line(c,'#8a6535',60,0,-900,130,-1200,0,-1450);
  line(c,'#c29a5b',40,0,-500,-400,-700,-260,-1000);line(c,'#c29a5b',40,0,-700,380,-850,250,-1180);
  line(c,'#c29a5b',30,-260,-1000,-120,-1130,-90,-930);line(c,'#c29a5b',30,250,-1180,100,-1300,90,-1100);
  flower(c,-270,-1030,110);flower(c,260,-1210,120);flower(c,0,-1530,160);
}
const TREES=[palm,pine,cactus,blossom,rock,snowPine,leafy(['#8c2a14','#c8461c','#f08030']),leafy(['#a8560e','#e08a18','#ffc040']),birch,pylon,holo,leafy(['#1f7a34','#e8308a','#ffd23f']),leafy(['#136b4a','#ff6a1a','#fff07a']),statue,parasol,surf,barrelCactus].map(p=>{const a=sprite(1400,1800,700,1740,.3,p);return(x,y,s)=>stamp(a,x,y,s)});
const LAMPS=[1,-1].map(m=>sprite(1400,1800,700,1740,.3,c=>{c.scale(m,1);lamp(c)})); // left and right side
const HALO=document.createElement('canvas');HALO.width=HALO.height=128;
function paintHalo(){
  const c=HALO.getContext('2d',SAFE),r=c.createRadialGradient(64,64,0,64,64,64);
  r.addColorStop(0,'#eaffffee');r.addColorStop(.2,'#6ff2ff77');r.addColorStop(1,'#2de2e600');
  c.clearRect(0,0,128,128);c.fillStyle=r;c.fillRect(0,0,128,128);
}
paintHalo();PAINTERS.push(paintHalo);
function skyline(c){ // panorama tile: silver towers, stone blocks, domes and an arched bridge
  const shape=(fill,d)=>{c.fillStyle=fill;c.fill(new Path2D(d))};
  for(const [x,h] of [[8,42],[34,56],[100,50],[122,32],[192,46],[228,38]])shape('#d9ced2','M'+(x-6)+' 0L'+(x-2)+' '+(-h*.75)+'L'+x+' '+(-h)+'L'+(x+2)+' '+(-h*.75)+'L'+(x+6)+' 0Z');
  for(const [x,w,h] of [[0,17,23],[23,13,30],[84,14,34],[171,11,46],[206,19,21]]){
    c.fillStyle='#cdb69c';c.fillRect(x,-h,w,h);c.fillStyle='#96826f';for(let y=-h+3;y<0;y+=4)c.fillRect(x+2,y,w-4,1.1);
  }
  for(const [x,w,top,d] of [[40,36,-84,'M38 0C58 -14 62 -40 62 -66Q62 -80 70 -86C78 -70 74 -20 80 0Z'],[126,40,-80,'M122 0C146 -10 146 -34 146 -74Q154 -84 163 -74L163 0Z'],[196,22,-58,'M192 0C206 -12 204 -40 208 -62L216 -54C214 -30 214 -10 218 0Z']]){
    const p='#dcd6da';
    shape(p,d);c.save();c.clip(new Path2D(d));c.fillStyle='#6f7d9a55';for(let y=-3;y>top;y-=3)c.fillRect(x-4,y,w+8,.7);c.restore();
    const tip=x===40?[69,-85]:x===126?[154,-79]:[210,-60];line(c,'#9d9298',.8,tip[0],tip[1],tip[0],tip[1]-18);
  }
  for(const [x,r] of [[62,11],[110,8],[180,9]]){dot(c,'#f3eee8',x,0,r,r*.8);line(c,'#9aa6bb',.6,x-r,-2,x,-r,x+r,-2)}
  line(c,'#e6ded6',3,88,-8,107,-30,128,-8);line(c,'#e6ded6',2.5,82,-17,108,-21,134,-17);
}
function paintArch(c){ // golden frame over the road, with flowers and a heart
  const gold='#c29a5b';
  for(const s of [-1,1]){
    line(c,gold,120,s*1350,0,s*1130,-700,s*1350,-1350);line(c,gold,85,s*1680,0,s*1880,-800,s*1420,-1500);
    line(c,gold,60,s*1350,-450,s*1780,-800,s*1640,-1300);line(c,gold,60,s*1300,-900,s*1800,-1600,s*1700,-2650);
    line(c,gold,130,s*1350,-1350,s*1300,-2300,0,-2300);line(c,gold,80,s*1420,-1500,s*1750,-2750,0,-2700);
    for(const [x,y,r] of [[1220,-2130,190],[560,-2490,150]]){c.strokeStyle=gold;c.lineWidth=55;c.beginPath();c.arc(s*x,y,r,0,7);c.stroke()}
    flower(c,s*1500,-2420,220);flower(c,s*900,-2450,150);flower(c,s*1520,-300,140);
  }
  const heart=new Path2D('M0 -2310C-460 -2560 -300 -2900 0 -2660C300 -2900 460 -2560 0 -2310Z');
  c.fillStyle='#fff1c8';c.fill(heart);c.strokeStyle=gold;c.lineWidth=70;c.stroke(heart);
}
const SKY=sprite(240,110,0,105,5,skyline),ARCH=sprite(3800,2950,1900,2900,.2,paintArch),TEMPLES=sprite(240,80,0,75,5,paintTemples),VOLCANOES=sprite(240,80,0,75,5,paintVolcanoes);
function statue(c){ // carved stone idol with a feathered headdress
  const box=(col,x,y,w,h)=>{c.fillStyle=col;c.fillRect(x,y,w,h)};
  for(let k=-3;k<=3;k++)line(c,['#e8452c','#ffd23f','#1fb5b0'][(k+3)%3],95,k*70,-1100,k*165,-1520+Math.abs(k)*65);
  box('#6a7564',-360,-160,720,160);box('#8f9a86',-270,-980,540,830);box('#a9b49e',-270,-980,130,830);
  box('#76816e',-350,-1150,700,190);box('#e8452c',-350,-1080,700,45);
  for(const s of [-1,1]){box('#2f372b',s*125-60,-850,120,70);box('#ffd23f',s*125-20,-835,40,40);dot(c,'#35b8a0',s*320,-700,75)}
  box('#6a7564',-50,-850,100,230);box('#2f372b',-160,-540,320,110);
  for(let x=-130;x<120;x+=70)box('#dfe6d2',x,-540,45,40);
  for(let k=0;k<30;k++)dot(c,'#4f8f3a',(rand()-.5)*640,-rand()*260,20+rand()*25);
}
function paintTemples(c){ // stepped pyramids above the canopy
  const box=(col,x,y,w,h)=>{c.fillStyle=col;c.fillRect(x,y,w,h)};
  for(const [x,w,n,h] of [[62,86,6,44],[172,62,5,32]]){
    for(let k=0;k<n;k++){const bw=w*(1-k/(n+1.5)),y=-h*(k+1)/n;box(k%2?'#bd9d6b':'#a5855a',x-bw/2,y,bw,h/n+.3);box('#ebd09a',x-bw/2,y,bw,.9)}
    box('#8a6f48',x-w*.07,-h,w*.14,h);
    for(let y=-h;y<0;y+=2.5)box('#e3c791',x-w*.07,y,w*.14,.6);
    box('#c2553a',x-w*.13,-h-10,w*.26,10);box('#3a2418',x-w*.04,-h-7,w*.08,7);box('#1fb5b0',x-w*.17,-h-13,w*.34,3);
  }
  for(let x=4;x<240;x+=7)dot(c,['#1c6438','#2c8c36','#156044'][x%3],x,-2,7,5+rand()*5);
}
function paintVolcanoes(c){ // green volcanic peaks with craters and lava
  const peak=(x,w,h,m)=>{
    const p='#2b6f55';
    c.fillStyle=p;c.beginPath();c.moveTo(x-w,0);c.quadraticCurveTo(x-w*.3,-h*.4,x-m,-h);c.quadraticCurveTo(x,-h+m*.7,x+m,-h);c.quadraticCurveTo(x+w*.3,-h*.4,x+w,0);c.fill();
    for(const s of [-.7,-.25,.3,.75])line(c,'#1d533f',.9,x+s*m,-h+4,x+s*w*.3,-h*.45,x+s*w*.75,-2);
  };
  peak(186,52,34,6);peak(70,80,52,10);
  dot(c,'#ff8a2acc',70,-49.5,8,2.5);
  line(c,'#ff5a1a',1.8,67,-48,66,-36,56,-27);line(c,'#ffc02e',.7,67,-48,66,-36,56,-27);
  line(c,'#ff5a1a',1.2,74,-48,76,-40,84,-33);
  for(let x=3;x<240;x+=8)dot(c,x%3?'#1f7a46':'#2f9a55',x,-6,6,4+rand()*4);
}
function city(){
  const off=(sky*.7%240+240)%240,t=performance.now()/1000;
  for(let x=-off;x<W;x+=240)stamp(SKY,x,101,1);
  for(let i=0;i<6;i++){ // planes and saucers
    const x=(i*83+t*(6+i*2))%380-30,y=14+(i*31)%48+Math.sin(t+i)*1.5;
    if(i%2){oval(x,y,8,1.7,'#9d939c');oval(x,y-1.4,3,1.5,'#fff')}
    else{poly('#9d939c',x-1,y,x-5,y+3.5,x+2,y);poly('#9d939c',x-6,y,x-8,y-4,x-4,y);oval(x,y,7,1.4,'#fbf7f2')}
  }
}
function flank(cx,t,s,k){ // side of the car, visible in turns; u: rear to front, v: bottom to top
  const e=cx+s*33,X=u=>e+s*25*k*u,Y=(u,v)=>(1-v)*(-5-13*k*u)+v*(-23-11*k*u);
  const quad=(c,u1,u2,v1,v2)=>poly(c,X(u1),Y(u1,v1),X(u2),Y(u2,v1),X(u2),Y(u2,v2),X(u1),Y(u1,v2));
  if(!alt)poly('#0006',e,1,X(1),Y(1,0)+6,X(1),Y(1,0),e,-5);
  const win=[[cx+s*22+t*5,-25],[t*9+s*15,-39],[t*9+s*(16+9*k),-39-k],[X(.82),Y(.82,1)]];
  poly('#c1102f',...win.flat());
  const mx=win.reduce((n,p)=>n+p[0],0)/4,my=win.reduce((n,p)=>n+p[1],0)/4;
  const glass=win.map(([x,y])=>[mx+(x-mx)*.72,my+(y-my)*.72]);
  poly('#14203f',...glass.flat());
  const paint='#b80f2c';
  quad(paint,0,1,0,1);
  quad('#24060e',0,1,0,.16); // side skirt
  for(const v of [.4,.52,.64])quad('#3d0410',.3,.57,v,v+.055); // air intake strakes
  quad('#3d0410',.62,.635,.16,.8); // door gap
  quad('#ffb02e',.92,1,.54,.72); // side marker
  for(const [u,r] of [[.17,8],[.82,6.6]]){
    const x=X(u),y=Y(u,.12),w=r*(.25+.45*k);
    oval(x,y-1,w+1.7,r+1.7,'#24060e');oval(x,y,w,r,'#0b0710');oval(x,y,w*.66,r*.66,'#c9cfe2');
    for(let j=0;j<5;j++){const n=pos/180+j*1.257;oval(x+Math.cos(n)*w*.36,y+Math.sin(n)*r*.36,w*.13,r*.13,'#39344a')}
    oval(x,y,w*.15,r*.15,'#ff2a55');
  }
}
function player(x,y,t){ // t = steering, -1..1
  const s=Math.sign(t),a=Math.abs(t),cx=-t*5;
  g.save();g.translate(x,y);g.rotate(t*.07);
  if(!alt)rect(-40,-3,80,6,'#0007');
  rect(cx-37,-13,14,15,'#0d0714');rect(cx+23,-13,14,15,'#0d0714');
  if(a>.08)flank(cx,t,s,Math.min(1,a));
  const paint='#d4142f';
  poly(paint,cx-34,-6,cx-34,-21,cx+34,-21,cx+34,-6);
  poly('#ff5a6e',cx-34,-21,cx-27+t*4,-27,cx+27+t*4,-27,cx+34,-21);
  poly('#c1102f',cx-24+t*5,-26,t*9-16,-39,t*9+16,-39,cx+24+t*5,-26);
  poly('#1b2a4a',cx-19+t*5,-28,t*9-13,-37,t*9+13,-37,cx+19+t*5,-28);
  oval(t*7-7,-31,3,3.5,'#080c18');
  for(let i=0;i<3;i++)rect(t*7-15-i*2,-35+i*3,30+i*4,1,'#c1102f');
  for(const e of [-29,23]){rect(cx+e+t*6,-31,6,4,'#c1102f');rect(cx+e+t*6+1,-30,4,1.5,'#9fe8ff')}
  for(const e of [-36,24])for(let j=0;j<3;j++)rect(cx+e,-5+j*2,12,.6,'#4a4258');
  rect(cx-36,-25,72,3,'#5c0a1c');
  rect(cx-31,-18,62,8,'#1a0610');
  const lamp=keys.down?'#ffd0d8':'#ff2a55';
  rect(cx-29,-17,18,6,lamp);rect(cx+11,-17,18,6,lamp);
  rect(cx-7,-11,14,5,'#ffe9c7');
  g.fillStyle='#241047';g.font='bold 3.6px sans-serif';g.textAlign='center';g.fillText('DUSK86',cx,-7.2);
  for(const e of [-29,11])for(let j=4;j<18;j+=4)rect(cx+e+j,-17,.7,6,'#0008');
  for(const e of [-24,21])rect(cx+e,-23,3,3,'#5c0a1c');
  for(let e=-10;e<=10;e+=5)rect(cx+e,-6,1,3,'#4a4258');
  for(const e of [-21,15]){
    rect(cx+e,-5,6,3,'#bbb');
    if(keys.up&&state==='play')poly('#ffb02e',cx+e,-3,cx+e+6,-3,cx+e+3,rnd(2,8));
  }
  if(a>.7&&speed>MAX*.45&&!alt)for(let i=0;i<5;i++){
    g.fillStyle='#ffe9ff55';g.beginPath();g.arc(cx-s*rnd(28,48),rnd(-4,4),rnd(2,6),0,7);g.fill();
  }
  g.restore();
}
function inTunnel(i){const m=(i-EXTRA)%1500;return i<FINISH&&m>=680&&m<820}
function hash(i,k){const v=Math.sin(i*12.9898+k*78.233)*43758.5453;return v-Math.floor(v)}
function label(t,x,y,size,col){ // text that scales smoothly, even when tiny
  if(size<.6)return;
  g.save();g.translate(x,y);g.scale(size/16,size/16);text(t,0,0,16,col);g.restore();
}
function streamRow(r){ // row 0..6 of a stream at distance r after the ramp, else -1
  if(!ramp.water)return -1;
  if(ramp.double&&r>=4000)r-=2800;
  return r>=1200&&r<2600?Math.floor((r-1200)/SL):-1;
}
function water(a,b,k){
  const h=a.y-b.y+1,t=performance.now()/1000;
  rect(-5,b.y,330,h,['#0b4f8f','#1169b0','#1a86cc','#2ba3e0','#1a86cc','#1169b0','#0b4f8f'][k]);
  g.strokeStyle='#bff0ffaa';g.lineWidth=Math.min(.9,h*.14);g.beginPath();
  for(let x=-30;x<330;x+=26){
    const dx=x+((t*(k%2?17:-13)+k*11)%26+26)%26,y=b.y+h*.6+Math.sin(t*3+x+k)*h*.18;
    g.moveTo(dx,y);g.quadraticCurveTo(dx+6,y-h*.3,dx+12,y);
  }
  g.stroke();
  for(let j=0;j<4;j++)rect(160+Math.sin(t*2+j*2.4+k*1.7)*45,b.y+h*j/4,3+3*Math.abs(Math.sin(t*6+j+k)),Math.min(.8,h*.2),'#fffc');
  if(k===0||k===6){ // banks: foam and rocks
    const y=k?b.y:a.y;
    for(let x=-5;x<325;x+=7)oval(x,y+Math.sin(x+t*4)*h*.08,5,Math.max(.5,h*.14),'#e8fbffdd');
    const e=k?b:a;
    for(const m of [-3.1,-1.7,-1.35,1.4,2.2,3.4]){
      oval(e.x+e.w*m,y,e.w*.11,e.w*.055,'#4d4668');oval(e.x+e.w*(m-.02),y-e.w*.018,e.w*.065,e.w*.028,'#8d86ab');
    }
  }
}
// snow level: two bridges (left and right lanes) over icy water
function bridgeAt(i){const m=Math.floor(i-EXTRA)%12000;return m>=2600&&m<2730?2:m>=3150&&m<3280?1:m>=4120&&m<4220?1:m>=4350&&m<4470?2:m>=4720&&m<4820?1:m>=8700&&m<8880?3:m>=5600&&m<5750?4:0} // snow, autumn, then the jungle walkway // 2: side bridges, 1: middle bridge
function inBridge(i){return bridgeAt(i)>0}
function makeTurbo(level){ // one turbo pickup in each level
  return {level,done:false,x:lane(),z:offBridge(((level-1)*1500-820+EXTRA+Math.round(rnd(650,900)))*SL,0)};
}
function offBridge(z,span){ // move a new object past the bridges
  while(inBridge(z/SL)||inBridge(z/SL+span/2)||inBridge(z/SL+span))z+=100*SL;
  return z;
}
// road half-width: 1 = three lanes, 4/3 = four lanes, with gentle transitions
const isDesert=i=>themeAt(i)===THEMES[1]; // its two wide stretches have five lanes (half-width 5/3)
function roadW(i){
  const n=Math.floor((i-EXTRA)/1500),m=i-EXTRA-n*1500;
  for(const s of [150,1000])if(m>s&&m<s+300&&![0,100,200,300].some(o=>bridgeAt(n*1500+s+o+EXTRA)))return 1+Math.min(1,(m-s)/80,(s+300-m)/80)*(isDesert(i)?2:1)/3;
  return 1;
}
function carX(k){ // traffic shifts to the four or five-lane positions on wide stretches
  const i=k.z/SL;
  if(isDesert(i))return k.x*(1+(k.r<.5?0:1.5*(roadW(i)-1))); // five lanes: some move to the outer ones
  const four=k.x?Math.sign(k.x)*(k.r<.5?.33:1):k.r<.5?-.33:.33;
  return k.x+(four-k.x)*(roadW(k.z/SL)-1)*3;
}
function bridge(a,b,i){
  if(a.y<=b.y)return;
  if(bridgeAt(i)===3)return footbridge(a,b,i);
  const h=a.y-b.y+1,t=performance.now()/1000,y=(a.y+b.y)/2,fallen=themeAt(i)===THEMES[3],city=themeAt(i)===THEMES[4];
  rect(-5,b.y,330,h,(i/4|0)%2?(fallen?'#20332f':'#03111f'):(fallen?'#284039':'#051a2e')); // deep water
  for(let j=0;j<3;j++)rect((i*61+j*113+t*9)%340-10,y,11,Math.min(.6,h*.2),'#5fd8ff55');
  if(i%3===0)for(let k=0;k<3;k++){ // drifting ice floes
    const lx=k?(k===1?-1:1)*(1.45+hash(i,22+k)*4):bridgeAt(i)===2?(hash(i,21)-.5)*.3:hash(i,21)<.5?-.75:.75;
    const x=(a.x+b.x)/2+(a.w+b.w)/2*(lx+Math.sin(t+i)*.02),r=a.w*(.05+hash(i,30+k)*(k?.2:.07)),ry=Math.min(r*.25,h*.6);
    if(fallen)for(let j=0;j<3;j++)oval(x+(j-1)*r*.9,y+(j%2-.5)*ry,r*.4,ry*.5,['#d9531e','#f0a21c','#a82c18'][(k+j)%3]); // floating leaves
    else if(city)for(let j=0;j<3;j++)rect(x-r*(.5-j*.12),y+(j-1)*ry*.6,r*(1-j*.25),Math.max(.5,ry*.3),['#ff3d8b','#2de2e6','#ffd23f'][(k+j)%3]); // city lights on the water
    else{oval(x,y+ry*.3,r,ry,'#6fa8d6');oval(x,y,r*.92,ry*.75,'#eef8ff')}
  }
  const at=(p,x,up=0)=>[p.x+p.w*x,p.y-up*p.s];
  const strip=(c,x1,x2,u1=0,u2=0)=>poly(c,...at(a,x1,u1),...at(a,x2,u2),...at(b,x2,u2),...at(b,x1,u1));
  for(const [l,r] of bridgeAt(i)===2?[[-1.04,-.32],[.32,1.04]]:bridgeAt(i)===4?[[-.72,.72]]:[[-.37,.37]]){
    strip((i/2|0)%2?(city?'#4a4460':'#8a5a36'):(city?'#45405a':'#6f4428'),l,r); // planks, or asphalt in town
    const edge=fallen?'#d8b488':city?'#ffe9c7':'#eef7ff';
    if(city&&(i/3|0)%2)strip('#ffe9c7',-.015,.015); // line between the two lanes
    strip(edge,l,l+.06);strip(edge,r-.06,r); // snow or stone edges
    for(const x of [l+.01,r-.01]){
      strip(fallen?'#e8a040':city?'#ff3d8b':'#2de2e6',x,x,125,155); // handrail
      if(i%4===0)rect(a.x+a.w*x-12*a.s,a.y-155*a.s,Math.max(.5,24*a.s),155*a.s,fallen?'#8a4a28':'#c8e6ff');
    }
  }
}
function footbridge(a,b,i){ // rope walkway over a jungle ravine
  const h=a.y-b.y+1,y=(a.y+b.y)/2,at=(p,x,up=0)=>[p.x+p.w*x,p.y-up*p.s];
  const strip=(c,x1,x2,u1=0,u2=0)=>poly(c,...at(a,x1,u1),...at(a,x2,u2),...at(b,x2,u2),...at(b,x1,u1));
  rect(-5,b.y,330,h,(i/5|0)%2?'#082015':'#0b2a1a');
  const bend=Math.sin(i/14)*.5;strip('#1fb5b0',-2.7+bend,-1.8+bend); // river far below
  for(let k=0;k<4;k++)if((i+k)%3===0){
    const x=(hash(i,40+k)-.5)*9;
    if(Math.abs(x)>.8)oval(a.x+a.w*x,y,a.w*.35,Math.min(a.w*.1,h),['#1f6b2c','#2c8c36','#156044','#c8366f'][k]);
  }
  strip(i%2?'#a5723f':'#6f4825',-.38,.38);
  for(const x of [-.38,.38]){
    strip('#e2bd78',x,x,140,168);strip('#e2bd78',x,x,235,263);
    if(i%3===0)rect(a.x+a.w*x-14*a.s,a.y-270*a.s,Math.max(.5,28*a.s),270*a.s,'#8a5a30');
  }
}
function spray(){
  for(let i=0;i<30;i++){const s=i%2?1:-1,h=Math.random();oval(160+s*(28+h*38),196-Math.sin(h*3)*rnd(5,32),rnd(.5,2.2),rnd(.8,3),'#d8f6ffcc')}
}
function gantry(a,wa,title='CHECKPOINT'){
  const s=a.s,w=a.w*(.6+2*wa),l=a.x-w/2,r=a.x+w/2,top=a.y-2300*s,pw=Math.max(1,110*s),bh=Math.max(2.5,650*s);
  for(const x of [l,r])rect(x-pw/2,top,pw,a.y-top,'#ffd23f');
  rect(l,top,w,bh,'#ff2d95');
  for(let j=0;j<24;j++){rect(l+j*w/24,top,w/24,bh*.17,j%2?'#fff':'#160b2e');rect(l+j*w/24,top+bh*.83,w/24,bh*.17,j%2?'#160b2e':'#fff')}
  g.globalAlpha=Math.min(1,.4+(bh-2.5)/4);label(title,a.x,top+bh*.65,bh*.3,'#ffd23f');g.globalAlpha=1;
}
const PORTALS=[ // one per level: rock, crest, frame, heights across the mountain (null: stepped temple)
  ['#4a2456','#2de2e6','#ff3d8b',[1300,2200,1900,2700,2400,2900,2100,2300,1300]], // neon rock
  ['#b4573a','#e8935c','#6b3a1e',[1150,2300,2350,2950,2950,2950,2200,2200,1150]], // sandstone mesa
  ['#5878a8','#f6fcff','#bfe9ff',[1150,2000,2900,2300,3500,2350,3100,1850,1150]], // snowy peaks
  ['#1d1844','#8a5cf0','#2de2e6',[2300,2300,3000,3000,3400,2600,2600,3000,2000]], // lit buildings
  ['#6b4a34','#a85a1c','#b9a38c',[1150,1900,2450,2750,2850,2750,2450,1900,1150]], // autumn hill
  ['#e6e0e8','#c29a5b','#f0d193',[1150,1700,2350,2700,2850,2700,2350,1700,1150]], // white and gold dome
  ['#a5855a','#ebd09a','#c2553a',null], // jungle temple
  ['#3a2a30','#2f9a55','#ff8a2a',[1150,1600,2200,3100,2600,3100,2200,1600,1150]] // volcano
];
const RAMPS=[ // one per level: side, deck, detail, rim, pattern
  ['#6a1b6e','#ffd23f','#ff2d95','#2de2e6','arrow'], // neon
  ['#6b3a1e','#c98d4e','#7d4a24','#e8452c','planks'], // desert timber
  ['#5878a8','#eef9ff','#4bb0ee','#e8173d','arrow'], // snow and ice
  ['#100c24','#35306a','#2de2e6','#ff3d8b','arrow'], // city steel
  ['#3f2414','#a86c36','#5d3a1e','#f0b323','planks'], // autumn logs
  ['#9a8f9c','#faf6fc','#c29a5b','#00c8e8','arrow'], // white and gold
  ['#6f5a3c','#cdb07a','#8a6f48','#e8452c','frieze'], // carved temple stone
  ['#8a5a30','#f0c676','#1fc9d6','#ff5a9e','stripes'] // surfboard
];
function barrelCactus(c){ // round, ribbed, with a flower: one big and one small
  for(const [x,r] of [[-80,380],[370,210]]){
    const p='#43a35c';
    dot(c,p,x,-r,r,r);
    for(const k of [-.75,-.4,0,.4,.75]){
      const mx=x+k*r*1.85;
      line(c,'#1f6a42',15,x,-r*1.97,mx,-r,x,-12);
      for(let t=.14;t<.9;t+=.12){const u=1-t;dot(c,'#fff3c4',u*u*x+2*u*t*mx+t*t*x,-u*u*r*1.97-2*u*t*r-t*t*12,9)}
    }
    for(let j=-2;j<=2;j++)dot(c,'#ff4fa3',x+j*r*.13,-r*1.97+Math.abs(j)*r*.04,r*.11,r*.15);
    dot(c,'#ffe06a',x,-r*1.97,r*.1,r*.08);
  }
}
function birds(){ // now and then, a small flock of parrots crosses the sky
  const t=performance.now()/1000,flock=Math.floor(t/9),age=t%9,dir=flock%2?1:-1;
  for(let i=0;i<5;i++){
    const u=(age-i*.3)/3.6;
    if(u<0||u>1)continue;
    const [body,wing,tip]=[['#e8272f','#1f6fe0','#ffd23f'],['#21b04b','#127a3a','#e8452c'],['#1565d8','#ffb000','#fff07a'],['#ff7a1a','#14b8a6','#7c3aed']][(flock+i)%4];
    const flap=Math.sin(t*12+i*2),s=.8+hash(flock,i+130)*.5;
    g.save();
    g.translate(dir>0?-25+u*370:345-u*370,30+hash(flock,i+110)*48+Math.sin(u*7+i)*7);
    g.scale(dir*s,s);
    poly(wing,-5,-1,-19,2,-17,5,-4,2); // tail
    poly(tip,-1,-1,-7,-flap*9,4,-1); // far wing
    oval(0,0,7,3.2,body);oval(6,-2,3.1,2.8,body);
    poly('#2b2b2b',8.3,-3.6,12,-1.6,11,.4,8.3,0); // beak
    oval(6.8,-2.7,1.1,1.1,'#fff');oval(7,-2.7,.6,.6,'#111');
    poly(wing,-4,0,-9,-flap*12,0,-flap*9,4,0); // near wing
    poly(tip,-9,-flap*12,-3,-flap*5,0,-flap*9);
    g.restore();
  }
}
function farKick(u){ // the ball sails high and far toward the horizon; u goes from 0 to 1
  let x,y;
  for(const [lag,alpha] of [[.08,.2],[.04,.45],[0,1]]){ // with a short trail
    const v=Math.max(0,u-lag),z=PZ+Math.pow(v,1.6)*42000,s=134.4/z; // s: pixels per world unit at that distance
    x=160+kickSide*v*7000*s+kickSide*v*22;
    y=100+84000/z-8000*Math.sin(v*2)*s;
    g.globalAlpha=alpha;soccer(x,y,Math.max(1,175*s),v*26);
  }
  g.globalAlpha=1;
  if(u>.8){const k=7*Math.sin((u-.8)*5*Math.PI);rect(x-k,y-.4,k*2,.8,'#ffffff');rect(x-.4,y-k,.8,k*2,'#ffffff')} // twinkle as it vanishes
}
const skaterX=k=>k.hit!==undefined?k.hit:k.dir*((clock*1.1+k.phase)%4.8-2.4); // crossing the road
function skaterCheck(z0){
  for(const k of SKATERS)if(k.hit===undefined&&z0<k.z&&pos+PZ>=k.z&&alt<250&&Math.abs(skaterX(k)-px)<.36){
    k.hit=skaterX(k);pos=k.z-PZ-250;speed=0;boost=0;stun=.8;shake=.5;msg='WATCH OUT!';msgT=1;beep(120,.4,0,'sawtooth',.15);
  }
}
function skater(x,y,u,dir,down,shirt){
  g.save();g.translate(x,y);g.scale(u*dir*.7,u*.7);g.lineCap='round';
  const bone=(c,w,...p)=>line(g,c,w,...p);
  oval(0,0,230,35,'#0006');
  bone('#3a2417',40,-200,-75,200,-75);oval(-130,-35,38,38,'#ffffff');oval(130,-35,38,38,'#ffffff');
  if(down){g.translate(0,-120);g.rotate(1.45);g.translate(-60,200)} // knocked over
  bone('#2f4a8a',60,-110,-100,-20,-260);bone('#2f4a8a',60,110,-100,20,-260);
  bone(shirt,130,0,-280,30,-430);
  bone('#e8a87c',38,20,-410,-160,-330);bone('#e8a87c',38,30,-410,190,-470);
  oval(45,-540,72,72,'#e8a87c');oval(30,-575,78,48,'#3a2417');
  g.restore();
}
const ABC='ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
const DEFAULT_RANKS=[['ACE',120000],['MAX',90000],['ZOE',70000],['LEO',50000],['SAM',30000]];
function finish(){
  state='end';endT=0;mine=-1;cur=0;letters=[0,0,0];full=false;
  timeLeft=tick=Math.ceil(time);bonus=ballHits===8?50000:0;score=Math.floor(score)+bonus+timeLeft*1000; // a ball kicked in all 8 levels
  ranks=DEFAULT_RANKS.map(r=>[...r]);
  try{ranks=JSON.parse(localStorage.getItem('dusk86-top'))||ranks}catch(e){}
  entry=score>ranks[ranks.length-1][1];
  if(startLevel===1&&score>best){best=score;try{localStorage.setItem('dusk86',best)}catch(e){}}
  [523,659,784,1046,784,1046].forEach((f,i)=>beep(f,.25,i*.16));
}
function confirmName(){
  if(endT<(entry?1:3.2))return;
  if(!entry){state='title';reset();return}
  const row=[letters.map(i=>ABC[i]).join(''),score];
  ranks.push(row);ranks.sort((a,b)=>b[1]-a[1]);ranks.length=5;mine=ranks.indexOf(row);entry=false;endT=2.5;
  if(startLevel===1)try{localStorage.setItem('dusk86-top',JSON.stringify(ranks))}catch(e){} // cheat runs are not saved
}
function nameKey(k){
  if(!entry||endT<.5)return;
  full=false;
  if(k==='up'||k==='down')letters[cur]=(letters[cur]+(k==='up'?1:35))%36;
  else cur=(cur+(k==='right'?1:2))%3;
}
function endKey(e){
  e.preventDefault();
  if(e.repeat)return;
  if(e.code==='Enter'||e.code==='Space')confirmName();
  else if(entry&&endT>=.5&&e.code==='Backspace'){if(full)full=false;else cur=Math.max(0,cur-1);letters[cur]=0}
  else if(entry&&endT>=.5&&(/^[a-z]$/i.test(e.key)||/^(Digit|Numpad)\d$/.test(e.code))){
    /* the key code gives digits without Shift on AZERTY keyboards */
    const ch=/\d$/.test(e.code)?e.code.slice(-1):e.key.toUpperCase();
    letters[cur]=ABC.indexOf(ch);if(cur<2)cur++;else full=true;
  }
  else if(e.code.startsWith('Arrow'))nameKey(MAP[e.code]);
}
function drawEnd(){
  rect(0,0,W,H,'#0b0620e0');
  const part=Math.min(1,endT/2);
  const left=Math.ceil(timeLeft*(1-Math.max(0,Math.min(1,(endT-.3)/2)))),timePts=(timeLeft-left)*1000; // seconds turn into points
  if(left<tick){tick=left;beep(1320,.04)}
  text('CONGRATULATIONS!',160,22,16,'#ffd23f');
  if(bonus)text('ALL BALLS BONUS +'+Math.round(part*bonus),160,38,8,'#4dff7a');
  else text('BALLS KICKED '+ballHits+'/8',160,38,8,'#9fe8ff');
  text('TIME '+left+'s x1000  +'+timePts,160,51,8,'#2de2e6');
  text('SCORE '+(score-bonus-timeLeft*1000+Math.round(part*bonus)+timePts),160,66,10,'#ffffff');
  text('HI-SCORES',160,80,8,'#ff3d8b');
  ranks.forEach(([n,s],j)=>text((j+1)+'. '+n+' '+String(s).padStart(7,'.'),160,93+j*12,8,j===mine?'#4dff7a':'#ffe9c7'));
  if(entry){
    text('TYPE YOUR NAME + ENTER',160,166,8,'#ffd23f');
    letters.forEach((n,j)=>{text(ABC[n],136+j*24,186,14,j===cur?'#2de2e6':'#ffffff');if(j===cur)rect(129+j*24,190,14,2,'#2de2e6')});
  }else if(endT>=3.2)text('ENTER OR TAP FOR TITLE',160,180,8,'#ffd23f');
}
function boulder(x,y,u){ // grey rock lying on the road
  const P=(a,b)=>[x+a*u,y-b*u],shape=(c,...p)=>poly(c,...p.flatMap(([a,b])=>P(a,b)));
  oval(x,y,270*u,55*u,'#0007');
  shape('#71767e',[-220,0],[-190,170],[-50,300],[110,250],[235,100],[205,0]);
  shape('#b4b9c1',[-190,170],[-50,300],[30,175],[-90,110]);
  shape('#4b5058',[30,175],[110,250],[235,100],[205,0],[60,0]);
}
function makeBall(level){ // one football per level, as long as the previous one was hit
  const seg=level===1?rnd(150,600+EXTRA):(level-2)*1500+820+EXTRA+rnd(200,1200);
  return {level,done:false,x:lane(),z:offBridge(Math.round(seg)*SL,0)};
}
function soccer(x,y,r,a){
  oval(x,y,r*1.35,r*1.35,'#ffffff40');oval(x,y,r*1.08,r*1.08,'#222222');oval(x,y,r,r,'#ffffff');
  const at=(k,d)=>[x+Math.cos(a+k*1.2566)*r*d,y+Math.sin(a+k*1.2566)*r*d];
  poly('#111111',...[0,1,2,3,4].flatMap(k=>at(k,.42)));
  g.strokeStyle='#333333';g.lineWidth=r*.07;
  for(let k=0;k<5;k++){
    g.beginPath();g.moveTo(...at(k,.42));g.lineTo(...at(k,.82));g.stroke();
    const [px1,py1]=at(k+.5,.83);oval(px1,py1,r*.17,r*.17,'#111111');
  }
}
function leaves(){ // every few seconds, a gust carries autumn leaves across the screen
  const t=performance.now()/1000,gust=Math.floor(t/7),age=t%7;
  for(let i=0;i<14;i++){
    const u=(age-i*.13)/2.4;
    if(u<0||u>1)continue;
    const r=3+hash(gust,i+70)*4;
    g.save();
    g.translate(345-u*390,15+hash(gust,i+90)*145+u*35+Math.sin(u*9+i)*12);
    g.rotate(u*9+i);g.scale(1,.35+.65*Math.abs(Math.sin(u*13+i))); // tumbling
    g.fillStyle=['#d9531e','#f0a21c','#a82c18','#ffc845'][i%4];
    g.beginPath();g.moveTo(-r,0);g.quadraticCurveTo(0,-r,r,0);g.quadraticCurveTo(0,r,-r,0);g.fill();
    rect(-r*1.4,-.25,r*2,.5,'#6b2a10'); // stem and vein
    g.restore();
  }
}
/* procedural noise: smooth value noise and its fractal sum (px: horizontal period, for seamless tiles) */
function valueNoise(x,y,px){
  const xi=Math.floor(x),yi=Math.floor(y),fx=x-xi,fy=y-yi,ux=fx*fx*(3-2*fx),uy=fy*fy*(3-2*fy);
  const at=(i,j)=>hash(px?(i%px+px)%px:i,j);
  const a=at(xi,yi),b=at(xi+1,yi),c=at(xi,yi+1),d=at(xi+1,yi+1);
  return a+(b-a)*ux+(c-a+(a-b+d-c)*ux)*uy;
}
function fbm(x,y,px){
  let v=0,amp=.5;
  for(let o=0;o<4;o++){v+=amp*valueNoise(x,y,px);x*=2;y*=2;if(px)px*=2;amp*=.5}
  return v/.9375;
}
const TINTS=[[255,130,175],[255,205,160],[220,238,255],[255,232,210],[150,110,220],[255,255,255],[255,255,255],[255,215,195]],CLOUDS={};
function cloudLayer(k){ // one tileable cloud texture per level, made on first use
  if(CLOUDS[k])return CLOUDS[k];
  const c=document.createElement('canvas');c.width=256;c.height=72;
  const paint=()=>{
    const x=c.getContext('2d',SAFE),img=x.createImageData(256,72),[r,gr,b]=TINTS[k];
    for(let py=0;py<72;py++)for(let px=0;px<256;px++){
      const v=fbm(px/32,py/14+k*9,8),alpha=Math.max(0,Math.min(1,(v-.47)*3.2))*Math.sin(Math.PI*py/71);
      img.data.set([r,gr,b,alpha*225],(py*256+px)*4);
    }
    x.putImageData(img,0,0);
  };
  paint();PAINTERS.push(paint);
  return CLOUDS[k]=c;
}
function clouds(){
  const c=cloudLayer(THEMES.indexOf(bg)),t=performance.now()/1000;
  for(const [speed,y,h,w,alpha] of [[.15,0,64,384,.45],[.35,28,50,512,.65]]){
    const off=((sky*speed+t*speed*7)%w+w)%w;
    g.globalAlpha=alpha;
    for(let x=-off;x<W;x+=w)g.drawImage(c,x,y,w,h);
  }
  g.globalAlpha=1;
}
const RIDGES=['peaks','mesa','alps','canopy',null,null,'canopy','islands']; // null: built skylines stay
function ridges(kind){
  const seed=THEMES.indexOf(bg)*7,clamp=v=>Math.max(0,Math.min(1,v));
  for(const [k,col,edge,H,s] of [[.4,...bg.far,34,seed+3],[1,...bg.near,19,seed+5]]){
    const top=[],cap=[];
    for(let x=-3;x<=324;x+=3){
      const wx=x+sky*k,n=fbm(wx/52,s);let h;
      if(kind==='mesa'){const m=clamp((n-.3)*2.4)*3;h=H*.8*(Math.floor(m)+Math.min(1,(m%1)*5))/3}
      else if(kind==='alps')h=H*1.15*Math.pow(1-Math.abs(2*n-1),2.4);
      else if(kind==='canopy')h=H*(.15+.55*n)+3.5*valueNoise(wx/5,s);
      else if(kind==='islands')h=H*clamp((n-.46)*2.6);
      else h=H*clamp((n-.25)*1.7);
      top.push([x,100-h]);
      if(kind==='alps')cap.push([x,Math.max(100-h,100-H*.55+(valueNoise(wx/5,s+1)-.5)*8)]);
    }
    poly(col,-3,101,...top.flat(),324,101);
    if(cap.length)poly('#eef7ff',...top.flat(),...cap.reverse().flat()); // snow caps
    g.strokeStyle=edge;g.lineWidth=.7;g.beginPath();g.moveTo(...top[0]);top.forEach(p=>g.lineTo(...p));g.stroke();
  }
}
function drawRamp(u,v,uw,vw,top,k){
  const [side,deck,detail,rim,pattern]=RAMPS[k];
  const P=(f,x)=>[u.x+(v.x-u.x)*f+(uw+(vw-uw)*f)*x,u.y+(top-u.y)*f]; // f: foot to lip, x: -1 to 1 across
  const quad=(c,f1,f2,x1,x2)=>poly(c,...P(f1,x1),...P(f1,x2),...P(f2,x2),...P(f2,x1));
  for(const s of [-1,1])poly(side,...P(0,s),...P(1,s),v.x+s*vw,v.y);
  quad(deck,0,1,-1,1);
  if(pattern==='planks')for(let f=.14;f<.9;f+=.17)quad(detail,f,f+.045,-1,1);
  else if(pattern==='stripes')for(const x of [-.5,0,.5])quad(x?detail:rim,0,1,x-.13,x+.13);
  else if(pattern==='frieze'){
    for(let j=0;j<5;j++)quad(['#e8452c','#1fb5b0','#ffd23f'][j%3],.38,.62,-.95+j*.4,-.65+j*.4);
    for(const f of [.15,.8])quad(detail,f,f+.06,-1,1);
  }else for(const f of [.1,.48])poly(detail,...P(f,-.65),...P(f+.32,0),...P(f,.65),...P(f+.15,0));
  for(const s of [-1,1])quad(rim,0,1,s*.85,s);
  quad(rim,.93,1,-1,1);
}
function portal(a,aw,at,k){
  const [rock,crest,frame,hs]=PORTALS[k],s=a.s,X=u=>a.x+a.w*u,Y=h=>a.y-h*s,l=X(-7),r=X(7);
  const t=Math.max(.7,(k===1?170:80)*s);
  rect(l,at,a.x-aw-l,a.y-at,rock);rect(a.x+aw,at,r-a.x-aw,a.y-at,rock);
  let pts=[];
  if(hs){
    pts=[-7,-5,-3,-1.5,0,1.5,3,5,7].map((u,j)=>[X(u),Y(hs[j])]);
    poly(rock,l,at+.5,...pts.flat(),r,at+.5);
    const cap=(k===2?420:110)*s;
    poly(crest,...pts.flat(),...pts.map(([x,y])=>[x,y+cap]).reverse().flat());
  }else for(let j=0;j<5;j++){
    const w=(6-j)*a.w,y=Y(1500+j*380);
    rect(a.x-w,y,w*2,380*s+.5,j%2?rock:'#b89a6a');rect(a.x-w,y,w*2,t,crest);
  }
  if(k===1)for(const h of [1450,1950,2400])rect(X(-4.2),Y(h),a.w*8.4,110*s,'#d2754a'); // strata
  if(k===4)for(let j=0;j<60;j++)if(hash(j,3)<.65)rect(X(-6.5+(j%15)*.93),Y(1400+(j/15|0)*260),a.w*.35,120*s,hash(j,9)<.5?'#ffd23f':'#2de2e6');
  if(k===3||k===7)pts.flatMap((p,j)=>j?[[(p[0]+pts[j-1][0])/2,(p[1]+pts[j-1][1])/2],p]:[p]).forEach(([x,y],j)=>
    oval(x,y,a.w*.55,a.w*.23,(k===3?['#c8461c','#e08a18','#ffc040']:['#1f7a46','#2f9a55','#46b862'])[j%3])); // foliage
  if(k===5)for(let j=-4;j<=4;j++)oval(X(j*.9),Y(2150-Math.abs(j)*150),a.w*.09,a.w*.09,'#00c8e8');
  if(k===6){
    for(let j=-5;j<=5;j++)rect(a.x+j*aw/6-aw/14,at-320*s,aw/7,180*s,['#c2553a','#1fb5b0','#ffd23f'][(j+6)%3]); // frieze
    for(let j=0;j<10;j++)rect(X(-4.5+j),Y(2300-(j%3)*250),Math.max(.6,55*s),(450+(j%4)*180)*s,'#2c8c36'); // vines
  }
  if(k===7)for(const m of [-1,1])poly('#ff5a1a',X(m*1.5),Y(2900),X(m*1.6),Y(2900),X(m*2.5),Y(1200),X(m*2.38),Y(1200)); // lava
  rect(a.x-aw,at-t,aw*2,t,frame);
  for(const x of [a.x-aw-t,a.x+aw])rect(x,at-t,t,a.y-at+t,frame);
  if(k===2)for(let j=-6;j<=6;j++){const x=a.x+j*aw/7;poly('#e8f8ff',x-aw/18,at,x+aw/18,at,x,at+(110+(j*37&3)*70)*s)} // icicles
}
function tube(a,b,i){ // one slice of tunnel
  const aw=a.w*1.3,bw=b.w*1.3,at=a.y-1125*a.s,bt=b.y-1125*b.s,odd=(i/3|0)%2;
  for(const k of [-1,1]){
    poly(odd?'#3f1d63':'#2c1248',a.x+k*aw,a.y,a.x+k*aw,at,b.x+k*bw,bt,b.x+k*bw,b.y);
    if(odd)poly(k<0?'#2de2e6':'#ff3d8b',a.x+k*aw,a.y-520*a.s,a.x+k*aw,a.y-600*a.s,b.x+k*bw,b.y-600*b.s,b.x+k*bw,b.y-520*b.s);
  }
  poly(odd?'#1d0b33':'#140724',a.x-aw,at,a.x+aw,at,b.x+bw,bt,b.x-bw,bt);
  if(i%6<2)poly('#ffd23f',a.x-a.w*.12,at,a.x+a.w*.12,at,b.x+b.w*.12,bt,b.x-b.w*.12,bt);
  if(!inTunnel(i-1))portal(a,aw,at,THEMES.indexOf(themeAt(i-1))); // entrance, in the style of the level being left
}
function draw(){
  g.setTransform(S,0,0,S,0,0);g.imageSmoothingQuality='high';
  g.save();
  if(shake>0)g.translate(rnd(-4,4)*shake,rnd(-4,4)*shake);
  backdrop();
  if(bg.beach){ // Hawaiian volcanoes behind the sea
    const t=performance.now()/1000;
    for(let x=-((sky*.6%240+240)%240);x<W;x+=240){
      for(let j=0;j<6;j++){const u=(t*.2+j/6)%1;oval(x+70+u*30+Math.sin(u*9+j)*2,48-u*30,3+u*9,2+u*6,`rgba(245,232,234,${(1-u)*.7})`)} // smoke
      stamp(VOLCANOES,x,101,1);
    }
    rect(-5,93,330,8,'#1190c2');
    for(let i=0;i<22;i++)rect((i*47+performance.now()/90)%340-10,94+i%6,6,.6,'#d8fbff');
  }
  if(bg.deco)city();
  if(bg.temple)for(let x=-((sky*.7%240+240)%240);x<W;x+=240)stamp(TEMPLES,x,101,1);
  const base=Math.floor(pos/SL),frac=pos/SL-base,N=220,off=[0];
  let dx=-curve(base)*frac;
  for(let n=0;n<=N+1;n++){off.push(off[n]+dx);dx+=curve(base+n)}
  // project distance d ahead of camera; offset lx in road half-widths
  const ey=hill((pos+PZ)/SL);
  const proj=(d,lx)=>{
    const t=d/SL+frac,i=Math.max(0,Math.min(N,t|0)),o=off[i]+(off[i+1]-off[i])*(t-i),s=D/d;
    return {x:160+s*(o+(lx-px)*ROAD)*160,y:100+s*(CAM+ey-hill((pos+d)/SL))*100,w:s*ROAD*160,s:s*160};
  };
  const seg0=Math.floor(pos/SL),into=((seg0-EXTRA)%1500+1500)%1500;
  viewEdge=into>=680&&into<820?Infinity:seg0+(2180-into)%1500-1; // outside a tunnel, show only the current level
  const past=((pos/SL-EXTRA)%1500+1500)%1500-820; // segments driven since the last tunnel exit
  const haze=inTunnel(Math.floor(pos/SL))?0:past>=0&&past<80?past/80:1; // mist builds up once outside
  rect(-5,100,330,105,bg.ground[0]);
  for(let n=N;n>=0;n--){
    const i=base+n,near=inTunnel(i)?60:300,d1=Math.max(near,(n-frac)*SL),d2=(n+1-frac)*SL; // tunnel walls reach past the screen edges, so the sky stays hidden
    if(d2<=near)continue;
    const a=proj(d1,0),b=proj(d2,0),alt=(i/3|0)%2;
    const wa=roadW(i),wb=roadW(i+1);
    const band=(k,l,c,kw=0,lw=kw)=>poly(c,a.x+a.w*(k+kw*(wa-1)),a.y+.6,a.x+a.w*(l+lw*(wa-1)),a.y+.6,b.x+b.w*(l+lw*(wb-1)),b.y,b.x+b.w*(k+kw*(wb-1)),b.y);
    const th=themeAt(i);
    if(a.y>b.y)rect(-5,b.y,330,a.y-b.y+1,th.ground[alt]);
    if(n<55){
      [-4.6,-2.6,2.55,4.55].forEach(k=>band(k,k+.05,th.grid));
      if(i%5===0)rect(-5,b.y,330,Math.min(.8,Math.max(0,a.y-b.y)*.3),th.grid);
    }
    band(-1.15,1.15,th.curb?th.curb[alt]:alt?'#ff3d8b':'#ffe9c7',-1,1);
    band(-1,1,th.road?th.road[alt]:alt?'#4a4460':'#45405a',-1,1);
    if(n<70){band(-.95,-.91,th.edge||'#2de2e6',-1);band(.91,.95,th.edge||'#2de2e6',1)}
    if(alt&&n<70){
      if(isDesert(i)){ // five lanes: each of the two lines splits in two
        for(const m of [-1,1]){
          band(m*.333-.02,m*.333+.02,'#ffe9c7');
          if(wa>1||wb>1)band(m*.333-.02,m*.333+.02,'#ffe9c7',m);
        }
      }else{ // four lanes: the outer lines slide apart while a middle line grows
        band(-.35,-.31,'#ffe9c7',-.99);band(.31,.35,'#ffe9c7',.99);
        if(wa>1||wb>1)band(0,0,'#ffe9c7',-.06,.06);
      }
    }
    if(i%500===0)band(-1,1,'#ffd23f',-1,1);
    if(inTunnel(i))tube(a,b,i);
    if(i&&i%500===0&&(n-frac)*SL>300)gantry(a,wa);
    if(i===FINISH&&(n-frac)*SL>300)gantry(a,wa,'FINISH');
    if(themeAt(i)===THEMES[5]&&i%150===75&&!inTunnel(i)&&(n-frac)*SL>300){
      g.globalAlpha=Math.min(1,(N-n+frac)/60);stamp(ARCH,a.x,a.y,a.s*wa);g.globalAlpha=1;
    }
    g.globalAlpha=Math.min(1,(N-n+frac)/60)*(th.mist&&!inTunnel(i)?1-haze*Math.min(.9,Math.max(0,n-15)/130):1); // fade in the distance, more in mist // fade in the distance
    if(i%20===0&&themeAt(i)===THEMES[4]&&!inTunnel(i)&&(!inBridge(i)||bridgeAt(i)===4))for(const side of [-1,1]){ // street lamps
      const q=proj(d2,side*(bridgeAt(i)===4?.8:wb+.22)),hx=q.x-side*310*q.s,hy=q.y-1520*q.s,r=650*q.s;
      stamp(LAMPS[side<0?0:1],q.x,q.y,q.s);
      g.globalCompositeOperation='lighter';
      g.drawImage(HALO,hx-r,hy-r,r*2,r*2);oval(hx,q.y,420*q.s,60*q.s,'#7ff5ff22');
      g.globalCompositeOperation='source-over';
    }
    if(i%3===0&&!inTunnel(i)&&!inBridge(i)){
      for(const k of [1,3])if(hash(i,k)<.7&&k-2!==seaSide(i)){
        const q=proj(d2,(k-2)*(wa+.7+hash(i,k+5)**1.5*5.5)),s=q.s*(.65+hash(i,k+9)*.6);
        oval(q.x,q.y,350*s,45*s,'#0006');const set=themeAt(i).trees;TREES[set[hash(i,k+13)*set.length|0]](q.x,q.y,s);
      }
    }
    if(inBridge(i))bridge(a,b,i);
    const coast=seaSide(i);
    if(coast){sea(a,b,i,coast,wa-1);if(i%70===0)boat(proj(d2,coast*(3.4+hash(i,7)*2)))}
    if(i>=FINISH&&i<FINISH+6)for(let j=0;j<12;j++){const k=-1+j/6,l=k+1/6;band(k,l,(j+(i>>1))%2?'#ffffff':'#111111',k,l)} // finish line
    if(onPad(i))for(let j=0;j<8;j++){ // white and grey checkers over the whole road
      const k=-1+j*.25,l=k+.25;band(k,l,(j+(i>>2))%2?'#ffffff':'#9a9da3',k,l);
    }
    const from=th.mist?8:45,thick=th.mist?(inTunnel(i)?0:haze):1;
    if(thick>0&&n>from&&a.y>b.y)rect(-5,b.y,330,a.y-b.y+1,`rgba(${th.fog},${thick*Math.min(.85,(n-from)/110)})`);
    const wk=streamRow(i*SL-ramp.z);
    if(wk>=0&&a.y>b.y)water(a,b,wk);
    for(const o of oil){
      const d=o.z-pos;
      if(d>=d1&&d<d2&&!inBridge(i)){
        const q=proj(d,o.x);
        for(const [r,col,dx] of [[300,'#08050f',0],[150,'#5b2a86',-60],[70,'#2de2e6aa',-90]]){
          g.fillStyle=col;g.beginPath();g.ellipse(q.x+dx*q.s,q.y,r*q.s,r*q.s*.2,0,0,7);g.fill();
        }
      }
    }
    const rd=ramp.z-pos;
    if(rd>=d1&&rd<d2){
      const u=proj(rd,ramp.x),v=proj(rd+500,ramp.x),uw=300*u.s,vw=300*v.s,top=v.y-200*v.s;
      drawRamp(u,v,uw,vw,top,THEMES.indexOf(themeAt(i)));
    }
    const td=turbo.z-pos;
    if(!turbo.done&&td>=d1&&td<d2){
      const q=proj(td,turbo.x),r=Math.max(1.6,170*q.s),y=q.y-r*1.5+Math.sin(performance.now()/150)*r*.2;
      oval(q.x,q.y,r,r*.2,'#0007');oval(q.x,y,r*1.5,r*1.5,'#ff7a0055');oval(q.x,y,r,r,'#ff7a00');
      poly('#fff',q.x+r*.2,y-r*.8,q.x-r*.45,y+r*.12,q.x-r*.02,y+r*.12,q.x-r*.2,y+r*.8,q.x+r*.45,y-r*.14,q.x+r*.03,y-r*.14);
      label('TURBO',q.x,y-r*1.7,r*.7,'#ffb02e');
    }
    for(const k of SKATERS){
      const sd=k.z-pos;
      if(sd>=d1&&sd<d2){const q=proj(sd,skaterX(k));skater(q.x,q.y,q.s,k.dir,k.hit!==undefined,['#ff5a5f','#2de2e6','#ffd23f'][(k.z/SL)%3])}
    }
    for(const r of ROCKS){
      const kd=r.z-pos;
      if(kd>=d1&&kd<d2){const q=proj(kd,r.x);boulder(q.x,q.y,q.s)}
    }
    const bd=ball.z-pos;
    if(!ball.done&&bd>=d1&&bd<d2){
      const q=proj(bd,ball.x),r=Math.max(1.6,175*q.s),y=q.y-r-Math.abs(Math.sin(performance.now()/260))*r*.5;
      oval(q.x,q.y,r,r*.22,'#0007');soccer(q.x,y,r,performance.now()/400);
    }
    for(const t of gates){
      const d=t.z-pos;
      if(d>=d1&&d<d2){
        const q=proj(d,t.x),[pts,col]=GATES[t.k],w=300*q.s,top=q.y-650*q.s,p=Math.max(.7,45*q.s),bh=Math.max(1.6,210*q.s);
        rect(q.x-w,top,p,q.y-top,col);rect(q.x+w-p,top,p,q.y-top,col);
        rect(q.x-w,top,w*2,bh,col);rect(q.x-w,top+bh,w*2,bh*.18,'#fff');
        label('+'+pts,q.x,top+bh*.85,bh*(pts>999?.56:.7),'#fff');
      }
    }
    for(const k of cars){
      const d=k.z-pos;
      if(d>=d1&&d<d2&&!inBridge(i)){const q=proj(d,carX(k));car(q.x,q.y,230*q.s,k.c)}
    }
    g.globalAlpha=1;
  }
  if(bg.mist&&haze>0){ // drifting mist
    g.globalAlpha=haze;
    for(let j=0;j<7;j++)oval((j*71+performance.now()/150)%440-60,94+(j%3)*8,60,8,'#eee4dc26');
    g.globalAlpha=1;
  }
  viewEdge=Infinity;
  const lean=steer*4;
  const bob=state==='play'&&speed>0?(Math.abs(px)>roadW((pos+PZ)/SL)?rnd(-2,2):rnd(-.5,.5)):0;
  if(alt)rect(130,190,60,5,'#0009');
  const sink=fall>0?(1.1-fall)*34:0;
  g.save();if(sink){g.beginPath();g.rect(0,0,W,196);g.clip()}
  player(160+lean,194+(alt?-alt*.09:bob)+sink,skid>0?Math.sin(skid*14)*1.6:steer);
  g.restore();
  if(boost>0)for(const e of [-18,18]){
    const x=160+lean+e-steer*5,y=193-alt*.09;
    oval(x,y,rnd(4,7),rnd(5,10),'#ff7a00cc');oval(x,y,rnd(2,3.5),rnd(3,5),'#fff27a');
  }
  if(Math.abs(bounce)>.6)for(let i=0;i<14;i++)rect(160-Math.sign(bounce)*rnd(28,44),rnd(165,195),rnd(1,4),1,i%2?'#ffd23f':'#fff'); // sparks
  if(sink){spray();for(const r of [34,48,62])oval(160,196,r+sink*.5,3,'#bfe9ff33')}
  if(wet>0&&speed>500)spray();
  if(kick>0)farKick(1-kick/1.8);
  g.restore();

  const eye=Math.floor(pos/SL);
  if(themeAt(eye)===THEMES[3]&&!inTunnel(eye))leaves();
  if(themeAt(eye)===THEMES[6]&&!inTunnel(eye))birds();
  if(state!=='title'){
    if(boost>0)rect(120,35,80*Math.min(1,boost/4),4,'#ff7a00');
    text('TIME',160,12);text(Math.ceil(time),160,30,16,time<8?'#ff3d8b':'#ffd23f');
    text('SCORE '+Math.floor(score),6,12,8,'#ffe9c7','left');
    text(Math.round(speed/MAX*180)+' MPH',314,12,8,'#2de2e6','right');
    if(state==='play'&&count>0)text(Math.ceil(count),160,75,40,'#ffd23f');
    else if(state==='play'&&msgT>0)text(msg,160,msg==='GO!'?75:60,msg==='GO!'?32:12,'#ffd23f');
  }
  if(state==='title'){
    text('DUSK RACE',160,38,20,'#ffd23f');text('’86',160,58,14,'#ff3d8b');
    text('ENTER, TAP OR PAD START',160,80);
    text('JUMP THE STREAMS, DODGE THE OIL',160,103,6,'#2de2e6');
    text('ARROWS/WASD  P PAUSE  M MUTE',160,118,6);
    if(best)text('BEST '+best,160,132,8,'#2de2e6');
    if(cheat)text('< '+startLevel+': '+NAMES[startLevel-1]+' >',160,147,8,'#4dff7a');
  }
  if(state==='end')drawEnd();
  if(state==='pause'){text('PAUSED',160,70,16);text('ENTER OR TAP',160,88)}
  if(state==='over'){
    text('TIME UP',160,58,20,'#ff3d8b');
    text('SCORE '+score+'   BEST '+best,160,78);
    text('CARS PASSED '+passed,160,92);
    if(msgT<=0)text('ENTER OR TAP TO RETRY',160,112,8,'#ffd23f');
  }
}

// level order: the autumn forest is played 4th and the night city 5th, so swap their entries everywhere
for(const list of [THEMES,NAMES,TRACKS,MID,LEAD2,PORTALS,RAMPS])[list[3],list[4]]=[list[4],list[3]];
let last=performance.now();
function loop(now){
  const dt=Math.min(.05,Math.max(0,(now-last)/1000));last=now;
  pollPad();update(dt);draw();music();
  if(vol){
    osc.frequency.value=45+(speed%4100)/40+speed/150;
    vol.gain.value=state==='play'&&!muted?.025:0;
  }
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
