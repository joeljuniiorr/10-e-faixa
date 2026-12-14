import { describe, expect, it } from 'vitest'
import { defaultLook, sameLook, sanitizeLook, seededLook } from './avatarLook'

describe('visual do boneco', () => {
  it('lixo vira o visual padrão', () => {
    expect(sanitizeLook(null)).toEqual(defaultLook)
    expect(sanitizeLook('oi')).toEqual(defaultLook)
    expect(sanitizeLook([1, 2])).toEqual(defaultLook)
  })

  it('aceita só cores e estilos da lista', () => {
    const look = sanitizeLook({
      skin: '#7D4A2A',
      hairStyle: 'coque',
      hairColor: '#123456',
      beard: true,
      kit: 'black',
      number: 7,
      boots: 'red',
    })
    expect(look.skin).toBe('#7d4a2a')
    expect(look.hairStyle).toBe('coque')
    expect(look.hairColor).toBe(defaultLook.hairColor)
    expect(look.beard).toBe(true)
    expect(look.kit).toBe('black')
    expect(look.number).toBe(7)
    expect(look.boots).toBe(defaultLook.boots)
  })

  it('corpo feminino ou masculino (padrão masculino)', () => {
    expect(sanitizeLook({ body: 'f' }).body).toBe('f')
    expect(sanitizeLook({ body: 'x' }).body).toBe('m')
    expect(sanitizeLook({}).body).toBe('m')
  })

  it('estilos de cabelo antigos viram um parecido que existe', () => {
    expect(sanitizeLook({ hairStyle: 'black' }).hairStyle).toBe('raspado')
    expect(sanitizeLook({ hairStyle: 'moicano' }).hairStyle).toBe('raspado')
    expect(sanitizeLook({ hairStyle: 'topete' }).hairStyle).toBe(defaultLook.hairStyle)
  })

  it('número fora de 0 a 99 volta para o padrão', () => {
    expect(sanitizeLook({ number: 100 }).number).toBe(10)
    expect(sanitizeLook({ number: 2.5 }).number).toBe(10)
    expect(sanitizeLook({ number: '9' }).number).toBe(9)
  })

  it('visual inicial muda de jogador para jogador, mas é sempre o mesmo para cada um', () => {
    const a = seededLook('jogador-a')
    expect(seededLook('jogador-a')).toEqual(a)
    expect(sanitizeLook(a)).toEqual(a)
    const looks = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => seededLook(id))
    expect(new Set(looks.map((look) => JSON.stringify(look))).size).toBeGreaterThan(3)
  })

  it('sameLook compara tudo', () => {
    expect(sameLook(defaultLook, { ...defaultLook })).toBe(true)
    expect(sameLook(defaultLook, { ...defaultLook, beard: true })).toBe(false)
    expect(sameLook(defaultLook, { ...defaultLook, body: 'f' })).toBe(false)
  })
})
