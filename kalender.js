'use strict';

const days = Array.from({length:24}, (_,i)=>i+1);
const key = 'winterpost:v1:' + location.pathname.replace(/index\.html$/, '');
const grid = document.querySelector('#grid');
const viewer = document.querySelector('#viewer');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
let pending = 0;
let trigger = null;
let saved = {};
try { saved = JSON.parse(localStorage.getItem(key)) || {}; } catch { saved = {}; }
const validDay = n => Number.isInteger(n) && n>=1 && n<=24;
const validOrder = Array.isArray(saved.order) && saved.order.length===24 &&
  saved.order.every(validDay) && new Set(saved.order).size===24;
function shuffle(list) {
  const result = list.slice();
  for(let i=result.length-1;i>0;i--) {
    const j = Math.floor(Math.random()*(i+1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}
const order = validOrder ? saved.order : shuffle(days);
let calendarYear = new Date().getFullYear();
function availableThrough(date = new Date()) {
  return date.getMonth() === 11 ? Math.min(date.getDate(), 24) : 0;
}
const keepProgress = saved.year === calendarYear || saved.year === undefined;
const opened = new Set(keepProgress && Array.isArray(saved.opened)
  ? saved.opened.filter(day => validDay(day) && day <= availableThrough()) : []);
const buttons = new Map();
const albums = new Map(days.map(day => [day, []]));
let activeDay = null;
let slide = 0;
let midnightTimer;

let snowOn = typeof saved.snowOn === 'boolean' ? saved.snowOn : !reducedMotion.matches;
function persist() {
  try {
    localStorage.setItem(key, JSON.stringify({year: calendarYear,order,opened:[...opened],snowOn}));
  } catch {
    document.querySelector('#storage-note').hidden = false;
  }
}
function imageSequence(name) {
  const stem = name.replace(/\.[^.]+$/, '');
  const prefix = /^(\d{2}(?:[.,_ -]+\d{2})*)(?=$|[.,_ -])/.exec(stem);
  if (!prefix) return [];
  const numbers = prefix[1].match(/\d{2}/g).map(Number);
  return numbers.includes(0) ? [] : numbers;
}
function compareSequence(a, b) {
  const length = Math.min(a.sequence.length, b.sequence.length);
  for (let i = 0; i < length; i++) {
    if (a.sequence[i] !== b.sequence[i]) return a.sequence[i] - b.sequence[i];
  }
  return a.sequence.length - b.sequence.length || a.name.localeCompare(b.name, 'de');
}
function hasCover(album) {
  return album[0]?.sequence.length === 1 && album[0].sequence[0] === 1;
}
function formatTitle(text) {
  const fragment = document.createDocumentFragment();
  const tags = {'~~':'del', '**':'strong', '__':'strong', '*':'em', '_':'em'};
  const marks = /(~~|\*\*|__|\*|_)(?=\S)(.+?)(?<=\S)\1/gu;
  let start = 0;
  for (const match of text.matchAll(marks)) {
    fragment.append(text.slice(start, match.index));
    const formatted = document.createElement(tags[match[1]]);
    formatted.append(formatTitle(match[2]));
    fragment.append(formatted);
    start = match.index + match[0].length;
  }
  fragment.append(text.slice(start));
  return fragment;
}
async function showDayTitle(day) {
  const folder = String(day).padStart(2, '0');
  const heading = document.querySelector('#modal-title');
  const fallback = day + '. Dezember';
  heading.replaceChildren(formatTitle(lokaleTitel[folder]?.trim() || fallback));
  if (location.protocol === 'file:') return;
  try {
    const response = await fetch('assets/tuerchen/'+folder+'/titel.txt', {cache:'no-cache'});
    if (response.ok) {
      const title = (await response.text()).trim();
      if (activeDay === day) heading.replaceChildren(formatTitle(title || fallback));
    }
  } catch { /* Bei fehlender Verbindung bleibt der lokale Titel sichtbar. */ }
}
async function loadAlbums() {
  let paths = lokaleBildpfade;
  if (location.protocol !== 'file:') {
    try {
      const response = await fetch('bilderliste.json', {cache:'no-cache'});
      if (response.ok) {
        const manifest = await response.json();
        if (Array.isArray(manifest)) paths = manifest;
      }
    } catch { /* Statische Vorschau ohne Jekyll verwendet die lokale Bilderliste. */ }
  }
  const optimized = new Map(Object.entries(typeof webFotos === 'undefined' ? {} : webFotos)
    .map(([path, photo]) => [path.normalize('NFC'), photo]));
  for (const path of paths) {
    const match = /^\/assets\/tuerchen\/(\d{2})\/([^.\/][^/]*\.(?:jpe?g|jfif|png|webp|gif|avif|bmp|svg))$/i.exec(path);
    if (!match) continue;
    const day = Number(match[1]);
    if (!validDay(day)) continue;
    const name = match[2];
    albums.get(day).push({
      name, sequence:imageSequence(name), web:optimized.get(path.normalize('NFC')),
      src:'assets/tuerchen/'+match[1]+'/'+encodeURIComponent(name)
    });
  }
  for (const [day, album] of albums) {
    const numbered = album.filter(photo => photo.sequence.length).sort(compareSequence);
    const others = album.filter(photo => !photo.sequence.length);
    albums.set(day, numbered.concat(shuffle(others)));
  }
}
function updateCounter() {
  const count = [...buttons.values()].filter(button => button.classList.contains('opened')).length;
  document.querySelector('#counter').textContent = count+' von 24 geöffnet';
  document.querySelector('progress').value = count;
}
function paintDoor(button, day, limit) {
  const isLocked = day > limit;
  const album = albums.get(day);
  const isOpen = !isLocked && opened.has(day) && hasCover(album);
  button.disabled = isLocked || !hasCover(album);
  button.classList.toggle('opened', isOpen);
  if (isOpen) button.style.setProperty('--photo','url("'+(album[0].web?.thumb || album[0].src)+'")');
  else button.style.removeProperty('--photo');
  button.querySelector('use').setAttribute('href', isLocked ? '#schloss' : button.dataset.motif);
  const hint = isLocked ? 'ab '+day+'. Dezember' : !album.length ? 'noch keine Bilder' : !hasCover(album) ? 'Startbild 01 fehlt' : isOpen ? 'Bilder erneut ansehen' : 'öffnen';
  button.title = 'Türchen '+day+' · '+hint;
  button.setAttribute('aria-label', button.title);
}
function refreshCalendar() {
  const now = new Date();
  const limit = availableThrough(now);
  if (calendarYear !== now.getFullYear()) {
    calendarYear = now.getFullYear();
    opened.clear();
    persist();
  }
  if (activeDay !== null && activeDay > limit) {
    clearTimeout(pending);
    activeDay = null;
    if (viewer.open) viewer.close();
  }
  for (const [day, button] of buttons) paintDoor(button, day, limit);
  updateCounter();
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()+1);
  clearTimeout(midnightTimer);
  midnightTimer = setTimeout(refreshCalendar, midnight.getTime()-now.getTime()+30);
}
function sparkle(button) {
  const sparks = document.createElement('span');
  sparks.className = 'sparks';
  sparks.setAttribute('aria-hidden','true');
  for(let i=0;i<15;i++) {
    const a=2*Math.PI*i/15, r=.45+Math.random()*.38;
    const star=document.createElement('i');
    star.textContent='✦';
    star.style.setProperty('--x', Math.cos(a)*r*button.offsetWidth+'px');
    star.style.setProperty('--y', Math.sin(a)*r*button.offsetHeight+'px');
    star.style.setProperty('--size',(8+Math.random()*10)+'px');
    sparks.append(star);
  }
  button.append(sparks);
  button.classList.add('flare');
  setTimeout(()=>{sparks.remove();button.classList.remove('flare');},850);
}
const picture = document.querySelector('#picture');
const previous = document.querySelector('#prev');
const next = document.querySelector('#next');
const original = document.querySelector('#original');
let upcoming = null;
let direction = 1;

function setPhotoSource(image, photo) {
  if (photo.web) {
    const {width, height, versions} = photo.web;
    // Das Dialogbild wird durch Bildschirmbreite und verfügbare Höhe begrenzt.
    const ratio = width / height;
    image.sizes = 'min(96vw, 960px, max(1px, calc((96dvh - 8.5rem) * '+ratio+')))';
    image.srcset = versions.map(version => version.src+' '+version.width+'w').join(', ');
    image.src = versions[versions.length-1].src;
  } else {
    image.removeAttribute('srcset');
    image.removeAttribute('sizes');
    image.src = photo.src;
  }
}
function displaySlide(index) {
  const album = albums.get(activeDay);
  if (!album || index < 0 || index >= album.length) return;
  direction = index < slide && index !== 0 ? -1 : 1;
  slide = index;
  const photo = album[index];
  picture.hidden = false;
  document.querySelector('#photo-error').hidden = true;
  picture.alt = 'Türchen '+activeDay+', Bild '+(index+1)+' von '+album.length;
  original.href = photo.src;
  if (photo.web) {
    viewer.style.setProperty('--photo-ratio', photo.web.width / photo.web.height);
    picture.width = photo.web.width;
    picture.height = photo.web.height;
  } else {
    viewer.style.removeProperty('--photo-ratio');
    picture.removeAttribute('width');
    picture.removeAttribute('height');
  }
  setPhotoSource(picture, photo);
  document.querySelector('#position').textContent = 'Bild '+(index+1)+' von '+album.length;
  document.querySelector('#gallery-nav').hidden = album.length < 2;
  previous.disabled = index === 0;
  next.disabled = index === album.length-1;
}
picture.addEventListener('load', () => {
  const album = albums.get(activeDay);
  if (!album) return;
  if (!album[slide].web && picture.naturalWidth && picture.naturalHeight) {
    viewer.style.setProperty('--photo-ratio', picture.naturalWidth / picture.naturalHeight);
  }
  const neighbor = album[slide + direction];
  if (neighbor && !navigator.connection?.saveData) {
    upcoming = new Image();
    upcoming.fetchPriority = 'low';
    setPhotoSource(upcoming, neighbor);
  }
});
picture.addEventListener('error', () => {
  const photo = albums.get(activeDay)?.[slide];
  if (photo && picture.hasAttribute('srcset')) {
    picture.removeAttribute('srcset');
    picture.removeAttribute('sizes');
    picture.src = photo.src;
    return;
  }
  viewer.style.removeProperty('--photo-ratio');
  picture.hidden = true;
  document.querySelector('#photo-error').hidden = false;
});
previous.addEventListener('click', () => displaySlide(slide-1));
next.addEventListener('click', () => displaySlide(slide+1));
viewer.addEventListener('keydown', event => {
  if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    event.preventDefault();
    displaySlide(slide + (event.key === 'ArrowLeft' ? -1 : 1));
  }
});
function reveal(day, button) {
  refreshCalendar();
  if (button.disabled) return;
  clearTimeout(pending);
  const fresh = !opened.has(day);
  if (fresh) {
    opened.add(day);
    paintDoor(button, day, availableThrough());
    updateCounter();
    persist();
    if (!reducedMotion.matches) sparkle(button);
  }
  activeDay = day;
  showDayTitle(day);
  trigger = button;
  document.querySelector('#modal-day').textContent = 'Türchen '+String(day).padStart(2,'0');
  displaySlide(0);
  pending = setTimeout(() => {
    refreshCalendar();
    if (activeDay === day && !viewer.open) viewer.showModal();
  }, fresh && !reducedMotion.matches ? 120 : 0);
}
async function startCalendar() {
  await loadAlbums();
  const motifs = ['funkeln','flocke','tanne','mond'];
  order.forEach((day,i) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'door';
    button.dataset.motif = '#'+motifs[(i+Math.floor(i/6))%motifs.length];
    button.setAttribute('aria-haspopup','dialog');
    button.innerHTML = '<span class="num">'+day+'</span><svg class="door-icon" aria-hidden="true"><use/></svg>';
    button.addEventListener('click', () => reveal(day, button));
    buttons.set(day,button);
    grid.append(button);
  });
  refreshCalendar();
  persist();
}
window.addEventListener('pageshow', refreshCalendar);
document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshCalendar(); });
startCalendar();
document.querySelector('#close').addEventListener('click',()=>viewer.close());
viewer.addEventListener('click',event=>{
  if(event.target!==viewer) return;
  const r=viewer.getBoundingClientRect();
  if(event.clientX<r.left || event.clientX>r.right || event.clientY<r.top || event.clientY>r.bottom) viewer.close();
});
viewer.addEventListener('close', () => {
  activeDay = null;
  upcoming = null;
  trigger?.focus({preventScroll:true});
});

const canvas=document.querySelector('#snow');
const ctx=canvas.getContext('2d');
const toggle=document.querySelector('#snow-toggle');
let width=0,height=0,flakes=[],frame=0,last=0;
function fitSnow() {
  width=window.innerWidth;
  height=window.innerHeight;
  const scale=Math.min(window.devicePixelRatio || 1,2);
  canvas.width=Math.round(width*scale);
  canvas.height=Math.round(height*scale);
  ctx.setTransform(scale,0,0,scale,0,0);
  flakes=Array.from({length:Math.min(120,Math.round(width*height/8200))},()=>({
    x:Math.random()*width,y:Math.random()*height,r:.55+Math.random()*1.55,
    speed:14+Math.random()*27,phase:Math.random()*Math.PI*2,alpha:.25+Math.random()*.48
  }));
}
function snowfall(now) {
  const dt=last?Math.min((now-last)/1000,.06):0;
  last=now;
  ctx.clearRect(0,0,width,height);
  for(const f of flakes) {
    f.y+=f.speed*dt;
    f.x+=(2+Math.sin(now/2200+f.phase)*8)*dt;
    if(f.y>height+3){f.y=-3;f.x=Math.random()*width;}
    if(f.x>width+3) f.x=-3;
    ctx.beginPath();
    ctx.fillStyle='rgba(248,250,255,'+f.alpha+')';
    ctx.arc(f.x,f.y,f.r,0,Math.PI*2);
    ctx.fill();
  }
  frame=requestAnimationFrame(snowfall);
}
function syncSnow() {
  cancelAnimationFrame(frame);
  last=0;
  toggle.setAttribute('aria-pressed',String(snowOn));
  ctx.clearRect(0,0,width,height);
  if(snowOn&&!document.hidden) frame=requestAnimationFrame(snowfall);
}
toggle.addEventListener('click',()=>{snowOn=!snowOn;persist();syncSnow();});
document.addEventListener('visibilitychange',syncSnow);
window.addEventListener('resize',fitSnow);
fitSnow();
syncSnow();
