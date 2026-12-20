declare module '*.css';
declare const __APP_VERSION__: string;
declare module 'gifenc' {
  export function GIFEncoder(): { writeFrame(index: Uint8Array, w: number, h: number, opts: any): void; finish(): void; bytes(): Uint8Array };
  export function quantize(data: Uint8ClampedArray, n: number, opts?: any): number[][];
  export function applyPalette(data: Uint8ClampedArray, palette: number[][], format?: string): Uint8Array;
}
