export type AuthenticatedPlayer = {
  id: string
  name: string
  nickname: string | null
  avatar_url: string | null
}

export type AuthenticatedGroup = {
  id: string
  name: string
}

export type AuthenticatedGroupMembership = {
  role: 'admin' | 'member'
  active: boolean
  groups: AuthenticatedGroup | null
}