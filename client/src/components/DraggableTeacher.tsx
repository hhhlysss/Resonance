import { useDraggable } from '@dnd-kit/core'
import { Teacher } from '../api'

interface Props {
  teacher: Teacher
}

export default function DraggableTeacher({ teacher }: Props) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `teacher-${teacher.id}`,
    data: { type: 'teacher', teacher },
  })

  return (
    <div
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      className={`teacher-card ${isDragging ? 'dragging' : ''}`}
      style={{ borderLeftColor: teacher.color }}
    >
      <div className="teacher-avatar" style={{ background: teacher.color }}>
        {teacher.name[0]}
      </div>
      <div className="teacher-info">
        <div className="teacher-name">{teacher.name}</div>
        <div className="teacher-hours">{teacher.total_hours} 小時</div>
      </div>
      <div className="drag-handle">⠿</div>
    </div>
  )
}
