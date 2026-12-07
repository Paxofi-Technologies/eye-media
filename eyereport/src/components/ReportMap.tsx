'use client'

import { useEffect, useRef, useState } from 'react'
import 'maplibre-gl/dist/maplibre-gl.css'

export type MapPoint = { reference: string; title: string; category: string; lat: number; lng: number }

// OpenFreeMap: free, no key, no usage limits (D29). Tiles, fonts and icons all come from this host.
const STYLE = 'https://tiles.openfreemap.org/styles/liberty'
const NIGERIA: [[number, number], [number, number]] = [
  [2.67, 4.27],
  [14.68, 13.89],
]
const RED = '#c8102e'

/**
 * Public map of reports. Points are already rounded to about 1 km on the server (D29, D38), so the map shows the area
 * of a report, not the spot. Loaded only on pages that show a map, to keep other pages light.
 */
export function ReportMap({ points, label }: { points: MapPoint[]; label: string }) {
  const box = useRef<HTMLDivElement>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let map: import('maplibre-gl').Map | null = null
    let cancelled = false
    ;(async () => {
      try {
        const maplibregl = (await import('maplibre-gl')).default
        if (cancelled || !box.current) return
        map = new maplibregl.Map({ container: box.current, style: STYLE, bounds: NIGERIA, fitBoundsOptions: { padding: 20 }, attributionControl: { compact: true } })
        map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right')
        map.on('error', (e) => {
          if (!map?.loaded() && /style|Failed to fetch/i.test(String(e.error?.message))) setFailed(true)
        })
        map.on('load', () => {
          if (!map) return
          map.addSource('reports', {
            type: 'geojson',
            cluster: true,
            clusterRadius: 40,
            data: {
              type: 'FeatureCollection',
              features: points.map((p) => ({
                type: 'Feature',
                geometry: { type: 'Point', coordinates: [p.lng, p.lat] },
                properties: { reference: p.reference, title: p.title, category: p.category },
              })),
            },
          })
          map.addLayer({
            id: 'clusters',
            type: 'circle',
            source: 'reports',
            filter: ['has', 'point_count'],
            paint: { 'circle-color': RED, 'circle-opacity': 0.85, 'circle-radius': ['step', ['get', 'point_count'], 14, 10, 18, 50, 24], 'circle-stroke-width': 2, 'circle-stroke-color': '#fff' },
          })
          map.addLayer({
            id: 'cluster-count',
            type: 'symbol',
            source: 'reports',
            filter: ['has', 'point_count'],
            layout: { 'text-field': ['get', 'point_count_abbreviated'], 'text-font': ['Noto Sans Bold'], 'text-size': 12 },
            paint: { 'text-color': '#fff' },
          })
          map.addLayer({
            id: 'report',
            type: 'circle',
            source: 'reports',
            filter: ['!', ['has', 'point_count']],
            paint: { 'circle-color': RED, 'circle-radius': 7, 'circle-stroke-width': 2, 'circle-stroke-color': '#fff' },
          })
          map.on('click', 'clusters', async (e) => {
            const f = e.features?.[0]
            if (!f || !map) return
            const source = map.getSource('reports') as import('maplibre-gl').GeoJSONSource
            const zoom = await source.getClusterExpansionZoom(f.properties.cluster_id)
            map.easeTo({ center: (f.geometry as { coordinates: number[] }).coordinates as [number, number], zoom })
          })
          map.on('click', 'report', (e) => {
            const f = e.features?.[0]
            if (!f || !map) return
            // Built from text nodes, never HTML: titles are written by the public.
            const div = document.createElement('div')
            const a = document.createElement('a')
            a.href = `/r/${encodeURIComponent(String(f.properties.reference))}`
            a.textContent = String(f.properties.title)
            const small = document.createElement('p')
            small.textContent = String(f.properties.category)
            div.className = 'map-popup'
            div.append(a, small)
            new maplibregl.Popup({ closeButton: true }).setLngLat((f.geometry as { coordinates: number[] }).coordinates as [number, number]).setDOMContent(div).addTo(map)
          })
          for (const layer of ['clusters', 'report']) {
            map.on('mouseenter', layer, () => map && (map.getCanvas().style.cursor = 'pointer'))
            map.on('mouseleave', layer, () => map && (map.getCanvas().style.cursor = ''))
          }
          if (points.length) {
            const lngs = points.map((p) => p.lng)
            const lats = points.map((p) => p.lat)
            map.fitBounds(
              [
                [Math.min(...lngs), Math.min(...lats)],
                [Math.max(...lngs), Math.max(...lats)],
              ],
              { padding: 60, maxZoom: 12, duration: 0 },
            )
          }
        })
      } catch {
        if (!cancelled) setFailed(true)
      }
    })()
    return () => {
      cancelled = true
      map?.remove()
    }
  }, [points])

  if (failed) return <p className="field-hint">The map could not load. The reports are listed below.</p>
  return (
    <div className="report-map" ref={box} role="region" aria-label={label} data-testid="report-map" data-points={points.length} />
  )
}
