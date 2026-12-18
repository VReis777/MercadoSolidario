export interface Family {
  id: number
  responsibleName: string
  cpf: string
  spouseName?: string
  phone?: string
  email?: string
  address?: string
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
  benefitDeliveredAt?: string | null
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
  address?: string
  householdSize: number
  totalIncome: number
  paysRent?: boolean
  rentValue?: number
  disabledCount?: number
  requestReason: string
  origin: string
  referrerName?: string
  observations?: string
  hasChildren?: boolean
  childrenAges?: string
  hasElderly?: boolean
  elderlyAges?: string
  receivesBenefit?: boolean
  benefitDetails?: string
  documentsConsent?: boolean
  registrationChannel?: string
  members?: FamilyMemberRequest[]
}

export interface FamilyUpdateRequest {
  responsibleName: string
  spouseName?: string
  phone?: string
  email?: string
  address?: string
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
  projectName?: string
}

export interface FamilyPageResponse {
  content: Family[]
  totalElements: number
  totalPages: number
  size: number
  number: number
}
