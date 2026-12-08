// Where uploaded dish photos are stored (AD-21): Vercel Blob in production, public/uploads-local/ in development.
export type PhotoFile = { path: string; body: Buffer; contentType: string };

export interface PhotoStore {
  /**
   * Uploads every file, public and never overwriting. Returns the public URL of each path. All or nothing: if one
   * fails, the ones already uploaded are deleted and it throws.
   */
  put(files: PhotoFile[]): Promise<Record<string, string>>;
  /** Deletes those URLs. Missing ones are not an error. */
  remove(urls: string[]): Promise<void>;
}
