import type { Rect } from './routeImage'

/** 실제 글자 잉크를 예약한 행의 왼쪽과 세로 중심에 맞춘다. 폰트 실측이 없는 환경은 em 비율을 쓴다. */
export function textBoxPosition(ctx: Pick<CanvasRenderingContext2D, 'measureText'>, text: string, box: Rect, fontSize: number, align: { horizontal?: 'left' | 'center' | 'right'; vertical?: 'top' | 'center' | 'bottom' } = {}) {
  const metrics = ctx.measureText(text)
  const ascent = Number.isFinite(metrics.actualBoundingBoxAscent) ? metrics.actualBoundingBoxAscent : fontSize * .8
  const descent = Number.isFinite(metrics.actualBoundingBoxDescent) ? metrics.actualBoundingBoxDescent : fontSize * .2
  const left = Number.isFinite(metrics.actualBoundingBoxLeft) ? metrics.actualBoundingBoxLeft : 0
  const right = Number.isFinite(metrics.actualBoundingBoxRight) ? metrics.actualBoundingBoxRight : metrics.width
  return {
    x: align.horizontal === 'right' ? box.x + box.width - right : align.horizontal === 'center' ? box.x + box.width / 2 + (left - right) / 2 : box.x + left,
    y: align.vertical === 'top' ? box.y + ascent : align.vertical === 'bottom' ? box.y + box.height - descent : box.y + box.height / 2 + (ascent - descent) / 2,
  }
}

/** 역 원과 가까운 box 경계에 잉크를 맞춰 위·아래·양옆에서 같은 간격을 만든다. */
export function stationTextPosition(ctx: Pick<CanvasRenderingContext2D, 'measureText'>, text: string, box: Rect, point: { x: number; y: number }, fontSize: number) {
  return textBoxPosition(ctx, text, box, fontSize, {
    horizontal: box.x > point.x ? 'left' : box.x + box.width < point.x ? 'right' : 'center',
    vertical: box.y > point.y ? 'top' : box.y + box.height < point.y ? 'bottom' : 'center',
  })
}
