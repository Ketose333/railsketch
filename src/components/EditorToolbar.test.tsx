import { readFileSync } from 'node:fs'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import EditorToolbar from './EditorToolbar'

const render = (viewing = false) => renderToStaticMarkup(<EditorToolbar viewing={viewing} mode="select" setMode={() => {}} canUndo canRedo undo={() => {}} redo={() => {}}/>)

describe('편집 도구와 실행 이력의 좁은 지도 영역 배치', () => {
  it('keeps four tools and both history actions in named groups that can move to separate rows', () => {
    const html = render()
    const groups = [...html.matchAll(/<div[^>]*role="group"[^>]*aria-label="([^"]+)"[^>]*>(.*?)<\/div>/g)]
    expect(groups.map(group => group[1])).toEqual(['편집 모드', '편집 기록'])
    expect(groups[0][2].match(/<button/g)).toHaveLength(4)
    expect(groups[1][2].match(/<button/g)).toHaveLength(2)
    for (const label of ['선택과 이동', '선 그리기', '역 추가', '환승 연결', '실행 취소', '다시 실행']) expect(html).toContain(`aria-label="${label}"`)
    expect(html).toContain('aria-keyshortcuts="Control+Z Meta+Z"')
    expect(html).toContain('aria-keyshortcuts="Control+Shift+Z Meta+Shift+Z Control+Y"')
  })

  it('wraps controls inside the panel boundaries without placing actions in a horizontal scroller', () => {
    const css = readFileSync(new URL('../style.css', import.meta.url), 'utf8')
    const toolbarRules = [...css.matchAll(/\.toolbar\s*\{([^}]+)\}/g)].map(match => match[1])
    expect(toolbarRules[0]).toMatch(/flex-wrap:\s*wrap/)
    for (const rule of toolbarRules) expect(rule).not.toMatch(/overflow(?:-x)?:\s*(?:auto|scroll|hidden)/)
    const controls = /\.editor-controls\s*\{([^}]+)\}/.exec(css)![1]
    expect(controls).toContain('var(--left-w)')
    expect(controls).toContain('var(--right-w)')
    expect(controls).toMatch(/flex-direction:\s*column/)
  })

  it('keeps all six viewing controls disabled without removing undo or redo', () => {
    const buttons = [...render(true).matchAll(/<button\b[^>]*>/g)]
    expect(buttons).toHaveLength(6)
    for (const [button] of buttons) expect(button).toContain('disabled=""')
  })
})
