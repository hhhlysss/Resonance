import { useState } from 'react'
import { api } from '../api'

interface Props {
  onLogin: (token: string, role: string, name: string, teacherId: number | null) => void
}

export default function Login({ onLogin }: Props) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      const res = await api.login(username, password)
      localStorage.setItem('token', res.access_token)
      localStorage.setItem('role', res.role)
      localStorage.setItem('name', res.name)
      if (res.teacher_id) localStorage.setItem('teacherId', String(res.teacher_id))
      onLogin(res.access_token, res.role, res.name, res.teacher_id)
    } catch (err) {
      setError(err instanceof Error ? err.message : '登入失敗')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="login-page">
      <div className="login-card">
        <div className="login-header">
          <span className="login-icon">🎹</span>
          <h1>琴行排課系統</h1>
          <p>請登入以繼續</p>
        </div>
        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label>帳號</label>
            <input
              type="text"
              value={username}
              onChange={e => setUsername(e.target.value)}
              placeholder="請輸入帳號"
              required
            />
          </div>
          <div className="form-group">
            <label>密碼</label>
            <input
              type="password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              placeholder="請輸入密碼"
              required
            />
          </div>
          {error && <div className="error-msg">{error}</div>}
          <button type="submit" className="btn btn-primary btn-block" disabled={loading}>
            {loading ? '登入中...' : '登入'}
          </button>
        </form>
        <div className="login-hint">
          <p>管理員帳號：admin / admin123</p>
        </div>
      </div>
    </div>
  )
}
