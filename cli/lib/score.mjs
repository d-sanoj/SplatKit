// A small procedural score so every project has music that fits its timing without licensing worries.
// Reads scene.music: { key, bpm, swell:[t0,t1], hits:[t...], lift:[t0,t1] } and writes a 44.1 kHz stereo WAV.
import fs from 'node:fs';
import path from 'node:path';

const NOTES={C:261.63,'C#':277.18,D:293.66,'D#':311.13,E:329.63,F:349.23,'F#':369.99,G:392,'G#':415.3,A:440,'A#':466.16,B:493.88};
export function writeScore(def,file){
  const SR=44100,D=def.meta.duration,N=Math.ceil(SR*D),L=new Float32Array(N),R=new Float32Array(N);
  const m=def.music||{};const root=(NOTES[m.key]||NOTES.D)/2,bpm=m.bpm||84,beat=60/bpm;
  let s=12345;const rand=()=>((s=Math.imul(s^s>>>15,1|s)+0x6D2B79F5|0)>>>0)/4294967296;
  const add=(i,v,pan=0)=>{L[i]+=v*(1-pan)*0.7;R[i]+=v*(1+pan)*0.7;};
  const tone=(t0,dur,f,amp,{attack=0.01,release=dur/3,pan=0,harm=[1,0.4,0.2],vib=0}={})=>{
    const i0=Math.max(0,Math.floor(t0*SR)),i1=Math.min(N,Math.floor((t0+dur)*SR));
    for(let i=i0;i<i1;i++){const t=(i-i0)/SR;const e=Math.min(1,t/attack)*Math.exp(-t/release);let v=0;const fv=f*(1+vib*Math.sin(2*Math.PI*5*t));
      harm.forEach((a,h)=>v+=a*Math.sin(2*Math.PI*fv*(h+1)*t));add(i,v*e*amp,pan);}};
  // warm pad: root and fifth, slow fade in and out
  for(let i=0;i<N;i++){const t=i/SR;const e=Math.min(1,t/2)*Math.min(1,(D-t)/1.5);add(i,(Math.sin(2*Math.PI*root*t)+0.5*Math.sin(2*Math.PI*root*1.5*t)+0.25*Math.sin(2*Math.PI*root*2*t+0.3))*0.05*e);}
  // gentle plucked arpeggio on the beat
  const arp=[1,1.25,1.5,2,1.5,1.25];for(let k=0,t=0.3;t<D-0.5;k++,t+=beat/2)tone(t,1.2,root*2*arp[k%arp.length],0.05,{release:0.35,pan:k%2?0.3:-0.3});
  // swell: a rising chord into the big moment
  if(m.swell){const [a,b]=m.swell;for(const [j,r] of [1,1.25,1.5,2,2.5].entries()){const f=root*2*r;for(let i=Math.floor(a*SR);i<Math.min(N,Math.floor((b+0.4)*SR));i++){const t=i/SR;const e=Math.pow(Math.min(1,(t-a)/(b-a)),2)*Math.min(1,(b+0.4-t)/0.4);add(i,(Math.sin(2*Math.PI*f*t)+0.3*Math.sin(4*Math.PI*f*t+j))*0.035*e,-0.5+j*0.25);}}}
  // hits: a low boom with a noise transient
  for(const h of (m.hits||[])){const i0=Math.floor(h*SR);for(let i=i0;i<Math.min(N,i0+SR*1.2);i++){const t=(i-i0)/SR;const f=45+70*Math.exp(-t*6);add(i,Math.sin(2*Math.PI*f*t)*Math.exp(-t*3.5)*0.5+(rand()*2-1)*Math.exp(-t*40)*0.15);}}
  // lift: a bright ascending motif
  if(m.lift){const [a,b]=m.lift;const motif=[1,1.25,1.5,2,2.5,3];const step=Math.min(0.5,(b-a)/motif.length);motif.forEach((r,k)=>tone(a+0.1+k*step,step+0.8,root*4*r,0.07,{attack:0.02,release:step*1.4,pan:0.1,vib:0.004}));}
  let peak=1e-9;for(let i=0;i<N;i++)peak=Math.max(peak,Math.abs(L[i]),Math.abs(R[i]));const g=0.89/peak;
  const buf=Buffer.alloc(44+N*4);buf.write('RIFF',0);buf.writeUInt32LE(36+N*4,4);buf.write('WAVEfmt ',8);buf.writeUInt32LE(16,16);buf.writeUInt16LE(1,20);buf.writeUInt16LE(2,22);buf.writeUInt32LE(SR,24);buf.writeUInt32LE(SR*4,28);buf.writeUInt16LE(4,32);buf.writeUInt16LE(16,34);buf.write('data',36);buf.writeUInt32LE(N*4,40);
  for(let i=0;i<N;i++){buf.writeInt16LE(Math.round(Math.max(-1,Math.min(1,L[i]*g))*32767),44+i*4);buf.writeInt16LE(Math.round(Math.max(-1,Math.min(1,R[i]*g))*32767),46+i*4);}
  fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,buf);return file;
}
