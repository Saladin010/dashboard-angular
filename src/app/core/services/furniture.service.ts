import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Observable, firstValueFrom } from 'rxjs';
import { API_CONFIG } from '../config/api.config';
import {
  ConfirmFurnitureUploadRequest,
  FurnitureAssetDto,
  FurnitureScope,
  FurnitureUploadUrlRequest,
  FurnitureUploadUrlResponse,
  PaginatedListOfFurnitureAssetDto,
  PatchFurnitureAssetRequest
} from '../models/furniture.model';
import { inferRasterContentType, validateRasterImageFile } from './branding.service';

export const MAX_GLB_BYTES = 25 * 1024 * 1024; // 25 MB
export const MOBILE_ADVISORY_GLB_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_THUMBNAIL_BYTES = 2 * 1024 * 1024; // 2 MB

export interface FurnitureFilterParams {
  category?: string;
  scope?: FurnitureScope;
  page?: number;
  pageSize?: number;
}

export function validateGlbFile(file: Pick<File, 'name' | 'size'>): string | null {
  const name = (file.name || '').trim().toLowerCase();
  if (!name.endsWith('.glb')) {
    return 'يُسمح فقط بملفات النماذج ثلاثية الأبعاد بصيغة .glb';
  }
  if (!Number.isFinite(file.size) || file.size <= 0) {
    return 'ملف الـ .glb فارغ أو غير صالح.';
  }
  if (file.size > MAX_GLB_BYTES) {
    return 'حجم ملف الـ .glb يتجاوز الحد الأقصى المسموح (25 ميجابايت).';
  }
  return null;
}

export function validateFurnitureThumbnail(file: Pick<File, 'name' | 'type' | 'size'>): string | null {
  return validateRasterImageFile(file, MAX_THUMBNAIL_BYTES);
}

export function isLargeGlbForMobile(sizeBytes: number): boolean {
  return Number.isFinite(sizeBytes) && sizeBytes > MOBILE_ADVISORY_GLB_BYTES;
}

export function extractFileExtension(fileName: string, fallback = 'png'): string {
  const match = /\.([a-zA-Z0-9]+)$/.exec((fileName || '').trim());
  if (!match) return fallback;
  return match[1].toLowerCase() === 'jpeg' ? 'jpg' : match[1].toLowerCase();
}

@Injectable({
  providedIn: 'root'
})
export class FurnitureService {
  private readonly http = inject(HttpClient);

  getCatalog(
    filters?: FurnitureFilterParams,
    isAdminMode = false
  ): Observable<PaginatedListOfFurnitureAssetDto> {
    let params = new HttpParams();
    if (filters) {
      if (filters.category) params = params.set('category', filters.category);
      if (!isAdminMode && filters.scope) params = params.set('scope', filters.scope);
      if (filters.page !== undefined) params = params.set('page', filters.page.toString());
      if (filters.pageSize !== undefined) params = params.set('pageSize', filters.pageSize.toString());
    }

    const endpoint = isAdminMode
      ? API_CONFIG.endpoints.adminFurniture.list
      : API_CONFIG.endpoints.furniture.list;
    return this.http.get<PaginatedListOfFurnitureAssetDto>(`${API_CONFIG.baseUrl}${endpoint}`, {
      params
    });
  }

  requestUploadUrl(
    req: FurnitureUploadUrlRequest,
    isAdminMode = false
  ): Observable<FurnitureUploadUrlResponse> {
    const endpoint = isAdminMode
      ? API_CONFIG.endpoints.adminFurniture.uploadUrl
      : API_CONFIG.endpoints.furniture.uploadUrl;
    return this.http.post<FurnitureUploadUrlResponse>(`${API_CONFIG.baseUrl}${endpoint}`, req);
  }

  confirmCreate(
    req: ConfirmFurnitureUploadRequest,
    isAdminMode = false
  ): Observable<FurnitureAssetDto> {
    const endpoint = isAdminMode
      ? API_CONFIG.endpoints.adminFurniture.create
      : API_CONFIG.endpoints.furniture.create;
    return this.http.post<FurnitureAssetDto>(`${API_CONFIG.baseUrl}${endpoint}`, req);
  }

  patchAsset(
    assetId: string,
    req: PatchFurnitureAssetRequest,
    isAdminMode = false
  ): Observable<FurnitureAssetDto> {
    const endpoint = isAdminMode
      ? API_CONFIG.endpoints.adminFurniture.patch(assetId)
      : API_CONFIG.endpoints.furniture.patch(assetId);
    return this.http.patch<FurnitureAssetDto>(`${API_CONFIG.baseUrl}${endpoint}`, req);
  }

  archiveAsset(assetId: string, isAdminMode = false): Observable<void> {
    const endpoint = isAdminMode
      ? API_CONFIG.endpoints.adminFurniture.delete(assetId)
      : API_CONFIG.endpoints.furniture.delete(assetId);
    return this.http.delete<void>(`${API_CONFIG.baseUrl}${endpoint}`);
  }

  putObjectToPresignedUrl(putUrl: string, blob: Blob, contentType: string): Observable<string> {
    const headers = new HttpHeaders({
      'Content-Type': contentType
    });
    return this.http.put(putUrl, blob, { headers, responseType: 'text' });
  }

  async uploadAndCreateAsset(
    params: {
      name: string;
      category: string;
      defaultWidthMeters: number;
      defaultDepthMeters: number;
      defaultHeightMeters: number;
      modelFile: File;
      thumbnailFile?: File | null;
    },
    isAdminMode = false
  ): Promise<FurnitureAssetDto> {
    const glbError = validateGlbFile(params.modelFile);
    if (glbError) throw new Error(glbError);

    if (params.thumbnailFile) {
      const thumbError = validateFurnitureThumbnail(params.thumbnailFile);
      if (thumbError) throw new Error(thumbError);
    }

    const modelContentType = 'model/gltf-binary';
    const thumbContentType = params.thumbnailFile
      ? inferRasterContentType(params.thumbnailFile.name, params.thumbnailFile.type)
      : null;

    const presigned = await firstValueFrom(
      this.requestUploadUrl(
        {
          modelFileName: params.modelFile.name,
          modelContentType,
          modelSizeBytes: params.modelFile.size,
          thumbnailFileName: params.thumbnailFile ? params.thumbnailFile.name : null,
          thumbnailContentType: thumbContentType,
          thumbnailSizeBytes: params.thumbnailFile ? params.thumbnailFile.size : null
        },
        isAdminMode
      )
    );

    const uploads: Promise<string>[] = [
      firstValueFrom(
        this.putObjectToPresignedUrl(presigned.modelPutUrl, params.modelFile, modelContentType)
      )
    ];

    if (params.thumbnailFile && presigned.thumbnailPutUrl && thumbContentType) {
      uploads.push(
        firstValueFrom(
          this.putObjectToPresignedUrl(
            presigned.thumbnailPutUrl,
            params.thumbnailFile,
            thumbContentType
          )
        )
      );
    }

    await Promise.all(uploads);

    return await firstValueFrom(
      this.confirmCreate(
        {
          assetId: presigned.assetId,
          name: params.name.trim(),
          category: params.category,
          modelExtension: 'glb',
          thumbnailExtension: params.thumbnailFile
            ? extractFileExtension(params.thumbnailFile.name, 'png')
            : null,
          defaultWidthMeters: params.defaultWidthMeters,
          defaultDepthMeters: params.defaultDepthMeters,
          defaultHeightMeters: params.defaultHeightMeters
        },
        isAdminMode
      )
    );
  }
}
