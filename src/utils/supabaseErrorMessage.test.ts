import { describe, expect, it } from 'vitest'
import { supabaseErrorMessage } from './supabaseErrorMessage'

describe('supabaseErrorMessage', () => {
  it('usa a ação na mensagem padrão', () => {
    expect(
      supabaseErrorMessage('salvar o placar', {
        code: '23514',
        message: 'violates check constraint',
      }),
    ).toBe('Não foi possível salvar o placar. Tente de novo.')
  })

  it('reconhece falta de internet', () => {
    expect(
      supabaseErrorMessage('salvar o placar', {
        message: 'TypeError: Failed to fetch',
      }),
    ).toBe(
      'Sem conexão com o servidor. Confira sua internet e tente de novo.',
    )
  })

  it('reconhece sessão expirada', () => {
    expect(
      supabaseErrorMessage('salvar o placar', {
        code: 'PGRST301',
        message: 'JWT expired',
      }),
    ).toBe('Sua sessão expirou. Entre de novo na sua conta.')
  })

  it('reconhece falta de permissão', () => {
    expect(
      supabaseErrorMessage('trocar jogadores de time', {
        code: '42501',
        message: 'new row violates row-level security policy',
      }),
    ).toBe('Você não tem permissão para trocar jogadores de time.')
  })

  it('funciona sem erro informado', () => {
    expect(supabaseErrorMessage('carregar a rodada', null)).toBe(
      'Não foi possível carregar a rodada. Tente de novo.',
    )
  })
})
