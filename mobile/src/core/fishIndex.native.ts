import { Directory, File, Paths } from "expo-file-system";

// The species list, kept on the phone and refreshed after a month when online.
const STALE = 30 * 864e5;

export async function fishIndex(base: string): Promise<unknown> {
  const dir = new Directory(Paths.document, "fish");
  if (!dir.exists) dir.create({ intermediates: true });
  const f = new File(dir, "index.json");
  try {
    if (!f.exists || Date.now() - (f.modificationTime ?? 0) > STALE) {
      const tmp = new File(dir, "index.new.json");
      if (tmp.exists) tmp.delete();
      await File.downloadFileAsync(`${base}/index.json`, tmp);
      if (f.exists) f.delete();
      tmp.move(f);
    }
  } catch {
    // offline: use the copy on the phone
  }
  if (!f.exists) return null;
  try {
    return JSON.parse(await f.text());
  } catch {
    f.delete();
    return null;
  }
}
