export type ToastKind = 'success' | 'error' | 'info';
export type ToastItem = { id: number; message: string; kind: ToastKind };

let seq = 0;
let items: ToastItem[] = [];
const listeners = new Set<(items: ToastItem[]) => void>();

function emit() {
  for (const fn of listeners) fn([...items]);
}

export function dismissToast(id: number) {
  items = items.filter((t) => t.id !== id);
  emit();
}

export function toast(message: string, kind: ToastKind = 'success', duration = 3200) {
  const item = { id: ++seq, message, kind };
  items = [...items, item];
  emit();
  if (duration > 0) window.setTimeout(() => dismissToast(item.id), duration);
  return item.id;
}

export function subscribeToasts(fn: (items: ToastItem[]) => void) {
  listeners.add(fn);
  fn([...items]);
  return () => listeners.delete(fn);
}
