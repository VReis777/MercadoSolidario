import api from './api'

export interface Family {
  id: number
  responsibleName: string
  cpf: string
  spouseName?: string
  phone?: string
  email?: string
  dependents: number
  householdSize: number
  totalIncome: number
  paysRent?: boolean
  rentValue?: number
  disabledCount?: number
  requestReason: string
  origin: string
  referrerName?: string
  observations?: string
  previousBeneficiary?: boolean
  previousBeneficiaryYears?: string
  previousBeneficiaryNotes?: string
  hasChildren?: boolean
  childrenAges?: string
  hasElderly?: boolean
  elderlyAges?: string
  receivesBenefit?: boolean
  benefitDetails?: string
  documentsConsent?: boolean
  registrationChannel?: string
  referralCoordinator?: string
  benefitCode?: string
  benefitCodeSentAt?: string
  benefitCheckedInAt?: string
  benefitEarlySlot?: boolean
  benefitSlotTime?: string | null
  benefitConfirmedAt?: string | null
  waivesBenefit?: boolean
  waivesBenefitNote?: string
  waivesBenefitAt?: string
  priorityAdjustment?: number
  priorityAdjustmentNote?: string
  status: string
  createdAt: string
  updatedAt: string
  members: FamilyMember[]
}

export interface FamilyMember {
  id: number
  name: string
  cpf?: string
  birthDate?: string
  relationship?: string
  observations?: string
  createdAt: string
  updatedAt: string
}

export interface FamilyCreateRequest {
  responsibleName: string
  cpf: string
  spouseName?: string
  phone?: string
  email?: string
  householdSize: number
  totalIncome: number
  paysRent?: boolean
  rentValue?: number
  disabledCount?: number
  requestReason: string
  origin: string
  referrerName?: string
  observations?: string
  members?: FamilyMemberRequest[]
}

export interface FamilyUpdateRequest {
  responsibleName: string
  spouseName?: string
  phone?: string
  email?: string
  householdSize: number
  totalIncome: number
  paysRent?: boolean
  rentValue?: number
  disabledCount?: number
  requestReason: string
  origin: string
  referrerName?: string
  observations?: string
  members?: FamilyMemberRequest[]
}

export interface FamilyMemberRequest {
  name: string
  cpf?: string
  birthDate?: string
  relationship?: string
  observations?: string
}

export interface FamilySearchRequest {
  name?: string
  cpf?: string
  householdSize?: number
  minIncome?: number
  maxIncome?: number
  origin?: string
  requestReason?: string
  status?: string
}

export interface FamilyPageResponse {
  content: Family[]
  totalElements: number
  totalPages: number
  size: number
  number: number
}

export interface BenefitQrResponse {
  familyId: number
  responsibleName: string
  benefitCode: string
  verifyUrl: string
  qrCodeDataUri: string
  sentAt?: string
}

export interface BenefitQrSendItem {
  familyId: number
  responsibleName?: string
  whatsappQueued: boolean
  whatsappError?: string
  emailSent: boolean
  emailError?: string
}

export interface BenefitVerifyResponse {
  valid: boolean
  firstName?: string
  maskedCpf?: string
  message: string
  slotTime?: string | null
  checkedInAt?: string | null
  deliveredAt?: string | null
}

const familyService = {
  create: async (data: FamilyCreateRequest): Promise<Family> => {
    const response = await api.post<Family>('/families', data)
    return response.data
  },

  search: async (params: FamilySearchRequest & { page?: number; size?: number; sortBy?: string; sortDir?: string }): Promise<FamilyPageResponse> => {
    const response = await api.get<FamilyPageResponse>('/families', { params })
    return response.data
  },

  getById: async (id: number): Promise<Family> => {
    const response = await api.get<Family>(`/families/${id}`)
    return response.data
  },

  getReferralProjects: async (): Promise<string[]> => {
    const response = await api.get<string[]>('/families/referral-projects')
    return response.data
  },

  update: async (id: number, data: FamilyUpdateRequest): Promise<Family> => {
    const response = await api.put<Family>(`/families/${id}`, data)
    return response.data
  },

  getBenefitQr: async (id: number): Promise<BenefitQrResponse> => {
    const response = await api.get<BenefitQrResponse>(`/families/${id}/benefit-qr`)
    return response.data
  },

  sendBenefitQr: async (familyIds: number[]): Promise<BenefitQrSendItem[]> => {
    const response = await api.post<BenefitQrSendItem[]>('/families/benefit-qr/send', { familyIds })
    return response.data
  },

  contemplate: async (id: number): Promise<Family> => {
    const response = await api.post<Family>(`/families/${id}/contemplate`)
    return response.data
  },

  setBenefitWaiver: async (id: number, waived: boolean, note?: string): Promise<Family> => {
    const response = await api.post<Family>(`/families/${id}/benefit-waiver`, { waived, note })
    return response.data
  },

  exportWorkbook: async (): Promise<Blob> => {
    const response = await api.get('/families/export', { responseType: 'blob' })
    return response.data as Blob
  },

  exportContemplatedWorkbook: async (): Promise<Blob> => {
    const response = await api.get('/families/export-contemplated', { responseType: 'blob' })
    return response.data as Blob
  },

  lookupByBenefitCode: async (code: string): Promise<Family> => {
    const response = await api.get<Family>(`/families/benefit-lookup/${encodeURIComponent(code)}`)
    return response.data
  },

  benefitCheckin: async (id: number): Promise<Family> => {
    const response = await api.post<Family>(`/families/${id}/benefit-checkin`)
    return response.data
  },

  benefitComplete: async (id: number): Promise<Family> => {
    const response = await api.post<Family>(`/families/${id}/benefit-complete`)
    return response.data
  },

  contemplated: async (): Promise<Family[]> => {
    const response = await api.get<Family[]>('/families/contemplated')
    return response.data
  },

  setEarlySlot: async (id: number, enabled: boolean): Promise<Family> => {
    const response = await api.post<Family>(`/families/${id}/early-slot`, { enabled })
    return response.data
  },

  setBenefitSlot: async (id: number, time: string | null): Promise<Family> => {
    const response = await api.post<Family>(`/families/${id}/benefit-slot`, { time })
    return response.data
  },

  setBenefitConfirmed: async (id: number, confirmed: boolean): Promise<Family> => {
    const response = await api.post<Family>(`/families/${id}/benefit-confirm`, { confirmed })
    return response.data
  },

  assignBenefitSlots: async (): Promise<Family[]> => {
    const response = await api.post<Family[]>('/families/assign-benefit-slots')
    return response.data
  },

  deliveryQueue: async (): Promise<Family[]> => {
    const response = await api.get<Family[]>('/families/delivery-queue')
    return response.data
  },

  deliverBenefit: async (id: number, items: { productId: number; quantity: number }[], observation?: string): Promise<{ distributionId?: number; familyStatus: string }> => {
    const response = await api.post(`/families/${id}/benefit-deliver`, { items, observation })
    return response.data
  },

  verifyBenefitCode: async (code: string): Promise<BenefitVerifyResponse> => {
    const response = await api.get<BenefitVerifyResponse>(`/public/benefit-verify/${encodeURIComponent(code)}`)
    return response.data
  },

  updateStatus: async (id: number, status: string): Promise<Family> => {
    const response = await api.patch<Family>(`/families/${id}/status`, null, { params: { status } })
    return response.data
  },

  listMembers: async (familyId: number): Promise<FamilyMember[]> => {
    const response = await api.get<FamilyMember[]>(`/families/${familyId}/members`)
    return response.data
  },

  getMember: async (familyId: number, memberId: number): Promise<FamilyMember> => {
    const response = await api.get<FamilyMember>(`/families/${familyId}/members/${memberId}`)
    return response.data
  },

  addMember: async (familyId: number, data: FamilyMemberRequest): Promise<FamilyMember> => {
    const response = await api.post<FamilyMember>(`/families/${familyId}/members`, data)
    return response.data
  },

  updateMember: async (familyId: number, memberId: number, data: FamilyMemberRequest): Promise<FamilyMember> => {
    const response = await api.put<FamilyMember>(`/families/${familyId}/members/${memberId}`, data)
    return response.data
  },

  deleteMember: async (familyId: number, memberId: number): Promise<void> => {
    await api.delete(`/families/${familyId}/members/${memberId}`)
  }
}

export default familyService
