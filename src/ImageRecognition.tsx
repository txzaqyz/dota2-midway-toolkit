import { useEffect, useMemo, useRef, useState } from 'react'
import { ImagePlus, RotateCcw, Upload, X } from 'lucide-react'
import { itemLabel } from './graph'
import type { Item } from './graph'
import type { ImageMatch, ImageResults } from './image-match'
import { ItemIcon } from './ItemIcon'
import './image-recognition.css'

type Row = Partial<ImageMatch> & { included: boolean; manual?: boolean }
type WorkerResult = { id: number; result?: ImageResults; error?: string }

function CropPreview({ crop, frame, url }: { crop: ImageMatch['crop']; frame: ImageResults; url: string }) {
  return (
    <span className="recognition-crop" aria-hidden>
      <img src={url} alt="" style={{
        width: `${100 * frame.width / crop.width}%`, height: `${100 * frame.height / crop.height}%`,
        left: `${-100 * crop.x / crop.width}%`, top: `${-100 * crop.y / crop.height}%`,
      }} />
    </span>
  )
}

function SearchReplacement({ find, choose, close }: {
  find: (query: string) => Item[]
  choose: (item: Item) => void
  close: () => void
}) {
  const [query, setQuery] = useState('')
  const results = query.trim() ? find(query).slice(0, 8) : []
  return (
    <div className="recognition-replacement">
      <input autoFocus value={query} onChange={(event) => setQuery(event.target.value)}
        placeholder="搜索中文名称或拼音" aria-label="手动搜索装备"
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.nativeEvent.isComposing && results[0]) choose(results[0])
        }} />
      {results.map((item) => <button key={item.name} type="button" onClick={() => choose(item)}>
        <ItemIcon item={item} /><span>{itemLabel(item)}</span>
        {item.mode && <small>迷乱奇境</small>}
      </button>)}
      {query.trim() && !results.length && <p>没有找到匹配的装备</p>}
      <button type="button" className="recognition-link" onClick={close}>取消修改</button>
    </div>
  )
}

export function ImageRecognition({ items, find, open }: {
  items: Map<string, Item>
  find: (query: string) => Item[]
  open: (names: string[]) => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const picker = useRef<HTMLInputElement>(null)
  const worker = useRef<Worker | null>(null)
  const running = useRef(false)
  const retry = useRef<(file: File) => void>(undefined)
  const job = useRef(0)
  const [file, setFile] = useState<File>()
  const [url, setUrl] = useState('')
  const [frame, setFrame] = useState<ImageResults>()
  const [rows, setRows] = useState<Row[]>([])
  const [editing, setEditing] = useState<number>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const sources = useMemo(() => {
    const groups = new Map<string, string[]>()
    for (const { name, icon } of items.values()) {
      if (!groups.has(icon)) groups.set(icon, [])
      groups.get(icon)!.push(name)
    }
    return [...groups].map(([icon, names]) => ({
      url: new URL(`${import.meta.env.BASE_URL}items/${icon}.png`, location.href).href, names,
    }))
  }, [items])

  useEffect(() => {
    if (!file) {
      setUrl('')
      return
    }
    const objectUrl = URL.createObjectURL(file)
    setUrl(objectUrl)
    return () => URL.revokeObjectURL(objectUrl)
  }, [file])

  useEffect(() => {
    function stopWorker() {
      worker.current?.terminate()
      worker.current = null
      running.current = false
    }
    function reset() {
      if (dialog.current?.open) return
      ++job.current
      stopWorker()
      setFile(undefined)
      setRows([])
      setFrame(undefined)
      setEditing(undefined)
      setBusy(false)
      setError('')
    }
    function accept(file: File) {
      if (!dialog.current?.open) dialog.current?.showModal()
      if (running.current) stopWorker()
      const id = ++job.current
      setRows([])
      setFrame(undefined)
      setEditing(undefined)
      setBusy(false)
      setError('')
      if (!/^image\/(png|jpeg|webp)$/i.test(file.type) && (file.type || !/\.(png|jpe?g|webp)$/i.test(file.name))) {
        setFile(undefined)
        setError('请选择 PNG、JPG 或 WebP 图片。')
        return
      }
      if (file.size > 20 * 1024 * 1024) {
        setFile(undefined)
        setError('图片超过 20 MB，请缩小后重试。')
        return
      }

      setFile(file)
      setBusy(true)
      try {
        running.current = true
        worker.current ??= new Worker(new URL('./image-match.worker.ts', import.meta.url), { type: 'module' })
        worker.current.onmessage = ({ data }: MessageEvent<WorkerResult>) => {
          if (data.id !== job.current) return
          running.current = false
          setBusy(false)
          if (!data.result) {
            setError(data.error ?? '图片识别失败，请重试。')
            return
          }
          setFrame(data.result)
          setRows(data.result.matches.map((match) => ({ ...match, included: Boolean(match.item) })))
          if (!data.result.matches.length) setError('没有找到可确认的装备图标。请裁掉无关区域后重试，或手动添加。')
        }
        worker.current.onerror = () => {
          if (id !== job.current) return
          setBusy(false)
          setError('浏览器无法运行图片识别。可以重新识别或手动添加。')
          stopWorker()
        }
        worker.current.postMessage({ id, file, sources })
      } catch {
        stopWorker()
        setBusy(false)
        setError('浏览器无法启动图片识别，可以手动添加装备。')
      }
    }

    function dragover(event: DragEvent) {
      if (event.dataTransfer?.types.includes('Files')) {
        event.preventDefault()
        event.dataTransfer.dropEffect = 'copy'
      }
    }
    function drop(event: DragEvent) {
      const file = event.dataTransfer?.files[0]
      if (!file) return
      event.preventDefault()
      accept(file)
    }
    function paste(event: ClipboardEvent) {
      const file = Array.from(event.clipboardData?.files ?? []).find(({ type }) => type.startsWith('image/'))
      if (!file) return
      event.preventDefault()
      accept(file)
    }
    const input = picker.current!
    const modal = dialog.current!
    modal.addEventListener('close', reset)
    function upload() {
      const file = input.files?.[0]
      if (file) accept(file)
      input.value = ''
    }
    input.addEventListener('change', upload)
    window.addEventListener('dragover', dragover)
    window.addEventListener('drop', drop)
    window.addEventListener('paste', paste)
    retry.current = accept
    return () => {
      modal.removeEventListener('close', reset)
      input.removeEventListener('change', upload)
      window.removeEventListener('dragover', dragover)
      window.removeEventListener('drop', drop)
      window.removeEventListener('paste', paste)
      ++job.current
      stopWorker()
    }
  }, [sources])

  const names = rows.flatMap((row) => row.included && row.item ? [row.item] : [])

  function update(index: number, patch: Partial<Row>) {
    setRows((current) => current.map((row, position) => position === index ? { ...row, ...patch } : row))
  }

  return (
    <>
      <button type="button" className="image-search-button" onClick={() => dialog.current?.showModal()} title="图片识别" aria-label="图片识别">
        <ImagePlus size={19} aria-hidden /><span>图片识别</span>
      </button>
      <dialog ref={dialog} className="recognition-dialog" aria-labelledby="recognition-title">
        <header className="recognition-heading">
          <div><h2 id="recognition-title">图片批量识别</h2><p>拖入图片或按 Ctrl+V 粘贴。图片在浏览器内处理。</p></div>
          <button type="button" className="recognition-close" onClick={() => dialog.current?.close()} aria-label="关闭图片识别"><X size={20} /></button>
        </header>
        <div className="recognition-toolbar">
          <input type="file" ref={picker} hidden accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp" aria-label="上传装备图片" />
          <button type="button" onClick={() => picker.current?.click()}><Upload size={15} />{file ? '更换图片' : '上传图片'}</button>
          {file && <button type="button" onClick={() => retry.current?.(file)} disabled={busy}><RotateCcw size={14} />重新识别</button>}
          {!file && <small>PNG、JPG、WebP</small>}
        </div>
        <div className="recognition-body">
          {url && <img className="recognition-preview" src={url} alt="待识别的装备图片" />}
          {busy && <p className="recognition-status" role="status">正在裁切并匹配装备图标…</p>}
          {error && <p className="recognition-error" role="status">{error}</p>}
          {!busy && rows.length > 0 && <ol className="recognition-list">
            {rows.map((row, index) => {
              const item = row.item ? items.get(row.item) : undefined
              return <li key={index} className="recognition-entry">
                <div className="recognition-row">
                  <input type="checkbox" aria-label={`包含第 ${index + 1} 项`} checked={row.included} disabled={!item}
                    onChange={(event) => update(index, { included: event.target.checked })} />
                  {item ? <ItemIcon item={item} /> : row.crop && frame && url ? <CropPreview crop={row.crop} frame={frame} url={url} />
                    : <span className="recognition-crop"><ImagePlus size={18} /></span>}
                  <div className="recognition-row-name">
                    <strong>{item ? itemLabel(item) : '未确定装备'}</strong>
                    <small className={item ? 'recognition-success' : 'recognition-pending'}>
                      {row.manual ? '手动确认' : item ? '已匹配' : '待确认'}
                      {!row.manual && row.confidence !== undefined && ` · 相似度 ${row.confidence}%`}
                    </small>
                  </div>
                  <button type="button" className="recognition-link" onClick={() => setEditing(editing === index ? undefined : index)}>{item ? '修改' : '选择装备'}</button>
                </div>
                {!item && !!row.candidates?.length && <div className="recognition-candidates" role="group" aria-label={`第 ${index + 1} 项候选装备`}>
                  {row.candidates.map(candidate => {
                    const option = items.get(candidate.item)
                    return option && <button key={option.name} type="button" onClick={() => {
                      update(index, { item: option.name, included: true, manual: true })
                      setEditing(undefined)
                    }}>
                      <ItemIcon item={option} /><span>{itemLabel(option)}</span><small>{candidate.confidence}%</small>
                    </button>
                  })}
                </div>}
                {editing === index && <SearchReplacement find={find} close={() => setEditing(undefined)} choose={(replacement) => {
                  update(index, { item: replacement.name, included: true, manual: true })
                  setEditing(undefined)
                }} />}
              </li>
            })}
          </ol>}
          {!busy && file && <button type="button" className="recognition-link recognition-manual" onClick={() => {
            setEditing(rows.length)
            setRows((current) => [...current, { included: false }])
          }}>手动添加装备</button>}
        </div>
        <footer className="recognition-footer">
          <span>已选 {new Set(names).size} 件装备</span>
          <button type="button" disabled={!names.length || busy} onClick={() => {
            open(names)
            dialog.current?.close()
          }}>打开全部装备</button>
        </footer>
      </dialog>
    </>
  )
}
