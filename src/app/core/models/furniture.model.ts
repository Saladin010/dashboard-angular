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
