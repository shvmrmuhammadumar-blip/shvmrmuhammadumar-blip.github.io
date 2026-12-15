declare module 'node-forge/lib/sha1' {
  export interface Sha1Digest {
    update(message: string, encoding?: 'utf8'): Sha1Digest;
    digest(): {
      toHex(): string;
    };
  }

  export function create(): Sha1Digest;
}
