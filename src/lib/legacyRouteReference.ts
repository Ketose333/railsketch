/** Historical saved-file metadata. New plans do not use the removed journey generator. */
export type JourneyLeg = { kind: 'ride'; patternId: string; edgeIds: string[]; reversed: boolean[] } | { kind: 'transfer'; transferId: string }
export type GeneratedReference = { kind: 'minimum-transfer-reference'; dataVersion: string; startStationId: string; endStationId: string; transferCount: number; journeyId: string; legIndex: number; legs: JourneyLeg[] }

const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const id = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 128
const ids = (v: unknown): v is string[] => Array.isArray(v) && v.every(id)

/** Stored references describe a historical proposal, without today's network lookup. */
export function parseGeneratedReference(value: unknown): GeneratedReference {
  if (!object(value) || value.kind !== 'minimum-transfer-reference' || typeof value.dataVersion !== 'string' || value.dataVersion.length > 100 || !id(value.startStationId) || !id(value.endStationId) || !id(value.journeyId) || !Number.isInteger(value.transferCount) || (value.transferCount as number) < 0 || (value.transferCount as number) > 50 || !Number.isInteger(value.legIndex) || (value.legIndex as number) < 0 || !Array.isArray(value.legs) || !value.legs.length || value.legs.length > 100 || (value.legIndex as number) >= value.legs.length || JSON.stringify(value).length > 100_000) throw Error('자동 생성 참고안 정보가 잘못되었습니다.')
  for (const leg of value.legs) {
    if (!object(leg)) throw Error('자동 생성 참고안 정보가 잘못되었습니다.')
    if (leg.kind === 'ride') { if (!id(leg.patternId) || !ids(leg.edgeIds) || !leg.edgeIds.length || leg.edgeIds.length > 500 || !Array.isArray(leg.reversed) || leg.reversed.length !== leg.edgeIds.length || !leg.reversed.every(v => typeof v === 'boolean')) throw Error('자동 생성 참고안 정보가 잘못되었습니다.') }
    else if (leg.kind !== 'transfer' || !id(leg.transferId)) throw Error('자동 생성 참고안 정보가 잘못되었습니다.')
  }
  if ((value.legs[value.legIndex as number] as Record<string, unknown>).kind !== 'ride') throw Error('자동 생성 참고안 정보가 잘못되었습니다.')
  return structuredClone(value) as unknown as GeneratedReference
}
