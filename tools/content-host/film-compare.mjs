// Two exports of the same synthetic film, side by side (#728): the pictures decoded from each MP4
// hold what the film shows, in its colours, and agree with each other; the sound handed to the
// encoder is the same to the sample, and the old Web Audio way gives it too.
import {readFile,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {bgra,pngPixels} from '../png-pixels.mjs'

// Flat places of the 320 by 180 picture (the film is 160 by 90, drawn twice over): where they are
// in the first and in the last frame, and the colour film-fixture.js gives them. A wrong colour
// matrix between encoding and decoding moves these by more than what is allowed here. Each point is
// well inside its patch: an edge mixes its colours with the neighbour's, by as much as the encoder
// likes (10 of 255 three pixels in, on a cloud Mac).
const patches=[
  {name:'内嵌视频的绿底',rgb:[33,148,107],at:{0:[240,132],29:[240,132]}},
  {name:'内嵌视频的黄条',rgb:[255,191,55],at:{0:[212,132],29:[270,132]}},
  {name:'逐帧移动的红点',rgb:[239,101,72],at:{0:[36,148],29:[152,148]}},
]
const near=10

// The mean colour, red first, of the 4 by 4 pixels around a point of a picture in Electron's order.
function colourAt(pixels,width,[x,y]){
  const sum=[0,0,0]
  for(let row=y-2;row<y+2;row++)for(let column=x-2;column<x+2;column++){
    const at=(row*width+column)*4
    for(let channel=0;channel<3;channel++)sum[channel]+=pixels[at+2-channel]
  }
  return sum.map(value=>Math.round(value/16))
}

export async function compareFilms(directory){
  const results=[],pcm=[]
  const read=name=>readFile(join(directory,name))
  const [first,repeat]=await Promise.all(['first','repeat'].map(async mode=>JSON.parse(await read(mode+'.json'))))
  if(first.frames.length!==30||JSON.stringify(first.frames)!==JSON.stringify(repeat.frames))throw new Error('帧数或时间戳改变')
  const colours=[]
  for(let index=0;index<30;index++){
    const images=await Promise.all(['first','repeat'].map(async mode=>pngPixels(await read(mode+'-frame-'+index+'.png'))))
    if(images.some(image=>image.width!==320||image.height!==180))throw new Error('输出帧尺寸改变')
    const [a,b]=images.map(bgra);let changed=0,total=0,red=0,green=0,yellow=0,yellowX=0,title=0,star=0,background=0
    for(let pixel=0;pixel<a.length;pixel+=4){
      let max=0
      for(let channel=0;channel<4;channel++){const delta=Math.abs(a[pixel+channel]-b[pixel+channel]);total+=delta;max=Math.max(max,delta)}
      if(max>8)changed++
      if(a[pixel+2]>180&&a[pixel+1]<150)red++
      if(a[pixel+1]>100&&a[pixel+2]<90)green++
      const x=(pixel/4)%320,y=Math.floor(pixel/4/320)
      if(x>=200&&x<296&&y>=100&&y<164&&a[pixel+2]>180&&a[pixel+1]>130&&a[pixel]<100){yellow++;yellowX+=x}
      if(x>=78&&x<300&&y>=20&&y<80&&a[pixel+2]>210&&a[pixel+1]>210&&a[pixel]>210)title++
      if(x>=24&&x<76&&y>=14&&y<65&&a[pixel+2]>180&&a[pixel+1]>120&&a[pixel]<180)star++
      if(a[pixel]>a[pixel+2]+30)background++
    }
    const ratio=changed/(a.length/4),mean=total/a.length
    if(ratio>.01||mean>.5)throw new Error('帧像素差异超限 '+index+' '+ratio+' '+mean)
    if(red<200||green<1000)throw new Error('动画或内嵌视频未出现 '+index+' '+red+' '+green)
    if(yellow<200)throw new Error('内嵌视频黄色条缺失 '+index)
    if(title<100||star<60||background<20000)throw new Error('字体、伪元素或背景缺失 '+index+' '+title+' '+star+' '+background)
    for(const {name,rgb,at} of patches)if(at[index]){
      const seen=colourAt(a,320,at[index]),off=Math.max(...seen.map((value,channel)=>Math.abs(value-rgb[channel])))
      if(off>near)throw new Error(`颜色偏了：第 ${index} 帧${name}应为 ${rgb}，实为 ${seen}`)
      colours.push({index,name,expected:rgb,seen,off})
    }
    results.push({index,changedPixels:changed,ratio,mean,red,green,title,star,background,videoYellowCenter:yellowX/yellow})
  }
  if(results.at(-1).videoYellowCenter-results[0].videoYellowCenter<40)throw new Error('内嵌视频没有随逐帧时间解码')
  if((await read('first-frame-0.png')).equals(await read('first-frame-29.png'))|| (await read('repeat-frame-0.png')).equals(await read('repeat-frame-29.png')))throw new Error('影片没有逐帧变化')
  for(let channel=0;channel<2;channel++){
    const [a,b]=await Promise.all(['first','repeat'].map(mode=>read(mode+'-pcm-'+channel+'.f32')))
    if(a.length!==48000*4||b.length!==a.length)throw new Error('PCM长度改变')
    let max=0,energy=0,pre=0,pulse=0
    for(let offset=0;offset<a.length;offset+=4){const sample=a.readFloatLE(offset);max=Math.max(max,Math.abs(sample-b.readFloatLE(offset)));energy+=sample*sample;if(offset<4800*4)pre+=sample*sample;if(offset>=24000*4&&offset<28800*4)pulse+=sample*sample}
    if(max!==0||energy<=1||pulse<=pre*1.5)throw new Error('PCM不一致或音乐/音效缺失 '+max+' '+energy+' '+pre+' '+pulse)
    pcm.push({channel,samples:48000,maxAbsoluteDifference:max,energy,pre,pulse})
  }
  if((await read('first-pcm-0.f32')).equals(await read('first-pcm-1.f32')))throw new Error('立体声音轨未保留不同的左右声道')
  const legacy=[]
  for(let channel=0;channel<2;channel++){
    const [a,b,reference]=await Promise.all(['first-legacy','repeat-legacy','first'].map(mode=>read(mode+'-pcm-'+channel+'.f32')))
    if(a.length!==48000*4||!a.equals(b)||!a.equals(reference))throw new Error('旧Web Audio音轨与现代renderAudio结果不一致')
    legacy.push({channel,samples:48000,maxAbsoluteDifference:0})
  }
  const report={
    tolerance:{channelDelta:8,maxChangedRatio:.01,maxMeanAbsoluteDifference:.5,pcmMaxAbsoluteDifference:0,colour:near},
    results,colours,pcm,legacy,file:first.artifacts.file,decoded:first.artifacts.decoded,
    elapsed:{first:first.artifacts.elapsed,repeat:repeat.artifacts.elapsed,ratio:repeat.artifacts.elapsed/first.artifacts.elapsed},
    slow:{first:first.artifacts.slow,repeat:repeat.artifacts.slow},slowAudio:{first:first.artifacts.slowAudio,repeat:repeat.artifacts.slowAudio},
    failures:repeat.artifacts.failures,phaseFailures:repeat.artifacts.phaseFailures,
  }
  await writeFile(join(directory,'report.json'),JSON.stringify(report,null,2))
  return report
}
