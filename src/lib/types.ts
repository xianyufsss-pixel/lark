export type ApiImage = {
  tags?: string[];
  id: number;
  filename: string;
  pathname: string;
  mimetype: string;
  extension: string;
  size: number;
  width: number;
  height: number;
  md5: string;
  sha1: string;
  is_public: boolean;
  review_status?: 'approved' | 'pending' | 'rejected';
  views?: number;
  original_size?: number;
  status: string;
  album_id: number | null;
  folder_id?: number | null;
  description?: string;
  exif?: {
    camera?: string;
    lens?: string;
    iso?: number;
    aperture?: string;
    shutter?: string;
    focalLength?: string;
    takenAt?: number;
    lat?: number;
    lng?: number;
  } | null;
  dominant_color?: string | null;
  created_at: number;
  public_url: string;
  thumb_url: string;
  links: {
    url: string;
    markdown: string;
    html: string;
    bbcode: string;
  };
  dedupe?: boolean;
};

export type ImageMeta = {
  current_page: number;
  per_page: number;
  total: number;
  last_page: number;
};
