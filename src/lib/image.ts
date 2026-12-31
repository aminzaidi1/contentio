/** Scales a photo down to at most 1600px on its long side and saves it as a JPEG. */
export async function shrink(file: Blob): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try { return await shrinkFrom(url, 1600); } finally { URL.revokeObjectURL(url); }
}

export async function shrinkFrom(url: string, longest: number): Promise<Blob> {
  const image = new Image();
  image.src = url;
  await image.decode();
  const k = Math.min(1, longest / Math.max(image.naturalWidth, image.naturalHeight));
  const c = document.createElement('canvas');
  c.width = Math.round(image.naturalWidth * k);
  c.height = Math.round(image.naturalHeight * k);
  c.getContext('2d')!.drawImage(image, 0, 0, c.width, c.height);
  return await new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('The image could not be saved.'))), 'image/jpeg', 0.85));
}
