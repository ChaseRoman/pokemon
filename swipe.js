// =================================================================
// Page-turn swipe for card viewers (Pokédex card + Cards tab)
//
// Drag a card left/right and it turns like a book page, hinged on
// the edge opposite your finger. Let go past the threshold (or flick)
// and it turns over; the next card swings in from the other side.
// Otherwise it springs back. Vertical scrolling is left to the browser.
//
//   const pager = attachPageTurn(el, {
//     canMove: dir => boolean,   // dir: +1 = next, -1 = previous
//     onMove:  dir => void,      // swap in the new card's content
//   });
//   pager.flip(+1);              // animate a turn from code (arrows, keys)
// =================================================================

function attachPageTurn(el, { canMove, onMove }) {
  const TURN_OUT_MS = 170;
  const TURN_IN_MS  = 260;
  const SPRING_MS   = 220;
  const MAX_ANGLE   = 90;

  let start = null;      // { x, y, t, id }
  let dragging = false;
  let busy = false;      // mid-animation
  let suppressClick = false;

  el.classList.add('page-turn');

  // offsetWidth ignores transforms, so a half-turned card doesn't
  // report itself as narrower and speed up the turn.
  function width() {
    return el.offsetWidth || 1;
  }

  // Angle that keeps the card's free edge under the finger:
  // projected width = w * cos(angle)  =>  angle = acos(1 - |dx| / w)
  function angleFor(dx) {
    const ratio = Math.min(Math.abs(dx) / width(), 1);
    return Math.acos(1 - ratio) * (180 / Math.PI);
  }

  function setTurn(angle, dir, ms, easing) {
    // Turning to "next" hinges on the left edge, "previous" on the right
    el.style.transformOrigin = dir > 0 ? 'left center' : 'right center';
    el.style.transition = ms ? `transform ${ms}ms ${easing}, filter ${ms}ms ${easing}` : 'none';
    el.style.transform = angle ? `perspective(1400px) rotateY(${dir > 0 ? -angle : angle}deg)` : '';
    el.style.filter = angle ? `brightness(${1 - (angle / MAX_ANGLE) * 0.45})` : '';
  }

  function afterTransition(ms, fn) {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      el.removeEventListener('transitionend', onEnd);
      fn();
    };
    const onEnd = e => { if (e.target === el && e.propertyName === 'transform') finish(); };
    el.addEventListener('transitionend', onEnd);
    setTimeout(finish, ms + 60);   // fallback if transitionend never fires
  }

  function reset() {
    el.style.transition = '';
    el.style.transform = '';
    el.style.transformOrigin = '';
    el.style.filter = '';
  }

  // Finish turning the current page away, swap content, turn the new one in
  function completeTurn(dir) {
    busy = true;
    setTurn(MAX_ANGLE, dir, TURN_OUT_MS, 'ease-in');
    afterTransition(TURN_OUT_MS, () => {
      onMove(dir);
      // New page starts edge-on, hinged on the opposite side
      setTurn(MAX_ANGLE, -dir, 0);
      void el.offsetWidth;   // commit the start position before animating
      setTurn(0, -dir, TURN_IN_MS, 'cubic-bezier(0.2, 0.8, 0.3, 1)');
      afterTransition(TURN_IN_MS, () => { reset(); busy = false; });
    });
  }

  function springBack(dir) {
    busy = true;
    setTurn(0, dir, SPRING_MS, 'ease-out');
    afterTransition(SPRING_MS, () => { reset(); busy = false; });
  }

  el.addEventListener('pointerdown', e => {
    if (busy || !e.isPrimary || e.button > 0) return;
    if (e.pointerType === 'mouse') e.preventDefault();   // no text/image drag with the mouse
    start = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId };
    dragging = false;
  });

  el.addEventListener('pointermove', e => {
    if (!start || e.pointerId !== start.id) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;

    if (!dragging) {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { start = null; return; }  // vertical scroll
      if (Math.abs(dx) < 10) return;
      dragging = true;
      el.classList.add('page-turn--dragging');
      try { el.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
    }

    const dir = dx < 0 ? 1 : -1;
    // At the first/last card, resist: the page only lifts a little
    const effective = canMove(dir) ? dx : dx * 0.25;
    setTurn(Math.min(angleFor(effective), MAX_ANGLE - 1), dir, 0);
  });

  function endDrag(e, cancelled) {
    if (!start || e.pointerId !== start.id) return;
    const wasDragging = dragging;
    const dx = e.clientX - start.x;
    const dt = performance.now() - start.t;
    start = null;
    dragging = false;
    el.classList.remove('page-turn--dragging');
    if (!wasDragging) return;

    suppressClick = true;   // don't treat the end of a swipe as a tap
    setTimeout(() => { suppressClick = false; }, 0);

    const dir = dx < 0 ? 1 : -1;
    const far   = Math.abs(dx) > width() * 0.3;
    const flick = Math.abs(dx) > 30 && Math.abs(dx) / dt > 0.5;
    if (!cancelled && (far || flick) && canMove(dir)) completeTurn(dir);
    else springBack(dir);
  }

  el.addEventListener('pointerup', e => endDrag(e, false));
  el.addEventListener('pointercancel', e => endDrag(e, true));
  el.addEventListener('click', e => {
    if (suppressClick) { e.stopPropagation(); e.preventDefault(); }
  }, true);

  return {
    flip(dir) {
      if (busy || !canMove(dir)) return;
      completeTurn(dir);
    },
  };
}
