import { Routes } from '@angular/router';
import { LoginComponent } from './features/auth/login.component';
import { LayoutComponent } from './layout/layout.component';
import { DashboardHomeComponent } from './features/dashboard/dashboard-home.component';
import { authGuard } from './core/guards/auth.guard';
import { roleGuard } from './core/guards/role.guard';
import type { StudioWrapperComponent } from './features/studio/studio-wrapper.component';

export const routes: Routes = [
  {
    path: 'login',
    component: LoginComponent
  },
  {
    path: '',
    component: LayoutComponent,
    canActivate: [authGuard],
    children: [
      {
        path: '',
        pathMatch: 'full',
        redirectTo: 'dashboard'
      },
      {
        path: 'dashboard',
        component: DashboardHomeComponent,
        canActivate: [roleGuard],
        data: { roles: ['Admin', 'Agent'] }
      },
      {
        path: 'properties',
        loadComponent: () => import('./features/properties/properties-crm.component').then(m => m.PropertiesCrmComponent),
        canActivate: [roleGuard],
        data: { roles: ['Admin', 'Agent'] }
      },
      {
        path: 'agents',
        loadComponent: () => import('./features/agents/agents-management.component').then(m => m.AgentsManagementComponent),
        canActivate: [roleGuard],
        data: { roles: ['Admin'] }
      },
      {
        path: 'users',
        redirectTo: 'agents'
      },
      {
        path: 'settings/branding',
        loadComponent: () => import('./features/branding/branding-settings.component').then(m => m.BrandingSettingsComponent),
        canActivate: [roleGuard],
        data: { roles: ['Admin'] }
      },
      {
        path: 'furniture',
        loadComponent: () => import('./features/furniture/furniture-catalog.component').then(m => m.FurnitureCatalogComponent),
        canActivate: [roleGuard],
        data: { roles: ['Admin', 'Agent'] }
      },
      {
        path: 'admin/tenants',
        loadComponent: () => import('./features/admin-tenants/admin-tenants.component').then(m => m.AdminTenantsComponent),
        canActivate: [roleGuard],
        data: { roles: ['SuperAdmin'] }
      },
      {
        path: 'admin/furniture',
        loadComponent: () => import('./features/furniture/furniture-catalog.component').then(m => m.FurnitureCatalogComponent),
        canActivate: [roleGuard],
        data: { roles: ['SuperAdmin'], adminMode: true }
      },
      {
        path: 'scans',
        loadComponent: () => import('./features/scan-jobs/scan-jobs-monitor.component').then(m => m.ScanJobsMonitorComponent),
        canActivate: [roleGuard],
        data: { roles: ['Admin', 'Agent'] }
      },
      {
        path: 'studio/property/:propertyId',
        loadComponent: () => import('./features/studio/studio-wrapper.component').then(m => m.StudioWrapperComponent),
        canActivate: [roleGuard],
        data: { roles: ['Admin', 'Agent'] },
        canDeactivate: [(component: StudioWrapperComponent) => component.canDeactivate()]
      },
      {
        path: 'studio/:scanId',
        loadComponent: () => import('./features/studio/studio-wrapper.component').then(m => m.StudioWrapperComponent),
        canActivate: [roleGuard],
        data: { roles: ['Admin', 'Agent'] },
        canDeactivate: [(component: StudioWrapperComponent) => component.canDeactivate()]
      },
      {
        path: 'studio',
        loadComponent: () => import('./features/studio/studio-wrapper.component').then(m => m.StudioWrapperComponent),
        canActivate: [roleGuard],
        data: { roles: ['Admin', 'Agent'] }
      }
    ]
  },
  {
    path: '**',
    redirectTo: 'dashboard'
  }
];
