const still = matchMedia('(prefers-reduced-motion: reduce)');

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
