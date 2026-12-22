import { createCar } from './car3d.js';

const still = matchMedia('(prefers-reduced-motion: reduce)');
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/* Cover: the car turns a little with the pointer. */
async function cover() {
  const root = document.querySelector('.cover'), canvas = root.querySelector('.cover-car');
  let car;
  try { car = await createCar(canvas); } catch (e) { console.info('3D cover off, showing the photo:', e.message); return; }
  canvas.addEventListener('carlost', () => root.classList.remove('is-3d'));

  const title = root.querySelector('.cover-title'), copy = root.querySelector('.cover-copy');
  const place = () => {
    const w = root.clientWidth, h = root.clientHeight;
    if (w > 700) return { x: w * .738, y: h * .585, scale: Math.min(h * .78 / 1512, w * .5 / 1420) };
    // On a phone the car and its mat fit between the title and the words below.
    const top = title.offsetTop + title.offsetHeight, end = copy.offsetTop - 14;
    const scale = Math.min(w * .68 / 1420, (end - top + 34) / 2160);
    return { x: w * .585, y: end - 1342 * scale, scale };
  };
  let at = place();
  const aim = { yaw: 0, pitch: 0 }, now = { yaw: 0, pitch: 0 };
  const start = performance.now(), DRIVE_IN = 1500;
  let seen = true, last = 0, raf = 0;

  const frame = (t) => {
    raf = 0;
    const dt = Math.min((t - last) / 1000 || .016, .05); last = t;
    const k = still.matches ? 1 : 1 - Math.exp(-dt * 5);
    now.yaw += (aim.yaw - now.yaw) * k; now.pitch += (aim.pitch - now.pitch) * k;
    const p = still.matches ? 1 : clamp((t - start) / DRIVE_IN, 0, 1), ease = 1 - (1 - p) ** 3;
    const roll = still.matches ? 0 : clamp(scrollY / root.clientHeight, 0, 1);
    car.draw({ ...at, yaw: now.yaw - roll * .12, pitch: now.pitch + roll * .05, drive: (ease - 1) * .55 });
    if (p < 1 || Math.abs(aim.yaw - now.yaw) + Math.abs(aim.pitch - now.pitch) > .0004) ask();
  };
  const ask = () => { if (!raf && seen) raf = requestAnimationFrame(frame); };

  addEventListener('pointermove', (e) => {
    if (!seen || still.matches) return;
    const w = innerWidth, h = innerHeight;
    aim.yaw = clamp((e.clientX / w - .5) * 2, -1, 1) * .12;
    aim.pitch = clamp((e.clientY / h - .5) * 2, -1, 1) * -.045;
    ask();
  }, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => { aim.yaw = aim.pitch = 0; ask(); });
  addEventListener('scroll', ask, { passive: true });
  new ResizeObserver(() => { at = place(); ask(); }).observe(root);
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; ask(); }).observe(root);

  document.fonts?.ready.then(() => { at = place(); ask(); });
  frame(performance.now());
  root.classList.add('is-3d');
}
cover();

/* Videos play while on screen, and can always be stopped. */
for (const box of document.querySelectorAll('.player')) {
  const v = box.querySelector('video'), b = box.querySelector('.play');
  let held = still.matches;
  const show = () => { b.textContent = v.paused ? '재생' : '멈춤'; b.setAttribute('aria-label', v.paused ? '영상 재생' : '영상 멈춤'); };
  v.addEventListener('play', show); v.addEventListener('pause', show);
  b.addEventListener('click', () => { if (v.paused) { held = false; v.play().catch(show); } else { held = true; v.pause(); } });
  new IntersectionObserver(([e]) => { if (!e.isIntersecting) v.pause(); else if (!held) v.play().catch(show); }, { threshold: .35 }).observe(v);
}

/* Contact */
const copy = document.getElementById('copy'), say = document.getElementById('copy-say');
copy.addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(copy.dataset.mail); say.textContent = '메일 주소를 복사했습니다.'; }
  catch { say.textContent = '복사하지 못했습니다. 위 주소를 길게 누르거나 선택해서 복사해 주세요.'; }
});
