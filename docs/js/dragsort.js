// Drag-to-reorder for a vertical list (mouse, touch and pen all use pointer events).
// Rows need data-k (their id). Works inside a CSS-scaled stage too: moves are converted to local units.
// onChange(ids) gets the new order after each drop. While a drag is running the list has data-dragging.
export function dragSort(list, onChange) {
  let d = null;
  const rows = () => [...list.querySelectorAll(":scope > [data-k]")];
  list.addEventListener("pointerdown", e => {
    const row = e.target.closest("[data-k]");
    if (!row || row.parentElement !== list || e.target.closest("button") || list.dataset.locked) return;
    e.preventDefault();
    try { row.setPointerCapture(e.pointerId); } catch {}
    const rs = rows(), boxes = rs.map(r => r.getBoundingClientRect());
    const scale = boxes[0].height / (rs[0].offsetHeight || boxes[0].height) || 1;
    const step = boxes.length > 1 ? boxes[1].top - boxes[0].top : boxes[0].height;
    d = { row, id: e.pointerId, y0: e.clientY, from: rs.indexOf(row), to: rs.indexOf(row), rs, scale, step };
    row.classList.add("dragging"); list.dataset.dragging = "1";
  });
  const move = e => {
    if (!d || e.pointerId !== d.id) return;
    const dy = e.clientY - d.y0, n = d.rs.length;
    d.to = Math.max(0, Math.min(n - 1, d.from + Math.round(dy / d.step)));
    d.rs.forEach((r, i) => {
      if (r === d.row) { r.style.transform = `translateY(${dy / d.scale}px) scale(1.03)`; return; }
      let shift = 0;
      if (d.to > d.from && i > d.from && i <= d.to) shift = -1;
      if (d.to < d.from && i < d.from && i >= d.to) shift = 1;
      r.style.transform = shift ? `translateY(${shift * d.step / d.scale}px)` : "";
    });
  };
  const end = e => {
    if (!d || e.pointerId !== d.id) return;
    const { row, from, to, rs } = d; d = null;
    rs.forEach(r => { r.style.transform = ""; });
    row.classList.remove("dragging"); delete list.dataset.dragging;
    if (to !== from) { const ref = rows().filter(r => r !== row)[to] || null; list.insertBefore(row, ref); }
    onChange(rows().map(r => r.dataset.k));
  };
  list.addEventListener("pointermove", move);
  list.addEventListener("pointerup", end);
  list.addEventListener("pointercancel", end);
}
