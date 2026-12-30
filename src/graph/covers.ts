import type { Post } from '../data/types';
import { store } from '../state';

const SIZE = 220;
const discs = new Map<string, HTMLCanvasElement | null>();

/** Square crops of the cover images, kept small so that drawing a hundred of them stays quick. */
export function cover(post: Post, redraw: () => void): HTMLCanvasElement | null {
  const id = post.image;
  if (!id) return null;
  if (discs.has(id)) return discs.get(id)!;
  discs.set(id, null);
  void (async () => {
    const url = await store.value?.imageUrl(id);
    if (!url) return;
    const image = new Image();
    image.src = url;
    try { await image.decode(); } catch { return; }
    const c = document.createElement('canvas');
    c.width = c.height = SIZE;
    const side = Math.min(image.naturalWidth, image.naturalHeight);
    c.getContext('2d')!.drawImage(image, (image.naturalWidth - side) / 2, (image.naturalHeight - side) * 0.25, side, side, 0, 0, SIZE, SIZE);
    // Grey, to sit with the rest of the graph. The post itself opens in full colour.
    const g = c.getContext('2d')!;
    g.globalCompositeOperation = 'saturation'; g.fillStyle = '#000'; g.fillRect(0, 0, SIZE, SIZE);
    discs.set(id, c);
    redraw();
  })();
  return null;
}
