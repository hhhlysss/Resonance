import { useState } from 'react'
import { Teacher, Course, Schedule } from '../api'
import DraggableTeacher from './DraggableTeacher'

interface Props {
  teachers: Teacher[]
  isAdmin: boolean
  onAddTeacher: () => void
  onAddCourse: () => void
  onDeleteTeacher: (id: number) => void
}

export default function TeacherPanel({ teachers, isAdmin, onAddTeacher, onAddCourse, onDeleteTeacher }: Props) {
  const [confirmDelete, setConfirmDelete] = useState<number | null>(null)

  return (
    <aside className="sidebar">
      <div className="sidebar-section">
        <div className="sidebar-header">
          <h2>老師列表</h2>
          {isAdmin && (
            <button className="btn btn-sm btn-primary" onClick={onAddTeacher}>+ 新增</button>
          )}
        </div>
        <div className="teacher-list">
          {teachers.length === 0 ? (
            <div className="empty-hint">尚無老師，請先新增</div>
          ) : (
            teachers.map(t => (
              <div key={t.id} className="teacher-item-wrap">
                {isAdmin ? (
                  <DraggableTeacher teacher={t} />
                ) : (
                  <div className="teacher-card static" style={{ borderLeftColor: t.color }}>
                    <div className="teacher-avatar" style={{ background: t.color }}>{t.name[0]}</div>
                    <div className="teacher-info">
                      <div className="teacher-name">{t.name}</div>
                      <div className="teacher-hours">{t.total_hours} 小時</div>
                    </div>
                  </div>
                )}
                {isAdmin && (
                  <button
                    className="btn-delete"
                    onClick={() => setConfirmDelete(t.id)}
                    title="刪除老師"
                  >×</button>
                )}
                {confirmDelete === t.id && (
                  <div className="confirm-delete">
                    <span>確定刪除？</span>
                    <button className="btn btn-sm btn-danger" onClick={() => { onDeleteTeacher(t.id); setConfirmDelete(null) }}>是</button>
                    <button className="btn btn-sm" onClick={() => setConfirmDelete(null)}>否</button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
        {isAdmin && teachers.length > 0 && (
          <div className="drag-hint">💡 拖曳老師至右側課表格子進行排課</div>
        )}
      </div>

      {isAdmin && (
        <div className="sidebar-section">
          <div className="sidebar-header">
            <h2>課程管理</h2>
            <button className="btn btn-sm btn-primary" onClick={onAddCourse}>+ 新增</button>
          </div>
        </div>
      )}
    </aside>
  )
}
