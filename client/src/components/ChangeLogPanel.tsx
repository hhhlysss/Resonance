import { ChangeLog } from '../api'

interface Props {
  changes: ChangeLog[]
}

const TYPE_COLORS: Record<string, string> = {
  '新增': '#2ECC71',
  '修改': '#F39C12',
  '刪除': '#E74C3C',
}

export default function ChangeLogPanel({ changes }: Props) {
  return (
    <div className="changelog-panel">
      <h3>課堂變動紀錄</h3>
      <div className="changelog-list">
        {changes.length === 0 ? (
          <div className="empty-hint">尚無變動紀錄</div>
        ) : (
          changes.map(c => (
            <div key={c.id} className="changelog-item">
              <div className="changelog-type" style={{ background: TYPE_COLORS[c.change_type] ?? '#999' }}>
                {c.change_type}
              </div>
              <div className="changelog-content">
                <div className="changelog-desc">{c.description}</div>
                <div className="changelog-meta">
                  {c.created_by} · {new Date(c.created_at).toLocaleString('zh-TW')}
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  )
}
