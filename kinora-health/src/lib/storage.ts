import "server-only";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";

/**
 * File storage. The pilot writes to a local folder; production swaps this for an
 * S3-compatible bucket in the tenant's region (same two functions).
 */
const root = () => path.resolve(/*turbopackIgnore: true*/ process.env.STORAGE_DIR || "./storage");

export async function putFile(tenantId: string, data: Buffer, ext: string): Promise<string> {
  const safeExt = ext.replace(/[^a-z0-9]/gi, "").slice(0, 8) || "bin";
  const key = `${tenantId}/${randomUUID()}.${safeExt}`;
  const full = path.join(root(), key);
  await mkdir(path.dirname(full), { recursive: true });
  await writeFile(full, data);
  return key;
}

export async function getFile(key: string): Promise<Buffer> {
  const full = path.resolve(root(), key);
  if (!full.startsWith(root() + path.sep)) throw new Error("Bad storage key");
  return readFile(full);
}
