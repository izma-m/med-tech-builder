const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const calm=matchMedia('(prefers-reduced-motion:reduce)').matches;
/* header + mobile menu */
addEventListener('scroll',()=>$('header').classList.toggle('s',scrollY>30),{passive:true});
$('#menu').onclick=e=>{const o=$('#nav').classList.toggle('open');e.currentTarget.setAttribute('aria-expanded',o)};
$$('#nav a').forEach(a=>a.onclick=()=>$('#nav').classList.remove('open'));
/* reveal + count-up */
$$('.proof h2,.lead,.stat,.about>*,.of,.pcopy,.mock,.card,.contribute>*,.offers h2,.content h2').forEach(e=>e.classList.add('rv'));
const io=new IntersectionObserver(es=>es.forEach(e=>{if(!e.isIntersecting)return;e.target.classList.add('in');io.unobserve(e.target);
 const n=e.target.querySelector('[data-n]');if(n){const t=+n.dataset.n,t0=performance.now();(function f(now){const p=Math.min((now-t0)/1400,1);n.textContent=Math.round(t*(1-Math.pow(1-p,3)));if(p<1&&!calm)requestAnimationFrame(f);else n.textContent=t})(t0)}}),{threshold:.2});
$$('.rv').forEach(e=>io.observe(e));
/* hero photocards: pointer parallax + scroll drift */
const cs=$$('.pc');let mx=0,my=0;
if(!calm&&matchMedia('(hover:hover)').matches)addEventListener('pointermove',e=>{mx=e.clientX/innerWidth-.5;my=e.clientY/innerHeight-.5;cs.forEach(c=>{const d=+c.dataset.d;c.style.setProperty('--x',mx*-28*d+'px');c.style.setProperty('--y',my*-22*d+scrollY*-.08*d+'px')})});
addEventListener('scroll',()=>{if(calm||scrollY>innerHeight)return;cs.forEach(c=>c.style.setProperty('--y',my*-22*c.dataset.d+scrollY*-.12*c.dataset.d+'px'))},{passive:true});
/* 3D tilt */
$$('.tilt').forEach(t=>{const r0=t.style.transform;t.onpointermove=e=>{const b=t.getBoundingClientRect(),x=(e.clientX-b.left)/b.width-.5,y=(e.clientY-b.top)/b.height-.5;t.style.transform=`perspective(800px) rotateY(${x*16}deg) rotateX(${-y*16}deg)`};t.onpointerleave=()=>t.style.transform=''});
/* guided steps demo */
let st=0;if(!calm)setInterval(()=>{const s=$$('#steps span');s.forEach(x=>x.classList.remove('on'));s[st=(st+1)%3].classList.add('on')},1600);
/* sign up (dummy for now: nothing is sent or stored) */
const APP_URL='app/index.html'; // where people land after signing up
$('#form').onsubmit=e=>{e.preventDefault();const d=new FormData(e.target),m=$('#msg');
 if(d.get('company'))return;
 if(!d.get('name').trim()||!/^\S+@\S+\.\S+$/.test(d.get('email'))){m.textContent='Add your name and a valid email to sign up.';return}
 m.textContent='You\'re in. Opening the simulator…';
 /* the app reads this to greet them by name; it stays in this browser */
 try{const k='simie.settings.v1',p=JSON.parse(localStorage.getItem(k)||'{}');localStorage.setItem(k,JSON.stringify({...p,name:d.get('name').trim(),email:d.get('email').trim()}))}catch(_){}
 setTimeout(()=>location.href=APP_URL,900)};
