import axios from 'axios'
import api from './api'

export interface RunModalityInfo {
  modality: string
  label: string
  slots: number
  registered: number
  remaining: number
}

export interface RunInfo {
  amount: number
  cardEnabled: boolean
  pixAutomatic: boolean
  registrationsPaused?: boolean
  pendingKits?: number
  modalities: RunModalityInfo[]
}

export interface RunRegistration {
  id: number
  accessKey: string
  modality: string
  amount: number
  extraDonation: number | null
  totalCharged: number
  status: string
  paymentMethod: string
  pixCode: string | null
  pixQrUri: string | null
  checkoutUrl: string | null
  createdAt: string
}

export interface RunStatus {
  id: number
  fullName: string
  modality: string
  shirtSize: string | null
  status: string
  amount: number
  paidAt: string | null
  checkinCode: string | null
  kitDeliveredAt: string | null
  paymentMethod?: string
}

export interface RunVerify {
  id: number
  fullName: string
  modality: string
  shirtSize: string | null
  status: string
  kitDeliveredAt: string | null
  kitDeliveredBy: string | null
  bibNumber: number | null
  qrUri: string
}

export interface RunArrivalResponse {
  id: number
  bibNumber: number
  fullName: string
  modality: string
  gender: string | null
  arrivalTime: string
  timeElapsed: string
  position: number | null
  positionInGender: number | null
  isPrize7k: boolean
}

export interface RunRaceResult {
  modality: string
  startTime: string | null
  started: boolean
  arrivals: RunArrivalResponse[]
}

export interface AdminRunRegistration {
  id: number
  fullName: string
  email: string | null
  phone: string | null
  modality: string
  shirtSize: string | null
  amount: number
  extraDonation: number | null
  totalCharged: number
  paymentMethod: string
  status: string
  paidAt: string | null
  createdAt: string
  kitDeliveredAt: string | null
  kitDeliveredBy: string | null
  birthDate: string | null
  checkinCode: string | null
  paymentRef: string | null
  netAmount: number | null
}

const publicApi = axios.create({ baseURL: import.meta.env.VITE_API_URL })

const runService = {
  info: async (): Promise<RunInfo> => {
    const { data } = await publicApi.get<RunInfo>('/api/public/rum')
    return data
  },
  register: async (request: {
    fullName: string
    email?: string
    phone?: string
    birthDate?: string
    modality: string
    shirtSize?: string
    paymentMethod: string
    extraDonation?: number
    inviteToken?: string
  }): Promise<RunRegistration> => {
    const { data } = await publicApi.post<RunRegistration>('/api/public/rum/registrations', request)
    return data
  },
  status: async (id: number, accessKey: string): Promise<RunStatus> => {
    const { data } = await publicApi.get<RunStatus>(`/api/public/rum/registrations/${id}?key=${accessKey}`)
    return data
  },
  verify: async (code: string): Promise<RunVerify> => {
    const { data } = await publicApi.get<RunVerify>(`/api/public/rum/verify/${code}`)
    return data
  },
  recordArrival: async (bibNumber: number): Promise<RunArrivalResponse> => {
    const { data } = await publicApi.post<RunArrivalResponse>('/api/public/rum/arrival', { bibNumber })
    return data
  },
  getRaceResults: async (modality: string): Promise<RunRaceResult> => {
    const { data } = await publicApi.get<RunRaceResult>(`/api/public/rum/results/${modality}`)
    return data
  },
  startRace: async (modality: string): Promise<RunRaceResult> => {
    const { data } = await publicApi.post<RunRaceResult>(`/api/public/rum/start/${modality}`)
    return data
  },
  kitDelivered: async (code: string): Promise<RunVerify> => {
    const { data } = await api.post<RunVerify>(`/rum/registrations/kit/${code}`)
    return data
  },
  listAdmin: async (): Promise<AdminRunRegistration[]> => {
    const { data } = await api.get<AdminRunRegistration[]>('/rum/registrations')
    return data
  },
  confirmPayment: async (id: number): Promise<RunStatus> => {
    const { data } = await api.post<RunStatus>(`/rum/registrations/${id}/confirm-payment`)
    return data
  },
  cancel: async (id: number): Promise<RunStatus> => {
    const { data } = await api.post<RunStatus>(`/rum/registrations/${id}/cancel`)
    return data
  },
  remove: async (id: number): Promise<void> => {
    await api.delete(`/rum/registrations/${id}`)
  },
  sendRetryEmail: async (id: number): Promise<void> => {
    await api.post(`/rum/registrations/${id}/send-retry-email`)
  },
  paymentLink: async (id: number): Promise<string> => {
    const { data } = await api.post<{ checkoutUrl: string }>(`/rum/registrations/${id}/payment-link`)
    return data.checkoutUrl
  },
  publicPaymentLink: async (id: number, accessKey: string, method?: string): Promise<{ pixCode?: string; pixQrUri?: string; checkoutUrl?: string }> => {
    const params = new URLSearchParams({ key: accessKey })
    if (method) params.set('method', method)
    const { data } = await publicApi.get(`/api/public/rum/registrations/${id}/payment-link?${params}`)
    return data
  },
  resendQrEmail: async (id: number): Promise<void> => {
    await api.post(`/rum/registrations/${id}/resend-qr-email`)
  },
  syncPayment: async (id: number): Promise<AdminRunRegistration> => {
    const { data } = await api.post<AdminRunRegistration>(`/rum/registrations/${id}/sync-payment`)
    return data
  },
  revertPayment: async (id: number): Promise<RunStatus> => {
    const { data } = await api.post<RunStatus>(`/rum/registrations/${id}/revert-payment`)
    return data
  },
  linkPayment: async (id: number, paymentId: string): Promise<AdminRunRegistration> => {
    const { data } = await api.post<AdminRunRegistration>(`/rum/registrations/${id}/link-payment`, { paymentId })
    return data
  },
  claimPayment: async (id: number, fromId: number): Promise<AdminRunRegistration> => {
    const { data } = await api.post<AdminRunRegistration>(`/rum/registrations/${id}/claim-payment`, { fromId })
    return data
  },
  update: async (id: number, data: {
    fullName: string
    email?: string
    phone?: string
    shirtSize?: string
    modality?: string
  }): Promise<AdminRunRegistration> => {
    const { data: result } = await api.put<AdminRunRegistration>(`/rum/registrations/${id}`, data)
    return result
  },
  recadastrar: async (id: number): Promise<AdminRunRegistration> => {
    const { data } = await api.post<AdminRunRegistration>(`/rum/registrations/${id}/recadastrar`)
    return data
  },
  estornarLegado: async (): Promise<{ reverted: number }> => {
    const { data } = await api.post<{ reverted: number }>('/rum/registrations/estornar-legado')
    return data
  },
  importRegistrations: async (payload: {
    registrations: {
      originalId?: number | null
      fullName: string
      email?: string | null
      phone?: string | null
      birthDate?: string | null
      modality: string
      shirtSize?: string | null
      paymentMethod?: string | null
      status?: string | null
      createdAt?: string | null
    }[]
    donations: {
      amount: number
      donorName?: string | null
      donorContact?: string | null
      observation?: string | null
    }[]
    silent?: boolean
  }): Promise<{ created: number; updated: number; skipped: number; errors: string[] }> => {
    const { data } = await api.post('/rum/registrations/import', payload)
    return data
  },
  reconcilePayments: async (rows: { email: string; paymentRef: string }[], silent = false): Promise<{
    created: number
    updated: number
    skipped: number
    errors: string[]
  }> => {
    const { data } = await api.post('/rum/registrations/reconcile', { rows, silent })
    return data
  },
  mpPayments: async (): Promise<{
    paymentId: string | null
    externalReference: string | null
    amount: number | null
    paymentMethod: string | null
    payerEmail: string | null
    payerName: string | null
    status: string | null
    dateCreated: string | null
  }[]> => {
    const { data } = await api.get('/rum/registrations/mp-payments')
    return data
  },
}

export default runService
