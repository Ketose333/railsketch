import type { Coordinate, ScenarioRoute, ScenarioStation } from '../types'
import type { Baseline } from './baseline'
import { routeColor } from './scenario'
import type { Rect } from './routeImage'

export type NetworkNode = { id: string; name: string; coordinate: Coordinate; stations: ScenarioStation[]; routeIds: string[] }
export type NetworkPath = { id: string; name: string; color: string; nodeIds: string[] }
export type NetworkTopology = { nodes: NetworkNode[]; paths: NetworkPath[]; excludedStations: number; excludedRoutes: number }

/** 환승 설정이 같은 역만 공유 노드로 묶는다. 같은 이름·좌표 및 기존역 연결은 가상 환승의 근거가 아니다. */
export function networkTopology(routes: readonly ScenarioRoute[]): NetworkTopology {
  const nodes = new Map<string, NetworkNode>()
  const paths: NetworkPath[] = []
  let excludedStations = 0, excludedRoutes = 0
  for (const route of routes) {
    const stops = schematicStations(route)
    excludedStations += route.stations.length - stops.length
    const nodeIds = stops.map(station => {
      const existing = nodes.get(id)
      if (existing) {
        existing.stations.push(station)
        if (!existing.routeIds.includes(route.id)) existing.routeIds.push(route.id)
        const names = [...new Set(existing.stations.map(item => item.name.trim() || '이름 없는 역'))]
        existing.name = names.join(' / ')
      } else nodes.set(id, { id, name: station.name.trim() || '이름 없는 역', coordinate: [...station.coordinate], stations: [station], routeIds: [route.id] })
      return id
    })
    paths.push({ id: route.id, name: route.name.trim() || '이름 없는 노선', color: routeColor(route), nodeIds })
  }
  if (!paths.length) throw Error('전체 노선도에는 선 위 정차역이 2개 이상인 노선이 필요합니다.')
  return { nodes: [...nodes.values()], paths, excludedStations, excludedRoutes }
}

    })
  }
  }))
    })
  })
  })
  })
}
