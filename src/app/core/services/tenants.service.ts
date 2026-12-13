import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { API_CONFIG } from '../config/api.config';
import { UserDto } from '../models/auth.model';
import {
  CreateTenantAdminRequest,
  CreateTenantRequest,
  PaginatedListOfTenantSummaryDto,
  PatchTenantRequest,
  TenantDto
} from '../models/tenant.model';

export interface TenantFilterParams {
  page?: number;
  pageSize?: number;
  isActive?: boolean;
}

@Injectable({
  providedIn: 'root'
})
export class TenantsService {
  private readonly http = inject(HttpClient);

  getTenants(filters?: TenantFilterParams): Observable<PaginatedListOfTenantSummaryDto> {
    let params = new HttpParams();
    if (filters) {
      if (filters.page !== undefined) params = params.set('page', filters.page.toString());
      if (filters.pageSize !== undefined) params = params.set('pageSize', filters.pageSize.toString());
      if (filters.isActive !== undefined) params = params.set('isActive', filters.isActive.toString());
    }
    const url = `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.adminTenants.list}`;
    return this.http.get<PaginatedListOfTenantSummaryDto>(url, { params });
  }

  createTenant(req: CreateTenantRequest): Observable<TenantDto> {
    const url = `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.adminTenants.create}`;
    return this.http.post<TenantDto>(url, req);
  }

  patchTenant(tenantId: string, req: PatchTenantRequest): Observable<TenantDto> {
    const url = `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.adminTenants.patch(tenantId)}`;
    return this.http.patch<TenantDto>(url, req);
  }

  createTenantAdmin(tenantId: string, req: CreateTenantAdminRequest): Observable<UserDto> {
    const url = `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.adminTenants.createAdmin(tenantId)}`;
    return this.http.post<UserDto>(url, req);
  }
}
