import { PaginatedResponse } from './common.model';

export interface TenantDto {
  id: string;
  name: string;
  slug: string;
  isActive: boolean;
  createdAt: string;
  updatedAt?: string | null;
}

export interface TenantSummaryDto {
  id: string;
  name: string;
  slug: string;
  isActive: boolean;
  usersCount: number;
  propertiesCount: number;
  createdAt: string;
}

export interface CreateTenantRequest {
  name: string;
  slug: string;
  adminFullName: string;
  adminEmail: string;
  adminPassword: string;
  adminOfficePhone: string;
}

export interface PatchTenantRequest {
  name?: string | null;
  isActive?: boolean | null;
}

export interface CreateTenantAdminRequest {
  fullName: string;
  email: string;
  password: string;
  officePhone: string;
}

export type PaginatedListOfTenantSummaryDto = PaginatedResponse<TenantSummaryDto>;
