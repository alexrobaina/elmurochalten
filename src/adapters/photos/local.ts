// Development photo store (DATA_SOURCE=local): files in public/uploads-local/ (ignored by git), served by `next dev`.
// `next start` only serves what public/ had at build time, so uploads only show up in development.
import fs from "node:fs/promises";
import path from "node:path";
import type { PhotoStore } from "@/features/photos/port";
import { LOCAL_UPLOADS_DIR } from "@/features/photos/urls";

// Run-time paths that Turbopack must not trace: otherwise it traces the whole project (build warning, a bigger function)
// and `next dev` watches it, reloading the panel in a loop. The build honours the turbopackIgnore comments; `next dev`
// still follows a literal `process.cwd()`, hence the bracket access.
const publicDir = () => path.join(/* turbopackIgnore: true */ process["cwd"](), "public");

export function localPhotoStore(root = publicDir()): PhotoStore {
  const base = path.join(/* turbopackIgnore: true */ root, LOCAL_UPLOADS_DIR);
  const fileOf = (p: string) => {
    const f = path.resolve(/* turbopackIgnore: true */ base, p);
    if (!f.startsWith(base + path.sep)) throw new Error("path outside the uploads folder");
    return f;
  };
  const store: PhotoStore = {
    async put(files) {
      const written: string[] = [];
      try {
        for (const f of files) {
          const file = fileOf(f.path);
          await fs.mkdir(path.dirname(/* turbopackIgnore: true */ file), { recursive: true });
          // "wx": never overwrite, like Blob with allowOverwrite false.
          await fs.writeFile(file, f.body, { flag: "wx" });
          written.push(`/${LOCAL_UPLOADS_DIR}/${f.path}`);
        }
      } catch (error) {
        await store.remove(written);
        throw error;
      }
      return Object.fromEntries(files.map((f) => [f.path, `/${LOCAL_UPLOADS_DIR}/${f.path}`]));
    },
    async remove(urls) {
      const prefix = `/${LOCAL_UPLOADS_DIR}/`;
      for (const u of urls) {
        if (!u.startsWith(prefix)) continue;
        await fs.rm(fileOf(u.slice(prefix.length)), { force: true });
      }
    },
  };
  return store;
}
