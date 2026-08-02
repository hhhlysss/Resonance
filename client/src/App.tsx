import { useState, useEffect, useCallback } from 'react'
import { DndContext, DragEndEvent, DragOverlay, DragStartEvent } from '@dnd-kit/core'
import { api, Teacher, Course, Schedule, ChangeLog, WorkHours } from './api'
import Login from './components/Login'
import TeacherPanel from './components/TeacherPanel'
import ScheduleGrid from './components/ScheduleGrid'
import AddTeacherModal from './components/AddTeacherModal'
import AddCourseModal from './components/AddCourseModal'
import ScheduleModal from './components/ScheduleModal'
import WorkHoursPanel from './components/WorkHoursPanel'
import ChangeLogPanel from './components/ChangeLogPanel'

type Tab = 'schedule' | 'hours' | 'changes'

export default function App() {
  const [token, setToken] = useState(localStorage.getItem('token'))
  const [role, setRole] = useState(localStorage.getItem('role') ?? '')
  const [userName, setUserName] = useState(localStorage.getItem('name') ?? '')
  const [activeTab, setActiveTab] = useState<Tab>('schedule')

  const [teachers, setTeachers] = useState<Teacher[]>([])
  const [courses, setCourses] = useState<Course[]>([])
  const [schedules, setSchedules] = useState<Schedule[]>([])
  const [changes, setChanges] = useState<ChangeLog[]>([])
  const [workHours, setWorkHours] = useState<WorkHours[]>([])

  const [showAddTeacher, setShowAddTeacher] = useState(false)
  const [showAddCourse, setShowAddCourse] = useState(false)
  const [scheduleModal, setScheduleModal] = useState<{
    day: number; time: string; teacher: Teacher | null; schedule: Schedule | null
  } | null>(null)

  const [draggingTeacher, setDraggingTeacher] = useState<Teacher | null>(null)
  const [toast, setToast] = useState('')

  const isAdmin = role === 'admin'

  const showToast = (msg: string) => {
    setToast(msg)
    setTimeout(() => setToast(''), 3000)
  }

  const loadData = useCallback(async () => {
    try {
      const [t, c, s] = await Promise.all([
        api.getTeachers(), api.getCourses(), api.getSchedules(),
      ])
      setTeachers(t)
      setCourses(c)
      setSchedules(s)
      if (isAdmin) {
        const [ch, wh] = await Promise.all([api.getChanges(), api.getWorkHours()])
        setChanges(ch)
        setWorkHours(wh)
      } else {
        const ch = await api.getChanges()
        setChanges(ch)
      }
    } catch {
      handleLogout()
    }
  }, [isAdmin])

  useEffect(() => {
    if (token) loadData()
  }, [token, loadData])

  const handleLogin = (t: string, r: string, name: string) => {
    setToken(t)
    setRole(r)
    setUserName(name)
  }

  const handleLogout = () => {
    localStorage.clear()
    setToken(null)
    setRole('')
    setUserName('')
  }

  const handleAddTeacher = async (data: { name: string; username: string; password: string; phone: string; color: string }) => {
    try {
      await api.createTeacher(data)
      setShowAddTeacher(false)
      showToast('老師新增成功')
      loadData()
    } catch (err) {
      showToast(err instanceof Error ? err.message : '新增失敗')
    }
  }

  const handleAddCourse = async (data: { name: string; duration_minutes: number; description: string }) => {
    try {
      await api.createCourse(data)
      setShowAddCourse(false)
      showToast('課程新增成功')
      loadData()
    } catch (err) {
      showToast(err instanceof Error ? err.message : '新增失敗')
    }
  }

  const handleDeleteTeacher = async (id: number) => {
    try {
      await api.deleteTeacher(id)
      showToast('老師已刪除')
      loadData()
    } catch (err) {
      showToast(err instanceof Error ? err.message : '刪除失敗')
    }
  }

  const handleDragStart = (event: DragStartEvent) => {
    const data = event.active.data.current
    if (data?.type === 'teacher') {
      setDraggingTeacher(data.teacher as Teacher)
    }
  }

  const handleDragEnd = (event: DragEndEvent) => {
    setDraggingTeacher(null)
    const { active, over } = event
    if (!over) return

    const teacherData = active.data.current
    const cellData = over.data.current
    if (teacherData?.type !== 'teacher' || cellData?.type !== 'cell') return

    const teacher = teacherData.teacher as Teacher
    const { day, time } = cellData as { day: number; time: string }

    const existing = schedules.find(s => s.day_of_week === day && s.start_time === time)
    if (existing) {
      showToast('該時段已有排課')
      return
    }

    setScheduleModal({ day, time, teacher, schedule: null })
  }

  const handleCellClick = (day: number, time: string, schedule: Schedule | null) => {
    if (!isAdmin) return
    if (schedule) {
      setScheduleModal({ day, time, teacher: null, schedule })
    }
  }

  const handleSaveSchedule = async (data: { course_id: number; student_name: string; notes: string }) => {
    if (!scheduleModal) return
    try {
      if (scheduleModal.schedule) {
        await api.updateSchedule(scheduleModal.schedule.id, data)
        showToast('排課已更新')
      } else if (scheduleModal.teacher) {
        await api.createSchedule({
          teacher_id: scheduleModal.teacher.id,
          course_id: data.course_id,
          day_of_week: scheduleModal.day,
          start_time: scheduleModal.time,
          student_name: data.student_name || undefined,
          notes: data.notes || undefined,
        })
        showToast('排課成功')
      }
      setScheduleModal(null)
      loadData()
    } catch (err) {
      showToast(err instanceof Error ? err.message : '操作失敗')
    }
  }

  const handleDeleteSchedule = async () => {
    if (!scheduleModal?.schedule) return
    try {
      await api.deleteSchedule(scheduleModal.schedule.id)
      setScheduleModal(null)
      showToast('排課已刪除')
      loadData()
    } catch (err) {
      showToast(err instanceof Error ? err.message : '刪除失敗')
    }
  }

  if (!token) {
    return <Login onLogin={handleLogin} />
  }

  return (
    <DndContext onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
      <div className="app">
        <header className="app-header">
          <div className="header-left">
            <span className="logo">🎹</span>
            <h1>琴行排課系統</h1>
          </div>
          <nav className="header-nav">
            <button className={`nav-tab ${activeTab === 'schedule' ? 'active' : ''}`} onClick={() => setActiveTab('schedule')}>
              課表
            </button>
            {isAdmin && (
              <button className={`nav-tab ${activeTab === 'hours' ? 'active' : ''}`} onClick={() => setActiveTab('hours')}>
                工作時長
              </button>
            )}
            <button className={`nav-tab ${activeTab === 'changes' ? 'active' : ''}`} onClick={() => setActiveTab('changes')}>
              變動紀錄
            </button>
          </nav>
          <div className="header-right">
            <span className="user-badge">{userName} {isAdmin ? '（管理員）' : '（老師）'}</span>
            <button className="btn btn-sm" onClick={handleLogout}>登出</button>
          </div>
        </header>

        <main className="app-main">
          {activeTab === 'schedule' && (
            <div className="schedule-layout">
              <TeacherPanel
                teachers={teachers}
                isAdmin={isAdmin}
                onAddTeacher={() => setShowAddTeacher(true)}
                onAddCourse={() => setShowAddCourse(true)}
                onDeleteTeacher={handleDeleteTeacher}
              />
              <ScheduleGrid
                schedules={schedules}
                isAdmin={isAdmin}
                onCellClick={handleCellClick}
              />
            </div>
          )}
          {activeTab === 'hours' && isAdmin && (
            <WorkHoursPanel workHours={workHours} />
          )}
          {activeTab === 'changes' && (
            <ChangeLogPanel changes={changes} />
          )}
        </main>

        {showAddTeacher && (
          <AddTeacherModal onClose={() => setShowAddTeacher(false)} onSave={handleAddTeacher} />
        )}
        {showAddCourse && (
          <AddCourseModal onClose={() => setShowAddCourse(false)} onSave={handleAddCourse} />
        )}
        {scheduleModal && (
          <ScheduleModal
            day={scheduleModal.day}
            time={scheduleModal.time}
            teacher={scheduleModal.teacher}
            schedule={scheduleModal.schedule}
            courses={courses}
            onClose={() => setScheduleModal(null)}
            onSave={handleSaveSchedule}
            onDelete={scheduleModal.schedule ? handleDeleteSchedule : undefined}
          />
        )}

        <DragOverlay>
          {draggingTeacher && (
            <div className="teacher-card dragging-overlay" style={{ borderLeftColor: draggingTeacher.color }}>
              <div className="teacher-avatar" style={{ background: draggingTeacher.color }}>
                {draggingTeacher.name[0]}
              </div>
              <div className="teacher-info">
                <div className="teacher-name">{draggingTeacher.name}</div>
              </div>
            </div>
          )}
        </DragOverlay>

        {toast && <div className="toast">{toast}</div>}
      </div>
    </DndContext>
  )
}
