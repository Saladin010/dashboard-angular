export interface OfficeBrandingDto {
  displayName?: string | null;
  defaultContactName?: string | null;
  logoUrl?: string | null;
  hasCustomLogo: boolean;
  primaryColor?: string | null;
  accentColor?: string | null;
  whatsAppNumber?: string | null;
}

export interface UpdateOfficeBrandingRequest {
  displayName?: string | null;
  primaryColor?: string | null;
  accentColor?: string | null;
  whatsAppNumber?: string | null;
}

export interface LogoUploadUrlRequest {
  fileName: string;
  contentType: string;
  fileSizeBytes: number;
}

export interface LogoUploadUrlResponse {
  key: string;
  putUrl: string;
  expiresAtUtc: string;
}

export interface ConfirmLogoUploadRequest {
  key: string;
  contentType: string;
  fileSizeBytes: number;
}
