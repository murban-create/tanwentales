// Die Kette folgt dem Rahmen auch dann, wenn der Kalender auf vier Spalten wechselt.
(() => {
  const svg = document.querySelector('.garland');
  const ns = 'http://www.w3.org/2000/svg';
  function element(tag, attributes, parent) {
    const node = document.createElementNS(ns, tag);
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
    parent.append(node);
    return node;
  }
  function draw() {
    const { width: w, height: h } = svg.getBoundingClientRect();
    if (!w || !h) return;
    svg.replaceChildren();
    svg.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
    const defs = element('defs', {}, svg);
    const halo = element('radialGradient', {id:'lamp-glow'}, defs);
    for (const [offset, opacity] of [['0%',.92],['25%',.6],['58%',.18],['100%',0]]) {
      element('stop', {offset, 'stop-color':'#ffd788','stop-opacity':opacity}, halo);
    }
    const swags = w < 600 ? 3 : 5;
    const points = [];
    // Clockwise around the picture, with slack between the upper hooks.
    for (let i=0;i<=150;i++) {
      const t=i/150;
      points.push([7+(w-14)*t,6+12*Math.abs(Math.sin(t*swags*Math.PI))**1.25]);
    }
    for (let i=1;i<=80;i++) {
      const t=i/80;
      points.push([w-7-3*Math.sin(4*Math.PI*t),6+(h-12)*t]);
    }
    for (let i=1;i<=140;i++) {
      const t=i/140;
      points.push([w-7-(w-14)*t,h-11+4*Math.sin(t*swags*Math.PI)**2]);
    }
    for (let i=1;i<=80;i++) {
      const t=i/80;
      points.push([7+3*Math.sin(4*Math.PI*t),h-7-(h-13)*t]);
    }
    const cord=element('path',{d:'M'+points.map(p=>p.join(',')).join(' L')+' Z',fill:'none',stroke:'#3c3836','stroke-width':1.7},svg);
    const length=cord.getTotalLength(), count=Math.round(length/(w<600?31:38));
    for(let i=0;i<count;i++){
      const pt=cord.getPointAtLength(length*(i+.45)/count);
      const side=pt.y>25&&pt.y<h-20;
      const angle=side?(pt.x>w/2?58:-58):pt.y>h/2?165:0;
      const holder=element('g',{transform:'translate('+pt.x+' '+pt.y+') rotate('+(angle+12*Math.sin(i*1.7))+')'},svg);
      element('path',{d:'M0 0v3',stroke:'#463c30','stroke-width':2.8},holder);
      const bulb=element('g',{class:'lamp',style:'--duration:'+(2.6+(i%6)*.43)+'s;--delay:-'+(i*.83%5)+'s'},holder);
      element('circle',{cy:5,r:13,fill:'url(#lamp-glow)'},bulb);
      element('ellipse',{cy:5.5,rx:2.4,ry:3.7,fill:'#fff0c1'},bulb);
      element('ellipse',{cy:5,rx:1,ry:2.3,fill:'#fffcdf'},bulb);
    }
  }
  new ResizeObserver(draw).observe(svg);
})();
