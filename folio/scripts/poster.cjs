// The models of the garage as plain numbers, for scripts/poster.py: Blender from pip has no decoder for them.
//     node poster.cjs <folder>
const fs = require('fs'), path = require('path'), core = path.resolve(__dirname, '../..') + '/', to = path.resolve(process.argv[2])
const { createRequire } = require('module'), req = createRequire(core + 'folio/package.json')
;(async () => {
 const mod = await req('draco3dgltf').createDecoderModule()
 for(const name of [ 'ridge', 'runner', 's70', 's79' ]) {
  const b = fs.readFileSync(`${core}world/vehicle/${name}-studio.glb`), l = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + l)), bin = b.subarray(28 + l), out = {}
  for(const { name: part, primitives: [ p ] } of j.meshes) {
   const d = p.extensions.KHR_draco_mesh_compression, v = j.bufferViews[d.bufferView], data = new Int8Array(bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength)), dec = new mod.Decoder(), mesh = new mod.Mesh(), buf = new mod.DecoderBuffer()
   buf.Init(data, data.length); dec.DecodeBufferToMesh(buf, mesh)
   const nf = mesh.num_faces(), np = mesh.num_points(), size = nf * 12, ptr = mod._malloc(size); dec.GetTrianglesUInt32Array(mesh, size, ptr)
   fs.writeFileSync(`${to}/${name}-${part}-index.bin`, Buffer.from(mod.HEAPU8.buffer, ptr, size)); mod._free(ptr)
   for(const [ key, id ] of Object.entries(d.attributes)) { const a = dec.GetAttributeByUniqueId(mesh, id), n = a.num_components(), bytes = np * n * 4, q = mod._malloc(bytes); dec.GetAttributeDataArrayForAllPoints(mesh, a, mod.DT_FLOAT32, bytes, q); fs.writeFileSync(`${to}/${name}-${part}-${key}.bin`, Buffer.from(mod.HEAPU8.buffer, q, bytes)); mod._free(q); out[`${part} ${key}`] = [ np, n, mod.HEAPU8.length && a.normalized() ] }
   out[part + ' node'] = JSON.stringify(j.nodes.find(o => o.mesh === j.meshes.findIndex(m => m.name === part)))
  }
  console.log(name, JSON.stringify(out).slice(0, 900))
 } })()
