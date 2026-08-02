import { useState } from 'react'
import { Modal } from './AddTeacherModal'

interface Props {
  onClose: () => void
  onSave: (data: { name: string; duration_minutes: number; description: string }) => void
}

export default function AddCourseModal({ onClose, onSave }: Props) {
  const [name, setName] = useState('')
  const [duration, setDuration] = useState(60)
  const [description, setDescription] = useState('')

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    onSave({ name, duration_minutes: duration, description })
  }

  return (
    <Modal title="新增課程" onClose={onClose}>
      <form onSubmit={handleSubmit}>
        <div className="form-group">
          <label>課程名稱 *</label>
          <input value={name} onChange={e => setName(e.target.value)} required placeholder="例：鋼琴初級、吉他進階" />
        </div>
        <div className="form-group">
          <label>課程時長（分鐘）</label>
          <select value={duration} onChange={e => setDuration(Number(e.target.value))}>
            <option value={30}>30 分鐘</option>
            <option value={45}>45 分鐘</option>
            <option value={60}>60 分鐘</option>
            <option value={90}>90 分鐘</option>
            <option value={120}>120 分鐘</option>
          </select>
        </div>
        <div className="form-group">
          <label>課程說明</label>
          <textarea value={description} onChange={e => setDescription(e.target.value)} placeholder="課程描述（選填）" rows={3} />
        </div>
        <div className="modal-actions">
          <button type="button" className="btn" onClick={onClose}>取消</button>
          <button type="submit" className="btn btn-primary">新增課程</button>
        </div>
      </form>
    </Modal>
  )
}
