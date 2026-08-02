import { useState } from 'react'
import { Course, Schedule, Teacher } from '../api'
import { Modal } from './AddTeacherModal'
import { DAYS } from './ScheduleCell'

interface Props {
  day: number
  time: string
  teacher: Teacher | null
  schedule: Schedule | null
  courses: Course[]
  onClose: () => void
  onSave: (data: { course_id: number; student_name: string; notes: string }) => void
  onDelete?: () => void
}

export default function ScheduleModal({ day, time, teacher, schedule, courses, onClose, onSave, onDelete }: Props) {
  const [courseId, setCourseId] = useState(schedule?.course_id ?? (courses[0]?.id ?? 0))
  const [studentName, setStudentName] = useState(schedule?.student_name ?? '')
  const [notes, setNotes] = useState(schedule?.notes ?? '')

  const isEdit = !!schedule

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!courseId) return
    onSave({ course_id: courseId, student_name: studentName, notes })
  }

  return (
    <Modal title={isEdit ? '編輯排課' : '新增排課'} onClose={onClose}>
      <div className="schedule-info">
        <span className="info-tag">{DAYS[day]}</span>
        <span className="info-tag">{time}</span>
        {teacher && <span className="info-tag" style={{ color: teacher.color }}>{teacher.name}</span>}
        {schedule && <span className="info-tag">{schedule.teacher_name}</span>}
      </div>
      <form onSubmit={handleSubmit}>
        <div className="form-group">
          <label>課程 *</label>
          {courses.length === 0 ? (
            <div className="error-msg">請先新增課程</div>
          ) : (
            <select value={courseId} onChange={e => setCourseId(Number(e.target.value))} required>
              {courses.map(c => (
                <option key={c.id} value={c.id}>{c.name}（{c.duration_minutes} 分鐘）</option>
              ))}
            </select>
          )}
        </div>
        <div className="form-group">
          <label>學生姓名</label>
          <input value={studentName} onChange={e => setStudentName(e.target.value)} placeholder="學生姓名（選填）" />
        </div>
        <div className="form-group">
          <label>備註</label>
          <textarea value={notes} onChange={e => setNotes(e.target.value)} placeholder="備註（選填）" rows={2} />
        </div>
        <div className="modal-actions">
          {isEdit && onDelete && (
            <button type="button" className="btn btn-danger" onClick={onDelete} style={{ marginRight: 'auto' }}>
              刪除排課
            </button>
          )}
          <button type="button" className="btn" onClick={onClose}>取消</button>
          <button type="submit" className="btn btn-primary" disabled={courses.length === 0}>
            {isEdit ? '儲存' : '確認排課'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
