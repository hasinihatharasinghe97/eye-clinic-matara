import type { FormField } from '@/diseaseForms/types';

/*
 * Authentication: the server keeps the login token in an HttpOnly cookie. This code never
 * sees or stores it - the browser attaches it to every request (API calls, <img>, file
 * downloads) by itself. That way an injected script can't steal the session.
 */

/** Fired when the server says the session is gone (401); App shows the login screen. */
export const AUTH_EXPIRED_EVENT = 'eye-clinic-auth-expired';

/**
 * localStorage key used only as a "signed out" signal between open tabs (holds a time,
 * nothing secret). Changing it in one tab fires a `storage` event in the others.
 */
export const SIGNOUT_BROADCAST_KEY = 'eye-clinic-signed-out';

// Remove the token older versions kept in localStorage.
try {
  localStorage.removeItem('eye-clinic-token');
} catch {
  /* storage unavailable */
}

/** Tells other open tabs that this browser signed out. */
export function broadcastSignOut(): void {
  try {
    localStorage.setItem(SIGNOUT_BROADCAST_KEY, String(Date.now()));
  } catch {
    /* storage unavailable: other tabs find out on their next request */
  }
}

/** Header the server requires on every change, proving the request came from this app. */
const APP_HEADER = { 'X-Requested-With': 'eye-clinic' } as const;

function withAppHeaders(headers?: HeadersInit): Headers {
  const h = new Headers(headers);
  for (const [k, v] of Object.entries(APP_HEADER)) h.set(k, v);
  return h;
}

function handleUnauthorized(res: Response, url: string) {
  // A wrong password on the login screen is also a 401; that is not an expired session.
  if (res.status === 401 && !url.endsWith('/api/system/login')) {
    window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT));
  }
}

/** Local calendar date YYYY-MM-DD in the clinic timezone (Asia/Colombo).
 *  Storage rule: calendar days = YYYY-MM-DD; timestamps = YYYY-MM-DDTHH:mm:ss+05:30
 */
export function localClinicDate(d = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Colombo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

const DEFAULT_TIMEOUT_MS = 45_000;
/** File uploads (up to 15 MB) can be slow on clinic mobile data. */
const UPLOAD_TIMEOUT_MS = 5 * 60_000;

async function request<T>(
  url: string,
  options: RequestInit = {},
  timeoutMs = DEFAULT_TIMEOUT_MS
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...options,
      headers: withAppHeaders(options.headers),
      // Send the session cookie (same site only).
      credentials: 'same-origin',
      signal: controller.signal,
    });
    handleUnauthorized(res, url);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || res.statusText || 'Request failed');
    return data as T;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error(
        'Server took too long to respond. On free Render this is often a cold start - wait ~30s and refresh. If it keeps failing, check MySQL / HeatWave connection.',
        { cause: err }
      );
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export type Patient = {
  id: string;
  name: string;
  age: number | null;
  gender: string | null;
  registrationDate: string | null;
  opdAdNo: string | null;
  occupation: string | null;
  idNumber: string | null;
  address: string | null;
  phone: string | null;
  conditions?: string[];
  /** Medicine PDF numbers (1–500) already sent to this patient */
  medicinesSent?: number[];
  /** Marked as attended the clinic on today's (or requested) date */
  visitedToday?: boolean;
  createdAt: string;
  updatedAt: string;
};

export type VisionData = {
  distance?: { rEye?: string; rPh?: string; lEye?: string; lPh?: string };
  near?: { rEye?: string; rPh?: string; lEye?: string; lPh?: string };
  /** Contrast sensitivity score per eye (e.g. 1–10) */
  contrast?: { rEye?: string; lEye?: string };
  /** Glare test per eye: "+" (positive) or "-" (negative) */
  glare?: { rEye?: string; lEye?: string };
  /** Amsler grid per eye: "+" (positive) or "-" (negative) */
  amsler?: { rEye?: string; lEye?: string };
  /** Halo test per eye: "+" (positive) or "-" (negative) */
  halo?: { rEye?: string; lEye?: string };
};

export type IopData = {
  r?: string;
  l?: string;
};

/** Four quadrants of a visual-field circle (tl/tr/bl/br). true = defect marked. */
export type VisualFieldEye = {
  tl?: boolean;
  tr?: boolean;
  bl?: boolean;
  br?: boolean;
};

export type VisualFieldData = {
  r: VisualFieldEye;
  l: VisualFieldEye;
  notes?: string;
};

export type ExamExternal = {
  headPosture?: string;
  foreheadFacialSymmetry?: string;
  eyebrows?: string;
  eyelids?: string;
  palpebralAperture?: string;
  lacrimalApparatus?: string;
  eyeball?: string;
};

export type InspectionData = {
  sclera?: string;
  pupilSize?: string;
  pupilShape?: string;
  pupillaryLightReflex?: string;
  eyelidPtosis?: string;
  nystagmus?: string;
  conjunctiva?: string;
  ocularMovements?: string;
  cornealSensation?: string;
};

export type SlitLampData = {
  anteriorSegment?: string;
  opticNerveHead?: string;
  ophthalmoscopyLens?: string;
};

export type CataractData = {
  rightEye?: boolean;
  leftEye?: boolean;
  nsGrade?: string;
  psc?: boolean;
  psx?: boolean;
  subluxed?: boolean;
  k1?: string;
  k2?: string;
  cyl?: string;
  cylAxis?: string;
  axialMm?: string;
  diopter?: string;
};

export type Visit = {
  id: string;
  patientId: string;
  visitDate: string;
  coComplaints: string | null;
  ocOther: string | null;
  familyHistory: string | null;
  examExternal: ExamExternal;
  vision: VisionData;
  inspection: InspectionData;
  slitLamp: SlitLampData;
  cataract: CataractData;
  ixHistory: string | null;
  diagnosis: string | null;
  /** Structured R/L IOP, or legacy single string */
  iop: IopData | string | null;
  /** Structured R/L color vision scores, or legacy single string */
  colorVision: IopData | string | null;
  /** JSON VisualFieldData or legacy free-text */
  visualField: string | VisualFieldData | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
};

export type ProgressLog = {
  id: string;
  patientId: string;
  logDate: string;
  rightEye: string | null;
  leftEye: string | null;
  rightScore?: number | null;
  leftScore?: number | null;
  createdAt: string;
};

export type ChartPoint = {
  date: string;
  value: number;
  eye?: string | null;
  source?: string;
  kind?: string;
};

export type PatientCharts = {
  metrics: Array<{ key: string; label: string; aliases: string[] }>;
  series: Record<string, ChartPoint[]>;
  activity: Array<{
    month: string;
    attendance: number;
    visits: number;
    assessments: number;
    progress: number;
  }>;
  progress: Array<{
    id: string;
    date: string;
    rightEye: string | null;
    leftEye: string | null;
    rightScore: number | null;
    leftScore: number | null;
  }>;
  counts: { attendance: number; visits: number; assessments: number; progress: number };
};

export type ClinicStats = {
  fromDate: string | null;
  toDate: string | null;
  totals: {
    patients: number;
    attendanceDays: number;
    progressLogs: number;
    assessments: number;
    attendanceThisMonth: number;
    assessmentsThisMonth: number;
    patientsWithConditions: number;
  };
  gender: Array<{ name: string; value: number }>;
  ageBands: Array<{ name: string; value: number }>;
  conditions: Array<{ name: string; value: number }>;
  /** Patients per disease, from the free-text Diagnosis on screening forms. */
  diagnoses: Array<{ name: string; value: number }>;
  patientsWithDiagnosis: number;
  assessmentsByType: Array<{ name: string; value: number }>;
  registrationsByMonth: Array<{ month: string; value: number }>;
  attendanceByMonth: Array<{ month: string; value: number }>;
  assessmentsByMonth: Array<{ month: string; value: number }>;
};

export type DailyAttendancePatient = {
  id: string;
  name: string;
  age: number | null;
  gender: string | null;
  opdAdNo: string | null;
  address: string | null;
  phone: string | null;
  visitDate: string;
  attendedAt: string | null;
};

export type MonthlyReportPatient = {
  id: string;
  name: string;
  age: number | null;
  gender: string | null;
  opdAdNo: string | null;
  address: string | null;
  /** Derived from the address text */
  district: string;
  ageGroup: string;
  visitDays: number;
};

export type MonthlyReport = {
  month: string;
  fromDate: string;
  toDate: string;
  /** patients counts every visit day; uniquePatients counts each person once. */
  totals: { patients: number; uniquePatients: number; attendanceDays: number };
  ageGroups: Array<{ name: string; value: number }>;
  districts: Array<{ name: string; value: number }>;
  gender: Array<{ name: string; value: number }>;
  patients: MonthlyReportPatient[];
};

export type DailyAttendanceReport = {
  fromDate: string;
  toDate: string;
  /** Set when fromDate === toDate (single-day query). */
  onDate: string | null;
  count: number;
  patients: DailyAttendancePatient[];
  total: number;
  page: number;
  pageSize: number;
  sortKey?: string;
  sortDir?: 'asc' | 'desc';
};

export type PaginatedMeta = {
  total: number;
  page: number;
  pageSize: number;
};

export type RecentAssessment = {
  assessment_id: string;
  assessment_date: string;
  form_type: string;
  eye: string | null;
  patient_id: string;
  patient_name: string;
  opd_ad_no: string | null;
};

export type Attachment = {
  id: string;
  patientId: string;
  visitId: string | null;
  relativePath: string;
  originalName: string;
  mimeType: string | null;
  createdAt: string;
  url: string;
};

export type DiseaseAssessment = {
  id: string;
  patientId: string;
  formType: string;
  assessmentDate: string;
  eye: string | null;
  data: Record<string, unknown>;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
};

export type CustomDiseaseForm = {
  id: string;
  title: string;
  shortTitle: string;
  fields: FormField[];
  custom?: boolean;
  createdAt?: string;
  updatedAt?: string;
};

export type UserRole = 'admin' | 'staff';

export type AppUser = {
  id: number;
  username: string;
  fullName: string;
  role: UserRole;
  active: boolean;
  mustChangePassword: boolean;
  lastLoginAt: string | null;
  createdAt: string;
};

export type SystemSettings = {
  backupFolder: string;
  lastBackupAt: string | null;
  minPasswordLength?: number;
  backupEncryption?: { enabled: boolean; weak: boolean; minLength: number };
  cloudMode?: boolean;
  /** This server is the clinic laptop and can sync to the cloud database. */
  cloudSync?: boolean;
  defaultBackupFolder?: string;
  backupOverdue?: boolean;
  backupKeepCount?: number;
  googleDrive?: {
    configured: boolean;
    timezone: string;
    schedule: string;
    lastDriveBackupAt: string | null;
    lastDriveBackupDate: string | null;
    lastDriveFileName: string | null;
    lastDriveError: string | null;
  };
};

export type CloudSyncResult = {
  ok: boolean;
  /** both = normal two-way sync; pull / push = first-time copy / recovery overwrite */
  direction: 'both' | 'push' | 'pull';
  startedAt: string;
  finishedAt: string;
  error?: string;
  /** The sync stopped to protect data (e.g. it would delete many rows). */
  safety?: boolean;
  forced?: boolean;
  trigger?: 'manual' | 'auto';
  tables?: Record<
    string,
    {
      toCloud?: number;
      toLaptop?: number;
      deletedCloud?: number;
      deletedLaptop?: number;
      written?: number;
      deleted?: number;
    }
  >;
  /** Records changed in both places since the last sync, and which version was kept. */
  conflicts?: Array<{ table: string; key: string; kept: 'laptop' | 'cloud'; reason: string }>;
  renumbered?: Array<{ table: string; from: number; to: number }>;
  skipped?: number;
  files?: { uploaded?: number; downloaded?: number; missingOnDisk?: string[] };
};

export type CloudSyncStatus =
  | { configured: false }
  | {
      configured: true;
      running: boolean;
      operation: string | null;
      progress: string;
      lastSyncAt: string | null;
      lastResult: CloudSyncResult | null;
      pending: { neverSynced?: boolean; changedTables?: string[]; error?: string } | null;
      auto: {
        enabled: boolean;
        minutes: number;
        lastCheckAt: string | null;
        /** up-to-date | offline | unstable | synced | blocked | failed | busy | needs-setup */
        outcome: string | null;
        message: string | null;
        /** A sync stopped to protect data: automatic sync waits for the doctor to decide. */
        blocked: string | null;
      };
    };

export type BackupInfo = {
  id: string;
  zipName: string;
  createdAt: string;
  size?: number;
};

export const api = {
  login: (username: string, password: string) =>
    request<{ ok: boolean; user: AppUser }>('/api/system/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    }),

  checkSession: () => request<{ ok: boolean; user: AppUser }>('/api/system/session'),

  /** Deletes this browser's session cookie on the server. */
  logout: () => request<{ ok: boolean }>('/api/system/logout', { method: 'POST' }),

  /** Change your own password; the server gives this browser a fresh session cookie. */
  changeMyPassword: async (currentPassword: string, newPassword: string) => {
    const res = await request<{ ok: boolean; user: AppUser }>('/api/users/me/password', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ currentPassword, newPassword }),
    });
    return res.user;
  },

  listUsers: () => request<AppUser[]>('/api/users'),

  createUser: (body: { username: string; fullName: string; password: string; role: UserRole }) =>
    request<AppUser>('/api/users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),

  updateUser: (id: number, body: { fullName?: string; role?: UserRole; active?: boolean }) =>
    request<AppUser>(`/api/users/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),

  resetUserPassword: (id: number, newPassword: string) =>
    request<AppUser>(`/api/users/${id}/password`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ newPassword }),
    }),

  deleteUser: (id: number) => request<{ ok: boolean }>(`/api/users/${id}`, { method: 'DELETE' }),

  getSettings: () => request<SystemSettings>('/api/system/settings'),

  getCloudSync: () => request<CloudSyncStatus>('/api/system/cloud-sync'),

  startCloudSync: (force = false) =>
    request<{ started: boolean }>('/api/system/cloud-sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ force }),
    }),

  updateSettings: (body: { backupFolder?: string }) =>
    request<SystemSettings>('/api/system/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),

  backup: () =>
    request<{
      ok: boolean;
      zipName: string;
      lastBackupAt: string;
      size: number;
      downloadUrl: string;
    }>('/api/system/backup', { method: 'POST' }),

  uploadBackupToDrive: () =>
    request<{
      ok: boolean;
      zipName: string;
      dateKey: string;
      uploadedAt: string;
      size?: number;
      webViewLink?: string | null;
    }>('/api/system/drive-backup', { method: 'POST' }),

  listBackups: () => request<BackupInfo[]>('/api/system/backups'),

  // Plain URL: the browser sends the session cookie with the download itself.
  backupDownloadUrl: (id: string) => `/api/system/backups/${encodeURIComponent(id)}/download`,

  listPatients: (q = '', onDate?: string, page = 1, pageSize = 10) => {
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    params.set('onDate', onDate || localClinicDate());
    params.set('page', String(page));
    params.set('pageSize', String(pageSize));
    return request<{
      patients: Patient[];
      total: number;
      page: number;
      pageSize: number;
      visitedToday: number;
    }>(`/api/patients?${params}`);
  },

  setAttendance: (patientId: string, visited: boolean, onDate?: string) =>
    request<{ ok: boolean; patientId: string; date: string; visited: boolean }>(
      `/api/patients/${patientId}/attendance`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ visited, date: onDate || localClinicDate() }),
      }
    ),

  getAttendance: (patientId: string, onDate?: string, page = 1, pageSize = 10) => {
    const date = onDate || localClinicDate();
    const params = new URLSearchParams({
      onDate: date,
      page: String(page),
      pageSize: String(pageSize),
    });
    return request<
      {
        onDate: string;
        visitedToday: boolean;
        dates: Array<{ date: string; createdAt: string; opdAdNo?: string | null }>;
      } & PaginatedMeta
    >(`/api/patients/${patientId}/attendance?${params}`);
  },

  recentAssessments: (page = 1, pageSize = 10) => {
    const params = new URLSearchParams({
      page: String(page),
      pageSize: String(pageSize),
    });
    return request<{ assessments: RecentAssessment[] } & PaginatedMeta>(
      `/api/patients/recent-assessments?${params}`
    );
  },

  getStats: (fromDate?: string, toDate?: string) => {
    const params = new URLSearchParams();
    if (fromDate) params.set('fromDate', fromDate);
    if (toDate) params.set('toDate', toDate);
    const q = params.toString();
    return request<ClinicStats>(q ? `/api/stats?${q}` : '/api/stats');
  },

  getDailyAttendance: (
    fromDate?: string,
    toDate?: string,
    page = 1,
    pageSize = 10,
    sortKey = 'visitDate',
    sortDir: 'asc' | 'desc' = 'asc'
  ) => {
    const from = fromDate || localClinicDate();
    const to = toDate || from;
    const params = new URLSearchParams({
      fromDate: from,
      toDate: to,
      page: String(page),
      pageSize: String(pageSize),
      sortKey,
      sortDir,
    });
    return request<DailyAttendanceReport>(`/api/stats/daily?${params}`);
  },

  getMonthlyReport: (month: string) =>
    request<MonthlyReport>(`/api/stats/monthly?month=${encodeURIComponent(month)}`),

  getPatientCharts: (patientId: string) =>
    request<PatientCharts>(`/api/patients/${patientId}/charts`),

  getPatient: (id: string, onDate?: string) => {
    const date = onDate || localClinicDate();
    return request<Patient>(`/api/patients/${id}?onDate=${encodeURIComponent(date)}`);
  },

  createPatient: (body: Partial<Patient> & { name: string }) =>
    request<Patient>('/api/patients', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),

  updatePatient: (id: string, body: Partial<Patient> & { name: string }) =>
    request<Patient>(`/api/patients/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),

  updateMedicinesSent: (id: string, medicinesSent: number[]) =>
    request<Patient>(`/api/patients/${id}/medicines-sent`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ medicinesSent }),
    }),

  deletePatient: (id: string) =>
    request<{ ok: boolean }>(`/api/patients/${id}`, { method: 'DELETE' }),

  listVisits: (patientId: string, page = 1, pageSize = 10) => {
    const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
    return request<{ visits: Visit[] } & PaginatedMeta>(
      `/api/patients/${patientId}/visits?${params}`
    );
  },

  getVisit: (patientId: string, visitId: string) =>
    request<Visit>(`/api/patients/${patientId}/visits/${visitId}`),

  createVisit: (patientId: string, body: Partial<Visit>) =>
    request<Visit>(`/api/patients/${patientId}/visits`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),

  updateVisit: (patientId: string, visitId: string, body: Partial<Visit>) =>
    request<Visit>(`/api/patients/${patientId}/visits/${visitId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),

  deleteVisit: (patientId: string, visitId: string) =>
    request<{ ok: boolean }>(`/api/patients/${patientId}/visits/${visitId}`, { method: 'DELETE' }),

  listProgress: (patientId: string, page = 1, pageSize = 10) => {
    const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
    return request<{ logs: ProgressLog[] } & PaginatedMeta>(
      `/api/patients/${patientId}/progress?${params}`
    );
  },

  createProgress: (patientId: string, body: Partial<ProgressLog>) =>
    request<ProgressLog>(`/api/patients/${patientId}/progress`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),

  updateProgress: (patientId: string, logId: string, body: Partial<ProgressLog>) =>
    request<ProgressLog>(`/api/patients/${patientId}/progress/${logId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),

  deleteProgress: (patientId: string, logId: string) =>
    request<{ ok: boolean }>(`/api/patients/${patientId}/progress/${logId}`, { method: 'DELETE' }),

  listAttachments: (patientId: string, page = 1, pageSize = 10) => {
    const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
    return request<{ attachments: Attachment[] } & PaginatedMeta>(
      `/api/patients/${patientId}/attachments?${params}`
    );
  },

  uploadAttachment: async (patientId: string, file: File, visitId?: string) => {
    const { compressImageForUpload } = await import('./compressImage');
    const prepared = await compressImageForUpload(file);
    const form = new FormData();
    form.append('file', prepared);
    if (visitId) form.append('visitId', visitId);
    // Goes through request() so it gets the app header and cookie like every other call.
    // (No Content-Type: the browser sets the multipart boundary itself.)
    return request<Attachment>(
      `/api/patients/${patientId}/attachments`,
      { method: 'POST', body: form },
      UPLOAD_TIMEOUT_MS
    );
  },

  deleteAttachment: (patientId: string, attachmentId: string) =>
    request<{ ok: boolean }>(`/api/patients/${patientId}/attachments/${attachmentId}`, {
      method: 'DELETE',
    }),

  listDiseaseAssessments: (patientId: string, formType?: string, page = 1, pageSize = 10) => {
    const params = new URLSearchParams({
      page: String(page),
      pageSize: String(pageSize),
    });
    if (formType) params.set('formType', formType);
    return request<{ assessments: DiseaseAssessment[] } & PaginatedMeta>(
      `/api/patients/${patientId}/disease-assessments?${params}`
    );
  },

  getDiseaseAssessment: (patientId: string, assessmentId: string) =>
    request<DiseaseAssessment>(`/api/patients/${patientId}/disease-assessments/${assessmentId}`),

  createDiseaseAssessment: (
    patientId: string,
    body: {
      formType: string;
      assessmentDate?: string;
      eye?: string;
      data?: Record<string, unknown>;
      notes?: string;
    }
  ) =>
    request<DiseaseAssessment>(`/api/patients/${patientId}/disease-assessments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),

  updateDiseaseAssessment: (
    patientId: string,
    assessmentId: string,
    body: {
      assessmentDate?: string;
      eye?: string;
      data?: Record<string, unknown>;
      notes?: string;
    }
  ) =>
    request<DiseaseAssessment>(`/api/patients/${patientId}/disease-assessments/${assessmentId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),

  deleteDiseaseAssessment: (patientId: string, assessmentId: string) =>
    request<{ ok: boolean }>(`/api/patients/${patientId}/disease-assessments/${assessmentId}`, {
      method: 'DELETE',
    }),

  listCustomDiseaseForms: () => request<CustomDiseaseForm[]>('/api/disease-forms'),

  getCustomDiseaseForm: (id: string) =>
    request<CustomDiseaseForm>(`/api/disease-forms/${encodeURIComponent(id)}`),

  createCustomDiseaseForm: (body: {
    id?: string;
    title: string;
    shortTitle?: string;
    fields: CustomDiseaseForm['fields'];
  }) =>
    request<CustomDiseaseForm>('/api/disease-forms', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),

  updateCustomDiseaseForm: (
    id: string,
    body: {
      title: string;
      shortTitle?: string;
      fields: CustomDiseaseForm['fields'];
    }
  ) =>
    request<CustomDiseaseForm>(`/api/disease-forms/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),

  deleteCustomDiseaseForm: (id: string, force = false) =>
    request<{ ok: boolean; assessmentCount?: number }>(
      `/api/disease-forms/${encodeURIComponent(id)}${force ? '?force=1' : ''}`,
      { method: 'DELETE' }
    ),
};
