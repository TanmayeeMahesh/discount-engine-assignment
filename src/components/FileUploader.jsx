/**
 * FileUploader.jsx
 *
 * Upload area for a single file. Hands the File itself to onFile, so each input
 * adapter decides how to read it (text for CSV, bytes for PDF).
 */

import { useRef } from 'react'

export default function FileUploader({ label, description, accept, onFile, hasData, fileName, busyMessage }) {
  const inputRef = useRef(null)
  const busy = Boolean(busyMessage)

  function handleFile(e) {
    const file = e.target.files[0]
    // Reset so the same file can be uploaded again.
    e.target.value = ''
    if (file) onFile(file)
  }

  return (
    <div
      style={{
        border: `2px dashed ${hasData ? '#1e5c2c' : '#CECECE'}`,
        borderRadius: 6,
        padding: '1rem 1.2rem',
        background: hasData ? '#f0faf2' : '#fafafa',
        cursor: busy ? 'wait' : 'pointer',
        transition: 'border-color 0.15s',
      }}
      onClick={() => !busy && inputRef.current?.click()}
    >
      <input ref={inputRef} type="file" accept={accept} style={{ display: 'none' }} onChange={handleFile} />
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
        <span style={{ fontSize: 20 }}>{hasData ? '✅' : '📄'}</span>
        <div>
          <div style={{ fontWeight: 700, fontSize: 13, color: '#131A48' }}>{label}</div>
          <div style={{ fontSize: 11, color: '#888', marginTop: 2 }}>
            {busyMessage || (hasData ? fileName : description)}
          </div>
        </div>
        <div style={{ marginLeft: 'auto' }}>
          <span
            style={{
              fontSize: 11,
              fontWeight: 700,
              color: hasData ? '#1e5c2c' : '#FF5800',
              textTransform: 'uppercase',
              letterSpacing: '0.05em',
            }}
          >
            {busy ? '' : hasData ? 'Change' : 'Upload'}
          </span>
        </div>
      </div>
    </div>
  )
}
