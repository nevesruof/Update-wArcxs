import { MeshoptDecoder } from "./vendor/meshopt-r170.js";

self.onmessage = async ({ data: { id, count, size, copy, mode, filter } }) => {
  try {
    const bytes = await MeshoptDecoder.decodeGltfBufferAsync(count, size, copy, mode, filter);
    self.postMessage({ id, bytes }, [bytes.buffer]);
  } catch {
    self.postMessage({ id });
  }
};
