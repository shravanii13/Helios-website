declare module "obj2gltf" {
  export default function obj2gltf(objPath: string, options?: { binary?: boolean; separate?: boolean }): Promise<Buffer>;
}
