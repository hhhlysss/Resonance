import { WorkHours } from '../api'

interface Props {
  workHours: WorkHours[]
}

export default function WorkHoursPanel({ workHours }: Props) {
  const totalAll = workHours.reduce((sum, w) => sum + w.total_hours, 0)
  const totalLessons = workHours.reduce((sum, w) => sum + w.lesson_count, 0)

  return (
    <div className="work-hours-panel">
      <h3>老師工作時長統計</h3>
      <div className="stats-summary">
        <div className="stat-card">
          <div className="stat-value">{totalAll.toFixed(1)}</div>
          <div className="stat-label">總時數（小時）</div>
        </div>
        <div className="stat-card">
          <div className="stat-value">{totalLessons}</div>
          <div className="stat-label">總堂數</div>
        </div>
      </div>
      <table className="hours-table">
        <thead>
          <tr>
            <th>老師</th>
            <th>堂數</th>
            <th>時數</th>
          </tr>
        </thead>
        <tbody>
          {workHours.map(w => (
            <tr key={w.teacher_id}>
              <td>{w.name}</td>
              <td>{w.lesson_count}</td>
              <td>{w.total_hours} 小時</td>
            </tr>
          ))}
          {workHours.length === 0 && (
            <tr><td colSpan={3} className="empty-hint">尚無排課資料</td></tr>
          )}
        </tbody>
      </table>
    </div>
  )
}
