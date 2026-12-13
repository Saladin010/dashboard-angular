import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams, HttpResponse } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { API_CONFIG } from '../config/api.config';
import {
  ScanJobDto,
  ScanPreviewDto,
  DispatchTokenResponse,
  UpdateSceneConfigRequest,
  SceneConfigurationDto,
  PublishScanResultDto,
  CreateScanRequestDto,
  CreateScanResponseDto,
  CompleteUploadRequestDto,
  RefreshMultipartPartsRequestDto,
  RefreshMultipartPartsResponseDto,
  PropertyAssemblyStudioDto,
  PropertyAssemblyStudioPageResult,
  PropertyAssemblyDto,
  SavePropertyAssemblyRequest,
  PublishPropertyAssemblyResultDto
} from '../models/scan.model';

export interface AssemblyStudioPageOptions {
  cursor?: string | null;
  limit?: number;
}

@Injectable({
  providedIn: 'root'
})
export class ScansService {
  private readonly http = inject(HttpClient);

  createScan(propertyId: string, req: CreateScanRequestDto): Observable<CreateScanResponseDto> {
    const url = `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.properties.scans(propertyId)}`;
    return this.http.post<CreateScanResponseDto>(url, req);
  }

  completeUpload(scanId: string, req: CompleteUploadRequestDto): Observable<ScanJobDto> {
    const url = `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.scans.uploadComplete(scanId)}`;
    return this.http.post<ScanJobDto>(url, req);
  }

  getScan(scanId: string): Observable<ScanJobDto> {
    const url = `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.scans.get(scanId)}`;
    return this.http.get<ScanJobDto>(url);
  }

  deleteScan(scanId: string): Observable<void> {
    const url = `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.scans.get(scanId)}`;
    return this.http.delete<void>(url);
  }

  getScanPreview(scanId: string): Observable<ScanPreviewDto> {
    const url = `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.scans.preview(scanId)}`;
    return this.http.get<ScanPreviewDto>(url);
  }

  generateDispatchToken(scanId: string): Observable<DispatchTokenResponse> {
    const url = `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.scans.dispatchToken(scanId)}`;
    return this.http.post<DispatchTokenResponse>(url, {});
  }

  retryFailedRooms(scanId: string): Observable<ScanJobDto> {
    const url = `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.scans.retry(scanId)}`;
    return this.http.post<ScanJobDto>(url, {});
  }

  updateSceneConfig(scanId: string, req: UpdateSceneConfigRequest): Observable<SceneConfigurationDto> {
    const url = `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.scans.sceneConfig(scanId)}`;
    return this.http.put<SceneConfigurationDto>(url, req);
  }

  publishScan(scanId: string): Observable<PublishScanResultDto> {
    const url = `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.scans.publish(scanId)}`;
    return this.http.post<PublishScanResultDto>(url, {});
  }

  refreshMultipartParts(
    scanId: string,
    req?: RefreshMultipartPartsRequestDto
  ): Observable<RefreshMultipartPartsResponseDto> {
    const url = `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.scans.get(scanId)}/multipart-parts`;
    return this.http.post<RefreshMultipartPartsResponseDto>(url, req ?? {});
  }

  getPropertyAssemblyStudio(
    propertyId: string,
    options?: AssemblyStudioPageOptions
  ): Observable<PropertyAssemblyStudioPageResult> {
    const url = `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.properties.assembly(propertyId)}`;
    const limit = options?.limit ?? 20;
    let params = new HttpParams().set('limit', limit.toString());
    if (options?.cursor) {
      params = params.set('cursor', options.cursor);
    }

    return this.http.get<PropertyAssemblyStudioDto>(url, { params, observe: 'response' }).pipe(
      map((response: HttpResponse<PropertyAssemblyStudioDto>) => {
        const hasMoreHeader = response.headers.get('X-Has-More');
        const nextCursorHeader = response.headers.get('X-Next-Cursor');
        const hasMore = hasMoreHeader !== null
          ? hasMoreHeader.trim().toLowerCase() === 'true'
          : false;
        const nextCursor = hasMore && nextCursorHeader ? nextCursorHeader : null;

        return {
          studio: response.body!,
          nextCursor,
          hasMore
        };
      })
    );
  }

  savePropertyAssembly(propertyId: string, req: SavePropertyAssemblyRequest): Observable<PropertyAssemblyDto> {
    const url = `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.properties.assembly(propertyId)}`;
    return this.http.put<PropertyAssemblyDto>(url, req);
  }

  publishPropertyAssembly(
    propertyId: string,
    expectedVersion?: number
  ): Observable<PublishPropertyAssemblyResultDto> {
    const url = `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.properties.publishAssembly(propertyId)}`;
    const body = expectedVersion !== undefined ? { expectedVersion } : {};
    return this.http.post<PublishPropertyAssemblyResultDto>(url, body);
  }
}
