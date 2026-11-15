// Called only after texture identity sharing and all parser-backed preparation.
// Runtime meshes, animation clips and decoded texture Sources own their data;
// keeping GLTFParser too also retains the original BIN and dependency promises.
export function releasePreparedModelParser(gltf){
 const parser=gltf.parser;if(!parser)return{detachedParsers:0,sourceBytesReleased:0};
 const body=parser.extensions?.KHR_binary_glTF?.body,sourceBytesReleased=body instanceof ArrayBuffer?body.byteLength:0;
 delete gltf.parser;
 return{detachedParsers:1,sourceBytesReleased};
}
