/** Identity of an owned, immutable-until-render snapshot, not a live video reference.
 * Host timestamps are from one performance.now() clock; mediaTime is metadata only. */
export type FrameIdentity = Readonly<{ generation:number; sequence:number; sampledAtMs:number; width:number; height:number }>
export type FrameResult<T> = Readonly<{ frame:FrameIdentity; completedAtMs:number; value:T|null }>
export function usableResult<T>(plate:FrameIdentity, result:FrameResult<T>|null, now:number, maxAgeMs:number):T|null {
  if (!result || ![now,maxAgeMs,plate.sampledAtMs,result.completedAtMs].every(Number.isFinite) || maxAgeMs<0) return null
  if(![plate.generation,plate.sequence,plate.width,plate.height].every(Number.isSafeInteger)||plate.generation<0||plate.sequence<1||plate.width<1||plate.height<1||plate.sampledAtMs<0)return null
  const f=result.frame
  if (f.generation!==plate.generation || f.sequence!==plate.sequence || f.width!==plate.width || f.height!==plate.height ||
      f.sampledAtMs!==plate.sampledAtMs || result.completedAtMs<plate.sampledAtMs || result.completedAtMs>now ||
      now-plate.sampledAtMs>maxAgeMs) return null
  return result.value
}
