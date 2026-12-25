import { create } from 'zustand'

export type DialogRequest =
  | { kind: 'collection'; id?: string; bookIds?: string[] }
  | { kind: 'remove'; bookIds: string[] }
  | { kind: 'info'; bookId: string }
  | { kind: 'goals' }

export const useDialogs = create<{ request: DialogRequest | null }>()(() => ({ request: null }))

export const openDialog = (request: DialogRequest) => useDialogs.setState({ request })
export const closeDialog = () => useDialogs.setState({ request: null })
