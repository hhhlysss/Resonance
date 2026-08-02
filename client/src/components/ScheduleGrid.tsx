import { Schedule, Course } from '../api'
import ScheduleCell, { DAYS } from './ScheduleCell'

const TIME_SLOTS = [
  '09:00', '10:00', '11:00', '12:00',
  '13:00', '14:00', '15:00', '16:00',
  '17:00', '18:00', '19:00', '20:00',
]

interface Props {
  schedules: Schedule[]
  isAdmin: boolean
  onCellClick: (day: number, time: string, schedule: Schedule | null) => void
}

export default function ScheduleGrid({ schedules, isAdmin, onCellClick }: Props) {
  const getSchedule = (day: number, time: string): Schedule | null => {
    return schedules.find(s => s.day_of_week === day && s.start_time === time) ?? null
  }

  return (
    <div className="schedule-container">
      <table className="schedule-table">
        <thead>
          <tr>
            <th className="time-col">時間</th>
            {DAYS.map(d => (
              <th key={d}>{d}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {TIME_SLOTS.map(time => (
            <tr key={time}>
              <td className="time-label">{time}</td>
              {DAYS.map((_, day) => (
                <ScheduleCell
                  key={`${day}-${time}`}
                  day={day}
                  time={time}
                  schedule={getSchedule(day, time)}
                  isAdmin={isAdmin}
                  onCellClick={onCellClick}
                />
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export { TIME_SLOTS }
