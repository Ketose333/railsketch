/** 노선도 공통 그리기(#78): 역 기호·급행 정차·둥근 경로·범례·환승 막대·노선명·역명·종점 배지와 테마별 색. 단일·전체망이 같이 쓴다. */
import type { Theme } from './theme'
import { CARD_FONTS, type Rect } from './routeImage'
import { EXPRESS_COLOR, type SchematicText, type TransferMark } from './diagramGrammar'
import { contrastRatio } from './colorContrast'
import { textBoxPosition } from './textLayout'
import { schematicSpacing } from './schematicSpacing'

export const SCHEMATIC_ATTRIBUTION = '© OpenStreetMap contributors'
export const SCHEMATIC_LEGEND_TEXTS = ['일반역', '환승역', '급행 정차']
export const schematicRouteCasing = (theme: Theme) => theme === 'dark' ? 'rgba(238, 241, 246, 0.45)' : 'rgba(17, 24, 39, 0.30)'
/** 레퍼런스 노선도처럼 역명은 회색 한 색으로 두고 굵기로만 환승역을 구분한다. */
export const SCHEMATIC_LABEL = { light: '#666666', dark: '#c5cad3' } as const
/** 노선 강조 노선도(#93)에서 강조하지 않는 노선·역·역명의 회색. 배경 위 대비는 낮게 두되 형태는 보이게 한다. */
export const SCHEMATIC_MUTED = { light: { line: '#c9cdd4', label: '#9aa0aa' }, dark: { line: '#4b5262', label: '#7d8492' } } as const
const DARK_EXPRESS: Record<string, string> = { '#ff0000': '#ff4d4d', '#ff7a00': '#ff9a3c', '#00843d': '#3fbf6a', '#8b3fb5': '#b98ae0' }
/** 어두운 배경에서는 같은 계통색을 밝게 바꿔 대비를 유지한다. */
export const schematicExpressColor = (theme: Theme, color: string = EXPRESS_COLOR) => theme === 'dark' ? DARK_EXPRESS[color] ?? color : color

const DARK_CARD = '#12151c'
/** 어두운 카드에서 대비 3 미만인 환승 노선색은 흰색 쪽으로 섞어 막대와 이름을 읽히게 한다. 밝은 테마는 원래 색 그대로다. */
export function schematicMarkColor(theme: Theme, color: string): string {
  const hex = /^#([0-9a-f]{6})$/i.exec(color)
  if (theme !== 'dark' || !hex || contrastRatio(color, DARK_CARD) >= 3) return color
  const rgb = [0, 2, 4].map(i => parseInt(hex[1].slice(i, i + 2), 16))
  for (let t = .1; t <= 1; t += .1) {
    const mixed = '#' + rgb.map(v => Math.round(v + (255 - v) * t).toString(16).padStart(2, '0')).join('')
    if (contrastRatio(mixed, DARK_CARD) >= 3) return mixed
  }
  return '#ffffff'
}

/** 일반역은 흰 원에 노선색 테, 환승역은 흰 원에 검은 테(어두운 배경은 바깥 흰 테 추가). 흰 노선의 일반역만 얇은 보호선으로 소실을 막는다. */
export function drawSchematicStation(ctx: CanvasRenderingContext2D, point: { x: number; y: number }, radius: number, color: string, linked: boolean, theme: Theme = 'light') {
  ctx.beginPath()
  ctx.arc(point.x, point.y, radius, 0, Math.PI * 2)
  ctx.fillStyle = '#ffffff'
  ctx.fill()
  if (linked) {
    const ring = Math.max(3, radius * .42)
    ctx.strokeStyle = '#000000'
    ctx.lineWidth = ring
    ctx.stroke()
    // 어두운 배경에서는 검은 테가 배경에 묻히지 않도록 바깥에 얇은 흰 테를 더한다.
    if (theme === 'dark') {
      ctx.beginPath()
      ctx.arc(point.x, point.y, radius + ring / 2 + .75, 0, Math.PI * 2)
      ctx.strokeStyle = '#ffffff'
      ctx.lineWidth = 1.5
      ctx.stroke()
    }
    return
  }
  const stroke = Math.max(1.5, radius * .47)
  if (contrastRatio(color, '#ffffff') < 1.5) {
    ctx.strokeStyle = '#111827'
    ctx.lineWidth = stroke + 1
    ctx.stroke()
  }
  ctx.strokeStyle = color
  ctx.lineWidth = stroke
  ctx.stroke()
}

/** 급행 정차역: 급행선 위의 작은 흰 원과 빨간 테. */
export function drawExpressStop(ctx: CanvasRenderingContext2D, point: { x: number; y: number }, radius: number, width: number, color: string) {
  ctx.beginPath()
  ctx.arc(point.x, point.y, radius, 0, Math.PI * 2)
  ctx.fillStyle = '#ffffff'
  ctx.fill()
  ctx.strokeStyle = color
  ctx.lineWidth = Math.max(1.2, width * .8)
  ctx.stroke()
}

/** 직각 경로를 모서리마다 주어진 반경의 원호로 잇는다. SVG·PNG 모두 같은 path 로 기록된다. */
export function traceRoundedPath(ctx: Pick<CanvasRenderingContext2D, 'beginPath' | 'moveTo' | 'lineTo' | 'arc' | 'quadraticCurveTo'>, vertices: readonly { x: number; y: number }[], radii: readonly number[], entry?: readonly { x: number; y: number }[], exit?: readonly { x: number; y: number }[]) {
  ctx.beginPath()
  if (entry) {
    ctx.moveTo(entry[0].x, entry[0].y)
    ctx.quadraticCurveTo(entry[1].x, entry[1].y, entry[2].x, entry[2].y)
    ctx.quadraticCurveTo(entry[3].x, entry[3].y, vertices[0].x, vertices[0].y)
  } else ctx.moveTo(vertices[0].x, vertices[0].y)
  for (let index = 1; index < vertices.length - 1; index++) {
    const previous = vertices[index - 1], vertex = vertices[index], next = vertices[index + 1]
    const before = Math.hypot(vertex.x - previous.x, vertex.y - previous.y), after = Math.hypot(next.x - vertex.x, next.y - vertex.y)
    const a = { x: (vertex.x - previous.x) / (before || 1), y: (vertex.y - previous.y) / (before || 1) }, b = { x: (next.x - vertex.x) / (after || 1), y: (next.y - vertex.y) / (after || 1) }
    const radius = Math.max(0, Math.min(radii[index], index === 1 ? before : before / 2, index === vertices.length - 2 ? after : after / 2))
    ctx.lineTo(vertex.x - a.x * radius, vertex.y - a.y * radius)
    if (radius > 0) ctx.arc(vertex.x - a.x * radius + b.x * radius, vertex.y - a.y * radius + b.y * radius, radius, Math.atan2(-b.y, -b.x), Math.atan2(a.y, a.x), a.x * b.y - a.y * b.x < 0)
  }
  const last = vertices[vertices.length - 1]
  ctx.lineTo(last.x, last.y)
  if (exit) {
    ctx.quadraticCurveTo(exit[0].x, exit[0].y, exit[1].x, exit[1].y)
    ctx.quadraticCurveTo(exit[2].x, exit[2].y, exit[3].x, exit[3].y)
  }
}

/** RailSketch의 일반역·명시 환승역 기호와, 급행이 있을 때 급행 정차 기호. */
export function drawSchematicLegend(ctx: CanvasRenderingContext2D, area: Rect, theme: Theme, fontSize: number, color: string, express = false) {
  const size = Math.max(12, Math.round(fontSize * .8)), { gap } = schematicSpacing(fontSize)
  const normalRadius = Math.max(3.5, size * .3), transferRadius = Math.max(5, size * .4)
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  const y = area.y + area.height / 2
  let x = area.x
  const items = [{ text: '일반역', kind: 'normal' as const }, { text: '환승역', kind: 'linked' as const }, ...(express ? [{ text: '급행 정차', kind: 'express' as const }] : [])]
  for (const item of items) {
    const symbol = transferRadius * 2 + (item.kind === 'express' ? size * .6 : 0)
    if (item.kind === 'express') {
      const red = schematicExpressColor(theme)
      ctx.strokeStyle = red
      ctx.lineWidth = Math.max(1.5, size * .1)
      ctx.lineCap = 'round'
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + symbol, y); ctx.stroke()
      drawExpressStop(ctx, { x: x + symbol / 2, y }, Math.max(3, size * .2), Math.max(1.5, size * .1), red)
    } else drawSchematicStation(ctx, { x: x + transferRadius, y }, item.kind === 'linked' ? transferRadius : normalRadius, color, item.kind === 'linked', theme)
    ctx.font = `${item.kind === 'linked' ? 700 : 500} ${size}px ${CARD_FONTS.body}`
    ctx.fillStyle = item.kind === 'express' ? schematicExpressColor(theme) : SCHEMATIC_LABEL[theme]
    const width = ctx.measureText(item.text).width
    const position = textBoxPosition(ctx, item.text, { x: x + symbol + gap, y: area.y, width, height: area.height }, size)
    ctx.fillText(item.text, position.x, position.y)
    x += symbol + gap + width + gap * 2
  }
}

/** 글자의 실제 잉크 영역을 배지 중심에 둔다. 실측 값이 없는 캔버스는 전진 폭과 글꼴 크기를 쓴다. */
export function badgeTextPosition(ctx: Pick<CanvasRenderingContext2D, 'measureText'>, text: string, centerX: number, centerY: number, fontSize: number) {
  const metrics = ctx.measureText(text)
  const horizontal = Number.isFinite(metrics.actualBoundingBoxLeft) && Number.isFinite(metrics.actualBoundingBoxRight)
  const vertical = Number.isFinite(metrics.actualBoundingBoxAscent) && Number.isFinite(metrics.actualBoundingBoxDescent)
  return {
    x: centerX + (horizontal ? (metrics.actualBoundingBoxLeft - metrics.actualBoundingBoxRight) / 2 : -metrics.width / 2),
    y: centerY + (vertical ? (metrics.actualBoundingBoxAscent - metrics.actualBoundingBoxDescent) / 2 : fontSize * .35),
  }
}

/** 45° 환승 막대. 참고 노선도처럼 끝은 각지게(butt) 자르고, 미개통 노선은 점선, 어두운 배경에서 대비가 낮은 색은 밝게 바꾼다. */
export function drawTransferMarks(ctx: CanvasRenderingContext2D, marks: readonly TransferMark[], width: number, theme: Theme) {
  for (const mark of marks) {
    ctx.save()
    ctx.setLineDash(mark.dashed ? [width * 1.6, width * 1.2] : [])
    ctx.strokeStyle = schematicMarkColor(theme, mark.color)
    ctx.lineWidth = width
    ctx.lineCap = 'butt'
    ctx.beginPath()
    ctx.moveTo(mark.from.x, mark.from.y)
    ctx.lineTo(mark.to.x, mark.to.y)
    ctx.stroke()
    ctx.restore()
  }
}

/** 역명은 회색 한 색, 환승역만 굵게. 긴 역명은 참고 노선도처럼 두 줄로 쌓고 역 높이에 묶음 가운데를 맞춘다. */
export function drawStationLabel(ctx: CanvasRenderingContext2D, label: Rect, lines: readonly string[], linked: boolean, fontSize: number, theme: Theme, align: 'left' | 'center' | 'right' = 'left', color: string = SCHEMATIC_LABEL[theme]) {
  ctx.fillStyle = color
  ctx.font = `${linked ? 700 : 500} ${fontSize}px ${CARD_FONTS.body}`
  const lineHeight = label.height / lines.length
  lines.forEach((line, index) => {
    const position = textBoxPosition(ctx, line, { ...label, y: label.y + index * lineHeight, height: lineHeight }, fontSize, { horizontal: align })
    ctx.fillText(line, position.x, position.y)
  })
}

/** 환승 막대 옆 노선색 이름. 같은 줄의 번호(예: 2 5)는 글자별 잉크 높이와 무관하게 한 기준선에 맞춘다. */
export function drawTransferMarkLabels(ctx: CanvasRenderingContext2D, texts: readonly SchematicText[], theme: Theme) {
  const rows = new Map<string, SchematicText[]>()
  for (const text of texts) { const key = `${text.box.y}:${text.size}`; rows.set(key, [...(rows.get(key) ?? []), text]) }
  for (const row of rows.values()) {
    ctx.font = `700 ${row[0].size}px ${CARD_FONTS.body}`
    const baseline = textBoxPosition(ctx, row.map(text => text.text).join(''), row[0].box, row[0].size, { horizontal: 'left' }).y
    for (const text of row) {
      ctx.fillStyle = schematicMarkColor(theme, text.color)
      ctx.fillText(text.text, textBoxPosition(ctx, text.text, text.box, text.size, { horizontal: 'left' }).x, baseline)
    }
  }
}

/** 노선색 원 안의 노선 약칭. 흰 글자를 우선하고, 흰 글자가 읽히지 않는 밝은 노선색만 검은 글자를 쓴다. */
export function drawTerminalBadge(ctx: CanvasRenderingContext2D, terminal: { x: number; y: number; radius: number; size: number; lines: readonly string[]; lineHeight: number }, color: string, theme: Theme, outlined: boolean) {
  ctx.beginPath()
  ctx.arc(terminal.x, terminal.y, terminal.radius, 0, Math.PI * 2)
  ctx.fillStyle = color
  ctx.fill()
  if (outlined) {
    ctx.strokeStyle = schematicRouteCasing(theme)
    ctx.lineWidth = 1.5
    ctx.stroke()
  }
  ctx.fillStyle = contrastRatio(color, '#ffffff') >= 2 ? '#ffffff' : '#000000'
  ctx.font = `700 ${terminal.size}px ${CARD_FONTS.body}`
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  for (const line of badgeTextLines(ctx, terminal.lines, terminal.x, terminal.y, terminal.size, terminal.lineHeight)) ctx.fillText(line.text, line.x, line.y)
}

/**
 * 배지 안 여러 줄 글자(#97). 참고 노선도처럼 줄을 한 묶음으로 보고, 같은 간격의 기준선에 쌓은 뒤 묶음 전체의 잉크 상자를 원 중심에 둔다.
 * 줄마다 자기 잉크로 세로 가운데를 맞추면 '가상/도심'처럼 글자 모양이 다른 줄의 기준선과 위아래 여백이 어긋난다. 가로는 줄마다 잉크 가운데다.
 */
export function badgeTextLines(ctx: Pick<CanvasRenderingContext2D, 'measureText'>, lines: readonly string[], centerX: number, centerY: number, fontSize: number, lineHeight: number) {
  if (lines.length <= 1) return lines.map(text => ({ text, ...badgeTextPosition(ctx, text, centerX, centerY, fontSize) }))
  const measured = lines.map(text => ({ text, metrics: ctx.measureText(text) }))
  const vertical = measured.every(({ metrics }) => Number.isFinite(metrics.actualBoundingBoxAscent) && Number.isFinite(metrics.actualBoundingBoxDescent))
  // 첫 줄 기준선을 0으로 둔 묶음의 잉크 위·아래. 실측 값이 없으면 글꼴 크기 비율로 어림한다.
  const top = Math.min(...measured.map(({ metrics }, index) => index * lineHeight - (vertical ? metrics.actualBoundingBoxAscent : fontSize * .8)))
  const bottom = Math.max(...measured.map(({ metrics }, index) => index * lineHeight + (vertical ? metrics.actualBoundingBoxDescent : fontSize * .1)))
  const firstBaseline = centerY - (top + bottom) / 2
  return measured.map(({ text, metrics }, index) => {
    const horizontal = Number.isFinite(metrics.actualBoundingBoxLeft) && Number.isFinite(metrics.actualBoundingBoxRight)
    return { text, x: centerX + (horizontal ? (metrics.actualBoundingBoxLeft - metrics.actualBoundingBoxRight) / 2 : -metrics.width / 2), y: firstBaseline + index * lineHeight }
  })
}
