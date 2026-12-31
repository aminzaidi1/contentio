export const STAT_KEYS = ['likes', 'comments', 'saves', 'shares', 'reposts', 'views', 'reach'] as const;
export type StatKey = (typeof STAT_KEYS)[number];
export type Stats = Partial<Record<StatKey, number>>;

export const STAGES = ['Idea', 'In progress', 'Draft only', 'Ready to post', 'Posted'] as const;
export const SKIPPED = ['Not picked', 'Rejected'] as const;
export const FORMATS = ['Single', 'Carousel', 'Video'] as const;

/** Ways a post can look. A starting list: any other name works too. */
export const DESIGNS = {
  'Type over a photo': 'loud or handwritten words straight on a photo or selfie',
  'Staged scene': 'a photographed or 3D scene of real things, with a clean headline above it',
  Editorial: 'like a magazine page: serif headline, a lot of empty space, one picture',
  'Dense infographic': 'a whole subject on one page, many small labelled parts',
  'Diagram or map': 'a route, steps, layers or a chart carries the idea',
  'Looks like an object': 'the post pretends to be a real thing, such as a receipt, road sign, contract or old computer',
  Illustration: 'drawn characters or scenes carry it',
  'Bold type': 'big words are nearly the whole design',
  'Grid or list': 'equal boxes or rows, such as a tier list or a coupon sheet',
} as const;

export interface Post {
  id: string;
  /** `ours` is a post from the owner's page, `outside` is one saved for inspiration. */
  kind: 'ours' | 'outside';
  title: string;
  page?: string;
  hook?: string;
  status?: string;
  theme?: string;
  batch?: string;
  postNo?: string;
  format?: string;
  angle?: string;
  /** What the cover looks like, such as one of DESIGNS. */
  design?: string;
  keyword?: string;
  slides?: number;
  link?: string;
  /** The day we mean to post it, YYYY-MM-DD. */
  plannedOn?: string;
  postedOn?: string;
  stats?: Stats;
  /** The day the stats were read, YYYY-MM-DD. */
  statsOn?: string;
  /** Older readings, oldest first. */
  history?: ({ on: string } & Stats)[];
  works?: string;
  avoid?: string;
  notes?: string;
  /** Ids of the outside posts that led to this one. */
  inspiredBy?: string[];
  /** Image id, resolved to a URL by the store. */
  image?: string;
  source?: string;
  addedOn?: string;
}

export interface Page {
  id: string;
  name: string;
  handle?: string;
  kind: 'ours' | 'outside';
  link?: string;
  notes?: string;
  followers?: number;
  postsCount?: number;
  checkedOn?: string;
}

export type Collection = 'posts' | 'pages';

/** What a screenshot reader may return. Everything is optional, because not every screenshot shows everything. */
export interface Reading extends Stats {
  page?: string | null;
  title?: string | null;
  format?: string | null;
  keyword?: string | null;
  category?: string | null;
  angle?: string | null;
  design?: string | null;
}

export interface HookAsk { title: string; theme?: string; angle?: string; notes?: string; winners: string[]; ours: string[] }

/** Where content lives. Add a backend by implementing this. */
export interface Store {
  /** `complete` is false when the backend couldn't hand over every row. */
  watch<T extends Post | Page>(name: Collection, next: (rows: T[], complete: boolean) => void, fail: () => void): () => void;
  get<T>(name: Collection, id: string): Promise<T | null>;
  set(name: Collection, id: string, data: object): Promise<void>;
  remove(name: Collection, id: string): Promise<void>;
  imageUrl(id: string): Promise<string | null> | string | null;
  /** Returns the image's id. A backend that can choose its ids uses the one it is given. Null when this backend can't keep images. */
  upload: ((image: Blob, id?: string) => Promise<string>) | null;
  /** Reads an image back for a backup. Null when this backend can't. */
  readImage: ((id: string) => Promise<Blob | null>) | null;
  /** Hands a file to the person. False when they turned it down. Null when files can't be saved here. */
  saveFile: ((name: string, text: string) => Promise<boolean>) | null;
  /** Writes new hooks for a post, learning from ones that did well. Null when no model is available. */
  suggestHooks: ((ask: HookAsk) => Promise<string[]>) | null;
  /** Null when no model is available to read screenshots. */
  readScreenshot: ((image: Blob, known: { themes: string[]; angles: string[]; designs: string[] }) => Promise<Reading>) | null;
  /** Names the design style of a saved cover. Null when no model is available to look at it. */
  nameDesign: ((imageId: string, designs: string[]) => Promise<string | null>) | null;
}
