/**
 * Gera os arquivos 3D do boneco (public/models/player/) a partir dos
 * pacotes gratuitos da Quaternius (licença CC0, domínio público):
 *   - Universal Base Characters [Standard]
 *   - Universal Animation Library [Standard]
 *
 * Os pacotes NÃO ficam no repositório (são grandes). Para gerar de novo:
 *   1. Baixe os dois .zip em quaternius.com e descompacte numa pasta.
 *   2. Numa pasta qualquer fora do repo:
 *        npm i --no-save @gltf-transform/core @gltf-transform/extensions \
 *          @gltf-transform/functions meshoptimizer sharp
 *   3. node build-assets.mjs <pasta-dos-pacotes> <repo>/public/models/player
 *
 * O que o script faz:
 *   - body-m.glb / body-f.glb: corpo com esqueleto, olhos e texturas leves
 *     (1024px, webp). A cor da pele vira "neutra" para o app pintar o tom.
 *   - hair.glb: cabelos, barba e sobrancelhas presos ao osso da cabeça.
 *   - moves.glb: só as animações usadas, sem malha, comprimidas.
 */

import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { Document, NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS, EXTMeshoptCompression, EXTTextureWebP } from '@gltf-transform/extensions'
import { dedup, prune, quantize, resample, weld } from '@gltf-transform/functions'
import { MeshoptEncoder } from 'meshoptimizer'
import sharp from 'sharp'

const [sourceDir, outDir] = process.argv.slice(2)

if (!sourceDir || !outDir) {
  console.error('uso: node build-assets.mjs <pasta-dos-pacotes> <saida>')
  process.exit(1)
}

await MeshoptEncoder.ready
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder })

const ubc = path.join(sourceDir, 'Universal Base Characters[Standard]')
const ual = path.join(sourceDir, 'Universal Animation Library[Standard]')
const textures = path.join(ubc, 'Base Characters', 'Textures')
const hairDir = path.join(ubc, 'Hairstyles', 'Rigged to Head Bone', 'glTF (Godot -Unreal)')

// ------------------------------------------------------------ texturas

/**
 * Tira o tom da pele (ou do cabelo) da textura: divide cada canal pela
 * média, para sobrar só o "relevo" de cor. O app multiplica pelo tom.
 */
async function neutralTexture(file, size, target = 0.72) {
  const { data, info } = await sharp(file)
    .removeAlpha()
    .resize(size, size, { kernel: 'lanczos3' })
    .raw()
    .toBuffer({ resolveWithObject: true })
  const sum = [0, 0, 0]
  const count = info.width * info.height

  for (let index = 0; index < data.length; index += 3) {
    sum[0] += data[index]
    sum[1] += data[index + 1]
    sum[2] += data[index + 2]
  }

  const scale = sum.map((value) => (target * 255 * count) / value)
  const out = Buffer.alloc(data.length)

  for (let index = 0; index < data.length; index += 3) {
    for (let channel = 0; channel < 3; channel += 1) {
      out[index + channel] = Math.min(255, Math.round(data[index + channel] * scale[channel]))
    }
  }

  return sharp(out, { raw: { width: info.width, height: info.height, channels: 3 } })
    .webp({ quality: 86 })
    .toBuffer()
}

async function plainTexture(file, size, quality = 86) {
  return sharp(file).removeAlpha().resize(size, size, { kernel: 'lanczos3' }).webp({ quality }).toBuffer()
}

function addTexture(document, name, image) {
  return document.createTexture(name).setImage(image).setMimeType('image/webp').setURI(`${name}.webp`)
}

async function write(document, file, { keepPositions = false } = {}) {
  await document.transform(
    dedup(),
    prune(),
    weld(),
    // No corpo a posição fica em metros de verdade: o shader do uniforme
    // usa a posição para saber onde é camisa, calção etc.
    quantize({
      quantizeNormal: 10,
      quantizeTexcoord: 12,
      quantizePosition: 14,
      pattern: keepPositions ? /^(?!POSITION)/ : /.*/,
    }),
  )
  document.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({
    method: EXTMeshoptCompression.EncoderMethod.FILTER,
  })
  document.createExtension(EXTTextureWebP).setRequired(true)
  await io.write(path.join(outDir, file), document)
  const size = (await readFile(path.join(outDir, file))).length
  console.log(file, `${(size / 1024).toFixed(0)} KB`)
}

/** Só posição, normal, UV e pesos: o resto (vértices de cor, UVs extras) não é usado. */
function keepBasicAttributes(primitive) {
  for (const semantic of primitive.listSemantics()) {
    if (!['POSITION', 'NORMAL', 'TEXCOORD_0', 'JOINTS_0', 'WEIGHTS_0'].includes(semantic)) {
      primitive.setAttribute(semantic, null)
    }
  }
}

// ------------------------------------------------------------ corpos

async function buildBody(source, skinFile, normalFile, outFile) {
  const document = await io.read(source)
  const root = document.getRoot()

  const skinMap = addTexture(document, 'skin', await neutralTexture(skinFile, 1024))
  const skinNormal = addTexture(document, 'skin-normal', await plainTexture(normalFile, 1024, 90))
  const eyeMap = addTexture(document, 'eye', await plainTexture(path.join(textures, 'T_Eye_Brown.png'), 128))

  for (const mesh of root.listMeshes()) {
    const material = mesh.listPrimitives()[0].getMaterial()
    const name = material?.getName() ?? ''

    if (name.startsWith('MI_Hair')) {
      // Sobrancelhas vêm do hair.glb (uma só textura de pelo para tudo).
      for (const node of root.listNodes()) {
        if (node.getMesh() === mesh) {
          node.dispose()
        }
      }
      mesh.dispose()
      continue
    }

    mesh.listPrimitives().forEach(keepBasicAttributes)

    if (name.startsWith('MI_Eyes')) {
      mesh.setName('eyes')
      material.setName('eyes').setBaseColorTexture(eyeMap).setNormalTexture(null)
        .setMetallicRoughnessTexture(null).setRoughnessFactor(0.25).setMetallicFactor(0)
    } else {
      mesh.setName('body')
      material.setName('skin').setBaseColorTexture(skinMap).setNormalTexture(skinNormal)
        .setMetallicRoughnessTexture(null).setRoughnessFactor(0.62).setMetallicFactor(0)
    }
  }

  for (const texture of root.listTextures()) {
    if (![skinMap, skinNormal, eyeMap].includes(texture)) {
      texture.dispose()
    }
  }

  await write(document, outFile, { keepPositions: true })
}

// ------------------------------------------------------------ cabelos

/** Multiplica matriz 4x4 (coluna) por ponto. */
function transformPoint(m, x, y, z) {
  return [
    m[0] * x + m[4] * y + m[8] * z + m[12],
    m[1] * x + m[5] * y + m[9] * z + m[13],
    m[2] * x + m[6] * y + m[10] * z + m[14],
  ]
}

function transformDirection(m, x, y, z) {
  const v = [
    m[0] * x + m[4] * y + m[8] * z,
    m[1] * x + m[5] * y + m[9] * z,
    m[2] * x + m[6] * y + m[10] * z,
  ]
  const length = Math.hypot(...v) || 1
  return v.map((value) => value / length)
}

const hairPieces = [
  ['Hair_SimpleParted', 'hair-curto', 1],
  ['Hair_Buzzed', 'hair-raspado', 1],
  ['Hair_Long', 'hair-longo', 2],
  ['Hair_Buns', 'hair-coque', 2],
  ['Hair_BuzzedFemale', 'hair-raspado-f', 2],
  ['Hair_Beard', 'beard', 1],
  ['Eyebrows_Regular', 'brows-m', 1],
  ['Eyebrows_Female', 'brows-f', 2],
]

async function buildHair(outFile) {
  const out = new Document()
  const buffer = out.createBuffer()
  const scene = out.createScene('hair')
  const hairMaps = {
    1: addTexture(out, 'hair1', await neutralTexture(path.join(textures, 'T_Hair_1_BaseColor.png'), 512, 0.8)),
    2: addTexture(out, 'hair2', await neutralTexture(path.join(textures, 'T_Hair_2_BaseColor.png'), 512, 0.8)),
  }
  const hairNormals = {
    1: addTexture(out, 'hair1-normal', await plainTexture(path.join(textures, 'T_Hair_1_Normal.png'), 512, 88)),
    2: addTexture(out, 'hair2-normal', await plainTexture(path.join(textures, 'T_Hair_2_Normal.png'), 512, 88)),
  }
  const materials = {}

  for (const variant of [1, 2]) {
    materials[variant] = out.createMaterial(`hair${variant}`)
      .setBaseColorTexture(hairMaps[variant])
      .setNormalTexture(hairNormals[variant])
      .setRoughnessFactor(0.7)
      .setMetallicFactor(0)
  }

  for (const [file, name, variant] of hairPieces) {
    const source = await io.read(path.join(hairDir, `${file}.gltf`))
    const root = source.getRoot()
    const skin = root.listSkins()[0]
    const headIndex = skin.listJoints().findIndex((joint) => joint.getName() === 'Head')
    const inverseBind = skin.getInverseBindMatrices().getElement(headIndex, [])
    const primitive = root.listMeshes()[0].listPrimitives()[0]
    const position = primitive.getAttribute('POSITION')
    const normal = primitive.getAttribute('NORMAL')
    const uv = primitive.getAttribute('TEXCOORD_0')
    const count = position.getCount()
    const positions = new Float32Array(count * 3)
    const normals = new Float32Array(count * 3)

    for (let index = 0; index < count; index += 1) {
      const p = position.getElement(index, [])
      const n = normal.getElement(index, [])
      positions.set(transformPoint(inverseBind, p[0], p[1], p[2]), index * 3)
      normals.set(transformDirection(inverseBind, n[0], n[1], n[2]), index * 3)
    }

    const target = out.createPrimitive()
      .setAttribute('POSITION', out.createAccessor().setType('VEC3').setArray(positions).setBuffer(buffer))
      .setAttribute('NORMAL', out.createAccessor().setType('VEC3').setArray(normals).setBuffer(buffer))
      .setAttribute('TEXCOORD_0', out.createAccessor().setType('VEC2')
        .setArray(new Float32Array(uv.getArray())).setBuffer(buffer))
      .setIndices(out.createAccessor().setType('SCALAR')
        .setArray(new Uint32Array(primitive.getIndices().getArray())).setBuffer(buffer))
      .setMaterial(materials[variant])
    const mesh = out.createMesh(name).addPrimitive(target)
    scene.addChild(out.createNode(name).setMesh(mesh))
  }

  await write(out, outFile)
}

// ------------------------------------------------------------ animações

const keepClips = ['Idle_Loop', 'Dance_Loop']

async function buildMoves(outFile) {
  const document = await io.read(path.join(ual, 'Unreal-Godot', 'UAL1_Standard.glb'))
  const root = document.getRoot()

  for (const animation of root.listAnimations()) {
    if (!keepClips.includes(animation.getName())) {
      animation.listSamplers().forEach((sampler) => sampler.dispose())
      animation.listChannels().forEach((channel) => channel.dispose())
      animation.dispose()
      continue
    }

    for (const channel of animation.listChannels()) {
      const node = channel.getTargetNode()
      const pathName = channel.getTargetPath()
      // Só rotações (o corpo do app tem outras proporções) e a altura do
      // quadril. Escala nunca muda.
      const keep = pathName === 'rotation' || (pathName === 'translation' && node.getName() === 'pelvis')

      if (!keep) {
        channel.getSampler().dispose()
        channel.dispose()
      }
    }
  }

  for (const node of root.listNodes()) {
    node.setMesh(null).setSkin(null)
  }

  for (const mesh of root.listMeshes()) {
    mesh.dispose()
  }

  for (const skin of root.listSkins()) {
    skin.dispose()
  }

  await document.transform(resample({ tolerance: 0.0008 }))
  await write(document, outFile)
}

const bodyDir = path.join(ubc, 'Base Characters', 'Godot - UE')

await buildBody(
  path.join(bodyDir, 'Superhero_Male_FullBody.gltf'),
  path.join(textures, 'T_Superhero_Male_Ligh.png'),
  path.join(textures, 'T_Superhero_Male_Normal.png'),
  'body-m.glb',
)
await buildBody(
  path.join(bodyDir, 'Superhero_Female_FullBody.gltf'),
  path.join(textures, 'T_Superhero_Female_Light_BaseColor.png'),
  path.join(textures, 'T_Superhero_Female_Normal.png'),
  'body-f.glb',
)
await buildHair('hair.glb')
await buildMoves('moves.glb')
