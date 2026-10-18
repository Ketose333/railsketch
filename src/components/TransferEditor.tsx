import { useEffect, useState } from 'react'
import { Link, Unlink } from 'lucide-react'
import { routeColor } from '../lib/scenario'
import type { Scenario, ScenarioStation } from '../types'

type Props = {
  scenario: Scenario; station: ScenarioStation
  onLink?: (routeId: string, stationId: string) => void
  onUnlink?: () => void; onConnectExisting?: () => void
}

/** 환승은 사용자가 선택한 다른 노선의 역과 명시적으로 연결한다. */
export default function TransferEditor({ scenario, station, onLink, onUnlink, onConnectExisting }: Props) {
  const [target, setTarget] = useState('')
  useEffect(() => { setTarget('') }, [scenario.routes[0].id, station.id, station.interchangeId])
  const peers = scenario.routes.slice(1).flatMap(route => route.stations
    .filter(item => station.interchangeId && item.interchangeId === station.interchangeId)
    .map(item => ({ route, station: item })))
  const sourceRoutes = new Set([scenario.routes[0].id, ...peers.map(peer => peer.route.id)])
  const candidates = scenario.routes.slice(1).filter(route => !sourceRoutes.has(route.id)).flatMap(route => route.stations
    .filter(item => !item.interchangeId || !scenario.routes.some(member => sourceRoutes.has(member.id) && member.stations.some(peer => peer.interchangeId === item.interchangeId)))
    .map(item => ({ route, station: item })))
  const options = candidates.map(item => ({ ...item, key: JSON.stringify([item.route.id, item.station.id]) }))
  const chosen = options.find(item => item.key === target)
  return <section className="transfer-editor" aria-label="선택한 역 환승 연결">
    <h4>환승 연결</h4>
    {peers.length > 0 && <><div className="transfer-peers">{peers.map(peer => <span key={peer.route.id}><i style={{ background: routeColor(peer.route) }}/>{peer.route.name}</span>)}</div>
      <button type="button" className="text-button danger" disabled={!onUnlink} onClick={onUnlink}><Unlink size={13} aria-hidden="true"/>가상 환승 해제</button></>}
    <label className="field-label">다른 가상 노선의 역<select aria-label="환승할 가상 역" value={target} disabled={!options.length || !onLink} onChange={event => setTarget(event.target.value)}>
      <option value="">{options.length ? '연결할 역 선택' : peers.length ? '추가로 연결할 역이 없습니다' : '다른 노선에 역을 추가하세요'}</option>
      {options.map(item => <option key={`${item.route.id}:${item.station.id}`} value={item.key}>{item.route.name} · {item.station.name}</option>)}
    </select></label>
    <div className="transfer-actions">
      <button type="button" className="text-button" disabled={!chosen || !onLink} onClick={() => { if (chosen) onLink?.(chosen.route.id, chosen.station.id) }}><Link size={13} aria-hidden="true"/>환승역으로 연결</button>
      <button type="button" className="text-button" disabled={!onConnectExisting} onClick={onConnectExisting}>기존 역에 연결</button>
    </div>
  </section>
}
