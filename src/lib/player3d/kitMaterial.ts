/**
 * Uniforme do boneco pintado direto no corpo (sem malha de roupa): o
 * shader decide, pela posição de cada ponto no corpo em pé (pose de
 * referência), se ali é camisa, calção, meião, chuteira ou pele. As
 * bordas saem retas e nítidas em qualquer zoom, e trocar de time ou de
 * número é só mudar cor e textura, sem baixar nada.
 */

import {
  CanvasTexture,
  Color,
  SRGBColorSpace,
  type MeshStandardMaterial,
  type Texture,
} from 'three'

export type KitColors = {
  shirt: string
  trim: string
  shorts: string
  socks: string
  number: string
}

/** Medidas do corpo (na pose de referência) que posicionam o uniforme. */
export type KitFrame = {
  shoulderX: number
  neckY: number
  neckZ: number
  chestY: number
  torsoZ: number
  hipY: number
  kneeY: number
  ankleY: number
}

export const kits: Record<'blue' | 'black', KitColors> = {
  blue: { shirt: '#1d5fd6', trim: '#ffffff', shorts: '#0f2f6b', socks: '#1d5fd6', number: '#ffffff' },
  black: { shirt: '#16191c', trim: '#d7ff3a', shorts: '#16191c', socks: '#16191c', number: '#d7ff3a' },
}

const brandLime = '#d7ff3a'
const brandInk = '#0c2a1b'

// ------------------------------------------------------------ texturas

function canvasTexture(width: number, height: number, draw: (context: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 4

  const paint = () => {
    const context = canvas.getContext('2d')

    if (!context) {
      return
    }

    context.clearRect(0, 0, width, height)
    draw(context)
    texture.needsUpdate = true
  }

  paint()
  // A fonte do número pode chegar depois: redesenha quando chegar.
  void document.fonts?.ready.then(paint)
  return texture
}

/** Número das costas (branco; a cor vem do uniforme). */
export function numberTexture(value: number): CanvasTexture {
  return canvasTexture(256, 256, (context) => {
    context.fillStyle = '#ffffff'
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    context.font = '700 236px "Barlow Condensed", Impact, "Arial Narrow", sans-serif'
    context.fillText(String(value), 128, 142, 236)
  })
}

/** Escudo do 10 e Faixa no peito. */
export function crestTexture(): CanvasTexture {
  return canvasTexture(128, 128, (context) => {
    context.beginPath()
    context.moveTo(64, 6)
    context.lineTo(118, 22)
    context.lineTo(112, 78)
    context.quadraticCurveTo(100, 108, 64, 122)
    context.quadraticCurveTo(28, 108, 16, 78)
    context.lineTo(10, 22)
    context.closePath()
    context.fillStyle = brandInk
    context.fill()
    context.lineWidth = 8
    context.strokeStyle = brandLime
    context.stroke()
    context.fillStyle = '#ffffff'
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    context.font = '700 64px "Barlow Condensed", Impact, "Arial Narrow", sans-serif'
    context.fillText('10', 64, 64)
    context.save()
    context.translate(64, 66)
    context.rotate(-0.38)
    context.fillStyle = brandLime
    context.fillRect(-46, -9, 92, 18)
    context.restore()
  })
}

// ------------------------------------------------------------ shader

const shared = /* glsl */ `
uniform float uShoulderX;
uniform float uSleeve;
uniform float uNeckY;
uniform float uNeckZ;
uniform float uHemY;
uniform float uShortsY;
uniform float uSockY;
uniform float uBootY;
uniform float uCaptain;
uniform float uChestY;
uniform float uTorsoZ;

float kitStep(float d, float w) { return smoothstep(-w, w, d); }

// Gola redonda: acima da linha da gola só fica pele dentro do "buraco"
// do pescoço; ombros e trapézio continuam cobertos pela camisa.
float kitCollarCut(vec3 p) {
  return uNeckY - 0.028 - 0.035 * smoothstep(0.0, 0.09, p.z - uNeckZ);
}

float kitNeckHole(vec3 p) {
  vec2 d = vec2(p.x, p.z - uNeckZ - 0.012) / vec2(0.082, 0.078);
  return length(d);
}

// 1 = coberto pela parte de cima da camisa (tronco, ombros), 0 = pescoço/cabeça.
float kitTop(vec3 p, float w) {
  float belowCut = 1.0 - kitStep(p.y - kitCollarCut(p), w);
  float shoulders = kitStep(kitNeckHole(p) - 1.0, w * 6.0) * (1.0 - kitStep(p.y - (uNeckY + 0.055), w));
  return max(belowCut, shoulders);
}

// x camisa, y calção, z meião, w chuteira
vec4 kitRegions(vec3 p, float hint, float w) {
  float arm = step(0.5, hint);
  float body = 1.0 - arm;
  float t = abs(p.x) - uShoulderX;
  float sleeve = arm * (1.0 - kitStep(t - uSleeve, w));
  float torso = body * kitStep(p.y - uHemY, w) * kitTop(p, w);
  float below = body * (1.0 - kitStep(p.y - uHemY, w));
  return vec4(
    max(torso, sleeve),
    below * kitStep(p.y - uShortsY, w),
    below * (1.0 - kitStep(p.y - uSockY, w)) * kitStep(p.y - uBootY, w),
    below * (1.0 - kitStep(p.y - uBootY, w))
  );
}

// Braçadeira de capitão no braço esquerdo, logo abaixo da manga.
float kitArmband(vec3 p, float hint, float w) {
  float t = p.x - uShoulderX;
  return uCaptain * step(0.5, hint)
    * kitStep(t - uSleeve - 0.01, w) * (1.0 - kitStep(t - uSleeve - 0.052, w));
}
`

const vertexHead = /* glsl */ `
attribute float kitHint;
varying vec3 vKitRest;
varying vec3 vKitNormal;
varying float vKitHint;
${shared}
`

const vertexBody = /* glsl */ `
#include <begin_vertex>
vKitRest = position;
vKitNormal = normal;
vKitHint = kitHint;
{
  vec4 kr = kitRegions(position, kitHint, 0.014);
  float puff = kr.x * 0.007 + kr.y * 0.013 + kr.z * 0.004 + kr.w * 0.007
    + kitArmband(position, kitHint, 0.006) * 0.006;
  transformed += normal * puff;
  // Camisa solta: abaixo do peito ela não acompanha a cintura.
  float drape = kr.x * (1.0 - step(0.5, kitHint)) * smoothstep(uChestY, uHemY, position.y);
  vec2 axis = vec2(0.0, uTorsoZ);
  transformed.xz = axis + (transformed.xz - axis) * (1.0 + 0.11 * drape);
}
`

const fragmentHead = /* glsl */ `
varying vec3 vKitRest;
varying vec3 vKitNormal;
varying float vKitHint;
uniform vec3 uShirt;
uniform vec3 uTrim;
uniform vec3 uShorts;
uniform vec3 uSocks;
uniform vec3 uBoots;
uniform vec3 uNumberColor;
uniform vec3 uBand;
uniform sampler2D uNumberMap;
uniform sampler2D uCrestMap;
${shared}
`

const fragmentColor = /* glsl */ `
#include <map_fragment>
float kitCloth = 0.0;
float kitRough = 0.85;
{
  vec3 p = vKitRest;
  vec3 n = normalize(vKitNormal);
  float w = fwidth(p.y) * 0.9 + 0.0004;
  float wx = fwidth(p.x) * 0.9 + 0.0004;
  vec4 k = kitRegions(p, vKitHint, w);
  float arm = step(0.5, vKitHint);

  // Camisa: listras finas em tom sobre tom (só no tronco).
  float stripe = smoothstep(-0.25, 0.25, sin(p.x * 150.0)) * (1.0 - arm);
  vec3 shirt = uShirt * (1.0 + 0.07 * stripe);

  // Friso na gola, na barra e no punho da manga.
  float collarEdge = k.x * (1.0 - arm)
    * (1.0 - kitStep(kitNeckHole(p) - 1.16, w * 6.0))
    * kitStep(p.y - (kitCollarCut(p) - 0.016), w);
  float hem = k.x * (1.0 - arm) * (1.0 - kitStep(p.y - (uHemY + 0.014), w));
  float cuff = k.x * arm * kitStep(abs(p.x) - uShoulderX - (uSleeve - 0.016), wx);
  shirt = mix(shirt, uTrim, clamp(collarEdge + cuff + hem, 0.0, 1.0));

  // Número nas costas.
  vec2 numberUv = vec2((0.13 - p.x) / 0.26, (p.y - (uChestY - 0.21)) / 0.26);
  float back = smoothstep(-0.25, -0.45, n.z);
  float inNumber = step(0.0, numberUv.x) * step(numberUv.x, 1.0) * step(0.0, numberUv.y) * step(numberUv.y, 1.0);
  float digit = texture2D(uNumberMap, numberUv).a * inNumber * back * k.x * (1.0 - arm);
  shirt = mix(shirt, uNumberColor, digit);

  // Escudo no peito, do lado esquerdo.
  vec2 crestUv = vec2((p.x - 0.085) / 0.07 + 0.5, (p.y - (uChestY + 0.045)) / 0.07 + 0.5);
  float front = smoothstep(0.35, 0.6, n.z);
  float inCrest = step(0.0, crestUv.x) * step(crestUv.x, 1.0) * step(0.0, crestUv.y) * step(crestUv.y, 1.0);
  vec4 crest = texture2D(uCrestMap, crestUv);
  shirt = mix(shirt, crest.rgb, crest.a * inCrest * front * k.x * (1.0 - arm));

  // Calção com friso na barra; meião com duas listras no alto.
  vec3 shorts = mix(uShorts, uTrim, kitStep((uShortsY + 0.014) - p.y, w));
  float sockBand = kitStep(p.y - (uSockY - 0.045), w) * (1.0 - kitStep(p.y - (uSockY - 0.03), w))
    + kitStep(p.y - (uSockY - 0.02), w) * (1.0 - kitStep(p.y - (uSockY - 0.008), w));
  vec3 socks = mix(uSocks, uTrim, sockBand);

  // Chuteira com solado escuro.
  vec3 boots = mix(uBoots, vec3(0.02), 1.0 - kitStep(p.y - 0.024, w));

  float band = kitArmband(p, vKitHint, wx);
  vec3 cloth = shirt * k.x + shorts * k.y + socks * k.z + boots * k.w;
  kitCloth = clamp(k.x + k.y + k.z + k.w, 0.0, 1.0);
  cloth = mix(cloth, uBand, band);
  kitCloth = max(kitCloth, band);
  kitRough = mix(0.82, 0.34, k.w);
  diffuseColor.rgb = mix(diffuseColor.rgb, cloth, kitCloth);
}
`

export type KitUniforms = {
  setColors: (colors: KitColors, boots: string) => void
  setNumber: (texture: Texture) => void
  setCaptain: (captain: boolean) => void
}

/**
 * Transforma o material de pele do corpo em pele + uniforme. A geometria
 * precisa do atributo kitHint (1 = braço/mão, 0 = resto do corpo).
 */
export function applyKitShader(
  material: MeshStandardMaterial,
  frame: KitFrame,
  numberMap: Texture,
  crestMap: Texture,
): KitUniforms {
  const uniforms = {
    uShoulderX: { value: frame.shoulderX },
    uSleeve: { value: 0.11 },
    uNeckY: { value: frame.neckY },
    uNeckZ: { value: frame.neckZ },
    uHemY: { value: frame.hipY - 0.01 },
    uShortsY: { value: frame.kneeY + 0.13 },
    uSockY: { value: frame.kneeY - 0.045 },
    uBootY: { value: frame.ankleY + 0.035 },
    uChestY: { value: frame.chestY },
    uTorsoZ: { value: frame.torsoZ },
    uCaptain: { value: 0 },
    uShirt: { value: new Color() },
    uTrim: { value: new Color() },
    uShorts: { value: new Color() },
    uSocks: { value: new Color() },
    uBoots: { value: new Color() },
    uNumberColor: { value: new Color() },
    uBand: { value: new Color(brandLime) },
    uNumberMap: { value: numberMap },
    uCrestMap: { value: crestMap },
  }

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${vertexHead}`)
      .replace('#include <begin_vertex>', vertexBody)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${fragmentHead}`)
      .replace('#include <map_fragment>', fragmentColor)
      .replace(
        '#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, kitRough, kitCloth);',
      )
      .replace(
        '#include <normal_fragment_maps>',
        '#include <normal_fragment_maps>\nnormal = normalize(mix(normal, nonPerturbedNormal, kitCloth));',
      )
  }
  material.customProgramCacheKey = () => 'kit-v1'

  return {
    setColors: (colors, boots) => {
      uniforms.uShirt.value.set(colors.shirt)
      uniforms.uTrim.value.set(colors.trim)
      uniforms.uShorts.value.set(colors.shorts)
      uniforms.uSocks.value.set(colors.socks)
      uniforms.uNumberColor.value.set(colors.number)
      uniforms.uBoots.value.set(boots)
    },
    setNumber: (texture) => {
      uniforms.uNumberMap.value = texture
    },
    setCaptain: (captain) => {
      uniforms.uCaptain.value = captain ? 1 : 0
    },
  }
}
