// Web and tests: fetch the species list each time.
export async function fishIndex(base: string): Promise<unknown> {
  const r = await fetch(`${base}/index.json`);
  return r.ok ? r.json() : null;
}
