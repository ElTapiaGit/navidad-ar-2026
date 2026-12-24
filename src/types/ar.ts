export type AppScreen = 'welcome' | 'camera'

export type AccessoryType = 'santa' | 'reno' | 'duende' | 'grinch'

export type CameraFacingMode = 'user' | 'environment'

export interface CapturedPhoto {
  dataUrl: string
  blob: Blob
  fileName: string
}

export interface TrackedFaceAssignment {
  id: number
  cx: number
  cy: number
  accessory: AccessoryType
  lastSeen: number
}
