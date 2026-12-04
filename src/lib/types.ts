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
  status: string;
  album_id: number | null;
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
