import { Injectable, signal, computed, effect } from '@angular/core';

export type Language = 'ar' | 'en';
export type Direction = 'rtl' | 'ltr';

@Injectable({
  providedIn: 'root'
})
export class I18nService {
  private readonly STORAGE_KEY = 'realestate3d_lang';
  
  // Arabic RTL as default
  readonly currentLang = signal<Language>(this.getInitialLanguage());
  readonly dir = computed<Direction>(() => (this.currentLang() === 'ar' ? 'rtl' : 'ltr'));
  readonly isRtl = computed<boolean>(() => this.dir() === 'rtl');

  private translations: Record<Language, Record<string, any>> = {
    ar: {},
    en: {}
  };

  constructor() {
    this.initTranslations();
    
    // Sync DOM direction and language attribute
    effect(() => {
      const lang = this.currentLang();
      const direction = this.dir();
      if (typeof document !== 'undefined') {
        document.documentElement.lang = lang;
        document.documentElement.dir = direction;
      }
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(this.STORAGE_KEY, lang);
      }
    });
  }

  setLanguage(lang: Language): void {
    this.currentLang.set(lang);
  }

  toggleLanguage(): void {
    this.currentLang.set(this.currentLang() === 'ar' ? 'en' : 'ar');
  }

  translate(key: string, params?: Record<string, string | number>): string {
    const lang = this.currentLang();
    const keys = key.split('.');
    let val: any = this.translations[lang];
    
    for (const k of keys) {
      if (val && typeof val === 'object' && k in val) {
        val = val[k];
      } else {
        val = null;
        break;
      }
    }

    if (val === null || val === undefined) {
      // Fallback to key or English
      return key;
    }

    let text = String(val);
    if (params) {
      for (const [pKey, pVal] of Object.entries(params)) {
        text = text.replace(new RegExp(`{{${pKey}}}`, 'g'), String(pVal));
      }
    }
    return text;
  }

  t(key: string, params?: Record<string, string | number>): string {
    return this.translate(key, params);
  }

  private getInitialLanguage(): Language {
    if (typeof localStorage !== 'undefined') {
      const stored = localStorage.getItem(this.STORAGE_KEY) as Language;
      if (stored === 'ar' || stored === 'en') {
        return stored;
      }
    }
    return 'ar';
  }

  private initTranslations(): void {
    // Bundled translations for immediate zero-latency reactive rendering
    this.translations.ar = {
      app: {
        title: 'منصة العقارات 3D',
        subtitle: 'لوحة إدارة العقارات والجولات ثلاثية الأبعاد',
        dashboard: 'لوحة التحكم',
        properties: 'العقارات',
        scans: 'مراقبة المسح 3D',
        users: 'فريق العمل',
        tenants: 'إدارة المكاتب',
        branding: 'هوية المكتب',
        furniture: 'كتالوج الأثاث',
        sharedFurniture: 'المكتبة المشتركة',
        logout: 'تسجيل الخروج',
        arabic: 'العربية',
        english: 'English',
        superAdmin: 'مدير المنصة',
        admin: 'مدير النظام',
        agent: 'وكيل عقاري'
      },
      auth: {
        loginTitle: 'تسجيل الدخول إلى المنصة',
        loginSubtitle: 'أدخل بريدك الإلكتروني وكلمة المرور للمتابعة',
        email: 'البريد الإلكتروني',
        password: 'كلمة المرور',
        submit: 'دخول',
        signingIn: 'جاري التحقق...',
        deactivatedAlert: 'تم تعطيل هذا الحساب من قِبل إدارة النظام. يرجى التواصل مع المسؤول.',
        invalidCredentials: 'البريد الإلكتروني أو كلمة المرور غير صحيحة'
      },
      properties: {
        title: 'إدارة العقارات',
        search: 'بحث بالعنوان أو الحي...',
        allDistricts: 'جميع الأحياء',
        allStatuses: 'جميع الحالات',
        allTypes: 'الكل',
        sale: 'بيع',
        rent: 'إيجار',
        addProperty: 'إضافة عقار جديد',
        price: 'السعر',
        area: 'المساحة',
        rooms: 'الغرف',
        baths: 'الحمامات',
        floor: 'الدور',
        finishing: 'التشطيب',
        status: 'الحالة',
        actions: 'إجراءات',
        noProperties: 'لا توجد عقارات مطابقة للبحث',
        shareLink: 'مشاركة',
        view3D: 'معاينة 3D',
        owner: 'المالك'
      },
      scans: {
        title: 'مراقبة عمليات المسح ثلاثي الأبعاد',
        captureMode: 'نمط التصوير',
        status: 'حالة المعالجة',
        roomsProgress: 'تقدم الغرف',
        dispatchToken: 'توليد توكن Kaggle',
        retryRooms: 'إعادة معالجة الغرف الفاشلة',
        rawClipsExpiredNotice: 'لا يمكن إعادة المحاولة: انتهت صلاحية المقاطع الخام (30 يوماً)',
        studio: 'استوديو التحرير 3D',
        published: 'تم النشر',
        processing: 'قيد المعالجة'
      },
      common: {
        save: 'حفظ',
        cancel: 'إلغاء',
        edit: 'تعديل',
        delete: 'حذف',
        confirm: 'تأكيد',
        loading: 'جاري التحميل...',
        error: 'حدث خطأ غير متوقع',
        success: 'تمت العملية بنجاح'
      },
      furniture: {
        title: 'كتالوج الأثاث ثلاثي الأبعاد',
        sharedTitle: 'المكتبة المشتركة للأثاث (SuperAdmin)',
        allCategories: 'الكل',
        upload: 'رفع قطعة أثاث (.glb)',
        archive: 'أرشفة',
        scope: {
          all: 'الكل',
          tenant: 'أثاث المكتب',
          shared: 'المكتبة المشتركة'
        },
        categories: {
          Sofa: 'كنب',
          Bed: 'سرير',
          Dining: 'طاولة طعام',
          Table: 'طاولات',
          Chair: 'كراسي',
          Storage: 'تخزين',
          Decor: 'ديكور',
          Lighting: 'إضاءة'
        },
        mobileAdvisory: 'يوصى بضغط Draco وخامات 1K لسلاسة الأداء على الهواتف (> 5 MB)',
        svgBlocked: 'يُسمح فقط بصور PNG أو WebP أو JPG',
        modeGlb: 'رفع ملف GLB جاهز',
        modeAi: 'توليد 3D من صور (AI)',
        aiSingleView: 'صورة واحدة (Single-View)',
        aiMultiView: 'متعدد الزوايا (Multi-View: 2 إلى 4 صور)',
        aiQueueTitle: 'قائمة طلبات المعالجة (AI Generation Queue)',
        aiRetry: 'إعادة المحاولة',
        aiGenerateBtn: 'بدء التوليد بالذكاء الاصطناعي',
        views: {
          single: 'الصورة الرئيسية',
          front: 'أمام (Front)',
          back: 'خلف (Back)',
          left: 'يسار (Left)',
          right: 'يمين (Right)'
        },
        jobStatus: {
          Uploading: 'جاري الرفع',
          PendingProcessing: 'في انتظار المعالجة',
          Processing: 'قيد التوليد 3D',
          Completed: 'مكتمل',
          Failed: 'فشل'
        }
      },
      branding: {
        title: 'إعدادات الهوية البصرية للمكتب',
        displayName: 'اسم العرض للمكتب',
        whatsAppNumber: 'رقم واتساب المكتب',
        primaryColor: 'اللون الأساسي',
        accentColor: 'اللون الثانوي',
        logoDropzone: 'شعار المكتب (PNG / WebP / JPG)',
        svgBlocked: 'يُسمح فقط بصور PNG أو WebP أو JPG',
        livePreview: 'معاينة حية لواجهة الزائر'
      },
      tenants: {
        title: 'إدارة المكاتب والشركات (Tenants)',
        createTenant: 'إضافة مكتب جديد',
        officeName: 'اسم المكتب',
        slug: 'المعرّف (Slug)',
        active: 'نشط',
        suspended: 'موقوف',
        activate: 'تفعيل',
        suspend: 'إيقاف',
        createAdmin: 'إضافة مدير للمكتب'
      },
      studio: {
        tabs: {
          rooms: 'الغرف',
          doors: 'الأبواب والانتقال',
          furniture: 'الأثاث'
        },
        furniture: {
          snapToFloor: 'تثبيت على الأرض',
          yLock: 'قفل الارتفاع (Y)',
          roomLimit: 'تم الوصول للحد الأقصى في الغرفة (15 قطعة)',
          propertyLimit: 'تم الوصول للحد الأقصى في العقار (60 قطعة)'
        }
      }
    };

    this.translations.en = {
      app: {
        title: 'RealEstate 3D Platform',
        subtitle: 'Apartment CRM & 3D Walkthrough Management',
        dashboard: 'Dashboard',
        properties: 'Properties',
        scans: '3D Scans Monitor',
        users: 'Team Users',
        tenants: 'Tenants Management',
        branding: 'Office Branding',
        furniture: 'Furniture Catalog',
        sharedFurniture: 'Shared Catalog',
        logout: 'Sign Out',
        arabic: 'العربية',
        english: 'English',
        superAdmin: 'SuperAdmin',
        admin: 'Administrator',
        agent: 'Real Estate Agent'
      },
      auth: {
        loginTitle: 'Sign In to Platform',
        loginSubtitle: 'Enter your email and password to continue',
        email: 'Email Address',
        password: 'Password',
        submit: 'Sign In',
        signingIn: 'Authenticating...',
        deactivatedAlert: 'This account has been deactivated by administrator. Please contact your manager.',
        invalidCredentials: 'Invalid email or password'
      },
      properties: {
        title: 'Properties Management',
        search: 'Search title or district...',
        allDistricts: 'All Districts',
        allStatuses: 'All Statuses',
        allTypes: 'All Types',
        sale: 'For Sale',
        rent: 'For Rent',
        addProperty: 'New Property',
        price: 'Price',
        area: 'Area',
        rooms: 'Rooms',
        baths: 'Baths',
        floor: 'Floor',
        finishing: 'Finishing',
        status: 'Status',
        actions: 'Actions',
        noProperties: 'No properties found matching criteria',
        shareLink: 'Share',
        view3D: '3D Tour',
        owner: 'Owner'
      },
      scans: {
        title: '3D Scan Jobs Monitor',
        captureMode: 'Capture Mode',
        status: 'Job Status',
        roomsProgress: 'Rooms Progress',
        dispatchToken: 'Generate Kaggle Token',
        retryRooms: 'Retry Failed Rooms',
        rawClipsExpiredNotice: 'Cannot retry: Raw video clips have expired (30-day retention)',
        studio: '3D Studio',
        published: 'Published',
        processing: 'Processing'
      },
      common: {
        save: 'Save',
        cancel: 'Cancel',
        edit: 'Edit',
        delete: 'Delete',
        confirm: 'Confirm',
        loading: 'Loading...',
        error: 'An unexpected error occurred',
        success: 'Operation completed successfully'
      },
      furniture: {
        title: '3D Furniture Catalog',
        sharedTitle: 'Shared Furniture Starter Catalog (SuperAdmin)',
        allCategories: 'All',
        upload: 'Upload Furniture (.glb)',
        archive: 'Archive',
        scope: {
          all: 'All',
          tenant: 'Office Furniture',
          shared: 'Shared Library'
        },
        categories: {
          Sofa: 'Sofa',
          Bed: 'Bed',
          Dining: 'Dining',
          Table: 'Table',
          Chair: 'Chair',
          Storage: 'Storage',
          Decor: 'Decor',
          Lighting: 'Lighting'
        },
        mobileAdvisory: 'Draco compression & 1K textures recommended for mobile (> 5 MB)',
        svgBlocked: 'Only PNG, WebP, or JPG images are allowed',
        modeGlb: 'Upload Ready GLB',
        modeAi: 'Generate 3D from Images (AI)',
        aiSingleView: 'Single-View (1 Image)',
        aiMultiView: 'Multi-View (2–4 Angles)',
        aiQueueTitle: 'AI Generation Queue',
        aiRetry: 'Retry',
        aiGenerateBtn: 'Start AI 3D Generation',
        views: {
          single: 'Primary Image',
          front: 'Front',
          back: 'Back',
          left: 'Left',
          right: 'Right'
        },
        jobStatus: {
          Uploading: 'Uploading',
          PendingProcessing: 'Queued',
          Processing: 'Generating 3D',
          Completed: 'Completed',
          Failed: 'Failed'
        }
      },
      branding: {
        title: 'Office White-Label Branding',
        displayName: 'Office Display Name',
        whatsAppNumber: 'Office WhatsApp Number',
        primaryColor: 'Primary Color',
        accentColor: 'Accent Color',
        logoDropzone: 'Office Logo (PNG / WebP / JPG)',
        svgBlocked: 'Only PNG, WebP, or JPG images are allowed',
        livePreview: 'Live Viewer HUD Preview'
      },
      tenants: {
        title: 'Tenants Management',
        createTenant: 'New Tenant',
        officeName: 'Office Name',
        slug: 'Slug',
        active: 'Active',
        suspended: 'Suspended',
        activate: 'Activate',
        suspend: 'Suspend',
        createAdmin: 'Create Office Admin'
      },
      studio: {
        tabs: {
          rooms: 'Rooms',
          doors: 'Doors & Transitions',
          furniture: 'Furniture'
        },
        furniture: {
          snapToFloor: 'Snap to Floor',
          yLock: 'Lock Y Height',
          roomLimit: 'Room furniture cap reached (15)',
          propertyLimit: 'Property furniture cap reached (60)'
        }
      }
    };
  }
}
