/*******************************************************************************
 * Copyright (c) 2024. Cobec Consulting Incorporated
 *******************************************************************************/

import { useEffect, useId, useMemo, useRef, useState, type PointerEvent } from 'react'
import type { ProfileHover, RouteProfileState } from '../../hooks/use-route-profile'
import { MAX_PROFILE_OBSTACLES, type ProfileObstacle, type ProfileSample, type RouteProfile } from '../../services/route-profile.service'
import { protectionHalfHeightFt, protectionHalfWidthNm } from '../../services/route-protection-overlap.service'
import './route-profile.css'

interface Props {
  state: RouteProfileState
  onHover(hover: ProfileHover | null): void
}

type XY = readonly [number, number]
type Hover = {
  profile: RouteProfile
  left: number
  item: { kind: 'sample', sample: ProfileSample } | { kind: 'obstacle', obstacle: ProfileObstacle }
}

const HEIGHT = 190
const MARGIN = { top: 14, right: 16, bottom: 28, left: 68 }
/** How close (in pixels) the pointer must be to an obstacle to describe it instead of the route. */
const OBSTACLE_HIT_PX = 5

const feet = (value: number) => `${Math.round(value).toLocaleString()} ft`
const nauticalMiles = (value: number) => `${value.toFixed(2)} NM`

/** Round tick values covering [min, max]. */
function ticks(min: number, max: number, count: number) {
  const rough = (max - min || 1) / count
  const magnitude = 10 ** Math.floor(Math.log10(rough))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * magnitude).find((m) => m >= rough) ?? rough
  const values: number[] = []
  for (let value = Math.ceil(min / step) * step; value <= max + step * 1e-9; value += step) {
    values.push(Number(value.toFixed(10)))
  }
  return values
}

function elevationDomain(profile: RouteProfile): [number, number] {
  const values: number[] = []
  for (const { groundFt, routeFt } of profile.samples) {
    if (groundFt != null) values.push(groundFt)
    if (routeFt == null) continue
    values.push(routeFt + protectionHalfHeightFt)
    // A corridor floor below the ground would only stretch the axis; the band is clipped to the plot.
    const floor = routeFt - protectionHalfHeightFt
    values.push(groundFt == null ? floor : Math.max(floor, Math.min(groundFt, routeFt)))
  }
  for (const { amslFt, aglFt } of profile.obstacles) {
    values.push(amslFt)
    if (aglFt != null) values.push(amslFt - aglFt)
  }
  if (!values.length) return [0, 1000]
  const min = Math.min(...values)
  const max = Math.max(...values)
  const pad = Math.max((max - min) * 0.08, 50)
  return [min >= 0 ? Math.max(min - pad, 0) : min - pad, max + pad]
}

/** Splits points into continuous runs, breaking at gaps (null). */
function runs(points: readonly (XY | null)[]) {
  const result: XY[][] = []
  let current: XY[] = []
  for (const point of points) {
    if (point) {
      current.push(point)
    } else if (current.length) {
      result.push(current)
      current = []
    }
  }
  if (current.length) result.push(current)
  return result
}

function pathData(points: readonly XY[]) {
  return points.map(([x, y], index) => `${index ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join('')
}

function obstacleSummary(profile: RouteProfile) {
  if (profile.obstacleRetryMs != null) {
    return `Obstacles unavailable: the obstacle service is busy. Retrying in ${Math.round(profile.obstacleRetryMs / 1000)} s.`
  }
  if (profile.obstacleError) return `Obstacles unavailable: ${profile.obstacleError}`
  const count = profile.obstacles.length
  const conflicts = profile.obstacles.filter((obstacle) => obstacle.conflict).length
  const found = profile.obstacleLimitReached
    ? `Tallest ${MAX_PROFILE_OBSTACLES.toLocaleString()} obstacles`
    : `${count} obstacle${count === 1 ? '' : 's'}`
  const summary = `${found} within ${protectionHalfWidthNm} NM of the route`
  return conflicts ? `${summary}; ${conflicts} inside the ±${protectionHalfHeightFt} ft corridor` : summary
}

/** Charts the ground, the flight plan with its vertical protection band, and obstacles inside the route protection buffer. */
export default function RouteProfileChart({ state, onHover }: Props) {
  const container = useRef<HTMLDivElement>(null)
  const clipId = `route-profile-clip${useId().replace(/[^\w-]/g, '')}`
  const [width, setWidth] = useState(0)
  const [hoverState, setHoverState] = useState<Hover | null>(null)
  const { profile } = state
  const hover = hoverState?.profile === profile ? hoverState : null

  useEffect(() => {
    const element = container.current
    if (!element) return
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width))
    observer.observe(element)
    return () => observer.disconnect()
  }, [state.visible])

  const chart = useMemo(() => {
    if (!profile || width <= MARGIN.left + MARGIN.right) return null
    const plotWidth = width - MARGIN.left - MARGIN.right
    const plotHeight = HEIGHT - MARGIN.top - MARGIN.bottom
    const lengthNm = profile.lengthNm || 1
    const [minFt, maxFt] = elevationDomain(profile)
    const sx = (nm: number) => MARGIN.left + nm / lengthNm * plotWidth
    const sy = (ft: number) => MARGIN.top + (1 - (ft - minFt) / (maxFt - minFt)) * plotHeight
    const bottom = MARGIN.top + plotHeight

    const groundRuns = runs(profile.samples.map((s) => s.groundFt == null ? null : [sx(s.distanceNm), sy(s.groundFt)]))
    const routeRuns = runs(profile.samples.map((s) => s.routeFt == null ? null : [sx(s.distanceNm), sy(s.routeFt)]))
    const corridors = runs(profile.samples.map((s) => s.routeFt == null ? null : [s.distanceNm, s.routeFt])).map((run) => pathData([
      ...run.map(([nm, ft]) => [sx(nm), sy(ft + protectionHalfHeightFt)] as const),
      ...[...run].reverse().map(([nm, ft]) => [sx(nm), sy(ft - protectionHalfHeightFt)] as const),
    ]) + 'Z')

    return {
      sx,
      sy,
      plotWidth,
      bottom,
      groundAreas: groundRuns.map((run) => `${pathData(run)}L${run.at(-1)![0]},${bottom}L${run[0][0]},${bottom}Z`),
      groundLines: groundRuns.map(pathData),
      corridors,
      routeLines: routeRuns.map(pathData),
      xTicks: ticks(0, profile.lengthNm, Math.max(2, Math.floor(plotWidth / 90))),
      yTicks: ticks(minFt, maxFt, 5),
    }
  }, [profile, width])

  if (!state.visible) return null

  const clearHover = () => {
    setHoverState(null)
    onHover(null)
  }

  const handlePointerMove = (event: PointerEvent<SVGSVGElement>) => {
    if (!profile || !chart) return
    const left = event.clientX - event.currentTarget.getBoundingClientRect().left
    if (left < MARGIN.left || left > MARGIN.left + chart.plotWidth) {
      clearHover()
      return
    }
    const obstacle = profile.obstacles.reduce<ProfileObstacle | null>((best, candidate) => {
      if (Math.abs(chart.sx(candidate.distanceNm) - left) > OBSTACLE_HIT_PX) return best
      return !best || candidate.amslFt > best.amslFt ? candidate : best
    }, null)
    if (obstacle) {
      setHoverState({ profile, left, item: { kind: 'obstacle', obstacle } })
      onHover({ x: obstacle.x, y: obstacle.y, altitudeFt: obstacle.amslFt })
      return
    }
    const sample = profile.samples.reduce((best, candidate) =>
      Math.abs(chart.sx(candidate.distanceNm) - left) < Math.abs(chart.sx(best.distanceNm) - left) ? candidate : best)
    setHoverState({ profile, left, item: { kind: 'sample', sample } })
    onHover({ x: sample.x, y: sample.y, altitudeFt: sample.routeFt })
  }

  let status = ''
  if (!state.hasRoute) status = 'Add at least two waypoints to see the elevation profile.'
  else if (state.error) status = `Could not load the elevation profile: ${state.error}`
  else if (!profile) status = 'Loading elevation profile…'

  return (
    <div className='route-profile'>
      <div className='route-profile-header'>
        <span className='route-profile-title'>Elevation profile</span>
        <span className='route-profile-legend'>
          <span><i className='swatch ground' />Ground</span>
          <span><i className='swatch flight-plan' />Flight Plan</span>
          <span><i className='swatch corridor' />±{protectionHalfHeightFt} ft corridor</span>
          <span><i className='swatch obstacle' />Obstacle</span>
          <span><i className='swatch obstacle conflict' />Obstacle in corridor</span>
        </span>
        <span className={`route-profile-summary${profile?.obstacleError ? ' warning' : ''}`}>
          {state.loading && profile ? 'Updating… ' : ''}
          {profile && !state.error ? obstacleSummary(profile) : ''}
        </span>
      </div>
      <div className='route-profile-chart' ref={container} style={{ height: HEIGHT }}>
        {status && <div className='route-profile-status'>{status}</div>}
        {!status && chart && profile && (
          <svg
            width={width}
            height={HEIGHT}
            role='img'
            aria-label={`Elevation profile, ${nauticalMiles(profile.lengthNm)}. ${obstacleSummary(profile)}.`}
            onPointerMove={handlePointerMove}
            onPointerLeave={clearHover}
          >
            <defs>
              <clipPath id={clipId}>
                <rect x={MARGIN.left} y={MARGIN.top} width={chart.plotWidth} height={chart.bottom - MARGIN.top} />
              </clipPath>
            </defs>
            {chart.yTicks.map((tick) => (
              <g key={`y${tick}`} className='route-profile-grid'>
                <line x1={MARGIN.left} x2={MARGIN.left + chart.plotWidth} y1={chart.sy(tick)} y2={chart.sy(tick)} />
                <text x={MARGIN.left - 6} y={chart.sy(tick)} textAnchor='end' dominantBaseline='middle'>{feet(tick)}</text>
              </g>
            ))}
            {chart.xTicks.map((tick) => (
              <text key={`x${tick}`} className='route-profile-axis' x={chart.sx(tick)} y={chart.bottom + 18} textAnchor='middle'>
                {tick} NM
              </text>
            ))}
            {chart.groundAreas.map((d, index) => <path key={`ga${index}`} className='route-profile-ground' d={d} />)}
            {chart.groundLines.map((d, index) => <path key={`gl${index}`} className='route-profile-ground-line' d={d} />)}
            {chart.corridors.map((d, index) => <path key={`c${index}`} className='route-profile-corridor' d={d} clipPath={`url(#${clipId})`} />)}
            {chart.routeLines.map((d, index) => <path key={`r${index}`} className='route-profile-flight-plan' d={d} />)}
            {profile.obstacles.map((obstacle) => {
              const x = chart.sx(obstacle.distanceNm)
              const top = chart.sy(obstacle.amslFt)
              const base = chart.sy(obstacle.aglFt == null ? obstacle.amslFt : obstacle.amslFt - obstacle.aglFt)
              return (
                <g key={obstacle.id} className={`route-profile-obstacle${obstacle.conflict ? ' conflict' : ''}`}>
                  <line x1={x} x2={x} y1={base} y2={top} />
                  <path d={`M${x},${top - 7}l-4,7h8z`} />
                </g>
              )
            })}
            {hover && <line className='route-profile-cursor' x1={hover.left} x2={hover.left} y1={MARGIN.top} y2={chart.bottom} />}
          </svg>
        )}
        {hover && !status && (
          <div className='route-profile-tooltip' style={hover.left > width / 2 ? { right: width - hover.left + 12 } : { left: hover.left + 12 }}>
            {hover.item.kind === 'obstacle'
              ? <ObstacleDetails obstacle={hover.item.obstacle} />
              : <SampleDetails sample={hover.item.sample} />}
          </div>
        )}
      </div>
    </div>
  )
}

function SampleDetails({ sample }: { sample: ProfileSample }) {
  return (
    <dl>
      <dt>Distance</dt><dd>{nauticalMiles(sample.distanceNm)}</dd>
      <dt>Flight Plan</dt><dd>{sample.routeFt == null ? '—' : `${feet(sample.routeFt)} MSL`}</dd>
      <dt>Ground</dt><dd>{sample.groundFt == null ? '—' : `${feet(sample.groundFt)} MSL`}</dd>
      {sample.routeFt != null && sample.groundFt != null && (
        <><dt>Above ground</dt><dd>{feet(sample.routeFt - sample.groundFt)}</dd></>
      )}
    </dl>
  )
}

function ObstacleDetails({ obstacle }: { obstacle: ProfileObstacle }) {
  return (
    <>
      <strong>{obstacle.type || 'Obstacle'}{obstacle.conflict ? ' (in corridor)' : ''}</strong>
      <dl>
        {obstacle.oasNumber && <><dt>OAS Number</dt><dd>{obstacle.oasNumber}</dd></>}
        <dt>AMSL</dt><dd>{feet(obstacle.amslFt)}</dd>
        {obstacle.aglFt != null && <><dt>AGL</dt><dd>{feet(obstacle.aglFt)}</dd></>}
        <dt>Along route</dt><dd>{nauticalMiles(obstacle.distanceNm)}</dd>
        <dt>From centerline</dt><dd>{nauticalMiles(obstacle.offsetNm)}</dd>
      </dl>
    </>
  )
}
