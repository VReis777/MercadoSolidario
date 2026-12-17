import api from './api'

export interface BlockedSearchResult {
  name: string
  phone: string | null
  cpf: string | null
  address: string | null
  householdSize: number | null
  income: number | null
  source: string
  blocked: boolean
}

const blockedPhoneService = {
  list: async (): Promise<string[]> => {
    const response = await api.get<string[]>('/blocked-phones')
    return response.data
  },

  search: async (q: string): Promise<BlockedSearchResult[]> => {
    const response = await api.get<BlockedSearchResult[]>('/blocked-phones/search', {
      params: { q },
    })
    return response.data
  },

  block: async (phone: string): Promise<void> => {
    await api.post('/blocked-phones', { phone })
  },

  unblock: async (phone: string): Promise<void> => {
    await api.delete(`/blocked-phones/${encodeURIComponent(phone)}`)
  },
}

export default blockedPhoneService
