import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable, firstValueFrom } from 'rxjs';
import { API_CONFIG } from '../config/api.config';
import {
  ConfirmLogoUploadRequest,
  LogoUploadUrlRequest,
  LogoUploadUrlResponse,
  OfficeBrandingDto,
  UpdateOfficeBrandingRequest
} from '../models/branding.model';

export const SVG_BLOCKED_ERROR = 'يُسمح فقط بصور PNG أو WebP أو JPG';
export const MAX_LOGO_INPUT_BYTES = 2 * 1024 * 1024;
export const MAX_LOGO_RESIZED_BYTES = 300 * 1024;
export const MAX_LOGO_DIMENSION_PX = 512;

const ALLOWED_RASTER_TYPES = new Set(['image/png', 'image/webp', 'image/jpeg']);
const ALLOWED_RASTER_EXTS = ['.png', '.webp', '.jpg', '.jpeg'];

export interface PreparedLogoAsset {
  blob: Blob;
  fileName: string;
  contentType: string;
  fileSizeBytes: number;
}

export function isSvgImageFile(file: Pick<File, 'name' | 'type'>): boolean {
  const name = (file.name || '').trim().toLowerCase();
  const type = (file.type || '').trim().toLowerCase();
  return name.endsWith('.svg') || type.includes('svg');
}

export function inferRasterContentType(fileName: string, mimeType?: string | null): string {
  const cleanType = (mimeType || '').trim().toLowerCase();
  if (cleanType === 'image/jpg') {
    return 'image/jpeg';
  }
  if (ALLOWED_RASTER_TYPES.has(cleanType)) {
    return cleanType;
  }
  const cleanName = (fileName || '').trim().toLowerCase();
  if (cleanName.endsWith('.jpg') || cleanName.endsWith('.jpeg')) {
    return 'image/jpeg';
  }
  if (cleanName.endsWith('.webp')) {
    return 'image/webp';
  }
  return 'image/png';
}

export function validateRasterImageFile(
  file: Pick<File, 'name' | 'type' | 'size'>,
  maxBytes = MAX_LOGO_INPUT_BYTES
): string | null {
  if (isSvgImageFile(file)) {
    return SVG_BLOCKED_ERROR;
  }
  const name = (file.name || '').trim().toLowerCase();
  const type = (file.type || '').trim().toLowerCase();
  const hasAllowedExt = ALLOWED_RASTER_EXTS.some((ext) => name.endsWith(ext));
  const hasAllowedType = !type || ALLOWED_RASTER_TYPES.has(type);
  if (!hasAllowedExt || !hasAllowedType) {
    return SVG_BLOCKED_ERROR;
  }
  if (!Number.isFinite(file.size) || file.size <= 0) {
    return 'الملف المحدد فارغ أو غير صالح.';
  }
  if (file.size > maxBytes) {
    const mb = (maxBytes / (1024 * 1024)).toFixed(0);
    return `حجم الصورة يتجاوز الحد الأقصى (${mb} ميجابايت).`;
  }
  return null;
}

@Injectable({
  providedIn: 'root'
})
export class BrandingService {
  private readonly http = inject(HttpClient);

  getBranding(): Observable<OfficeBrandingDto> {
    const url = `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.branding.get}`;
    return this.http.get<OfficeBrandingDto>(url);
  }

  updateBranding(req: UpdateOfficeBrandingRequest): Observable<OfficeBrandingDto> {
    const url = `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.branding.update}`;
    return this.http.put<OfficeBrandingDto>(url, req);
  }

  requestLogoUploadUrl(req: LogoUploadUrlRequest): Observable<LogoUploadUrlResponse> {
    const url = `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.branding.logoUploadUrl}`;
    return this.http.post<LogoUploadUrlResponse>(url, req);
  }

  confirmLogoUpload(req: ConfirmLogoUploadRequest): Observable<OfficeBrandingDto> {
    const url = `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.branding.logoConfirm}`;
    return this.http.post<OfficeBrandingDto>(url, req);
  }

  /**
   * Direct R2 presigned PUT upload.
   * Sends exact Content-Type matching the presigned URL signature; the browser transmits exact Content-Length matching blob.size.
   */
  putObjectToPresignedUrl(putUrl: string, blob: Blob, contentType: string): Observable<string> {
    const headers = new HttpHeaders({
      'Content-Type': contentType
    });
    return this.http.put(putUrl, blob, { headers, responseType: 'text' });
  }

  async prepareLogoForUpload(file: File): Promise<PreparedLogoAsset> {
    const validationError = validateRasterImageFile(file, MAX_LOGO_INPUT_BYTES);
    if (validationError) {
      throw new Error(validationError);
    }

    const resized = await this.resizeToWebp(file);
    return resized;
  }

  async uploadLogo(file: File): Promise<OfficeBrandingDto> {
    const prepared = await this.prepareLogoForUpload(file);
    const presigned = await firstValueFrom(
      this.requestLogoUploadUrl({
        fileName: prepared.fileName,
        contentType: prepared.contentType,
        fileSizeBytes: prepared.fileSizeBytes
      })
    );

    await firstValueFrom(
      this.putObjectToPresignedUrl(presigned.putUrl, prepared.blob, prepared.contentType)
    );

    return await firstValueFrom(
      this.confirmLogoUpload({
        key: presigned.key,
        contentType: prepared.contentType,
        fileSizeBytes: prepared.fileSizeBytes
      })
    );
  }

  private async resizeToWebp(file: File): Promise<PreparedLogoAsset> {
    if (typeof document === 'undefined' || typeof Image === 'undefined') {
      return {
        blob: file,
        fileName: file.name,
        contentType: inferRasterContentType(file.name, file.type),
        fileSizeBytes: file.size
      };
    }

    const objectUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () => reject(new Error('تعذر قراءة ملف الصورة.'));
        image.src = objectUrl;
      });

      const srcWidth = img.naturalWidth || img.width || MAX_LOGO_DIMENSION_PX;
      const srcHeight = img.naturalHeight || img.height || MAX_LOGO_DIMENSION_PX;
      const maxDim = Math.max(srcWidth, srcHeight);
      const scale = maxDim > MAX_LOGO_DIMENSION_PX ? MAX_LOGO_DIMENSION_PX / maxDim : 1;
      const targetWidth = Math.max(1, Math.round(srcWidth * scale));
      const targetHeight = Math.max(1, Math.round(srcHeight * scale));

      const canvas = document.createElement('canvas');
      canvas.width = targetWidth;
      canvas.height = targetHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('تعذر تهيئة معالج الصور في المتصفح.');
      }
      ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

      const qualities = [0.88, 0.78, 0.68, 0.56, 0.44];
      let chosenBlob: Blob | null = null;

      for (const quality of qualities) {
        const candidate = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob((b) => resolve(b), 'image/webp', quality)
        );
        if (!candidate) break;
        chosenBlob = candidate;
        if (candidate.size <= MAX_LOGO_RESIZED_BYTES) {
          break;
        }
      }

      if (chosenBlob && chosenBlob.size <= MAX_LOGO_RESIZED_BYTES) {
        const baseName = file.name.replace(/\.[^/.]+$/, '') || 'logo';
        return {
          blob: chosenBlob,
          fileName: `${baseName}.webp`,
          contentType: 'image/webp',
          fileSizeBytes: chosenBlob.size
        };
      }

      if (file.size <= MAX_LOGO_RESIZED_BYTES) {
        return {
          blob: file,
          fileName: file.name,
          contentType: inferRasterContentType(file.name, file.type),
          fileSizeBytes: file.size
        };
      }

      if (chosenBlob) {
        const baseName = file.name.replace(/\.[^/.]+$/, '') || 'logo';
        return {
          blob: chosenBlob,
          fileName: `${baseName}.webp`,
          contentType: 'image/webp',
          fileSizeBytes: chosenBlob.size
        };
      }

      throw new Error('تعذر ضغط الشعار إلى الحجم المطلوب (<= 300 KB).');
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  }
}
