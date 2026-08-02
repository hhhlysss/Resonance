const API = '/api'

function getToken() {
  return localStorage.getItem('token')
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getToken()
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  }
  if (token) headers['Authorization'] = `Bearer ${token}`

  const res = await fetch(`${API}${path}`, { ...options, headers })
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: '請求失敗' }))
    throw new Error(err.detail || '請求失敗')
  }
  if (res.status === 204) return {} as T
  return res.json()
}

export interface Teacher {
  id: number
  name: string
  username: string
  phone: string | null
  color: string
  total_hours: number
}

export interface Course {
  id: number
  name: string
  duration_minutes: number
  description: string | null
}

export interface Schedule {
  id: number
  teacher_id: number
  course_id: number
  day_of_week: number
  start_time: string
  end_time: string
  student_name: string | null
  notes: string | null
  teacher_name: string
  course_name: string
  teacher_color: string
  duration_minutes: number
}

export interface ChangeLog {
  id: number
  teacher_id: number
  schedule_id: number | null
  change_type: string
  description: string
  created_by: string
  created_at: string
}

export interface WorkHours {
  teacher_id: number
  name: string
  total_hours: number
  lesson_count: number
}

export interface LoginResult {
  access_token: string
  role: string
  teacher_id: number | null
  name: string
}

export const api = {
  login: (username: string, password: string) =>
    request<LoginResult>('/login', { method: 'POST', body: JSON.stringify({ username, password }) }),

  getTeachers: () => request<Teacher[]>('/teachers'),
  createTeacher: (data: { name: string; username: string; password: string; phone?: string; color?: string }) =>
    request<Teacher>('/teachers', { method: 'POST', body: JSON.stringify(data) }),
  deleteTeacher: (id: number) => request(`/teachers/${id}`, { method: 'DELETE' }),

  getCourses: () => request<Course[]>('/courses'),
  createCourse: (data: { name: string; duration_minutes: number; description?: string }) =>
    request<Course>('/courses', { method: 'POST', body: JSON.stringify(data) }),
  deleteCourse: (id: number) => request(`/courses/${id}`, { method: 'DELETE' }),

  getSchedules: () => request<Schedule[]>('/schedules'),
  createSchedule: (data: { teacher_id: number; course_id: number; day_of_week: number; start_time: string; student_name?: string; notes?: string }) =>
    request<Schedule>('/schedules', { method: 'POST', body: JSON.stringify(data) }),
  updateSchedule: (id: number, data: Partial<{ course_id: number; teacher_id: number; student_name: string; notes: string }>) =>
    request<Schedule>(`/schedules/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteSchedule: (id: number) => request(`/schedules/${id}`, { method: 'DELETE' }),

  getChanges: () => request<ChangeLog[]>('/changes'),
  getWorkHours: () => request<WorkHours[]>('/work-hours'),
}
