/** The native side: the SHA-256 of the installed package, worked out on the device (contracts/build-info-plugin.md). */
export interface BuildInfoPlugin {
  apkSha256(): Promise<{ sha256: string }>;
}

const SHA256 = /^[0-9a-f]{64}$/;

/** Works out the checksum of the installed package, or says it cannot (null): outside the installed app, or on any failure. */
export function createChecksumReader(plugin: BuildInfoPlugin | null): () => Promise<string | null> {
  return async () => {
    if (!plugin) return null;
    try {
      const sha = (await plugin.apkSha256()).sha256.toLowerCase();
      return SHA256.test(sha) ? sha : null;
    } catch {
      return null;
    }
  };
}
