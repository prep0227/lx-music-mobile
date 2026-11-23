declare module 'pako' {
  interface InflateOptions {
    to?: 'string' | 'Uint8Array'
  }
  export function inflate(data: Uint8Array | string, options?: InflateOptions): string | Uint8Array
  export function deflate(data: Uint8Array | string, options?: InflateOptions): Uint8Array
  export function deflateRaw(data: Uint8Array | string, options?: InflateOptions): Uint8Array
  export function ungzip(data: Uint8Array | string, options?: InflateOptions): string | Uint8Array
  export function gzip(data: Uint8Array | string, options?: InflateOptions): Uint8Array
  const pako: {
    inflate: typeof inflate
    deflate: typeof deflate
    deflateRaw: typeof deflateRaw
    ungzip: typeof ungzip
    gzip: typeof gzip
  }
  export default pako
}
