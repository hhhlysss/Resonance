import { useDroppable } from '@dnd-kit/core'
import { Schedule } from '../api'

const DAYS = ['週一', '週二', '週三', '週四', '週五', '週六', '週日']

interface Props {
  day: number
  time: string
  schedule: Schedule | null
  isAdmin: boolean
  onCellClick: (day: number, time: string, schedule: Schedule | null) => void
}

export default function ScheduleCell({ day, time, schedule, isAdmin, onCellClick }: Props) {
  const { setNodeRef, isOver } = useDroppable({
    id: `cell-${day}-${time}`,
    data: { type: 'cell', day, time },
  })

  return (
    <td
      ref={setNodeRef}
      className={`schedule-cell ${isOver ? 'drop-over' : ''} ${schedule ? 'occupied' : ''}`}
      onClick={() => onCellClick(day, time, schedule)}
    >
      {schedule && (
        <div
          className="schedule-block"
          style={{ background: schedule.teacher_color + '22', borderColor: schedule.teacher_color }}
        >
          <div className="block-teacher" style={{ color: schedule.teacher_color }}>
            {schedule.teacher_name}
          </div>
          <div className="block-course">{schedule.course_name}</div>
          {schedule.student_name && (
            <div className="block-student">{schedule.student_name}</div>
          )}
          <div className="block-time">{schedule.start_time}–{schedule.end_time}</div>
        </div>
      )}
    </td>
  )
}

export { DAYS }
