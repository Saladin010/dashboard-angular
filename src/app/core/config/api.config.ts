export const API_CONFIG = {
  dashboardOrigin: 'https://dashboard-angular-4gb.pages.dev',
  baseUrl: 'https://orcaz.runasp.net/api/v1',
  publicShareBaseUrl: 'https://orcaz.runasp.net',
  viewerBaseUrl: 'https://viewer-web.pages.dev',
  studioBaseUrl: 'https://studio-editor-dmx.pages.dev',
  endpoints: {
    auth: {
      login: '/auth/login',
      refresh: '/auth/refresh',
      logout: '/auth/logout'
    },
    users: {
      list: '/admin/users',
      create: '/admin/users',
      patch: (id: string) => `/admin/users/${id}`
    },
    adminTenants: {
      list: '/admin/tenants',
      create: '/admin/tenants',
      patch: (tenantId: string) => `/admin/tenants/${tenantId}`,
      createAdmin: (tenantId: string) => `/admin/tenants/${tenantId}/admin`
    },
    branding: {
      get: '/office/branding',
      update: '/office/branding',
      logoUploadUrl: '/office/branding/logo/upload-url',
      logoConfirm: '/office/branding/logo/confirm'
    },
    furniture: {
      list: '/furniture',
      uploadUrl: '/furniture/upload-url',
      create: '/furniture',
      patch: (assetId: string) => `/furniture/${assetId}`,
      delete: (assetId: string) => `/furniture/${assetId}`
    },
    adminFurniture: {
      list: '/admin/furniture',
      uploadUrl: '/admin/furniture/upload-url',
      create: '/admin/furniture',
      patch: (assetId: string) => `/admin/furniture/${assetId}`,
      delete: (assetId: string) => `/admin/furniture/${assetId}`
    },
    furnitureJobs: {
      list: '/furniture-jobs',
      create: '/furniture-jobs',
      uploadComplete: (jobId: string) => `/furniture-jobs/${jobId}/upload-complete`,
      retry: (jobId: string) => `/furniture-jobs/${jobId}/retry`
    },
    adminFurnitureJobs: {
      list: '/admin/furniture-jobs',
      create: '/admin/furniture-jobs',
      uploadComplete: (jobId: string) => `/admin/furniture-jobs/${jobId}/upload-complete`,
      retry: (jobId: string) => `/admin/furniture-jobs/${jobId}/retry`
    },
    properties: {
      list: '/properties',
      create: '/properties',
      get: (id: string) => `/properties/${id}`,
      update: (id: string) => `/properties/${id}`,
      scans: (id: string) => `/properties/${id}/scans`,
      assembly: (propertyId: string) => `/properties/${propertyId}/assembly`,
      publishAssembly: (propertyId: string) => `/properties/${propertyId}/assembly/publish`,
      shareLinks: (id: string) => `/properties/${id}/share-links`,
      createShareLink: (id: string) => `/properties/${id}/share-links`,
      revokeShareLink: (linkId: string) => `/share-links/${linkId}`
    },
    scans: {
      get: (scanId: string) => `/scans/${scanId}`,
      preview: (scanId: string) => `/scans/${scanId}/preview`,
      uploadComplete: (scanId: string) => `/scans/${scanId}/upload-complete`,
      dispatchToken: (scanId: string) => `/scans/${scanId}/dispatch-token`,
      retry: (scanId: string) => `/scans/${scanId}/retry`,
      sceneConfig: (scanId: string) => `/scans/${scanId}/scene-config`,
      publish: (scanId: string) => `/scans/${scanId}/publish`
    },
    public: {
      share: (token: string) => `/public/share/${token}`,
      viewBeacon: (token: string) => `/public/share/${token}/view`
    }
  }
};
