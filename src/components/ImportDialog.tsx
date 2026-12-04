import { useEffect, useRef, useState, type ChangeEvent, type DragEvent } from 'react'
import { parseImportedTrees } from '../lib/storage'
import { useTreeStore } from '../store/useTreeStore'
import { countNodes, type Tree } from '../types/tree'

interface Props {
  onClose: () => void
}

type Status = 'idle' | 'success' | 'error'

/** 给 DeepWorks 会话用的一段固定指令，用户复制后只需改课程名。 */
const DEEPWORKS_INSTRUCTION = `用 study-tree-builder 把「课程名」拆成三层学习树，目标期末复习。
先读课程大纲作为依据；输出 JSON 后运行校验脚本，把 ok / errors 一起给我。
只输出结构 JSON，不要输出坐标和颜色。`

function summarize(trees: Tree[]): string {
  const nodes = trees.reduce((sum, tree) => sum + countNodes(tree.root), 0)
  return `已导入 ${trees.length} 棵树，共 ${nodes} 个节点。`
}

export function ImportDialog({ onClose }: Props) {
  const importTrees = useTreeStore((s) => s.importTrees)
  const inputRef = useRef<HTMLInputElement>(null)
  const textRef = useRef<HTMLTextAreaElement>(null)

  const [dragOver, setDragOver] = useState(false)
  const [status, setStatus] = useState<Status>('idle')
  const [message, setMessage] = useState('')
  const [raw, setRaw] = useState('')
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const accept = (trees: Tree[], failed: number) => {
    if (trees.length === 0) {
      setStatus('error')
      setMessage('没有找到可导入的树。请粘贴 DeepWorks 输出的完整 JSON（含 root 字段）。')
      return
    }
    importTrees(trees)
    setStatus('success')
    setMessage(failed > 0 ? `${summarize(trees)}另有 ${failed} 个文件无法识别。` : summarize(trees))
  }

  const handleFiles = async (files: FileList | File[]) => {
    const trees: Tree[] = []
    let failed = 0

    for (const file of Array.from(files)) {
      try {
        const text = await file.text()
        const parsed: unknown = JSON.parse(text)
        const found = parseImportedTrees(parsed)
        if (found.length === 0) {
          failed += 1
          continue
        }
        trees.push(...found)
      } catch {
        failed += 1
      }
    }

    accept(trees, failed)
  }

  const handleText = () => {
    let text = raw.trim()
    // 从聊天窗口复制时常带 ```json 围栏，先剥掉，再截取最外层大括号。
    text = text.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim()
    const start = text.indexOf('{')
    const end = text.lastIndexOf('}')
    if (start >= 0 && end > start) text = text.slice(start, end + 1)
    if (!text) {
      setStatus('error')
      setMessage('先把 DeepWorks 输出的 JSON 粘贴进来。')
      textRef.current?.focus()
      return
    }
    try {
      const parsed: unknown = JSON.parse(text)
      accept(parseImportedTrees(parsed), 0)
    } catch {
      setStatus('error')
      setMessage('这段内容不是合法 JSON。检查是否漏了开头或结尾的大括号，代码块标记不用粘贴。')
    }
  }

  const copyInstruction = async () => {
    try {
      await navigator.clipboard.writeText(DEEPWORKS_INSTRUCTION)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2200)
    } catch {
      setStatus('error')
      setMessage('浏览器拒绝了剪贴板权限，请手动选中示例指令复制。')
    }
  }

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    setDragOver(false)
    if (event.dataTransfer.files.length > 0) void handleFiles(event.dataTransfer.files)
  }

  const handleSelect = (event: ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files
    event.target.value = ''
    if (files && files.length > 0) void handleFiles(files)
  }

  const reset = () => {
    setStatus('idle')
    setMessage('')
    setDragOver(false)
    setRaw('')
  }

  return (
    <div
      className="overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className="dialog import-dialog" role="dialog" aria-modal="true" aria-labelledby="import-title">
        <h2 id="import-title" className="dialog-title">
          从 DeepWorks 导入
        </h2>
        <p className="dialog-desc">
          在 DeepWorks 会话里生成学习树，把它输出的 JSON 粘贴到下面；也可以把 `.json`
          文件拖进来。导入后节点状态全部为「未开始」。
        </p>

        {status !== 'success' ? (
          <>
            <div className="import-steps">
              <div className="import-step">
                <span className="import-step-no">1</span>
                <div>
                  <p className="import-step-title">在 DeepWorks 里生成</p>
                  <p className="import-step-desc">
                    新开会话，选择「树学助教」，把课程大纲作为附件，发送下面这段指令。
                  </p>
                  <div className="import-instruction">
                    <code>{DEEPWORKS_INSTRUCTION}</code>
                    <button type="button" className="btn btn-ghost btn-xs" onClick={() => void copyInstruction()}>
                      {copied ? '已复制' : '复制指令'}
                    </button>
                  </div>
                </div>
              </div>

              <div className="import-step">
                <span className="import-step-no">2</span>
                <div className="import-step-body">
                  <p className="import-step-title">粘贴它返回的 JSON</p>
                  <textarea
                    ref={textRef}
                    className="import-paste"
                    value={raw}
                    onChange={(event) => {
                      setRaw(event.target.value)
                      if (status === 'error') setStatus('idle')
                    }}
                    placeholder={'{\n  "version": 1,\n  "root": { "id": "discrete-math", "title": "离散数学", "children": [] }\n}'}
                    spellCheck={false}
                    aria-label="粘贴 DeepWorks 输出的 JSON"
                  />
                  <div className="import-paste-actions">
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={handleText}
                      disabled={!raw.trim()}
                    >
                      导入这段 JSON
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {status === 'error' && <p className="import-error">{message}</p>}

            <div
              className={`import-dropzone import-dropzone-compact${dragOver ? ' is-dragging' : ''}`}
              role="button"
              tabIndex={0}
              aria-label="选择要导入的 JSON 文件"
              onClick={() => inputRef.current?.click()}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') inputRef.current?.click()
              }}
              onDragOver={(event) => {
                event.preventDefault()
                setDragOver(true)
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={handleDrop}
            >
              <span className="import-dropzone-title">
                {dragOver ? '松开即可导入' : '或者，把 JSON 文件拖到这里'}
              </span>
              <span className="import-dropzone-hint">点击选择文件，可多选</span>
            </div>

            <input
              ref={inputRef}
              type="file"
              accept="application/json,.json"
              multiple
              hidden
              onChange={handleSelect}
            />

            <div className="dialog-actions">
              <button type="button" className="btn btn-ghost" onClick={onClose}>
                取消
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="import-success">
              <svg
                className="import-success-icon"
                width="36"
                height="36"
                viewBox="0 0 32 32"
                fill="none"
                aria-hidden="true"
              >
                <circle cx="16" cy="16" r="13" fill="var(--accent-soft)" />
                <path
                  d="M10.5 16.5l3.8 3.8 7.2-8"
                  stroke="var(--accent)"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <p className="import-success-text">{message}</p>
            </div>

            <div className="dialog-actions">
              <button type="button" className="btn btn-ghost" onClick={reset}>
                继续导入
              </button>
              <button type="button" className="btn btn-primary" onClick={onClose}>
                完成
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
