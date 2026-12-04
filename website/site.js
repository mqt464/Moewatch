const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
const ease='cubic-bezier(0.23, 1, 0.32, 1)';
for(const gallery of document.querySelectorAll('[data-gallery]')){
  const buttons=[...gallery.querySelectorAll('[data-slide]')];
  const stage=gallery.querySelector('.gallery-stage');
  let index=0,manualPause=reducedMotion.matches,inView=false,focused=false,generation=0,progress;
  buttons.forEach(button=>{const track=document.createElement('span');track.className='dot-track';track.innerHTML='<span class="dot-fill"></span>';button.append(track);});
  function sync(){
    const paused=manualPause||!inView||focused||document.hidden;
    if(progress){if(paused)progress.pause();else progress.play();}
  }
  function startTimer(){
    progress?.cancel();
    const fill=buttons[index].querySelector('.dot-fill');
    progress=fill.animate([{transform:'scaleX(0)'},{transform:'scaleX(1)'}],{duration:7000,easing:'linear',fill:'forwards'});
    progress.onfinish=()=>{void show((index+1)%buttons.length);};
    sync();
  }
  async function show(next,keyboard=false){
    const ticket=++generation;
    progress?.pause();
    const image=new Image();image.src=`assets/${buttons[next].dataset.slide}.png`;image.alt=buttons[next].getAttribute('aria-label');image.width=1600;image.height=900;
    try{await image.decode();}catch{if(ticket===generation)sync();return;}
    if(ticket!==generation)return;
    const previous=stage.lastElementChild;
    stage.getAnimations({subtree:true}).forEach(animation=>animation.cancel());
    stage.replaceChildren(previous,image);
    if(!reducedMotion.matches&&!keyboard){
      const animation=image.animate([{opacity:0},{opacity:1}],{duration:220,easing:ease});
      animation.finished.then(()=>{if(ticket===generation)stage.replaceChildren(image);}).catch(()=>{});
    }else stage.replaceChildren(image);
    index=next;buttons.forEach((button,i)=>button.setAttribute('aria-pressed',String(i===index)));startTimer();
  }
  buttons.forEach((button,i)=>button.addEventListener('click',event=>{focused=event.detail===0&&button.matches(':focus-visible');void show(i,event.detail===0);}));
  gallery.addEventListener('focusin',event=>{focused=event.target.matches(':focus-visible');sync();});
  gallery.addEventListener('focusout',event=>{if(!gallery.contains(event.relatedTarget)){focused=false;sync();}});
  gallery.querySelector('.dots').setAttribute('aria-description','Press Space to pause or resume automatic image changes.');
  gallery.querySelector('.dots').addEventListener('keydown',event=>{if(event.code==='Space'){event.preventDefault();manualPause=!manualPause;focused=false;sync();}});
  document.addEventListener('visibilitychange',sync);
  reducedMotion.addEventListener('change',event=>{if(event.matches)manualPause=true;sync();});
  new IntersectionObserver(entries=>{inView=entries[0].isIntersecting;sync();},{threshold:.35}).observe(gallery);
  startTimer();
}
// One entrance per group; the rows stay together and remain usable during arrival.
const reveal=new IntersectionObserver(entries=>{for(const entry of entries){if(!entry.isIntersecting)continue;reveal.unobserve(entry.target);entry.target.animate(reducedMotion.matches?[{opacity:.5},{opacity:1}]:[{opacity:0,transform:'translateY(12px)'},{opacity:1,transform:'translateY(0)'}],{duration:500,easing:ease});}},{threshold:.15});
document.querySelectorAll('.features').forEach(group=>reveal.observe(group));
function element(tag,text){const node=document.createElement(tag);node.textContent=text;return node;}
const container=document.getElementById('releases');
try{
  const response=await fetch('releases.json',{cache:'no-cache'});if(!response.ok)throw Error('Release list unavailable');
  const releases=await response.json();const installer=releases[0].assets.find(asset=>asset.name.endsWith('-setup.exe'));
  const version=document.getElementById('current-version');if(version)version.textContent=releases[0].version;
  document.querySelectorAll('.latest').forEach(link=>link.href=installer?.url||releases[0].url);
  if(container){container.replaceChildren();for(const release of releases){
    const setup=release.assets.find(asset=>asset.name.endsWith('-setup.exe'));if(!setup)continue;
    const row=element('article','');row.className='release';row.append(element('h2',release.version));
    const download=element('a',setup.name);download.href=setup.url;download.setAttribute('aria-label',`Download ${setup.name}`);row.append(download);
    const date=element('time',new Date(release.date).toLocaleDateString('en-AU',{day:'numeric',month:'short',year:'numeric'}));date.dateTime=release.date;row.append(date);container.append(row);
  }container.animate([{opacity:0},{opacity:1}],{duration:220,easing:ease});}
}catch{if(container){container.replaceChildren(element('p','Downloads unavailable.'));const link=element('a','GitHub releases');link.href='https://github.com/mqt464/Moewatch/releases';container.append(link);}}
