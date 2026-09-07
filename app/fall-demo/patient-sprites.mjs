// Fictional illustration identities, not classifications of camera footage.
const rosters={6:[0,2,4,6,9,11],4:[1,3,5,7],2:[12,14],1:[16]};
export function patientRoster(count){if(!rosters[count])throw Error('지원하지 않는 병실');return rosters[count].map((face,i)=>({id:`demo-${face}`,face,gender:count===4?'여성':'남성',bed:i+1}));}
export const poseCrops=[[165,0,245,414],[520,10,490,380],[70,402,435,342],[557,402,460,360],[170,710,240,450],[520,767,490,380],[35,1156,478,380],[555,1162,460,370]];
const faceCrops=[[48,30,246,255],[351,33,251,263],[646,62,246,229],[961,46,242,247],[41,334,250,264],[342,335,255,271],[642,350,254,261],[954,348,241,260],[38,637,248,271],[346,676,233,231],[654,656,253,251],[964,654,235,257],[43,953,247,263],[342,951,256,268],[647,972,252,246],[966,965,246,256]];
// Head centers in the original pose atlas. Rendering is illustrative only.
const heads=[[314,56,88,100,-.28],[930,78,95,92,0],[430,459,86,91,1.05],[946,450,89,92,1.05],[270,754,87,94,-.28],[932,815,92,90,0],[469,1230,91,93,1.05],[954,1227,87,93,1.05]];
export function makePatientSprites(body,faces,count){
 return patientRoster(count).map(person=>poseCrops.map(([sx,sy,sw,sh],pose)=>{
  const canvas=document.createElement('canvas');canvas.width=sw;canvas.height=sh;const ctx=canvas.getContext('2d');
  ctx.drawImage(body,sx,sy,sw,sh,0,0,sw,sh);
  const [hx,hy,hw,hh,angle]=heads[pose],x=hx-sx,y=hy-sy;
  ctx.save();ctx.globalCompositeOperation='destination-out';ctx.beginPath();ctx.ellipse(x,y,hw*.49,hh*.47,0,0,Math.PI*2);ctx.fill();ctx.restore();
  const [fx,fy,fw,fh]=faceCrops[person.face];ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.drawImage(faces,fx,fy,fw,fh,-hw/2,-hh/2,hw,hh);ctx.restore();return canvas;
 }));
}
