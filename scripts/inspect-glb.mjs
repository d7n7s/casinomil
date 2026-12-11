// Quick GLB structure inspector: prints nodes, meshes, materials, animations and bounds.
import { readFileSync } from 'node:fs'

for (const file of process.argv.slice(2)) {
  const buf = readFileSync(file)
  if (buf.readUInt32LE(0) !== 0x46546c67) {
    console.log(`${file}: not a GLB`)
    continue
  }
  const jsonLen = buf.readUInt32LE(12)
  const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'))
  console.log(`\n=== ${file} ===`)
  console.log('nodes:', (json.nodes ?? []).map(n => `${n.name ?? '?'}${n.scale ? ` s=${JSON.stringify(n.scale)}` : ''}${n.rotation ? ` r=${JSON.stringify(n.rotation)}` : ''}`).join(' | ').slice(0, 800))
  console.log('meshes:', (json.meshes ?? []).map(m => `${m.name ?? '?'}(${(m.primitives ?? []).length}p)`).join(', '))
  console.log('materials:', (json.materials ?? []).map(m => m.name ?? '?').join(', '))
  console.log('skins:', (json.skins ?? []).length, 'animations:', (json.animations ?? []).map(a => `${a.name ?? '?'}[${(a.channels ?? []).length}ch]`).join(', '))
  let min = [Infinity, Infinity, Infinity]
  let max = [-Infinity, -Infinity, -Infinity]
  for (const mesh of json.meshes ?? []) {
    for (const prim of mesh.primitives ?? []) {
      const acc = json.accessors?.[prim.attributes?.POSITION]
      if (!acc?.min || !acc?.max) continue
      for (let i = 0; i < 3; i += 1) {
        min[i] = Math.min(min[i], acc.min[i])
        max[i] = Math.max(max[i], acc.max[i])
      }
    }
  }
  console.log('bounds (local):', min.map(v => v.toFixed(2)), '→', max.map(v => v.toFixed(2)), 'size', max.map((v, i) => (v - min[i]).toFixed(2)))
  const anims = (json.animations ?? []).map(a => {
    let dur = 0
    for (const s of a.samplers ?? []) {
      const acc = json.accessors?.[s.input]
      if (acc?.max) dur = Math.max(dur, acc.max[0])
    }
    return `${a.name ?? '?'}=${dur.toFixed(2)}s`
  })
  console.log('durations:', anims.join(', '))
  console.log('extensionsUsed:', (json.extensionsUsed ?? []).join(', '))
}
