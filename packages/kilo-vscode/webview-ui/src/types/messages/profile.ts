// CannonBolt notification types (mirrored from kilo-gateway)
export interface CannonBoltcodeNotificationAction {
  actionText: string
  actionURL: string
}

export interface CannonBoltcodeNotification {
  id: string
  title: string
  message: string
  action?: CannonBoltcodeNotificationAction
  showIn?: string[]
  suggestModelId?: string
}

// Profile types from kilo-gateway
export interface CannonBoltcodeBalance {
  balance: number
}

export interface CannonBoltPassState {
  currentPeriodBaseCreditsUsd: number
  currentPeriodUsageUsd: number
  currentPeriodBonusCreditsUsd: number
  nextBillingAt?: string | null
}

export interface ProfileData {
  profile: {
    email: string
    name?: string
    organizations?: Array<{ id: string; name: string; role: string }>
    selectedOrganizationId?: string
    hasPersonalAccount?: boolean
  }
  balance: CannonBoltcodeBalance | null
  kiloPass: CannonBoltPassState | null
  currentOrgId: string | null
}
