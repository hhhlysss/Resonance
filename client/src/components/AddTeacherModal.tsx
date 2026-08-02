import { useState } from 'react'

interface Props {
  onClose: () => void
  onSave: (data: { name: string; username: string; password: string; phone: string; color: string }) => void
}

const COLORS = ['#4A90D9', '#E74C3C', '#2ECC71', '#F39C12', '#9B59B6', '#1ABC9C', '#E67E22', '#34495E']

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h3>{title}</h3>
          <button className="modal-close" onClick={onClose}>×</button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  )
}

export default function AddTeacherModal({ onClose, onSave }: Props) {
  const [name, setName] = useState('')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [phone, setPhone] = useState('')
  const [color, setColor] = useState(COLORS[0])

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    onSave({ name, username, password, phone, color })
  }

  return (
    <Modal title="新增老師" onClose={onClose}>
      <form onSubmit={handleSubmit}>
        <div className="form-group">
          <label>姓名 *</label>
          <input value={name} onChange={e => setName(e.target.value)} required placeholder="老師姓名" />
        </div>
        <div className="form-group">
          <label>登入帳號 *</label>
          <input value={username} onChange={e => setUsername(e.target.value)} required placeholder="登入用帳號" />
        </div>
        <div className="form-group">
          <label>登入密碼 *</label>
          <input type="password" value={password} onChange={e => setPassword(e.target.value)} required placeholder="登入用密碼" />
        </div>
        <div className="form-group">
          <label>電話</label>
          <input value={phone} onChange={e => setPhone(e.target.value)} placeholder="聯絡電話（選填）" />
        </div>
        <div className="form-group">
          <label>標識顏色</label>
          <div className="color-picker">
            {COLORS.map(c => (
              <button
                key={c}
                type="button"
                className={`color-dot ${color === c ? 'selected' : ''}`}
                style={{ background: c }}
                onClick={() => setColor(c)}
              />
            ))}
          </div>
        </div>
        <div className="modal-actions">
          <button type="button" className="btn" onClick={onClose}>取消</button>
          <button type="submit" className="btn btn-primary">新增老師</button>
        </div>
      </form>
    </Modal>
  )
}
