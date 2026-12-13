import { PaginatedResponse } from './common.model';

export type FurnitureCategory =
  | 'Sofa'
  | 'Bed'
  | 'Dining'
  | 'Table'
  | 'Chair'
  | 'Storage'
  | 'Decor'
  | 'Lighting';

export const FURNITURE_CATEGORIES: readonly FurnitureCategory[] = [
  'Sofa',
  'Bed',
  'Dining',
  'Table',
  'Chair',
  'Storage',
  'Decor',
  'Lighting'
];

export type FurnitureScope = 'all' | 'tenant' | 'shared';

export interface FurnitureAssetDto {
  id: string;
  tenantId?: string | null;
  isShared: boolean;
  name: string;
  category: FurnitureCategory | string;
  signedModelUrl: string;
  signedThumbnailUrl?: string | null;
  defaultWidthMeters: number;
  defaultDepthMeters: number;
  defaultHeightMeters: number;
  fileSizeBytes: number;
  isActive: boolean;
  createdAt: string;
  updatedAt?: string | null;
}

export interface FurnitureUploadUrlRequest {
  modelFileName?: string;
  modelContentType: string;
  modelSizeBytes: number;
  thumbnailFileName?: string | null;
  thumbnailContentType?: string | null;
  thumbnailSizeBytes?: number | null;
}

export interface FurnitureUploadUrlResponse {
  assetId: string;
  modelKey: string;
  modelPutUrl: string;
  thumbnailKey?: string | null;
  thumbnailPutUrl?: string | null;
  expiresAtUtc: string;
}

export interface ConfirmFurnitureUploadRequest {
  assetId: string;
  name: string;
  category: FurnitureCategory | string;
  modelExtension: string;
  thumbnailExtension?: string | null;
  defaultWidthMeters: number;
  defaultDepthMeters: number;
  defaultHeightMeters: number;
}

export interface PatchFurnitureAssetRequest {
  name?: string | null;
  category?: FurnitureCategory | string | null;
  defaultWidthMeters?: number | null;
  defaultDepthMeters?: number | null;
  defaultHeightMeters?: number | null;
}

export type PaginatedListOfFurnitureAssetDto = PaginatedResponse<FurnitureAssetDto>;

export type FurnitureJobViewMode = 'SingleView' | 'MultiView';
export type FurnitureJobStatus =
  | 'Uploading'
  | 'PendingProcessing'
  | 'Processing'
  | 'Completed'
  | 'Failed';
export type FurnitureJobViewKey = 'single' | 'front' | 'back' | 'left' | 'right';

export interface CreateFurnitureJobImageInput {
  view: FurnitureJobViewKey | string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
}

export interface CreateFurnitureJobRequest {
  name: string;
  category: FurnitureCategory | string;
  defaultWidthMeters: number;
  defaultDepthMeters: number;
  defaultHeightMeters: number;
  images: CreateFurnitureJobImageInput[];
}

export interface FurnitureJobUploadSlotDto {
  view: FurnitureJobViewKey | string;
  resumableUploadUrl: string;
}

export interface CreateFurnitureJobResponse {
  jobId: string;
  targetAssetId: string;
  viewMode: FurnitureJobViewMode | string;
  uploads: FurnitureJobUploadSlotDto[];
}

export interface CompleteFurnitureJobImageDto {
  view: FurnitureJobViewKey | string;
  driveFileId: string;
}

export interface CompleteFurnitureJobUploadRequest {
  images: CompleteFurnitureJobImageDto[];
}

export interface FurnitureJobInputImageDto {
  view: FurnitureJobViewKey | string;
  driveFileId?: string | null;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
}

export interface FurnitureGenerationJobDto {
  id: string;
  tenantId?: string | null;
  isShared?: boolean;
  targetAssetId: string;
  name: string;
  category: FurnitureCategory | string;
  defaultWidthMeters: number;
  defaultDepthMeters: number;
  defaultHeightMeters: number;
  viewMode: FurnitureJobViewMode | string;
  status: FurnitureJobStatus | string;
  attemptCount: number;
  resultFurnitureAssetId?: string | null;
  errorMessage?: string | null;
  inputImages?: FurnitureJobInputImageDto[];
  createdAt: string;
  updatedAt?: string | null;
  processingStartedAt?: string | null;
  lastHeartbeatAt?: string | null;
}

export type PaginatedListOfFurnitureGenerationJobDto =
  PaginatedResponse<FurnitureGenerationJobDto>;
