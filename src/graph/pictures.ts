import type { Post } from '../data/types';
import { store } from '../state';

const SMALL = 240, SHARP = 900, KEEP = 20;
type Picture = HTMLCanvasElement | null;
const small = new Map<string, Picture>(), sharp = new Map<string, Picture>();

async function load(id: string, width: number): Promise<Picture> {
  const url = await store.value?.imageUrl(id);
  if (!url) return null;
  const image = new Image();
  image.src = url;
  try { await image.decode(); } catch { return null; }
  const k = Math.min(1, width / image.naturalWidth), c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(image.naturalWidth * k)); c.height = Math.max(1, Math.round(image.naturalHeight * k));
  const g = c.getContext('2d')!;
  g.imageSmoothingQuality = 'high';
  g.drawImage(image, 0, 0, c.width, c.height);
  return c;
}

/** The cover in colour. A small copy of each stays ready, and only the few seen close up are kept sharp, because phones have little room for pictures. */
export function picture(post: Post, pixels: number, redraw: () => void): Picture {
  const id = post.image;
  if (!id) return null;
  if (!small.has(id)) { small.set(id, null); void load(id, SMALL).then((c) => { small.set(id, c); redraw(); }); }
  if (pixels <= SMALL * 1.15) return small.get(id)!;
  const near = sharp.get(id);
  if (near === undefined) { sharp.set(id, null); void load(id, SHARP).then((c) => { sharp.set(id, c); redraw(); }); }
  else {
    sharp.delete(id); sharp.set(id, near); // Used last, so dropped last.
    while (sharp.size > KEEP) sharp.delete(sharp.keys().next().value!);
  }
  return near ?? small.get(id)!;
}
