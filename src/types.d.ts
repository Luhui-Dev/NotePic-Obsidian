// Obsidian exposes its DOM helpers on each window, including pop-outs.
interface Window {
  createEl: typeof createEl;
}

declare module "upng-js" {
  const UPNG: {
    encode(
      buffers: Array<ArrayBufferLike>,
      width: number,
      height: number,
      colors: number,
    ): ArrayBuffer;
  };
  export default UPNG;
}
