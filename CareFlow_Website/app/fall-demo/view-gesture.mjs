export function viewAfterDrag(view, dx, dy) {
  if (!Number.isFinite(dx) || !Number.isFinite(dy) || Math.hypot(dx, dy) < 24) return view;
  if (Math.abs(dy) > Math.abs(dx)) return dy < 0 ? 'ceiling' : view === 'ceiling' ? 'side' : view;
  const views = ['side', 'ceiling', 'side-reverse'];
  const index = views.indexOf(view);
  if (index < 0) return view;
  return views[(index + (dx < 0 ? 1 : 2)) % views.length];
}
